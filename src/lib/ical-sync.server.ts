import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { allowedFeedUrl, parseCalendar } from "@/lib/ical";
import { plural } from "@/lib/plural";

const MAX_BYTES = 2_000_000;
type Client = SupabaseClient<Database>;
export type SyncResult = { ok: boolean; count: number; blocks: number; reservations: number; conflicts: number; message?: string };

/** Downloads a provider calendar with an allowlisted host on every redirect, a timeout and a size cap. */
export async function readCalendar(url: string, timeoutMs = 15_000) {
  return (await readCalendarDetailed(url, timeoutMs)).text;
}

/** Failure of a calendar download, keeping the provider's HTTP status for diagnostics. */
export class CalendarFetchError extends Error { constructor(message: string, readonly status: number | null) { super(message); } }

/** Same download as readCalendar, also reporting the final HTTP status and size (used by the iCal diagnostics). */
export async function readCalendarDetailed(url: string, timeoutMs = 15_000): Promise<{ text: string; status: number; bytes: number }> {
  let next = allowedFeedUrl(url);
  for (let redirects = 0; redirects <= 5; redirects++) {
    const response = await fetch(next, { redirect: "manual", signal: AbortSignal.timeout(timeoutMs), headers: { Accept: "text/calendar", "Cache-Control": "no-cache, no-store", Pragma: "no-cache", "User-Agent": "Mozilla/5.0 (compatible; PousadaValeDoSol-iCal/1.0)" } });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw Error("Redirecionamento sem destino.");
      next = allowedFeedUrl(new URL(location, next).href);
      continue;
    }
    if (!response.ok) throw new CalendarFetchError(`O provedor não disponibilizou o calendário (HTTP ${response.status}).`, response.status);
    if (Number(response.headers.get("content-length") ?? 0) > MAX_BYTES) throw new CalendarFetchError("Arquivo acima de 2 MB.", response.status);
    const reader = response.body?.getReader();
    if (!reader) throw new CalendarFetchError("Calendário vazio.", response.status);
    const decoder = new TextDecoder(); let size = 0, text = "";
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); throw new CalendarFetchError("Arquivo acima de 2 MB.", response.status); }
      text += decoder.decode(value, { stream: true });
    }
    return { text: text + decoder.decode(), status: response.status, bytes: size };
  }
  throw Error("O provedor excedeu o limite de redirecionamentos.");
}

/** Imports one feed atomically; overlaps with panel reservations are reported on the feed instead of aborting it. */
export async function syncFeed(client: Client, feed: { id: string; import_url: string }, content?: string, timeoutMs?: number): Promise<SyncResult> {
  try {
    if (content === undefined && !feed.import_url) throw Error("Cadastre o link de importação ou envie o arquivo .ics.");
    const text = content ?? await readCalendar(feed.import_url, timeoutMs);
    const events = parseCalendar(text);
    const { data, error } = await client.rpc("sync_ical_feed", { _feed: feed.id, _events: events });
    if (error) throw Error(error.code === "42501" ? "Apenas administradores podem sincronizar calendários." : "Não foi possível aplicar o calendário.");
    const result = data as { imported: number; blocks?: number; reservations?: number; conflicts: unknown[] };
    const conflicts = result.conflicts.length;
    return { ok: true, count: result.imported, blocks: result.blocks ?? 0, reservations: result.reservations ?? 0, conflicts, ...(conflicts ? { message: `${plural(conflicts, "reserva externa", "reservas externas")} coincidem com reservas do painel. Resolva o alerta em Canais / iCal.` } : {}) };
  } catch (e) {
    const message = e instanceof Error && e.name !== "TimeoutError" ? e.message : "O provedor demorou para responder.";
    await client.from("ical_feeds").update({ last_error: message, last_attempted_at: new Date().toISOString() }).eq("id", feed.id);
    return { ok: false, count: 0, blocks: 0, reservations: 0, conflicts: 0, message };
  }
}
