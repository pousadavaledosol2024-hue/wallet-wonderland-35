// Browser-safe rules for the non-fiscal thermal receipt (PDV / Caixa).
export type ReceiptWidth = "80" | "58";
export type ReceiptItem = { quantity: number; unit: string; description: string; unitPrice: number; total: number };
export type ReceiptData = {
  business: { name: string; logo: string; address: string; cnpj: string; ie: string; phone: string; whatsapp: string; footer: string };
  number: number;
  issuedAt: string;
  customer: { name: string; document: string; place: string };
  cashier: string;
  items: ReceiptItem[];
  gross: number;
  discount: number;
  surcharge: number;
  total: number;
  payment: string;
  received: number | null;
  change: number;
};

export const receiptWidths: ReceiptWidth[] = ["80", "58"];
export const readReceiptWidth = (value?: string | null): ReceiptWidth => (value === "58" ? "58" : "80");

/** Senha de retirada: 3 dígitos, ciclo de 001 a 999 (nunca 000). */
export function ticketPassword(orderNumber: number) {
  const n = Math.max(1, Math.trunc(orderNumber));
  return String(((n - 1) % 999) + 1).padStart(3, "0");
}
export const receiptNumber = (orderNumber: number) => String(Math.max(0, Math.trunc(orderNumber))).padStart(6, "0");

const digits = (value: string) => value.replace(/\D/g, "");
function validCpf(d: string) {
  if (!/^\d{11}$/.test(d) || /^(\d)\1+$/.test(d)) return false;
  const check = (len: number) => { const sum = [...d.slice(0, len)].reduce((s, c, i) => s + Number(c) * (len + 1 - i), 0); const r = (sum * 10) % 11; return r === 10 ? 0 : r; };
  return check(9) === Number(d[9]) && check(10) === Number(d[10]);
}
function validCnpj(d: string) {
  if (!/^\d{14}$/.test(d) || /^(\d)\1+$/.test(d)) return false;
  const check = (len: number) => { const weights = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; const r = [...d.slice(0, len)].reduce((s, c, i) => s + Number(c) * weights[i]!, 0) % 11; return r < 2 ? 0 : 11 - r; };
  return check(12) === Number(d[12]) && check(13) === Number(d[13]);
}
/** Returns only digits for a valid CPF/CNPJ, "" when empty, or null when invalid. */
export function cleanDocument(value: string): string | null {
  const d = digits(value);
  if (!d) return "";
  return validCpf(d) || validCnpj(d) ? d : null;
}
export function formatDocument(value?: string | null) {
  const d = digits(value ?? "");
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return value ?? "";
}

export const parseMoney = (value: string) => { const t = value.trim(); if (!t) return 0; const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };

/** Mirrors settle_pdv_sale: total = bruto − desconto + acréscimo; troco só em dinheiro. */
export function saleTotals(input: { gross: number; discount: number; surcharge: number; method: string; received?: number | null }) {
  const { gross, discount, surcharge, method } = input;
  if (![gross, discount, surcharge].every(Number.isFinite) || discount < 0 || surcharge < 0) return { error: "Informe valores válidos." } as const;
  if (discount > gross + surcharge) return { error: "O desconto não pode ser maior que o total." } as const;
  const total = Math.round((gross - discount + surcharge) * 100) / 100;
  if (method !== "Dinheiro") return { total, received: total, change: 0 } as const;
  const received = input.received == null || input.received === 0 ? total : input.received;
  if (!Number.isFinite(received) || received < total) return { error: "Valor recebido menor que o total.", total } as const;
  return { total, received, change: Math.round((received - total) * 100) / 100 } as const;
}

export function paymentLabel(method: string | null | undefined, roomCharge: boolean) {
  if (roomCharge) return "Débito no Quarto";
  const map: Record<string, string> = { Pix: "PIX", Dinheiro: "Dinheiro", "Cartão de crédito": "Cartão de crédito", "Cartão de débito": "Cartão de débito", "Transferência": "Transferência" };
  return method ? map[method] ?? method : "—";
}

/** Page height for @page so thermal drivers cut right after the receipt. */
export const receiptPageHeightMm = (heightPx: number) => Math.max(60, Math.ceil((heightPx * 25.4) / 96) + 8);
