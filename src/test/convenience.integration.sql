-- Run through the database test tool with test.actor set to a temporary auth user.
-- All fixtures live in a new isolated account and roll back before this DO ends.
DO $$
DECLARE acct uuid:=gen_random_uuid(); actor uuid:=nullif(current_setting('test.actor',true),'')::uuid; item uuid; prod uuid; ord uuid; cat uuid;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'Set test.actor to a temporary test user UUID'; END IF;
 BEGIN
  INSERT INTO public.user_roles(user_id,account_id,role) VALUES(actor,acct,'admin');
  PERFORM set_config('request.jwt.claim.sub',actor::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
  INSERT INTO public.ingredients(user_id,name,unit,stock_quantity,unit_cost) VALUES(acct,'Test initial stock','kg',1.5,2) RETURNING id INTO item;
  IF NOT EXISTS(SELECT 1 FROM public.stock_movements WHERE ingredient_id=item AND movement_reason='cadastro' AND balance_before=0 AND balance_after=1.5 AND total_cost=3) THEN RAISE EXCEPTION 'Initial stock history failed'; END IF;
  prod:=public.save_stock_product(NULL,jsonb_build_object('name','Test stock product','category','Mercearia Básica','unit','un','cost',2,'price',5,'stock',10,'minimum',3,'barcode','','directStock',true,'onMenu',false));
  SELECT stock_ingredient_id INTO item FROM public.products WHERE id=prod;
  IF (SELECT stock_quantity FROM public.ingredients WHERE id=item)<>10 THEN RAISE EXCEPTION 'Initial product quantity failed'; END IF;
  PERFORM public.record_inventory_movement(item,'compra',5,2.5,'','','NF-TEST','');
  IF NOT EXISTS(SELECT 1 FROM public.stock_movements WHERE ingredient_id=item AND movement_reason='compra' AND balance_before=10 AND balance_after=15 AND total_cost=12.5) THEN RAISE EXCEPTION 'Purchase ledger failed'; END IF;
  IF (SELECT cost FROM public.products WHERE id=prod)<>2.5 THEN RAISE EXCEPTION 'Purchase cost failed'; END IF;
  SELECT id INTO cat FROM public.product_categories WHERE user_id=acct AND name='Mercearia Básica';
  PERFORM public.save_product_category(cat,'Renamed test category');
  IF (SELECT category FROM public.products WHERE id=prod)<>'Renamed test category' THEN RAISE EXCEPTION 'Category rename failed'; END IF;
  INSERT INTO public.orders(user_id,table_label) VALUES(acct,'Balcão') RETURNING id INTO ord;
  INSERT INTO public.order_items(user_id,order_id,product_id,product_name,quantity,unit_price) VALUES(acct,ord,prod,'Test item',2,5);
  IF (SELECT stock_quantity FROM public.ingredients WHERE id=item)<>13 THEN RAISE EXCEPTION 'Sale stock deduction failed'; END IF;
  PERFORM public.staff_cancel_order(ord,'Test');
  IF (SELECT stock_quantity FROM public.ingredients WHERE id=item)<>15 THEN RAISE EXCEPTION 'Cancellation return failed'; END IF;
  BEGIN PERFORM public.staff_cancel_order(ord,'Repeat'); EXCEPTION WHEN OTHERS THEN NULL; END;
  IF (SELECT stock_quantity FROM public.ingredients WHERE id=item)<>15 THEN RAISE EXCEPTION 'Double stock return'; END IF;
  PERFORM public.record_inventory_movement(item,'inventario',12,2.5,'','','','');
  IF (SELECT stock_quantity FROM public.ingredients WHERE id=item)<>12 THEN RAISE EXCEPTION 'Inventory count failed'; END IF;
  BEGIN
   PERFORM public.record_inventory_movement(item,'ajuste',1,2.5,'','','','');
   RAISE EXCEPTION 'Adjustment accepted without a reason';
  EXCEPTION WHEN OTHERS THEN
   IF SQLERRM='Adjustment accepted without a reason' THEN RAISE; END IF;
  END;
  RAISE EXCEPTION 'TEST_OK_ROLLBACK';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'TEST_OK_ROLLBACK' THEN RAISE; END IF;
 END;
END $$;
