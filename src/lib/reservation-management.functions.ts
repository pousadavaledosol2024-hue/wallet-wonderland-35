import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { submitFnrh } from "@/lib/fnrh.server";
import { buildUnlinkUpdate, canUnlinkGuest, pickUnlinkSuccessor } from "@/lib/reservation-guest-unlink";
import { DIRECT_SOURCES, ORIGIN_CHANNELS, isOtaReservation, otaLocator, reservationOrigin } from "@/lib/ota-reservation";
import { PAYMENT_METHODS, paymentWithChannel } from "@/lib/payment-methods";

export const manageReservation = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(input => z.discriminatedUnion("action", [
  z.object({ action: z.literal("edit"), id: z.string().uuid(), name: z.string().trim().min(1).max(120), phone: z.string().trim().max(30), email: z.union([z.string().email(), z.literal("")]), document: z.string().trim().max(60), notes: z.string().max(5000), locator: z.string().trim().max(120).optional() }),
  z.object({ action: z.literal("ota-details"), id: z.string().uuid(), locator: z.string().trim().max(120), notes: z.string().max(5000) }),
  z.object({ action: z.literal("origin"), id: z.string().uuid(), origin: z.enum(["balcao", "site", "ota"]), channel: z.enum(ORIGIN_CHANNELS).optional(), otherChannel: z.string().trim().max(100).optional(), locator: z.string().trim().max(120).optional(), notes: z.string().max(5000) }),
  z.object({ action: z.literal("amount"), id: z.string().uuid(), total: z.number().finite().min(0).max(1000000) }),
  z.object({ action: z.literal("cancel"), id: z.string().uuid() }),
  z.object({ action: z.literal("checkin"), id: z.string().uuid() }),
  z.object({ action: z.literal("unlink-guest"), id: z.string().uuid(), guestId: z.string().uuid() }),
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
  if (data.action === "amount") {
    // The charged amount stays editable for every open stay, including after check-in; the balance is always total − received.
    const total = Math.round(data.total * 100) / 100;
    const { data: row, error: amountError } = await context.supabase.from("reservations").update({ total_amount: total }).eq("id", data.id).eq("user_id", account).in("status", ["pre_reserva", "confirmada", "hospedado"]).lte("paid_amount", total).select("id").maybeSingle();
    if (amountError) { console.error("reservation amount update failed", amountError.code, amountError.message); throw Error(`Não foi possível atualizar o valor cobrado: ${amountError.message}`); }
    if (!row) throw Error(Number(reservation.paid_amount) > total ? `O valor cobrado não pode ficar abaixo do que já foi recebido (R$ ${Number(reservation.paid_amount).toFixed(2).replace(".", ",")}). Corrija o recebimento no Caixa antes de reduzir.` : "Não foi possível atualizar o valor cobrado.");
    return { ok: true };
  }
  // Exceção deliberada ao AGENTS.md ("imported reservations remain managed by
  // their feed"): o desvincular do titular só mexe no vínculo local e não
  // altera os dados do canal, por isso o unlink-guest passa antes da trava de
  // reserva importada. As demais ações continuam bloqueadas em importadas.
  if (data.action !== "unlink-guest" && reservation.import_feed_id) throw Error("Os dados desta reserva são gerenciados pelo canal; altere apenas o localizador e as observações neste painel.");
  if (data.action === "unlink-guest") {
    // Depois do check-in a FNRH já foi enviada com este titular; desfazer o vínculo alteraria o registro enviado.
    if (!canUnlinkGuest(reservation)) throw Error("O hóspede não pode ser desvinculado após o check-in, pois a FNRH já foi enviada com ele como titular.");
    const { data: links, error: linksError } = await context.supabase.from("reservation_guests").select("id, guest_id, is_primary, created_at").eq("reservation_id", data.id).eq("user_id", account).order("created_at");
    if (linksError) throw Error("Não foi possível carregar os hóspedes da reserva.");
    const successor = pickUnlinkSuccessor(links ?? [], data.guestId);
    let successorGuest = null as { full_name: string; document: string | null; phone: string | null; email: string | null } | null;
    if (successor) {
      const { data: guest, error: guestError } = await context.supabase.from("guests").select("full_name, document, phone, email").eq("id", successor.guest_id).eq("user_id", account).single();
      if (guestError || !guest) throw Error("Não foi possível carregar o hóspede que passaria a ser o titular.");
      successorGuest = guest;
    }
    const update = buildUnlinkUpdate(links ?? [], data.guestId, successorGuest);
    if (!update) throw Error("Hóspede não vinculado a esta reserva.");
    if (update.kind === "link") {
      const { error: deleteError } = await context.supabase.from("reservation_guests").delete().eq("id", update.linkId).eq("user_id", account);
      if (deleteError) throw Error("Não foi possível desvincular o hóspede.");
    } else {
      // Sem sucessor, o update toca SOMENTE guest_id: incluir os campos digitados
      // dispararia o trigger de vínculo e religaria um hóspede pelo documento/e-mail.
      const patch: Record<string, unknown> = { guest_id: update.guestId };
      if (update.guestName !== undefined) {
        patch.guest_name = update.guestName;
        patch.guest_document = update.guestDocument ?? null;
        patch.guest_phone = update.guestPhone ?? null;
        patch.guest_email = update.guestEmail ?? null;
      }
      const { data: row, error: unlinkError } = await context.supabase.from("reservations").update(patch).eq("id", data.id).eq("user_id", account).in("status", ["pre_reserva", "confirmada"]).select("id").single();
      if (unlinkError || !row) throw Error("Não foi possível desvincular o hóspede.");
    }
    return { ok: true, promotedGuestName: update.promotedName };
  }
  if (data.action === "cancel") {
    const { data: admin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    const { count, error: orderError } = await context.supabase.from("orders").select("id", { count: "exact", head: true }).eq("reservation_id", data.id);
    if (!admin || reservation.status === "hospedado" || Number(reservation.paid_amount) > 0 || count || orderError) throw Error("Reservas com estadia iniciada, pagamentos ou comandas não podem ser canceladas por este controle.");
    const { data: row, error: cancelError } = await context.supabase.from("reservations").update({ status: "cancelada" }).eq("id", data.id).eq("user_id", account).in("status", ["pre_reserva", "confirmada"]).eq("paid_amount", 0).select("id").single();
    if (cancelError || !row) throw Error("Não foi possível cancelar a reserva.");
  } else if (data.action === "origin") {
    if (data.origin === "ota" && (!data.channel || (data.channel === "Outros" && !data.otherChannel))) throw Error("Informe o canal ou o nome do parceiro.");
    // A direct origin keeps a custom label (e.g. a partner company) but never keeps a channel name or a partner code.
    const keep = reservationOrigin({ source: reservation.source }) === data.origin && reservation.source ? reservation.source : null;
    const source = data.origin === "ota" ? (data.channel === "Outros" ? data.otherChannel : data.channel) : keep ?? DIRECT_SOURCES[data.origin];
    const { data: row, error: originError } = await context.supabase.from("reservations").update({ origin_kind: data.origin, source: source ?? null, ota_locator: data.origin === "ota" ? otaLocator({ ota_locator: data.locator ?? "", notes: data.notes }) : null, notes: data.notes || null }).eq("id", data.id).eq("user_id", account).in("status", ["pre_reserva", "confirmada", "hospedado"]).select("id").single();
    if (originError || !row) throw Error("Não foi possível salvar a origem da reserva.");
  } else if (data.action === "breakfast") {
    const { data: row, error: breakfastError } = await context.supabase.from("reservations").update({ breakfast: data.breakfast }).eq("id", data.id).eq("user_id", account).in("status", ["pre_reserva", "confirmada", "hospedado"]).select("id").single();
    if (breakfastError || !row) throw Error("Não foi possível atualizar a opção de café da manhã.");
  } else {
    const { data: row, error: updateError } = await context.supabase.from("reservations").update({ guest_name: data.name, guest_phone: data.phone || null, guest_email: data.email || null, guest_document: data.document || null, notes: data.notes || null, ota_locator: isOtaReservation(reservation) ? otaLocator({ ota_locator: data.locator ?? reservation.ota_locator, notes: data.notes }) : null }).eq("id", data.id).eq("user_id", account).in("status", ["pre_reserva", "confirmada", "hospedado"]).select("id").single();
    if (updateError) console.error("reservation edit failed", updateError.code, updateError.message);
    if (updateError || !row) throw Error(updateError?.message ? `Não foi possível atualizar a ficha do hóspede: ${updateError.message}` : "Não foi possível atualizar a ficha do hóspede.");
  }
  return { ok: true };
});