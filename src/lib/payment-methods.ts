export const DIRECT_PAYMENT_METHODS = ["Pix", "Dinheiro", "Cartão de crédito", "Cartão de débito", "Transferência"] as const;
export const OTA_PAYMENT_METHODS = ["Repasse Booking.com", "Repasse Airbnb", "Repasse OTA / Parceiro Externo"] as const;
export const PAYMENT_METHODS = [...DIRECT_PAYMENT_METHODS, ...OTA_PAYMENT_METHODS] as const;
export type PaymentMethod = typeof PAYMENT_METHODS[number];
export const isOtaPayment = (method: string | null | undefined) => Boolean(method && /^(Repasse Booking\.com|Repasse Airbnb|Repasse OTA \/ Parceiro Externo)(?: — [^\n]{1,80})?$/.test(method));
export function paymentWithChannel(method: string, channel = ""): string {
  const name = channel.trim();
  if (name.length > 80 || /[\r\n]/.test(name)) throw Error("Informe um canal com até 80 caracteres.");
  return method === "Repasse OTA / Parceiro Externo" && name ? `${method} — ${name}` : method;
}
export function paymentBase(method: string | null | undefined): string {
  return method?.split(" — ")[0] ?? "Pix";
}
export function otaPaymentSummary(rows: { amount: number | string; payment_method: string | null; type?: string; status?: string; movement_type?: string; voided_at?: string | null }[]) {
  const channels: Record<string, number> = {};
  let cents = 0;
  for (const row of rows) {
    if (row.voided_at || !isOtaPayment(row.payment_method) || (row.status && row.status !== "pago")) continue;
    const sign = row.type === "despesa" || (row.movement_type && !["venda", "suprimento"].includes(row.movement_type)) ? -1 : 1;
    const amount = Math.round(Number(row.amount) * 100) * sign;
    cents += amount;
    const key = row.payment_method ?? "Repasse OTA / Parceiro Externo";
    channels[key] = ((Math.round((channels[key] ?? 0) * 100)) + amount) / 100;
  }
  return { total: cents / 100, channels };
}