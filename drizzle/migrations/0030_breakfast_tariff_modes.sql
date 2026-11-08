CREATE TABLE public.tarifas_config (
 user_id uuid PRIMARY KEY,
 base_rate_with_breakfast numeric(12,2) NOT NULL CHECK(base_rate_with_breakfast > 0 AND base_rate_with_breakfast <= 100000),
 base_rate_without_breakfast numeric(12,2) NOT NULL CHECK(base_rate_without_breakfast > 0 AND base_rate_without_breakfast <= 100000),
 breakfast_default text NOT NULL DEFAULT 'com' CHECK(breakfast_default IN ('com','sem')),
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.tarifas_config TO authenticated;
GRANT ALL ON public.tarifas_config TO service_role;
ALTER TABLE public.tarifas_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tariffs account read" ON public.tarifas_config FOR SELECT TO authenticated USING(user_id=public.account_owner());
CREATE POLICY "Tariffs admin insert" ON public.tarifas_config FOR INSERT TO authenticated WITH CHECK(user_id=public.account_owner() AND public.has_role(auth.uid(),'admin'));
CREATE POLICY "Tariffs admin update" ON public.tarifas_config FOR UPDATE TO authenticated USING(user_id=public.account_owner() AND public.has_role(auth.uid(),'admin')) WITH CHECK(user_id=public.account_owner() AND public.has_role(auth.uid(),'admin'));
CREATE TRIGGER updated_tariffs BEFORE UPDATE ON public.tarifas_config FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE FUNCTION public.mirror_breakfast_tariffs() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 UPDATE public.site_settings SET settings=settings || jsonb_build_object('base_rate',NEW.base_rate_with_breakfast::text,'base_rate_with_breakfast',NEW.base_rate_with_breakfast::text,'base_rate_without_breakfast',NEW.base_rate_without_breakfast::text,'breakfast_default',NEW.breakfast_default) WHERE user_id=NEW.user_id;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.mirror_breakfast_tariffs() FROM PUBLIC;
CREATE TRIGGER mirror_breakfast_tariffs AFTER INSERT OR UPDATE ON public.tarifas_config FOR EACH ROW EXECUTE FUNCTION public.mirror_breakfast_tariffs();
INSERT INTO public.tarifas_config(user_id,base_rate_with_breakfast,base_rate_without_breakfast)
SELECT s.user_id,b.rate,greatest(0.01,round(CASE WHEN s.settings->>'desconto_sem_cafe_tipo'='valor' THEN b.rate-coalesce(nullif(replace(s.settings->>'desconto_sem_cafe_valor',',','.'),'')::numeric,0) ELSE b.rate*(1-least(100,coalesce(nullif(replace(s.settings->>'desconto_sem_cafe_valor',',','.'),'')::numeric,0))/100) END,2))
FROM public.site_settings s CROSS JOIN LATERAL (SELECT coalesce(nullif(replace(s.settings->>'base_rate',',','.'),'')::numeric,(SELECT daily_rate FROM public.rooms WHERE user_id=s.user_id ORDER BY name LIMIT 1),145) AS rate) b;
COMMENT ON TABLE public.tarifas_config IS 'Account-scoped canonical breakfast base rates. Transactional mirror in site_settings is used by existing pricing APIs and revision checks.';
CREATE FUNCTION public.save_breakfast_tariffs(_settings jsonb) RETURNS void LANGUAGE plpgsql SET search_path=public AS $$ DECLARE _account uuid:=public.account_owner(); BEGIN
 IF _account IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 IF (_settings->>'breakfast_default') NOT IN ('com','sem') OR NOT (_settings ?& ARRAY['base_rate_with_breakfast','base_rate_without_breakfast','breakfast_default']) THEN RAISE EXCEPTION 'Invalid tariffs'; END IF;
 PERFORM 1 FROM public.site_settings WHERE user_id=_account FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Settings missing'; END IF;
 INSERT INTO public.tarifas_config(user_id,base_rate_with_breakfast,base_rate_without_breakfast,breakfast_default) VALUES(_account,(_settings->>'base_rate_with_breakfast')::numeric,(_settings->>'base_rate_without_breakfast')::numeric,_settings->>'breakfast_default') ON CONFLICT(user_id) DO UPDATE SET base_rate_with_breakfast=EXCLUDED.base_rate_with_breakfast,base_rate_without_breakfast=EXCLUDED.base_rate_without_breakfast,breakfast_default=EXCLUDED.breakfast_default;
 UPDATE public.site_settings SET settings=settings || (_settings - 'base_rate_with_breakfast' - 'base_rate_without_breakfast' - 'breakfast_default' - 'base_rate') WHERE user_id=_account;
END $$;
REVOKE ALL ON FUNCTION public.save_breakfast_tariffs(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_breakfast_tariffs(jsonb) TO authenticated;
ALTER PUBLICATION supabase_realtime ADD TABLE public.tarifas_config;
CREATE OR REPLACE FUNCTION public.public_site_snapshot(_from date, _to date)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _account constant uuid := 'e8aaf4fe-d8fd-4297-b4c0-5ca1952c31d2'; _settings jsonb; _safe jsonb;
BEGIN
 IF _to <= _from OR _to - _from > 366 THEN RAISE EXCEPTION 'Invalid period' USING ERRCODE='22023'; END IF;
 SELECT settings INTO _settings FROM public.site_settings WHERE user_id = _account;
 _settings := coalesce(_settings, '{}'::jsonb);
 SELECT coalesce(jsonb_object_agg(key,value),'{}'::jsonb) INTO _safe FROM jsonb_each(_settings) WHERE key = ANY(ARRAY['name','slogan','description','logo_url','cover_url','email','phone','whatsapp','address','latitude','longitude','checkin_time','checkout_time','instagram','facebook','airbnb','booking','triplar','holidays','weekend_percent','holiday_percent','extra_adult_discount','child_rate','pet_small','pet_medium','pet_large','cancellation','gallery_urls','desconto_sem_cafe_tipo','desconto_sem_cafe_valor','desconto_pix','desconto_promocional','base_rate','base_rate_with_breakfast','base_rate_without_breakfast','breakfast_default','extra_adult_discount_type','desconto_promocional_tipo','maintenance_type','maintenance_value']);
 RETURN jsonb_build_object('settings',_safe,'rooms',coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,'room_type',r.room_type,'capacity',r.capacity,'daily_rate',coalesce(nullif(_settings->>'base_rate_with_breakfast','')::numeric,nullif(_settings->>'base_rate','')::numeric,r.daily_rate),'public_description',r.public_description,'amenities',r.amenities,'bed_configuration',r.bed_configuration,'room_position',r.room_position,'revision',md5(r.daily_rate::text || _settings::text),'bookable',true,'maintenance',r.status='manutencao')) FROM public.rooms r WHERE r.user_id=_account),'[]'::jsonb),'blocks',coalesce((SELECT jsonb_agg(jsonb_build_object('room_id',b.room_id,'check_in',b.check_in,'check_out',b.check_out)) FROM public.availability_blocks b JOIN public.rooms r ON r.id=b.room_id WHERE r.user_id=_account AND b.check_in < _to AND b.check_out > _from),'[]'::jsonb));
END $function$;