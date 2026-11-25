import { describe, expect, it } from "vitest";
import { PAYMENT_METHODS, isOtaPayment, paymentWithChannel, otaPaymentSummary } from "@/lib/payment-methods";
import { checkoutAmounts } from "@/lib/ota-checkout";
import { paymentStatus } from "@/lib/reservation-flow";
import { cashReport } from "@/lib/cash-corrections";

describe("Recebimentos por plataformas", () => {
  it("aceita Booking, Airbnb e OTA e mantém os cinco pagamentos presenciais", () => {
    expect(PAYMENT_METHODS).toEqual(["Pix", "Dinheiro", "Cartão de crédito", "Cartão de débito", "Transferência", "Repasse Booking.com", "Repasse Airbnb", "Repasse OTA / Parceiro Externo"]);
  });
  it("registra o canal opcional sem perder a identificação de repasse", () => {
    expect(paymentWithChannel("Repasse OTA / Parceiro Externo", " Vrbo ")).toBe("Repasse OTA / Parceiro Externo — Vrbo");
    expect(isOtaPayment("Repasse OTA / Parceiro Externo — Vrbo")).toBe(true);
  });
  it("permite informar líquido de 287,90 em reserva externa de total zero", () => {
    expect(checkoutAmounts({ source: "Booking.com", total_amount: 0, paid_amount: 0 }, "287,90", "Repasse Booking.com", 0)).toMatchObject({ total: 287.9, valid: true, platform: 287.9, counter: 0 });
  });
  it("não encerra reserva externa de preço zero sem valor líquido", () => {
    expect(checkoutAmounts({ source: "Airbnb", total_amount: 0, paid_amount: 0 }, "", "Repasse Airbnb", 0).valid).toBe(false);
  });
  it("preserva preço existente de 287,90 apesar de valor digitado", () => {
    expect(checkoutAmounts({ source: "Booking.com", total_amount: 287.9, paid_amount: 0 }, "999", "Repasse Booking.com", 0).total).toBe(287.9);
  });
  it("não cobra hospedagem paga à plataforma mas mantém consumo de 30 no balcão", () => {
    expect(checkoutAmounts({ source: "Booking.com", total_amount: 287.9, paid_amount: 0 }, "", "Repasse Booking.com", 30)).toMatchObject({ platform: 287.9, counter: 30 });
  });
  it("exibe pago pela plataforma somente quando a hospedagem está quitada", () => {
    expect(paymentStatus(287.9, 287.9, "Repasse Booking.com")).toBe("Pago via OTA (Repasse Plataforma)");
    expect(paymentStatus(287.9, 100, "Repasse Booking.com")).toBe("Sinal Pago");
  });
  it("exclui 300 em OTAs do esperado físico de 150 sem falsa divergência", () => {
    const result = cashReport(100, [{ amount: 50, movement_type: "venda", payment_method: "Pix" }, { amount: 200, movement_type: "venda", payment_method: "Repasse Booking.com" }, { amount: 100, movement_type: "venda", payment_method: "Repasse Airbnb" }], { Dinheiro: 100, Pix: 50 });
    expect(result.expected).toBe(150); expect(result.counted).toBe(150); expect(result.difference).toBe(0);
    expect(result.ota).toEqual({ total: 300, channels: { "Repasse Booking.com": 200, "Repasse Airbnb": 100 } });
    expect(result.methods["Outros"]?.expected).toBe(0);
  });
  it("desconsidera repasse anulado e mantém total separado no relatório financeiro", () => {
    expect(otaPaymentSummary([{ amount: 200, type: "receita", status: "pago", payment_method: "Repasse Booking.com" }, { amount: 999, type: "receita", status: "pago", payment_method: "Repasse Airbnb", voided_at: "2026-11-25" }]).total).toBe(200);
  });
});