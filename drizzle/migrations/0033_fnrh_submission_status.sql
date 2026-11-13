ALTER TABLE public.reservations
  ADD COLUMN IF NOT EXISTS fnrh_status text NOT NULL DEFAULT 'pendente',
  ADD COLUMN IF NOT EXISTS fnrh_protocol text,
  ADD COLUMN IF NOT EXISTS fnrh_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS fnrh_error text;
ALTER TABLE public.reservations ADD CONSTRAINT reservations_fnrh_status_check CHECK (fnrh_status IN ('pendente','enviado','erro','aguardando_credenciais'));

CREATE TABLE public.fnrh_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  reservation_id uuid NOT NULL REFERENCES public.reservations(id) ON DELETE CASCADE,
  status text NOT NULL,
  trigger text NOT NULL,
  protocol text,
  message text,
  http_status int,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fnrh_submissions_reservation ON public.fnrh_submissions(reservation_id, created_at DESC);
GRANT SELECT, INSERT ON public.fnrh_submissions TO authenticated;
GRANT ALL ON public.fnrh_submissions TO service_role;
ALTER TABLE public.fnrh_submissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY fnrh_submissions_select ON public.fnrh_submissions FOR SELECT TO authenticated USING (user_id = public.account_owner());
CREATE POLICY fnrh_submissions_insert ON public.fnrh_submissions FOR INSERT TO authenticated WITH CHECK (user_id = public.account_owner());