import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { plural } from "@/lib/plural";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { COUNTER_SOURCE, PAYMENT_METHODS, counterPaymentKind, stayProblem } from "@/lib/counter-reservation";
import { normalizeDocument, type Guest } from "@/lib/guests";
import { buildFnrhPayload } from "@/lib/fnrh";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optDate = z.union([date, z.literal("")]);
const person = z.object({
  full_name: z.string().trim().min(1).max(200), document: z.string().trim().max(60), birth_date: optDate,
  nationality: z.string().trim().max(60), child: z.boolean(),
});
const schema = z.object({
  roomId: z.string().uuid(), checkIn: date, checkOut: date, adults: z.number().int().min(1).max(50), children: z.number().int().min(0).max(50),
  total: z.number().finite().min(0).max(1_000_000), paid: z.number().finite().min(0), method: z.enum(PAYMENT_METHODS),
  status: z.enum(["confirmada", "hospedado"]), notes: z.string().max(5000), travelPurpose: z.string().max(60), breakfast: z.boolean(), companyId: z.union([z.string().uuid(), z.literal("")]).optional(),
  holder: z.object({
    full_name: z.string().trim().min(1).max(200), document: z.string().trim().min(1).max(60), birth_date: optDate,
    phone: z.string().trim().max(30), email: z.union([z.string().trim().email().max(254), z.literal("")]),
    nationality: z.string().trim().max(60), cep: z.string().trim().max(12), address: z.string().trim().max(300),
    rg: z.string().trim().max(30).optional(), rg_issuer: z.string().trim().max(30).optional(),
  }),
  companions: z.array(person).max(30),
});

/** Registers a walk-in reservation in the shared reservations table, reusing the payment/check-in RPCs and FNRH flow. */
export const createCounterReservation = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(input => schema.parse(input))
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    const { data: account } = await sb.rpc("account_owner");
    if (!account) throw Error("Sem permissão.");
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const problem = stayProblem(data.checkIn, data.checkOut, data.status, today);
    if (problem) throw Error(problem);
    const kind = counterPaymentKind(data.total, data.paid);
    const { data: room } = await sb.from("rooms").select("id, capacity, status").eq("id", data.roomId).eq("user_id", account).single();
    if (!room) throw Error("Quarto inválido.");
    if (data.adults + data.children > room.capacity) throw Error("A quantidade de hóspedes excede a capacidade do quarto.");
    if (data.status === "hospedado" && room.status !== "disponivel") throw Error("O quarto não está disponível para check-in agora.");

    if (data.companyId) { const { data: c } = await sb.from("guests").select("id").eq("id", data.companyId).eq("user_id", account).eq("person_type", "pj").maybeSingle(); if (!c) throw Error("Empresa parceira inválida."); }
    const composition = `${plural(data.adults, "adulto", "adultos")}, ${plural(data.children, "criança", "crianças")}.`;
    const { data: created, error } = await sb.from("reservations").insert({
      user_id: account, room_id: room.id, guest_name: data.holder.full_name, guest_document: data.holder.document,
      guest_phone: data.holder.phone || null, guest_email: data.holder.email || null, guests_count: data.adults + data.children,
      check_in: data.checkIn, check_out: data.checkOut, total_amount: data.total, paid_amount: 0, status: "confirmada",
      source: COUNTER_SOURCE, travel_purpose: data.travelPurpose || null, breakfast: data.breakfast, company_id: data.companyId || null, notes: [data.notes, composition].filter(Boolean).join("\n"),
    }).select("id, guest_id").single();
    if (error || !created) throw Error(error?.code === "23P01" ? "Este quarto já está reservado ou bloqueado nas datas selecionadas." : "Não foi possível registrar a reserva.");

    const warnings: string[] = [];
    if (created.guest_id) {
      const h = data.holder, patch: { birth_date?: string; nationality?: string; address?: string; rg?: string; rg_issuer?: string } = {};
      if (h.rg) patch.rg = h.rg;
      if (h.rg_issuer) patch.rg_issuer = h.rg_issuer;
      if (h.birth_date) patch.birth_date = h.birth_date;
      if (h.nationality) patch.nationality = h.nationality;
      const addr = [h.address, h.cep && `CEP ${h.cep}`].filter(Boolean).join(" — ");
      if (addr) patch.address = addr;
      if (Object.keys(patch).length) await sb.from("guests").update(patch).eq("id", created.guest_id).eq("user_id", account);
    }
    for (const c of data.companions) {
      const doc = normalizeDocument(c.document) || null;
      let guestId: string | null = null;
      if (doc) guestId = (await sb.from("guests").select("id").eq("user_id", account).eq("person_type", "pf").eq("document", doc).maybeSingle()).data?.id ?? null;
      if (!guestId) {
        const { data: g } = await sb.from("guests").insert({ user_id: account, full_name: c.full_name, document: doc, document_type: !doc || /^\d{11}$/.test(doc) ? "cpf" : "passaporte", birth_date: c.birth_date || null, nationality: c.nationality || "Brasileira" }).select("id").single();
        guestId = g?.id ?? null;
      }
      if (!guestId || (await sb.from("reservation_guests").insert({ user_id: account, reservation_id: created.id, guest_id: guestId, is_primary: false })).error) warnings.push(`Não foi possível vincular ${c.full_name}.`);
    }

    if (kind !== "nenhum") {
      const { error: payError } = await sb.rpc("confirm_reservation_payment", { _reservation: created.id, _kind: kind, _amount: data.paid, _method: data.method });
      if (payError) warnings.push("Reserva salva, mas o pagamento não foi registrado: " + payError.message);
    }
    let fnrh: "enviada" | "incompleta" | "nao_aplica" = "nao_aplica";
    if (data.status === "hospedado") {
      const { error: ciError } = await sb.rpc("check_in_reservation", { _reservation: created.id });
      if (ciError) warnings.push("Reserva salva como confirmada; check-in não realizado: " + ciError.message);
      else {
        const { data: links } = await sb.from("reservation_guests").select("is_primary, guest:guests(*)").eq("reservation_id", created.id);
        const built = buildFnrhPayload({ id: created.id, check_in: data.checkIn, check_out: data.checkOut }, (links ?? []) as unknown as { is_primary: boolean; guest: Guest }[], new Date());
        if (built.ok) { const { submitFnrh } = await import("@/lib/fnrh.server"); await submitFnrh(sb, account, created.id, "checkin").catch(() => null); fnrh = "enviada"; }
        else fnrh = "incompleta";
      }
    }
    return { id: created.id, warnings, fnrh };
  });
