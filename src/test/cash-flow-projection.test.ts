import { describe, it, expect } from "vitest";
import { buildCashFlowProjection, type ProjectionInput } from "@/lib/cash-flow-projection";

function input(overrides: Partial<ProjectionInput> = {}): ProjectionInput {
  return {
    transactions: [],
    bills: [],
    reservations: [],
    orders: [],
    today: "2026-12-09",
    ...overrides,
  };
}

describe("Fluxo de caixa projetado", () => {
  it("saldo inicial é o acumulado pago até ontem", () => {
    const p = buildCashFlowProjection(
      input({
        transactions: [
          { type: "receita", amount: 1000, due_date: "2026-12-08", status: "pago" },
          { type: "despesa", amount: 400, due_date: "2026-12-08", status: "pago" },
          { type: "receita", amount: 999, due_date: "2026-12-09", status: "pago" }, // hoje não entra
          { type: "receita", amount: 999, due_date: "2026-12-08", status: "pendente" }, // pendente não entra
        ],
      }),
    );
    expect(p.openingBalance).toBe(600);
    expect(p.buckets[0].saldo).toBe(600);
    expect(p.finalBalance).toBe(600);
  });

  it("contas entram como confirmadas; vencida entra no primeiro dia", () => {
    const p = buildCashFlowProjection(
      input({
        transactions: [{ type: "receita", amount: 100, due_date: "2026-12-08", status: "pago" }],
        bills: [
          {
            kind: "pagar",
            amount: 80,
            due_date: "2026-12-10",
            status: "a_vencer",
            transaction_id: null,
          },
          {
            kind: "receber",
            amount: 50,
            due_date: "2026-12-01",
            status: "a_vencer",
            transaction_id: null,
          },
          {
            kind: "pagar",
            amount: 999,
            due_date: "2026-12-12",
            status: "pago",
            transaction_id: "tx-1",
          }, // já baixada: fora
          {
            kind: "pagar",
            amount: 999,
            due_date: "2026-12-12",
            status: "cancelado",
            transaction_id: null,
          },
        ],
      }),
    );
    expect(p.buckets[0].entradaConfirmada).toBe(50); // vencida no dia 1
    expect(p.buckets[0].saldo).toBe(150);
    expect(p.buckets[1].saidaConfirmada).toBe(80);
    expect(p.buckets[1].saldo).toBe(70);
    expect(p.totalEntradaConfirmada).toBe(50);
    expect(p.totalSaidaConfirmada).toBe(80);
  });

  it("reservas futuras e comandas abertas entram como previstas, não confirmadas", () => {
    const p = buildCashFlowProjection(
      input({
        reservations: [
          {
            status: "confirmada",
            check_in: "2026-12-12",
            check_out: "2026-12-14",
            total_amount: 500,
            paid_amount: 200,
          },
          {
            status: "cancelada",
            check_in: "2026-12-12",
            check_out: "2026-12-14",
            total_amount: 999,
            paid_amount: 0,
          },
          {
            status: "hospedado",
            check_in: "2026-12-08",
            check_out: "2026-12-10",
            total_amount: 300,
            paid_amount: 300,
          },
        ],
        orders: [
          { status: "aberta", total: 120, amount_received: 20 },
          { status: "fechada", total: 999, amount_received: 0 },
        ],
      }),
    );
    expect(p.buckets[3].entradaPrevista).toBe(300); // reserva no check-in
    expect(p.buckets[0].entradaPrevista).toBe(100); // comanda aberta, hoje
    expect(p.totalEntradaConfirmada).toBe(0);
    expect(p.finalBalance).toBe(400);
  });

  it("90 dias: dia a dia nos 30 primeiros, semana a semana depois", () => {
    const p = buildCashFlowProjection(input({}));
    expect(p.buckets).toHaveLength(30 + 9); // 30 dias + 60 dias em 9 semanas (a última tem 4 dias)
    expect(p.buckets[0].label).toBe("09/12");
    expect(p.buckets[29].label).toBe("07/01");
    expect(p.buckets[30].label).toBe("08/01 – 14/01");
    expect(p.buckets[38].label).toBe("05/03 – 08/03");
    expect(p.buckets[38].end).toBe("2027-03-08");
  });

  it("saldo negativo é sinalizado", () => {
    const p = buildCashFlowProjection(
      input({
        bills: [
          {
            kind: "pagar",
            amount: 100,
            due_date: "2026-12-09",
            status: "a_vencer",
            transaction_id: null,
          },
        ],
      }),
    );
    expect(p.hasNegativeBalance).toBe(true);
    expect(p.buckets[0].saldo).toBe(-100);
    expect(p.finalBalance).toBe(-100);
  });

  it("conta fora do horizonte não entra", () => {
    const p = buildCashFlowProjection(
      input({
        bills: [
          {
            kind: "receber",
            amount: 100,
            due_date: "2027-06-01",
            status: "a_vencer",
            transaction_id: null,
          },
        ],
      }),
    );
    expect(p.totalEntradaConfirmada).toBe(0);
    expect(p.finalBalance).toBe(0);
  });
});
