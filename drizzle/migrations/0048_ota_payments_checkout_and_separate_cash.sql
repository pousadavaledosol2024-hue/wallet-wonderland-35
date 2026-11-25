ALTER TABLE public.reservations ADD COLUMN IF NOT EXISTS payment_method text;
COMMENT ON COLUMN public.reservations.payment_method IS 'Last confirmed accommodation payment method; OTA means settled by guest through platform, not physical shift cash.';
CREATE OR REPLACE FUNCTION public.is_ota_payment(_method text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT coalesce(_method ~ '^(Repasse Booking\.com|Repasse Airbnb|Repasse OTA / Parceiro Externo)( — [^\r\n]{1,80})?$',false) $$;
CREATE OR REPLACE FUNCTION public.valid_stay_payment(_method text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT coalesce(_method IN('Dinheiro','Pix','Cartão de crédito','Cartão de débito','Transferência'),false) OR public.is_ota_payment(_method) $$;
CREATE OR REPLACE FUNCTION public.cash_method(_method text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT CASE WHEN public.is_ota_payment(_method) THEN 'OTAs' ELSE CASE lower(coalesce(_method,'')) WHEN 'dinheiro' THEN 'Dinheiro' WHEN 'pix' THEN 'Pix' WHEN 'cartão de crédito' THEN 'Crédito' WHEN 'cartão de débito' THEN 'Débito' WHEN 'crédito' THEN 'Crédito' WHEN 'débito' THEN 'Débito' ELSE 'Outros' END END $$;
CREATE OR REPLACE FUNCTION public.confirm_reservation_payment_with_ota(_reservation uuid,_kind text,_amount numeric,_method text,_total numeric DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.reservations; pay numeric; total_paid numeric; rid uuid; BEGIN
IF auth.uid() IS NULL OR public.account_owner() IS NULL THEN RAISE EXCEPTION 'Sem acesso à conta'; END IF;
IF _kind IS NULL OR _kind NOT IN('integral','sinal') OR NOT public.valid_stay_payment(_method) THEN RAISE EXCEPTION 'Pagamento inválido'; END IF;
SELECT id INTO rid FROM public.cash_registers WHERE user_id=public.account_owner() AND status='aberto' FOR UPDATE;
SELECT * INTO r FROM public.reservations WHERE id=_reservation FOR UPDATE;
IF NOT FOUND OR r.user_id<>public.account_owner() OR r.status NOT IN('pre_reserva','confirmada','hospedado') THEN RAISE EXCEPTION 'Reserva indisponível para pagamento'; END IF;
IF _total IS NOT NULL THEN
IF r.total_amount<>0 OR NOT (r.import_feed_id IS NOT NULL OR nullif(trim(r.ota_locator),'') IS NOT NULL OR coalesce(r.source,'') ~* 'booking|airbnb|tripadvisor|expedia|vrbo|decolar|^outros?\y|^externo\y') OR _total<=0 OR _total>1000000 OR _total::text IN('NaN','Infinity','-Infinity') OR _total<r.paid_amount THEN RAISE EXCEPTION 'O valor líquido só pode ser informado para reserva externa sem valor'; END IF;
r.total_amount:=round(_total,2);
END IF;
IF r.total_amount=0 AND (r.import_feed_id IS NOT NULL OR coalesce(r.source,'') ~* 'booking|airbnb|tripadvisor|expedia|vrbo|decolar|^outros?\y|^externo\y') THEN RAISE EXCEPTION 'Informe o valor líquido a receber / repassado pela OTA'; END IF;
pay:=CASE WHEN _kind='integral' THEN greatest(0,r.total_amount-r.paid_amount) ELSE round(coalesce(_amount,0),2) END;
IF pay<=0 OR pay::text IN('NaN','Infinity','-Infinity') OR r.paid_amount+pay>r.total_amount OR (_kind='sinal' AND r.paid_amount+pay>=r.total_amount) THEN RAISE EXCEPTION 'Valor de pagamento inválido'; END IF;
INSERT INTO public.transactions(user_id,type,category,description,amount,due_date,status,payment_method,business_unit,reservation_id) VALUES(r.user_id,'receita','Hospedagem',CASE WHEN public.is_ota_payment(_method) THEN 'Pago via OTA (Repasse Plataforma) — ' WHEN _kind='integral' THEN 'Pagamento da reserva — ' ELSE 'Sinal da reserva — ' END||r.guest_name,pay,(now() AT TIME ZONE 'America/Sao_Paulo')::date,'pago',_method,'pousada',r.id);
total_paid:=r.paid_amount+pay;
UPDATE public.reservations SET total_amount=r.total_amount,paid_amount=total_paid,payment_method=_method,status=CASE WHEN r.status='hospedado' THEN 'hospedado' ELSE 'confirmada' END WHERE id=r.id;
RETURN jsonb_build_object('paid',total_paid,'status',CASE WHEN r.status='hospedado' THEN 'hospedado' ELSE 'confirmada' END);
END $$;
REVOKE ALL ON FUNCTION public.confirm_reservation_payment_with_ota(uuid,text,numeric,text,numeric) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.confirm_reservation_payment_with_ota(uuid,text,numeric,text,numeric) TO authenticated;
CREATE OR REPLACE FUNCTION public.confirm_reservation_payment(_reservation uuid,_kind text,_amount numeric,_method text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN RETURN public.confirm_reservation_payment_with_ota(_reservation,_kind,_amount,_method,NULL); END $$;
CREATE OR REPLACE FUNCTION public.settle_checkout_with_ota(_reservation uuid,_method text,_total numeric DEFAULT NULL,_consumption_method text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.reservations; o public.orders; rid uuid; amount numeric; consumption text; external boolean; BEGIN
IF auth.uid() IS NULL OR public.account_owner() IS NULL OR NOT public.valid_stay_payment(_method) THEN RAISE EXCEPTION 'Pagamento inválido'; END IF;
SELECT id INTO rid FROM public.cash_registers WHERE user_id=public.account_owner() AND status='aberto' FOR UPDATE;
SELECT * INTO r FROM public.reservations WHERE id=_reservation FOR UPDATE;
IF NOT FOUND OR r.user_id<>public.account_owner() OR r.status<>'hospedado' THEN RAISE EXCEPTION 'Estadia inválida'; END IF;
external:=r.import_feed_id IS NOT NULL OR nullif(trim(r.ota_locator),'') IS NOT NULL OR coalesce(r.source,'') ~* 'booking|airbnb|tripadvisor|expedia|vrbo|decolar|^outros?\y|^externo\y';
IF _total IS NOT NULL THEN
IF r.total_amount<>0 OR NOT external OR _total<=0 OR _total>1000000 OR _total::text IN('NaN','Infinity','-Infinity') OR _total<r.paid_amount THEN RAISE EXCEPTION 'O valor líquido só pode ser informado para reserva externa sem valor'; END IF;
r.total_amount:=round(_total,2);
END IF;
IF external AND r.total_amount=0 THEN RAISE EXCEPTION 'Informe o valor líquido a receber / repassado pela OTA'; END IF;
amount:=greatest(0,r.total_amount-r.paid_amount);
consumption:=CASE WHEN public.is_ota_payment(_method) THEN _consumption_method ELSE coalesce(_consumption_method,_method) END;
IF EXISTS(SELECT 1 FROM public.orders WHERE reservation_id=r.id AND status='aberta' AND total>0) AND (consumption IS NULL OR consumption NOT IN('Dinheiro','Pix','Cartão de crédito','Cartão de débito','Transferência')) THEN RAISE EXCEPTION 'Informe o pagamento presencial do consumo adicional'; END IF;
IF rid IS NULL AND ((amount>0 AND NOT public.is_ota_payment(_method)) OR EXISTS(SELECT 1 FROM public.orders WHERE reservation_id=r.id AND status='aberta' AND total>0)) THEN RAISE EXCEPTION 'Abra o caixa antes de receber'; END IF;
IF amount>0 THEN INSERT INTO public.transactions(user_id,type,category,description,amount,due_date,status,payment_method,business_unit,reservation_id) VALUES(r.user_id,'receita','Hospedagem',CASE WHEN public.is_ota_payment(_method) THEN 'Pago via OTA (Repasse Plataforma) — ' ELSE 'Check-out — ' END||r.guest_name,amount,(now() AT TIME ZONE 'America/Sao_Paulo')::date,'pago',_method,'pousada',r.id); END IF;
FOR o IN SELECT * FROM public.orders WHERE reservation_id=r.id AND status='aberta' ORDER BY id FOR UPDATE LOOP
UPDATE public.orders SET status='fechada',payment_method=consumption,closed_at=now(),cash_register_id=rid WHERE id=o.id;
IF o.total>0 THEN INSERT INTO public.transactions(user_id,type,category,description,amount,due_date,status,payment_method,business_unit,order_id,reservation_id) VALUES(r.user_id,'receita','Alimentação','Comanda #'||o.number||' — check-out',o.total,(now() AT TIME ZONE 'America/Sao_Paulo')::date,'pago',consumption,'lanchonete',o.id,r.id); END IF;
END LOOP;
UPDATE public.reservations SET status='finalizada',total_amount=r.total_amount,paid_amount=r.total_amount,payment_method=CASE WHEN amount>0 THEN _method ELSE r.payment_method END WHERE id=r.id;
UPDATE public.rooms SET status='limpeza' WHERE id=r.room_id;
END $$;
REVOKE ALL ON FUNCTION public.settle_checkout_with_ota(uuid,text,numeric,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.settle_checkout_with_ota(uuid,text,numeric,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.settle_checkout(_reservation uuid,_method text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN PERFORM public.settle_checkout_with_ota(_reservation,_method,NULL,NULL); END $$;
CREATE OR REPLACE FUNCTION public.close_cash(_register uuid,_counts jsonb,_notes text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.cash_registers; m text; expected numeric; counted numeric; report jsonb:='{}'; et numeric:=0; ct numeric:=0; ota jsonb; BEGIN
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
SELECT jsonb_build_object('total',coalesce(sum(amount),0),'channels',coalesce(jsonb_object_agg(payment_method,amount),'{}'::jsonb)) INTO ota FROM (SELECT payment_method,sum(CASE WHEN movement_type IN('venda','suprimento') THEN amount ELSE -amount END) AS amount FROM public.cash_movements WHERE cash_register_id=r.id AND voided_at IS NULL AND public.is_ota_payment(payment_method) GROUP BY payment_method) grouped;
report:=jsonb_build_object('methods',report,'expected',et,'counted',ct,'difference',ct-et,'ota',ota,'closed_by',auth.uid(),'closed_at',now(),'movements',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) FROM public.cash_movements x WHERE cash_register_id=r.id AND voided_at IS NULL));
UPDATE public.cash_registers SET status='fechado',closed_at=now(),closing_amount=ct,expected_amount=et,closing_report=report,notes=_notes,closing_history=closing_history||jsonb_build_array(jsonb_build_object('report',report,'notes',_notes,'closed_at',now())) WHERE id=r.id;
RETURN report;
END $$;
CREATE OR REPLACE FUNCTION public.correct_cash_movement(_movement uuid,_delete boolean,_amount numeric,_method text,_description text,_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.cash_registers; m public.cash_movements; t jsonb; rid uuid; BEGIN
IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente o gestor pode corrigir movimentações'; END IF;
IF _delete IS NULL OR _reason IS NULL OR length(trim(_reason)) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Informe o motivo da correção'; END IF;
SELECT cash_register_id INTO rid FROM public.cash_movements WHERE id=_movement;
SELECT * INTO r FROM public.cash_registers WHERE id=rid FOR UPDATE;
IF NOT FOUND OR r.user_id<>public.account_owner() OR r.status<>'aberto' OR r.reopened_at IS NULL THEN RAISE EXCEPTION 'Reabra o caixa para corrigir as movimentações'; END IF;
SELECT * INTO m FROM public.cash_movements WHERE id=_movement FOR UPDATE;
IF NOT FOUND OR m.voided_at IS NOT NULL THEN RAISE EXCEPTION 'Movimentação inexistente ou já excluída'; END IF;
IF NOT _delete AND (_amount IS NULL OR _amount<=0 OR _amount>999999999 OR _amount::text IN('NaN','Infinity','-Infinity') OR _method IS NULL OR NOT (_method IN('Dinheiro','Pix','Crédito','Débito','Outros','Transferência','Cartão de crédito','Cartão de débito') OR public.is_ota_payment(_method)) OR length(coalesce(_description,''))>500) THEN RAISE EXCEPTION 'Dados da movimentação inválidos'; END IF;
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