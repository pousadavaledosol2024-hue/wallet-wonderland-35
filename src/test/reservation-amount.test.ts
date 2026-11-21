import { describe, expect, it } from "vitest";
import { parseReservationAmount, reservationFinancialSummary, submittedReservationTotal } from "@/lib/reservation-amount";
import { bookingSchema, bookingNotes } from "@/lib/public-api/site-compat";

describe("valor líquido da reserva", () => {
  it("preserva R$ 287,90 enviado pelo site sem reaplicar os 5%", () => {
    const net = submittedReservationTotal({ total: 287.90, observacoes: "Empresa Parceira (-5%)" });
    expect(net).toBe(287.90);
    expect(reservationFinancialSummary({ total_amount: net ?? 0, breakfast: true, company_id: "empresa" }).net).toBe(287.90);
  });
  it("aceita o valor líquido declarado em observações legadas", () => {
    expect(submittedReservationTotal({ observacoes: "Valor líquido cobrado (vale este): R$ 287,90" })).toBe(287.90);
  });
  it("não substitui um total explícito por observações divergentes", () => {
    expect(submittedReservationTotal({ total: 287.90, observacoes: "Valor líquido cobrado (vale este): R$ 500,00" })).toBe(287.90);
  });
  it("prioriza o líquido explícito em vez do bruto", () => {
    expect(submittedReservationTotal({ valor_liquido_cobrado: 287.90, total: 303.05, observacoes: "" })).toBe(287.90);
  });
  it("abertura, atualização e edição de contato/observações não recalculam o total armazenado", () => {
    const reservation = { total_amount: 287.90, breakfast: true, company_id: "empresa", notes: "Valor líquido cobrado (vale este): R$ 500,00" };
    expect(reservationFinancialSummary(reservation).net).toBe(287.90);
    expect(reservationFinancialSummary({ ...reservation, notes: "Contato atualizado" }).net).toBe(287.90);
    expect(reservation.total_amount).toBe(287.90);
  });
  it("identifica desconto do parceiro informado pelo site, mantendo o líquido", () => {
    expect(reservationFinancialSummary({ total_amount: 287.90, breakfast: true, notes: "Empresa Parceira (-5%)" })).toMatchObject({ net: 287.90, partner: true, discountApplied: true });
  });
  it("só usa tarifas como fallback quando nenhum total foi enviado", () => {
    expect(submittedReservationTotal({ observacoes: "Total recalculado pelo painel: R$ 500,00" })).toBeNull();
    expect(submittedReservationTotal({ total: 0, observacoes: "" })).toBe(0);
  });
  it("normaliza BRL e recusa montantes inválidos", () => {
    expect(parseReservationAmount("R$ 1.287,90")).toBe(1287.90);
    expect(parseReservationAmount("287.90")).toBe(287.90);
    for (const value of [-1, Infinity, "287,90 errado", "", "1e9"]) expect(parseReservationAmount(value)).toBeNull();
  });
  it("recebe o total líquido pelo contrato do site e registra sem substituição", () => {
    const body = { acomodacao_nome: "Suíte", checkin: "2027-01-10", checkout: "2027-01-12", adultos: 2, hospede: { nome: "Teste", telefone: "11999990000" }, aceite_termos: true, total: "287,90", observacoes: "Empresa Parceira (-5%)" };
    const parsed = bookingSchema.parse(body);
    expect(submittedReservationTotal(parsed)).toBe(287.90);
    expect(bookingNotes(parsed, submittedReservationTotal(parsed) ?? 0, 0)).toContain("Valor líquido enviado pelo site: R$ 287,90");
    expect(bookingSchema.safeParse({ ...body, total: -1 }).success).toBe(false);
    expect(bookingSchema.safeParse({ ...body, total: "não é valor" }).success).toBe(false);
  });
});