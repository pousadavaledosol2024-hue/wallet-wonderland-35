import { describe, it, expect } from "vitest";
import { buildDre, dreToCsv } from "@/lib/dre";
import type { Transaction } from "@/lib/finance-corrections";

function tx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: "11111111-2222-3333-4444-555555555555",
    user_id: "user-1",
    type: "receita",
    category: "Hospedagem",
    description: "Pagamento da reserva — Ana",
    amount: 100,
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

describe("DRE por caixa", () => {
  it("receita bruta por categoria, resultado e linhas de apoio", () => {
    const dre = buildDre([
      tx({ amount: 300, category: "Hospedagem" }),
      tx({ amount: 100, category: "Alimentação" }),
      tx({ amount: 50, category: "Energia/Água", type: "despesa" }),
      tx({ amount: 20, category: "Fornecedores", type: "despesa" }),
    ]);
    expect(dre.receitaBrutaTotal).toBe(400);
    expect(dre.receitaBruta).toEqual([
      { label: "Hospedagem", value: 300 },
      { label: "Alimentação", value: 100 },
    ]);
    expect(dre.receitaLiquida).toBe(400);
    expect(dre.despesasBrutasTotal).toBe(70);
    expect(dre.resultado).toBe(330);
    expect(dre.recebido).toBe(400);
    expect(dre.pago).toBe(70);
    expect(dre.aReceber).toBe(0);
    expect(dre.aPagar).toBe(0);
  });

  it("estornos destacados à parte e resultado igual a Recebido − Pago", () => {
    const dre = buildDre([
      tx({ amount: 300, category: "Hospedagem" }),
      // Estorno de receita: despesa com o mesmo valor.
      tx({
        id: "22222222-2222-3333-4444-555555555555",
        amount: 300,
        type: "despesa",
        category: "Hospedagem",
        description: "Estorno — Pagamento da reserva — Ana (orig. 11111111) · Motivo: erro",
      }),
      // Estorno de despesa: receita com o mesmo valor.
      tx({
        id: "33333333-2222-3333-4444-555555555555",
        amount: 50,
        type: "despesa",
        category: "Manutenção",
      }),
      tx({
        id: "44444444-2222-3333-4444-555555555555",
        amount: 50,
        type: "receita",
        category: "Manutenção",
        description: "Estorno — Manutenção (orig. 33333333) · Motivo: erro",
      }),
    ]);
    expect(dre.receitaBrutaTotal).toBe(300);
    expect(dre.estornosDeReceita).toBe(300);
    expect(dre.receitaLiquida).toBe(0);
    expect(dre.despesasBrutasTotal).toBe(50);
    expect(dre.estornosDeDespesa).toBe(50);
    expect(dre.despesasLiquidas).toBe(0);
    expect(dre.resultado).toBe(0);
    // Recebido (300 + 50) − Pago (300 + 50) = 0.
    expect(dre.recebido - dre.pago).toBe(dre.resultado);
  });

  it("só pago entra no resultado; pendente vai para as linhas de apoio", () => {
    const dre = buildDre([
      tx({ amount: 100, status: "pendente", category: "Hospedagem" }),
      tx({ amount: 40, type: "despesa", status: "pendente", category: "Fornecedores" }),
      tx({ amount: 200 }),
    ]);
    expect(dre.receitaBrutaTotal).toBe(200);
    expect(dre.resultado).toBe(200);
    expect(dre.aReceber).toBe(100);
    expect(dre.aPagar).toBe(40);
  });

  it("repasses OTA como sub-linha e filtro por setor", () => {
    const all = [
      tx({ amount: 500, payment_method: "Repasse Airbnb" }),
      tx({ amount: 100, business_unit: "lanchonete", category: "Alimentação" }),
    ];
    const dre = buildDre(all);
    expect(dre.otaTotal).toBe(500);
    expect(dre.receitaBrutaTotal).toBe(600);
    const lanchonete = buildDre(all, "lanchonete");
    expect(lanchonete.receitaBrutaTotal).toBe(100);
    expect(lanchonete.otaTotal).toBe(0);
    expect(lanchonete.resultado).toBe(100);
  });

  it("CSV com as linhas principais e valores em pt-BR", () => {
    const dre = buildDre([
      tx({ amount: 300 }),
      tx({ amount: 50, type: "despesa", category: "Fornecedores" }),
    ]);
    const csv = dreToCsv(dre, "dezembro de 2026");
    expect(csv).toContain("DRE — dezembro de 2026 · Receita bruta;300,00");
    expect(csv).toContain("(=) Resultado do período;250,00");
    expect(csv).toContain("(−) Despesas;-50,00");
    expect(csv.startsWith("\uFEFF")).toBe(true);
  });
});
