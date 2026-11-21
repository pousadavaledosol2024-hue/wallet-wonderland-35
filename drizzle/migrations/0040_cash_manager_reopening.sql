ALTER TABLE public.cash_registers ADD COLUMN reopened_at timestamptz, ADD COLUMN reopened_by uuid, ADD COLUMN closing_history jsonb NOT NULL DEFAULT '[]', ADD COLUMN correction_audit jsonb NOT NULL DEFAULT '[]';
ALTER TABLE public.cash_movements ADD COLUMN voided_at timestamptz;
UPDATE public.cash_registers SET closing_history=jsonb_build_array(jsonb_build_object('report',closing_report,'notes',notes,'closed_at',closed_at)) WHERE closing_report IS NOT NULL;
CREATE FUNCTION public.reopen_cash(_register uuid,_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.cash_registers; BEGIN
IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente o gestor pode reabrir o caixa'; END IF;
IF _reason IS NULL OR length(trim(_reason)) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Informe o motivo da reabertura'; END IF;
PERFORM pg_advisory_xact_lock(hashtext(public.account_owner()::text));
SELECT * INTO r FROM public.cash_registers WHERE id=_register FOR UPDATE;
IF NOT FOUND OR r.user_id<>public.account_owner() OR r.status<>'fechado' THEN RAISE EXCEPTION 'Caixa não está fechado ou sem acesso'; END IF;
IF EXISTS(SELECT 1 FROM public.cash_registers WHERE user_id=r.user_id AND status='aberto') THEN RAISE EXCEPTION 'Feche o caixa atualmente aberto antes de reabrir este turno'; END IF;
UPDATE public.cash_registers SET status='aberto',closed_at=NULL,reopened_at=now(),reopened_by=auth.uid(),correction_audit=correction_audit||jsonb_build_array(jsonb_build_object('action','reabertura','actor',auth.uid(),'actor_name',coalesce(auth.jwt()->>'email',auth.uid()::text),'at',now(),'reason',trim(_reason),'previous_report',r.closing_report,'previous_notes',r.notes)) WHERE id=r.id;
END $$;
CREATE OR REPLACE FUNCTION public.transaction_cash_ledger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE r public.cash_registers; BEGIN
IF TG_OP IN('DELETE','UPDATE') THEN
IF EXISTS(SELECT 1 FROM public.cash_movements WHERE transaction_id=OLD.id) THEN
IF TG_OP='UPDATE' AND current_setting('app.cash_correction',true)=OLD.id::text AND auth.uid() IS NOT NULL AND public.has_role(auth.uid(),'admin') AND EXISTS(SELECT 1 FROM public.cash_registers WHERE id=OLD.cash_register_id AND user_id=public.account_owner() AND status='aberto' AND reopened_at IS NOT NULL) THEN RETURN NEW; END IF;
RAISE EXCEPTION 'Lançamento conciliado no caixa não pode ser editado ou excluído'; END IF;
IF TG_OP='DELETE' THEN RETURN OLD; END IF; END IF;
IF NEW.status='pago' AND NEW.amount>0 AND (TG_OP='INSERT' OR OLD.status<>'pago') THEN SELECT * INTO r FROM public.cash_registers WHERE user_id=NEW.user_id AND status='aberto' FOR UPDATE; IF FOUND THEN NEW.cash_register_id:=r.id; END IF; END IF; RETURN NEW; END $$;
CREATE FUNCTION public.correct_cash_movement(_movement uuid,_delete boolean,_amount numeric,_method text,_description text,_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.cash_registers; m public.cash_movements; t jsonb; rid uuid; BEGIN
IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente o gestor pode corrigir movimentações'; END IF;
IF _delete IS NULL OR _reason IS NULL OR length(trim(_reason)) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Informe o motivo da correção'; END IF;
SELECT cash_register_id INTO rid FROM public.cash_movements WHERE id=_movement;
SELECT * INTO r FROM public.cash_registers WHERE id=rid FOR UPDATE;
IF NOT FOUND OR r.user_id<>public.account_owner() OR r.status<>'aberto' OR r.reopened_at IS NULL THEN RAISE EXCEPTION 'Reabra o caixa para corrigir as movimentações'; END IF;
SELECT * INTO m FROM public.cash_movements WHERE id=_movement FOR UPDATE;
IF NOT FOUND OR m.voided_at IS NOT NULL THEN RAISE EXCEPTION 'Movimentação inexistente ou já excluída'; END IF;
IF NOT _delete AND (_amount IS NULL OR _amount<=0 OR _amount>999999999 OR _amount::text IN('NaN','Infinity','-Infinity') OR _method IS NULL OR _method NOT IN('Dinheiro','Pix','Crédito','Débito','Outros') OR length(coalesce(_description,''))>500) THEN RAISE EXCEPTION 'Dados da movimentação inválidos'; END IF;
IF NOT _delete AND m.movement_type IN('sangria','suprimento') AND _method<>'Dinheiro' THEN RAISE EXCEPTION 'Sangria e suprimento devem permanecer em Dinheiro'; END IF;
SELECT to_jsonb(x) INTO t FROM public.transactions x WHERE id=m.transaction_id FOR UPDATE;
IF _delete THEN
UPDATE public.cash_movements SET voided_at=now(),transaction_id=NULL WHERE id=m.id;
IF m.transaction_id IS NOT NULL THEN DELETE FROM public.transactions WHERE id=m.transaction_id; END IF;
ELSE
UPDATE public.cash_movements SET amount=round(_amount,2),payment_method=_method,description=trim(_description) WHERE id=m.id;
IF m.transaction_id IS NOT NULL THEN
PERFORM set_config('app.cash_correction',m.transaction_id::text,true);
UPDATE public.transactions SET amount=round(_amount,2),payment_method=_method,description=trim(_description) WHERE id=m.transaction_id;
PERFORM set_config('app.cash_correction','',true);
END IF;
END IF;
UPDATE public.cash_registers SET correction_audit=correction_audit||jsonb_build_array(jsonb_build_object('action',CASE WHEN _delete THEN 'exclusao' ELSE 'correcao' END,'actor',auth.uid(),'actor_name',coalesce(auth.jwt()->>'email',auth.uid()::text),'at',now(),'reason',trim(_reason),'before',to_jsonb(m),'transaction_before',t,'after',CASE WHEN _delete THEN NULL ELSE jsonb_build_object('amount',round(_amount,2),'payment_method',_method,'description',trim(_description)) END)) WHERE id=r.id;
END $$;
CREATE OR REPLACE FUNCTION public.close_cash(_register uuid,_counts jsonb,_notes text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.cash_registers; m text; expected numeric; counted numeric; report jsonb:='{}'; et numeric:=0; ct numeric:=0; BEGIN
SELECT * INTO r FROM public.cash_registers WHERE id=_register FOR UPDATE;
IF auth.uid() IS NULL OR NOT FOUND OR r.user_id<>public.account_owner() OR r.status<>'aberto' THEN RAISE EXCEPTION 'Caixa fechado ou sem acesso'; END IF;
IF r.reopened_at IS NOT NULL AND NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente o gestor pode concluir a correção do caixa'; END IF;
IF _counts IS NULL OR jsonb_typeof(_counts)<>'object' OR length(coalesce(_notes,''))>2000 THEN RAISE EXCEPTION 'Conferência inválida'; END IF;
FOREACH m IN ARRAY ARRAY['Dinheiro','Pix','Crédito','Débito','Outros'] LOOP
IF NOT (_counts ? m) THEN RAISE EXCEPTION 'Preencha todas as formas de pagamento'; END IF;
counted:=(_counts->>m)::numeric;
IF counted IS NULL OR counted<0 OR counted>999999999 OR counted::text IN('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Valor inválido'; END IF;
counted:=round(counted,2);
SELECT coalesce(sum(CASE WHEN movement_type IN('venda','suprimento') THEN amount ELSE -amount END),0) INTO expected FROM public.cash_movements WHERE cash_register_id=r.id AND voided_at IS NULL AND public.cash_method(payment_method)=m;
IF m='Dinheiro' THEN expected:=expected+r.opening_amount; END IF;
report:=report||jsonb_build_object(m,jsonb_build_object('expected',expected,'counted',counted,'difference',counted-expected)); et:=et+expected; ct:=ct+counted;
END LOOP;
report:=jsonb_build_object('methods',report,'expected',et,'counted',ct,'difference',ct-et,'closed_by',auth.uid(),'closed_at',now(),'movements',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) FROM public.cash_movements x WHERE cash_register_id=r.id AND voided_at IS NULL));
UPDATE public.cash_registers SET status='fechado',closed_at=now(),closing_amount=ct,expected_amount=et,closing_report=report,notes=_notes,closing_history=closing_history||jsonb_build_array(jsonb_build_object('report',report,'notes',_notes,'closed_at',now())) WHERE id=r.id;
RETURN report; END $$;
REVOKE ALL ON FUNCTION public.reopen_cash(uuid,text),public.correct_cash_movement(uuid,boolean,numeric,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.reopen_cash(uuid,text),public.correct_cash_movement(uuid,boolean,numeric,text,text,text) TO authenticated;