CREATE FUNCTION public.guard_public_menu_charge() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.origin='cardapio' THEN
  IF NEW.requested_room_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.rooms WHERE id=NEW.requested_room_id AND user_id=NEW.user_id) THEN RAISE EXCEPTION 'Quarto indicado inválido.' USING ERRCODE='22023'; END IF;
  IF TG_OP='INSERT' THEN
   IF NEW.requested_room_id IS NULL AND NEW.reservation_id IS NOT NULL THEN SELECT room_id INTO NEW.requested_room_id FROM public.reservations WHERE id=NEW.reservation_id AND user_id=NEW.user_id; END IF;
   NEW.reservation_id := NULL;
  ELSIF NEW.reservation_id IS DISTINCT FROM OLD.reservation_id THEN
   IF OLD.status<>'aberta' THEN RAISE EXCEPTION 'Pedidos encerrados são preservados.'; END IF;
   IF auth.uid() IS NULL OR public.account_owner()<>NEW.user_id THEN RAISE EXCEPTION 'A equipe deve confirmar a cobrança na estadia.' USING ERRCODE='42501'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_public_menu_charge BEFORE INSERT OR UPDATE OF reservation_id,requested_room_id ON public.orders FOR EACH ROW EXECUTE FUNCTION public.guard_public_menu_charge();