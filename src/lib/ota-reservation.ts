export type OtaReservation = { source?: string | null; import_feed_id?: string | null; ota_locator?: string | null; notes?: string | null; origin_kind?: string | null };
export type OriginKind = "balcao" | "site" | "ota";
export const ORIGIN_LABELS: Record<OriginKind, string> = { balcao: "Reserva Direta — Balcão", site: "Reserva Direta — Site", ota: "Parceiro Externo / OTA" };
/** Channels offered when the origin is a partner; "Outros" asks for the partner's name. */
export const ORIGIN_CHANNELS = ["Booking.com", "Airbnb", "Tripadvisor", "Vrbo", "Expedia", "Decolar", "Outros"] as const;
export const DIRECT_SOURCES = { balcao: "Balcão", site: "Site público" } as const;
const OTA_SOURCE = /booking|airbnb|tripadvisor|expedia|vrbo|decolar|^outros?\b|^externo\b/i;

/** Only labelled reservation codes are extracted; unrelated numbers (CPF, totals, dates) are never guessed. */
export function locatorFromNotes(notes: string | null | undefined): string | null {
  const text = (notes ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const label = /(?:numero[ _]+(?:da[ _]+)?reserva[ _]+(?:no[ _]+parceiro(?:[ _]*(?:\(OTA\)|OTA))?|OTA)|(?:numero|n[º°o.]|codigo|localizador)[ \t]*(?:(?:da|de)[ \t]+)?(?:reserva[ \t]*)?(?:\(OTA\)|OTA|Booking(?:\.com)?|Airbnb|Vrbo|Expedia|Tripadvisor|Decolar)|localizador(?:[ \t]+(?:da[ \t]+)?reserva)?)/gi;
  let result: string | null = null;
  for (const match of text.matchAll(label)) {
    const tail = text.slice((match.index ?? 0) + match[0].length);
    const code = tail.match(/^[ \t]*[:=#-][ \t]*([A-Za-z0-9][A-Za-z0-9._/-]{0,119})(?=$|[\s|;,])/);
    if (code?.[1]) result = code[1];
  }
  return result;
}

export function otaLocator(stay: OtaReservation): string | null {
  return stay.ota_locator?.trim() || locatorFromNotes(stay.notes);
}

/**
 * Origin of a stay. Imported channel stays are always OTA; otherwise the explicit choice wins.
 * Legacy rows without a choice are inferred from the source, and a code written in the notes never turns a direct stay into OTA.
 */
export function reservationOrigin(stay: OtaReservation): OriginKind {
  if (stay.import_feed_id) return "ota";
  if (stay.origin_kind === "balcao" || stay.origin_kind === "site" || stay.origin_kind === "ota") return stay.origin_kind;
  const source = stay.source ?? "";
  if (OTA_SOURCE.test(source) || stay.ota_locator?.trim()) return "ota";
  return /site/i.test(source) ? "site" : "balcao";
}

export function isOtaReservation(stay: OtaReservation): boolean {
  return reservationOrigin(stay) === "ota";
}

/** Channel shown in the origin editor for an OTA stay; unknown partner names fall under "Outros". */
export function originChannel(source: string | null | undefined): { channel: typeof ORIGIN_CHANNELS[number]; other: string } {
  const text = (source ?? "").replace(/^iCal\s*·\s*/i, "").trim();
  const known = ORIGIN_CHANNELS.find(c => c !== "Outros" && text.toLowerCase().includes(c.toLowerCase().replace(".com", "")));
  return known ? { channel: known, other: "" } : { channel: "Outros", other: /^outros?$/i.test(text) ? "" : text };
}
