ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS guest_token uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS change_log jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancel_reason text,
  ADD COLUMN IF NOT EXISTS cancelled_by text;
ALTER TABLE public.orders ADD CONSTRAINT orders_cancelled_by_check CHECK (cancelled_by IS NULL OR cancelled_by IN ('hospede','equipe'));
CREATE UNIQUE INDEX IF NOT EXISTS orders_guest_token_key ON public.orders(guest_token);
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_kitchen_status_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_kitchen_status_check CHECK (kitchen_status IS NULL OR kitchen_status IN ('pendente','em_preparo','entregue','cancelado'));

-- Stock movements caused by order edits can carry a transaction-local reason.
CREATE OR REPLACE FUNCTION public.stock_on_order_item() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE delta numeric; pid uuid; uid uuid; oid uuid; why text := nullif(current_setting('app.stock_reason', true), '');
BEGIN
  IF TG_OP = 'INSERT' THEN delta := NEW.quantity; pid := NEW.product_id; uid := NEW.user_id; oid := NEW.order_id;
  ELSIF TG_OP = 'DELETE' THEN delta := -OLD.quantity; pid := OLD.product_id; uid := OLD.user_id; oid := OLD.order_id;
  ELSE delta := NEW.quantity - OLD.quantity; pid := NEW.product_id; uid := NEW.user_id; oid := NEW.order_id;
  END IF;
  IF pid IS NULL OR delta = 0 THEN RETURN NULL; END IF;
  INSERT INTO public.stock_movements (user_id, ingredient_id, movement_type, quantity, reason, order_id)
  SELECT uid, pi.ingredient_id,
    CASE WHEN delta > 0 THEN 'saida' ELSE 'entrada' END,
    abs(pi.quantity * delta),
    COALESCE(why, CASE WHEN delta > 0 THEN 'Venda PDV' ELSE 'Estorno PDV' END),
    CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE oid END
  FROM public.product_ingredients pi WHERE pi.product_id = pid AND pi.user_id = uid;
  RETURN NULL;
END; $$;

CREATE OR REPLACE FUNCTION public.order_lines_snapshot(_order uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('name', product_name, 'quantity', quantity, 'unit_price', unit_price, 'total', total) ORDER BY created_at, id), '[]'::jsonb)
  FROM public.order_items WHERE order_id = _order
$$;

-- Core edit: _items is the full desired list; {item_id, quantity} keeps/changes an existing line,
-- {product_id, quantity} adds a line at the current catalog price, and omitted lines are removed.
CREATE OR REPLACE FUNCTION public.apply_order_change(_order uuid, _items jsonb, _notes text, _by text, _reason text, _menu_only boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o public.orders; e jsonb; q numeric; it public.order_items; p public.products; kept uuid[] := '{}'; nid uuid;
  before jsonb; after jsonb; new_total numeric; notes text := nullif(btrim(coalesce(_notes, '')), ''); why text := nullif(btrim(coalesce(_reason, '')), '');
BEGIN
  SELECT * INTO o FROM public.orders WHERE id = _order FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido não encontrado.'; END IF;
  IF jsonb_typeof(_items) IS DISTINCT FROM 'array' OR jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'O pedido precisa ter ao menos um item. Para desistir de tudo, cancele o pedido.'; END IF;
  IF jsonb_array_length(_items) > 60 THEN RAISE EXCEPTION 'Itens demais no pedido.'; END IF;
  IF length(coalesce(notes, '')) > 400 THEN RAISE EXCEPTION 'Observações muito longas.'; END IF;
  IF length(coalesce(why, '')) > 200 THEN RAISE EXCEPTION 'Motivo muito longo.'; END IF;
  before := public.order_lines_snapshot(o.id);
  PERFORM set_config('app.stock_reason', 'Alteração do pedido #' || o.number, true);
  FOR e IN SELECT value FROM jsonb_array_elements(_items) LOOP
    BEGIN q := (e->>'quantity')::numeric; EXCEPTION WHEN others THEN q := NULL; END;
    IF q IS NULL OR q <> trunc(q) OR q < 1 OR q > 50 THEN RAISE EXCEPTION 'Quantidade inválida.'; END IF;
    IF e ? 'item_id' THEN
      SELECT * INTO it FROM public.order_items WHERE id = (e->>'item_id')::uuid AND order_id = o.id;
      IF NOT FOUND OR it.id = ANY(kept) THEN RAISE EXCEPTION 'Item não encontrado no pedido.'; END IF;
      kept := kept || it.id;
      IF it.quantity <> q THEN UPDATE public.order_items SET quantity = q WHERE id = it.id; END IF;
    ELSE
      SELECT * INTO p FROM public.products WHERE id = (e->>'product_id')::uuid AND user_id = o.user_id AND active AND (NOT _menu_only OR on_menu);
      IF NOT FOUND THEN RAISE EXCEPTION 'Um dos itens não está mais disponível.'; END IF;
      INSERT INTO public.order_items(user_id, order_id, product_id, product_name, quantity, unit_price)
        VALUES (o.user_id, o.id, p.id, p.name, q, p.price) RETURNING id INTO nid;
      kept := kept || nid;
    END IF;
  END LOOP;
  DELETE FROM public.order_items WHERE order_id = o.id AND NOT (id = ANY(kept));
  after := public.order_lines_snapshot(o.id);
  SELECT total INTO new_total FROM public.orders WHERE id = o.id;
  IF after = before AND notes IS NOT DISTINCT FROM o.order_notes THEN RAISE EXCEPTION 'Nenhuma alteração para salvar.'; END IF;
  UPDATE public.orders SET order_notes = notes,
    change_log = change_log || jsonb_build_array(jsonb_build_object('at', now(), 'kind', 'alterado', 'by', _by, 'actor', auth.uid(), 'reason', why,
      'before', before, 'after', after, 'total_before', o.total, 'total_after', new_total, 'notes_before', o.order_notes, 'notes_after', notes))
  WHERE id = o.id;
  RETURN jsonb_build_object('total', new_total);
END $$;

-- Core cancel: keeps the lines for history, returns their recipe ingredients to stock and drops the order from every bill.
CREATE OR REPLACE FUNCTION public.apply_order_cancel(_order uuid, _by text, _reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o public.orders; why text := nullif(btrim(coalesce(_reason, '')), '');
BEGIN
  SELECT * INTO o FROM public.orders WHERE id = _order FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido não encontrado.'; END IF;
  IF length(coalesce(why, '')) > 200 THEN RAISE EXCEPTION 'Motivo muito longo.'; END IF;
  INSERT INTO public.stock_movements(user_id, ingredient_id, movement_type, quantity, reason, order_id)
    SELECT oi.user_id, pi.ingredient_id, 'entrada', abs(pi.quantity * oi.quantity), 'Estorno do pedido #' || o.number || ' cancelado', o.id
    FROM public.order_items oi JOIN public.product_ingredients pi ON pi.product_id = oi.product_id AND pi.user_id = oi.user_id
    WHERE oi.order_id = o.id;
  UPDATE public.orders SET status = 'cancelada', kitchen_status = CASE WHEN kitchen_status IS NULL THEN NULL ELSE 'cancelado' END,
    cancelled_at = now(), cancelled_by = _by, cancel_reason = why, closed_at = now(),
    change_log = change_log || jsonb_build_array(jsonb_build_object('at', now(), 'kind', 'cancelado', 'by', _by, 'actor', auth.uid(), 'reason', why,
      'before', public.order_lines_snapshot(o.id), 'total_before', o.total, 'total_after', 0, 'kitchen_status', o.kitchen_status))
  WHERE id = o.id;
END $$;

CREATE OR REPLACE FUNCTION public.staff_order_guard(_order uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o public.orders;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sem permissão.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO o FROM public.orders WHERE id = _order AND user_id = public.account_owner() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido não encontrado.'; END IF;
  IF o.status = 'cancelada' THEN RAISE EXCEPTION 'Este pedido já foi cancelado.'; END IF;
  IF o.status <> 'aberta' THEN RAISE EXCEPTION 'Pedido já recebido no caixa ou fechado no check-out; use a correção do caixa.'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.staff_change_order(_order uuid, _items jsonb, _notes text, _reason text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  PERFORM public.staff_order_guard(_order);
  RETURN public.apply_order_change(_order, _items, _notes, 'equipe', _reason, false);
END $$;

CREATE OR REPLACE FUNCTION public.staff_cancel_order(_order uuid, _reason text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  PERFORM public.staff_order_guard(_order);
  PERFORM public.apply_order_cancel(_order, 'equipe', _reason);
END $$;

-- Guest self-service (service role only, called after the server verifies the tracking token).
CREATE OR REPLACE FUNCTION public.guest_order_guard(_token uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o public.orders;
BEGIN
  SELECT * INTO o FROM public.orders WHERE guest_token = _token AND origin = 'cardapio' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido não encontrado.'; END IF;
  IF o.status = 'cancelada' THEN RAISE EXCEPTION 'Este pedido já foi cancelado.'; END IF;
  IF o.status <> 'aberta' OR o.kitchen_status IS DISTINCT FROM 'pendente' THEN
    RAISE EXCEPTION 'Seu pedido já entrou em preparo. Para alterar ou cancelar, fale com a recepção ou a cozinha.';
  END IF;
  RETURN o.id;
END $$;

CREATE OR REPLACE FUNCTION public.guest_change_order(_token uuid, _items jsonb, _notes text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE oid uuid;
BEGIN
  oid := public.guest_order_guard(_token);
  RETURN public.apply_order_change(oid, _items, _notes, 'hospede', NULL, true);
END $$;

CREATE OR REPLACE FUNCTION public.guest_cancel_order(_token uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE oid uuid;
BEGIN
  oid := public.guest_order_guard(_token);
  PERFORM public.apply_order_cancel(oid, 'hospede', 'Cancelado pelo hóspede antes do preparo');
END $$;

REVOKE ALL ON FUNCTION public.order_lines_snapshot(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.apply_order_change(uuid, jsonb, text, text, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.apply_order_cancel(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.staff_order_guard(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guest_order_guard(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.staff_change_order(uuid, jsonb, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_cancel_order(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_change_order(uuid, jsonb, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_cancel_order(uuid, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.guest_change_order(uuid, jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guest_cancel_order(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_change_order(uuid, jsonb, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.guest_cancel_order(uuid) TO service_role;