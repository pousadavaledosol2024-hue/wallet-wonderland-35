import { PUBLIC_ACCOUNT } from "@/lib/public-api/site.server";
import { parseChangeLog } from "@/lib/menu-order-changes";
import { notifyOrderPush } from "@/lib/push.server";
import type { OrderPushKind } from "@/lib/push-notifications";

/** Push de alteração/cancelamento pelo hóspede; falha de push nunca quebra a ação. */
async function notifyGuestOrderChange(token: string, kind: OrderPushKind) {
  try {
    const order = await loadGuestOrder(token);
    if (!order) return;
    await notifyOrderPush({ kind, number: order.number, customerName: order.customerName, total: order.total, place: order.place });
  } catch {
    // notifyOrderPush já registra a falha; aqui só não propagar.
  }
}

async function admin() { return (await import("@/integrations/supabase/client.server")).supabaseAdmin; }

/** Messages raised by our own order RPCs are written for guests; anything else stays generic. */
export function guestError(error: { code?: string; message?: string } | null, fallback: string) {
  if (error?.code === "P0001" && error.message) return error.message;
  if (error) console.error("menu order", error.code, error.message);
  return fallback;
}

export async function loadGuestOrder(token: string) {
  const db = await admin();
  const { data, error } = await db.from("orders")
    .select("number, customer_name, table_label, status, kitchen_status, total, order_notes, opened_at, cancelled_at, cancel_reason, cancelled_by, change_log, order_items(id, product_id, product_name, quantity, unit_price, total, created_at)")
    .eq("guest_token", token).eq("origin", "cardapio").eq("user_id", PUBLIC_ACCOUNT).maybeSingle();
  if (error) throw Error("Não foi possível consultar o pedido agora.");
  if (!data) return null;
  const items = [...(data.order_items ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
  return {
    number: data.number, customerName: data.customer_name ?? "", place: data.table_label ?? "Balcão",
    status: data.status, kitchenStatus: data.kitchen_status, total: Number(data.total), notes: data.order_notes ?? "",
    openedAt: data.opened_at, cancelledAt: data.cancelled_at, cancelReason: data.cancel_reason, cancelledBy: data.cancelled_by,
    history: parseChangeLog(data.change_log),
    items: items.map(i => ({ id: i.id, product_id: i.product_id, product_name: i.product_name, quantity: Number(i.quantity), unit_price: Number(i.unit_price), total: Number(i.total ?? 0) })),
  };
}

export async function guestMenuProductIds() {
  const db = await admin();
  const { data, error } = await db.from("products").select("id").eq("user_id", PUBLIC_ACCOUNT).eq("active", true).eq("on_menu", true);
  if (error) throw Error("Cardápio indisponível no momento.");
  return new Set(data.map(p => p.id));
}

export async function guestChange(token: string, items: ({ item_id: string; quantity: number } | { product_id: string; quantity: number })[], notes: string) {
  const menu = await guestMenuProductIds();
  if (items.some(i => "product_id" in i && !menu.has(i.product_id))) return { error: "Um dos itens não está mais disponível." };
  const db = await admin();
  const { error } = await db.rpc("guest_change_order", { _token: token, _items: items, _notes: notes });
  if (!error) await notifyGuestOrderChange(token, "alterado");
  return error ? { error: guestError(error, "Não foi possível alterar o pedido.") } : { error: null };
}

export async function guestCancel(token: string) {
  const db = await admin();
  const { error } = await db.rpc("guest_cancel_order", { _token: token });
  if (!error) await notifyGuestOrderChange(token, "cancelado");
  return error ? { error: guestError(error, "Não foi possível cancelar o pedido.") } : { error: null };
}
