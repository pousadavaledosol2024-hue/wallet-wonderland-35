import { beforeEach, describe, expect, it, vi } from 'vitest';
type Handler = (args: { request: Request }) => Promise<Response>;
const f = vi.hoisted(() => ({ post: null as Handler | null, tables: [] as string[], writes: [] as Record<string, unknown>[] }));
const product = '11111111-1111-4111-8111-111111111111';
const room = '22222222-2222-4222-8222-222222222222';
vi.mock('@tanstack/react-router', () => ({ createFileRoute: () => (options: { server: { handlers: { POST: Handler } } }) => { f.post = options.server.handlers.POST; return {}; } }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { from: (table: string) => {
  f.tables.push(table);
  if (table === 'reservations') throw Error('Public orders cannot choose a guest stay.');
  const q = {
    select: () => q, eq: () => q, in: () => q, order: () => q,
    insert: (values: Record<string, unknown>) => { if (table === 'orders') f.writes.push(values); return q; },
    single: async () => ({ data: { id: 'order', number: 42 }, error: null }),
    then: (resolve: (v: unknown) => void) => resolve({ data: table === 'products' ? [{ id: product, name: 'Test item', price: 15 }] : table === 'rooms' ? [{ id: room, name: 'Test suite' }] : null, error: null }),
  }; return q;
} } }));
import '@/routes/api/cardapio';
async function post(extra: Record<string, unknown> = {}) {
  if (!f.post) throw Error('Missing order handler');
  return f.post({ request: new Request('http://localhost:8080/api/cardapio', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome: 'Public caller', quarto_id: room, itens: [{ id: product, quantidade: 2 }], registrar: true, ...extra }) }) });
}
describe('public room order approval', () => {
  beforeEach(() => { f.tables.length = 0; f.writes.length = 0; });
  it('a known room only becomes a delivery request, never a stay charge', async () => {
    const res = await post({ reservation_id: '33333333-3333-4333-8333-333333333333' });
    expect(res.status).toBe(200);
    expect(f.writes[0]).toMatchObject({ requested_room_id: room, reservation_id: null, status: 'aberta' });
    expect(f.tables).not.toContain('reservations');
    expect((await res.json() as { total: number }).total).toBe(30);
  });
  it('pricing without registration does not write any order', async () => { const res = await post({ registrar: false }); expect(res.status).toBe(200); expect(f.writes).toHaveLength(0); });
  it('an unknown room cannot register an order', async () => { const res = await post({ quarto_id: '44444444-4444-4444-8444-444444444444' }); expect(res.status).toBe(400); expect(f.writes).toHaveLength(0); });
});