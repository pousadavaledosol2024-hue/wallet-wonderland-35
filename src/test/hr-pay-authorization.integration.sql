-- Deployed authorization regression. Fixtures and published test payroll roll back.
BEGIN;
SET LOCAL "request.jwt.claims" = '{"role":"service_role"}';
DO $$
DECLARE actor constant uuid := 'e8aaf4fe-d8fd-4297-b4c0-5ca1952c31d2'; self_id uuid := gen_random_uuid(); other_id uuid := gen_random_uuid(); e public.hr_employees; values jsonb; blocked boolean; before_entry jsonb;
BEGIN
 INSERT INTO public.hr_employees(id,account_id,auth_user_id,name,email,job_title,salary,hired_on) VALUES(self_id,actor,actor,'Temporary security self-pay','security-self@example.com','Recepção',2200,current_date-365);
 INSERT INTO public.hr_employees(id,account_id,name,email,job_title,salary,hired_on) VALUES(other_id,actor,'Temporary security other-pay','security-other@example.com','Recepção',2200,current_date-365);
 SELECT * INTO e FROM public.hr_employees WHERE id=self_id; values := to_jsonb(e)||jsonb_build_object('salary',2500); blocked := false;
 BEGIN PERFORM public.save_hr_employee(actor,values); EXCEPTION WHEN insufficient_privilege THEN blocked := true; END;
 IF NOT blocked OR (SELECT salary FROM public.hr_employees WHERE id=self_id)<>2200 THEN RAISE EXCEPTION 'Self salary escalation was not blocked'; END IF;
 blocked := false;
 BEGIN PERFORM public.save_hr_payroll(actor,self_id,'2070-01','{"base":2200,"additions":500,"gross":2700,"net":2700}',true); EXCEPTION WHEN insufficient_privilege THEN blocked := true; END;
 IF NOT blocked OR EXISTS(SELECT 1 FROM public.hr_entries WHERE employee_id=self_id AND kind='payroll') THEN RAISE EXCEPTION 'Self payroll escalation was not blocked'; END IF;
 blocked := false;
 BEGIN PERFORM public.link_hr_employee(actor,other_id,actor); EXCEPTION WHEN insufficient_privilege THEN blocked := true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Self linking bypass was not blocked'; END IF;
 blocked := false;
 BEGIN PERFORM public.link_hr_employee(actor,self_id,gen_random_uuid()); EXCEPTION WHEN insufficient_privilege THEN blocked := true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Self relinking bypass was not blocked'; END IF;
 SELECT * INTO e FROM public.hr_employees WHERE id=other_id;
 PERFORM public.save_hr_employee(actor,to_jsonb(e)||jsonb_build_object('salary',2500));
 IF (SELECT salary FROM public.hr_employees WHERE id=other_id)<>2500 THEN RAISE EXCEPTION 'Other employee salary update stopped working'; END IF;
 PERFORM public.save_hr_payroll(actor,other_id,'2070-01','{"base":2500,"additions":150,"gross":2650,"net":2650}',true);
 SELECT to_jsonb(h) INTO before_entry FROM public.hr_entries h WHERE employee_id=other_id AND kind='payroll'; blocked := false;
 BEGIN PERFORM public.save_hr_payroll(actor,other_id,'2070-01','{"base":2500,"additions":9999}',true); EXCEPTION WHEN raise_exception THEN blocked := true; END;
 IF NOT blocked OR (SELECT to_jsonb(h) FROM public.hr_entries h WHERE employee_id=other_id AND kind='payroll') IS DISTINCT FROM before_entry THEN RAISE EXCEPTION 'Published payroll was rewritten'; END IF;
END $$;
ROLLBACK;