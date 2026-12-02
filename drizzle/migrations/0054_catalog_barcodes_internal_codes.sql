ALTER TABLE public.products ADD COLUMN barcode text, ADD COLUMN internal_code text;
ALTER TABLE public.ingredients ADD COLUMN barcode text, ADD COLUMN internal_code text;

ALTER TABLE public.products
  ADD CONSTRAINT products_barcode_format CHECK (barcode IS NULL OR barcode ~ '^[0-9]{8,14}$'),
  ADD CONSTRAINT products_internal_code_format CHECK (internal_code IS NULL OR internal_code ~ '^INT-[0-9]{4,}$');
ALTER TABLE public.ingredients
  ADD CONSTRAINT ingredients_barcode_format CHECK (barcode IS NULL OR barcode ~ '^[0-9]{8,14}$'),
  ADD CONSTRAINT ingredients_internal_code_format CHECK (internal_code IS NULL OR internal_code ~ '^INT-[0-9]{4,}$');

-- Backfill existing rows in creation order, one shared sequence per account, without touching updated_at.
ALTER TABLE public.products DISABLE TRIGGER trg_prod_upd;
ALTER TABLE public.ingredients DISABLE TRIGGER trg_ing_upd;
WITH items AS (
  SELECT id, user_id, created_at, 'p' AS kind FROM public.products
  UNION ALL
  SELECT id, user_id, created_at, 'i' AS kind FROM public.ingredients
), numbered AS (
  SELECT id, kind, row_number() OVER (PARTITION BY user_id ORDER BY created_at, kind DESC, id) AS n FROM items
)
UPDATE public.products p SET internal_code = 'INT-' || CASE WHEN n < 10000 THEN lpad(n::text, 4, '0') ELSE n::text END
FROM numbered WHERE numbered.kind = 'p' AND numbered.id = p.id;
WITH items AS (
  SELECT id, user_id, created_at, 'p' AS kind FROM public.products
  UNION ALL
  SELECT id, user_id, created_at, 'i' AS kind FROM public.ingredients
), numbered AS (
  SELECT id, kind, row_number() OVER (PARTITION BY user_id ORDER BY created_at, kind DESC, id) AS n FROM items
)
UPDATE public.ingredients i SET internal_code = 'INT-' || CASE WHEN n < 10000 THEN lpad(n::text, 4, '0') ELSE n::text END
FROM numbered WHERE numbered.kind = 'i' AND numbered.id = i.id;
ALTER TABLE public.products ENABLE TRIGGER trg_prod_upd;
ALTER TABLE public.ingredients ENABLE TRIGGER trg_ing_upd;

CREATE UNIQUE INDEX products_account_barcode_active_key ON public.products (user_id, barcode) WHERE barcode IS NOT NULL AND active;
CREATE INDEX products_account_barcode_idx ON public.products (user_id, barcode) WHERE barcode IS NOT NULL;
CREATE UNIQUE INDEX products_account_internal_code_key ON public.products (user_id, internal_code) WHERE internal_code IS NOT NULL;
CREATE UNIQUE INDEX ingredients_account_barcode_key ON public.ingredients (user_id, barcode) WHERE barcode IS NOT NULL;
CREATE UNIQUE INDEX ingredients_account_internal_code_key ON public.ingredients (user_id, internal_code) WHERE internal_code IS NOT NULL;

-- Normalizes barcodes and assigns an immutable INT-#### code to items without a barcode.
CREATE OR REPLACE FUNCTION public.assign_catalog_code()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE _next integer;
BEGIN
  NEW.barcode := nullif(regexp_replace(coalesce(NEW.barcode, ''), '[\s.-]', '', 'g'), '');
  IF TG_OP = 'UPDATE' THEN
    NEW.internal_code := OLD.internal_code;
  ELSE
    NEW.internal_code := NULL;
  END IF;
  IF NEW.internal_code IS NULL AND NEW.barcode IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('catalog_code:' || NEW.user_id::text, 0));
    SELECT coalesce(max(n), 0) + 1 INTO _next FROM (
      SELECT substring(internal_code FROM 5)::integer AS n FROM public.products WHERE user_id = NEW.user_id AND internal_code IS NOT NULL
      UNION ALL
      SELECT substring(internal_code FROM 5)::integer FROM public.ingredients WHERE user_id = NEW.user_id AND internal_code IS NOT NULL
    ) codes;
    NEW.internal_code := 'INT-' || CASE WHEN _next < 10000 THEN lpad(_next::text, 4, '0') ELSE _next::text END;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.assign_catalog_code() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_products_catalog_code BEFORE INSERT OR UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.assign_catalog_code();
CREATE TRIGGER trg_ingredients_catalog_code BEFORE INSERT OR UPDATE ON public.ingredients FOR EACH ROW EXECUTE FUNCTION public.assign_catalog_code();