-- 0069: WhatsApp Etapa A (1 clique via wa.me) — registro de envios.
-- Nova tabela public.whatsapp_outbox: cada linha é uma mensagem preparada
-- (Etapa A) ou enfileirada (Etapa B futura) para um hóspede. A chave de
-- idempotência é (reservation_id, moment): o mesmo momento para a mesma
-- reserva só gera uma linha enquanto estiver preparada/enviada — duplo
-- clique não duplica o registro. Nenhum envio é feito pelo banco: a
-- Etapa A abre o wa.me no navegador do operador e marca a linha como
-- enviada; o registro aqui é "aberto para envio", sem confirmação de
-- entrega. O status 'simulado' existe para o teste no preview.
-- RLS por conta (user_id = public.account_owner(), mesmo padrão de
-- message_templates); leitura e escrita liberadas para a equipe da conta
-- (admin e recepção), sem restrição de papel — o envio em 1 clique é
-- operação de recepção. O loop da policy restritiva AAL2 da 0066 é
-- repetido aqui: tabelas criadas depois da 0066 não teriam a trava.
-- O loop é idempotente (DROP POLICY IF EXISTS).
CREATE TABLE IF NOT EXISTS public.whatsapp_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  reservation_id UUID NOT NULL REFERENCES public.reservations(id) ON DELETE CASCADE,
  guest_id UUID REFERENCES public.guests(id) ON DELETE SET NULL,
  moment TEXT NOT NULL CHECK (moment IN ('boas_vindas', 'pagamento', 'instrucoes', 'checkin', 'satisfacao', 'checkout', 'agradecimento', 'aniversario', 'confirmacao')),
  template_key TEXT NOT NULL CHECK (length(template_key) BETWEEN 1 AND 80),
  phone TEXT NOT NULL CHECK (length(phone) BETWEEN 10 AND 16),
  message TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 5000),
  channel TEXT NOT NULL DEFAULT 'wa_me_manual' CHECK (channel IN ('wa_me_manual', 'provider')),
  status TEXT NOT NULL DEFAULT 'preparado' CHECK (status IN ('preparado', 'enviado', 'falhou', 'simulado')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at TIMESTAMPTZ
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.whatsapp_outbox TO authenticated;
GRANT ALL ON public.whatsapp_outbox TO service_role;
ALTER TABLE public.whatsapp_outbox ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Outbox account read"
  ON public.whatsapp_outbox FOR SELECT TO authenticated
  USING (user_id = public.account_owner());
CREATE POLICY "Outbox account write"
  ON public.whatsapp_outbox FOR ALL TO authenticated
  USING (user_id = public.account_owner())
  WITH CHECK (user_id = public.account_owner());
CREATE UNIQUE INDEX whatsapp_outbox_idempotency_idx
  ON public.whatsapp_outbox (reservation_id, moment)
  WHERE status IN ('preparado', 'enviado');
CREATE INDEX whatsapp_outbox_user_created_idx
  ON public.whatsapp_outbox (user_id, created_at DESC);
DO $$
DECLARE t text;
BEGIN
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' AND rowsecurity LOOP
  EXECUTE format('DROP POLICY IF EXISTS "require_aal2_when_enrolled" ON public.%I', t);
  EXECUTE format('CREATE POLICY "require_aal2_when_enrolled" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.mfa_satisfied()) WITH CHECK (public.mfa_satisfied())', t);
 END LOOP;
END $$;
