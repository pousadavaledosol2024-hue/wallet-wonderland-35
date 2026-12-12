import { z } from 'zod';
import { calculateStay, decimalNumber, defaultBreakfast, finalPrice } from '@/lib/pricing';
import { dateBlocked, dateSchema, findRoom, maintenanceToday, type Snapshot } from './contract';
import { parseReservationAmount, submittedReservationTotal } from '@/lib/reservation-amount';
import { plural } from '@/lib/plural';

/** Free text: null/undefined become empty, numbers become strings, long values are truncated instead of rejected. */
const text = (max: number) => z.preprocess(v => v === null || v === undefined ? '' : typeof v === 'number' || typeof v === 'boolean' ? String(v) : v, z.string()).transform(s => s.trim().slice(0, max));
/** Accepts numbers or numeric strings; null/empty fall back to the default. */
const num = (min: number, fallback?: number, message?: string) => z.preprocess(v => v === null || v === '' ? undefined : typeof v === 'string' ? Number(v.trim()) : v, fallback === undefined ? z.number({ message }).int(message).min(min, message).max(30, message) : z.number().int().min(min).max(30).default(fallback));
/** Normalizes YYYY-MM-DD, full ISO timestamps, Date values and DD/MM/YYYY to YYYY-MM-DD. */
export function normalizeDate(v: unknown) {
  if (v instanceof Date) return Number.isFinite(v.getTime()) ? v.toISOString().slice(0, 10) : v;
  if (typeof v !== 'string') return v;
  const s = v.trim(); const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  return br ? `${br[3]}-${br[2]}-${br[1]}` : /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : s;
}
const isoDate = (message: string) => z.preprocess(normalizeDate, z.string({ message }).refine(v => dateSchema.safeParse(v).success, message));
/** The room may be identified by id, by name, or both; the id wins when it matches. */
const stayFields = { acomodacao_id: text(100), acomodacao_nome: text(200), checkin: isoDate('Data de check-in inválida.'), checkout: isoDate('Data de check-out inválida.'), adultos: num(1, undefined, 'Informe a quantidade de adultos.'), criancas_0_3: num(0, 0), criancas_4_10: num(0, 0) };
const period = (v: { checkin: string; checkout: string; acomodacao_id: string; acomodacao_nome: string }, ctx: z.RefinementCtx) => {
  if (!v.acomodacao_id && !v.acomodacao_nome) ctx.addIssue({ code: 'custom', message: 'Acomodação inválida.' });
  const nights = (Date.parse(v.checkout) - Date.parse(v.checkin)) / 86400000; if (nights < 1 || nights > 366) ctx.addIssue({ code: 'custom', message: 'Período inválido.' });
};
const bool = (fallback: boolean) => z.preprocess(v => v === null || v === undefined || v === '' ? fallback : typeof v === 'string' ? ['true', 'sim', '1', 'yes', 'on', 's'].includes(v.trim().toLowerCase()) : typeof v === 'number' ? v !== 0 : v, z.boolean());
export const quoteSchema = z.object({ ...stayFields, pets_pequenos: num(0, 0), pets_medios: num(0, 0), pets_grandes: num(0, 0), cafe_da_manha: bool(true).optional() }).superRefine(period);
export function validCpf(value: string) {
  const d = value.replace(/\D/g, ''); if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const check = (len: number) => { const sum = d.slice(0, len).split('').reduce((s, n, i) => s + Number(n) * (len + 1 - i), 0); const r = (sum * 10) % 11; return r === 10 ? 0 : r; };
  return check(9) === Number(d[9]) && check(10) === Number(d[10]);
}
/** A CPF-shaped value (11 digits, only digits/punctuation) must be a valid CPF; anything else is treated as a passport. */
const looksLikeCpf = (v: string) => /^[\d.\-\s/]+$/.test(v) && v.replace(/\D/g, '').length === 11;
const sizes: Record<string, 'pequeno' | 'medio' | 'grande'> = { pequeno: 'pequeno', small: 'pequeno', p: 'pequeno', mini: 'pequeno', medio: 'medio', medium: 'medio', m: 'medio', grande: 'grande', large: 'grande', big: 'grande', g: 'grande' };
export const petSize = (v: unknown) => sizes[String(v ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')] ?? 'medio';
const pet = z.preprocess(v => v && typeof v === 'object' ? v : {}, z.object({ tipo: text(40), raca: text(80), porte: z.unknown().transform(petSize) }));
const arrival = text(20).transform(v => { const m = /^(\d{1,2})[:h](\d{2})?/.exec(v); return m && Number(m[1]) < 24 && Number(m[2] ?? 0) < 60 ? `${(m[1] ?? '').padStart(2, '0')}:${m[2] ?? '00'}` : ''; });
const birth = z.unknown().transform(v => { const d = normalizeDate(v); return typeof d === 'string' && dateSchema.safeParse(d).success ? d : ''; });
const submittedAmount = z.preprocess(v => v === null || v === undefined || v === '' ? undefined : parseReservationAmount(v) ?? NaN, z.number().finite().min(0).max(1_000_000).optional());
export const bookingSchema = z.object({
  ...stayFields,
  origem: text(80),
  hospede: z.preprocess(v => v ?? {}, z.object({
    nome: text(200).pipe(z.string().min(2, 'Informe o nome do hóspede.')),
    cpf: text(30).refine(v => !looksLikeCpf(v) || validCpf(v), 'CPF inválido.'),
    email: text(254).pipe(z.union([z.literal(''), z.string().email('E-mail inválido.')])),
    telefone: text(40).transform(v => v.replace(/\D/g, '')).pipe(z.string().regex(/^\d{10,15}$/, 'Telefone inválido: informe DDD e número.')),
    data_nascimento: birth, endereco: text(300), motivo_viagem: text(120), transporte: text(80),
  }, { message: 'Informe os dados do hóspede.' })),
  pets: z.preprocess(v => Array.isArray(v) ? v : [], z.array(pet).max(10, 'Máximo de 10 pets.')),
  cafe_da_manha: bool(true),
  horario_chegada: arrival,
  observacoes: text(800), comprovante_url: text(1000),
  total: submittedAmount, valor_total: submittedAmount, valor_liquido: submittedAmount, valor_liquido_cobrado: submittedAmount,
  aceite_termos: bool(false).refine(v => v === true, 'É necessário aceitar os termos.'),
}).superRefine(period);
export type QuoteInput = z.infer<typeof quoteSchema>;
export type BookingInput = z.infer<typeof bookingSchema>;

/** Breakfast discount: percentage of the stay, or a fixed amount per night; never below zero. */
export function breakfastDiscount(total: number, nights: number, settings: Record<string, string>) {
  const value = decimalNumber(settings['desconto_sem_cafe_valor'] ?? '0');
  if (!Number.isFinite(value) || value <= 0) return 0;
  const raw = settings['desconto_sem_cafe_tipo'] === 'valor' ? value * nights : total * Math.min(value, 100) / 100;
  return Math.round(Math.min(total, raw) * 100) / 100;
}
export function siteQuote(input: QuoteInput, snapshot: Snapshot, today: string) {
  const room = findRoom(snapshot.rooms, input.acomodacao_id, input.acomodacao_nome);
  if (!room) return null;
  const guests = input.adultos + input.criancas_0_3 + input.criancas_4_10;
  const composition = { adults: input.adultos, children: input.criancas_4_10, petSmall: input.pets_pequenos, petMedium: input.pets_medios, petLarge: input.pets_grandes, infants: input.criancas_0_3 };
  const withBreakfast = calculateStay(Number(room.daily_rate), input.checkin, input.checkout, composition, snapshot.settings, true);
  const withoutBreakfast = calculateStay(Number(room.daily_rate), input.checkin, input.checkout, composition, snapshot.settings, false);
  const breakfast = input.cafe_da_manha ?? defaultBreakfast(snapshot.settings);
  const price = breakfast ? withBreakfast : withoutBreakfast;
  const blocked = dateBlocked(room, snapshot.blocks, input.checkin, input.checkout);
  const maintenance = maintenanceToday(room, input.checkin, today);
  const sum = (key: 'adults' | 'children' | 'pets') => Math.round(price.days.reduce((s, d) => s + d[key], 0) * 100) / 100;
  const itens = [{ descricao: `${plural(input.adultos, 'adulto', 'adultos')} · ${plural(price.nights, 'diária', 'diárias')}`, valor: sum('adults') }];
  const paidInfants = Math.max(0, input.criancas_0_3 - 1);
  if (input.criancas_4_10 || paidInfants) itens.push({ descricao: [input.criancas_4_10 && `${plural(input.criancas_4_10, 'criança', 'crianças')} de 4 a 10 anos`, paidInfants && `${plural(paidInfants, 'criança', 'crianças')} de 0 a 3 anos a partir da 2ª`].filter(Boolean).join(' + '), valor: sum('children') });
  if (input.criancas_0_3) itens.push({ descricao: '1 criança de 0 a 3 anos (cortesia)', valor: 0 });
  const pets = input.pets_pequenos + input.pets_medios + input.pets_grandes;
  if (pets) itens.push({ descricao: `${plural(pets, 'pet', 'pets')}`, valor: sum('pets') });
  const final = finalPrice(withBreakfast.total, snapshot.settings);
  const withoutTotal = snapshot.settings['base_rate_without_breakfast']?.trim() ? finalPrice(withoutBreakfast.total, snapshot.settings, false).total : Math.round((final.total - breakfastDiscount(final.total, price.nights, snapshot.settings)) * 100) / 100;
  const selectedFinal = finalPrice(price.total, snapshot.settings, breakfast);
  if (selectedFinal.promo) itens.push({ descricao: 'Desconto promocional', valor: -selectedFinal.promo });
  const discount = Math.round(Math.max(0, final.total - withoutTotal) * 100) / 100;
  const pixPct = decimalNumber(snapshot.settings['desconto_pix'] ?? '3');
  const pix = (t: number) => Math.round(t * (1 - (Number.isFinite(pixPct) && pixPct > 0 ? Math.min(pixPct, 100) : 0) / 100) * 100) / 100;
  return { room, price, cafe_da_manha: breakfast, total_selecionado: breakfast ? final.total : withoutTotal, disponivel: !maintenance && !blocked && guests <= room.capacity, indisponivel_temporariamente: maintenance, datas_ocupadas: blocked, capacidade_excedida: guests > room.capacity, noites: price.nights, total: final.total, itens, desconto_promocional: selectedFinal.promo, desconto_sem_cafe: discount, total_sem_cafe: withoutTotal, total_pix: pix(final.total), total_sem_cafe_pix: pix(withoutTotal) };
}
export function bookingNotes(b: BookingInput, total: number, discount: number) {
  const lines = [
    `Origem: ${b.origem || 'Site público'}`,
    `${plural(b.adultos, 'adulto', 'adultos')}; ${plural(b.criancas_4_10, 'criança', 'crianças')} 4-10; ${plural(b.criancas_0_3, 'criança', 'crianças')} 0-3`,
    b.pets.length ? `Pets: ${b.pets.map(p => [p.tipo, p.raca, p.porte].filter(Boolean).join(' / ')).join('; ')}` : 'Pets: nenhum',
    `Café da manhã: ${b.cafe_da_manha ? 'sim' : `não (desconto R$ ${discount.toFixed(2).replace('.', ',')})`}`,
    `${submittedReservationTotal(b) !== null ? 'Valor líquido enviado pelo site' : 'Total da reserva'}: R$ ${total.toFixed(2).replace('.', ',')}`,
    b.hospede.data_nascimento && `Nascimento: ${b.hospede.data_nascimento}`,
    b.hospede.endereco && `Endereço: ${b.hospede.endereco}`,
    b.hospede.motivo_viagem && `Motivo: ${b.hospede.motivo_viagem}`,
    b.hospede.transporte && `Transporte: ${b.hospede.transporte}`,
    b.horario_chegada && `Chegada prevista: ${b.horario_chegada}`,
    b.observacoes && `Observações: ${b.observacoes}`,
  ].filter(Boolean) as string[];
  return lines.join('\n').slice(0, 2000);
}
/** Owner decision (12/12/2026): pets are no longer accepted; public booking routes refuse them with this message. Quotes still calculate for legacy clients. */
export function petsRefusalMessage(petCount: number) { return petCount > 0 ? 'Não aceitamos animais de estimação.' : null; }
export function petCounts(pets: BookingInput['pets']) { return { pets_pequenos: pets.filter(p => p.porte === 'pequeno').length, pets_medios: pets.filter(p => p.porte === 'medio').length, pets_grandes: pets.filter(p => p.porte === 'grande').length }; }
export function sniffUpload(bytes: Uint8Array) {
  const start = (sig: number[], offset = 0) => sig.every((v, i) => bytes[offset + i] === v);
  if (start([0x25, 0x50, 0x44, 0x46])) return { ext: 'pdf', type: 'application/pdf' };
  if (start([0xff, 0xd8, 0xff])) return { ext: 'jpg', type: 'image/jpeg' };
  if (start([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { ext: 'png', type: 'image/png' };
  if (start([0x52, 0x49, 0x46, 0x46]) && start([0x57, 0x45, 0x42, 0x50], 8)) return { ext: 'webp', type: 'image/webp' };
  return null;
}
export const receiptName = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(pdf|jpg|png|webp)$/;
export const galleryMediaName = /^(?:(?:galeria|capa|logo)-[0-9a-f-]{36}|gallery-\d{1,3}|logo)\.(jpeg|jpg|png|webp)$/;
export const isGalleryPhoto = (name: string) => /^(galeria-|gallery-)/.test(name);
export const roomMediaPath = /^rooms\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpeg|jpg|png|webp)$/;
/** CallMeBot receives the message in its text parameter; other webhooks receive JSON. */
export function notificationRequest(webhook: string, message: string, payload: Record<string, unknown>) {
  const url = new URL(webhook);
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  if (url.hostname === 'api.callmebot.com') { url.searchParams.set('text', message); return { url: url.toString(), init: { method: 'GET' } as RequestInit }; }
  return { url: url.toString(), init: { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ evento: 'pre_reserva', mensagem: message, ...payload }) } as RequestInit };
}
