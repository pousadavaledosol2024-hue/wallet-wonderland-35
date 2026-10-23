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
    const { error: cancelError } = await context.supabase.from("reservations").update({ status: "cancelada" }).eq("import_feed_id", data.id).in("status", ["confirmada", "pre_reserva"]);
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
