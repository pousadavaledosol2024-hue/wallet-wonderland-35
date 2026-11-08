import { z } from "zod";
import { decimalNumber } from "@/lib/pricing";

export const tariffKeys = ["base_rate_with_breakfast", "base_rate_without_breakfast", "breakfast_default", "extra_adult_discount", "extra_adult_discount_type", "desconto_promocional", "desconto_promocional_tipo", "maintenance_value", "maintenance_type"] as const;
export const tariffSchema = z.object({
  base_rate_with_breakfast: z.string(),
  base_rate_without_breakfast: z.string(),
  breakfast_default: z.enum(["com", "sem"]),
  extra_adult_discount: z.string(),
  extra_adult_discount_type: z.enum(["percentual", "valor"]),
  desconto_promocional: z.string(),
  desconto_promocional_tipo: z.enum(["percentual", "valor"]),
  maintenance_value: z.string(),
  maintenance_type: z.enum(["percentual", "valor"]),
}).strict().superRefine((v, ctx) => {
  for (const [key, mode] of [["base_rate_with_breakfast", "valor"], ["base_rate_without_breakfast", "valor"], ["extra_adult_discount", v.extra_adult_discount_type], ["desconto_promocional", v.desconto_promocional_tipo], ["maintenance_value", v.maintenance_type]] as const) {
    const n = decimalNumber(v[key]);
    if (!Number.isFinite(n) || n < 0 || (key.startsWith("base_rate") && n <= 0) || n > (mode === "percentual" ? 100 : 100000)) ctx.addIssue({ code: "custom", path: [key], message: mode === "percentual" ? "Informe um percentual entre 0 e 100." : "Informe um valor em reais válido." });
  }
}).transform(v => ({ ...v, ...Object.fromEntries(["base_rate_with_breakfast", "base_rate_without_breakfast", "extra_adult_discount", "desconto_promocional", "maintenance_value"].map(k => [k, String(decimalNumber(v[k as keyof typeof v]))])) }));

export function tariffDraft(s: Record<string, string>, fallback: number) {
  return {
    base_rate_with_breakfast: s["base_rate_with_breakfast"] || s["base_rate"] || String(fallback),
    base_rate_without_breakfast: s["base_rate_without_breakfast"] || s["base_rate"] || String(fallback),
    breakfast_default: s["breakfast_default"] === "sem" ? "sem" as const : "com" as const,
    extra_adult_discount: s["extra_adult_discount"] || "10",
    extra_adult_discount_type: s["extra_adult_discount_type"] === "valor" ? "valor" as const : "percentual" as const,
    desconto_promocional: s["desconto_promocional"] || "0",
    desconto_promocional_tipo: s["desconto_promocional_tipo"] === "valor" ? "valor" as const : "percentual" as const,
    maintenance_value: s["maintenance_value"] || "0",
    maintenance_type: s["maintenance_type"] === "valor" ? "valor" as const : "percentual" as const,
  };
}