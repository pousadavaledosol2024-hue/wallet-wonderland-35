import { describe, expect, it } from 'vitest';
import { bookingSchema, breakfastDiscount, notificationRequest, quoteSchema, siteQuote, sniffUpload, validCpf } from '@/lib/public-api/site-compat';
import type { Snapshot } from '@/lib/public-api/contract';
const room = '11111111-1111-4111-8111-111111111111';
const snapshot: Snapshot = { rooms: [{ id: room, name: 'Suíte', capacity: 4, daily_rate: 165, bookable: true, revision: 'a'.repeat(32), amenities: [], bed_configuration: [], room_position: '', public_description: '', room_type: 'suite' }], settings: {}, blocks: [] };
const quote = (extra = {}) => quoteSchema.parse({ acomodacao_id: room, checkin: '2026-11-03', checkout: '2026-11-04', adultos: 1, ...extra });
const booking = { acomodacao_id: room, checkin: '2026-11-03', checkout: '2026-11-04', adultos: 1, hospede: { nome: 'Maria Teste', telefone: '+55 (13) 99999-9999' }, aceite_termos: true };
describe('Public site compatibility API', () => {
  it('charges children 0-3 nothing and children 4-10 the child percentage', () => {
    const result = siteQuote(quote({ criancas_0_3: 1, criancas_4_10: 1 }), snapshot)!;
    expect(result.total).toBe(272.25);
    expect(result.itens).toContainEqual({ descricao: '1 criança(s) de 0 a 3 anos (cortesia)', valor: 0 });
  });
  it('counts every child against room capacity', () => { expect(siteQuote(quote({ adultos: 3, criancas_0_3: 2 }), snapshot)!.disponivel).toBe(false); });
  it('reports occupied dates as unavailable', () => { expect(siteQuote(quote(), { ...snapshot, blocks: [{ room_id: room, check_in: '2026-11-02', check_out: '2026-11-04' }] })!.disponivel).toBe(false); });
  it('applies a percentage breakfast discount to the stay', () => { expect(breakfastDiscount(300, 2, { desconto_sem_cafe_tipo: 'percentual', desconto_sem_cafe_valor: '10' })).toBe(30); });
  it('applies a fixed breakfast discount per night', () => { expect(breakfastDiscount(300, 2, { desconto_sem_cafe_tipo: 'valor', desconto_sem_cafe_valor: '25,5' })).toBe(51); });
  it('never discounts more than the stay total', () => { expect(breakfastDiscount(40, 2, { desconto_sem_cafe_tipo: 'valor', desconto_sem_cafe_valor: '50' })).toBe(40); });
  it('requires accepted terms', () => { expect(bookingSchema.safeParse({ ...booking, aceite_termos: false }).success).toBe(false); });
  it('rejects an invalid CPF', () => { expect(bookingSchema.safeParse({ ...booking, hospede: { ...booking.hospede, cpf: '111.111.111-11' } }).success).toBe(false); });
  it('accepts a valid CPF', () => { expect(validCpf('529.982.247-25')).toBe(true); });
  it('rejects uploads that are not images or PDF by content', () => { expect(sniffUpload(new TextEncoder().encode('<script>'))).toBeNull(); expect(sniffUpload(new TextEncoder().encode('%PDF-1.7'))?.type).toBe('application/pdf'); });
  it('sends CallMeBot notifications through its text parameter', () => { expect(new URL(notificationRequest('https://api.callmebot.com/whatsapp.php?phone=55&apikey=x', 'Olá', {})!.url).searchParams.get('text')).toBe('Olá'); });
  it('refuses non-HTTPS notification webhooks', () => { expect(notificationRequest('http://example.com/hook', 'x', {})).toBeNull(); });
});
