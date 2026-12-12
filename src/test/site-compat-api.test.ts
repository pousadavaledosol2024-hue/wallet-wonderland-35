import { describe, expect, it } from 'vitest';
import { bookingNotes, bookingSchema, breakfastDiscount, notificationRequest, petsRefusalMessage, quoteSchema, siteQuote, sniffUpload, validCpf } from '@/lib/public-api/site-compat';
import type { Snapshot } from '@/lib/public-api/contract';
const room = '11111111-1111-4111-8111-111111111111';
const snapshot: Snapshot = { rooms: [{ id: room, name: 'Suíte', capacity: 4, daily_rate: 165, bookable: true, revision: 'a'.repeat(32), amenities: [], bed_configuration: [], room_position: '', public_description: '', room_type: 'suite' }], settings: {}, blocks: [] };
const quote = (extra = {}) => quoteSchema.parse({ acomodacao_id: room, checkin: '2026-11-03', checkout: '2026-11-04', adultos: 1, ...extra });
const booking = { acomodacao_id: room, checkin: '2026-11-03', checkout: '2026-11-04', adultos: 1, hospede: { nome: 'Maria Teste', telefone: '+55 (13) 99999-9999' }, aceite_termos: true };
describe('Public site compatibility API', () => {
  it('charges children 0-3 nothing and children 4-10 the child percentage', () => {
    const result = siteQuote(quote({ criancas_0_3: 1, criancas_4_10: 1 }), snapshot, '2026-10-23')!;
    expect(result.total).toBe(272.25);
    expect(result.itens).toContainEqual({ descricao: '1 criança de 0 a 3 anos (cortesia)', valor: 0 });
  });
  it('writes quote items and booking notes with the right plural (never "(s)")', () => {
    expect(siteQuote(quote({ adultos: 1 }), snapshot, '2026-10-23')!.itens[0]!.descricao).toBe('1 adulto · 1 diária');
    expect(siteQuote(quote({ adultos: 2, checkout: '2026-11-05' }), snapshot, '2026-10-23')!.itens[0]!.descricao).toBe('2 adultos · 2 diárias');
    expect(siteQuote(quote({ criancas_4_10: 2 }), snapshot, '2026-10-23')!.itens.map((i) => i.descricao)).toContain('2 crianças de 4 a 10 anos');
    expect(siteQuote(quote({ pets_pequenos: 1 }), snapshot, '2026-10-23')!.itens.map((i) => i.descricao)).toContain('1 pet');
    expect(bookingNotes(bookingSchema.parse(booking), 165, 0)).toContain('1 adulto; 0 crianças 4-10; 0 crianças 0-3');
  });
  it('counts every child against room capacity', () => { expect(siteQuote(quote({ adultos: 3, criancas_0_3: 2 }), snapshot, '2026-10-23')!.disponivel).toBe(false); });
  it('reports occupied dates as unavailable', () => { expect(siteQuote(quote(), { ...snapshot, blocks: [{ room_id: room, check_in: '2026-11-02', check_out: '2026-11-04' }] }, '2026-10-23')!.disponivel).toBe(false); });
  it('applies a percentage breakfast discount to the stay', () => { expect(breakfastDiscount(300, 2, { desconto_sem_cafe_tipo: 'percentual', desconto_sem_cafe_valor: '10' })).toBe(30); });
  it('applies a fixed breakfast discount per night', () => { expect(breakfastDiscount(300, 2, { desconto_sem_cafe_tipo: 'valor', desconto_sem_cafe_valor: '25,5' })).toBe(51); });
  it('never discounts more than the stay total', () => { expect(breakfastDiscount(40, 2, { desconto_sem_cafe_tipo: 'valor', desconto_sem_cafe_valor: '50' })).toBe(40); });
  it('refuses public bookings with pets, but quotes still calculate for legacy clients', () => {
    expect(petsRefusalMessage(1)).toBe('Não aceitamos animais de estimação.');
    expect(petsRefusalMessage(0)).toBeNull();
    expect(siteQuote(quote({ pets_pequenos: 1 }), snapshot, '2026-10-23')!.itens.map((i) => i.descricao)).toContain('1 pet');
  });
  it('requires accepted terms', () => { expect(bookingSchema.safeParse({ ...booking, aceite_termos: false }).success).toBe(false); });
  it('rejects an invalid CPF', () => { expect(bookingSchema.safeParse({ ...booking, hospede: { ...booking.hospede, cpf: '111.111.111-11' } }).success).toBe(false); });
  it('accepts a valid CPF', () => { expect(validCpf('529.982.247-25')).toBe(true); });
  it('rejects uploads that are not images or PDF by content', () => { expect(sniffUpload(new TextEncoder().encode('<script>'))).toBeNull(); expect(sniffUpload(new TextEncoder().encode('%PDF-1.7'))?.type).toBe('application/pdf'); });
  it('sends CallMeBot notifications through its text parameter', () => { expect(new URL(notificationRequest('https://api.callmebot.com/whatsapp.php?phone=55&apikey=x', 'Olá', {})!.url).searchParams.get('text')).toBe('Olá'); });
  it('refuses non-HTTPS notification webhooks', () => { expect(notificationRequest('http://example.com/hook', 'x', {})).toBeNull(); });
});
describe('Room lookup and calendar availability', () => {
  const famRoom = { ...snapshot.rooms[0]!, id: '22222222-2222-4222-8222-222222222222', name: 'Suíte Privativa Família Pavimento Superior', maintenance: true };
  const data: Snapshot = { ...snapshot, rooms: [snapshot.rooms[0]!, famRoom] };
  it('is available when the calendar has no block, even if the room is in maintenance today', () => {
    expect(siteQuote(quote({ acomodacao_id: famRoom.id }), data, '2026-10-23')!.disponivel).toBe(true);
  });
  it('refuses a stay that starts today while the room is in maintenance', () => {
    expect(siteQuote(quote({ acomodacao_id: famRoom.id, checkin: '2026-10-23', checkout: '2026-10-24' }), data, '2026-10-23')!.disponivel).toBe(false);
  });
  it('finds the room by name when the id does not match', () => {
    expect(siteQuote(quote({ acomodacao_id: '99999999-9999-4999-8999-999999999999', acomodacao_nome: 'suite privativa familia pavimento superior' }), data, '2026-10-23')!.room.id).toBe(famRoom.id);
  });
  it('finds the room by name when no id is sent', () => {
    expect(siteQuote(quoteSchema.parse({ acomodacao_nome: 'Suíte Privativa Família Pavimento Superior', checkin: '2026-11-03', checkout: '2026-11-04', adultos: 1 }), data, '2026-10-23')!.room.id).toBe(famRoom.id);
  });
  it('still reports dates blocked on the calendar', () => {
    expect(siteQuote(quote({ acomodacao_id: famRoom.id }), { ...data, blocks: [{ room_id: famRoom.id, check_in: '2026-11-03', check_out: '2026-11-04' }] }, '2026-10-23')!.disponivel).toBe(false);
  });
  it('requires an id or a name', () => {
    expect(quoteSchema.safeParse({ checkin: '2026-11-03', checkout: '2026-11-04', adultos: 1 }).success).toBe(false);
  });
});
