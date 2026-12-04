CREATE OR REPLACE FUNCTION public.guard_reservation_availability()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _active text[] := ARRAY['pre_reserva','confirmada','hospedado','bloqueio'];
BEGIN
 IF NEW.check_out <= NEW.check_in THEN RAISE EXCEPTION 'A saída deve ser após a entrada.' USING ERRCODE = '23514'; END IF;
 -- A row that already holds the same room and dates is not re-validated: amount, guest, notes and status edits must never fail on a pre-existing overlap.
 IF TG_OP = 'UPDATE' AND OLD.user_id = NEW.user_id AND OLD.room_id = NEW.room_id AND OLD.check_in = NEW.check_in AND OLD.check_out = NEW.check_out
    AND OLD.status = ANY(_active) AND NEW.status = ANY(_active) THEN RETURN NEW; END IF;
 PERFORM id FROM public.rooms WHERE id IN (NEW.room_id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.room_id ELSE NEW.room_id END) ORDER BY id FOR UPDATE;
 IF NOT EXISTS (SELECT 1 FROM public.rooms WHERE id = NEW.room_id AND user_id = NEW.user_id) THEN RAISE EXCEPTION 'Quarto inválido para esta conta.' USING ERRCODE = '23514'; END IF;
 IF NEW.status = ANY(_active) AND EXISTS (SELECT 1 FROM public.reservations r WHERE r.room_id = NEW.room_id AND r.id <> NEW.id AND r.status = ANY(_active) AND r.check_in < NEW.check_out AND r.check_out > NEW.check_in
   AND NOT (NEW.import_feed_id IS NOT NULL AND r.import_feed_id = NEW.import_feed_id AND r.external_uid = NEW.external_uid)) THEN RAISE EXCEPTION 'Este quarto já está reservado ou bloqueado nas datas selecionadas.' USING ERRCODE = '23P01'; END IF;
 RETURN NEW;
END $function$;