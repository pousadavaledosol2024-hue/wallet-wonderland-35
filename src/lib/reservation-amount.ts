import { calculateStay, finalPrice } from "@/lib/pricing";
import { applyPartnerDiscount } from "@/lib/partner-discount";

/** Money received from the site is a quoted net total, never a payment confirmation. */
export function parseReservationAmount(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 && value <= 1_000_000 ? Math.round(value * 100) / 100 : null;
  if (typeof value !== "string") return null;
  const text = value.trim().replace(/^R\$\s*/, "").replace(/\s/g, "");
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(text) && !/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const number = Number(text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : text);
  return Number.isFinite(number) && number >= 0 && number <= 1_000_000 ? Math.round(number * 100) / 100 : null;
}

type SubmittedAmount = {
  valor_liquido_cobrado?: number | undefined;
  valor_liquido?: number | undefined;
  total?: number | undefined;
  valor_total?: number | undefined;
  observacoes: string;
};

/** Explicit amounts win; a legacy net-total note is supported only when no amount was sent. */
export function submittedReservationTotal(input: SubmittedAmount): number | null {
  for (const value of [input.valor_liquido_cobrado, input.valor_liquido, input.total, input.valor_total]) {
    if (value !== undefined) return parseReservationAmount(value);
  }
  const match = /valor\s+l[ií]quido\s+cobrado\s*(?:\(\s*vale\s+este\s*\))?\s*[:=]\s*(?:R\$\s*)?([\d.,]+)/i.exec(input.observacoes);
  return match ? parseReservationAmount(match[1]) : null;
}

/** Read-only display: never apply discounts a second time or infer a different payable total. */
export function reservationFinancialSummary(reservation: { total_amount: number; company_id?: string | null; breakfast: boolean; notes?: string | null }) {
  const notes = reservation.notes ?? "";
  const partner = reservation.breakfast && (Boolean(reservation.company_id) || /empresa\s+parceira[^\n]*5\s*%|desconto[^\n]*5\s*%[^\n]*empresa/i.test(notes));
  return {
    net: Number(reservation.total_amount),
    partner,
    siteTotal: /valor\s+l[ií]quido\s+(?:cobrado|enviado\s+pelo\s+site)/i.test(notes),
    discountApplied: partner || /desconto[^\n]*(?:\d\s*%|R\$)/i.test(notes),
  };
}
/**
 * Suggested stay total from "Tarifas e reajustes" for a stored reservation (pets are not known here).
 * Guest composition comes from the notes written at booking; otherwise every guest counts as an adult.
 */
export function suggestedStayTotal(reservation: { check_in: string; check_out: string; guests_count: number; breakfast: boolean; company_id?: string | null; notes?: string | null }, roomRate: number, settings: Record<string, string>): number | null {
  const notes = reservation.notes ?? "";
  const count = (pattern: RegExp) => { const m = pattern.exec(notes); return m ? Number(m[1]) : null; };
  const adults = count(/(\d+)\s*adulto/i) ?? reservation.guests_count;
  const infants = count(/(\d+)\s*crian[çc]a\(s\)\s*0-3/i) ?? 0;
  const children = count(/(\d+)\s*crian[çc]a\(s\)\s*4-10/i) ?? count(/(\d+)\s*crian[çc]a(?!\(s\)\s*0-3)/i) ?? 0;
  try {
    const stay = calculateStay(roomRate, reservation.check_in, reservation.check_out, { adults, children, infants, petSmall: 0, petMedium: 0, petLarge: 0 }, settings, reservation.breakfast);
    const total = finalPrice(stay.total, settings, reservation.breakfast).total;
    return reservation.company_id ? applyPartnerDiscount(total, reservation.breakfast).net : total;
  } catch { return null; }
}
