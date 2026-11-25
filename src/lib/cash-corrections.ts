import { z } from "zod";
import { PAYMENT_METHODS, isOtaPayment, otaPaymentSummary } from "@/lib/payment-methods";

export const CASH_METHODS = ["Dinheiro", "Pix", "Crédito", "Débito", "Outros"] as const;
export type CashMethod = typeof CASH_METHODS[number];
export const correctionReason = z.string().trim().min(1, "Informe o motivo").max(500);
export const correctionInput = z.object({ amount: z.number().finite().positive().max(999999999), method: z.string().refine(value => [...CASH_METHODS, ...PAYMENT_METHODS].some(method => method === value) || isOtaPayment(value), "Forma de pagamento inválida"), description: z.string().trim().max(500), reason: correctionReason });
export function canCorrectCash(isAdmin: boolean, status: string, reopenedAt: string | null) { return isAdmin && status === "aberto" && reopenedAt !== null; }
export function cashMethod(method: string | null): CashMethod | "OTAs" {
  if (isOtaPayment(method)) return "OTAs";
  switch (method?.toLowerCase()) {
    case "dinheiro": return "Dinheiro";
    case "pix": return "Pix";
    case "crédito": case "cartão de crédito": return "Crédito";
    case "débito": case "cartão de débito": return "Débito";
    default: return "Outros";
  }
}
export type CashReport = { methods: Record<string, { expected: number; counted: number; difference: number }>; expected: number; counted: number; difference: number; ota?: { total: number; channels: Record<string, number> } };
export function cashReport(opening: number, movements: { amount: number | string; payment_method: string | null; movement_type: string; voided_at?: string | null }[], counts: Record<string, string | number>): CashReport {
  const methods: CashReport["methods"] = {};
  let expected = 0, counted = 0;
  for (const method of CASH_METHODS) {
    const cents = movements.filter(m => !m.voided_at && cashMethod(m.payment_method) === method).reduce((sum, m) => sum + Math.round(Number(m.amount) * 100) * (["venda", "suprimento"].includes(m.movement_type) ? 1 : -1), method === "Dinheiro" ? Math.round(opening * 100) : 0);
    const raw = Number(String(counts[method] ?? 0).replace(",", "."));
    const amount = Number.isFinite(raw) ? Math.round(raw * 100) : 0;
    methods[method] = { expected: cents / 100, counted: amount / 100, difference: (amount - cents) / 100 };
    expected += cents; counted += amount;
  }
  return { methods, expected: expected / 100, counted: counted / 100, difference: (counted - expected) / 100, ota: otaPaymentSummary(movements) };
}
const reportSchema = z.object({ methods: z.record(z.object({ expected: z.number(), counted: z.number(), difference: z.number() })), expected: z.number(), counted: z.number(), difference: z.number(), ota: z.object({ total: z.number(), channels: z.record(z.number()) }).optional() });
export const closingHistorySchema = z.array(z.object({ report: reportSchema, notes: z.string().nullable().optional(), closed_at: z.string().nullable() }));
export const cashAuditSchema = z.array(z.object({ action: z.string(), actor: z.string(), actor_name: z.string(), at: z.string(), reason: z.string(), before: z.object({ amount: z.number(), description: z.string().nullable(), payment_method: z.string().nullable() }).optional(), after: z.object({ amount: z.number(), description: z.string(), payment_method: z.string() }).nullable().optional() }));