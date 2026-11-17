import { describe, it, expect } from "vitest";
import { applyPartnerDiscount, partnerBreakdown } from "@/lib/partner-discount";
describe("desconto empresa parceira", () => {
  it("5% com café", () => expect(applyPartnerDiscount(1000, true)).toEqual({ gross: 1000, discount: 50, net: 950 }));
  it("sem café não tem desconto", () => expect(applyPartnerDiscount(1000, false).net).toBe(1000));
  it("detalha a partir do líquido", () => expect(partnerBreakdown(950, "emp", true)).toEqual({ gross: 1000, discount: 50, net: 950 }));
  it("sem empresa não detalha", () => expect(partnerBreakdown(950, null, true)).toBeNull());
});
