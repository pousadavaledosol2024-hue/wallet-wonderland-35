import { describe, it, expect } from "vitest";
import { canCorrectCash, cashReport, correctionInput, correctionReason } from "@/lib/cash-corrections";

describe("Correções de caixa", () => {
  it("somente gestor corrige caixa reaberto e aberto", () => {
    expect(canCorrectCash(true, "aberto", "2026-11-21")).toBe(true);
    expect(canCorrectCash(false, "aberto", "2026-11-21")).toBe(false);
    expect(canCorrectCash(true, "fechado", "2026-11-21")).toBe(false);
    expect(canCorrectCash(true, "aberto", null)).toBe(false);
  });
  it("exige motivo não vazio para reabertura", () => {
    expect(correctionReason.safeParse("   ").success).toBe(false);
    expect(correctionReason.parse("Correção de valor apurado em Crédito")).toBe("Correção de valor apurado em Crédito");
  });
  it("recalcula esperado, apurado e divergência nas cinco formas", () => {
    const result = cashReport(100, [
      { amount: 50, movement_type: "venda", payment_method: "Dinheiro" },
      { amount: 20, movement_type: "sangria", payment_method: "Dinheiro" },
      { amount: 80, movement_type: "venda", payment_method: "Pix" },
      { amount: 70, movement_type: "venda", payment_method: "Cartão de crédito" },
      { amount: 40, movement_type: "venda", payment_method: "Débito" },
      { amount: 10, movement_type: "pagamento", payment_method: "Transferência" },
    ], { Dinheiro: 130, Pix: 80, Crédito: 60, Débito: 40, Outros: 0 });
    expect(result.expected).toBe(310);
    expect(result.counted).toBe(310);
    expect(result.difference).toBe(0);
    expect(result.methods["Crédito"]).toEqual({ expected: 70, counted: 60, difference: -10 });
  });
  it("exclui do cálculo lançamento anulado preservando seu valor original", () => {
    const movement = { amount: 90, movement_type: "venda", payment_method: "Pix", voided_at: "2026-11-21" };
    expect(cashReport(100, [movement], { Dinheiro: 100 }).expected).toBe(100);
    expect(movement.amount).toBe(90);
  });
  it("rejeita valores inválidos em correções", () => {
    expect(correctionInput.safeParse({ amount: -1, method: "Pix", description: "Ajuste", reason: "Correção" }).success).toBe(false);
    expect(correctionInput.safeParse({ amount: 70, method: "Pix", description: "Ajuste", reason: "" }).success).toBe(false);
  });
});