ALTER TABLE public.orders ADD COLUMN kitchen_status text CHECK (kitchen_status IN ('pendente','em_preparo','entregue')),
  ADD COLUMN origin text NOT NULL DEFAULT 'painel', ADD COLUMN order_notes text;
CREATE INDEX orders_kitchen_idx ON public.orders(user_id, kitchen_status) WHERE kitchen_status IS NOT NULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.order_items;

ALTER TABLE public.guests ADD COLUMN discount_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (discount_percent BETWEEN 0 AND 100),
  ADD COLUMN partner_status text NOT NULL DEFAULT 'ativa' CHECK (partner_status IN ('ativa','inativa')),
  ADD COLUMN signup_token uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN employer_id uuid REFERENCES public.guests(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX guests_signup_token ON public.guests(signup_token);
CREATE INDEX guests_employer ON public.guests(employer_id);

-- Companies (PJ) and their employees are visible only to administrators.
DROP POLICY guests_select ON public.guests;
DROP POLICY guests_insert ON public.guests;
DROP POLICY guests_update ON public.guests;
CREATE POLICY guests_select ON public.guests FOR SELECT TO authenticated USING (user_id = public.account_owner() AND ((person_type = 'pf' AND employer_id IS NULL) OR public.has_role(auth.uid(),'admin')));
CREATE POLICY guests_insert ON public.guests FOR INSERT TO authenticated WITH CHECK (user_id = public.account_owner() AND ((person_type = 'pf' AND employer_id IS NULL) OR public.has_role(auth.uid(),'admin')));
CREATE POLICY guests_update ON public.guests FOR UPDATE TO authenticated USING (user_id = public.account_owner() AND ((person_type = 'pf' AND employer_id IS NULL) OR public.has_role(auth.uid(),'admin'))) WITH CHECK (user_id = public.account_owner() AND ((person_type = 'pf' AND employer_id IS NULL) OR public.has_role(auth.uid(),'admin')));