import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { buildFnrhPayload, cepOf, fnrhBase, fnrhErrorMessage, type FnrhStatus, type Place } from "@/lib/fnrh";
import type { Guest } from "@/lib/guests";
import { isOtaReservation, otaLocator } from "@/lib/ota-reservation";

async function lookupCep(cep: string): Promise<Place | null> {
  try {
    const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { signal: AbortSignal.timeout(6000) });
    const j = await r.json() as Record<string, string>;
    if (!r.ok || j["erro"] || !j["ibge"]) return null;
    return { ibge: Number(j["ibge"]), uf: j["uf"] ?? "", bairro: j["bairro"] ?? "", logradouro: j["logradouro"] ?? "" };
  } catch { return null; }
}

/** Sends the reservation's occupants to FNRH Digital (POST /hospedagem/registrar) and records the outcome. */
export async function submitFnrh(supabase: SupabaseClient<Database>, account: string, reservationId: string, trigger: "checkin" | "manual") {
  const { data: stay } = await supabase.from("reservations").select("id, check_in, check_out, status, guests_count, travel_purpose, notes, source, import_feed_id, ota_locator, origin_kind, fnrh_status, fnrh_protocol").eq("id", reservationId).eq("user_id", account).single();
  if (!stay) throw Error("Reserva não encontrada.");
  if (stay.status !== "hospedado") return { status: "pendente" as FnrhStatus, message: "Fichas recebidas. O envio à FNRH Digital ocorre no check-in.", protocol: null };
  if (stay.fnrh_status === "enviado" && stay.fnrh_protocol) return { status: "enviado" as FnrhStatus, message: null, protocol: stay.fnrh_protocol };
  const locator = isOtaReservation(stay) ? otaLocator(stay) : null;
  if (locator && !stay.ota_locator?.trim()) {
    const { error } = await supabase.from("reservations").update({ ota_locator: locator }).eq("id", reservationId).eq("user_id", account);
    if (error) throw Error("Não foi possível salvar o localizador encontrado nas observações.");
  }
  const { data: links, error: linkError } = await supabase.from("reservation_guests").select("is_primary, fnrh_snapshot, guest:guests(*)").eq("reservation_id", reservationId);
  if (linkError) throw Error("Não foi possível carregar as fichas FNRH.");
  const rows = (links ?? []).filter(row => row.guest).map(row => ({ is_primary: row.is_primary, guest: { ...row.guest, ...(row.fnrh_snapshot as unknown as Partial<Guest> ?? {}) } })) as { is_primary: boolean; guest: Guest }[];
  const places: Record<string, Place> = {};
  for (const cep of new Set(rows.map((r) => cepOf(r.guest?.address)).filter(Boolean) as string[])) { const p = await lookupCep(cep); if (p) places[cep] = p; }
  const built = rows.length !== stay.guests_count ? { ok: false as const, problems: [`Fichas incompletas: ${rows.length} de ${stay.guests_count} hóspedes cadastrados.`] } : buildFnrhPayload(stay, rows, new Date(), places);
  let status: FnrhStatus, message: string | null = null, protocol: string | null = null, http: number | null = null;
  const url = process.env["FNRH_API_URL"], user = process.env["FNRH_USUARIO"], key = process.env["FNRH_CHAVE"], cpf = process.env["FNRH_CPF_SOLICITANTE"]?.replace(/\D/g, "");
  if (!built.ok) { status = "erro"; message = built.problems.join(" "); }
  else if (!url || !user || !key) { status = "aguardando_credenciais"; message = "Credenciais da FNRH Digital ainda não configuradas."; }
  else if (!cpf || cpf.length !== 11) { status = "aguardando_credenciais"; message = "Falta o CPF do responsável pelo envio (FNRH_CPF_SOLICITANTE)."; }
  else {
    try {
      const res = await fetch(`${fnrhBase(url)}/hospedagem/registrar`, { method: "POST", signal: AbortSignal.timeout(20000), headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Basic ${btoa(`${user}:${key}`)}`, cpf_solicitante: cpf }, body: JSON.stringify(built.payload) });
      http = res.status;
      const text = await res.text();
      let body: unknown = {}; try { body = JSON.parse(text); } catch { body = text ? { mensagem: text.slice(0, 500) } : {}; }
      if (res.ok) {
        const r = ((body as { dados?: { reserva?: Record<string, unknown> } }).dados?.reserva) ?? {};
        const receipt = r["reserva_id"] ?? r["numero_reserva"];
        if (typeof receipt === "string" && receipt) { protocol = receipt; status = "enviado"; }
        else { status = "erro"; message = "A FNRH respondeu sem recibo da reserva. Confira o envio antes de tentar novamente."; }
      } else { status = "erro"; message = fnrhErrorMessage(res.status, body); console.error("FNRH rejected", res.status, message); }
    } catch (e) { status = "erro"; message = "Não foi possível contatar a FNRH Digital."; console.error("FNRH fetch failed", e); }
  }
  await supabase.from("reservations").update({ fnrh_status: status, fnrh_error: message, ...(status === "enviado" ? { fnrh_protocol: protocol, fnrh_sent_at: new Date().toISOString() } : {}) }).eq("id", reservationId).eq("user_id", account);
  await supabase.from("fnrh_submissions").insert({ user_id: account, reservation_id: reservationId, status, trigger, protocol, message, http_status: http });
  return { status, message, protocol };
}
