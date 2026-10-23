import { describe, expect, it } from 'vitest';
import { bookingSchema, petCounts } from '@/lib/public-api/site-compat';
import { headers, issueMessage } from '@/lib/public-api/http.server';

const room = '11111111-1111-4111-8111-111111111111';
// Exact shape sent by the published public site (main.dc7881d1.js).
const sitePayload = {
  origem: 'site_publico', acomodacao_id: room, acomodacao_nome: 'Suíte', checkin: '2026-11-03', checkout: '2026-11-05',
  hospede: { nome: 'Maria Teste', cpf: 'AB123456', email: 'maria@example.com', telefone: '(13) 99999-9999', data_nascimento: '1990-05-01', endereco: '', motivo_viagem: 'Lazer', transporte: 'Carro' },
  adultos: 2, criancas_0_3: 0, criancas_4_10: 1,
  pets: [{ tipo: 'cão', raca: 'Poodle', porte: 'small' }, { tipo: 'cão', raca: 'Labrador', porte: 'large' }, { tipo: 'gato', raca: 'SRD', porte: 'medium' }],
  cafe_da_manha: false, valor_com_cafe: null, desconto_sem_cafe: 0, valor_total: null, horario_chegada: '15:30', observacoes: '',
  comprovante_url: null, aceite_termos: true, dados_completos: { anything: true },
};

describe('POST /api/reservas payload from the public site', () => {
  it('accepts the exact payload the site sends, including null amounts and receipt', () => {
    expect(bookingSchema.safeParse(sitePayload).success).toBe(true);
  });
  it('maps English pet sizes to the panel sizes', () => {
    const body = bookingSchema.parse(sitePayload);
    expect(petCounts(body.pets)).toEqual({ pets_pequenos: 1, pets_medios: 1, pets_grandes: 1 });
  });
  it('accepts ISO timestamps for check-in and check-out', () => {
    const body = bookingSchema.parse({ ...sitePayload, checkin: '2026-11-03T00:00:00.000Z', checkout: '2026-11-05T12:00:00-03:00' });
    expect([body.checkin, body.checkout]).toEqual(['2026-11-03', '2026-11-05']);
  });
  it('accepts a passport number in the document field', () => {
    expect(bookingSchema.parse(sitePayload).hospede.cpf).toBe('AB123456');
  });
  it('still rejects a CPF-shaped number that is not a valid CPF', () => {
    expect(bookingSchema.safeParse({ ...sitePayload, hospede: { ...sitePayload.hospede, cpf: '111.111.111-11' } }).success).toBe(false);
  });
  it('keeps the breakfast choice as a boolean', () => {
    expect(bookingSchema.parse({ ...sitePayload, cafe_da_manha: 'false' }).cafe_da_manha).toBe(false);
  });
  it('still requires accepted terms', () => {
    expect(bookingSchema.safeParse({ ...sitePayload, aceite_termos: false }).success).toBe(false);
  });
  it('names the field when a phone is invalid', () => {
    const r = bookingSchema.safeParse({ ...sitePayload, hospede: { ...sitePayload.hospede, telefone: '123' } });
    expect(r.success ? '' : issueMessage(r.error)).toBe('Telefone inválido: informe DDD e número.');
  });
});

describe('CORS for the public site', () => {
  it('allows any requested header for the site origin', () => {
    const h = headers(new Request('https://admin.pousadavaledosol2024.com.br/api/reservas', { method: 'OPTIONS', headers: { origin: 'https://www.pousadavaledosol2024.com.br', 'access-control-request-headers': 'content-type,x-custom' } }));
    expect(h.get('Access-Control-Allow-Headers')).toBe('content-type,x-custom');
    expect(h.get('Access-Control-Allow-Methods')).toBe('GET, POST, OPTIONS');
  });
  it('uses the wildcard when no header list is requested', () => {
    const h = headers(new Request('https://admin.pousadavaledosol2024.com.br/api/reservas', { headers: { origin: 'https://pousadavaledosol2024.com.br' } }));
    expect(h.get('Access-Control-Allow-Headers')).toBe('*');
  });
});
