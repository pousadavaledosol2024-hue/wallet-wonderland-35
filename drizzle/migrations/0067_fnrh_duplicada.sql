-- 0067: ficha FNRH duplicada — o primeiro envio do pré-check-in deixava o
-- cadastro completo em Clientes e a ficha incompleta na reserva.
-- Causa raiz: (1) savePrecheckin escrevia os dados enviados em UM lugar só
-- (snapshot OU cadastro, nunca os dois); (2) o UPDATE final em reservations
-- disparava sync_reservation_primary_guest, que montava um esqueleto com
-- birth_date/address/rg NULOS; na leitura o ocupante é {...guest,
-- ...fnrh_snapshot}, então os nulos do snapshot escondiam o cadastro
-- completo e a ficha aparecia incompleta (e a FNRH recusava com "data de
-- nascimento ausente" / "informe o CEP").
-- (1) link_reservation_guest: antes de inserir um novo cadastro, casa também
-- pelo guest_id já vinculado à reserva. A correção de CPF no reenvio não
-- pode criar um segundo cadastro: o documento novo pertence ao hóspede já
-- vinculado — adota-o quando nenhum outro cadastro já o possui. Sem isso, o
-- trigger criava uma linha nova (só nome/documento/telefone/e-mail) e o
-- trigger de sincronização apagava o vínculo antigo com o snapshot completo.
-- (2) sync_reservation_primary_guest: o esqueleto com chaves nulas some. O
-- snapshot passa a ter SÓ a identidade enviada para esta estadia (nome,
-- documento, telefone, e-mail); birth_date, endereço, RG, nacionalidade e
-- tipo de documento passam a vir do cadastro (que o formulário de hóspedes
-- já preenche, com nacionalidade "Brasileira" por padrão). Isso preserva o
-- desenho de privacidade do teste public-booking-identity: o snapshot nunca
-- carrega birth_date/address do cadastro — ele só deixa de escondê-los.
-- (3) apply_external_fnrh: dedup por e-mail + nome normalizado quando a
-- pessoa não tem documento (ex.: criança). Antes, sem documento, cada
-- vínculo criava uma linha nova em guests. Patch no mesmo padrão das
-- migrations 0063/0064 (pg_get_functiondef + replace); falha alto se a
-- âncora não for encontrada, em vez de aplicar silenciosamente.
CREATE OR REPLACE FUNCTION public.link_reservation_guest() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _doc text := public.normalize_guest_document(NEW.guest_document); _mail text := nullif(lower(trim(coalesce(NEW.guest_email,''))),''); _g public.guests; _staff boolean := auth.uid() IS NOT NULL AND public.account_owner()=NEW.user_id;
BEGIN
 IF NEW.company_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.guests WHERE id=NEW.company_id AND user_id=NEW.user_id AND person_type='pj') THEN RAISE EXCEPTION 'Empresa pagadora inválida' USING ERRCODE='22023'; END IF;
 IF NEW.status='bloqueio' OR NEW.import_feed_id IS NOT NULL OR length(trim(coalesce(NEW.guest_name,'')))=0 THEN RETURN NEW; END IF;
 IF _doc IS NOT NULL THEN SELECT * INTO _g FROM public.guests WHERE user_id=NEW.user_id AND document=_doc AND person_type='pf'; END IF;
 IF _g.id IS NULL AND _doc IS NOT NULL AND NEW.guest_id IS NOT NULL AND _staff THEN
  UPDATE public.guests SET document=_doc, document_type=CASE WHEN _doc ~ '^[0-9]{11}$' THEN 'cpf' ELSE 'passaporte' END WHERE id=NEW.guest_id AND user_id=NEW.user_id AND document IS NULL AND person_type='pf' RETURNING * INTO _g;
 END IF;
 IF _g.id IS NULL AND _doc IS NOT NULL AND NEW.guest_id IS NOT NULL THEN
  SELECT * INTO _g FROM public.guests WHERE id=NEW.guest_id AND user_id=NEW.user_id AND person_type='pf';
  IF _g.id IS NOT NULL AND _g.document IS DISTINCT FROM _doc THEN
   IF EXISTS(SELECT 1 FROM public.guests WHERE user_id=NEW.user_id AND document=_doc AND person_type='pf' AND id<>_g.id) THEN _g := NULL;
   ELSE UPDATE public.guests SET document=_doc, document_type=CASE WHEN _doc ~ '^[0-9]{11}$' THEN 'cpf' ELSE 'passaporte' END WHERE id=_g.id AND user_id=NEW.user_id RETURNING * INTO _g; END IF;
  END IF;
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
  END IF;
  UPDATE public.reservation_guests SET is_primary=false WHERE reservation_id=NEW.id AND is_primary;
  INSERT INTO public.reservation_guests(user_id,reservation_id,guest_id,is_primary,fnrh_snapshot) VALUES(NEW.user_id,NEW.id,NEW.guest_id,true,_snapshot)
  ON CONFLICT(reservation_id,guest_id) DO UPDATE SET is_primary=true,fnrh_snapshot=CASE WHEN EXCLUDED.fnrh_snapshot IS NULL THEN reservation_guests.fnrh_snapshot ELSE coalesce(reservation_guests.fnrh_snapshot,'{}'::jsonb)||EXCLUDED.fnrh_snapshot END;
 END IF;
 RETURN NEW;
END $$;
DO $$ DECLARE definition text; fixed text; anchor text := '  IF doc IS NOT NULL THEN SELECT id INTO g FROM public.guests WHERE user_id=s.user_id AND person_type=''pf'' AND document=doc LIMIT 1; END IF;';
BEGIN
 SELECT pg_get_functiondef(oid) INTO definition FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='apply_external_fnrh';
 fixed := replace(definition, anchor, anchor || E'\n  IF g IS NULL AND doc IS NULL AND nullif(lower(trim(p->>''email'')),'''') IS NOT NULL THEN SELECT id INTO g FROM public.guests WHERE user_id=s.user_id AND person_type=''pf'' AND lower(email)=lower(trim(p->>''email'')) AND public.external_fnrh_name(full_name)=public.external_fnrh_name(p->>''full_name'') LIMIT 1; END IF;');
 IF fixed=definition THEN RAISE EXCEPTION 'Regra de dedup por documento da FNRH externa não encontrada'; END IF;
 EXECUTE fixed;
END $$;
