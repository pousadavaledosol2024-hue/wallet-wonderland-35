export const menuCategories = ["Lanches", "Porções", "Refeições rápidas", "Bebidas"] as const;
export const POUSADA_WHATSAPP = "5513991999253";
export const kitchenStatus = { pendente: "Pendente", em_preparo: "Em preparo", entregue: "Entregue / Na conta do quarto", cancelado: "Cancelado" } as const;
export type KitchenStatus = keyof typeof kitchenStatus;

/** Um pedido é cancelado por status (caminho normal) ou só por kitchen_status (linha legada/externa). */
export function isCancelledOrder(o: { status: string; kitchen_status?: string | null }): boolean {
  return o.status === "cancelada" || o.kitchen_status === "cancelado";
}

export type MenuItem = { id: string; name: string; price: number };
export type OrderRequest = { id: string; quantity: number };
const money = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

/** Prices an order using only the server's menu; unknown or unavailable items are rejected. */
export function priceOrder(menu: MenuItem[], items: OrderRequest[]) {
  if (!items.length) throw Error("Escolha ao menos um item.");
  const merged = new Map<string, number>();
  for (const i of items) {
    if (!Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 50) throw Error("Quantidade inválida.");
    merged.set(i.id, (merged.get(i.id) ?? 0) + i.quantity);
  }
  const lines = [...merged].map(([id, quantity]) => {
    const item = menu.find((m) => m.id === id);
    if (!item) throw Error("Um dos itens não está mais disponível.");
    return { id, name: item.name, quantity, unitPrice: money(item.price), total: money(item.price * quantity) };
  });
  return { lines, total: money(lines.reduce((s, l) => s + l.total, 0)) };
}

const brl = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
export function orderWhatsappText(name: string, place: string, priced: ReturnType<typeof priceOrder>, notes: string) {
  return [
    "*Pedido – Cardápio Noturno*",
    `Hóspede: ${name}`, `Quarto/local: ${place}`, "",
    ...priced.lines.map((l) => `${l.quantity}x ${l.name} — ${brl(l.total)}`),
    "", `*Total: ${brl(priced.total)}*`, notes ? `Obs.: ${notes}` : "",
  ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n").trim();
}

/** Public grouping is based on explicitly published products, not a fixed whitelist of old categories. */
export function publishedMenuCategories(products: { category: string }[]): string[] {
  const present = new Set(products.map(p => p.category));
  return [...menuCategories.filter(c => present.has(c)), ...[...present].filter(c => !(menuCategories as readonly string[]).includes(c)).sort((a,b) => a.localeCompare(b, "pt-BR"))];
}
