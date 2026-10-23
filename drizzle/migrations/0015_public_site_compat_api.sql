ALTER TABLE public.reservations ADD COLUMN IF NOT EXISTS payment_proof_path text;
CREATE POLICY booking_receipts_admin_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id = 'booking-receipts' AND public.hr_is_admin(((storage.foldername(objects.name))[1])::uuid));
CREATE OR REPLACE FUNCTION public.public_site_snapshot(_from date, _to date)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _account constant uuid := 'e8aaf4fe-d8fd-4297-b4c0-5ca1952c31d2'; _settings jsonb; _safe jsonb;
BEGIN
 IF _to <= _from OR _to - _from > 366 THEN RAISE EXCEPTION 'Invalid period' USING ERRCODE='22023'; END IF;
 SELECT settings INTO _settings FROM public.site_settings WHERE user_id = _account;
 _settings := coalesce(_settings, '{}'::jsonb);
 SELECT coalesce(jsonb_object_agg(key,value),'{}'::jsonb) INTO _safe FROM jsonb_each(_settings) WHERE key = ANY(ARRAY['name','slogan','description','logo_url','cover_url','email','phone','whatsapp','address','latitude','longitude','checkin_time','checkout_time','instagram','facebook','airbnb','booking','triplar','holidays','weekend_percent','holiday_percent','extra_adult_discount','child_rate','pet_small','pet_medium','pet_large','cancellation','gallery_urls','desconto_sem_cafe_tipo','desconto_sem_cafe_valor']);
 RETURN jsonb_build_object('settings',_safe,'rooms',coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,'room_type',r.room_type,'capacity',r.capacity,'daily_rate',r.daily_rate,'public_description',r.public_description,'amenities',r.amenities,'bed_configuration',r.bed_configuration,'room_position',r.room_position,'revision',md5(r.daily_rate::text || _settings::text),'bookable',r.status IN ('disponivel','ocupado'))) FROM public.rooms r WHERE r.user_id=_account),'[]'::jsonb),'blocks',coalesce((SELECT jsonb_agg(jsonb_build_object('room_id',b.room_id,'check_in',b.check_in,'check_out',b.check_out)) FROM public.availability_blocks b JOIN public.rooms r ON r.id=b.room_id WHERE r.user_id=_account AND b.check_in < _to AND b.check_out > _from),'[]'::jsonb));
END $function$;
COMMENT ON COLUMN public.reservations.payment_proof_path IS 'Private booking-receipts object path submitted by the public site; read only through admin signed URLs.';