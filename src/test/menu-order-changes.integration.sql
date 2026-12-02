-- Order change/cancel rules against the real triggers. Everything rolls back.
BEGIN;
DO $$
DECLARE _acc constant uuid := 'e8aaf4fe-d8fd-4297-b4c0-5ca1952c31d2'; _ing uuid := gen_random_uuid(); _p1 uuid := gen_random_uuid(); _p2 uuid := gen_random_uuid();
  _o uuid := gen_random_uuid(); _o2 uuid := gen_random_uuid(); _tok uuid; _tok2 uuid; _i1 uuid; _i2 uuid; blocked boolean;
BEGIN
 INSERT INTO public.ingredients(id,user_id,name,unit,stock_quantity,min_stock,unit_cost) VALUES(_ing,_acc,'Temporary bun','un',100,0,1);
 INSERT INTO public.products(id,user_id,name,category,price,cost,on_menu,active) VALUES(_p1,_acc,'Temporary burger','Lanches',20,0,true,true),(_p2,_acc,'Temporary juice','Bebidas',8,0,true,true);
 INSERT INTO public.product_ingredients(user_id,product_id,ingredient_id,quantity) VALUES(_acc,_p1,_ing,1);
 INSERT INTO public.orders(id,user_id,origin,kitchen_status,status) VALUES(_o,_acc,'cardapio','pendente','aberta') RETURNING guest_token INTO _tok;
 INSERT INTO public.order_items(id,user_id,order_id,product_id,product_name,quantity,unit_price) VALUES(gen_random_uuid(),_acc,_o,_p1,'Temporary burger',3,20) RETURNING id INTO _i1;
 IF (SELECT stock_quantity FROM public.ingredients WHERE id=_ing) <> 97 THEN RAISE EXCEPTION 'order did not consume stock'; END IF;

 -- Guest reduces 3 -> 1 and adds a juice: 2 buns return, total 20 + 8.
 PERFORM public.guest_change_order(_tok, jsonb_build_array(jsonb_build_object('item_id',_i1,'quantity',1), jsonb_build_object('product_id',_p2,'quantity',1)), 'sem cebola');
 IF (SELECT stock_quantity FROM public.ingredients WHERE id=_ing) <> 99 THEN RAISE EXCEPTION 'reduction did not return stock'; END IF;
 IF (SELECT total FROM public.orders WHERE id=_o) <> 28 THEN RAISE EXCEPTION 'total not recalculated'; END IF;
 IF (SELECT jsonb_array_length(change_log) FROM public.orders WHERE id=_o) <> 1 THEN RAISE EXCEPTION 'change not logged'; END IF;

 -- Guest removes the burger line entirely: the bun returns.
 SELECT id INTO _i2 FROM public.order_items WHERE order_id=_o AND product_id=_p2;
 PERFORM public.guest_change_order(_tok, jsonb_build_array(jsonb_build_object('item_id',_i2,'quantity',1)), 'sem cebola');
 IF (SELECT stock_quantity FROM public.ingredients WHERE id=_ing) <> 100 OR (SELECT total FROM public.orders WHERE id=_o) <> 8 THEN RAISE EXCEPTION 'removal did not return stock or total'; END IF;

 -- Kitchen starts: guest change and cancel are refused.
 UPDATE public.orders SET kitchen_status='em_preparo' WHERE id=_o;
 blocked := false; BEGIN PERFORM public.guest_cancel_order(_tok); EXCEPTION WHEN raise_exception THEN blocked := true; END;
 IF NOT blocked OR (SELECT status FROM public.orders WHERE id=_o) <> 'aberta' THEN RAISE EXCEPTION 'guest cancelled after preparation started'; END IF;
 blocked := false; BEGIN PERFORM public.guest_change_order(_tok, jsonb_build_array(jsonb_build_object('item_id',_i2,'quantity',2)), ''); EXCEPTION WHEN raise_exception THEN blocked := true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'guest changed after preparation started'; END IF;

 -- Staff RPCs require a signed-in team member.
 blocked := false; BEGIN PERFORM public.staff_cancel_order(_o, 'x'); EXCEPTION WHEN insufficient_privilege THEN blocked := true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'unsigned staff cancel accepted'; END IF;

 -- Guest cancels a pending order with a recipe: stock returns, lines kept, order leaves every bill.
 INSERT INTO public.orders(id,user_id,origin,kitchen_status,status) VALUES(_o2,_acc,'cardapio','pendente','aberta') RETURNING guest_token INTO _tok2;
 INSERT INTO public.order_items(user_id,order_id,product_id,product_name,quantity,unit_price) VALUES(_acc,_o2,_p1,'Temporary burger',2,20);
 PERFORM public.guest_cancel_order(_tok2);
 IF (SELECT stock_quantity FROM public.ingredients WHERE id=_ing) <> 100 THEN RAISE EXCEPTION 'cancel did not return stock'; END IF;
 IF (SELECT status||'/'||kitchen_status||'/'||cancelled_by FROM public.orders WHERE id=_o2) <> 'cancelada/cancelado/hospede' THEN RAISE EXCEPTION 'cancel state wrong'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.order_items WHERE order_id=_o2) THEN RAISE EXCEPTION 'cancel lost the lines'; END IF;
 blocked := false; BEGIN PERFORM public.guest_cancel_order(_tok2); EXCEPTION WHEN raise_exception THEN blocked := true; END;
 IF NOT blocked OR (SELECT stock_quantity FROM public.ingredients WHERE id=_ing) <> 100 THEN RAISE EXCEPTION 'double cancel returned stock twice'; END IF;
 RAISE NOTICE 'menu order change checks passed';
END $$;
ROLLBACK;
