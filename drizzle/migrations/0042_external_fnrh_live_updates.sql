CREATE POLICY external_fnrh_links_team_read ON public.external_fnrh_links FOR SELECT TO authenticated USING (user_id=public.account_owner());
CREATE FUNCTION public.external_fnrh_doorbell() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM realtime.send('{}'::jsonb,'updated','external-fnrh:' || NEW.user_id::text,true);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.external_fnrh_doorbell() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER external_fnrh_doorbell AFTER INSERT OR UPDATE ON public.external_fnrh_submissions FOR EACH ROW EXECUTE FUNCTION public.external_fnrh_doorbell();
CREATE POLICY external_fnrh_notifications ON realtime.messages FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL AND realtime.topic()='external-fnrh:' || public.account_owner()::text);

CREATE OR REPLACE FUNCTION public.sync_ical_feed(_feed uuid, _events jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.ical_feeds; e jsonb; n integer := 0; c jsonb := '[]'::jsonb; _uid text; _s date; _t date; _uids text[] := '{}'; _cuids text[] := '{}';
 _today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date; _ids uuid[]; _echo boolean;
BEGIN
 SELECT * INTO f FROM public.ical_feeds WHERE id = _feed FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Calendar not found' USING ERRCODE = '22023'; END IF;
 IF coalesce(auth.jwt()->>'role', '') <> 'service_role' AND (f.user_id IS DISTINCT FROM public.account_owner() OR NOT public.has_role(auth.uid(), 'admin')) THEN
  RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
 END IF;
 IF jsonb_typeof(_events) <> 'array' OR jsonb_array_length(_events) > 1000 THEN RAISE EXCEPTION 'Invalid calendar' USING ERRCODE = '22023'; END IF;
 FOR e IN SELECT * FROM jsonb_array_elements(_events) LOOP
  _uid := left(e->>'uid', 500);
  BEGIN _s := (e->>'start')::date; _t := (e->>'end')::date; EXCEPTION WHEN others THEN CONTINUE; END;
  IF _uid IS NULL OR _uid = '' OR _s IS NULL OR _t IS NULL OR _t <= _s OR _t <= _today THEN CONTINUE; END IF;
  _uids := _uids || _uid;
  BEGIN
   INSERT INTO public.reservations(user_id, room_id, guest_name, check_in, check_out, status, source, import_feed_id, external_uid)
   VALUES (f.user_id, f.room_id, 'Bloqueio externo · ' || f.provider, _s, _t, 'confirmada', 'iCal · ' || f.provider, f.id, _uid)
   ON CONFLICT (import_feed_id, external_uid) WHERE import_feed_id IS NOT NULL
   DO UPDATE SET check_in = CASE WHEN public.reservations.status IN ('hospedado','finalizada') THEN public.reservations.check_in ELSE EXCLUDED.check_in END,
     check_out = CASE WHEN public.reservations.status IN ('hospedado','finalizada') THEN public.reservations.check_out ELSE EXCLUDED.check_out END,
     status = CASE WHEN public.reservations.status IN ('hospedado','finalizada') THEN public.reservations.status ELSE 'confirmada' END;
   n := n + 1;
  EXCEPTION WHEN exclusion_violation THEN
   SELECT array_agg(r.id), coalesce(bool_and(r.import_feed_id IS NOT NULL AND r.import_feed_id <> f.id AND r.check_in = _s AND r.check_out = _t), false)
     INTO _ids, _echo FROM public.reservations r
    WHERE r.room_id = f.room_id AND r.status IN ('pre_reserva','confirmada','hospedado','bloqueio')
      AND r.check_in < _t AND r.check_out > _s AND NOT (r.import_feed_id IS NOT DISTINCT FROM f.id AND r.external_uid = _uid);
   IF _echo OR _ids IS NULL THEN CONTINUE; END IF;
   _cuids := _cuids || _uid;
   c := c || jsonb_build_object('start', _s, 'end', _t);
   INSERT INTO public.ical_conflicts(user_id, feed_id, room_id, external_uid, check_in, check_out, panel_reservation_ids)
   VALUES (f.user_id, f.id, f.room_id, _uid, _s, _t, coalesce(_ids, '{}'))
   ON CONFLICT (feed_id, external_uid) DO UPDATE SET
     status = CASE WHEN public.ical_conflicts.check_in = EXCLUDED.check_in AND public.ical_conflicts.check_out = EXCLUDED.check_out THEN public.ical_conflicts.status ELSE 'aberto' END,
     check_in = EXCLUDED.check_in, check_out = EXCLUDED.check_out, panel_reservation_ids = EXCLUDED.panel_reservation_ids, updated_at = now();
  END;
 END LOOP;
 UPDATE public.reservations SET status = 'cancelada'
  WHERE import_feed_id = f.id AND status IN ('confirmada', 'pre_reserva') AND check_out > _today AND NOT (external_uid = ANY(_uids));
 DELETE FROM public.ical_conflicts WHERE feed_id = f.id AND (NOT (external_uid = ANY(_cuids)) OR check_out <= _today);
 DELETE FROM public.ical_conflicts WHERE user_id = f.user_id AND check_out <= _today;
 UPDATE public.ical_feeds SET last_synced_at = now(), last_attempted_at = now(), last_error = NULL WHERE id = f.id;
 RETURN jsonb_build_object('imported', n, 'conflicts', c);
END $$;