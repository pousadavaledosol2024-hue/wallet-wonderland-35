import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { plural } from "@/lib/plural";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { calculateStay, finalPrice } from "@/lib/pricing";
import { applyPartnerDiscount } from "@/lib/partner-discount";

const count = z.number().int().min(0).max(100);
export const registerCheckIn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({
    roomId: z.string().uuid(), checkIn: z.string(), checkOut: z.string(),
    guestName: z.string().trim().min(1).max(200), guestDocument: z.string().trim().min(1).max(100),
    guestPhone: z.string().max(100), guestEmail: z.string().max(254),
    guests: z.object({ adults: count.min(1), children: count, petSmall: count, petMedium: count, petLarge: count }),
    breakfast: z.boolean().optional(),
    companyId: z.string().uuid().nullable().optional(), paid: z.number().finite().min(0), source: z.string().max(100), notes: z.string().max(10000),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const { data: account, error: accountError } = await context.supabase.rpc("account_owner");
    if (accountError || !account) throw Error("Sua sessão expirou. Entre novamente.");
    const [roomResult, settingsResult] = await Promise.all([
      context.supabase.from("rooms").select("*").eq("id", data.roomId).eq("user_id", account).single(),
      context.supabase.from("site_settings").select("settings").eq("user_id", account).maybeSingle(),
    ]);
    const room = roomResult.data;
    if (roomResult.error || !room || settingsResult.error) throw Error("Não foi possível carregar as tarifas do quarto.");
    if (room.status !== "disponivel") throw Error("O quarto não está disponível para check-in.");
    if (data.guests.adults + data.guests.children > room.capacity) throw Error("A quantidade de hóspedes excede a capacidade do quarto.");
    const price = calculateStay(Number(room.daily_rate), data.checkIn, data.checkOut, data.guests, (settingsResult.data?.settings ?? {}) as Record<string, string>, data.breakfast);
    // Host promotion first, then the partner company's discount (admins only can read companies).
    let total = finalPrice(price.total, (settingsResult.data?.settings ?? {}) as Record<string, string>, price.breakfast).total;
    if (data.companyId) {
      const { data: company } = await context.supabase.from("guests").select("discount_percent, person_type").eq("id", data.companyId).eq("user_id", account).maybeSingle();
      if (!company || company.person_type !== "pj") throw Error("Empresa pagadora inválida.");
      total = applyPartnerDiscount(total, price.breakfast).net;
    }
    const composition = `${plural(data.guests.adults, "adulto", "adultos")}, ${plural(data.guests.children, "criança", "crianças")}; pets: ${plural(data.guests.petSmall, "pequeno", "pequenos")}, ${plural(data.guests.petMedium, "médio", "médios")}, ${plural(data.guests.petLarge, "grande", "grandes")}.`;
    const { data: created, error } = await context.supabase.from("reservations").insert({
      user_id: account, room_id: room.id, guest_name: data.guestName, guest_document: data.guestDocument,
      guest_phone: data.guestPhone || null, guest_email: data.guestEmail || null,
      guests_count: data.guests.adults + data.guests.children, check_in: data.checkIn, check_out: data.checkOut,
      total_amount: total, paid_amount: data.paid, status: "hospedado", company_id: data.companyId ?? null, source: data.source, breakfast: price.breakfast,
      notes: [data.notes, composition, `Café da manhã: ${price.breakfast ? "sim" : "não"}`].filter(Boolean).join("\n"),
    }).select("id").single();
    if (error) throw Error("Não foi possível registrar o check-in. Confira a disponibilidade do período.");
    const { error: roomError } = await context.supabase.from("rooms").update({ status: "ocupado" }).eq("id", room.id);
    if (created) { const { submitFnrh } = await import("@/lib/fnrh.server"); await submitFnrh(context.supabase, account, created.id, "checkin").catch(() => null); }
    return { total, roomStatusUpdated: !roomError };
  });