import { describe, it, expect } from "vitest";
import {
  billDisplayStatus,
  billTotals,
  billsToCsv,
  buildSettlementTransaction,
  canCancelBill,
  canEditBill,
  canSettleBill,
  reopenBillPayload,
  type FinancialBill,
} from "@/lib/financial-bills";

const TODAY = "2026-12-09";

function bill(overrides: Partial<FinancialBill> = {}): FinancialBill {
  return {
    id: "bill-1",
    user_id: "user-1",
    kind: "pagar",
    category: "Energia/Água",
    description: "Conta de luz — dezembro",
    counterparty: "Elektro",
    amount: 250,
    due_date: "2026-12-10",
    status: "a_vencer",
    paid_at: null,
    paid_amount: null,
    payment_method: null,
    business_unit: "geral",
    notes: "",
    transaction_id: null,
    created_at: "2026-12-09T00:00:00Z",
    updated_at: "2026-12-09T00:00:00Z",
    ...overrides,
  } as FinancialBill;
}

describe("Contas a pagar e a receber", () => {
  it("vencido é derivado da data, nunca guardado", () => {
    expect(billDisplayStatus(bill({ due_date: "2026-12-10" }), TODAY)).toBe("a_vencer");
    expect(billDisplayStatus(bill({ due_date: "2026-12-08" }), TODAY)).toBe("vencido");
    expect(billDisplayStatus(bill({ due_date: "2026-12-09" }), TODAY)).toBe("a_vencer");
    expect(billDisplayStatus(bill({ status: "pago", due_date: "2026-12-01" }), TODAY)).toBe("pago");
    expect(billDisplayStatus(bill({ status: "cancelado", due_date: "2026-12-01" }), TODAY)).toBe(
      "cancelado",
    );
  });

  it("só baixa conta aberta e sem lançamento", () => {
    expect(canSettleBill(bill(), TODAY)).toBe(true);
    expect(canSettleBill(bill({ due_date: "2026-12-01" }), TODAY)).toBe(true); // vencida baixa
    expect(canSettleBill(bill({ status: "pago", transaction_id: "tx-1" }), TODAY)).toBe(false);
    expect(canSettleBill(bill({ transaction_id: "tx-1" }), TODAY)).toBe(false);
    expect(canSettleBill(bill({ status: "cancelado" }), TODAY)).toBe(false);
  });

  it("conta paga não edita nem cancela", () => {
    const paid = bill({ status: "pago", transaction_id: "tx-1" });
    expect(canEditBill(paid)).toBe(false);
    expect(canCancelBill(paid)).toBe(false);
    expect(canEditBill(bill())).toBe(true);
    expect(canCancelBill(bill())).toBe(true);
    expect(canCancelBill(bill({ status: "cancelado" }))).toBe(false);
  });

  it("baixa cria lançamento pago do mesmo valor e categoria, sem vínculo com o Caixa", () => {
    const payload = buildSettlementTransaction(bill(), {
      paidAt: "2026-12-09",
      paymentMethod: "Pix",
      userId: "user-1",
    });
    expect(payload).toMatchObject({
      type: "despesa",
      category: "Energia/Água",
      amount: 250,
      due_date: "2026-12-09",
      status: "pago",
      payment_method: "Pix",
      cash_register_id: null,
    });
    expect(payload.description).toContain("Baixa de conta");
    const receber = buildSettlementTransaction(bill({ kind: "receber", category: "Hospedagem" }), {
      paidAt: "2026-12-09",
      paymentMethod: null,
      userId: "user-1",
    });
    expect(receber.type).toBe("receita");
  });

  it("estorno da baixa reabre a conta", () => {
    expect(reopenBillPayload()).toEqual({
      status: "a_vencer",
      paid_at: null,
      paid_amount: null,
      transaction_id: null,
      payment_method: null,
    });
  });

  it("totais por situação, com vencido separado", () => {
    const totals = billTotals(
      [
        bill({ amount: 100, due_date: "2026-12-10" }),
        bill({ amount: 50, due_date: "2026-12-01" }),
        bill({ amount: 200, kind: "receber", category: "Hospedagem", due_date: "2026-12-20" }),
        bill({
          amount: 30,
          kind: "receber",
          category: "Hospedagem",
          status: "pago",
          transaction_id: "tx-9",
        }),
      ],
      TODAY,
    );
    expect(totals).toEqual({
      aPagar: 100,
      aReceber: 200,
      vencidoPagar: 50,
      vencidoReceber: 0,
      pagoPagar: 0,
      pagoReceber: 30,
    });
  });

  it("CSV ordenado por vencimento, com situação derivada", () => {
    const csv = billsToCsv(
      [
        bill({ due_date: "2026-12-10", description: "Depois" }),
        bill({ due_date: "2026-12-01", description: "Antes" }),
      ],
      TODAY,
    );
    const lines = csv.replace("\uFEFF", "").split("\r\n");
    expect(lines[0]).toBe(
      "Vencimento;Descrição;Credor/Devedor;Categoria;Valor (R$);Situação;Setor",
    );
    expect(lines[1]).toContain("01/12/2026;Antes;Elektro;Energia/Água;250,00;Vencido;geral");
    expect(lines[2]).toContain("10/12/2026;Depois");
  });
});
