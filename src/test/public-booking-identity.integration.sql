-- Regression test for the deployed guest-linking triggers. All fixtures roll back.
BEGIN;
DO $$
DECLARE _account constant uuid := 'e8aaf4fe-d8fd-4297-b4c0-5ca1952c31d2'; _room uuid := gen_random_uuid(); _guest uuid := gen_random_uuid(); _reservation uuid := gen_random_uuid(); doc text := 'SEC' || upper(left(replace(gen_random_uuid()::text,'-',''),20)); email text := gen_random_uuid()::text || '@example.com'; revision text; before_guest jsonb; after_guest jsonb; snapshot jsonb; reserved_guest uuid;
BEGIN
 INSERT INTO public.rooms(id,user_id,name,capacity,daily_rate) VALUES(_room,_account,'Security regression temporary room',2,145);
 INSERT INTO public.guests(id,user_id,full_name,document,document_type,email,phone,birth_date,address) VALUES(_guest,_account,'Original identity',doc,'passaporte',email,'35988881111','1980-01-01','Original private address');
 SELECT to_jsonb(g) INTO before_guest FROM public.guests g WHERE id=_guest;
 SELECT md5(r.daily_rate::text || coalesce(s.settings,'{}'::jsonb)::text) INTO revision FROM public.rooms r LEFT JOIN public.site_settings s ON s.user_id=r.user_id WHERE r.id=_room;
 PERFORM public.create_public_pre_reservation(_reservation,_room,current_date+60,current_date+62,1,'Submitted identity','35999992222',email,'Security regression only',287.90,revision);
 SELECT guest_id INTO reserved_guest FROM public.reservations WHERE id=_reservation;
 SELECT to_jsonb(g) INTO after_guest FROM public.guests g WHERE id=_guest;
 IF reserved_guest IS DISTINCT FROM _guest OR after_guest IS DISTINCT FROM before_guest THEN RAISE EXCEPTION 'Known-email public booking changed the shared identity'; END IF;
 SELECT fnrh_snapshot INTO snapshot FROM public.reservation_guests WHERE reservation_id=_reservation AND guest_id=_guest AND is_primary;
 IF snapshot->>'full_name' IS DISTINCT FROM 'Submitted identity' OR snapshot->>'birth_date' IS NOT NULL OR snapshot->>'address' IS NOT NULL THEN RAISE EXCEPTION 'Public snapshot leaked private identity fields'; END IF;
 UPDATE public.reservations SET guest_document=doc,guest_name='Submitted document identity',guest_phone='35977773333' WHERE id=_reservation;
 IF (SELECT guest_id FROM public.reservations WHERE id=_reservation) IS DISTINCT FROM _guest THEN RAISE EXCEPTION 'Known-document booking stopped linking the existing guest'; END IF;
 SELECT to_jsonb(g) INTO after_guest FROM public.guests g WHERE id=_guest;
 IF after_guest IS DISTINCT FROM before_guest THEN RAISE EXCEPTION 'Known-document public update changed the shared identity'; END IF;
 IF (SELECT total_amount FROM public.reservations WHERE id=_reservation)<>287.90 THEN RAISE EXCEPTION 'Stored net total changed'; END IF;
 UPDATE public.reservations SET fnrh_status='enviado',fnrh_protocol='TEST-NOT-SENT' WHERE id=_reservation;
 SELECT fnrh_snapshot INTO snapshot FROM public.reservation_guests WHERE reservation_id=_reservation AND is_primary;
 UPDATE public.reservations SET guest_phone='35911114444' WHERE id=_reservation;
 IF (SELECT fnrh_snapshot FROM public.reservation_guests WHERE reservation_id=_reservation AND is_primary) IS DISTINCT FROM snapshot THEN RAISE EXCEPTION 'Previously sent snapshot was rewritten'; END IF;
 RAISE NOTICE 'Public identity isolated, net total and sent snapshots preserved';
END $$;
ROLLBACK;