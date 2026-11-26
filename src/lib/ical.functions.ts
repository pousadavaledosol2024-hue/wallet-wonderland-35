import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const getFeeds = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.from("ical_feeds").select("*").order("created_at"); if (error) throw Error("Não foi possível carregar os calendários."); return data ?? [];
});
export const saveFeed = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((data) => z.object({ id: z.string().uuid().optional(), room_id: z.string().uuid(), provider: z.string().trim().min(1).max(100), import_url: z.string().max(2000) }).parse(data)).handler(async ({ data, context }) => {
  if (data.import_url) { const { allowedFeedUrl } = await import("@/lib/ical"); allowedFeedUrl(data.import_url); }
  const { data: account } = await context.supabase.rpc("account_owner"); if (!account) throw Error("Sem acesso.");
  if (data.id) {
    const { data: current, error } = await context.supabase.from("ical_feeds").select("room_id").eq("id", data.id).eq("user_id", account).single();
    if (error || !current) throw Error("Calendário não encontrado ou sem acesso.");
    if (current.room_id !== data.room_id) throw Error("Para trocar o quarto, desvincule o calendário e crie um novo vínculo.");
  }
  const payload = { room_id: data.room_id, provider: data.provider, import_url: data.import_url };
  const result = data.id ? await context.supabase.from("ical_feeds").update(payload).eq("id", data.id).eq("user_id", account).select("id").single() : await context.supabase.from("ical_feeds").insert({ ...payload, user_id: account }).select("id").single();
  if (result.error || !result.data) throw Error("Não foi possível salvar. Verifique o quarto e seu perfil de acesso."); return { ok: true };
});
export const updateFeed = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((data) => z.object({ id: z.string().uuid(), active: z.boolean().optional(), remove: z.boolean().optional(), rotate: z.boolean().optional() }).parse(data)).handler(async ({ context, data }) => {
  const { data: allowed } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (!allowed) throw Error("Apenas administradores podem alterar calendários.");
  const { data: account } = await context.supabase.rpc("account_owner");
  if (!account) throw Error("Sem acesso.");
  const { data: feed, error: accessError } = await context.supabase.from("ical_feeds").select("id").eq("id", data.id).eq("user_id", account).single();
  if (accessError || !feed) throw Error("Calendário não encontrado ou sem permissão.");
  if (data.remove) {
    const { error: cancelError } = await context.supabase.from("reservations").update({ status: "cancelada" }).eq("import_feed_id", data.id).in("status", ["confirmada", "pre_reserva", "bloqueio"]);
    if (cancelError) throw Error("Não foi possível liberar os bloqueios importados.");
    const { error: detachError } = await context.supabase.from("reservations").update({ import_feed_id: null }).eq("import_feed_id", data.id);
    if (detachError) throw Error("Não foi possível preservar o histórico de reservas.");
    const { error } = await context.supabase.from("ical_feeds").delete().eq("id", data.id).eq("user_id", account);
    if (error) throw Error("Não foi possível excluir o calendário.");
  }
  else { const { error } = await context.supabase.from("ical_feeds").update(data.rotate ? { export_token: crypto.randomUUID() } : { active: data.active ?? true }).eq("id", data.id); if (error) throw Error("Não foi possível atualizar."); } return { ok: true };
});
export const syncFeedNow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((data) => z.object({ id: z.string().uuid(), content: z.string().max(2_000_000).optional() }).parse(data)).handler(async ({ data, context }) => {
  const { data: allowed } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (!allowed) throw Error("Apenas administradores podem sincronizar calendários.");
  const { data: feed, error } = await context.supabase.from("ical_feeds").select("id,import_url,active").eq("id", data.id).maybeSingle();
  if (error || !feed) throw Error("Calendário não encontrado ou sem acesso.");
  if (!feed.active) throw Error("Calendário inativo.");
  const { syncFeed } = await import("@/lib/ical-sync.server");
  return syncFeed(context.supabase, feed, data.content);
});

export const getConflicts = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const { data, error } = await context.supabase.from("ical_conflicts").select("id,feed_id,room_id,check_in,check_out,status,panel_reservation_ids").eq("status", "aberto").gt("check_out", today).order("check_in");
  if (error) throw Error("Não foi possível carregar os alertas.");
  const ids = [...new Set((data ?? []).flatMap((c) => c.panel_reservation_ids))];
  const { data: stays } = ids.length ? await context.supabase.from("reservations").select("id,guest_name,source,check_in,check_out,status").in("id", ids) : { data: [] };
  return (data ?? []).map((c) => ({ ...c, panel: (stays ?? []).filter((r) => c.panel_reservation_ids.includes(r.id)) }));
});
export const resolveConflict = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((data) => z.object({ id: z.string().uuid(), action: z.enum(["manter", "aceitar", "dispensar"]) }).parse(data)).handler(async ({ data, context }) => {
  const { error } = await context.supabase.rpc("resolve_ical_conflict", { _id: data.id, _action: data.action });
  if (error) throw Error(error.code === "P0001" ? "Há hóspede em check-in nessas datas; não é possível aceitar o bloqueio do canal." : error.code === "42501" ? "Apenas administradores podem resolver alertas." : "Não foi possível resolver o alerta.");
  return { ok: true };
});

const CHANNEL_BLOCK_FIELDS = "id,room_id,import_feed_id,check_in,check_out,guest_id,company_id,total_amount,paid_amount,payment_method,ota_locator,precheckin_completed_at";
/** Lists upcoming channel blocks that have no guest data, for the manager's bulk cleanup. */
export const getChannelBlocks = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const { data, error } = await context.supabase.from("reservations").select(CHANNEL_BLOCK_FIELDS).eq("status", "bloqueio").not("import_feed_id", "is", null).gt("check_out", today).order("check_in");
  if (error) throw Error("Não foi possível carregar os bloqueios dos canais.");
  return data ?? [];
});
/** Releases imported channel blocks chosen by a manager. Rows carrying any guest, payment or FNRH data are never touched; the sync keeps them released while the channel repeats the same dates. */
export const dismissChannelBlocks = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((data) => z.object({ ids: z.array(z.string().uuid()).min(1).max(1000) }).parse(data)).handler(async ({ context, data }) => {
  const { data: allowed } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (!allowed) throw Error("Apenas administradores podem remover bloqueios dos canais.");
  const { data: account } = await context.supabase.rpc("account_owner");
  if (!account) throw Error("Sem acesso.");
  const { data: rows, error } = await context.supabase.from("reservations").update({ status: "cancelada", ical_dismissed_at: new Date().toISOString() })
    .in("id", data.ids).eq("user_id", account).eq("status", "bloqueio").not("import_feed_id", "is", null)
    .is("guest_id", null).is("company_id", null).eq("paid_amount", 0).eq("total_amount", 0).is("ota_locator", null).is("precheckin_completed_at", null).select("id");
  if (error) throw Error("Não foi possível remover os bloqueios.");
  return { removed: rows?.length ?? 0, kept: data.ids.length - (rows?.length ?? 0) };
});
