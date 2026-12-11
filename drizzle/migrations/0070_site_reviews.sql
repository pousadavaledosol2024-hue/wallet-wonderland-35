-- 0070: Avaliações do Google no site público — cadastro no painel.
-- Nova tabela public.site_reviews: cada linha é uma avaliação copiada
-- do Google pelo operador (autor, nota, data, texto, fonte, ordem e
-- visível). O site público lê as visíveis por GET /api/avaliacoes e
-- mostra na seção "O que dizem nossos hóspedes". O autor é dado
-- público da avaliação: a tabela não guarda contato do autor.
-- RLS por conta (user_id = public.account_owner(), mesmo padrão de
-- message_templates / whatsapp_outbox); leitura e escrita liberadas
-- para a equipe da conta (admin e recepção), sem restrição de papel —
-- copiar avaliações é operação de recepção. A nota é 1–5 (CHECK) e a
-- ordem define a exibição (menor primeiro; empate, data mais recente).
-- O loop da policy restritiva AAL2 da 0066 é repetido aqui: tabelas
-- criadas depois da 0066 não teriam a trava. O loop é idempotente
-- (DROP POLICY IF EXISTS).
CREATE TABLE IF NOT EXISTS public.site_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  autor TEXT NOT NULL CHECK (length(btrim(autor)) BETWEEN 1 AND 120),
  nota INT NOT NULL CHECK (nota BETWEEN 1 AND 5),
  data DATE NOT NULL,
  texto TEXT NOT NULL CHECK (length(btrim(texto)) BETWEEN 1 AND 2000),
  fonte TEXT NOT NULL DEFAULT 'Google' CHECK (length(btrim(fonte)) BETWEEN 1 AND 80),
  ordem INT NOT NULL DEFAULT 0 CHECK (ordem >= 0),
  visivel BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_reviews TO authenticated;
GRANT ALL ON public.site_reviews TO service_role;
ALTER TABLE public.site_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Site reviews account read"
  ON public.site_reviews FOR SELECT TO authenticated
  USING (user_id = public.account_owner());
CREATE POLICY "Site reviews account write"
  ON public.site_reviews FOR ALL TO authenticated
  USING (user_id = public.account_owner())
  WITH CHECK (user_id = public.account_owner());
CREATE INDEX site_reviews_user_visible_order_idx
  ON public.site_reviews (user_id, visivel, ordem ASC, data DESC);
DO $$
DECLARE t text;
BEGIN
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' AND rowsecurity LOOP
  EXECUTE format('DROP POLICY IF EXISTS "require_aal2_when_enrolled" ON public.%I', t);
  EXECUTE format('CREATE POLICY "require_aal2_when_enrolled" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.mfa_satisfied()) WITH CHECK (public.mfa_satisfied())', t);
 END LOOP;
END $$;
