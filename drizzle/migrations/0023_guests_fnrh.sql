CREATE TABLE public.guests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  full_name text NOT NULL CHECK (length(trim(full_name)) BETWEEN 1 AND 200),
  document text CHECK (document IS NULL OR length(document) BETWEEN 3 AND 30),
  document_type text NOT NULL DEFAULT 'cpf' CHECK (document_type IN ('cpf','passaporte','outro')),
  birth_date date,
  nationality text NOT NULL DEFAULT 'Brasileira',
  address text,
  phone text,
  email text,
  rg text,
  rg_issuer text,
  marketing_opt_in boolean NOT NULL DEFAULT false,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX guests_account_document ON public.guests(user_id, document) WHERE document IS NOT NULL;
CREATE INDEX guests_account_email ON public.guests(user_id, lower(email));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.guests TO authenticated;
GRANT ALL ON public.guests TO service_role;
ALTER TABLE public.guests ENABLE ROW LEVEL SECURITY;
CREATE POLICY guests_select ON public.guests FOR SELECT TO authenticated USING (user_id = public.account_owner());
CREATE POLICY guests_insert ON public.guests FOR INSERT TO authenticated WITH CHECK (user_id = public.account_owner());
CREATE POLICY guests_update ON public.guests FOR UPDATE TO authenticated USING (user_id = public.account_owner()) WITH CHECK (user_id = public.account_owner());
CREATE POLICY guests_delete ON public.guests FOR DELETE TO authenticated USING (user_id = public.account_owner() AND public.has_role(auth.uid(),'admin'));
CREATE TRIGGER guests_upd BEFORE UPDATE ON public.guests FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.reservations ADD COLUMN IF NOT EXISTS guest_id uuid REFERENCES public.guests(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS reservations_guest ON public.reservations(guest_id);

CREATE OR REPLACE FUNCTION public.normalize_guest_document(_doc text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
 SELECT CASE WHEN nullif(trim(coalesce(_doc,'')),'') IS NULL THEN NULL
   WHEN regexp_replace(_doc,'[^0-9]','','g') ~ '^[0-9]{11}$' AND _doc !~ '[A-Za-z]' THEN regexp_replace(_doc,'[^0-9]','','g')
   ELSE upper(regexp_replace(trim(_doc),'\s+','','g')) END $$;

-- Links every guest reservation (site, check-in, manual) to one client record matched by document, then e-mail.
CREATE OR REPLACE FUNCTION public.link_reservation_guest() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _doc text := public.normalize_guest_document(NEW.guest_document); _mail text := nullif(lower(trim(coalesce(NEW.guest_email,''))),''); _g public.guests;
BEGIN
 IF NEW.status = 'bloqueio' OR NEW.import_feed_id IS NOT NULL OR length(trim(coalesce(NEW.guest_name,''))) = 0 THEN RETURN NEW; END IF;
 IF _doc IS NOT NULL THEN SELECT * INTO _g FROM public.guests WHERE user_id = NEW.user_id AND document = _doc; END IF;
 IF _g.id IS NULL AND _doc IS NOT NULL AND NEW.guest_id IS NOT NULL THEN
  UPDATE public.guests SET document = _doc, document_type = CASE WHEN _doc ~ '^[0-9]{11}$' THEN 'cpf' ELSE 'passaporte' END WHERE id = NEW.guest_id AND document IS NULL RETURNING * INTO _g;
 END IF;
 IF _g.id IS NULL AND _mail IS NOT NULL THEN SELECT * INTO _g FROM public.guests WHERE user_id = NEW.user_id AND lower(email) = _mail AND (document IS NULL OR _doc IS NULL OR document = _doc) ORDER BY updated_at DESC LIMIT 1; END IF;
 IF _g.id IS NULL THEN
  INSERT INTO public.guests(user_id, full_name, document, document_type, phone, email)
  VALUES (NEW.user_id, left(trim(NEW.guest_name),200), _doc, CASE WHEN _doc IS NULL OR _doc ~ '^[0-9]{11}$' THEN 'cpf' ELSE 'passaporte' END, nullif(NEW.guest_phone,''), _mail) RETURNING * INTO _g;
 ELSE
  UPDATE public.guests SET full_name = left(trim(NEW.guest_name),200), phone = coalesce(nullif(NEW.guest_phone,''), phone), email = coalesce(_mail, email), document = coalesce(document, _doc) WHERE id = _g.id;
 END IF;
 NEW.guest_id := _g.id;
 RETURN NEW;
END $$;
CREATE TRIGGER link_reservation_guest BEFORE INSERT OR UPDATE OF guest_name, guest_document, guest_email, guest_phone, status ON public.reservations FOR EACH ROW EXECUTE FUNCTION public.link_reservation_guest();

UPDATE public.reservations SET guest_name = guest_name WHERE status <> 'bloqueio' AND import_feed_id IS NULL AND guest_id IS NULL;