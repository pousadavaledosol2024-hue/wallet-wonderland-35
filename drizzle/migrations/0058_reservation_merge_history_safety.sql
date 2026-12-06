ALTER TABLE public.reservations ADD COLUMN IF NOT EXISTS merged_into uuid REFERENCES public.reservations(id);
ALTER TABLE public.reservations ADD COLUMN IF NOT EXISTS resolution_history jsonb NOT NULL DEFAULT '[]'::jsonb;
CREATE INDEX IF NOT EXISTS reservations_merged_into ON public.reservations(merged_into);
COMMENT ON COLUMN public.reservations.resolution_history IS 'Account-private audit snapshots before staff-confirmed reservation corrections.';
CREATE OR REPLACE FUNCTION public.audit_reservation_resolution() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.room_id IS DISTINCT FROM OLD.room_id THEN
  IF EXISTS(SELECT 1 FROM public.rooms WHERE id=NEW.room_id AND capacity<NEW.guests_count) THEN RAISE EXCEPTION 'A quantidade de hóspedes excede a capacidade do novo quarto.' USING ERRCODE='22023'; END IF;
  NEW.resolution_history := coalesce(OLD.resolution_history,'[]'::jsonb) || jsonb_build_array(jsonb_build_object('action','move','at',now(),'actor',auth.uid(),'before',to_jsonb(OLD)-'resolution_history','room_after',NEW.room_id));
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER audit_reservation_resolution BEFORE UPDATE OF room_id ON public.reservations FOR EACH ROW EXECUTE FUNCTION public.audit_reservation_resolution();
CREATE OR REPLACE FUNCTION public.merge_reservations(_keep uuid, _duplicate uuid, _total numeric DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE k public.reservations; d public.reservations; paid numeric; total numeric; feed uuid; uid text; primary_id uuid; hist jsonb;
BEGIN
 IF auth.uid() IS NULL OR (NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND account_id=public.account_owner()) AND auth.uid()<>public.account_owner()) THEN RAISE EXCEPTION 'Sem acesso à conta' USING ERRCODE='42501'; END IF;
 IF _keep IS NULL OR _duplicate IS NULL OR _keep=_duplicate THEN RAISE EXCEPTION 'Escolha dois registros diferentes.' USING ERRCODE='22023'; END IF;
 PERFORM id FROM public.reservations WHERE id IN (_keep,_duplicate) ORDER BY id FOR UPDATE;
 SELECT * INTO k FROM public.reservations WHERE id=_keep AND user_id=public.account_owner();
 SELECT * INTO d FROM public.reservations WHERE id=_duplicate AND user_id=public.account_owner();
 IF k.id IS NULL OR d.id IS NULL THEN RAISE EXCEPTION 'Reservas não encontradas nesta conta.' USING ERRCODE='22023'; END IF;
 IF k.status NOT IN ('pre_reserva','confirmada','hospedado') OR k.merged_into IS NOT NULL THEN RAISE EXCEPTION 'A reserva principal precisa estar em aberto.' USING ERRCODE='22023'; END IF;
 IF d.status NOT IN ('pre_reserva','confirmada','bloqueio') OR (d.status='bloqueio' AND d.import_feed_id IS NULL) OR d.merged_into IS NOT NULL THEN RAISE EXCEPTION 'Mantenha como principal a reserva que já fez check-in. O duplicado precisa estar em aberto.' USING ERRCODE='22023'; END IF;
 IF k.room_id<>d.room_id OR NOT(k.check_in<d.check_out AND d.check_in<k.check_out) THEN RAISE EXCEPTION 'Só é possível unificar registros do mesmo quarto com datas sobrepostas.' USING ERRCODE='22023'; END IF;
 PERFORM id FROM public.rooms WHERE id=k.room_id FOR UPDATE;
 IF k.import_feed_id IS NOT NULL AND d.import_feed_id IS NOT NULL THEN RAISE EXCEPTION 'Os dois registros vieram de canais. Resolva a duplicidade no canal ou troque o quarto.' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.orders WHERE reservation_id=d.id) THEN RAISE EXCEPTION 'O duplicado tem comandas. Mantenha-o como reserva principal.' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.fiscal_documents WHERE reservation_id=d.id) AND EXISTS(SELECT 1 FROM public.fiscal_documents WHERE reservation_id=k.id) THEN RAISE EXCEPTION 'Os dois registros têm documento fiscal. Preserve ambos e troque o quarto.' USING ERRCODE='22023'; END IF;
 IF k.company_id IS NOT NULL AND d.company_id IS NOT NULL AND k.company_id<>d.company_id THEN RAISE EXCEPTION 'As empresas pagadoras são diferentes. Confira os registros antes de unificar.' USING ERRCODE='22023'; END IF;
 paid:=k.paid_amount+d.paid_amount; total:=round(coalesce(_total,CASE WHEN k.total_amount>0 THEN k.total_amount ELSE d.total_amount END),2);
 IF total IS NULL OR total<paid OR total<0 OR total>1000000 OR total::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'O valor da única estadia deve ser válido e não pode ficar abaixo do total recebido nos dois registros (R$ %). Confira recebimentos duplicados no Caixa.',paid USING ERRCODE='22023'; END IF;
 feed:=coalesce(k.import_feed_id,d.import_feed_id); uid:=CASE WHEN k.import_feed_id IS NOT NULL THEN k.external_uid ELSE d.external_uid END;
 primary_id:=coalesce(k.guest_id,d.guest_id);
 hist:=jsonb_build_object('action','merge','at',now(),'actor',auth.uid(),'keep_before',to_jsonb(k)-'resolution_history','duplicate_before',to_jsonb(d)-'resolution_history','occupants_before',(SELECT coalesce(jsonb_agg(to_jsonb(g)),'[]'::jsonb) FROM public.reservation_guests g WHERE reservation_id IN(k.id,d.id)));
 UPDATE public.reservations SET status='cancelada' WHERE id=d.id;
 UPDATE public.reservations SET import_feed_id=NULL,external_uid=NULL,total_amount=0,paid_amount=0,merged_into=k.id,resolution_history=d.resolution_history||jsonb_build_array(hist),notes=concat_ws(E'\n',d.notes,'Registro unificado com '||k.guest_name||' ('||k.id||'). Histórico e valores anteriores preservados.') WHERE id=d.id;
 UPDATE public.reservation_guests t SET fnrh_snapshot=coalesce(s.fnrh_snapshot,'{}'::jsonb)||coalesce(t.fnrh_snapshot,'{}'::jsonb) FROM public.reservation_guests s WHERE t.reservation_id=k.id AND s.reservation_id=d.id AND t.guest_id=s.guest_id AND s.fnrh_snapshot IS NOT NULL;
 UPDATE public.reservation_guests SET reservation_id=k.id,is_primary=false WHERE reservation_id=d.id AND guest_id NOT IN(SELECT guest_id FROM public.reservation_guests WHERE reservation_id=k.id);
 UPDATE public.fnrh_submissions SET reservation_id=k.id WHERE reservation_id=d.id;
 UPDATE public.external_fnrh_submissions SET reservation_id=k.id WHERE reservation_id=d.id;
 UPDATE public.fiscal_documents SET reservation_id=k.id WHERE reservation_id=d.id;
 PERFORM set_config('app.reservation_merge','on',true);
 UPDATE public.transactions SET reservation_id=k.id WHERE reservation_id=d.id;
 PERFORM set_config('app.reservation_merge','',true);
 UPDATE public.reservations SET import_feed_id=feed,external_uid=uid,source=CASE WHEN k.import_feed_id IS NULL AND d.import_feed_id IS NOT NULL THEN d.source ELSE k.source END,origin_kind=CASE WHEN feed IS NOT NULL THEN 'ota' ELSE coalesce(k.origin_kind,d.origin_kind) END,ota_locator=coalesce(nullif(k.ota_locator,''),nullif(d.ota_locator,'')),company_id=coalesce(k.company_id,d.company_id),payment_proof_path=coalesce(k.payment_proof_path,d.payment_proof_path),travel_purpose=coalesce(k.travel_purpose,d.travel_purpose),precheckin_completed_at=coalesce(k.precheckin_completed_at,d.precheckin_completed_at),guests_count=greatest(k.guests_count,d.guests_count),payment_method=coalesce(k.payment_method,d.payment_method),total_amount=total,paid_amount=paid,
 fnrh_status=CASE WHEN d.fnrh_status='enviado' AND k.fnrh_status<>'enviado' THEN d.fnrh_status ELSE k.fnrh_status END,fnrh_protocol=CASE WHEN d.fnrh_status='enviado' AND k.fnrh_status<>'enviado' THEN d.fnrh_protocol ELSE k.fnrh_protocol END,fnrh_sent_at=CASE WHEN d.fnrh_status='enviado' AND k.fnrh_status<>'enviado' THEN d.fnrh_sent_at ELSE k.fnrh_sent_at END,fnrh_error=CASE WHEN d.fnrh_status='enviado' THEN NULL ELSE k.fnrh_error END,resolution_history=k.resolution_history||jsonb_build_array(hist),
 notes=concat_ws(E'\n',k.notes,CASE WHEN d.notes IS DISTINCT FROM k.notes THEN d.notes END,'Unificada com '||d.guest_name||' ('||d.id||').') WHERE id=k.id;
 IF k.guest_id IS NULL AND d.guest_id IS NOT NULL THEN UPDATE public.reservations SET guest_id=d.guest_id,guest_name=d.guest_name,guest_document=d.guest_document,guest_phone=d.guest_phone,guest_email=d.guest_email WHERE id=k.id; END IF;
 UPDATE public.reservation_guests SET is_primary=(guest_id=primary_id) WHERE reservation_id=k.id AND primary_id IS NOT NULL;
 -- Only the adopted feed event is resolved. Other overlaps remain visible until staff resolve them.
 DELETE FROM public.ical_conflicts WHERE user_id=k.user_id AND feed_id=feed AND external_uid=uid;
 RETURN k.id;
END $$;
REVOKE EXECUTE ON FUNCTION public.merge_reservations(uuid,uuid,numeric) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.merge_reservations(uuid,uuid,numeric) TO authenticated,service_role;