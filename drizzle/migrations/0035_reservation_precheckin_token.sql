ALTER TABLE public.reservations ADD COLUMN precheckin_token text DEFAULT (replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-',''));
CREATE UNIQUE INDEX reservations_precheckin_token_key ON public.reservations(precheckin_token);
ALTER TABLE public.reservations ADD COLUMN precheckin_completed_at timestamptz;