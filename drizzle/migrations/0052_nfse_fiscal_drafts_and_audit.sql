CREATE TABLE public.fiscal_config (
 user_id uuid PRIMARY KEY, cnpj text NOT NULL DEFAULT '', legal_name text NOT NULL DEFAULT '', municipal_registration text NOT NULL DEFAULT '', tax_regime text NOT NULL DEFAULT '', service_code text NOT NULL DEFAULT '', environment text NOT NULL DEFAULT 'homologacao' CHECK (environment IN ('homologacao','producao')), issuer text NOT NULL DEFAULT '', endpoint text NOT NULL DEFAULT '', certificate_path text, certificate_name text, updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.fiscal_config TO authenticated;
GRANT ALL ON public.fiscal_config TO service_role;
ALTER TABLE public.fiscal_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY fiscal_config_admin_read ON public.fiscal_config FOR SELECT TO authenticated USING (user_id=public.account_owner() AND public.has_role(auth.uid(),'admin'));
CREATE POLICY fiscal_config_admin_insert ON public.fiscal_config FOR INSERT TO authenticated WITH CHECK (user_id=public.account_owner() AND public.has_role(auth.uid(),'admin'));
CREATE POLICY fiscal_config_admin_update ON public.fiscal_config FOR UPDATE TO authenticated USING (user_id=public.account_owner() AND public.has_role(auth.uid(),'admin')) WITH CHECK (user_id=public.account_owner() AND public.has_role(auth.uid(),'admin'));

CREATE TABLE public.fiscal_documents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, reservation_id uuid NOT NULL UNIQUE REFERENCES public.reservations(id), status text NOT NULL DEFAULT 'nao_emitida' CHECK (status IN ('nao_emitida','processando','autorizada','erro')), payload jsonb NOT NULL DEFAULT '{}'::jsonb, issuer_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb, amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (amount >= 0), invoice_number text, verification_code text, pdf_url text, xml_url text, protocol text, last_error text, authorized_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL
);
GRANT SELECT ON public.fiscal_documents TO authenticated;
GRANT ALL ON public.fiscal_documents TO service_role;
ALTER TABLE public.fiscal_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY fiscal_documents_account_read ON public.fiscal_documents FOR SELECT TO authenticated USING (user_id=public.account_owner());

CREATE TABLE public.fiscal_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, document_id uuid NOT NULL REFERENCES public.fiscal_documents(id), actor_id uuid NOT NULL, action text NOT NULL, status text NOT NULL, message text, snapshot jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.fiscal_events TO authenticated;
GRANT ALL ON public.fiscal_events TO service_role;
ALTER TABLE public.fiscal_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY fiscal_events_account_read ON public.fiscal_events FOR SELECT TO authenticated USING (user_id=public.account_owner());

CREATE POLICY fiscal_certificate_admin_upload ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='fiscal-certificates' AND (storage.foldername(name))[1]=public.account_owner()::text AND public.has_role(auth.uid(),'admin'));
-- No authenticated SELECT, UPDATE or DELETE: certificate bytes are never exposed to the browser.

CREATE OR REPLACE FUNCTION public.save_nfse_draft(_reservation uuid, _payload jsonb, _request boolean DEFAULT false)
RETURNS public.fiscal_documents LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE r public.reservations; d public.fiscal_documents; c public.fiscal_config; a uuid; v numeric; msg text;
BEGIN
 a:=public.account_owner();
 IF a IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Apenas administradores podem preparar notas fiscais.' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM public.reservations WHERE id=_reservation AND user_id=a FOR UPDATE;
 IF NOT FOUND OR r.status NOT IN ('pre_reserva','confirmada','hospedado','finalizada') THEN RAISE EXCEPTION 'Reserva não disponível para nota fiscal.'; END IF;
 IF jsonb_typeof(_payload)<>'object' OR length(_payload::text)>15000 THEN RAISE EXCEPTION 'Dados fiscais inválidos.'; END IF;
 BEGIN v:=round((_payload->>'amount')::numeric,2); EXCEPTION WHEN others THEN RAISE EXCEPTION 'Valor fiscal inválido.'; END;
 IF v IS NULL OR v<=0 OR v>1000000 THEN RAISE EXCEPTION 'Informe um valor fiscal maior que zero.'; END IF;
 IF coalesce(_payload->>'customer_kind','') NOT IN ('hospede','empresa') OR length(trim(coalesce(_payload->>'name','')))<2 OR length(trim(coalesce(_payload->>'address','')))<5 OR length(trim(coalesce(_payload->>'description','')))<5 THEN RAISE EXCEPTION 'Complete os dados do tomador e do serviço.'; END IF;
 IF (_payload->>'customer_kind'='hospede' AND coalesce(_payload->>'document','') !~ '^\d{11}$') OR (_payload->>'customer_kind'='empresa' AND coalesce(_payload->>'document','') !~ '^\d{14}$') THEN RAISE EXCEPTION 'CPF ou CNPJ inválido.'; END IF;
 IF v IS DISTINCT FROM r.total_amount AND length(trim(coalesce(_payload->>'adjustment_reason','')))<5 THEN RAISE EXCEPTION 'Informe o motivo do ajuste do valor da nota.'; END IF;
 SELECT * INTO d FROM public.fiscal_documents WHERE reservation_id=r.id FOR UPDATE;
 IF FOUND AND d.status IN ('processando','autorizada') THEN RAISE EXCEPTION 'Nota processando ou autorizada: consulte o status, sem emitir novamente.'; END IF;
 SELECT * INTO c FROM public.fiscal_config WHERE user_id=a;
 msg:=CASE WHEN _request THEN 'Emissão não enviada: o emissor e o contrato da API ainda precisam ser configurados e validados. Check-out e caixa continuam disponíveis.' END;
 INSERT INTO public.fiscal_documents(user_id,reservation_id,payload,issuer_snapshot,amount,status,last_error,created_by)
 VALUES(a,r.id,jsonb_build_object('customer_kind',_payload->>'customer_kind','name',_payload->>'name','document',_payload->>'document','address',_payload->>'address','email',_payload->>'email','description',_payload->>'description','amount',v,'adjustment_reason',_payload->>'adjustment_reason','check_in',r.check_in,'check_out',r.check_out,'stored_total',r.total_amount,'received',r.paid_amount),coalesce(to_jsonb(c)-'certificate_path'-'endpoint','{}'::jsonb),v,CASE WHEN _request THEN 'erro' ELSE 'nao_emitida' END,msg,auth.uid())
 ON CONFLICT(reservation_id) DO UPDATE SET payload=EXCLUDED.payload,issuer_snapshot=EXCLUDED.issuer_snapshot,amount=EXCLUDED.amount,status=EXCLUDED.status,last_error=EXCLUDED.last_error,updated_at=now() RETURNING * INTO d;
 INSERT INTO public.fiscal_events(user_id,document_id,actor_id,action,status,message,snapshot)
 VALUES(a,d.id,auth.uid(),CASE WHEN _request THEN 'emissao_nao_enviada' ELSE 'preparacao_salva' END,d.status,msg,d.payload);
 RETURN d;
END $fn$;
REVOKE ALL ON FUNCTION public.save_nfse_draft(uuid,jsonb,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_nfse_draft(uuid,jsonb,boolean) TO authenticated;
