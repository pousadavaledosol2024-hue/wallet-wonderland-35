import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blockTitle, manualBlockSchema } from "@/lib/manual-blocks";

const conflict = "Já existe reserva ou bloqueio para esta acomodação nessas datas.";

/** Creates or edits a manual unavailability. The database guard rejects overlaps, and the availability trigger publishes the dates to the site and iCal exports. */
export const saveManualBlock = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input) => manualBlockSchema.parse(input)).handler(async ({ context, data }) => {
  const { data: account } = await context.supabase.rpc("account_owner");
  if (!account) throw Error("Sem permissão.");
  const fields = { room_id: data.room_id, check_in: data.check_in, check_out: data.check_out, block_reason: data.reason, guest_name: blockTitle(data.reason), notes: data.notes || null };
  const result = data.id
    ? await context.supabase.from("reservations").update(fields).eq("id", data.id).eq("user_id", account).eq("status", "bloqueio").is("import_feed_id", null).select("id").maybeSingle()
    : await context.supabase.from("reservations").insert({ ...fields, user_id: account, status: "bloqueio", source: "Bloqueio manual", guests_count: 1, total_amount: 0, paid_amount: 0 }).select("id").single();
  if (result.error) throw Error(result.error.code === "23P01" ? conflict : "Não foi possível salvar o bloqueio. Verifique a acomodação e seu acesso.");
  if (!result.data) throw Error("Bloqueio não encontrado.");
  return { id: result.data.id };
});

/** Releases the dates while keeping the block in the history. */
export const removeManualBlock = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input)).handler(async ({ context, data }) => {
  const { data: account } = await context.supabase.rpc("account_owner");
  if (!account) throw Error("Sem permissão.");
  const { data: row, error } = await context.supabase.from("reservations").update({ status: "cancelada" }).eq("id", data.id).eq("user_id", account).eq("status", "bloqueio").is("import_feed_id", null).select("id").maybeSingle();
  if (error || !row) throw Error("Não foi possível remover o bloqueio.");
  return { ok: true };
});
