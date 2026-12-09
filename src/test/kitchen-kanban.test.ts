import { describe, it, expect } from "vitest";
import { isCancelledOrder } from "@/lib/night-menu";

const active = { status: "aberta", kitchen_status: "pendente" };
const cancelledByStatus = { status: "cancelada", kitchen_status: "pendente" };
const cancelledByKitchen = { status: "aberta", kitchen_status: "cancelado" };
const delivered = { status: "finalizada", kitchen_status: "entregue" };

describe("Kanban de pedidos — cancelados fora das colunas ativas", () => {
  it("pedido ativo não é cancelado", () => {
    expect(isCancelledOrder(active)).toBe(false);
    expect(isCancelledOrder(delivered)).toBe(false);
  });
  it("pedido cancelado por status é cancelado mesmo com kitchen_status pendente", () => {
    expect(isCancelledOrder(cancelledByStatus)).toBe(true);
  });
  it("pedido cancelado por kitchen_status é cancelado", () => {
    expect(isCancelledOrder(cancelledByKitchen)).toBe(true);
  });
  it("o filtro de colunas ativas exclui cancelados e mantém ativos", () => {
    const orders = [active, cancelledByStatus, cancelledByKitchen, delivered];
    expect(orders.filter((o) => !isCancelledOrder(o))).toEqual([active, delivered]);
    expect(orders.filter((o) => isCancelledOrder(o))).toEqual([
      cancelledByStatus,
      cancelledByKitchen,
    ]);
  });
});
