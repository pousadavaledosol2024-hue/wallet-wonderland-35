-- Public/legacy billing guards. Temporary orders and stays all roll back.
BEGIN;
DO $$
DECLARE _account constant uuid := 'e8aaf4fe-d8fd-4297-b4c0-5ca1952c31d2'; _room uuid := gen_random_uuid(); _stay uuid := gen_random_uuid(); _order uuid := gen_random_uuid(); blocked boolean;
BEGIN
 INSERT INTO public.rooms(id,user_id,name,capacity,daily_rate) VALUES(_room,_account,'Temporary security guard suite',2,145);
 INSERT INTO public.reservations(id,user_id,room_id,guest_name,check_in,check_out,total_amount,status) VALUES(_stay,_account,_room,'Temporary security guard guest',current_date,current_date+1,287.90,'hospedado');
 INSERT INTO public.orders(id,user_id,reservation_id,origin,kitchen_status) VALUES(_order,_account,_stay,'cardapio','pendente');
 IF (SELECT reservation_id FROM public.orders WHERE id=_order) IS NOT NULL OR (SELECT requested_room_id FROM public.orders WHERE id=_order) IS DISTINCT FROM _room THEN RAISE EXCEPTION 'Legacy public order became a guest charge'; END IF;
 blocked := false;
 BEGIN UPDATE public.orders SET reservation_id=_stay WHERE id=_order; EXCEPTION WHEN insufficient_privilege THEN blocked := true; END;
 IF NOT blocked OR EXISTS(SELECT 1 FROM public.orders WHERE reservation_id=_stay) THEN RAISE EXCEPTION 'Public update attached an unapproved charge'; END IF;
 blocked := false;
 BEGIN PERFORM public.approve_menu_room_charge(_order,_stay); EXCEPTION WHEN insufficient_privilege THEN blocked := true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Unsigned approval was accepted'; END IF;
 UPDATE public.orders SET status='fechada' WHERE id=_order; blocked := false;
 BEGIN UPDATE public.orders SET reservation_id=_stay WHERE id=_order; EXCEPTION WHEN raise_exception THEN blocked := true; END;
 IF NOT blocked OR (SELECT reservation_id FROM public.orders WHERE id=_order) IS NOT NULL THEN RAISE EXCEPTION 'Closed order was rewritten'; END IF;
END $$;
ROLLBACK;