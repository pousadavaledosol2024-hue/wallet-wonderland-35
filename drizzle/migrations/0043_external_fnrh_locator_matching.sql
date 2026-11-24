CREATE FUNCTION public.external_fnrh_name(_name text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT regexp_replace(translate(lower(trim(coalesce(_name,''))),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),'[[:space:]]+',' ','g') $$;
REVOKE ALL ON FUNCTION public.external_fnrh_name(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.external_fnrh_name(text) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.apply_external_fnrh(_submission uuid, _reservation uuid, _room uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.external_fnrh_submissions; r public.reservations; rm public.rooms; p jsonb; g uuid; primary_id uuid; rid uuid; pos integer := 0; doc text; channel text;
BEGIN
 SELECT * INTO s FROM public.external_fnrh_submissions WHERE id=_submission FOR UPDATE;
 IF NOT FOUND OR s.status<>'pendente' THEN RAISE EXCEPTION 'Ficha indisponível.'; END IF;
 channel := CASE WHEN s.payload->>'channel'='Outros' THEN s.payload->>'otherChannel' ELSE s.payload->>'channel' END;
 IF _reservation IS NOT NULL THEN
  SELECT * INTO r FROM public.reservations WHERE id=_reservation AND user_id=s.user_id FOR UPDATE;
  IF NOT FOUND OR r.status NOT IN ('pre_reserva','confirmada','hospedado') THEN RAISE EXCEPTION 'Reserva indisponível para vínculo.'; END IF;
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
 UPDATE public.reservations SET guest_id=primary_id, guest_name=s.payload->'people'->0->>'full_name',guest_document=nullif(public.normalize_guest_document(s.payload->'people'->0->>'document'),''),guest_phone=s.payload->'people'->0->>'phone',guest_email=s.payload->'people'->0->>'email',guests_count=pos,breakfast=(s.payload->>'breakfast')::boolean,source=channel,ota_locator=coalesce(nullif(s.payload->>'locator',''),ota_locator),travel_purpose=s.payload->>'travelPurpose',precheckin_completed_at=now(),fnrh_status=CASE WHEN fnrh_status='enviado' THEN fnrh_status ELSE 'pendente' END,fnrh_error=NULL,
 notes=concat_ws(E'\n',notes,'Transporte: ' || (s.payload->>'transport'),CASE WHEN nullif(s.payload->>'purposeOther','') IS NOT NULL THEN 'Motivo informado: ' || (s.payload->>'purposeOther') END)
 WHERE id=rid;
 UPDATE public.external_fnrh_submissions SET status='vinculada',reservation_id=rid,resolved_at=now() WHERE id=s.id;
 RETURN rid;
END $$;
CREATE OR REPLACE FUNCTION public.receive_external_fnrh(_token text,_receipt uuid,_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE l public.external_fnrh_links; s public.external_fnrh_submissions; rm public.rooms; sid uuid; rid uuid; has_match boolean;
BEGIN
 IF coalesce(auth.jwt()->>'role','')<>'service_role' THEN RAISE EXCEPTION 'Sem permissão.' USING ERRCODE='42501'; END IF;
 SELECT * INTO l FROM public.external_fnrh_links WHERE token=_token AND active FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Link inválido ou desativado.'; END IF;
 SELECT * INTO s FROM public.external_fnrh_submissions WHERE link_id=l.id AND receipt=_receipt;
 IF FOUND THEN RETURN jsonb_build_object('status',s.status,'receipt',s.receipt); END IF;
 IF (SELECT count(*) FROM public.external_fnrh_submissions WHERE link_id=l.id AND created_at>now()-interval '1 hour')>=30 THEN RAISE EXCEPTION 'Muitas fichas recebidas. Aguarde e tente novamente.'; END IF;
 IF jsonb_typeof(_payload->'people')<>'array' OR jsonb_array_length(_payload->'people') NOT BETWEEN 1 AND 30 OR octet_length(_payload::text)>100000 OR (_payload->>'checkOut')::date<=(_payload->>'checkIn')::date OR (_payload->>'checkOut')::date<=(now() AT TIME ZONE 'America/Sao_Paulo')::date THEN RAISE EXCEPTION 'Ficha inválida.'; END IF;
 INSERT INTO public.external_fnrh_submissions(user_id,link_id,receipt,payload) VALUES(l.user_id,l.id,_receipt,_payload) RETURNING id INTO sid;
 SELECT EXISTS(SELECT 1 FROM public.reservations WHERE user_id=l.user_id AND status IN ('pre_reserva','confirmada','hospedado') AND ((nullif(_payload->>'locator','') IS NOT NULL AND (ota_locator=_payload->>'locator' OR external_uid=_payload->>'locator')) OR (check_in=(_payload->>'checkIn')::date AND check_out=(_payload->>'checkOut')::date AND public.external_fnrh_name(guest_name)=public.external_fnrh_name(_payload->'people'->0->>'full_name')))) INTO has_match;
 IF NOT has_match AND nullif(_payload->>'roomId','') IS NOT NULL THEN
  SELECT * INTO rm FROM public.rooms WHERE id=(_payload->>'roomId')::uuid AND user_id=l.user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Acomodação inválida.'; END IF;
  IF jsonb_array_length(_payload->'people')>rm.capacity THEN RAISE EXCEPTION 'Quantidade de hóspedes excede a acomodação.'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.reservations WHERE room_id=rm.id AND status IN ('pre_reserva','confirmada','hospedado','bloqueio') AND check_in<(_payload->>'checkOut')::date AND check_out>(_payload->>'checkIn')::date) THEN rid := public.apply_external_fnrh(sid,NULL,rm.id); END IF;
 END IF;
 RETURN jsonb_build_object('status',CASE WHEN rid IS NULL THEN 'pendente' ELSE 'vinculada' END,'receipt',_receipt);
END $$;