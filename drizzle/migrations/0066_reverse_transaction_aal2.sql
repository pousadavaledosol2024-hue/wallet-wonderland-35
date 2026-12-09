-- 0066: estorno com trava no servidor + imposição de AAL2 no banco.
-- (1) public.mfa_satisfied(): verdadeiro quando a sessão está em AAL2 ou a
-- conta não tem fator TOTP verificado — nunca trava quem ainda não ativou o
-- 2FA. A leitura de auth.mfa_factors fica dentro da função SECURITY DEFINER
-- porque o papel `authenticated` não tem privilégio direto sobre essa tabela
-- (a subconsulta direta na policy falharia com 42501 ou falharia aberta).
-- (2) public.reverse_transaction(uuid, text): estorno por lançamento
-- compensatório com SELECT ... FOR UPDATE no original; o segundo estorno
-- concorrente espera o lock e depois encontra o estorno já registrado.
-- Exige AAL2 quando o 2FA está ativo. O original nunca é editado.
-- (3) Policy restritiva "require_aal2_when_enrolled" em todas as tabelas
-- public com RLS: sessão AAL1 de conta com 2FA ativo não lê nem escreve;
-- conta sem 2FA não é afetada. Policies restritivas são AND com as
-- permissivas existentes, então nada do acesso atual muda para quem não
-- tem 2FA — e o guarda de rota do cliente já barra sessão AAL1 do painel.
CREATE OR REPLACE FUNCTION public.mfa_satisfied()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    OR NOT EXISTS (
      SELECT 1 FROM auth.mfa_factors f
      WHERE f.user_id = auth.uid() AND f.status = 'verified'
    );
$$;
REVOKE ALL ON FUNCTION public.mfa_satisfied() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mfa_satisfied() TO authenticated;
CREATE OR REPLACE FUNCTION public.reverse_transaction(_transaction uuid, _reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE orig public.transactions; rev public.transactions;
BEGIN
 IF auth.uid() IS NULL OR (NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND account_id=public.account_owner()) AND auth.uid()<>public.account_owner()) THEN RAISE EXCEPTION 'Sem acesso à conta'; END IF;
 IF NOT public.mfa_satisfied() THEN RAISE EXCEPTION 'Confirme o segundo fator (2FA) para estornar.'; END IF;
 IF _reason IS NULL OR length(btrim(_reason)) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Informe o motivo do estorno (até 500 caracteres)'; END IF;
 SELECT * INTO orig FROM public.transactions WHERE id=_transaction FOR UPDATE;
 IF NOT FOUND OR orig.user_id<>public.account_owner() THEN RAISE EXCEPTION 'Lançamento indisponível para estorno'; END IF;
 IF orig.cash_register_id IS NOT NULL THEN RAISE EXCEPTION 'Lançamento vinculado ao Caixa: corrija pelo Caixa'; END IF;
 IF orig.description LIKE 'Estorno — %' THEN RAISE EXCEPTION 'Estorno não pode ser estornado'; END IF;
 IF orig.order_id IS NULL AND orig.reservation_id IS NULL THEN RAISE EXCEPTION 'Somente lançamentos conciliados podem ser estornados'; END IF;
 IF EXISTS(SELECT 1 FROM public.transactions WHERE user_id=orig.user_id AND description LIKE 'Estorno — %' AND type<>orig.type AND amount=orig.amount AND description LIKE '%'||left(orig.id::text,8)||'%') THEN RAISE EXCEPTION 'Lançamento já estornado'; END IF;
 INSERT INTO public.transactions(user_id,type,category,description,amount,due_date,status,payment_method,business_unit)
 VALUES(orig.user_id,CASE WHEN orig.type='receita' THEN 'despesa' ELSE 'receita' END,orig.category,'Estorno — '||orig.description||' (orig. '||left(orig.id::text,8)||') · Motivo: '||btrim(_reason),orig.amount,orig.due_date,orig.status,orig.payment_method,orig.business_unit)
 RETURNING * INTO rev;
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
