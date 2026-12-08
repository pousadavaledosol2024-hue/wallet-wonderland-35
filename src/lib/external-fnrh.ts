import { z } from "zod";
import { countryCode, FNRH_PURPOSES, FNRH_TRANSPORTS } from "@/lib/fnrh";

export const OTA_CHANNELS = ["Booking.com", "Airbnb", "Tripadvisor", "Expedia", "Vrbo", "Decolar", "Outros"] as const;
export const externalFnrhPath = (token: string) => `/fnrh-externos/${token}`;
/** A shared link always starts a new form; the receipt only deduplicates this opening's retries. */
export const newExternalFnrhOpening = (token: string) => ({ request: { token }, receipt: crypto.randomUUID() });
export const linkTokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const officialPurposeSchema = z.enum(Object.keys(FNRH_PURPOSES) as [keyof typeof FNRH_PURPOSES, ...(keyof typeof FNRH_PURPOSES)[]]);
const text = (max = 120) => z.string().trim().min(1, "Preencha este campo.").max(max);
export const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.").refine(v => {
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
}, "Data inválida.");

export function validCpf(value: string) {
  const d = value.replace(/\D/g, "");
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const check = (n: number) => { let sum = 0; for (let i = 0; i < n; i++) sum += Number(d[i]) * (n + 1 - i); const r = (sum * 10) % 11; return (r === 10 ? 0 : r) === Number(d[n]); };
  return check(9) && check(10);
}

const locationSchema = z.object({ city: text(), state: text(60), country: z.string().trim().regex(/^[A-Za-z]{2}$/, "Informe a sigla do país, como BR.").transform(v => v.toUpperCase()) }).strict();
export const addressSchema = locationSchema.extend({ cep: z.string().trim().max(9), street: text(150), number: text(20), district: text(), complement: z.string().trim().max(120) }).strict().superRefine((a, ctx) => {
  if (a.country === "BR" && !/^\d{5}-?\d{3}$/.test(a.cep)) ctx.addIssue({ code: "custom", path: ["cep"], message: "Informe um CEP válido." });
  if (a.country === "BR" && !/^[A-Za-z]{2}$/.test(a.state)) ctx.addIssue({ code: "custom", path: ["state"], message: "Informe a sigla do estado." });
});
export const externalPersonSchema = z.object({
  full_name: text(200).refine(v => v.split(/\s+/).length >= 2, "Informe nome e sobrenome."),
  document: z.string().trim().max(60), document_type: z.enum(["cpf", "passaporte"]), birth_date: calendarDate,
  nationality: text(60).refine(v => countryCode(v) !== null, "Informe o país ou sua sigla de duas letras."),
  rg: z.string().trim().max(30), rg_issuer: z.string().trim().max(30),
  phone: z.string().trim().min(8).max(30).refine(v => /^\+?[\d\s().-]+$/.test(v) && v.replace(/\D/g, "").length >= 8, "Telefone inválido."),
  email: z.string().trim().email("E-mail inválido.").max(254),
  address: addressSchema, previous: locationSchema, next: locationSchema,
}).strict();
export type ExternalPerson = z.infer<typeof externalPersonSchema>;
export type FnrhDetails = { address: ExternalPerson["address"] & { ibge?: number }; previous: ExternalPerson["previous"]; next: ExternalPerson["next"] };

export const externalStaySchema = z.object({
  origin: z.enum(["balcao", "site", "ota"]).default("ota"),
  channel: z.enum(OTA_CHANNELS), otherChannel: z.string().trim().max(100), locator: z.string().trim().max(120),
  checkIn: calendarDate, checkOut: calendarDate, roomId: z.string().uuid().or(z.literal("")), guestsCount: z.number().int().min(1).max(30), breakfast: z.boolean(),
  travelPurpose: officialPurposeSchema, purposeOther: z.string().trim().max(200),
  transport: z.enum(Object.keys(FNRH_TRANSPORTS) as [keyof typeof FNRH_TRANSPORTS, ...(keyof typeof FNRH_TRANSPORTS)[]]),
  people: z.array(externalPersonSchema).min(1).max(30),
}).strict().superRefine((v, ctx) => {
  if (v.origin === "ota" && v.channel === "Outros" && !v.otherChannel) ctx.addIssue({ code: "custom", path: ["otherChannel"], message: "Informe o nome do parceiro." });
  const nights = (Date.parse(v.checkOut) - Date.parse(v.checkIn)) / 86400000;
  if (nights < 1 || nights > 366) ctx.addIssue({ code: "custom", path: ["checkOut"], message: "A saída deve ser após a entrada (máximo de 366 noites)." });
  if (v.people.length !== v.guestsCount) ctx.addIssue({ code: "custom", path: ["people"], message: "Preencha uma ficha por hóspede informado na estadia." });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  if (v.checkOut <= today) ctx.addIssue({ code: "custom", path: ["checkOut"], message: "Informe uma estadia atual ou futura." });
  const docs = new Set<string>();
  v.people.forEach((p, i) => {
    const age = Number(today.slice(0, 4)) - Number(p.birth_date.slice(0, 4)) - (today.slice(5) < p.birth_date.slice(5) ? 1 : 0);
    const add = (field: string, message: string) => ctx.addIssue({ code: "custom", path: ["people", i, field], message: `${p.full_name}: ${message}` });
    if (p.birth_date > today || age > 120) add("birth_date", "data de nascimento inválida.");
    if (i === 0 && age < 18) add("birth_date", "o titular responsável deve ser adulto.");
    if ((i === 0 || age >= 18) && !p.document) add("document", "informe CPF ou passaporte.");
    if (p.document && p.document_type === "cpf" && !validCpf(p.document)) add("document", "CPF inválido.");
    if (p.document_type === "passaporte" && p.document && !/^[A-Za-z0-9]{3,30}$/.test(p.document)) add("document", "passaporte inválido.");
    if (age >= 18 && p.document_type === "cpf" && (!p.rg || !p.rg_issuer)) add("rg", "informe RG e órgão emissor.");
    const doc = p.document.replace(/\W/g, "").toUpperCase();
    if (doc && docs.has(doc)) add("document", "documento repetido nas fichas.");
    if (doc) docs.add(doc);
  });
});
export type ExternalStay = z.infer<typeof externalStaySchema>;
export const blankExternalPerson = (): ExternalPerson => ({ full_name: "", document: "", document_type: "cpf", birth_date: "", nationality: "Brasileira", rg: "", rg_issuer: "", phone: "", email: "", address: { cep: "", street: "", number: "", district: "", complement: "", city: "", state: "", country: "BR" }, previous: { city: "", state: "", country: "BR" }, next: { city: "", state: "", country: "BR" } });
export const formattedAddress = (a: ExternalPerson["address"]) => `${a.street}, ${a.number}${a.complement ? `, ${a.complement}` : ""}, ${a.district} — ${a.city}/${a.state}, ${a.country}${a.cep ? ` — ${a.cep}` : ""}`;
/** Origin label of a submission: direct stays are never shown as a partner channel. */
export const externalChannel = (s: Pick<ExternalStay, "channel" | "otherChannel"> & { origin?: ExternalStay["origin"] }) => s.origin === "balcao" ? "Reserva direta — Balcão" : s.origin === "site" ? "Reserva direta — Site" : s.channel === "Outros" ? s.otherChannel : s.channel;
/** Direct stays carry no partner channel or code. */
export const withOrigin = (s: ExternalStay): ExternalStay => s.origin === "ota" ? s : { ...s, channel: "Outros", otherChannel: "", locator: "" };
/** A delayed CEP response must never discard fields typed while the lookup was running. */
export function fillFnrhCep(person: ExternalPerson, cep: string, place: { city: string; state: string; street: string; district: string }): ExternalPerson {
  if (person.address.cep.replace(/\D/g, "") !== cep || person.address.country !== "BR") return person;
  return { ...person, address: { ...person.address, city: place.city, state: place.state, street: place.street || person.address.street, district: place.district || person.address.district } };
}
export function externalCandidates<T extends { status: string; check_in: string; check_out: string; room_id: string; guest_name: string; ota_locator?: string | null; external_uid?: string | null; import_feed_id?: string | null }>(rows: T[], s: ExternalStay): T[] {
  const fold = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  // Channels such as Booking.com export guest bookings as plain blocks, so an imported block on the same room and dates is a valid target.
  return rows.filter(r => (["pre_reserva", "confirmada", "hospedado"].includes(r.status) || (r.status === "bloqueio" && Boolean(r.import_feed_id))) && Boolean((s.origin !== "balcao" && s.origin !== "site" && s.locator && [r.ota_locator, r.external_uid].includes(s.locator)) || (r.check_in === s.checkIn && r.check_out === s.checkOut && (fold(r.guest_name) === fold(s.people[0]?.full_name ?? "") || (s.roomId && r.room_id === s.roomId)))));
}
/** Every open stay or channel block overlapping the submitted period, likely matches first: staff link the form to the stay that already holds the room instead of needing a free room. */
export function externalPeriodReservations<T extends { status: string; check_in: string; check_out: string; room_id: string; guest_name: string; ota_locator?: string | null; external_uid?: string | null; import_feed_id?: string | null }>(rows: T[], s: ExternalStay): { likely: T[]; others: T[] } {
  const likely = externalCandidates(rows, s);
  const linkable = (r: T) => ["pre_reserva", "confirmada", "hospedado"].includes(r.status) || (r.status === "bloqueio" && Boolean(r.import_feed_id));
  const others = rows.filter(r => linkable(r) && !likely.includes(r) && r.check_in < s.checkOut && r.check_out > s.checkIn).sort((a, b) => Number(Boolean(b.import_feed_id)) - Number(Boolean(a.import_feed_id)) || a.check_in.localeCompare(b.check_in));
  return { likely, others };
}
