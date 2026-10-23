-- Manual unavailability is stored as a reservation-like row so the same guard, availability blocks, public APIs and iCal exports apply to it.
ALTER TABLE public.reservations ADD COLUMN IF NOT EXISTS block_reason text;
ALTER TABLE public.reservations DROP CONSTRAINT IF EXISTS reservations_status_check;
ALTER TABLE public.reservations ADD CONSTRAINT reservations_status_check CHECK (status = ANY (ARRAY['pre_reserva','confirmada','hospedado','finalizada','cancelada','bloqueio']));
ALTER TABLE public.reservations ADD CONSTRAINT reservations_block_reason_check CHECK (block_reason IS NULL OR block_reason = ANY (ARRAY['uso_proprio','proprietario','manutencao','outros']));
ALTER TABLE public.reservations ADD CONSTRAINT reservations_block_requires_reason CHECK (status <> 'bloqueio' OR block_reason IS NOT NULL);

CREATE OR REPLACE FUNCTION public.guard_reservation_availability()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
 IF NEW.check_out <= NEW.check_in THEN RAISE EXCEPTION 'A saída deve ser após a entrada.' USING ERRCODE = '23514'; END IF;
 PERFORM id FROM public.rooms WHERE id IN (NEW.room_id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.room_id ELSE NEW.room_id END) ORDER BY id FOR UPDATE;
 IF NOT EXISTS (SELECT 1 FROM public.rooms WHERE id = NEW.room_id AND user_id = NEW.user_id) THEN RAISE EXCEPTION 'Quarto inválido para esta conta.' USING ERRCODE = '23514'; END IF;
 IF NEW.status IN ('pre_reserva','confirmada','hospedado','bloqueio') AND EXISTS (SELECT 1 FROM public.reservations r WHERE r.room_id = NEW.room_id AND r.id <> NEW.id AND r.status IN ('pre_reserva','confirmada','hospedado','bloqueio') AND r.check_in < NEW.check_out AND r.check_out > NEW.check_in) THEN RAISE EXCEPTION 'Este quarto já está reservado ou bloqueado nas datas selecionadas.' USING ERRCODE = '23P01'; END IF;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.sync_availability_block()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
 IF TG_OP = 'DELETE' THEN DELETE FROM public.availability_blocks WHERE reservation_id = OLD.id; RETURN OLD; END IF;
 IF NEW.status IN ('pre_reserva','confirmada','hospedado','bloqueio') THEN
 INSERT INTO public.availability_blocks(reservation_id, room_id, check_in, check_out) VALUES (NEW.id, NEW.room_id, NEW.check_in, NEW.check_out) ON CONFLICT(reservation_id) DO UPDATE SET room_id = EXCLUDED.room_id, check_in = EXCLUDED.check_in, check_out = EXCLUDED.check_out;
 ELSE DELETE FROM public.availability_blocks WHERE reservation_id = NEW.id;
 END IF;
 RETURN NEW;
END $function$;