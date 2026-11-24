import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { saveBookingGuestSnapshot } from '@/lib/public-api/booking-guest.server';
import { bookingSchema } from '@/lib/public-api/site-compat';

const guest = bookingSchema.parse({ acomodacao_id: '11111111-1111-4111-8111-111111111111', checkin: '2027-01-01', checkout: '2027-01-03', adultos: 1, aceite_termos: true, hospede: { nome: 'Submitted name', cpf: '52998224725', telefone: '35999990000', email: 'known@example.com', data_nascimento: '1990-01-01', endereco: 'Submitted address' } }).hospede;
function database(failRead = false, failWrite = false) {
  const tables: string[] = [], filters: [string, unknown][] = [], writes: Record<string, unknown>[] = [];
  const db = { from: (table: string) => {
    tables.push(table);
    if (table !== 'reservation_guests') throw Error('Shared guest access is forbidden.');
    const q = {
      select: () => q, eq: (column: string, value: unknown) => { filters.push([column, value]); return q; },
      single: async () => ({ data: failRead ? null : { id: 'link', fnrh_snapshot: { full_name: 'Before', fnrh_data: { previous: { city: 'São Paulo' } } } }, error: failRead ? { message: 'not found' } : null }),
      update: (value: Record<string, unknown>) => { writes.push(value); return q; },
      then: (resolve: (value: unknown) => void) => resolve({ error: failWrite ? { message: 'blocked' } : null }),
    }; return q;
  } } as unknown as SupabaseClient<Database>;
  return { db, tables, filters, writes };
}
describe('public booking identity isolation', () => {
  it('a known email never authorizes rewriting the shared guest identity', async () => {
    const c = database();
    await saveBookingGuestSnapshot(c.db, 'account', 'reservation', guest);
    expect(c.tables).toEqual(['reservation_guests', 'reservation_guests']);
    expect(c.writes[0]?.['fnrh_snapshot']).toMatchObject({ full_name: 'Submitted name', birth_date: '1990-01-01', address: 'Submitted address', fnrh_data: { previous: { city: 'São Paulo' } } });
    expect(c.filters.filter(([key]) => key === 'reservation_id')).toEqual([['reservation_id', 'reservation'], ['reservation_id', 'reservation']]);
    expect(c.filters.filter(([key]) => key === 'user_id')).toEqual([['user_id', 'account'], ['user_id', 'account']]);
  });
  it('a missing authorized reservation link prevents all writes', async () => { const c = database(true); await expect(saveBookingGuestSnapshot(c.db, 'account', 'other-reservation', guest)).rejects.toThrow(); expect(c.writes).toHaveLength(0); });
  it('a failed snapshot write is reported rather than treated as saved', async () => { const c = database(false, true); await expect(saveBookingGuestSnapshot(c.db, 'account', 'reservation', guest)).rejects.toThrow(); });
});