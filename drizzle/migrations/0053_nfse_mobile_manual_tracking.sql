ALTER TABLE public.fiscal_documents DROP CONSTRAINT fiscal_documents_status_check;
ALTER TABLE public.fiscal_documents ADD CONSTRAINT fiscal_documents_status_check CHECK (status IN ('nao_emitida','pendente','emitida','processando','autorizada','erro'));
ALTER TABLE public.fiscal_documents ADD COLUMN observations text NOT NULL DEFAULT '';

CREATE OR REPLACE FUNCTION public.record_nfse_mobile(_reservation uuid, _payload jsonb, _status text, _number text DEFAULT '', _key text DEFAULT '', _notes text DEFAULT '')
RETURNS public.fiscal_documents LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE r public.reservations; d public.fiscal_documents; a uuid; v numeric;
BEGIN
 a:=public.account_owner();
 IF a IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Apenas administradores podem registrar notas fiscais.' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM public.reservations WHERE id=_reservation AND user_id=a FOR UPDATE;
 IF NOT FOUND OR r.status NOT IN ('pre_reserva','confirmada','hospedado','finalizada') THEN RAISE EXCEPTION 'Reserva não disponível para nota fiscal.'; END IF;
 IF _status IS NULL OR _status NOT IN ('nao_emitida','pendente','emitida','erro') THEN RAISE EXCEPTION 'Status fiscal inválido.'; END IF;
 IF jsonb_typeof(_payload)<>'object' OR length(_payload::text)>15000 OR length(_number)>120 OR length(_key)>200 OR length(_notes)>3000 THEN RAISE EXCEPTION 'Dados fiscais inválidos.'; END IF;
 BEGIN v:=round((_payload->>'amount')::numeric,2); EXCEPTION WHEN others THEN RAISE EXCEPTION 'Valor fiscal inválido.'; END;
 IF v IS NULL OR v<=0 OR v>1000000 THEN RAISE EXCEPTION 'Informe um valor fiscal maior que zero.'; END IF;
 IF coalesce(_payload->>'customer_kind','') NOT IN ('hospede','empresa') OR length(trim(coalesce(_payload->>'name','')))<2 OR length(trim(coalesce(_payload->>'address','')))<5 OR length(trim(coalesce(_payload->>'description','')))<5 THEN RAISE EXCEPTION 'Complete os dados do tomador e do serviço.'; END IF;
 IF (_payload->>'customer_kind'='hospede' AND coalesce(_payload->>'document','') !~ '^\d{11}$') OR (_payload->>'customer_kind'='empresa' AND coalesce(_payload->>'document','') !~ '^\d{14}$') THEN RAISE EXCEPTION 'CPF ou CNPJ inválido.'; END IF;
 IF v IS DISTINCT FROM r.total_amount AND length(trim(coalesce(_payload->>'adjustment_reason','')))<5 THEN RAISE EXCEPTION 'Informe o motivo do ajuste do valor da nota.'; END IF;
 IF _status='emitida' AND length(trim(coalesce(_number,'')))=0 THEN RAISE EXCEPTION 'Informe o número da nota emitida no Portal Nacional.'; END IF;
 IF _status='erro' AND length(trim(coalesce(_notes,'')))<5 THEN RAISE EXCEPTION 'Descreva o erro nas observações.'; END IF;
 SELECT * INTO d FROM public.fiscal_documents WHERE reservation_id=r.id FOR UPDATE;
 IF FOUND AND d.status IN ('autorizada','processando') THEN RAISE EXCEPTION 'Documento automático protegido; consulte o status.'; END IF;
 IF FOUND AND d.status='emitida' AND _status<>'emitida' AND length(trim(coalesce(_notes,'')))<5 THEN RAISE EXCEPTION 'Justifique a alteração do status da nota emitida.'; END IF;
 INSERT INTO public.fiscal_documents(user_id,reservation_id,payload,amount,status,invoice_number,verification_code,observations,last_error,created_by,issuer_snapshot)
 VALUES(a,r.id,jsonb_build_object('customer_kind',_payload->>'customer_kind','name',_payload->>'name','document',_payload->>'document','address',_payload->>'address','email',_payload->>'email','description',_payload->>'description','amount',v,'adjustment_reason',_payload->>'adjustment_reason','check_in',r.check_in,'check_out',r.check_out,'breakfast',r.breakfast,'guests_count',r.guests_count,'guest_names',left(_payload->>'guest_names',2000),'service_code','09.01.01','stored_total',r.total_amount,'received',r.paid_amount),v,_status,nullif(trim(_number),''),nullif(trim(_key),''),_notes,CASE WHEN _status='erro' THEN _notes END,auth.uid(),jsonb_build_object('issuer','NFS-e Mobile — Portal Nacional','cnpj','57263029000183','service_code','09.01.01','mode','manual'))
 ON CONFLICT(reservation_id) DO UPDATE SET payload=EXCLUDED.payload,amount=EXCLUDED.amount,status=EXCLUDED.status,invoice_number=EXCLUDED.invoice_number,verification_code=EXCLUDED.verification_code,observations=EXCLUDED.observations,last_error=EXCLUDED.last_error,issuer_snapshot=EXCLUDED.issuer_snapshot,updated_at=now() RETURNING * INTO d;
 INSERT INTO public.fiscal_events(user_id,document_id,actor_id,action,status,message,snapshot) VALUES(a,d.id,auth.uid(),'registro_manual',d.status,_notes,jsonb_build_object('payload',d.payload,'number',d.invoice_number,'key',d.verification_code,'notes',d.observations));
 RETURN d;
END $fn$;
REVOKE ALL ON FUNCTION public.record_nfse_mobile(uuid,jsonb,text,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_nfse_mobile(uuid,jsonb,text,text,text,text) TO authenticated;

INSERT INTO public.fiscal_config(user_id,cnpj,issuer,service_code) SELECT user_id,'57263029000183','NFS-e Mobile — Portal Nacional','09.01.01' FROM public.site_settings ON CONFLICT(user_id) DO UPDATE SET cnpj=CASE WHEN fiscal_config.cnpj='' THEN EXCLUDED.cnpj ELSE fiscal_config.cnpj END,issuer=CASE WHEN fiscal_config.issuer='' THEN EXCLUDED.issuer ELSE fiscal_config.issuer END,service_code=CASE WHEN fiscal_config.service_code='' THEN EXCLUDED.service_code ELSE fiscal_config.service_code END;
