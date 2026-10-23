ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS surcharge numeric(12,2) NOT NULL DEFAULT 0 CHECK (surcharge >= 0),
  ADD COLUMN IF NOT EXISTS customer_document text CHECK (customer_document IS NULL OR customer_document ~ '^([0-9]{11}|[0-9]{14})$'),
  ADD COLUMN IF NOT EXISTS amount_received numeric(12,2) CHECK (amount_received IS NULL OR amount_received >= 0),
  ADD COLUMN IF NOT EXISTS change_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (change_amount >= 0);

CREATE OR REPLACE FUNCTION public.recalc_order_total() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE oid uuid := COALESCE(NEW.order_id, OLD.order_id);
BEGIN
  UPDATE public.orders o SET subtotal = COALESCE((SELECT sum(total) FROM public.order_items WHERE order_id = oid),0),
    total = GREATEST(COALESCE((SELECT sum(total) FROM public.order_items WHERE order_id = oid),0) - o.discount + o.surcharge, 0)
  WHERE o.id = oid;
  RETURN NULL;
END; $$;

CREATE OR REPLACE FUNCTION public.settle_pdv_sale(_order uuid, _method text, _discount numeric DEFAULT 0, _surcharge numeric DEFAULT 0, _received numeric DEFAULT NULL, _document text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o public.orders; rid uuid; gross numeric; net numeric; paid numeric; change numeric := 0; doc text;
BEGIN
  IF auth.uid() IS NULL OR _method NOT IN ('Dinheiro','Pix','Cartão de crédito','Cartão de débito','Transferência') THEN RAISE EXCEPTION 'Pagamento inválido'; END IF;
  IF coalesce(_discount,0) < 0 OR coalesce(_surcharge,0) < 0 OR coalesce(_discount,0) > 999999 OR coalesce(_surcharge,0) > 999999 OR (_received IS NOT NULL AND (_received < 0 OR _received > 9999999)) THEN RAISE EXCEPTION 'Valores inválidos'; END IF;
  doc := nullif(regexp_replace(coalesce(_document,''), '[^0-9]', '', 'g'), '');
  IF doc IS NOT NULL AND doc !~ '^([0-9]{11}|[0-9]{14})$' THEN RAISE EXCEPTION 'CPF/CNPJ inválido'; END IF;
  SELECT id INTO rid FROM public.cash_registers WHERE user_id = public.account_owner() AND status = 'aberto' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Abra o caixa antes de receber'; END IF;
  SELECT * INTO o FROM public.orders WHERE id = _order FOR UPDATE;
  IF NOT FOUND OR o.user_id <> public.account_owner() OR o.status <> 'aberta' OR o.reservation_id IS NOT NULL THEN RAISE EXCEPTION 'Comanda inválida ou vinculada ao check-out'; END IF;
  gross := COALESCE((SELECT sum(total) FROM public.order_items WHERE order_id = o.id), 0);
  IF gross <= 0 THEN RAISE EXCEPTION 'Comanda sem itens'; END IF;
  IF coalesce(_discount,0) > gross + coalesce(_surcharge,0) THEN RAISE EXCEPTION 'Desconto maior que o total'; END IF;
  net := round(gross - coalesce(_discount,0) + coalesce(_surcharge,0), 2);
  IF _method = 'Dinheiro' THEN
    paid := round(coalesce(_received, net), 2);
    IF paid < net THEN RAISE EXCEPTION 'Valor recebido menor que o total'; END IF;
    change := paid - net;
  ELSE
    paid := net;
  END IF;
  UPDATE public.orders SET subtotal = gross, discount = round(coalesce(_discount,0),2), surcharge = round(coalesce(_surcharge,0),2), total = net,
    customer_document = doc, amount_received = paid, change_amount = change,
    status = 'fechada', payment_method = _method, closed_at = now(), cash_register_id = rid
  WHERE id = o.id;
  IF net > 0 THEN
    INSERT INTO public.transactions(user_id,type,category,description,amount,due_date,status,payment_method,business_unit,order_id)
    VALUES (o.user_id,'receita','Alimentação','Comanda #'||o.number,net,(now() AT TIME ZONE 'America/Sao_Paulo')::date,'pago',_method,'lanchonete',o.id);
  END IF;
  RETURN jsonb_build_object('total', net, 'received', paid, 'change', change);
END $$;

REVOKE ALL ON FUNCTION public.settle_pdv_sale(uuid,text,numeric,numeric,numeric,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.settle_pdv_sale(uuid,text,numeric,numeric,numeric,text) TO authenticated;