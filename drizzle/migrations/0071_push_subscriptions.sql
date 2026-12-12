-- 0071: Notificações push de pedidos do cardápio.
-- Nova tabela public.push_subscriptions: cada linha é um aparelho do
-- operador (celular ou computador) que ativou as notificações no
-- painel. Guarda o endpoint do serviço de push e as chaves públicas
-- da assinatura (p256dh/auth) — sem elas o servidor não consegue
-- entregar a notificação. Não guarda dado de hóspede.
-- RLS por conta (user_id = public.account_owner(), mesmo padrão de
-- site_reviews / whatsapp_outbox); leitura e escrita para a equipe da
-- conta (admin e recepção). O endpoint é único: reassinar no mesmo
-- aparelho atualiza a linha em vez de duplicar. Assinaturas expiradas
-- (404/410 no envio) são removidas pelo servidor.
-- O loop da policy restritiva AAL2 da 0066 é repetido aqui: tabelas
-- criadas depois da 0066 não teriam a trava. O loop é idempotente
-- (DROP POLICY IF EXISTS).
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  endpoint TEXT NOT NULL UNIQUE CHECK (length(endpoint) BETWEEN 10 AND 2048),
  p256dh TEXT NOT NULL CHECK (length(p256dh) BETWEEN 10 AND 512),
  auth TEXT NOT NULL CHECK (length(auth) BETWEEN 5 AND 512),
  device_label TEXT CHECK (device_label IS NULL OR length(btrim(device_label)) BETWEEN 1 AND 120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_subscriptions TO authenticated;
GRANT ALL ON public.push_subscriptions TO service_role;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Push subscriptions account read"
  ON public.push_subscriptions FOR SELECT TO authenticated
  USING (user_id = public.account_owner());
CREATE POLICY "Push subscriptions account write"
  ON public.push_subscriptions FOR ALL TO authenticated
  USING (user_id = public.account_owner())
  WITH CHECK (user_id = public.account_owner());
CREATE INDEX push_subscriptions_user_idx
  ON public.push_subscriptions (user_id);
DO $$
DECLARE t text;
BEGIN
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' AND rowsecurity LOOP
  EXECUTE format('DROP POLICY IF EXISTS "require_aal2_when_enrolled" ON public.%I', t);
  EXECUTE format('CREATE POLICY "require_aal2_when_enrolled" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.mfa_satisfied()) WITH CHECK (public.mfa_satisfied())', t);
 END LOOP;
END $$;
