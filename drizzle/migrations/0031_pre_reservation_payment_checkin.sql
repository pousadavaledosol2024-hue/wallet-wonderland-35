CREATE OR REPLACE FUNCTION public.confirm_reservation_payment(_reservation uuid, _kind text, _amount numeric, _method text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.reservations; pay numeric; total_paid numeric;
BEGIN
 IF auth.uid() IS NULL OR (NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND account_id=public.account_owner()) AND auth.uid()<>public.account_owner()) THEN RAISE EXCEPTION 'Sem acesso à conta'; END IF;
 IF _kind IS NULL OR _kind NOT IN ('integral','sinal') OR _method IS NULL OR _method NOT IN ('Dinheiro','Pix','Cartão de crédito','Cartão de débito','Transferência') THEN RAISE EXCEPTION 'Pagamento inválido'; END IF;
 SELECT * INTO r FROM public.reservations WHERE id=_reservation FOR UPDATE;
 IF NOT FOUND OR r.user_id<>public.account_owner() OR r.import_feed_id IS NOT NULL OR r.status NOT IN ('pre_reserva','confirmada') THEN RAISE EXCEPTION 'Reserva indisponível para pagamento'; END IF;
 pay := CASE WHEN _kind='integral' THEN greatest(0,r.total_amount-r.paid_amount) ELSE round(coalesce(_amount,0),2) END;
 IF pay<=0 OR pay::text='NaN' OR r.paid_amount+pay>r.total_amount THEN RAISE EXCEPTION 'Valor de pagamento inválido'; END IF;
 IF _kind='sinal' AND r.paid_amount+pay>=r.total_amount THEN RAISE EXCEPTION 'Para quitar o total, use Pago integral'; END IF;
 INSERT INTO public.transactions(user_id,type,category,description,amount,due_date,status,payment_method,business_unit,reservation_id)
 VALUES(r.user_id,'receita','Hospedagem',CASE WHEN _kind='integral' THEN 'Pagamento da reserva — ' ELSE 'Sinal da reserva — ' END||r.guest_name,pay,(now() AT TIME ZONE 'America/Sao_Paulo')::date,'pago',_method,'pousada',r.id);
 total_paid := r.paid_amount+pay;
 UPDATE public.reservations SET paid_amount=total_paid,status='confirmada' WHERE id=r.id;
 RETURN jsonb_build_object('paid',total_paid,'status','confirmada');
END $$;
CREATE OR REPLACE FUNCTION public.check_in_reservation(_reservation uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.reservations; room public.rooms; today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 IF auth.uid() IS NULL OR (NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND account_id=public.account_owner()) AND auth.uid()<>public.account_owner()) THEN RAISE EXCEPTION 'Sem acesso à conta'; END IF;
 SELECT * INTO r FROM public.reservations WHERE id=_reservation FOR UPDATE;
 IF NOT FOUND OR r.user_id<>public.account_owner() OR r.status NOT IN ('pre_reserva','confirmada') THEN RAISE EXCEPTION 'Reserva indisponível para check-in'; END IF;
 IF today<r.check_in OR today>=r.check_out THEN RAISE EXCEPTION 'O check-in só pode ser feito no período da reserva'; END IF;
 SELECT * INTO room FROM public.rooms WHERE id=r.room_id AND user_id=r.user_id FOR UPDATE;
 IF NOT FOUND OR room.status<>'disponivel' THEN RAISE EXCEPTION 'O quarto precisa estar disponível para o check-in'; END IF;
 IF EXISTS(SELECT 1 FROM public.reservations WHERE room_id=r.room_id AND status='hospedado' AND id<>r.id) THEN RAISE EXCEPTION 'O quarto já possui hóspede'; END IF;
 UPDATE public.reservations SET status='hospedado' WHERE id=r.id;
 UPDATE public.rooms SET status='ocupado' WHERE id=r.room_id;
END $$;
REVOKE ALL ON FUNCTION public.confirm_reservation_payment(uuid,text,numeric,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.check_in_reservation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_reservation_payment(uuid,text,numeric,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.check_in_reservation(uuid) TO authenticated;