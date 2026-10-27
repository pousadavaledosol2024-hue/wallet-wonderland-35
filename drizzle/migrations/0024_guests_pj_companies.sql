ALTER TABLE public.guests ADD COLUMN person_type text NOT NULL DEFAULT 'pf' CHECK (person_type IN ('pf','pj')),
 ADD COLUMN trade_name text, ADD COLUMN state_registration text, ADD COLUMN contact_name text;
ALTER TABLE public.reservations ADD COLUMN company_id uuid REFERENCES public.guests(id) ON DELETE SET NULL;
CREATE INDEX reservations_company_id_idx ON public.reservations(company_id);

CREATE OR REPLACE FUNCTION public.normalize_guest_document(_doc text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
 SELECT CASE WHEN nullif(trim(coalesce(_doc,'')),'') IS NULL THEN NULL
   WHEN regexp_replace(_doc,'[^0-9]','','g') ~ '^([0-9]{11}|[0-9]{14})$' AND _doc !~ '[A-Za-z]' THEN regexp_replace(_doc,'[^0-9]','','g')
   ELSE upper(regexp_replace(trim(_doc),'\s+','','g')) END $$;

-- Guests (PF) are matched by document/e-mail; a paying company (PJ) must be a PJ client of the same account.
CREATE OR REPLACE FUNCTION public.link_reservation_guest() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _doc text := public.normalize_guest_document(NEW.guest_document); _mail text := nullif(lower(trim(coalesce(NEW.guest_email,''))),''); _g public.guests;
BEGIN
 IF NEW.company_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.guests WHERE id = NEW.company_id AND user_id = NEW.user_id AND person_type = 'pj') THEN
  RAISE EXCEPTION 'Empresa pagadora inválida' USING ERRCODE = '22023';
 END IF;
 IF NEW.status = 'bloqueio' OR NEW.import_feed_id IS NOT NULL OR length(trim(coalesce(NEW.guest_name,''))) = 0 THEN RETURN NEW; END IF;
 IF _doc IS NOT NULL THEN SELECT * INTO _g FROM public.guests WHERE user_id = NEW.user_id AND document = _doc AND person_type = 'pf'; END IF;
 IF _g.id IS NULL AND _doc IS NOT NULL AND NEW.guest_id IS NOT NULL THEN
  UPDATE public.guests SET document = _doc, document_type = CASE WHEN _doc ~ '^[0-9]{11}$' THEN 'cpf' ELSE 'passaporte' END WHERE id = NEW.guest_id AND document IS NULL AND person_type = 'pf' RETURNING * INTO _g;
 END IF;
 IF _g.id IS NULL AND _mail IS NOT NULL THEN SELECT * INTO _g FROM public.guests WHERE user_id = NEW.user_id AND person_type = 'pf' AND lower(email) = _mail AND (document IS NULL OR _doc IS NULL OR document = _doc) ORDER BY updated_at DESC LIMIT 1; END IF;
 IF _g.id IS NULL THEN
  INSERT INTO public.guests(user_id, full_name, document, document_type, phone, email)
  VALUES (NEW.user_id, left(trim(NEW.guest_name),200), _doc, CASE WHEN _doc IS NULL OR _doc ~ '^[0-9]{11}$' THEN 'cpf' ELSE 'passaporte' END, nullif(NEW.guest_phone,''), _mail) RETURNING * INTO _g;
 ELSE
  UPDATE public.guests SET full_name = left(trim(NEW.guest_name),200), phone = coalesce(nullif(NEW.guest_phone,''), phone), email = coalesce(_mail, email), document = coalesce(document, _doc) WHERE id = _g.id;
 END IF;
 NEW.guest_id := _g.id;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS link_reservation_guest ON public.reservations;
CREATE TRIGGER link_reservation_guest BEFORE INSERT OR UPDATE OF guest_name, guest_document, guest_email, guest_phone, status, company_id ON public.reservations FOR EACH ROW EXECUTE FUNCTION public.link_reservation_guest();