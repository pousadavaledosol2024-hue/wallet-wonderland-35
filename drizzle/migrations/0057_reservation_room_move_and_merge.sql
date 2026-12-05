CREATE OR REPLACE FUNCTION public.transaction_cash_ledger()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE r public.cash_registers; BEGIN
-- Merging duplicate reservations only re-links a receipt to the surviving stay; amounts, status and cash data must be identical.
IF TG_OP='UPDATE' AND current_setting('app.reservation_merge',true)='on' AND (to_jsonb(NEW) - 'reservation_id' - 'updated_at') = (to_jsonb(OLD) - 'reservation_id' - 'updated_at') THEN RETURN NEW; END IF;
IF TG_OP IN('DELETE','UPDATE') THEN
IF EXISTS(SELECT 1 FROM public.cash_movements WHERE transaction_id=OLD.id) THEN
IF TG_OP='UPDATE' AND current_setting('app.cash_correction',true)=OLD.id::text AND auth.uid() IS NOT NULL AND public.has_role(auth.uid(),'admin') AND EXISTS(SELECT 1 FROM public.cash_registers WHERE id=OLD.cash_register_id AND user_id=public.account_owner() AND status='aberto' AND reopened_at IS NOT NULL) THEN RETURN NEW; END IF;
RAISE EXCEPTION 'Lançamento conciliado no caixa não pode ser editado ou excluído'; END IF;
IF TG_OP='DELETE' THEN RETURN OLD; END IF; END IF;
IF NEW.status='pago' AND NEW.amount>0 AND (TG_OP='INSERT' OR OLD.status<>'pago') THEN SELECT * INTO r FROM public.cash_registers WHERE user_id=NEW.user_id AND status='aberto' FOR UPDATE; IF FOUND THEN NEW.cash_register_id:=r.id; END IF; END IF; RETURN NEW; END $function$;

CREATE OR REPLACE FUNCTION public.move_reservation_room(_reservation uuid, _room uuid, _old_room_status text DEFAULT 'limpeza')
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.reservations; target public.rooms; origin_name text;
BEGIN
 IF auth.uid() IS NULL OR (NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND account_id=public.account_owner()) AND auth.uid()<>public.account_owner()) THEN RAISE EXCEPTION 'Sem acesso à conta' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM public.reservations WHERE id=_reservation FOR UPDATE;
 IF NOT FOUND OR r.user_id<>public.account_owner() OR r.status NOT IN ('pre_reserva','confirmada','hospedado') THEN RAISE EXCEPTION 'Só reservas em aberto podem trocar de quarto.' USING ERRCODE='22023'; END IF;
 IF r.room_id=_room THEN RAISE EXCEPTION 'A reserva já está neste quarto.' USING ERRCODE='22023'; END IF;
 PERFORM id FROM public.rooms WHERE id IN (r.room_id,_room) ORDER BY id FOR UPDATE;
 SELECT * INTO target FROM public.rooms WHERE id=_room AND user_id=r.user_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Quarto inválido para esta conta.' USING ERRCODE='22023'; END IF;
 SELECT name INTO origin_name FROM public.rooms WHERE id=r.room_id;
 IF r.status='hospedado' THEN
  IF target.status<>'disponivel' THEN RAISE EXCEPTION 'O novo quarto precisa estar disponível (livre e limpo) para receber o hóspede.' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM public.reservations WHERE room_id=_room AND status='hospedado' AND id<>r.id) THEN RAISE EXCEPTION 'O novo quarto já possui hóspede.' USING ERRCODE='23P01'; END IF;
 END IF;
 -- The availability guard validates the destination dates and raises 23P01 when it is taken.
 UPDATE public.reservations SET room_id=_room,
  notes=concat_ws(E'\n',notes,'Quarto alterado de '||coalesce(origin_name,'—')||' para '||target.name||' em '||to_char(now() AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI')||'.')
  WHERE id=r.id;
 IF r.status='hospedado' THEN
  UPDATE public.rooms SET status='ocupado' WHERE id=_room;
  UPDATE public.rooms SET status=CASE WHEN _old_room_status='disponivel' THEN 'disponivel' ELSE 'limpeza' END
   WHERE id=r.room_id AND status='ocupado' AND NOT EXISTS(SELECT 1 FROM public.reservations WHERE room_id=r.room_id AND status='hospedado' AND id<>r.id);
 END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.merge_reservations(_keep uuid, _duplicate uuid, _total numeric DEFAULT NULL)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE k public.reservations; d public.reservations; _paid numeric; _tot numeric; _feed uuid; _uid text; _stamp text := to_char(now() AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI');
BEGIN
 IF auth.uid() IS NULL OR (NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND account_id=public.account_owner()) AND auth.uid()<>public.account_owner()) THEN RAISE EXCEPTION 'Sem acesso à conta' USING ERRCODE='42501'; END IF;
 IF _keep IS NULL OR _duplicate IS NULL OR _keep=_duplicate THEN RAISE EXCEPTION 'Escolha dois registros diferentes.' USING ERRCODE='22023'; END IF;
 PERFORM id FROM public.reservations WHERE id IN (_keep,_duplicate) ORDER BY id FOR UPDATE;
 SELECT * INTO k FROM public.reservations WHERE id=_keep AND user_id=public.account_owner();
 SELECT * INTO d FROM public.reservations WHERE id=_duplicate AND user_id=public.account_owner();
 IF k.id IS NULL OR d.id IS NULL THEN RAISE EXCEPTION 'Reservas não encontradas nesta conta.' USING ERRCODE='22023'; END IF;
 IF k.status NOT IN ('pre_reserva','confirmada','hospedado') THEN RAISE EXCEPTION 'A reserva mantida precisa estar em aberto.' USING ERRCODE='22023'; END IF;
 IF NOT (d.status IN ('pre_reserva','confirmada') OR (d.status='bloqueio' AND d.import_feed_id IS NOT NULL)) THEN RAISE EXCEPTION 'O registro duplicado precisa estar em aberto e sem check-in. Mantenha como principal a reserva que já fez check-in.' USING ERRCODE='22023'; END IF;
 IF k.room_id<>d.room_id OR NOT (k.check_in<d.check_out AND d.check_in<k.check_out) THEN RAISE EXCEPTION 'Só é possível unificar registros do mesmo quarto com datas sobrepostas.' USING ERRCODE='22023'; END IF;
 IF k.import_feed_id IS NOT NULL AND d.import_feed_id IS NOT NULL THEN RAISE EXCEPTION 'Os dois registros vieram de canais. Troque o quarto de um deles ou resolva a duplicidade no canal.' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.orders WHERE reservation_id=d.id) THEN RAISE EXCEPTION 'O registro duplicado tem comandas. Mantenha-o como reserva principal.' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.fiscal_documents WHERE reservation_id=d.id) AND EXISTS(SELECT 1 FROM public.fiscal_documents WHERE reservation_id=k.id) THEN RAISE EXCEPTION 'Os dois registros têm nota fiscal registrada. Mantenha os registros separados e troque o quarto de um deles.' USING ERRCODE='22023'; END IF;
 _paid := k.paid_amount+d.paid_amount;
 _tot := round(coalesce(_total, CASE WHEN k.total_amount>0 THEN k.total_amount ELSE d.total_amount END),2);
 IF _tot IS NULL OR _tot<0 OR _tot>1000000 OR _tot::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Valor da estadia inválido.' USING ERRCODE='22023'; END IF;
 IF _paid>_tot THEN RAISE EXCEPTION 'O valor da estadia (R$ %) não pode ficar abaixo do total já recebido nos dois registros (R$ %).', replace(to_char(_tot,'FM999999990.00'),'.',','), replace(to_char(_paid,'FM999999990.00'),'.',',') USING ERRCODE='22023'; END IF;
 _feed := d.import_feed_id; _uid := d.external_uid;

 -- Release the duplicate first: while it is still channel-managed the guest-linking trigger skips it, then its channel identity and money are cleared.
 UPDATE public.reservations SET status='cancelada' WHERE id=d.id;
 UPDATE public.reservations SET import_feed_id=NULL, external_uid=NULL, total_amount=0, paid_amount=0,
  notes=concat_ws(E'\n',d.notes,'Registro duplicado unificado com a reserva de '||k.guest_name||' em '||_stamp||'. Valores transferidos: total R$ '||replace(to_char(d.total_amount,'FM999999990.00'),'.',',')||', recebido R$ '||replace(to_char(d.paid_amount,'FM999999990.00'),'.',',')||'.')
  WHERE id=d.id;

 -- Occupants, FNRH history, receipts and documents follow the surviving reservation.
 UPDATE public.reservation_guests t SET fnrh_snapshot=s.fnrh_snapshot FROM public.reservation_guests s
  WHERE t.reservation_id=k.id AND s.reservation_id=d.id AND s.guest_id=t.guest_id AND t.fnrh_snapshot IS NULL AND s.fnrh_snapshot IS NOT NULL;
 UPDATE public.reservation_guests SET reservation_id=k.id, is_primary=false
  WHERE reservation_id=d.id AND guest_id NOT IN (SELECT guest_id FROM public.reservation_guests WHERE reservation_id=k.id);
 UPDATE public.fnrh_submissions SET reservation_id=k.id WHERE reservation_id=d.id;
 UPDATE public.external_fnrh_submissions SET reservation_id=k.id WHERE reservation_id=d.id;
 UPDATE public.fiscal_documents SET reservation_id=k.id WHERE reservation_id=d.id;
 PERFORM set_config('app.reservation_merge','on',true);
 UPDATE public.transactions SET reservation_id=k.id WHERE reservation_id=d.id;
 PERFORM set_config('app.reservation_merge','',true);

 UPDATE public.reservations SET
  import_feed_id=coalesce(k.import_feed_id,_feed),
  external_uid=CASE WHEN k.import_feed_id IS NOT NULL THEN k.external_uid ELSE _uid END,
  source=CASE WHEN k.import_feed_id IS NULL AND _feed IS NOT NULL THEN coalesce(d.source,k.source) ELSE k.source END,
  origin_kind=CASE WHEN coalesce(k.import_feed_id,_feed) IS NOT NULL THEN 'ota' ELSE k.origin_kind END,
  ota_locator=coalesce(nullif(trim(k.ota_locator),''),nullif(trim(d.ota_locator),'')),
  travel_purpose=coalesce(k.travel_purpose,d.travel_purpose),
  precheckin_completed_at=coalesce(k.precheckin_completed_at,d.precheckin_completed_at),
  guests_count=greatest(k.guests_count,d.guests_count),
  payment_method=coalesce(k.payment_method,d.payment_method),
  total_amount=_tot, paid_amount=_paid,
  fnrh_status=CASE WHEN d.fnrh_status='enviado' AND k.fnrh_status<>'enviado' THEN 'enviado' ELSE k.fnrh_status END,
  fnrh_protocol=CASE WHEN d.fnrh_status='enviado' AND k.fnrh_status<>'enviado' THEN d.fnrh_protocol ELSE k.fnrh_protocol END,
  fnrh_sent_at=CASE WHEN d.fnrh_status='enviado' AND k.fnrh_status<>'enviado' THEN d.fnrh_sent_at ELSE k.fnrh_sent_at END,
  fnrh_error=CASE WHEN d.fnrh_status='enviado' AND k.fnrh_status<>'enviado' THEN NULL ELSE k.fnrh_error END,
  notes=concat_ws(E'\n',k.notes,CASE WHEN d.notes IS DISTINCT FROM k.notes THEN d.notes END,'Unificada com o registro "'||d.guest_name||'"'||coalesce(' ('||d.source||')','')||' em '||_stamp||'.')
  WHERE id=k.id;
 -- Guest identity: the surviving reservation keeps its own guest; it only adopts the duplicate's when it has none, or fills blank contacts.
 IF k.guest_id IS NULL AND d.guest_id IS NOT NULL THEN
  UPDATE public.reservations SET guest_id=d.guest_id, guest_name=d.guest_name, guest_document=d.guest_document, guest_phone=d.guest_phone, guest_email=d.guest_email, company_id=coalesce(k.company_id,d.company_id) WHERE id=k.id;
 ELSIF (k.guest_phone IS NULL AND d.guest_phone IS NOT NULL) OR (k.guest_email IS NULL AND d.guest_email IS NOT NULL) OR (k.guest_document IS NULL AND d.guest_document IS NOT NULL AND d.guest_id IS NOT DISTINCT FROM k.guest_id) THEN
  UPDATE public.reservations SET guest_phone=coalesce(k.guest_phone,d.guest_phone), guest_email=coalesce(k.guest_email,d.guest_email),
   guest_document=CASE WHEN k.guest_document IS NULL AND d.guest_id IS NOT DISTINCT FROM k.guest_id THEN d.guest_document ELSE k.guest_document END WHERE id=k.id;
 END IF;
 DELETE FROM public.ical_conflicts WHERE user_id=k.user_id AND room_id=k.room_id AND (k.id=ANY(panel_reservation_ids) OR d.id=ANY(panel_reservation_ids) OR (feed_id=_feed AND external_uid=_uid));
 RETURN k.id;
END $function$;

REVOKE EXECUTE ON FUNCTION public.move_reservation_room(uuid, uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.move_reservation_room(uuid, uuid, text) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.merge_reservations(uuid, uuid, numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.merge_reservations(uuid, uuid, numeric) TO authenticated, service_role;