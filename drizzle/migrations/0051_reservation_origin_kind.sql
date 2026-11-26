ALTER TABLE public.reservations ADD COLUMN IF NOT EXISTS origin_kind text CHECK (origin_kind IN ('balcao','site','ota'));
COMMENT ON COLUMN public.reservations.origin_kind IS 'Explicit origin chosen by staff or the guest form: balcao, site or ota. NULL = inferred from source/import feed.';

CREATE OR REPLACE FUNCTION public.apply_external_fnrh(_submission uuid, _reservation uuid, _room uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.external_fnrh_submissions; r public.reservations; rm public.rooms; p jsonb; g uuid; primary_id uuid; rid uuid; pos integer := 0; doc text; channel text; kind text;
BEGIN
 SELECT * INTO s FROM public.external_fnrh_submissions WHERE id=_submission FOR UPDATE;
 IF NOT FOUND OR s.status<>'pendente' THEN RAISE EXCEPTION 'Ficha indisponível.'; END IF;
 kind := CASE WHEN s.payload->>'origin' IN ('balcao','site') THEN s.payload->>'origin' ELSE 'ota' END;
 channel := CASE WHEN kind='balcao' THEN 'Balcão' WHEN kind='site' THEN 'Site público' WHEN s.payload->>'channel'='Outros' THEN s.payload->>'otherChannel' ELSE s.payload->>'channel' END;
 IF _reservation IS NOT NULL THEN
  SELECT * INTO r FROM public.reservations WHERE id=_reservation AND user_id=s.user_id FOR UPDATE;
  -- An imported channel block may be the guest's own booking: linking the FNRH turns it into the guest reservation.
  IF NOT FOUND OR NOT (r.status IN ('pre_reserva','confirmada','hospedado') OR (r.status='bloqueio' AND r.import_feed_id IS NOT NULL)) THEN RAISE EXCEPTION 'Reserva indisponível para vínculo.'; END IF;
  rid := r.id;
 ELSE
  SELECT * INTO rm FROM public.rooms WHERE id=_room AND user_id=s.user_id FOR UPDATE;
  IF NOT FOUND OR jsonb_array_length(s.payload->'people')>rm.capacity THEN RAISE EXCEPTION 'Acomodação inválida ou capacidade excedida.'; END IF;
  INSERT INTO public.reservations(user_id,room_id,guest_name,check_in,check_out,guests_count,breakfast,status,source,total_amount,notes)
  VALUES(s.user_id,rm.id,s.payload->'people'->0->>'full_name',(s.payload->>'checkIn')::date,(s.payload->>'checkOut')::date,jsonb_array_length(s.payload->'people'),(s.payload->>'breakfast')::boolean,'pre_reserva',channel,0,CASE WHEN kind='ota' THEN 'FNRH por link externo. Valor da OTA a conferir na recepção.' ELSE 'FNRH por link externo. Valor a conferir na recepção.' END) RETURNING id INTO rid;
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
 -- Imported channel stays keep their channel origin; a direct origin never stores a partner code.
 UPDATE public.reservations SET status=CASE WHEN status='bloqueio' THEN 'confirmada' ELSE status END, block_reason=CASE WHEN status='bloqueio' THEN NULL ELSE block_reason END,
 guest_id=primary_id, guest_name=s.payload->'people'->0->>'full_name',guest_document=nullif(public.normalize_guest_document(s.payload->'people'->0->>'document'),''),guest_phone=s.payload->'people'->0->>'phone',guest_email=s.payload->'people'->0->>'email',guests_count=pos,breakfast=(s.payload->>'breakfast')::boolean,
 source=CASE WHEN import_feed_id IS NOT NULL AND kind<>'ota' THEN source ELSE channel END,
 origin_kind=CASE WHEN import_feed_id IS NOT NULL THEN 'ota' ELSE kind END,
 ota_locator=CASE WHEN kind='ota' THEN coalesce(nullif(s.payload->>'locator',''),ota_locator) WHEN import_feed_id IS NOT NULL THEN ota_locator ELSE NULL END,
 travel_purpose=s.payload->>'travelPurpose',precheckin_completed_at=now(),fnrh_status=CASE WHEN fnrh_status='enviado' THEN fnrh_status ELSE 'pendente' END,fnrh_error=NULL,
 notes=concat_ws(E'\n',CASE WHEN status='bloqueio' THEN NULL ELSE notes END,'Transporte: ' || (s.payload->>'transport'),CASE WHEN nullif(s.payload->>'purposeOther','') IS NOT NULL THEN 'Motivo informado: ' || (s.payload->>'purposeOther') END)
 WHERE id=rid;
 UPDATE public.external_fnrh_submissions SET status='vinculada',reservation_id=rid,resolved_at=now() WHERE id=s.id;
 RETURN rid;
END $$;