import { z } from 'zod';
import { calculateStay, decimalNumber } from '@/lib/pricing';
import { dateSchema, type Snapshot } from './contract';

const count = z.number().int().min(0).max(30);
const stayFields = { acomodacao_id: z.string().uuid(), checkin: dateSchema, checkout: dateSchema, adultos: count.min(1), criancas_0_3: count.default(0), criancas_4_10: count.default(0) };
const period = (v: { checkin: string; checkout: string }, ctx: z.RefinementCtx) => { const nights = (Date.parse(v.checkout) - Date.parse(v.checkin)) / 86400000; if (nights < 1 || nights > 366) ctx.addIssue({ code: 'custom', message: 'Período inválido.' }); };
export const quoteSchema = z.object({ ...stayFields, pets_pequenos: count.default(0), pets_medios: count.default(0), pets_grandes: count.default(0) }).superRefine(period);
const text = (max: number) => z.string().trim().max(max).default('');
export function validCpf(value: string) {
  const d = value.replace(/\D/g, ''); if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const check = (len: number) => { const sum = d.slice(0, len).split('').reduce((s, n, i) => s + Number(n) * (len + 1 - i), 0); const r = (sum * 10) % 11; return r === 10 ? 0 : r; };
  return check(9) === Number(d[9]) && check(10) === Number(d[10]);
}
const size = z.string().trim().toLowerCase().transform(v => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '')).pipe(z.enum(['pequeno', 'medio', 'grande']));
export const bookingSchema = z.object({
  ...stayFields,
  origem: text(80), acomodacao_nome: text(200),
  hospede: z.object({ nome: z.string().trim().min(2).max(200), cpf: z.string().trim().max(20).refine(v => !v || validCpf(v), 'CPF inválido.').default(''), email: z.union([z.string().trim().email().max(254), z.literal('')]).default(''), telefone: z.string().transform(v => v.replace(/\D/g, '')).pipe(z.string().regex(/^\d{10,15}$/)), data_nascimento: z.union([dateSchema, z.literal('')]).default(''), endereco: text(300), motivo_viagem: text(120), transporte: text(80) }),
  pets: z.array(z.object({ tipo: text(40), raca: text(80), porte: size })).max(10).default([]),
  cafe_da_manha: z.boolean().default(true),
  valor_com_cafe: z.number().optional(), desconto_sem_cafe: z.number().optional(), valor_total: z.number().optional(),
  horario_chegada: z.union([z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), z.literal('')]).default(''),
  observacoes: text(800), comprovante_url: z.union([z.string().url().max(500), z.literal('')]).default(''),
  aceite_termos: z.literal(true, { errorMap: () => ({ message: 'É necessário aceitar os termos.' }) }),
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
export function siteQuote(input: QuoteInput, snapshot: Snapshot) {
  const room = snapshot.rooms.find(r => r.id === input.acomodacao_id);
  if (!room) return null;
  const guests = input.adultos + input.criancas_0_3 + input.criancas_4_10;
  const price = calculateStay(Number(room.daily_rate), input.checkin, input.checkout, { adults: input.adultos, children: input.criancas_4_10, petSmall: input.pets_pequenos, petMedium: input.pets_medios, petLarge: input.pets_grandes }, snapshot.settings);
  const blocked = snapshot.blocks.some(b => b.room_id === room.id && b.check_in < input.checkout && b.check_out > input.checkin);
  const sum = (key: 'adults' | 'children' | 'pets') => Math.round(price.days.reduce((s, d) => s + d[key], 0) * 100) / 100;
  const itens = [{ descricao: `${input.adultos} adulto(s) · ${price.nights} diária(s)`, valor: sum('adults') }];
  if (input.criancas_4_10) itens.push({ descricao: `${input.criancas_4_10} criança(s) de 4 a 10 anos`, valor: sum('children') });
  if (input.criancas_0_3) itens.push({ descricao: `${input.criancas_0_3} criança(s) de 0 a 3 anos (cortesia)`, valor: 0 });
  const pets = input.pets_pequenos + input.pets_medios + input.pets_grandes;
  if (pets) itens.push({ descricao: `${pets} pet(s)`, valor: sum('pets') });
  const discount = breakfastDiscount(price.total, price.nights, snapshot.settings);
  return { room, price, disponivel: room.bookable && !blocked && guests <= room.capacity, indisponivel_temporariamente: !room.bookable, capacidade_excedida: guests > room.capacity, noites: price.nights, total: price.total, itens, desconto_sem_cafe: discount, total_sem_cafe: Math.round((price.total - discount) * 100) / 100 };
}
export function bookingNotes(b: BookingInput, total: number, discount: number) {
  const lines = [
    `Origem: ${b.origem || 'Site público'}`,
    `${b.adultos} adulto(s); ${b.criancas_4_10} criança(s) 4-10; ${b.criancas_0_3} criança(s) 0-3`,
    b.pets.length ? `Pets: ${b.pets.map(p => [p.tipo, p.raca, p.porte].filter(Boolean).join(' / ')).join('; ')}` : 'Pets: nenhum',
    `Café da manhã: ${b.cafe_da_manha ? 'sim' : `não (desconto R$ ${discount.toFixed(2).replace('.', ',')})`}`,
    `Total recalculado pelo painel: R$ ${total.toFixed(2).replace('.', ',')}`,
    b.hospede.data_nascimento && `Nascimento: ${b.hospede.data_nascimento}`,
    b.hospede.endereco && `Endereço: ${b.hospede.endereco}`,
    b.hospede.motivo_viagem && `Motivo: ${b.hospede.motivo_viagem}`,
    b.hospede.transporte && `Transporte: ${b.hospede.transporte}`,
    b.horario_chegada && `Chegada prevista: ${b.horario_chegada}`,
    b.observacoes && `Observações: ${b.observacoes}`,
  ].filter(Boolean) as string[];
  return lines.join('\n').slice(0, 2000);
}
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
