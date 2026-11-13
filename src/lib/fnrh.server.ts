import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { buildFnrhPayload, type FnrhStatus } from "@/lib/fnrh";
import type { Guest } from "@/lib/guests";

/** Sends the reservation's occupants to FNRH Digital and records the outcome on the reservation and in the log. */
export async function submitFnrh(supabase: SupabaseClient<Database>, account: string, reservationId: string, trigger: "checkin" | "manual") {
  const { data: stay } = await supabase.from("reservations").select("id, check_in, check_out").eq("id", reservationId).eq("user_id", account).single();
  if (!stay) throw Error("Reserva não encontrada.");
  const { data: links } = await supabase.from("reservation_guests").select("is_primary, guest:guests(*)").eq("reservation_id", reservationId);
  const built = buildFnrhPayload(stay, (links ?? []) as unknown as { is_primary: boolean; guest: Guest }[], new Date());
  let status: FnrhStatus, message: string | null = null, protocol: string | null = null, http: number | null = null;
  const url = process.env["FNRH_API_URL"], id = process.env["FNRH_CLIENT_ID"], secret = process.env["FNRH_CLIENT_SECRET"];
  if (!built.ok) { status = "erro"; message = built.problems.join(" "); }
  else if (!url || !id || !secret) { status = "aguardando_credenciais"; message = "Credenciais da FNRH Digital ainda não configuradas."; }
  else {
    try {
      const res = await fetch(url, { method: "POST", signal: AbortSignal.timeout(15000), headers: { "Content-Type": "application/json", Authorization: `Basic ${btoa(`${id}:${secret}`)}` }, body: JSON.stringify(built.payload) });
      http = res.status;
      const body = await res.json().catch(() => ({})) as Record<string, unknown>;
      protocol = String(body["protocolo"] ?? body["protocol"] ?? body["recibo"] ?? "") || null;
      if (res.ok) status = "enviado";
      else { status = "erro"; message = String(body["mensagem"] ?? body["message"] ?? `Recusado pela FNRH (HTTP ${res.status}).`).slice(0, 1000); }
    } catch { status = "erro"; message = "Não foi possível contatar a FNRH Digital."; }
  }
  await supabase.from("reservations").update({ fnrh_status: status, fnrh_error: message, ...(status === "enviado" ? { fnrh_protocol: protocol, fnrh_sent_at: new Date().toISOString() } : {}) }).eq("id", reservationId).eq("user_id", account);
  await supabase.from("fnrh_submissions").insert({ user_id: account, reservation_id: reservationId, status, trigger, protocol, message, http_status: http });
  return { status, message, protocol };
}
