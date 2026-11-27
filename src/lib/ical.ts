import ICAL from "ical.js";
const SP_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
/** Calendar day of an iCal time: all-day and floating values keep their literal date, zoned/UTC times are read in America/Sao_Paulo. */
export function icalDay(t: ICAL.Time) {
  const literal = `${String(t.year).padStart(4, "0")}-${String(t.month).padStart(2, "0")}-${String(t.day).padStart(2, "0")}`;
  if (t.isDate || !t.zone || t.zone === ICAL.Timezone.localTimezone) return literal;
  return SP_DATE.format(t.toJSDate());
}
export type IcalKind = "block" | "reservation";
const BLOCK_WORDS = /not available|unavailable|closed|blocked|\bblock\b|indispon|bloque|fechad|manuten|maintenance/i;
const BOOKING_WORDS = /\b(reserved|reservation|booked|reserva|reservas|reservado|reservada)\b/i;
/** Channels only name a guest booking explicitly (Airbnb "Reserved", Vrbo "Reserved - …"). Closures, maintenance and untitled events are date blocks, never guest reservations. */
export function classifyIcalEvent(summary: string | null | undefined): IcalKind {
  const text = (summary ?? "").trim();
  return !BLOCK_WORDS.test(text) && BOOKING_WORDS.test(text) ? "reservation" : "block";
}
/** Parses provider calendars event by event: invalid, recurring or cancelled events are skipped instead of failing the whole import. */
export function parseCalendar(text: string) {
  const root = new ICAL.Component(ICAL.parse(text.replace(/^\uFEFF/, "")));
  if (root.name !== "vcalendar") throw Error("Arquivo iCal inválido.");
  for (const tz of root.getAllSubcomponents("vtimezone")) { try { ICAL.TimezoneService.register(tz); } catch { /* keep default zone handling */ } }
  const events = root.getAllSubcomponents("vevent");
  if (events.length > 1000) throw Error("O calendário excede 1.000 eventos.");
  const out: { uid: string; start: string; end: string; kind: IcalKind; summary: string }[] = []; const seen = new Set<string>();
  for (const c of events) {
    try {
      if (String(c.getFirstPropertyValue("status") ?? "").toUpperCase() === "CANCELLED") continue;
      const event = new ICAL.Event(c);
      if (event.isRecurring() || event.isRecurrenceException() || !event.uid || !event.startDate) continue;
      const start = icalDay(event.startDate);
      let end = event.endDate ? icalDay(event.endDate) : start;
      if (end <= start) { const d = new Date(`${start}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); end = d.toISOString().slice(0, 10); }
      const uid = event.uid.slice(0, 500); if (seen.has(uid)) continue; seen.add(uid);
      const summary = String(event.summary ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
      out.push({ uid, start, end, kind: classifyIcalEvent(summary), summary });
    } catch { /* skip malformed event */ }
  }
  return out;
}
export function exportCalendar(blocks: { id: string; check_in: string; check_out: string }[]) {
  const cal = new ICAL.Component(["vcalendar", [], []]);
  cal.updatePropertyWithValue("version", "2.0"); cal.updatePropertyWithValue("prodid", "-//Pousada Vale do Sol//Disponibilidade//PT-BR");
  for (const block of blocks) { const component = new ICAL.Component("vevent"); const event = new ICAL.Event(component); event.uid = `${block.id}@valedosol`; event.summary = "Indisponível"; event.startDate = ICAL.Time.fromDateString(block.check_in); event.endDate = ICAL.Time.fromDateString(block.check_out); component.updatePropertyWithValue("dtstamp", ICAL.Time.now()); cal.addSubcomponent(component); }
  return cal.toString();
}
/** Calendar hosts of the channels the pousada works with; other providers can still be imported by uploading the .ics file. */
export const feedHosts = ["airbnb.com", "airbnb.com.br", "booking.com", "triplar.com", "triplar.com.br", "tripadvisor.com", "tripadvisor.com.br", "vrbo.com", "homeaway.com", "expedia.com", "expedia.com.br", "hotels.com", "decolar.com", "hostelworld.com", "calendar.google.com"];
export function allowedFeedUrl(value: string) {
  const u = new URL(value);
  const host = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || u.username || u.password || u.port && u.port !== "443" || !feedHosts.some((d) => host === d || host.endsWith(`.${d}`))) throw Error("Use um link HTTPS de Airbnb, Booking.com, TripAdvisor, Vrbo, Expedia, Decolar, TripLar ou Google Agenda. Para outro provedor, importe o arquivo .ics.");
  return u.href;
}
export type IcalDiagnosticEvent = { uid: string; rawStart: string; rawEnd: string; start: string | null; end: string | null; summary: string; kind: IcalKind | null; skipped: string | null };
/** Lists the events of a feed that touch [from, to) with their raw DTSTART/DTEND lines and the dates the import uses (end = check-out day, exclusive). Read-only: used only for diagnostics. */
export function inspectCalendar(text: string, from: string, to: string) {
  const root = new ICAL.Component(ICAL.parse(text.replace(/^\uFEFF/, "")));
  if (root.name !== "vcalendar") throw Error("Arquivo iCal inválido.");
  const parsed = new Map(parseCalendar(text).map((e) => [e.uid, e]));
  const all = root.getAllSubcomponents("vevent");
  const events: IcalDiagnosticEvent[] = [];
  for (const c of all) {
    const uid = String(c.getFirstPropertyValue("uid") ?? "").slice(0, 500);
    const rawStart = c.getFirstProperty("dtstart")?.toICALString() ?? "";
    const rawEnd = c.getFirstProperty("dtend")?.toICALString() ?? "";
    const hit = parsed.get(uid);
    let start = hit?.start ?? null, end = hit?.end ?? null, skipped: string | null = null;
    if (!hit) {
      skipped = String(c.getFirstPropertyValue("status") ?? "").toUpperCase() === "CANCELLED" ? "Cancelado no canal" : c.getFirstProperty("rrule") ? "Evento recorrente (não importado)" : "Evento inválido ou repetido";
      const digits = (raw: string) => { const m = /:(\d{4})(\d{2})(\d{2})/.exec(raw); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; };
      start = digits(rawStart); end = digits(rawEnd) ?? start;
    }
    if (!start || start >= to || (end && end > start ? end : start) < from || (end && end > start && end <= from)) continue;
    events.push({ uid, rawStart, rawEnd, start, end, summary: hit?.summary ?? String(c.getFirstPropertyValue("summary") ?? "").slice(0, 200), kind: hit?.kind ?? null, skipped });
  }
  events.sort((a, b) => (a.start ?? "").localeCompare(b.start ?? ""));
  return { total: all.length, events };
}
