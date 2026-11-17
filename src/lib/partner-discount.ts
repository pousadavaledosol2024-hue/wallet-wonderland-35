/** Partner companies get a fixed 5% off stays that include breakfast (same rule as the public booking engine). */
export const PARTNER_DISCOUNT_PERCENT = 5;
const round = (n: number) => Math.round(n * 100) / 100;

export function applyPartnerDiscount(gross: number, breakfast: boolean) {
  const discount = breakfast ? round(gross * PARTNER_DISCOUNT_PERCENT / 100) : 0;
  return { gross: round(gross), discount, net: round(gross - discount) };
}

/** Rebuilds gross/discount/net from a stored (already discounted) total. Null when the rule doesn't apply. */
export function partnerBreakdown(net: number, companyId: string | null | undefined, breakfast: boolean) {
  if (!companyId || !breakfast) return null;
  const gross = round(net / (1 - PARTNER_DISCOUNT_PERCENT / 100));
  return { gross, discount: round(gross - net), net: round(net) };
}
