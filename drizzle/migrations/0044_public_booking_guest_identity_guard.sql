CREATE OR REPLACE FUNCTION public.link_reservation_guest() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _doc text := public.normalize_guest_document(NEW.guest_document); _mail text := nullif(lower(trim(coalesce(NEW.guest_email,''))),''); _g public.guests; _staff boolean := auth.uid() IS NOT NULL AND public.account_owner()=NEW.user_id;
BEGIN
 IF NEW.company_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.guests WHERE id=NEW.company_id AND user_id=NEW.user_id AND person_type='pj') THEN RAISE EXCEPTION 'Empresa pagadora inválida' USING ERRCODE='22023'; END IF;
 IF NEW.status='bloqueio' OR NEW.import_feed_id IS NOT NULL OR length(trim(coalesce(NEW.guest_name,'')))=0 THEN RETURN NEW; END IF;
 IF _doc IS NOT NULL THEN SELECT * INTO _g FROM public.guests WHERE user_id=NEW.user_id AND document=_doc AND person_type='pf'; END IF;
 IF _g.id IS NULL AND _doc IS NOT NULL AND NEW.guest_id IS NOT NULL AND _staff THEN
  UPDATE public.guests SET document=_doc, document_type=CASE WHEN _doc ~ '^[0-9]{11}$' THEN 'cpf' ELSE 'passaporte' END WHERE id=NEW.guest_id AND user_id=NEW.user_id AND document IS NULL AND person_type='pf' RETURNING * INTO _g;
 END IF;
 IF _g.id IS NULL AND _mail IS NOT NULL THEN SELECT * INTO _g FROM public.guests WHERE user_id=NEW.user_id AND person_type='pf' AND lower(email)=_mail AND (document IS NULL OR _doc IS NULL OR document=_doc) ORDER BY updated_at DESC LIMIT 1; END IF;
 IF _g.id IS NULL THEN
  INSERT INTO public.guests(user_id,full_name,document,document_type,phone,email) VALUES(NEW.user_id,left(trim(NEW.guest_name),200),_doc,CASE WHEN _doc IS NULL OR _doc ~ '^[0-9]{11}$' THEN 'cpf' ELSE 'passaporte' END,nullif(NEW.guest_phone,''),_mail) ON CONFLICT(user_id,document) WHERE document IS NOT NULL DO NOTHING RETURNING * INTO _g;
  IF _g.id IS NULL THEN SELECT * INTO _g FROM public.guests WHERE user_id=NEW.user_id AND document=_doc AND person_type='pf'; END IF;
 ELSIF _staff THEN
  UPDATE public.guests SET full_name=left(trim(NEW.guest_name),200),phone=coalesce(nullif(NEW.guest_phone,''),phone),email=coalesce(_mail,email),document=coalesce(document,_doc) WHERE id=_g.id AND user_id=NEW.user_id;
 END IF;
 IF _g.id IS NULL THEN RAISE EXCEPTION 'Documento indisponível para cadastro de hóspede' USING ERRCODE='22023'; END IF;
 NEW.guest_id := _g.id;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.sync_reservation_primary_guest() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _snapshot jsonb; _prior jsonb;
BEGIN
 IF TG_OP='UPDATE' AND OLD.guest_id IS NOT NULL AND OLD.guest_id IS DISTINCT FROM NEW.guest_id THEN DELETE FROM public.reservation_guests WHERE reservation_id=NEW.id AND guest_id=OLD.guest_id AND is_primary; END IF;
 IF NEW.guest_id IS NOT NULL THEN
  SELECT fnrh_snapshot INTO _prior FROM public.reservation_guests WHERE reservation_id=NEW.id AND guest_id=NEW.guest_id;
  IF NEW.status IN ('pre_reserva','confirmada','hospedado') AND NEW.fnrh_status<>'enviado' AND (auth.uid() IS NULL OR _prior IS NOT NULL) THEN
   _snapshot := jsonb_build_object('full_name',NEW.guest_name,'document',public.normalize_guest_document(NEW.guest_document),'phone',NEW.guest_phone,'email',NEW.guest_email);
   IF _prior IS NULL THEN _snapshot := jsonb_build_object('document_type',CASE WHEN coalesce(public.normalize_guest_document(NEW.guest_document),'') ~ '^[0-9]{11}$' OR NEW.guest_document IS NULL THEN 'cpf' ELSE 'passaporte' END,'birth_date',NULL,'nationality','Brasileira','address',NULL,'rg',NULL,'rg_issuer',NULL) || _snapshot; END IF;
  END IF;
  UPDATE public.reservation_guests SET is_primary=false WHERE reservation_id=NEW.id AND is_primary;
  INSERT INTO public.reservation_guests(user_id,reservation_id,guest_id,is_primary,fnrh_snapshot) VALUES(NEW.user_id,NEW.id,NEW.guest_id,true,_snapshot)
  ON CONFLICT(reservation_id,guest_id) DO UPDATE SET is_primary=true,fnrh_snapshot=CASE WHEN EXCLUDED.fnrh_snapshot IS NULL THEN reservation_guests.fnrh_snapshot ELSE coalesce(reservation_guests.fnrh_snapshot,'{}'::jsonb)||EXCLUDED.fnrh_snapshot END;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sync_reservation_primary_guest ON public.reservations;
CREATE TRIGGER sync_reservation_primary_guest AFTER INSERT OR UPDATE OF guest_id,guest_name,guest_document,guest_email,guest_phone ON public.reservations FOR EACH ROW EXECUTE FUNCTION public.sync_reservation_primary_guest();