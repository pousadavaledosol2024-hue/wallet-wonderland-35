REVOKE EXECUTE ON FUNCTION public.attach_menu_order_to_stay(uuid) FROM authenticated;
COMMENT ON FUNCTION public.attach_menu_order_to_stay(uuid) IS 'DEPRECATED: replaced by approve_menu_room_charge(uuid,uuid) with explicit stay confirmation';
CREATE FUNCTION public.approve_menu_room_charge(_order uuid,_reservation uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o public.orders; r public.reservations; d date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sem permissão.' USING ERRCODE='42501'; END IF;
 SELECT * INTO o FROM public.orders WHERE id=_order AND user_id=public.account_owner() FOR UPDATE;
 IF NOT FOUND OR o.status<>'aberta' OR o.origin<>'cardapio' OR o.reservation_id IS NOT NULL OR o.requested_room_id IS NULL THEN RAISE EXCEPTION 'Pedido indisponível para cobrança no quarto.'; END IF;
 SELECT * INTO r FROM public.reservations WHERE id=_reservation AND user_id=o.user_id AND room_id=o.requested_room_id AND status='hospedado' AND check_in<=d AND check_out>=d FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'A estadia mudou. Confira o hóspede antes de cobrar.'; END IF;
 UPDATE public.orders SET reservation_id=r.id WHERE id=o.id;
 RETURN r.id;
END $$;
REVOKE ALL ON FUNCTION public.approve_menu_room_charge(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.approve_menu_room_charge(uuid,uuid) TO authenticated;
CREATE FUNCTION public.authorize_hr_pay_write(_actor uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE account uuid;
BEGIN
 IF coalesce(auth.jwt()->>'role','')<>'service_role' THEN RAISE EXCEPTION 'Sem permissão.' USING ERRCODE='42501'; END IF;
 SELECT account_id INTO account FROM public.user_roles WHERE user_id=_actor AND role='admin';
 IF account IS NULL THEN RAISE EXCEPTION 'Somente administradores podem gerenciar o RH.' USING ERRCODE='42501'; END IF;
 RETURN account;
END $$;
REVOKE ALL ON FUNCTION public.authorize_hr_pay_write(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.authorize_hr_pay_write(uuid) TO service_role;
CREATE FUNCTION public.save_hr_employee(_actor uuid,_values jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE account uuid := public.authorize_hr_pay_write(_actor); v public.hr_employees; e public.hr_employees; actor_mail text; result uuid; own boolean;
BEGIN
 SELECT lower(trim(email)) INTO actor_mail FROM auth.users WHERE id=_actor;
 SELECT * INTO v FROM jsonb_populate_record(NULL::public.hr_employees,_values);
 IF v.salary NOT BETWEEN 0 AND 1000000 OR v.salary IS NULL OR length(trim(v.name)) NOT BETWEEN 2 AND 120 OR v.name IS NULL THEN RAISE EXCEPTION 'Cadastro inválido.'; END IF;
 IF v.id IS NOT NULL THEN
  SELECT * INTO e FROM public.hr_employees WHERE id=v.id AND account_id=account FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Colaborador não encontrado.'; END IF;
  own := coalesce(e.auth_user_id=_actor,false) OR (nullif(actor_mail,'') IS NOT NULL AND lower(trim(e.email))=actor_mail);
  IF own AND e.salary IS DISTINCT FROM v.salary THEN RAISE EXCEPTION 'Outro administrador deve alterar o seu salário.' USING ERRCODE='42501'; END IF;
  IF own AND e.auth_user_id IS NULL AND lower(trim(e.email)) IS DISTINCT FROM lower(trim(v.email)) THEN RAISE EXCEPTION 'Outro administrador deve alterar o e-mail do seu cadastro não vinculado.' USING ERRCODE='42501'; END IF;
  UPDATE public.hr_employees SET name=v.name,email=v.email,cpf=v.cpf,birth_date=v.birth_date,phone=v.phone,address=v.address,job_title=v.job_title,salary=v.salary,hired_on=v.hired_on,active=v.active,shift_start=v.shift_start,sunday_interval=v.sunday_interval,updated_at=now() WHERE id=e.id RETURNING id INTO result;
 ELSE
  IF nullif(actor_mail,'') IS NOT NULL AND lower(trim(v.email))=actor_mail THEN RAISE EXCEPTION 'Outro administrador deve cadastrar o seu salário.' USING ERRCODE='42501'; END IF;
  INSERT INTO public.hr_employees(account_id,name,email,cpf,birth_date,phone,address,job_title,salary,hired_on,active,shift_start,sunday_interval) VALUES(account,v.name,v.email,v.cpf,v.birth_date,v.phone,v.address,v.job_title,v.salary,v.hired_on,v.active,v.shift_start,v.sunday_interval) RETURNING id INTO result;
 END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.save_hr_employee(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_hr_employee(uuid,jsonb) TO service_role;
CREATE FUNCTION public.link_hr_employee(_actor uuid,_employee uuid,_user uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE account uuid := public.authorize_hr_pay_write(_actor); e public.hr_employees;
BEGIN
 SELECT * INTO e FROM public.hr_employees WHERE id=_employee AND account_id=account FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Colaborador não encontrado.'; END IF;
 IF e.auth_user_id IS NOT DISTINCT FROM _user THEN RETURN; END IF;
 IF _actor=_user OR e.auth_user_id=_actor THEN RAISE EXCEPTION 'Outro administrador deve vincular ou alterar o seu próprio acesso de colaborador.' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=_user AND email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'A conta deve estar confirmada antes de vincular.'; END IF;
 UPDATE public.hr_employees SET auth_user_id=_user WHERE id=e.id;
END $$;
REVOKE ALL ON FUNCTION public.link_hr_employee(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.link_hr_employee(uuid,uuid,uuid) TO service_role;
CREATE FUNCTION public.save_hr_payroll(_actor uuid,_employee uuid,_period text,_payload jsonb,_publish boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE account uuid := public.authorize_hr_pay_write(_actor); e public.hr_employees; entry public.hr_entries; actor_mail text;
BEGIN
 SELECT * INTO e FROM public.hr_employees WHERE id=_employee AND account_id=account FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Colaborador não encontrado.'; END IF;
 SELECT lower(trim(email)) INTO actor_mail FROM auth.users WHERE id=_actor;
 IF e.auth_user_id=_actor OR (nullif(actor_mail,'') IS NOT NULL AND lower(trim(e.email))=actor_mail) THEN RAISE EXCEPTION 'Outro administrador deve apurar ou publicar a sua folha.' USING ERRCODE='42501'; END IF;
 IF _period !~ '^\d{4}-(0[1-9]|1[0-2])$' OR (_payload->>'base')::numeric IS DISTINCT FROM e.salary THEN RAISE EXCEPTION 'O salário mudou. Recarregue antes de apurar a folha.' USING ERRCODE='40001'; END IF;
 SELECT * INTO entry FROM public.hr_entries WHERE employee_id=e.id AND account_id=account AND kind='payroll' AND period=_period FOR UPDATE;
 IF entry.status='published' THEN RAISE EXCEPTION 'Demonstrativo publicado é imutável.'; END IF;
 IF entry.id IS NULL THEN INSERT INTO public.hr_entries(account_id,employee_id,period,kind,status,payload,created_by) VALUES(account,e.id,_period,'payroll',CASE WHEN _publish THEN 'published' ELSE 'draft' END,_payload,_actor);
 ELSE UPDATE public.hr_entries SET payload=_payload,status=CASE WHEN _publish THEN 'published' ELSE 'draft' END,updated_at=now() WHERE id=entry.id AND status='draft'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.save_hr_payroll(uuid,uuid,text,jsonb,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_hr_payroll(uuid,uuid,text,jsonb,boolean) TO service_role;