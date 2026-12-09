import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { normalizeDocument } from "@/lib/guests";
import { occupantProblem } from "@/lib/precheckin";
import { FNRH_PURPOSES, purposeId } from "@/lib/fnrh";
import { ORIGIN_LABELS, isOtaReservation, otaLocator, reservationOrigin } from "@/lib/ota-reservation";

const token = z.string().regex(/^[a-f0-9]{64}$/);
const OPEN = ["pre_reserva", "confirmada", "hospedado"];
const GUEST_FIELDS = "id, full_name, document, document_type, birth_date, nationality, address, phone, email, rg, rg_issuer";

async function load(t: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: r } = await supabaseAdmin.from("reservations").select("id, user_id, guest_id, guest_name, check_in, check_out, guests_count, status, travel_purpose, source, origin_kind, import_feed_id, ota_locator, notes, room:rooms(name)").eq("precheckin_token", t).maybeSingle();
  if (!r || !OPEN.includes(r.status)) throw Error("Link de pré-check-in inválido ou expirado.");
  return { sb: supabaseAdmin, r };
}

/** Public: summary of the reservation and its current occupants, only for a valid token. */
export const getPrecheckin = createServerFn({ method: "POST" })
  .inputValidator(input => z.object({ token }).parse(input))
  .handler(async ({ data }) => {
    const { sb, r } = await load(data.token);
    const { data: links } = await sb.from("reservation_guests").select(`is_primary, fnrh_snapshot, guest:guests(${GUEST_FIELDS})`).eq("reservation_id", r.id).order("is_primary", { ascending: false });
    const room = r.room as { name: string } | null;
    return {
      guestName: r.guest_name, checkIn: r.check_in, checkOut: r.check_out, guestsCount: r.guests_count, room: room?.name ?? "", travelPurpose: r.travel_purpose ? purposeId(r.travel_purpose) : "",
      // The origin is set by the pousada; only a missing partner code is asked from the guest.
      origin: ORIGIN_LABELS[reservationOrigin(r)], channel: isOtaReservation(r) ? (r.source ?? "").replace(/^iCal\s*·\s*/i, "") : "", needsLocator: isOtaReservation(r) && !otaLocator(r),
      occupants: (links ?? []).filter(l => l.guest).map(l => ({ ...(l.guest as unknown as Record<string, string | null>), ...(l.fnrh_snapshot as unknown as Record<string, string | null> ?? {}), is_primary: l.is_primary })),
    };
  });

const person = z.object({
  id: z.string().uuid().optional(), is_primary: z.boolean(),
  full_name: z.string().trim().min(1).max(200), document: z.string().trim().max(60), document_type: z.enum(["cpf", "passaporte", "outro"]),
  birth_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), nationality: z.string().trim().min(1).max(60),
  address: z.string().trim().max(300), phone: z.string().trim().max(30), email: z.union([z.string().trim().email().max(254), z.literal("")]),
  rg: z.string().trim().max(30), rg_issuer: z.string().trim().max(30),
});

export type PrecheckinFields = { full_name: string; document: string | null; document_type: string; birth_date: string; nationality: string; address: string | null; phone: string | null; email: string | null; rg: string | null; rg_issuer: string | null };

/**
 * Merges the submitted FNRH fields into this stay's snapshot. The submitted
 * fields always win — including over legacy skeletons, whose explicit nulls
 * (birth_date/address/rg) used to shadow the complete shared record in the
 * `{...guest, ...fnrh_snapshot}` merge, so the reservation showed an
 * incomplete form while Clientes had it right. The `fnrh_data` (previous/next
 * stays) is preserved from the prior snapshot.
 */
export function mergePrecheckinSnapshot(prior: unknown, fields: PrecheckinFields): Record<string, unknown> {
  const base = prior && typeof prior === "object" && !Array.isArray(prior) ? (prior as Record<string, unknown>) : {};
  const details = base["fnrh_data"];
  const retained = details && typeof details === "object" && !Array.isArray(details) ? { previous: (details as Record<string, unknown>)["previous"], next: (details as Record<string, unknown>)["next"] } : {};
  return { ...base, ...fields, fnrh_data: retained };
}

/** Public: saves FNRH data for the holder and companions of the token's reservation only. */
export const savePrecheckin = createServerFn({ method: "POST" })
  .inputValidator(input => z.object({ token, travelPurpose: z.enum(Object.keys(FNRH_PURPOSES) as [keyof typeof FNRH_PURPOSES, ...(keyof typeof FNRH_PURPOSES)[]], { message: "Selecione o motivo da viagem." }), locator: z.string().trim().max(120).optional(), people: z.array(person).min(1).max(30) }).parse(input))
  .handler(async ({ data }) => {
    const { sb, r } = await load(data.token);
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    for (const p of data.people) { const e = occupantProblem(p, today); if (e) throw Error(e); }
    if (data.people.length !== r.guests_count || data.people.filter(p => p.is_primary).length !== 1) throw Error("Preencha uma ficha por hóspede e informe um único titular.");
    const { data: links } = await sb.from("reservation_guests").select("guest_id, fnrh_snapshot").eq("reservation_id", r.id);
    const linked = new Set((links ?? []).map(l => l.guest_id));
    for (const p of data.people) {
      const doc = normalizeDocument(p.document) || null;
      const fields = { full_name: p.full_name, document: doc, document_type: p.document_type, birth_date: p.birth_date, nationality: p.nationality, address: p.address || null, phone: p.phone || null, email: p.email || null, rg: p.rg || null, rg_issuer: p.rg_issuer || null };
      const targetId = p.is_primary ? r.guest_id : p.id && linked.has(p.id) ? p.id : null;
      if (targetId) {
        // The submitted data goes to BOTH places: the shared guest record and
        // this stay's snapshot. Writing only one of them is what left the
        // reservation showing an incomplete form while Clientes had it right
        // (first submit), or the record stale while the snapshot was right
        // (resend). The final reservations UPDATE below still fires the
        // identity triggers, which now only sync the submitted identity
        // fields and never shadow the record with nulls.
        const { error: guestError } = await sb.from("guests").update(fields).eq("id", targetId).eq("user_id", r.user_id);
        if (guestError) throw Error(guestError.code === "23505" ? `O documento de ${p.full_name} já pertence a outro cadastro.` : `Não foi possível salvar ${p.full_name}.`);
        const snapshot = links?.find(l => l.guest_id === targetId)?.fnrh_snapshot;
        const { error: snapError } = await sb.from("reservation_guests").update({ fnrh_snapshot: mergePrecheckinSnapshot(snapshot, fields) }).eq("reservation_id", r.id).eq("guest_id", targetId);
        if (snapError) throw Error(`Não foi possível salvar ${p.full_name}.`);
        continue;
      }
      // New companion: reuse an existing record with the same document (without overwriting it) or create one.
      let guestId = doc ? (await sb.from("guests").select("id").eq("user_id", r.user_id).eq("person_type", "pf").eq("document", doc).maybeSingle()).data?.id ?? null : null;
      if (!guestId) {
        const { data: g, error } = await sb.from("guests").insert({ user_id: r.user_id, ...fields }).select("id").single();
        if (error || !g) throw Error(`Não foi possível salvar ${p.full_name}.`);
        guestId = g.id;
      }
      if (p.is_primary) { await sb.from("reservations").update({ guest_id: guestId }).eq("id", r.id); linked.add(guestId); continue; }
      if (!linked.has(guestId)) {
        await sb.from("reservation_guests").insert({ user_id: r.user_id, reservation_id: r.id, guest_id: guestId, is_primary: false });
        linked.add(guestId);
      }
    }
    const primary = data.people.find(p => p.is_primary);
    const { error: saveError } = await sb.from("reservations").update({ precheckin_completed_at: new Date().toISOString(), travel_purpose: data.travelPurpose, ...(data.locator && isOtaReservation(r) && !otaLocator(r) ? { ota_locator: data.locator } : {}), ...(primary ? { guest_name: primary.full_name, guest_phone: primary.phone || null, guest_email: primary.email || null, guest_document: normalizeDocument(primary.document) || null } : {}) }).eq("id", r.id);
    if (saveError) throw Error("Não foi possível finalizar as fichas.");
    return { ok: true };
  });
