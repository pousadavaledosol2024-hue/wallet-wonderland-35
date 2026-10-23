ALTER TABLE public.ical_feeds ADD COLUMN IF NOT EXISTS last_attempted_at timestamptz;

-- Imports every external event that fits; events that overlap a panel reservation are reported instead of aborting the whole calendar.
CREATE OR REPLACE FUNCTION public.sync_ical_feed(_feed uuid, _events jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.ical_feeds; e jsonb; n integer := 0; c jsonb := '[]'::jsonb; _uid text; _s date; _t date; _uids text[] := '{}';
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
  IF _uid IS NULL OR _uid = '' OR _s IS NULL OR _t IS NULL OR _t <= _s THEN CONTINUE; END IF;
  _uids := _uids || _uid;
  BEGIN
   INSERT INTO public.reservations(user_id, room_id, guest_name, check_in, check_out, status, source, import_feed_id, external_uid)
   VALUES (f.user_id, f.room_id, 'Bloqueio externo · ' || f.provider, _s, _t, 'confirmada', 'iCal · ' || f.provider, f.id, _uid)
   ON CONFLICT (import_feed_id, external_uid) WHERE import_feed_id IS NOT NULL
   DO UPDATE SET check_in = EXCLUDED.check_in, check_out = EXCLUDED.check_out, status = 'confirmada';
   n := n + 1;
  EXCEPTION WHEN exclusion_violation THEN
   c := c || jsonb_build_object('start', _s, 'end', _t);
  END;
 END LOOP;
 UPDATE public.reservations SET status = 'cancelada'
  WHERE import_feed_id = f.id AND status IN ('confirmada', 'pre_reserva') AND NOT (external_uid = ANY(_uids));
 UPDATE public.ical_feeds SET last_synced_at = now(), last_attempted_at = now(),
  last_error = CASE WHEN jsonb_array_length(c) > 0 THEN format('Possível overbooking: %s reserva(s) de %s coincidem com reservas do painel (%s).', jsonb_array_length(c), f.provider,
   (SELECT string_agg(to_char((x->>'start')::date, 'DD/MM') || '–' || to_char((x->>'end')::date, 'DD/MM'), ', ') FROM jsonb_array_elements(c) x)) ELSE NULL END
  WHERE id = f.id;
 RETURN jsonb_build_object('imported', n, 'conflicts', c);
END $$;
REVOKE ALL ON FUNCTION public.sync_ical_feed(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_ical_feed(uuid, jsonb) TO authenticated, service_role;
COMMENT ON FUNCTION public.apply_ical_events(uuid, jsonb) IS 'DEPRECATED: replaced by sync_ical_feed';