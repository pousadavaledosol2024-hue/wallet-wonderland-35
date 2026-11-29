import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { checkFiscalAdjustment, fiscalConfigSchema, fiscalDraftSchema, fiscalRecordSchema, NFSE_UNCONFIGURED } from "@/lib/nfse";

export const getFiscalDashboard = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
 const { data: account } = await context.supabase.rpc("account_owner"); if (!account) throw Error("Sem acesso à conta.");
 const { data: admin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
 const [config, docs, stays] = await Promise.all([
  admin ? context.supabase.from("fiscal_config").select("cnpj,legal_name,municipal_registration,tax_regime,service_code,environment,issuer,endpoint,certificate_name,updated_at").eq("user_id", account).maybeSingle() : Promise.resolve({ data: null, error: null }),
  context.supabase.from("fiscal_documents").select("id,reservation_id,status,amount,invoice_number,last_error,updated_at").eq("user_id", account).order("updated_at", { ascending: false }),
  context.supabase.from("reservations").select("id,guest_name,check_in,check_out,status,total_amount,paid_amount").eq("user_id", account).in("status", ["pre_reserva","confirmada","hospedado","finalizada"]).order("check_in", { ascending: false }),
 ]);
 if (config.error || docs.error || stays.error) throw Error("Não foi possível carregar o módulo fiscal.");
 return { admin: Boolean(admin), config: config.data, documents: docs.data ?? [], stays: stays.data ?? [] };
});
export const saveFiscalConfig = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => fiscalConfigSchema.parse(d)).handler(async ({ context, data }) => {
 const { data: admin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }); if (!admin) throw Error("Apenas administradores podem configurar NFS-e.");
 const { data: account } = await context.supabase.rpc("account_owner"); if (!account) throw Error("Sem acesso.");
 const { error } = await context.supabase.from("fiscal_config").upsert({ ...data, user_id: account, updated_at: new Date().toISOString() });
 if (error) throw Error("Não foi possível salvar a configuração fiscal."); return { ok: true };
});
export const testFiscalConnection = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
 const { data: admin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }); if (!admin) throw Error("Apenas administradores podem testar a conexão fiscal.");
 return { ok: false, message: "Conexão ainda não validada: informe o serviço emissor e seu manual de integração para configurar as credenciais protegidas. Salvar o endereço ou carregar A1 não comprova o vínculo com o portal. Nenhuma nota foi enviada." };
});
export const getFiscalReservation = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d)).handler(async ({ context, data }) => {
 const { data: account } = await context.supabase.rpc("account_owner"); if (!account) throw Error("Sem acesso.");
 const { data: r, error } = await context.supabase.from("reservations").select("id,user_id,guest_id,company_id,guest_name,guest_document,guest_email,check_in,check_out,breakfast,guests_count,status,total_amount,paid_amount").eq("id", data.id).eq("user_id", account).single();
 if (error || !r || r.status === "bloqueio") throw Error("Reserva não disponível.");
 const [occupant, guest, company, document, admin] = await Promise.all([
  context.supabase.from("reservation_guests").select("fnrh_snapshot,is_primary,guest:guests(full_name)").eq("reservation_id", r.id).order("is_primary", { ascending: false }),
  r.guest_id ? context.supabase.from("guests").select("full_name,document,address,email").eq("id", r.guest_id).eq("user_id", account).maybeSingle() : Promise.resolve({ data: null, error: null }),
  r.company_id ? context.supabase.from("guests").select("full_name,document,address,email").eq("id", r.company_id).eq("user_id", account).eq("person_type", "pj").maybeSingle() : Promise.resolve({ data: null, error: null }),
  context.supabase.from("fiscal_documents").select("*").eq("reservation_id", r.id).eq("user_id", account).maybeSingle(),
  context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
 ]);
 if (occupant.error || guest.error || company.error || document.error || admin.error) throw Error("Não foi possível carregar os dados fiscais.");
 const snapshot = (occupant.data?.find((o) => o.is_primary)?.fnrh_snapshot ?? {}) as Record<string, unknown>;
 const str = (key: string, fallback: string | null | undefined) => typeof snapshot[key] === "string" ? String(snapshot[key]) : fallback ?? "";
 const { data: events, error: evError } = document.data ? await context.supabase.from("fiscal_events").select("id,action,status,message,created_at").eq("document_id", document.data.id).eq("user_id", account).order("created_at", { ascending: false }) : { data: [], error: null };
 if (evError) throw Error("Não foi possível carregar o histórico fiscal.");
 const names = (occupant.data ?? []).map((o) => { const snap = o.fnrh_snapshot as Record<string, unknown> | null; return typeof snap?.["full_name"] === "string" ? String(snap["full_name"]) : o.guest?.full_name ?? ""; }).filter(Boolean);
 return { reservation: r, names: names.length ? names : [r.guest_name], admin: Boolean(admin.data), guest: { name: str("full_name", guest.data?.full_name ?? r.guest_name), document: str("document", guest.data?.document ?? r.guest_document), address: str("address", guest.data?.address), email: str("email", guest.data?.email ?? r.guest_email) }, company: company.data ? { name: company.data.full_name, document: company.data.document ?? "", address: company.data.address ?? "", email: company.data.email ?? "" } : null, document: document.data, events: events ?? [] };
});
export const saveFiscalDraft = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => z.object({ id: z.string().uuid(), draft: fiscalDraftSchema, request: z.boolean() }).parse(d)).handler(async ({ context, data }) => {
 const { data: account } = await context.supabase.rpc("account_owner");
 const { data: admin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
 if (!account || !admin) throw Error("Apenas administradores podem preparar e emitir notas fiscais.");
 const { data: r } = await context.supabase.from("reservations").select("total_amount").eq("id", data.id).eq("user_id", account).single(); if (!r) throw Error("Reserva não encontrada.");
 const draft = checkFiscalAdjustment(data.draft, Number(r.total_amount));
 const { data: result, error } = await context.supabase.rpc("save_nfse_draft", { _reservation: data.id, _payload: draft, _request: data.request });
 if (error) throw Error(error.code === "42501" ? "Sem permissão para emitir." : error.code === "P0001" ? error.message : "Não foi possível salvar a preparação fiscal.");
 return { document: result, message: data.request ? NFSE_UNCONFIGURED : "Preparação fiscal salva. Nenhuma nota foi emitida." };
});
export const consultFiscalStatus = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d)).handler(async ({ context, data }) => {
 const { data: account } = await context.supabase.rpc("account_owner"); if (!account) throw Error("Sem acesso.");
 const { data: d, error } = await context.supabase.from("fiscal_documents").select("status,invoice_number,last_error").eq("reservation_id", data.id).eq("user_id", account).maybeSingle();
 if (error) throw Error("Não foi possível consultar o registro fiscal.");
 return { status: d?.status ?? "nao_emitida", message: "Status local atualizado. Consulta ao portal indisponível até validar a integração com o emissor." };
});
export const uploadFiscalCertificate = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d: FormData) => { if (!(d instanceof FormData)) throw Error("Arquivo inválido."); return d; }).handler(async ({ context, data }) => {
 const { data: admin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }); if (!admin) throw Error("Apenas administradores podem configurar certificados.");
 const { data: account } = await context.supabase.rpc("account_owner"); if (!account) throw Error("Sem acesso.");
 const file = data.get("file"); if (!(file instanceof File) || !/\.(pfx|p12)$/i.test(file.name) || file.size > 500000 || file.size === 0) throw Error("Envie um certificado A1 .pfx ou .p12 de até 500 KB.");
 const { data: config } = await context.supabase.from("fiscal_config").select("user_id").eq("user_id", account).maybeSingle(); if (!config) throw Error("Salve a configuração fiscal antes de carregar o certificado.");
 const path = `${account}/${crypto.randomUUID()}.pfx`;
 const { error: uploadError } = await context.supabase.storage.from("fiscal-certificates").upload(path, await file.arrayBuffer(), { contentType: "application/x-pkcs12", upsert: false });
 if (uploadError) throw Error("Não foi possível guardar o certificado em área privada.");
 const { error } = await context.supabase.from("fiscal_config").update({ certificate_path: path, certificate_name: file.name.replace(/[^a-zA-Z0-9._ -]/g, "").slice(0, 120), updated_at: new Date().toISOString() }).eq("user_id", account);
 if (error) throw Error("Certificado guardado, mas não vinculado. Tente novamente.");
 return { ok: true, message: "Certificado guardado em área privada, ainda não validado para emissão. A senha será solicitada em campo protegido quando o emissor estiver definido." };
});

export const recordFiscalMobile = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d) => fiscalRecordSchema.parse(d)).handler(async ({ context, data }) => {
 const { data: account } = await context.supabase.rpc("account_owner");
 const { data: admin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
 if (!account || !admin) throw Error("Apenas administradores podem registrar notas fiscais.");
 const { data: r } = await context.supabase.from("reservations").select("total_amount").eq("id", data.id).eq("user_id", account).single(); if (!r) throw Error("Reserva não encontrada.");
 const draft = checkFiscalAdjustment(data.draft, Number(r.total_amount));
 const { data: result, error } = await context.supabase.rpc("record_nfse_mobile", { _reservation: data.id, _payload: { ...draft, guest_names: data.guest_names }, _status: data.status, _number: data.number, _key: data.key, _notes: data.notes });
 if (error) throw Error(error.code === "P0001" ? error.message : "Não foi possível registrar a nota fiscal.");
 return { document: result };
});
