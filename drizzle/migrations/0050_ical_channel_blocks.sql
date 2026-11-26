ALTER TABLE public.reservations ADD COLUMN IF NOT EXISTS ical_dismissed_at timestamptz;
COMMENT ON COLUMN public.reservations.ical_dismissed_at IS 'Set when a manager removes an imported channel block; the feed sync does not re-import it while the channel keeps the same dates.';

ALTER TABLE public.reservations DROP CONSTRAINT reservations_block_reason_check;
ALTER TABLE public.reservations ADD CONSTRAINT reservations_block_reason_check CHECK (block_reason IS NULL OR block_reason = ANY (ARRAY['uso_proprio'::text, 'proprietario'::text, 'manutencao'::text, 'outros'::text, 'canal'::text]));

-- Imported availability events without any guest evidence are calendar blocks, not guest reservations.
UPDATE public.reservations r SET status = 'bloqueio', block_reason = 'canal', breakfast = false, guest_name = 'Bloqueio de canal · ' || f.provider
FROM public.ical_feeds f
WHERE f.id = r.import_feed_id AND r.status IN ('confirmada', 'pre_reserva')
  AND r.guest_name LIKE 'Bloqueio externo%' AND r.guest_id IS NULL AND r.company_id IS NULL
  AND r.total_amount = 0 AND r.paid_amount = 0 AND r.payment_method IS NULL
  AND r.ota_locator IS NULL AND r.precheckin_completed_at IS NULL
  AND r.guest_document IS NULL AND r.guest_phone IS NULL AND r.guest_email IS NULL
  AND nullif(trim(coalesce(r.notes, '')), '') IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.reservation_guests g WHERE g.reservation_id = r.id)
  AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.reservation_id = r.id)
  AND NOT EXISTS (SELECT 1 FROM public.external_fnrh_submissions s WHERE s.reservation_id = r.id);

CREATE OR REPLACE FUNCTION public.sync_ical_feed(_feed uuid, _events jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.ical_feeds; e jsonb; x public.reservations; n integer := 0; _blocks integer := 0; _stays integer := 0; c jsonb := '[]'::jsonb;
 _uid text; _s date; _t date; _uids text[] := '{}'; _cuids text[] := '{}'; _guest boolean; _status text;
 _today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date; _ids uuid[]; _echo boolean;
BEGIN
 SELECT * INTO f FROM public.ical_feeds WHERE id = _feed FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Calendar not found' USING ERRCODE = '22023'; END IF;
 IF coalesce(auth.jwt()->>'role', '') <> 'service_role' AND (f.user_id IS DISTINCT FROM public.account_owner() OR NOT public.has_role(auth.uid(), 'admin')) THEN
  RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
 END IF;
 IF jsonb_typeof(_events) <> 'array' OR jsonb_array_length(_events) > 1000 THEN RAISE EXCEPTION 'Invalid calendar' USING ERRCODE = '22023'; END IF;
 FOR e IN SELECT * FROM jsonb_array_elements(_events) LOOP
  _uid := left(e->>'uid', 500);
  BEGIN _s := (e->>'start')::date; _t := (e->>'end')::date; EXCEPTION WHEN others THEN CONTINUE; END;
  IF _uid IS NULL OR _uid = '' OR _s IS NULL OR _t IS NULL OR _t <= _s OR _t <= _today THEN CONTINUE; END IF;
  _uids := _uids || _uid;
  -- Only events the channel labels as a booking are guest reservations; everything else is date occupancy only.
  _guest := coalesce(e->>'kind', '') = 'reservation';
  x := NULL;
  SELECT * INTO x FROM public.reservations WHERE import_feed_id = f.id AND external_uid = _uid FOR UPDATE;
  -- A block the manager removed stays removed while the channel keeps the same dates.
  IF NOT _guest AND EXISTS (SELECT 1 FROM public.reservations d WHERE d.import_feed_id = f.id AND d.status = 'cancelada' AND d.ical_dismissed_at IS NOT NULL
      AND d.check_in = _s AND d.check_out = _t AND (x.id IS NULL OR d.id = x.id)) THEN CONTINUE; END IF;
  IF x.id IS NOT NULL AND x.status IN ('hospedado', 'finalizada') THEN n := n + 1; _stays := _stays + 1; CONTINUE; END IF;
  -- A stay the team already treats as a guest reservation is never downgraded to a block.
  _status := CASE WHEN _guest OR x.status IN ('confirmada', 'pre_reserva')
     OR (x.id IS NOT NULL AND (x.guest_id IS NOT NULL OR x.precheckin_completed_at IS NOT NULL OR x.ota_locator IS NOT NULL OR x.total_amount > 0 OR x.paid_amount > 0))
    THEN 'confirmada' ELSE 'bloqueio' END;
  BEGIN
   IF x.id IS NULL THEN
    INSERT INTO public.reservations(user_id, room_id, guest_name, check_in, check_out, status, block_reason, breakfast, source, import_feed_id, external_uid, notes)
    VALUES (f.user_id, f.room_id, CASE WHEN _status = 'bloqueio' THEN 'Bloqueio de canal · ' ELSE 'Reserva · ' END || f.provider, _s, _t, _status,
      CASE WHEN _status = 'bloqueio' THEN 'canal' END, _status <> 'bloqueio', 'iCal · ' || f.provider, f.id, _uid, nullif(left(trim(e->>'summary'), 200), ''));
   ELSIF x.check_in <> _s OR x.check_out <> _t OR x.status <> _status OR x.ical_dismissed_at IS NOT NULL THEN
    UPDATE public.reservations SET check_in = _s, check_out = _t, status = _status, ical_dismissed_at = NULL,
      block_reason = CASE WHEN _status = 'bloqueio' THEN 'canal' END,
      breakfast = CASE WHEN _status = 'bloqueio' THEN false WHEN x.status = 'bloqueio' THEN true ELSE breakfast END,
      guest_name = CASE WHEN x.guest_id IS NULL AND x.status IN ('bloqueio', 'cancelada') AND (guest_name LIKE 'Bloqueio%' OR guest_name LIKE 'Reserva · %')
        THEN CASE WHEN _status = 'bloqueio' THEN 'Bloqueio de canal · ' ELSE 'Reserva · ' END || f.provider ELSE guest_name END
     WHERE id = x.id;
   END IF;
   n := n + 1;
   IF _status = 'bloqueio' THEN _blocks := _blocks + 1; ELSE _stays := _stays + 1; END IF;
  EXCEPTION WHEN exclusion_violation THEN
   SELECT array_agg(r.id), coalesce(bool_and(r.import_feed_id IS NOT NULL AND r.import_feed_id <> f.id AND r.check_in = _s AND r.check_out = _t), false)
     INTO _ids, _echo FROM public.reservations r
    WHERE r.room_id = f.room_id AND r.status IN ('pre_reserva','confirmada','hospedado','bloqueio')
      AND r.check_in < _t AND r.check_out > _s AND NOT (r.import_feed_id IS NOT DISTINCT FROM f.id AND r.external_uid = _uid);
   IF _echo OR _ids IS NULL THEN CONTINUE; END IF;
   _cuids := _cuids || _uid;
   c := c || jsonb_build_object('start', _s, 'end', _t);
   INSERT INTO public.ical_conflicts(user_id, feed_id, room_id, external_uid, check_in, check_out, panel_reservation_ids)
   VALUES (f.user_id, f.id, f.room_id, _uid, _s, _t, coalesce(_ids, '{}'))
   ON CONFLICT (feed_id, external_uid) DO UPDATE SET
     status = CASE WHEN public.ical_conflicts.check_in = EXCLUDED.check_in AND public.ical_conflicts.check_out = EXCLUDED.check_out THEN public.ical_conflicts.status ELSE 'aberto' END,
     check_in = EXCLUDED.check_in, check_out = EXCLUDED.check_out, panel_reservation_ids = EXCLUDED.panel_reservation_ids, updated_at = now();
  END;
 END LOOP;
 UPDATE public.reservations SET status = 'cancelada'
  WHERE import_feed_id = f.id AND status IN ('confirmada', 'pre_reserva', 'bloqueio') AND check_out > _today AND NOT (external_uid = ANY(_uids));
 DELETE FROM public.ical_conflicts WHERE feed_id = f.id AND (NOT (external_uid = ANY(_cuids)) OR check_out <= _today);
 DELETE FROM public.ical_conflicts WHERE user_id = f.user_id AND check_out <= _today;
 UPDATE public.ical_feeds SET last_synced_at = now(), last_attempted_at = now(), last_error = NULL WHERE id = f.id;
 RETURN jsonb_build_object('imported', n, 'blocks', _blocks, 'reservations', _stays, 'conflicts', c);
END $$;

-- Legacy entry point kept for compatibility; it follows the same block/reservation rules.
CREATE OR REPLACE FUNCTION public.apply_ical_events(_feed uuid, _events jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 RETURN (public.sync_ical_feed(_feed, _events)->>'imported')::integer;
END $$;

CREATE OR REPLACE FUNCTION public.resolve_ical_conflict(_id uuid, _action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE k public.ical_conflicts; f public.ical_feeds; _today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date; _n integer;
BEGIN
 SELECT * INTO k FROM public.ical_conflicts WHERE id = _id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Conflict not found' USING ERRCODE = '22023'; END IF;
 IF k.user_id IS DISTINCT FROM public.account_owner() OR NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
 IF k.check_out <= _today THEN DELETE FROM public.ical_conflicts WHERE id = _id; RETURN jsonb_build_object('ok', true); END IF;
 IF _action IN ('manter', 'dispensar') THEN
  UPDATE public.ical_conflicts SET status = 'dispensado', resolution = _action, updated_at = now() WHERE id = _id;
 ELSIF _action = 'aceitar' THEN
  SELECT * INTO f FROM public.ical_feeds WHERE id = k.feed_id;
  IF EXISTS (SELECT 1 FROM public.reservations r WHERE r.room_id = k.room_id AND r.status = 'hospedado' AND r.check_in < k.check_out AND r.check_out > k.check_in) THEN
   RAISE EXCEPTION 'Há hóspede em check-in nessas datas' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.reservations r SET status = 'cancelada'
   WHERE r.room_id = k.room_id AND r.status IN ('pre_reserva','confirmada','bloqueio') AND r.check_in < k.check_out AND r.check_out > k.check_in
     AND NOT (r.import_feed_id IS NOT DISTINCT FROM k.feed_id AND r.external_uid = k.external_uid);
  -- The channel event occupies the dates as a calendar block; the next import upgrades it if the channel labels it as a booking.
  INSERT INTO public.reservations(user_id, room_id, guest_name, check_in, check_out, status, block_reason, breakfast, source, import_feed_id, external_uid)
  VALUES (f.user_id, f.room_id, 'Bloqueio de canal · ' || f.provider, k.check_in, k.check_out, 'bloqueio', 'canal', false, 'iCal · ' || f.provider, f.id, k.external_uid)
  ON CONFLICT (import_feed_id, external_uid) WHERE import_feed_id IS NOT NULL
  DO UPDATE SET check_in = EXCLUDED.check_in, check_out = EXCLUDED.check_out, ical_dismissed_at = NULL,
    status = CASE WHEN public.reservations.status IN ('confirmada','pre_reserva') THEN 'confirmada' ELSE 'bloqueio' END,
    block_reason = CASE WHEN public.reservations.status IN ('confirmada','pre_reserva') THEN NULL ELSE 'canal' END;
  DELETE FROM public.ical_conflicts WHERE id = _id;
 ELSE RAISE EXCEPTION 'Invalid action' USING ERRCODE = '22023';
 END IF;
 RETURN jsonb_build_object('ok', true);
END $$;

CREATE OR REPLACE FUNCTION public.apply_external_fnrh(_submission uuid, _reservation uuid, _room uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.external_fnrh_submissions; r public.reservations; rm public.rooms; p jsonb; g uuid; primary_id uuid; rid uuid; pos integer := 0; doc text; channel text;
BEGIN
 SELECT * INTO s FROM public.external_fnrh_submissions WHERE id=_submission FOR UPDATE;
 IF NOT FOUND OR s.status<>'pendente' THEN RAISE EXCEPTION 'Ficha indisponível.'; END IF;
 channel := CASE WHEN s.payload->>'channel'='Outros' THEN s.payload->>'otherChannel' ELSE s.payload->>'channel' END;
 IF _reservation IS NOT NULL THEN
  SELECT * INTO r FROM public.reservations WHERE id=_reservation AND user_id=s.user_id FOR UPDATE;
  -- An imported channel block may be the guest's own booking: linking the FNRH turns it into the guest reservation.
  IF NOT FOUND OR NOT (r.status IN ('pre_reserva','confirmada','hospedado') OR (r.status='bloqueio' AND r.import_feed_id IS NOT NULL)) THEN RAISE EXCEPTION 'Reserva indisponível para vínculo.'; END IF;
  rid := r.id;
 ELSE
  SELECT * INTO rm FROM public.rooms WHERE id=_room AND user_id=s.user_id FOR UPDATE;
  IF NOT FOUND OR jsonb_array_length(s.payload->'people')>rm.capacity THEN RAISE EXCEPTION 'Acomodação inválida ou capacidade excedida.'; END IF;
  INSERT INTO public.reservations(user_id,room_id,guest_name,check_in,check_out,guests_count,breakfast,status,source,total_amount,notes)
  VALUES(s.user_id,rm.id,s.payload->'people'->0->>'full_name',(s.payload->>'checkIn')::date,(s.payload->>'checkOut')::date,jsonb_array_length(s.payload->'people'),(s.payload->>'breakfast')::boolean,'pre_reserva',channel,0,'FNRH por link externo. Valor da OTA a conferir na recepção.') RETURNING id INTO rid;
 END IF;
 SELECT * INTO rm FROM public.rooms WHERE id=(SELECT room_id FROM public.reservations WHERE id=rid) FOR UPDATE;
 IF jsonb_array_length(s.payload->'people')>rm.capacity THEN RAISE EXCEPTION 'Quantidade de hóspedes excede a acomodação.'; END IF;
 DELETE FROM public.reservation_guests WHERE reservation_id=rid;
 FOR p IN SELECT * FROM jsonb_array_elements(s.payload->'people') LOOP
  doc := nullif(public.normalize_guest_document(p->>'document'),''); g := NULL;
  IF doc IS NOT NULL THEN SELECT id INTO g FROM public.guests WHERE user_id=s.user_id AND person_type='pf' AND document=doc LIMIT 1; END IF;
  IF g IS NULL THEN
   INSERT INTO public.guests(user_id,full_name,document,document_type,birth_date,nationality,address,phone,email,rg,rg_issuer)
   VALUES(s.user_id,p->>'full_name',doc,p->>'document_type',(p->>'birth_date')::date,p->>'nationality',p->>'flatAddress',p->>'phone',p->>'email',nullif(p->>'rg',''),nullif(p->>'rg_issuer','')) RETURNING id INTO g;
  END IF;
  IF pos=0 THEN primary_id := g; END IF;
  INSERT INTO public.reservation_guests(user_id,reservation_id,guest_id,is_primary,fnrh_snapshot)
  VALUES(s.user_id,rid,g,pos=0,(p - 'flatAddress' - 'address' - 'previous' - 'next') || jsonb_build_object('document',doc,'address',p->>'flatAddress','fnrh_data',p->'fnrh_data'));
  pos := pos+1;
 END LOOP;
 UPDATE public.reservations SET status=CASE WHEN status='bloqueio' THEN 'confirmada' ELSE status END, block_reason=CASE WHEN status='bloqueio' THEN NULL ELSE block_reason END,
 guest_id=primary_id, guest_name=s.payload->'people'->0->>'full_name',guest_document=nullif(public.normalize_guest_document(s.payload->'people'->0->>'document'),''),guest_phone=s.payload->'people'->0->>'phone',guest_email=s.payload->'people'->0->>'email',guests_count=pos,breakfast=(s.payload->>'breakfast')::boolean,source=channel,ota_locator=coalesce(nullif(s.payload->>'locator',''),ota_locator),travel_purpose=s.payload->>'travelPurpose',precheckin_completed_at=now(),fnrh_status=CASE WHEN fnrh_status='enviado' THEN fnrh_status ELSE 'pendente' END,fnrh_error=NULL,
 notes=concat_ws(E'\n',CASE WHEN status='bloqueio' THEN NULL ELSE notes END,'Transporte: ' || (s.payload->>'transport'),CASE WHEN nullif(s.payload->>'purposeOther','') IS NOT NULL THEN 'Motivo informado: ' || (s.payload->>'purposeOther') END)
 WHERE id=rid;
 UPDATE public.external_fnrh_submissions SET status='vinculada',reservation_id=rid,resolved_at=now() WHERE id=s.id;
 RETURN rid;
END $$;