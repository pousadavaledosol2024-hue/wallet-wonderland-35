CREATE TABLE public.product_categories(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120), created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,name));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.product_categories TO authenticated;
GRANT ALL ON public.product_categories TO service_role;
ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY categories_read ON public.product_categories FOR SELECT TO authenticated USING(user_id=public.account_owner());
CREATE POLICY categories_admin ON public.product_categories FOR ALL TO authenticated USING(user_id=public.account_owner() AND public.has_role(auth.uid(),'admin')) WITH CHECK(user_id=public.account_owner() AND public.has_role(auth.uid(),'admin'));
CREATE INDEX product_categories_account ON public.product_categories(user_id);
INSERT INTO public.product_categories(user_id,name) SELECT DISTINCT user_id,category FROM public.products ON CONFLICT DO NOTHING;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS unit text NOT NULL DEFAULT 'un';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS stock_ingredient_id uuid REFERENCES public.ingredients(id);
CREATE INDEX products_stock_ingredient ON public.products(stock_ingredient_id);
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS balance_before numeric;
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS balance_after numeric;
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS total_cost numeric;
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS movement_reason text;
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS supplier text;
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS invoice text;
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS notes text;
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS actor_id uuid;
COMMENT ON COLUMN public.stock_movements.balance_before IS 'Captured atomically for new movements. Historical null balances are intentionally unknown.';
CREATE OR REPLACE FUNCTION public.prepare_stock_ledger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE item public.ingredients; delta numeric; reason text;
BEGIN
 SELECT * INTO item FROM public.ingredients WHERE id=NEW.ingredient_id AND user_id=NEW.user_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Item de estoque inválido para esta conta.' USING ERRCODE='22023'; END IF;
 delta:=CASE WHEN NEW.movement_type='entrada' THEN abs(NEW.quantity) WHEN NEW.movement_type='ajuste' THEN NEW.quantity ELSE -abs(NEW.quantity) END;
 IF delta IS NULL OR delta=0 OR delta::text IN('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Quantidade inválida.' USING ERRCODE='22023'; END IF;
 NEW.balance_before:=item.stock_quantity; NEW.balance_after:=item.stock_quantity+delta;
 IF NEW.balance_after<0 AND EXISTS(SELECT 1 FROM public.products WHERE stock_ingredient_id=item.id AND active) THEN RAISE EXCEPTION 'Estoque insuficiente para %: disponível % %.',item.name,item.stock_quantity,item.unit USING ERRCODE='22023'; END IF;
 reason:=coalesce(NEW.movement_reason,CASE WHEN NEW.reason ~* 'estorno' THEN 'estorno_venda' WHEN NEW.order_id IS NOT NULL OR NEW.reason ~* 'venda|alteração do pedido' THEN 'venda' WHEN NEW.movement_type='entrada' THEN 'compra' ELSE NULL END);
 IF reason IS NULL OR reason NOT IN('compra','cadastro','venda','estorno_venda','perda_quebra','validade_vencida','consumo_interno','cortesia','furto_extravio','inventario') THEN RAISE EXCEPTION 'Selecione o motivo da movimentação de estoque.' USING ERRCODE='22023'; END IF;
 NEW.movement_reason:=reason; NEW.actor_id:=auth.uid(); NEW.unit_cost:=coalesce(NEW.unit_cost,item.unit_cost); NEW.total_cost:=abs(delta)*NEW.unit_cost;
 IF NEW.unit_cost<0 OR NEW.unit_cost::text IN('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Custo inválido.' USING ERRCODE='22023'; END IF;
 IF reason='compra' THEN
  UPDATE public.ingredients SET unit_cost=NEW.unit_cost,supplier=coalesce(nullif(NEW.supplier,''),supplier) WHERE id=item.id;
  UPDATE public.products SET cost=NEW.unit_cost WHERE stock_ingredient_id=item.id AND user_id=item.user_id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER prepare_stock_ledger BEFORE INSERT ON public.stock_movements FOR EACH ROW EXECUTE FUNCTION public.prepare_stock_ledger();
CREATE OR REPLACE FUNCTION public.save_product_category(_id uuid,_name text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE account uuid:=public.account_owner(); oldname text; result uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente administradores podem gerenciar categorias.' USING ERRCODE='42501'; END IF;
 IF length(trim(_name)) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'Informe um nome de categoria até 120 caracteres.'; END IF;
 IF _id IS NULL THEN INSERT INTO public.product_categories(user_id,name) VALUES(account,trim(_name)) RETURNING id INTO result;
 ELSE SELECT name INTO oldname FROM public.product_categories WHERE id=_id AND user_id=account FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Categoria não encontrada.'; END IF;
 UPDATE public.product_categories SET name=trim(_name) WHERE id=_id AND user_id=account RETURNING id INTO result;
 UPDATE public.products SET category=trim(_name) WHERE user_id=account AND category=oldname;
 END IF;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.save_stock_product(_id uuid,_values jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE account uuid:=public.account_owner(); p public.products; item public.ingredients; pid uuid; iid uuid; qty numeric; cost numeric; price numeric; minimum numeric; stock boolean; category text; unit text;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente administradores podem cadastrar produtos.' USING ERRCODE='42501'; END IF;
 IF length(trim(coalesce(_values->>'name',''))) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'Informe o nome do produto.'; END IF;
 qty:=(_values->>'stock')::numeric; cost:=(_values->>'cost')::numeric; price:=(_values->>'price')::numeric; minimum:=(_values->>'minimum')::numeric; stock:=coalesce((_values->>'directStock')::boolean,false); category:=coalesce(nullif(trim(_values->>'category'),''),'Outros'); unit:=coalesce(nullif(_values->>'unit',''),'un');
 IF qty IS NULL OR cost IS NULL OR price IS NULL OR minimum IS NULL OR qty<0 OR cost<0 OR price<0 OR minimum<0 OR qty::text IN('NaN','Infinity','-Infinity') OR cost::text IN('NaN','Infinity','-Infinity') OR price::text IN('NaN','Infinity','-Infinity') OR minimum::text IN('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Preço, custo e quantidades devem ser números válidos e não negativos.'; END IF;
 IF unit NOT IN('un','cx','pct','kg','lt') THEN RAISE EXCEPTION 'Unidade inválida.'; END IF;
 IF _id IS NOT NULL THEN SELECT * INTO p FROM public.products WHERE id=_id AND user_id=account FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Produto não encontrado.'; END IF; iid:=p.stock_ingredient_id; END IF;
 IF iid IS NOT NULL AND NOT stock THEN RAISE EXCEPTION 'O vínculo com estoque existente deve ser preservado.'; END IF;
 IF stock AND iid IS NULL AND p.id IS NOT NULL AND EXISTS(SELECT 1 FROM public.product_ingredients WHERE product_id=p.id) THEN RAISE EXCEPTION 'Este produto já usa receita. Preserve a receita e movimente seus insumos.'; END IF;
 INSERT INTO public.product_categories(user_id,name) VALUES(account,category) ON CONFLICT DO NOTHING;
 IF stock THEN
  IF iid IS NULL THEN INSERT INTO public.ingredients(user_id,name,unit,min_stock,unit_cost,stock_quantity,business_unit) VALUES(account,trim(_values->>'name'),unit,minimum,cost,0,'lanchonete') RETURNING id INTO iid;
  ELSE SELECT * INTO item FROM public.ingredients WHERE id=iid AND user_id=account FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo de estoque inválido.'; END IF;
  UPDATE public.ingredients SET name=trim(_values->>'name'),unit=unit,min_stock=minimum,unit_cost=cost WHERE id=iid AND user_id=account;
  END IF;
 END IF;
 IF _id IS NULL THEN INSERT INTO public.products(user_id,name,category,unit,price,cost,barcode,on_menu,stock_ingredient_id) VALUES(account,trim(_values->>'name'),category,unit,price,cost,nullif(_values->>'barcode',''),coalesce((_values->>'onMenu')::boolean,false),iid) RETURNING id INTO pid;
 ELSE UPDATE public.products SET name=trim(_values->>'name'),category=category,unit=unit,price=price,cost=cost,barcode=nullif(_values->>'barcode',''),on_menu=coalesce((_values->>'onMenu')::boolean,false),stock_ingredient_id=iid WHERE id=p.id RETURNING id INTO pid; END IF;
 IF stock THEN
  INSERT INTO public.product_ingredients(user_id,product_id,ingredient_id,quantity) VALUES(account,pid,iid,1) ON CONFLICT(product_id,ingredient_id) DO NOTHING;
  SELECT * INTO item FROM public.ingredients WHERE id=iid;
  IF qty<>item.stock_quantity THEN INSERT INTO public.stock_movements(user_id,ingredient_id,movement_type,quantity,movement_reason,reason,unit_cost) VALUES(account,iid,'ajuste',qty-item.stock_quantity,CASE WHEN p.id IS NULL THEN 'cadastro' ELSE 'inventario' END,'Estoque informado no cadastro do produto',cost); END IF;
 END IF;
 RETURN pid;
END $$;
CREATE OR REPLACE FUNCTION public.record_inventory_movement(_ingredient uuid,_kind text,_quantity numeric,_cost numeric,_reason text,_supplier text,_invoice text,_notes text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE account uuid:=public.account_owner(); item public.ingredients; delta numeric; mid uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente administradores podem movimentar estoque.' USING ERRCODE='42501'; END IF;
 SELECT * INTO item FROM public.ingredients WHERE id=_ingredient AND user_id=account FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Item inválido.'; END IF;
 IF _quantity IS NULL OR _quantity::text IN('NaN','Infinity','-Infinity') OR _quantity<0 THEN RAISE EXCEPTION 'Quantidade inválida.'; END IF;
 IF _kind='compra' THEN delta:=_quantity;
 ELSIF _kind='inventario' THEN delta:=_quantity-item.stock_quantity;
 ELSIF _kind='ajuste' AND _reason IN('perda_quebra','validade_vencida','consumo_interno','cortesia','furto_extravio') THEN delta:=-_quantity;
 ELSE RAISE EXCEPTION 'Selecione compra, inventário ou um motivo de saída.'; END IF;
 IF delta=0 THEN RAISE EXCEPTION 'Nenhuma alteração de estoque informada.'; END IF;
 INSERT INTO public.stock_movements(user_id,ingredient_id,movement_type,quantity,unit_cost,movement_reason,supplier,invoice,notes,reason)
 VALUES(account,item.id,CASE WHEN _kind='compra' THEN 'entrada' ELSE 'ajuste' END,delta,CASE WHEN _kind='compra' THEN _cost ELSE item.unit_cost END,CASE WHEN _kind='compra' THEN 'compra' WHEN _kind='inventario' THEN 'inventario' ELSE _reason END,nullif(trim(_supplier),''),nullif(trim(_invoice),''),nullif(trim(_notes),''),coalesce(nullif(trim(_notes),''),CASE WHEN _kind='compra' THEN 'Compra / Reposição' WHEN _kind='inventario' THEN 'Acerto de inventário' ELSE _reason END)) RETURNING id INTO mid;
 RETURN mid;
END $$;
REVOKE EXECUTE ON FUNCTION public.save_product_category(uuid,text),public.save_stock_product(uuid,jsonb),public.record_inventory_movement(uuid,text,numeric,numeric,text,text,text,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.save_product_category(uuid,text),public.save_stock_product(uuid,jsonb),public.record_inventory_movement(uuid,text,numeric,numeric,text,text,text,text) TO authenticated,service_role;