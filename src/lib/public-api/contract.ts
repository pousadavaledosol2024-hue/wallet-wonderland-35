import { z } from 'zod';
import { calculateStay, finalPrice } from '@/lib/pricing';

export const allowedOrigins = new Set(['https://pousadavaledosol2024.com.br', 'https://www.pousadavaledosol2024.com.br', 'https://admin.pousadavaledosol2024.com.br']);
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => {
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
});
const count = z.number().int().min(0).max(100);
export const staySchema = z.object({
  room_id: z.string().uuid(), check_in: dateSchema, check_out: dateSchema,
  breakfast: z.boolean().optional(),
  guests: z.object({ adults: count.min(1), children: count, petSmall: count, petMedium: count, petLarge: count }).strict(),
}).strict().superRefine((v, ctx) => {
  const nights = (Date.parse(v.check_out) - Date.parse(v.check_in)) / 86400000;
  if (nights < 1 || nights > 366) ctx.addIssue({ code: 'custom', message: 'Período inválido.' });
});
export const bookingSchema = z.object({
  quote_token: z.string().min(10).max(6000),
  guest_name: z.string().trim().min(1).max(200),
  guest_phone: z.string().regex(/^\+?\d{10,15}$/),
  guest_email: z.union([z.string().email().max(254), z.literal('')]).default(''),
  notes: z.string().trim().max(1500).default(''),
}).strict();
export const tokenSchema = z.object({ id: z.string().uuid(), stay: staySchema, total: z.number().finite().min(0).max(10000000), revision: z.string().length(32), expires: z.number().int() }).strict();
export type Quote = z.infer<typeof tokenSchema>;
export type PublicRoom = { id: string; name: string; room_type: string; capacity: number; daily_rate: number; public_description: string; amenities: string[]; bed_configuration: unknown; room_position: string; revision: string; bookable: boolean; maintenance?: boolean };
export type Snapshot = { settings: Record<string, string>; rooms: PublicRoom[]; blocks: { room_id: string; check_in: string; check_out: string }[] };
/** Calendar blocks decide availability; a room in maintenance only refuses stays that include today. */
export function dateBlocked(room: PublicRoom, blocks: Snapshot['blocks'], from: string, to: string) {
  return blocks.some(b => b.room_id === room.id && b.check_in < to && b.check_out > from);
}
export function maintenanceToday(room: PublicRoom, from: string, today: string) {
  return room.maintenance === true && from <= today;
}
const normalizeName = (v: string) => v.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
/** Finds a room by id (case-insensitive); when the id does not match, falls back to an exact or unique partial name match. */
export function findRoom(rooms: PublicRoom[], id?: string, name?: string) {
  const byId = id ? rooms.find(r => r.id.toLowerCase() === id.trim().toLowerCase()) : undefined;
  if (byId || !name?.trim()) return byId;
  const wanted = normalizeName(name);
  const exact = rooms.filter(r => normalizeName(r.name) === wanted);
  if (exact.length === 1) return exact[0];
  const partial = rooms.filter(r => { const n = normalizeName(r.name); return wanted.length >= 4 && (n.includes(wanted) || wanted.includes(n)); });
  return partial.length === 1 ? partial[0] : undefined;
}
export function quoteStay(stay: z.infer<typeof staySchema>, snapshot: Snapshot, today: string) {
  if (stay.check_in < today) throw Error('Informe datas atuais ou futuras.');
  const room = findRoom(snapshot.rooms, stay.room_id);
  if (!room || maintenanceToday(room, stay.check_in, today)) throw Error('Quarto indisponível.');
  if (stay.guests.adults + stay.guests.children > room.capacity) throw Error('Capacidade do quarto excedida.');
  if (dateBlocked(room, snapshot.blocks, stay.check_in, stay.check_out)) throw Error('Datas indisponíveis.');
  const price = calculateStay(Number(room.daily_rate), stay.check_in, stay.check_out, stay.guests, snapshot.settings, stay.breakfast);
  return { room, price: { ...price, total: finalPrice(price.total, snapshot.settings, stay.breakfast ?? true).total } };
}
export function publicSettings(settings: Record<string, string>) {
  const keys = ['name','slogan','description','email','phone','whatsapp','address','latitude','longitude','checkin_time','checkout_time','instagram','facebook','airbnb','booking','triplar','holidays','weekend_percent','holiday_percent','extra_adult_discount','child_rate','pet_small','pet_medium','pet_large','cancellation','base_rate','base_rate_with_breakfast','base_rate_without_breakfast','breakfast_default','extra_adult_discount_type','desconto_promocional','desconto_promocional_tipo','maintenance_type','maintenance_value','desconto_pix'];
  return Object.fromEntries(keys.filter(k => typeof settings[k] === 'string').map(k => [k, settings[k]]));
}
