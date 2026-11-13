CREATE TABLE public.reservation_guests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  reservation_id uuid NOT NULL REFERENCES public.reservations(id) ON DELETE CASCADE,
  guest_id uuid NOT NULL REFERENCES public.guests(id) ON DELETE CASCADE,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX reservation_guests_pair ON public.reservation_guests(reservation_id, guest_id);
CREATE INDEX reservation_guests_guest ON public.reservation_guests(guest_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reservation_guests TO authenticated;
GRANT ALL ON public.reservation_guests TO service_role;
ALTER TABLE public.reservation_guests ENABLE ROW LEVEL SECURITY;
CREATE POLICY reservation_guests_select ON public.reservation_guests FOR SELECT TO authenticated USING (user_id = public.account_owner());
CREATE POLICY reservation_guests_insert ON public.reservation_guests FOR INSERT TO authenticated WITH CHECK (user_id = public.account_owner());
CREATE POLICY reservation_guests_update ON public.reservation_guests FOR UPDATE TO authenticated USING (user_id = public.account_owner()) WITH CHECK (user_id = public.account_owner());
CREATE POLICY reservation_guests_delete ON public.reservation_guests FOR DELETE TO authenticated USING (user_id = public.account_owner());

INSERT INTO public.reservation_guests(user_id, reservation_id, guest_id, is_primary)
SELECT user_id, id, guest_id, true FROM public.reservations WHERE guest_id IS NOT NULL
ON CONFLICT (reservation_id, guest_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.sync_reservation_primary_guest() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF OLD.guest_id IS NOT NULL AND OLD.guest_id IS DISTINCT FROM NEW.guest_id THEN
  DELETE FROM public.reservation_guests WHERE reservation_id = NEW.id AND guest_id = OLD.guest_id AND is_primary;
 END IF;
 IF NEW.guest_id IS NOT NULL THEN
  UPDATE public.reservation_guests SET is_primary = false WHERE reservation_id = NEW.id AND is_primary;
  INSERT INTO public.reservation_guests(user_id, reservation_id, guest_id, is_primary)
  VALUES (NEW.user_id, NEW.id, NEW.guest_id, true)
  ON CONFLICT (reservation_id, guest_id) DO UPDATE SET is_primary = true;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER sync_reservation_primary_guest AFTER INSERT OR UPDATE OF guest_id ON public.reservations FOR EACH ROW EXECUTE FUNCTION public.sync_reservation_primary_guest();

DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'reservation_guests') THEN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.reservation_guests;
 END IF;
END $$;