ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS requested_room_id uuid REFERENCES public.rooms(id) ON DELETE SET NULL;
CREATE OR REPLACE FUNCTION public.attach_menu_order_to_stay(_order uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o public.orders; rid uuid; d date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sem permissão.' USING ERRCODE='42501'; END IF;
 SELECT * INTO o FROM public.orders WHERE id=_order AND user_id=public.account_owner() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pedido não encontrado.'; END IF;
 IF o.status<>'aberta' OR o.reservation_id IS NOT NULL OR o.requested_room_id IS NULL THEN RAISE EXCEPTION 'Este pedido não pode ser lançado na conta do quarto.'; END IF;
 SELECT id INTO rid FROM public.reservations WHERE user_id=o.user_id AND room_id=o.requested_room_id AND status='hospedado' AND check_in<=d AND check_out>=d ORDER BY check_in DESC LIMIT 1;
 IF rid IS NULL THEN RAISE EXCEPTION 'Não há hóspede com check-in neste quarto.'; END IF;
 UPDATE public.orders SET reservation_id=rid WHERE id=o.id;
 RETURN rid;
END $$;
REVOKE ALL ON FUNCTION public.attach_menu_order_to_stay(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.attach_menu_order_to_stay(uuid) TO authenticated;