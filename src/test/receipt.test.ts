import { describe, expect, it, vi } from "vitest";
import { cleanDocument, formatDocument, parseMoney, paymentLabel, readReceiptWidth, receiptNumber, saleTotals, ticketPassword } from "@/lib/receipt";
vi.mock("@/lib/admin-config.functions", () => ({ getAdminConfig: vi.fn() }));
import { settingsSchema } from "@/lib/admin-config";

describe("Cupom térmico não fiscal", () => {
  it("prints the pickup password with three digits, e.g. SENHA 016", () => {
    expect(ticketPassword(16)).toBe("016");
    expect(ticketPassword(999)).toBe("999");
    expect(ticketPassword(1000)).toBe("001");
  });
  it("numbers the receipt from the order number", () => {
    expect(receiptNumber(123)).toBe("000123");
  });
  it("totals: gross − discount + surcharge", () => {
    expect(saleTotals({ gross: 50, discount: 5, surcharge: 2.5, method: "Pix" })).toEqual({ total: 47.5, received: 47.5, change: 0 });
  });
  it("gives change only for cash payments", () => {
    expect(saleTotals({ gross: 47.5, discount: 0, surcharge: 0, method: "Dinheiro", received: 50 })).toEqual({ total: 47.5, received: 50, change: 2.5 });
    expect(saleTotals({ gross: 47.5, discount: 0, surcharge: 0, method: "Cartão de crédito", received: 50 })).toEqual({ total: 47.5, received: 47.5, change: 0 });
  });
  it("rejects cash received below the total and discounts above the total", () => {
    expect(saleTotals({ gross: 30, discount: 0, surcharge: 0, method: "Dinheiro", received: 20 })).toHaveProperty("error");
    expect(saleTotals({ gross: 30, discount: 31, surcharge: 0, method: "Pix" })).toHaveProperty("error");
  });
  it("labels room orders as Débito no Quarto and Pix as PIX", () => {
    expect(paymentLabel(null, true)).toBe("Débito no Quarto");
    expect(paymentLabel("Pix", false)).toBe("PIX");
  });
  it("accepts valid CPF/CNPJ only", () => {
    expect(cleanDocument("529.982.247-25")).toBe("52998224725");
    expect(cleanDocument("11.222.333/0001-81")).toBe("11222333000181");
    expect(cleanDocument("111.111.111-11")).toBeNull();
    expect(cleanDocument("")).toBe("");
    expect(formatDocument("11222333000181")).toBe("11.222.333/0001-81");
  });
  it("parses Brazilian money input", () => {
    expect(parseMoney("1.234,56")).toBe(1234.56);
    expect(parseMoney("")).toBe(0);
  });
  it("supports 80 mm and 58 mm paper, defaulting to 80 mm", () => {
    expect(readReceiptWidth("58")).toBe("58");
    expect(readReceiptWidth(undefined)).toBe("80");
    expect(settingsSchema.safeParse({ receipt_width: "58" }).success).toBe(true);
    expect(settingsSchema.safeParse({ receipt_width: "110" }).success).toBe(false);
  });
  it("validates CNPJ, IE and the footer message in settings", () => {
    expect(settingsSchema.safeParse({ cnpj: "11.222.333/0001-81", state_registration: "ISENTO", receipt_footer: "Agradecemos a preferência! Deus é Fiel!" }).success).toBe(true);
    expect(settingsSchema.safeParse({ cnpj: "123" }).success).toBe(false);
    expect(settingsSchema.safeParse({ receipt_footer: "x".repeat(301) }).success).toBe(false);
  });
});
