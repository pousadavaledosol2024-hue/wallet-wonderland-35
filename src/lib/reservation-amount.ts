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