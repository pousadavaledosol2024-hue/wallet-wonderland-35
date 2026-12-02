/** Browser-safe rules for product/stock codes: EAN/GTIN barcodes and automatic INT-#### internal codes. */

export const GTIN_LENGTHS = [8, 12, 13, 14] as const;

/** Removes the spaces, dots and hyphens that people or scanners add around a barcode. */
export function normalizeBarcode(raw: string | null | undefined): string {
  return (raw ?? "").replace(/[\s.-]/g, "");
}

/** True when the last digit of an EAN-8/UPC-A/EAN-13/GTIN-14 matches its GS1 check digit. */
export function gtinCheckDigitValid(code: string): boolean {
  if (!/^\d+$/.test(code) || !(GTIN_LENGTHS as readonly number[]).includes(code.length)) return false;
  const digits = code.split("").map(Number);
  const check = digits.pop() ?? -1;
  let sum = 0;
  digits.reverse().forEach((d, i) => { sum += d * (i % 2 === 0 ? 3 : 1); });
  return (10 - (sum % 10)) % 10 === check;
}

/** Null when the barcode is empty (optional) or a valid GTIN; otherwise a message for the user. */
export function barcodeProblem(raw: string | null | undefined): string | null {
  const code = normalizeBarcode(raw);
  if (!code) return null;
  if (!/^\d+$/.test(code)) return "O código de barras deve conter apenas números.";
  if (!(GTIN_LENGTHS as readonly number[]).includes(code.length)) return "O código de barras (EAN/GTIN) deve ter 8, 12, 13 ou 14 dígitos.";
  if (!gtinCheckDigitValid(code)) return "Código de barras inválido: o dígito verificador não confere. Leia ou digite novamente.";
  return null;
}

/** Value to store: the normalized barcode, or null when empty. */
export function barcodeForSave(raw: string | null | undefined): string | null {
  return normalizeBarcode(raw) || null;
}

/** Turns "int-12", "INT0012" or "int 0012" into the stored form "INT-0012"; null when it is not an internal code. */
export function normalizeInternalCode(raw: string): string | null {
  const match = /^INT[\s-]*0*(\d+)$/i.exec(raw.trim());
  if (!match?.[1]) return null;
  const n = Number(match[1]);
  if (!Number.isSafeInteger(n) || n < 1) return null;
  return `INT-${String(n).padStart(4, "0")}`;
}

export type CodedItem = { name: string; barcode?: string | null; internal_code?: string | null };

/** The code shown on screens: the barcode when there is one, otherwise the internal code. */
export function catalogCode(item: CodedItem): string | null {
  return item.barcode || item.internal_code || null;
}

const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Exact match by barcode or internal code, as a scanner or quick typing produces it. */
export function findByCode<T extends CodedItem>(items: readonly T[], query: string): T | null {
  const internal = normalizeInternalCode(query);
  if (internal) return items.find((i) => i.internal_code === internal) ?? null;
  const code = normalizeBarcode(query);
  if (!/^\d{4,}$/.test(code)) return null;
  return items.find((i) => i.barcode === code) ?? null;
}

/** Search box filter: name (ignoring accents and case) or any part of the barcode / internal code. */
export function matchesCatalogSearch(item: CodedItem, query: string): boolean {
  const q = fold(query);
  if (!q) return true;
  if (fold(item.name).includes(q)) return true;
  const internal = normalizeInternalCode(query);
  if (internal && item.internal_code === internal) return true;
  const compact = q.replace(/[\s.-]/g, "");
  return Boolean(compact) && [item.barcode, item.internal_code].some((c) => c && fold(c).replace(/-/g, "").includes(compact.replace(/-/g, "")));
}

export type ExternalProductFields = { product_name?: unknown; product_name_pt?: unknown; generic_name_pt?: unknown; generic_name?: unknown; brands?: unknown; quantity?: unknown };

/** Builds a readable description such as "Refrigerante Coca-Cola 2Lt" from a public product database record. */
export function externalDescription(product: ExternalProductFields): string | null {
  const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
  const base = text(product.product_name_pt) || text(product.product_name) || text(product.generic_name_pt) || text(product.generic_name);
  if (!base) return null;
  const parts = [base];
  const brand = text(product.brands).split(",")[0]?.trim() ?? "";
  if (brand && !fold(base).includes(fold(brand))) parts.push(brand);
  const quantity = text(product.quantity);
  if (quantity && !fold(base).replace(/\s/g, "").includes(fold(quantity).replace(/\s/g, ""))) parts.push(quantity);
  return parts.join(" ").slice(0, 120);
}
