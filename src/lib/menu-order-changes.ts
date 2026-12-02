/** Browser-safe rules for changing and cancelling menu/kitchen orders. The database RPCs enforce the same rules. */
export type OrderState = { status: string; kitchen_status: string | null };

export const CANCEL_REASONS = ["Item em falta", "Solicitado pelo hóspede", "Pedido duplicado", "Erro no pedido"] as const;
export const GUEST_BLOCKED_MESSAGE = "Seu pedido já entrou em preparo. Para alterar ou cancelar, fale com a recepção ou a cozinha.";

/** The guest may change or cancel only while the kitchen has not started (status inicial "Pendente"). */
export function guestCanChange(o: OrderState) {
  return o.status === "aberta" && o.kitchen_status === "pendente";
}

/** Staff may change or cancel any time until the order is paid at the till, closed at check-out or cancelled. */
export function staffChangeBlock(o: OrderState): string | null {
  if (o.status === "cancelada") return "Pedido cancelado.";
  if (o.status !== "aberta") return "Já recebido no caixa ou fechado no check-out — use a correção do caixa.";
  return null;
}

export type DraftLine = { itemId?: string; productId: string | null; name: string; unitPrice: number; quantity: number };
type ItemRow = { id: string; product_id: string | null; product_name: string; unit_price: number | string; quantity: number | string };

export function draftFromItems(items: ItemRow[]): DraftLine[] {
  return items.map(i => ({ itemId: i.id, productId: i.product_id, name: i.product_name, unitPrice: Number(i.unit_price), quantity: Number(i.quantity) }));
}

/** Adds one unit, reusing an existing line of the same product so the order keeps one line per item. */
export function addToDraft(draft: DraftLine[], product: { id: string; name: string; price: number }): DraftLine[] {
  const idx = draft.findIndex(l => l.productId === product.id);
  if (idx >= 0) return draft.map((l, i) => i === idx ? { ...l, quantity: Math.min(50, l.quantity + 1) } : l);
  return [...draft, { productId: product.id, name: product.name, unitPrice: product.price, quantity: 1 }];
}

export function setDraftQuantity(draft: DraftLine[], index: number, quantity: number): DraftLine[] {
  return draft.map((l, i) => i === index ? { ...l, quantity: Math.max(0, Math.min(50, Math.trunc(quantity))) } : l);
}

const round = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
export const draftTotal = (draft: DraftLine[]) => round(draft.reduce((s, l) => s + l.unitPrice * l.quantity, 0));

/** Payload for the change RPC: lines at zero are removed; an empty order must be cancelled instead. */
export function changePayload(draft: DraftLine[]) {
  const kept = draft.filter(l => l.quantity > 0);
  if (!kept.length) throw Error("O pedido precisa ter ao menos um item. Para desistir de tudo, cancele o pedido.");
  return kept.map(l => l.itemId ? { item_id: l.itemId, quantity: l.quantity } : { product_id: l.productId as string, quantity: l.quantity });
}

export type ChangeLine = { name: string; quantity: number };
export type ChangeEntry = {
  at: string; kind: "alterado" | "cancelado"; by: "hospede" | "equipe"; reason: string | null;
  before: ChangeLine[]; after: ChangeLine[]; totalBefore: number; totalAfter: number; notesChanged: boolean;
};

const lines = (v: unknown): ChangeLine[] => Array.isArray(v)
  ? v.flatMap(x => x && typeof x === "object" && typeof (x as Record<string, unknown>)["name"] === "string"
    ? [{ name: (x as Record<string, unknown>)["name"] as string, quantity: Number((x as Record<string, unknown>)["quantity"]) }] : [])
  : [];

/** Reads the stored change log into plain entries (omits who exactly made the change). */
export function parseChangeLog(raw: unknown): ChangeEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap(e => {
    if (!e || typeof e !== "object") return [];
    const r = e as Record<string, unknown>;
    if (r["kind"] !== "alterado" && r["kind"] !== "cancelado") return [];
    return [{
      at: String(r["at"] ?? ""), kind: r["kind"], by: r["by"] === "hospede" ? "hospede" : "equipe",
      reason: typeof r["reason"] === "string" ? r["reason"] : null,
      before: lines(r["before"]), after: lines(r["after"]),
      totalBefore: Number(r["total_before"] ?? 0), totalAfter: Number(r["total_after"] ?? 0),
      notesChanged: r["kind"] === "alterado" && (r["notes_before"] ?? null) !== (r["notes_after"] ?? null),
    }];
  });
}

/** Human-readable summary of one change: "X-Burguer: 2 → 1", "Suco removido", "Água adicionado (2)". */
export function describeChange(e: ChangeEntry): string[] {
  if (e.kind === "cancelado") return [`Pedido cancelado${e.reason ? ` — ${e.reason}` : ""}`];
  const sum = (ls: ChangeLine[]) => ls.reduce((m, l) => m.set(l.name, (m.get(l.name) ?? 0) + l.quantity), new Map<string, number>());
  const b = sum(e.before), a = sum(e.after), out: string[] = [];
  for (const [name, q] of b) {
    const n = a.get(name);
    if (n === undefined) out.push(`${name} removido`);
    else if (n !== q) out.push(`${name}: ${q} → ${n}`);
  }
  for (const [name, n] of a) if (!b.has(name)) out.push(`${name} adicionado (${n})`);
  if (e.notesChanged) out.push("Observações alteradas");
  return out;
}

export const changeAuthor = (e: ChangeEntry) => e.by === "hospede" ? "pelo hóspede" : "pela pousada";
