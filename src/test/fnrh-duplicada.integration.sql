-- Regression test for the duplicated FNRH form (migration 0067). All fixtures roll back.
-- (1) The sync trigger snapshot carries only the submitted identity (name,
-- document, phone, email) — no null-valued birth_date/address/rg keys that
-- used to shadow the complete shared record in the {...guest, ...snapshot}
-- merge, so the reservation showed an incomplete form while Clientes had
-- it right. (2) Correcting the CPF on resend must not create a second
-- guests row: link_reservation_guest adopts the new document on the
-- already-linked guest instead of inserting a new one.
BEGIN;
DO $$
DECLARE _account constant uuid := 'e8aaf4fe-d8fd-4297-b4c0-5ca1952c31d2'; _room uuid := gen_random_uuid(); _reservation uuid := gen_random_uuid(); doc text := 'SEC' || upper(left(replace(gen_random_uuid()::text,'-',''),20)); doc2 text := 'SEC' || upper(left(replace(gen_random_uuid()::text,'-',''),20)); email text := gen_random_uuid()::text || '@example.com'; revision text; snapshot jsonb; merged_birth text; merged_address text; merged_rg text; guest_count integer; linked_guest uuid;
BEGIN
 INSERT INTO public.rooms(id,user_id,name,capacity,daily_rate) VALUES(_room,_account,'FNRH duplicada temporary room',2,145);
 SELECT md5(r.daily_rate::text || coalesce(s.settings,'{}'::jsonb)::text) INTO revision FROM public.rooms r LEFT JOIN public.site_settings s ON s.user_id=r.user_id WHERE r.id=_room;
 PERFORM public.create_public_pre_reservation(_reservation,_room,current_date+60,current_date+62,1,'Hospede Completo','35999990000',email,'FNRH duplicada regression only',290,revision);
 SELECT guest_id INTO linked_guest FROM public.reservations WHERE id=_reservation;
 IF linked_guest IS NULL THEN RAISE EXCEPTION 'Reserva sem hóspede vinculado'; END IF;
 UPDATE public.guests SET document=doc, birth_date='1990-05-10', nationality='Brasileira', address='Rua Teste, 123, Centro - 37000-000', rg='MG123456', rg_issuer='SSP/MG' WHERE id=linked_guest;
 SELECT fnrh_snapshot INTO snapshot FROM public.reservation_guests WHERE reservation_id=_reservation AND guest_id=linked_guest AND is_primary;
 IF snapshot IS NULL OR snapshot->>'full_name' IS DISTINCT FROM 'Hospede Completo' THEN RAISE EXCEPTION 'Snapshot sem a identidade enviada'; END IF;
 IF (snapshot ? 'birth_date') OR (snapshot ? 'address') OR (snapshot ? 'rg') OR (snapshot ? 'rg_issuer') THEN RAISE EXCEPTION 'Snapshot ainda carrega chaves que escondem o cadastro'; END IF;
 SELECT (to_jsonb(g) || coalesce(snapshot,'{}'::jsonb))->>'birth_date', (to_jsonb(g) || coalesce(snapshot,'{}'::jsonb))->>'address', (to_jsonb(g) || coalesce(snapshot,'{}'::jsonb))->>'rg' INTO merged_birth, merged_address, merged_rg FROM public.guests g WHERE g.id=linked_guest;
 IF merged_birth IS DISTINCT FROM '1990-05-10' OR merged_address IS DISTINCT FROM 'Rua Teste, 123, Centro - 37000-000' OR merged_rg IS DISTINCT FROM 'MG123456' THEN RAISE EXCEPTION 'Ficha incompleta no detalhe apesar do cadastro completo'; END IF;
 UPDATE public.reservations SET guest_document=doc2 WHERE id=_reservation;
 SELECT count(*) INTO guest_count FROM public.guests WHERE user_id=_account AND email=email;
 IF guest_count <> 1 THEN RAISE EXCEPTION 'Correção de CPF criou cadastro duplicado'; END IF;
 IF (SELECT guest_id FROM public.reservations WHERE id=_reservation) IS DISTINCT FROM linked_guest THEN RAISE EXCEPTION 'Correção de CPF trocou o hóspede vinculado'; END IF;
 IF (SELECT document FROM public.guests WHERE id=linked_guest) IS DISTINCT FROM doc2 THEN RAISE EXCEPTION 'Documento corrigido não foi adotado no cadastro vinculado'; END IF;
 SELECT fnrh_snapshot INTO snapshot FROM public.reservation_guests WHERE reservation_id=_reservation AND guest_id=linked_guest AND is_primary;
 IF snapshot->>'document' IS DISTINCT FROM doc2 THEN RAISE EXCEPTION 'Snapshot não acompanhou o documento corrigido'; END IF;
 IF (snapshot ? 'birth_date') OR (snapshot ? 'address') OR (snapshot ? 'rg') THEN RAISE EXCEPTION 'Snapshot voltou a carregar chaves que escondem o cadastro'; END IF;
 RAISE NOTICE 'FNRH duplicada corrigida: snapshot sem nulos e correção de CPF sem duplicar cadastro';
END $$;
ROLLBACK;
