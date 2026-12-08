DO $$ DECLARE definition text; fixed text; BEGIN
 SELECT pg_get_functiondef(oid) INTO definition FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='apply_external_fnrh';
 fixed:=replace(definition,'source=CASE WHEN import_feed_id IS NOT NULL AND kind<>''ota'' THEN source ELSE channel END','source=CASE WHEN import_feed_id IS NOT NULL THEN source ELSE channel END');
 IF fixed=definition THEN RAISE EXCEPTION 'apply_external_fnrh source rule not found'; END IF;
 EXECUTE fixed;
END $$;