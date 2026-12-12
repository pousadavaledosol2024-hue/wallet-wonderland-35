import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { ApiError, respond, preflight, readBody } from '@/lib/public-api/http.server';
import { PUBLIC_ACCOUNT } from '@/lib/public-api/site.server';
import { publishedMenuCategories, priceOrder, POUSADA_WHATSAPP } from '@/lib/night-menu';
import { notifyOrderPush } from '@/lib/push.server';

async function admin() { return (await import('@/integrations/supabase/client.server')).supabaseAdmin; }
async function loadMenu() {
  const db = await admin();
  const [p, r] = await Promise.all([
    db.from('products').select('id, name, description, category, price').eq('user_id', PUBLIC_ACCOUNT).eq('active', true).eq('on_menu', true).order('name'),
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
    return { whatsapp: POUSADA_WHATSAPP, categorias: publishedMenuCategories(products), quartos: rooms.map(r => ({ id: r.id, nome: r.name })), itens: products.map(p => ({ id: p.id, nome: p.name, descricao: p.description, categoria: p.category, preco: Number(p.price) })) };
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
    // A public room identifier is a delivery request, never authority to bill a stay.
    const { data: order, error } = await db.from('orders').insert({ user_id: PUBLIC_ACCOUNT, customer_name: body.nome, table_label: place, requested_room_id: room?.id ?? null, reservation_id: null, status: 'aberta', kitchen_status: 'pendente', origin: 'cardapio', order_notes: body.observacoes || null }).select('id, number, guest_token').single();
    if (error || !order) throw new ApiError(503, 'Não foi possível registrar o pedido.');
    const { error: itemsError } = await db.from('order_items').insert(priced.lines.map(l => ({ user_id: PUBLIC_ACCOUNT, order_id: order.id, product_id: l.id, product_name: l.name, quantity: l.quantity, unit_price: l.unitPrice })));
    if (itemsError) { await db.from('orders').delete().eq('id', order.id); throw new ApiError(503, 'Não foi possível registrar o pedido.'); }
    // Push para os aparelhos do operador; falha de push nunca quebra o pedido.
    await notifyOrderPush({ kind: 'novo', number: order.number, customerName: body.nome, total: priced.total, place });
    // The tracking token lets the guest follow, change or cancel this order before the kitchen starts.
    return { ...resumo, id: order.id, numero: order.number, status: 'pendente', token: order.guest_token, acompanhar: `/cardapio/pedido/${order.guest_token}` };
  }),
} } });
