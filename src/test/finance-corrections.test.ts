import { describe, it, expect } from "vitest";
import {
  buildReversal,
  canReverseTransaction,
  findReversal,
  isMissingFunctionError,
  isReversalRow,
  reversalDescription,
  reversalReason,
  type Transaction,
} from "@/lib/finance-corrections";

function tx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: "11111111-2222-3333-4444-555555555555",
    user_id: "user-1",
    type: "receita",
    category: "Hospedagem",
    description: "Reserva suíte — fim de semana",
    amount: 250,
    due_date: "2026-12-12",
    status: "pago",
    payment_method: "Pix",
    business_unit: "pousada",
    cash_register_id: null,
    order_id: "order-1",
    reservation_id: null,
    created_at: "2026-12-12T00:00:00Z",
    updated_at: "2026-12-12T00:00:00Z",
    ...overrides,
  } as Transaction;
}

describe("Estorno no Financeiro", () => {
  it("buildReversal inverte o tipo e preserva valor, data, categoria, setor e situação", () => {
    const original = tx();
    const reversal = buildReversal(original, "Valor lançado em duplicidade", "user-2");
    expect(reversal.type).toBe("despesa");
    expect(reversal.amount).toBe(250);
    expect(reversal.due_date).toBe("2026-12-12");
    expect(reversal.category).toBe("Hospedagem");
    expect(reversal.business_unit).toBe("pousada");
    expect(reversal.status).toBe("pago");
    expect(reversal.user_id).toBe("user-2");
    expect(reversal.description).toContain("Valor lançado em duplicidade");
    expect(reversal.description).toContain("11111111");
  });
  it("reversalDescription referencia o original e o motivo", () => {
    expect(reversalDescription(tx(), "Erro de digitação")).toBe(
      "Estorno — Reserva suíte — fim de semana (orig. 11111111) · Motivo: Erro de digitação",
    );
  });
  it("isReversalRow identifica linhas de estorno", () => {
    expect(isReversalRow(tx())).toBe(false);
    expect(isReversalRow(tx({ description: "Estorno — algo" }))).toBe(true);
  });
  it("findReversal acha o estorno e não confunde com outro lançamento de mesmo valor", () => {
    const original = tx();
    const reversal = {
      ...tx({
        id: "99999999-0000-0000-0000-000000000000",
        type: "despesa",
        description: reversalDescription(original, "Duplicidade"),
      }),
    };
    const other = tx({
      id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      type: "despesa",
      description: "Despesa qualquer",
    });
    expect(findReversal([other, reversal], original)).toBe(reversal);
    expect(findReversal([other], original)).toBeUndefined();
  });
  it("canReverseTransaction bloqueia caixa-vinculado, estorno, não conciliado e duplo estorno", () => {
    const original = tx();
    expect(canReverseTransaction(original, [])).toBe(true);
    expect(canReverseTransaction(tx({ cash_register_id: "reg-1", order_id: null }), [])).toBe(
      false,
    );
    expect(
      canReverseTransaction(tx({ description: "Estorno — algo", order_id: "order-1" }), []),
    ).toBe(false);
    expect(canReverseTransaction(tx({ order_id: null, reservation_id: null }), [])).toBe(false);
    const reversal = tx({
      id: "99999999-0000-0000-0000-000000000000",
      type: "despesa",
      description: reversalDescription(original, "Duplicidade"),
    });
    expect(canReverseTransaction(original, [reversal])).toBe(false);
  });
  it("reversalReason rejeita motivo vazio", () => {
    expect(reversalReason.safeParse("   ").success).toBe(false);
    expect(reversalReason.parse("Correção de valor")).toBe("Correção de valor");
  });
  it("isMissingFunctionError só identifica ausência da RPC, não erro de regra", () => {
    expect(isMissingFunctionError({ code: "PGRST202", message: "Could not find the function" })).toBe(true);
    expect(
      isMissingFunctionError({
        message: "Could not find the function public.reverse_transaction(uuid, text) in the schema cache",
      }),
    ).toBe(true);
    expect(isMissingFunctionError({ code: "PGRST116", message: "Lançamento já estornado" })).toBe(false);
    expect(isMissingFunctionError({ message: "Lançamento já estornado" })).toBe(false);
    expect(isMissingFunctionError(null)).toBe(false);
    expect(isMissingFunctionError("erro qualquer")).toBe(false);
  });
});
