import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { submitFnrh } from "@/lib/fnrh.server";
import { otaLocator } from "@/lib/ota-reservation";
import { PAYMENT_METHODS, paymentWithChannel } from "@/lib/payment-methods";

export const manageReservation = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(input => z.discriminatedUnion("action", [
  z.object({ action: z.literal("edit"), id: z.string().uuid(), name: z.string().trim().min(1).max(120), phone: z.string().trim().max(30), email: z.union([z.string().email(), z.literal("")]), document: z.string().trim().max(60), notes: z.string().max(5000), locator: z.string().trim().max(120).optional() }),
  z.object({ action: z.literal("ota-details"), id: z.string().uuid(), locator: z.string().trim().max(120), notes: z.string().max(5000) }),
  z.object({ action: z.literal("cancel"), id: z.string().uuid() }),
  z.object({ action: z.literal("checkin"), id: z.string().uuid() }),
  z.object({ action: z.literal("breakfast"), id: z.string().uuid(), breakfast: z.boolean() }),
  z.object({ action: z.literal("payment"), id: z.string().uuid(), kind: z.enum(["integral", "sinal"]), amount: z.number().finite().min(0), method: z.enum(PAYMENT_METHODS), channel: z.string().trim().max(80).optional(), total: z.number().finite().positive().max(1000000).optional() }),
]).parse(input)).handler(async ({ context, data }) => {
  const { data: account } = await context.supabase.rpc("account_owner");
  if (!account) throw Error("Sem permissão.");
  if (data.action === "checkin" || data.action === "payment") {
    const result = data.action === "checkin"
      ? await context.supabase.rpc("check_in_reservation", { _reservation: data.id })
      : await context.supabase.rpc("confirm_reservation_payment_with_ota", { _reservation: data.id, _kind: data.kind, _amount: data.amount, _method: paymentWithChannel(data.method, data.channel), ...(data.total === undefined ? {} : { _total: data.total }) });
    if (result.error) throw Error(result.error.message);
    if (data.action === "checkin") await submitFnrh(context.supabase, account, data.id, "checkin").catch(() => null);
    return { ok: true };
  }
  const { data: reservation, error } = await context.supabase.from("reservations").select("*").eq("id", data.id).eq("user_id", account).single();
  if (error || !reservation || !["pre_reserva", "confirmada", "hospedado"].includes(reservation.status)) throw Error("Esta reserva é histórica e não pode ser alterada aqui.");
  if (data.action === "ota-details") {
    const { data: row, error: saveError } = await context.supabase.from("reservations").update({ ota_locator: otaLocator({ ota_locator: data.locator, notes: data.notes }), notes: data.notes || null }).eq("id", data.id).eq("user_id", account).in("status", ["pre_reserva", "confirmada", "hospedado"]).select("id").single();
    if (saveError || !row) throw Error("Não foi possível salvar o número da reserva no parceiro.");
    return { ok: true };
  }
  if (reservation.import_feed_id) throw Error("Os dados desta reserva são gerenciados pelo canal; altere apenas o localizador e as observações neste painel.");
  if (data.action === "cancel") {
    const { data: admin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    const { count, error: orderError } = await context.supabase.from("orders").select("id", { count: "exact", head: true }).eq("reservation_id", data.id);
    if (!admin || reservation.status === "hospedado" || Number(reservation.paid_amount) > 0 || count || orderError) throw Error("Reservas com estadia iniciada, pagamentos ou comandas não podem ser canceladas por este controle.");
    const { data: row, error: cancelError } = await context.supabase.from("reservations").update({ status: "cancelada" }).eq("id", data.id).eq("user_id", account).in("status", ["pre_reserva", "confirmada"]).eq("paid_amount", 0).select("id").single();
    if (cancelError || !row) throw Error("Não foi possível cancelar a reserva.");
  } else if (data.action === "breakfast") {
    const { data: row, error: breakfastError } = await context.supabase.from("reservations").update({ breakfast: data.breakfast }).eq("id", data.id).eq("user_id", account).in("status", ["pre_reserva", "confirmada", "hospedado"]).select("id").single();
    if (breakfastError || !row) throw Error("Não foi possível atualizar a opção de café da manhã.");
  } else {
    const { data: row, error: updateError } = await context.supabase.from("reservations").update({ guest_name: data.name, guest_phone: data.phone || null, guest_email: data.email || null, guest_document: data.document || null, notes: data.notes || null, ota_locator: otaLocator({ ota_locator: data.locator ?? reservation.ota_locator, notes: data.notes }) }).eq("id", data.id).eq("user_id", account).in("status", ["pre_reserva", "confirmada", "hospedado"]).select("id").single();
    if (updateError || !row) throw Error("Não foi possível atualizar a ficha do hóspede.");
  }
  return { ok: true };
});