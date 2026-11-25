export type OtaReservation = { source?: string | null; import_feed_id?: string | null; ota_locator?: string | null; notes?: string | null };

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

export function isOtaReservation(stay: OtaReservation): boolean {
  return Boolean(stay.import_feed_id || otaLocator(stay) || /booking|airbnb|tripadvisor|expedia|vrbo|decolar|^outros?\b|^externo\b/i.test(stay.source ?? ""));
}