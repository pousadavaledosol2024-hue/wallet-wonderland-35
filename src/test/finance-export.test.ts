import { describe, it, expect } from "vitest";
import { transactionsToCsv } from "@/lib/finance-export";
import type { Transaction } from "@/lib/finance-corrections";

function tx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: "11111111-2222-3333-4444-555555555555",
    user_id: "user-1",
    type: "receita",
    category: "Hospedagem",
    description: "Pagamento da reserva — Ana",
    amount: 287.9,
    due_date: "2026-12-12",
    status: "pago",
    payment_method: "Pix",
    business_unit: "pousada",
    cash_register_id: null,
    order_id: null,
    reservation_id: "res-1",
    created_at: "2026-12-12T00:00:00Z",
    updated_at: "2026-12-12T00:00:00Z",
    ...overrides,
  } as Transaction;
}

describe("Exportação CSV do Financeiro", () => {
  it("cabeçalho + linha formatada em pt-BR, ordenada por data", () => {
    const csv = transactionsToCsv([
      tx({ due_date: "2026-12-15", description: "Segunda", amount: 100 }),
      tx({ due_date: "2026-12-10", description: "Primeira", amount: 50.5, type: "despesa", status: "pendente", payment_method: null }),
    ]);
    const lines = csv.replace("\uFEFF", "").split("\r\n");
    expect(lines[0]).toBe("Data;Descrição;Categoria;Tipo;Valor (R$);Situação;Pagamento;Setor");
    expect(lines[1]).toBe("10/12/2026;Primeira;Hospedagem;Despesa;50,50;Pendente;;pousada");
    expect(lines[2]).toBe("15/12/2026;Segunda;Hospedagem;Receita;100,00;Pago;Pix;pousada");
  });
  it("escapa ponto e vírgula, aspas e quebra de linha na descrição", () => {
    const csv = transactionsToCsv([tx({ description: 'Taxa; "extra"\nlinha 2' })]);
    expect(csv).toContain('"Taxa; ""extra""\nlinha 2"');
  });
  it("lista vazia exporta só o cabeçalho", () => {
    const csv = transactionsToCsv([]);
    expect(csv.replace("\uFEFF", "").split("\r\n")[0]).toContain("Data;Descrição");
    expect(csv.trim().split("\r\n")).toHaveLength(1);
  });
});
