CREATE TABLE public.ical_conflicts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 feed_id uuid NOT NULL REFERENCES public.ical_feeds(id) ON DELETE CASCADE,
 room_id uuid NOT NULL,
 external_uid text NOT NULL,
 check_in date NOT NULL,
 check_out date NOT NULL,
 panel_reservation_ids uuid[] NOT NULL DEFAULT '{}',
 status text NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto','dispensado')),
 resolution text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (feed_id, external_uid)
);
GRANT SELECT ON public.ical_conflicts TO authenticated;
GRANT ALL ON public.ical_conflicts TO service_role;
ALTER TABLE public.ical_conflicts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Account admins read channel conflicts" ON public.ical_conflicts FOR SELECT TO authenticated
 USING (user_id = public.account_owner() AND public.has_role(auth.uid(), 'admin'));

-- Imports future events; past events are ignored, echoes of other channels' imports are skipped, and real future overlaps are stored as actionable conflicts.
CREATE OR REPLACE FUNCTION public.sync_ical_feed(_feed uuid, _events jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.ical_feeds; e jsonb; n integer := 0; c jsonb := '[]'::jsonb; _uid text; _s date; _t date; _uids text[] := '{}'; _cuids text[] := '{}';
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
  BEGIN
   INSERT INTO public.reservations(user_id, room_id, guest_name, check_in, check_out, status, source, import_feed_id, external_uid)
   VALUES (f.user_id, f.room_id, 'Bloqueio externo · ' || f.provider, _s, _t, 'confirmada', 'iCal · ' || f.provider, f.id, _uid)
   ON CONFLICT (import_feed_id, external_uid) WHERE import_feed_id IS NOT NULL
   DO UPDATE SET check_in = EXCLUDED.check_in, check_out = EXCLUDED.check_out, status = 'confirmada';
   n := n + 1;
  EXCEPTION WHEN exclusion_violation THEN
   SELECT array_agg(r.id), coalesce(bool_and(r.import_feed_id IS NOT NULL AND r.import_feed_id <> f.id AND r.check_in = _s AND r.check_out = _t), false)
     INTO _ids, _echo
     FROM public.reservations r
    WHERE r.room_id = f.room_id AND r.status IN ('pre_reserva','confirmada','hospedado','bloqueio')
      AND r.check_in < _t AND r.check_out > _s AND NOT (r.import_feed_id IS NOT DISTINCT FROM f.id AND r.external_uid = _uid);
   IF _echo THEN CONTINUE; END IF;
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
  WHERE import_feed_id = f.id AND status IN ('confirmada', 'pre_reserva') AND check_out > _today AND NOT (external_uid = ANY(_uids));
 DELETE FROM public.ical_conflicts WHERE feed_id = f.id AND (NOT (external_uid = ANY(_cuids)) OR check_out <= _today);
 DELETE FROM public.ical_conflicts WHERE user_id = f.user_id AND check_out <= _today;
 UPDATE public.ical_feeds SET last_synced_at = now(), last_attempted_at = now(), last_error = NULL WHERE id = f.id;
 RETURN jsonb_build_object('imported', n, 'conflicts', c);
END $$;
REVOKE ALL ON FUNCTION public.sync_ical_feed(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_ical_feed(uuid, jsonb) TO authenticated, service_role;

-- Admin decision on a future channel conflict: keep the panel reservation, accept the channel block (cancelling unstarted overlapping panel stays) or dismiss.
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
  INSERT INTO public.reservations(user_id, room_id, guest_name, check_in, check_out, status, source, import_feed_id, external_uid)
  VALUES (f.user_id, f.room_id, 'Bloqueio externo · ' || f.provider, k.check_in, k.check_out, 'confirmada', 'iCal · ' || f.provider, f.id, k.external_uid)
  ON CONFLICT (import_feed_id, external_uid) WHERE import_feed_id IS NOT NULL
  DO UPDATE SET check_in = EXCLUDED.check_in, check_out = EXCLUDED.check_out, status = 'confirmada';
  DELETE FROM public.ical_conflicts WHERE id = _id;
 ELSE RAISE EXCEPTION 'Invalid action' USING ERRCODE = '22023';
 END IF;
 RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.resolve_ical_conflict(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_ical_conflict(uuid, text) TO authenticated;