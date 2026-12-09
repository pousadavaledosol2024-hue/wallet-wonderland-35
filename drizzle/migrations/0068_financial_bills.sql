-- 0068: Financeiro completo v1 — contas a pagar e a receber.
-- (1) Nova tabela public.financial_bills: um compromisso futuro com
-- vencimento (luz, fornecedor, repasse a receber). Hoje "pendente" é só
-- um status solto num lançamento manual, sem credor nem baixa — por isso
-- nada vencia de fato. A baixa cria UM lançamento pago em transactions e
-- preenche transaction_id (UNIQUE: uma conta só gera um lançamento).
-- "Vencido" é derivado (due_date < hoje e não pago), nunca guardado —
-- o CHECK aceita 'vencido' por compatibilidade, mas o código só escreve
-- a_vencer/pago/cancelado. A baixa NÃO vincula ao turno do Caixa: é
-- registro financeiro, não movimento de turno.
-- (2) reverse_transaction (0066) passa a aceitar o estorno de lançamento
-- de conta baixada (antes só conciliados por reserva/comanda podiam ser
-- estornados) e REABRE a conta dentro da mesma transação: status volta
-- a a_vencer e paid_at/paid_amount/transaction_id são limpos, sem
-- apagar o histórico. No preview, enquanto a 0068 não está aplicada, o
-- diálogo de estorno faz a reabertura pelo cliente.
-- (3) O loop da policy restritiva AAL2 da 0066 é repetido aqui: ele rodou
-- uma vez, na 0066, então tabelas criadas depois — como esta — não
-- teriam a trava. O loop é idempotente (DROP POLICY IF EXISTS).
CREATE TABLE IF NOT EXISTS public.financial_bills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('pagar', 'receber')),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  counterparty TEXT NOT NULL DEFAULT '',
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  due_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'a_vencer' CHECK (status IN ('a_vencer', 'vencido', 'pago', 'cancelado')),
  paid_at DATE,
  paid_amount NUMERIC(12,2),
  payment_method TEXT,
  business_unit TEXT NOT NULL DEFAULT 'geral',
  notes TEXT NOT NULL DEFAULT '',
  transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT financial_bills_transaction_unique UNIQUE (transaction_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.financial_bills TO authenticated;
GRANT ALL ON public.financial_bills TO service_role;
ALTER TABLE public.financial_bills ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own financial bills"
  ON public.financial_bills FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own financial bills"
  ON public.financial_bills FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own financial bills"
  ON public.financial_bills FOR UPDATE TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own financial bills"
  ON public.financial_bills FOR DELETE TO authenticated
  USING (auth.uid() = user_id);
CREATE INDEX financial_bills_user_due_date_idx ON public.financial_bills (user_id, due_date);
CREATE OR REPLACE FUNCTION public.reverse_transaction(_transaction uuid, _reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE orig public.transactions; rev public.transactions; _bill public.financial_bills;
BEGIN
 IF auth.uid() IS NULL OR (NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND account_id=public.account_owner()) AND auth.uid()<>public.account_owner()) THEN RAISE EXCEPTION 'Sem acesso à conta'; END IF;
 IF NOT public.mfa_satisfied() THEN RAISE EXCEPTION 'Confirme o segundo fator (2FA) para estornar.'; END IF;
 IF _reason IS NULL OR length(btrim(_reason)) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Informe o motivo do estorno (até 500 caracteres)'; END IF;
 SELECT * INTO orig FROM public.transactions WHERE id=_transaction FOR UPDATE;
 IF NOT FOUND OR orig.user_id<>public.account_owner() THEN RAISE EXCEPTION 'Lançamento indisponível para estorno'; END IF;
 IF orig.cash_register_id IS NOT NULL THEN RAISE EXCEPTION 'Lançamento vinculado ao Caixa: corrija pelo Caixa'; END IF;
 IF orig.description LIKE 'Estorno — %' THEN RAISE EXCEPTION 'Estorno não pode ser estornado'; END IF;
 SELECT * INTO _bill FROM public.financial_bills WHERE transaction_id=_transaction FOR UPDATE;
 IF orig.order_id IS NULL AND orig.reservation_id IS NULL AND _bill.id IS NULL THEN RAISE EXCEPTION 'Somente lançamentos conciliados podem ser estornados'; END IF;
 IF EXISTS(SELECT 1 FROM public.transactions WHERE user_id=orig.user_id AND description LIKE 'Estorno — %' AND type<>orig.type AND amount=orig.amount AND description LIKE '%'||left(orig.id::text,8)||'%') THEN RAISE EXCEPTION 'Lançamento já estornado'; END IF;
 INSERT INTO public.transactions(user_id,type,category,description,amount,due_date,status,payment_method,business_unit)
 VALUES(orig.user_id,CASE WHEN orig.type='receita' THEN 'despesa' ELSE 'receita' END,orig.category,'Estorno — '||orig.description||' (orig. '||left(orig.id::text,8)||') · Motivo: '||btrim(_reason),orig.amount,orig.due_date,orig.status,orig.payment_method,orig.business_unit)
 RETURNING * INTO rev;
 IF _bill.id IS NOT NULL THEN UPDATE public.financial_bills SET status='a_vencer', paid_at=NULL, paid_amount=NULL, transaction_id=NULL, payment_method=NULL, updated_at=now() WHERE id=_bill.id; END IF;
 RETURN jsonb_build_object('id',rev.id,'type',rev.type,'amount',rev.amount,'due_date',rev.due_date);
END $$;
REVOKE ALL ON FUNCTION public.reverse_transaction(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reverse_transaction(uuid,text) TO authenticated;
DO $$
DECLARE t text;
BEGIN
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' AND rowsecurity LOOP
  EXECUTE format('DROP POLICY IF EXISTS "require_aal2_when_enrolled" ON public.%I', t);
  EXECUTE format('CREATE POLICY "require_aal2_when_enrolled" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.mfa_satisfied()) WITH CHECK (public.mfa_satisfied())', t);
 END LOOP;
END $$;
