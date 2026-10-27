import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { ApiError, respond, preflight, readBody, today } from '@/lib/public-api/http.server';
import { PUBLIC_ACCOUNT } from '@/lib/public-api/site.server';
import { menuCategories, priceOrder, POUSADA_WHATSAPP } from '@/lib/night-menu';

async function admin() { return (await import('@/integrations/supabase/client.server')).supabaseAdmin; }
async function loadMenu() {
  const db = await admin();
  const [p, r] = await Promise.all([
    db.from('products').select('id, name, description, category, price').eq('user_id', PUBLIC_ACCOUNT).eq('active', true).eq('on_menu', true).in('category', [...menuCategories]).order('name'),
    db.from('rooms').select('id, name').eq('user_id', PUBLIC_ACCOUNT).order('name'),
  ]);
  if (p.error || r.error) throw new ApiError(503, 'Cardápio indisponível.');
  return { products: p.data, rooms: r.data };
}
const orderSchema = z.object({
  nome: z.string().trim().min(2, 'Informe seu nome.').max(120),
  quarto_id: z.string().uuid().nullable().optional(),
  local: z.string().trim().max(60).optional().default(''),
  itens: z.array(z.object({ id: z.string().uuid(), quantidade: z.number().int().min(1).max(50) })).min(1, 'Escolha ao menos um item.').max(40),
  observacoes: z.string().trim().max(400).optional().default(''),
  registrar: z.boolean().default(false),
});

export const Route = createFileRoute('/api/cardapio')({ server: { handlers: {
  OPTIONS: ({ request }) => preflight(request),
  GET: ({ request }) => respond(request, async () => {
    const { products, rooms } = await loadMenu();
    return { whatsapp: POUSADA_WHATSAPP, categorias: menuCategories, quartos: rooms.map(r => ({ id: r.id, nome: r.name })), itens: products.map(p => ({ id: p.id, nome: p.name, descricao: p.description, categoria: p.category, preco: Number(p.price) })) };
  }),
  // Prices the order on the server; with registrar=true the order is also sent to the panel.
  POST: ({ request }) => respond(request, async () => {
    const body = orderSchema.parse(await readBody(request));
    const { products, rooms } = await loadMenu();
    let priced;
    try { priced = priceOrder(products.map(p => ({ id: p.id, name: p.name, price: Number(p.price) })), body.itens.map(i => ({ id: i.id, quantity: i.quantidade }))); }
    catch (e) { throw new ApiError(400, e instanceof Error ? e.message : 'Pedido inválido.'); }
    const room = body.quarto_id ? rooms.find(r => r.id === body.quarto_id) : undefined;
    if (body.quarto_id && !room) throw new ApiError(400, 'Quarto inválido.');
    const place = room?.name ?? (body.local || 'Balcão');
    const resumo = { local: place, itens: priced.lines.map(l => ({ id: l.id, nome: l.name, quantidade: l.quantity, preco: l.unitPrice, total: l.total })), total: priced.total };
    if (!body.registrar) return resumo;
    const db = await admin();
    // Orders from an occupied room go to that stay's bill, settled at check-out.
    let reservation: string | null = null;
    if (room) {
      const d = today();
      const { data } = await db.from('reservations').select('id').eq('user_id', PUBLIC_ACCOUNT).eq('room_id', room.id).eq('status', 'hospedado').lte('check_in', d).gte('check_out', d).limit(1).maybeSingle();
      reservation = data?.id ?? null;
    }
    const { data: order, error } = await db.from('orders').insert({ user_id: PUBLIC_ACCOUNT, customer_name: body.nome, table_label: place, reservation_id: reservation, status: 'aberta', kitchen_status: 'pendente', origin: 'cardapio', order_notes: body.observacoes || null }).select('id, number').single();
    if (error || !order) throw new ApiError(503, 'Não foi possível registrar o pedido.');
    const { error: itemsError } = await db.from('order_items').insert(priced.lines.map(l => ({ user_id: PUBLIC_ACCOUNT, order_id: order.id, product_id: l.id, product_name: l.name, quantity: l.quantity, unit_price: l.unitPrice })));
    if (itemsError) { await db.from('orders').delete().eq('id', order.id); throw new ApiError(503, 'Não foi possível registrar o pedido.'); }
    return { ...resumo, id: order.id, numero: order.number, status: 'pendente' };
  }),
} } });
