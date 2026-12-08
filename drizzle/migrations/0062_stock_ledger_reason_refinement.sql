CREATE OR REPLACE FUNCTION public.prepare_stock_ledger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE item public.ingredients; delta numeric; reason text;
BEGIN
 SELECT * INTO item FROM public.ingredients WHERE id=NEW.ingredient_id AND user_id=NEW.user_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Item de estoque inválido para esta conta.' USING ERRCODE='22023'; END IF;
 delta:=CASE WHEN NEW.movement_type='entrada' THEN abs(NEW.quantity) WHEN NEW.movement_type='ajuste' THEN NEW.quantity ELSE -abs(NEW.quantity) END;
 IF delta IS NULL OR delta=0 OR delta::text IN('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Quantidade inválida.' USING ERRCODE='22023'; END IF;
 NEW.balance_before:=item.stock_quantity; NEW.balance_after:=item.stock_quantity+delta;
 -- Order-driven rows come from the order triggers; a return to stock is always a sale reversal.
 reason:=coalesce(NEW.movement_reason,CASE
   WHEN NEW.reason ~* 'estorno' OR (NEW.reason ~* 'alteração do pedido' AND delta>0) THEN 'estorno_venda'
   WHEN NEW.order_id IS NOT NULL OR NEW.reason ~* 'venda|alteração do pedido' THEN 'venda'
   WHEN NEW.movement_type='entrada' THEN 'compra' ELSE NULL END);
 IF reason IS NULL OR reason NOT IN('compra','cadastro','venda','estorno_venda','perda_quebra','validade_vencida','consumo_interno','cortesia','furto_extravio','inventario') THEN RAISE EXCEPTION 'Selecione o motivo da movimentação de estoque.' USING ERRCODE='22023'; END IF;
 NEW.movement_reason:=reason; NEW.actor_id:=auth.uid(); NEW.unit_cost:=coalesce(NEW.unit_cost,item.unit_cost); NEW.total_cost:=abs(delta)*NEW.unit_cost;
 IF NEW.unit_cost<0 OR NEW.unit_cost::text IN('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Custo inválido.' USING ERRCODE='22023'; END IF;
 IF reason='compra' THEN
  UPDATE public.ingredients SET unit_cost=NEW.unit_cost,supplier=coalesce(nullif(NEW.supplier,''),supplier) WHERE id=item.id;
  UPDATE public.products SET cost=NEW.unit_cost WHERE stock_ingredient_id=item.id AND user_id=item.user_id;
 END IF;
 RETURN NEW;
END $$;