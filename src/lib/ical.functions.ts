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

/** Admin-only, read-only diagnostics: downloads every feed of the account now and compares the events of the window with what the panel stored. Never writes. */
export const getIcalDiagnostics = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((data) => z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).refine((d) => d.from < d.to && (Date.parse(d.to) - Date.parse(d.from)) / 86_400_000 <= 186, "Período inválido (máximo de 6 meses).").parse(data)).handler(async ({ context, data }) => {
  const { data: allowed } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (!allowed) throw Error("Apenas administradores podem ver o diagnóstico iCal.");
  const { data: account } = await context.supabase.rpc("account_owner");
  if (!account) throw Error("Sem acesso.");
  const { data: feeds, error } = await context.supabase.from("ical_feeds").select("id,room_id,provider,import_url,active,last_synced_at,last_attempted_at,last_error").eq("user_id", account).order("created_at");
  if (error) throw Error("Não foi possível carregar os calendários.");
  const ids = (feeds ?? []).map((f) => f.id);
  const { data: stored, error: storedError } = ids.length ? await context.supabase.from("reservations").select("id,import_feed_id,external_uid,check_in,check_out,status,ical_dismissed_at,updated_at").in("import_feed_id", ids).lt("check_in", data.to).gt("check_out", data.from).order("check_in") : { data: [], error: null };
  if (storedError) throw Error("Não foi possível carregar as datas importadas.");
  const { readCalendarDetailed, CalendarFetchError } = await import("@/lib/ical-sync.server");
  const { inspectCalendar } = await import("@/lib/ical");
  const checkedAt = new Date().toISOString();
  const results = await Promise.all((feeds ?? []).map(async (feed) => {
    const panel = (stored ?? []).filter((r) => r.import_feed_id === feed.id).map((r) => ({ id: r.id, uid: r.external_uid, check_in: r.check_in, check_out: r.check_out, status: r.status, dismissed: Boolean(r.ical_dismissed_at), updated_at: r.updated_at }));
    const base = { id: feed.id, room_id: feed.room_id, provider: feed.provider, import_url: feed.import_url, active: feed.active, last_synced_at: feed.last_synced_at, last_attempted_at: feed.last_attempted_at, last_error: feed.last_error, panel };
    if (!feed.import_url) return { ...base, http: null, bytes: 0, total: 0, events: [], fetchError: "Sem link de importação (calendário por arquivo .ics)." };
    try {
      const { text, status, bytes } = await readCalendarDetailed(feed.import_url, 12_000);
      const { total, events } = inspectCalendar(text, data.from, data.to);
      return { ...base, http: status, bytes, total, events, fetchError: null };
    } catch (e) {
      const message = e instanceof Error && e.name !== "TimeoutError" ? e.message : "O provedor demorou para responder.";
      return { ...base, http: e instanceof CalendarFetchError ? e.status : null, bytes: 0, total: 0, events: [], fetchError: message };
    }
  }));
  return { checkedAt, from: data.from, to: data.to, feeds: results };
});
