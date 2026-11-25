CREATE OR REPLACE FUNCTION public.record_shift_receipt(_register uuid,_amount numeric,_method text,_description text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.cash_registers; tid uuid; BEGIN
SELECT * INTO r FROM public.cash_registers WHERE id=_register FOR UPDATE;
IF auth.uid() IS NULL OR NOT FOUND OR r.user_id<>public.account_owner() OR r.status<>'aberto' THEN RAISE EXCEPTION 'Caixa fechado ou sem acesso'; END IF;
IF _amount IS NULL OR _amount<=0 OR _amount>999999999 OR _amount::text IN('NaN','Infinity','-Infinity') OR NOT public.valid_stay_payment(_method) OR _description IS NULL OR length(trim(_description)) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Recebimento inválido'; END IF;
INSERT INTO public.transactions(user_id,type,category,description,amount,due_date,status,payment_method,business_unit,cash_register_id) VALUES(r.user_id,'receita','Outros',trim(_description),round(_amount,2),(now() AT TIME ZONE 'America/Sao_Paulo')::date,'pago',_method,'pousada',r.id) RETURNING id INTO tid;
RETURN tid;
END $$;
REVOKE ALL ON FUNCTION public.record_shift_receipt(uuid,numeric,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_shift_receipt(uuid,numeric,text,text) TO authenticated;