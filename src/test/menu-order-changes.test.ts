import { describe, expect, it } from "vitest";
import { addToDraft, changePayload, describeChange, draftFromItems, draftTotal, guestCanChange, parseChangeLog, setDraftQuantity, staffChangeBlock } from "@/lib/menu-order-changes";

describe("hóspede altera/cancela só antes do preparo", () => {
  it("permite com status inicial Pendente", () => expect(guestCanChange({ status: "aberta", kitchen_status: "pendente" })).toBe(true));
  it.each(["em_preparo", "entregue", "cancelado"])("bloqueia quando a cozinha está em %s", k => expect(guestCanChange({ status: "aberta", kitchen_status: k })).toBe(false));
  it("bloqueia pedido já cancelado ou fechado", () => {
    expect(guestCanChange({ status: "cancelada", kitchen_status: "pendente" })).toBe(false);
    expect(guestCanChange({ status: "fechada", kitchen_status: "pendente" })).toBe(false);
  });
});

describe("cozinha/admin altera ou cancela a qualquer momento", () => {
  it.each(["pendente", "em_preparo", "entregue"])("permite com a cozinha em %s", k => expect(staffChangeBlock({ status: "aberta", kitchen_status: k })).toBeNull());
  it("não reabre pedido recebido no caixa nem cancelado", () => {
    expect(staffChangeBlock({ status: "fechada", kitchen_status: "entregue" })).not.toBeNull();
    expect(staffChangeBlock({ status: "cancelada", kitchen_status: "cancelado" })).not.toBeNull();
  });
});

const items = [
  { id: "i1", product_id: "p1", product_name: "X-Burguer", quantity: "2", unit_price: "25.50" },
  { id: "i2", product_id: "p2", product_name: "Refrigerante", quantity: 1, unit_price: 7 },
];

describe("edição do pedido", () => {
  it("reduzir e remover recalcula o total e envia só as linhas mantidas", () => {
    let d = draftFromItems(items);
    d = setDraftQuantity(d, 0, 1);
    d = setDraftQuantity(d, 1, 0);
    expect(draftTotal(d)).toBe(25.5);
    expect(changePayload(d)).toEqual([{ item_id: "i1", quantity: 1 }]);
  });
  it("incluir produto já no pedido soma na mesma linha; novo produto vira nova linha", () => {
    let d = addToDraft(draftFromItems(items), { id: "p2", name: "Refrigerante", price: 7 });
    expect(d[1]?.quantity).toBe(2);
    d = addToDraft(d, { id: "p3", name: "Suco", price: 9 });
    expect(changePayload(d)).toEqual([{ item_id: "i1", quantity: 2 }, { item_id: "i2", quantity: 2 }, { product_id: "p3", quantity: 1 }]);
    expect(draftTotal(d)).toBe(74);
  });
  it("pedido sem itens deve ser cancelado, não salvo vazio", () => {
    const d = setDraftQuantity(setDraftQuantity(draftFromItems(items), 0, 0), 1, 0);
    expect(() => changePayload(d)).toThrow(/cancele/);
  });
});

describe("histórico", () => {
  const log = parseChangeLog([
    { at: "2026-12-02T00:10:00Z", kind: "alterado", by: "equipe", reason: "Item em falta", actor: "x",
      before: [{ name: "X-Burguer", quantity: 2 }, { name: "Refrigerante", quantity: 1 }], after: [{ name: "X-Burguer", quantity: 1 }, { name: "Suco", quantity: 1 }],
      total_before: 58, total_after: 34.5, notes_before: null, notes_after: "sem cebola" },
    { at: "2026-12-02T00:20:00Z", kind: "cancelado", by: "hospede", reason: "Cancelado pelo hóspede antes do preparo", before: [] },
    { kind: "desconhecido" },
  ]);
  it("descreve alteração e cancelamento", () => {
    expect(log).toHaveLength(2);
    const first = log[0], second = log[1];
    if (!first || !second) throw Error("Missing history entries");
    expect(describeChange(first)).toEqual(["X-Burguer: 2 → 1", "Refrigerante removido", "Suco adicionado (1)", "Observações alteradas"]);
    expect(describeChange(second)).toEqual(["Pedido cancelado — Cancelado pelo hóspede antes do preparo"]);
  });
});
