import { describe, expect, it } from "vitest";
import { calculateStay, finalPrice } from "@/lib/pricing";
import { tariffDraft, tariffSchema } from "@/lib/tariff-config";
import { siteQuote, quoteSchema } from "@/lib/public-api/site-compat";
import { quoteStay, type Snapshot } from "@/lib/public-api/contract";

const guests = { adults: 1, children: 0, petSmall: 0, petMedium: 0, petLarge: 0 };
const from = "2027-02-01", to = "2027-02-03";
const quote = (settings: Record<string, string>, adults = 1) => calculateStay(350, from, to, { ...guests, adults }, settings);
describe("Central tariff engine", () => {
  it("uses the configured R$145 rate instead of the room rate", () => {
    expect(quote({ base_rate: "145" }).total).toBe(290);
  });
  it("supports maintenance as a percentage of the nightly base", () => {
    expect(quote({ base_rate: "145", maintenance_type: "percentual", maintenance_value: "10" }).total).toBe(319);
  });
  it("supports maintenance as reais per person/night", () => {
    expect(quote({ base_rate: "145", maintenance_type: "valor", maintenance_value: "10" }).total).toBe(310);
  });
  it("discounts only extra adults by a fixed amount each night", () => {
    expect(quote({ base_rate: "145", extra_adult_discount_type: "valor", extra_adult_discount: "15" }, 2).total).toBe(550);
  });
  it("keeps the ten percent extra-adult option", () => {
    expect(quote({ base_rate: "145", extra_adult_discount: "10" }, 2).total).toBe(551);
  });
  it("applies a fixed promotion once per stay before PIX", () => {
    expect(finalPrice(290, { desconto_promocional_tipo: "valor", desconto_promocional: "20", desconto_pix: "3" })).toEqual({ promo: 20, total: 270, pix: 8.1, totalPix: 261.9 });
  });
  it("caps fixed discounts so totals cannot be negative", () => {
    expect(finalPrice(145, { desconto_promocional_tipo: "valor", desconto_promocional: "500" }).total).toBe(0);
  });
  it("validates tariff units and decimal values before saving", () => {
    const draft = tariffDraft({}, 145);
    expect(tariffSchema.parse({ ...draft, base_rate_with_breakfast: "145,50" }).base_rate_with_breakfast).toBe("145.5");
    expect(tariffSchema.safeParse({ ...draft, maintenance_value: "101" }).success).toBe(false);
    expect(tariffSchema.safeParse({ ...draft, base_rate_with_breakfast: "" }).success).toBe(false);
    expect(tariffSchema.safeParse({ ...draft, maintenance_type: "valor", maintenance_value: "101" }).success).toBe(true);
  });
  it("shares the same final total across both public quote paths and the engine", () => {
    const settings = { base_rate: "145", maintenance_type: "valor", maintenance_value: "10", desconto_promocional_tipo: "valor", desconto_promocional: "20" };
    const id = "00000000-0000-4000-8000-000000000001";
    const snapshot: Snapshot = { settings, blocks: [], rooms: [{ id, name: "Suíte 1", room_type: "Suíte", capacity: 4, daily_rate: 350, public_description: "", amenities: [], bed_configuration: [], room_position: "", revision: "a".repeat(32), bookable: true }] };
    const site = siteQuote(quoteSchema.parse({ acomodacao_id: id, checkin: from, checkout: to, adultos: 1 }), snapshot, from);
    const publicQuote = quoteStay({ room_id: id, check_in: from, check_out: to, guests }, snapshot, from);
    expect(site?.total).toBe(290);
    expect(publicQuote.price.total).toBe(290);
    expect(finalPrice(quote(settings).total, settings).total).toBe(290);
  });
});
describe("diárias sem café", () => {
  const s = { base_rate_with_breakfast: "135", base_rate_without_breakfast: "100", extra_adult_discount: "10", desconto_promocional: "20", desconto_promocional_tipo: "valor" };
  const g = { adults: 2, children: 0, petSmall: 0, petMedium: 0, petLarge: 0 };
  it("sem café ignora desconto de adulto adicional e promoção", () => {
    const p = calculateStay(0, "2026-11-10", "2026-11-11", g, s, false);
    expect(p.total).toBe(200);
    expect(finalPrice(p.total, s, false).total).toBe(200);
  });
  it("com café mantém descontos de adulto e promoção", () => {
    const p = calculateStay(0, "2026-11-10", "2026-11-11", g, s, true);
    expect(p.total).toBe(256.5);
    expect(finalPrice(p.total, s, true).total).toBe(236.5);
  });
  it("sem café mantém regra de crianças", () => {
    expect(calculateStay(0, "2026-11-10", "2026-11-11", { ...g, adults: 1, children: 1 }, s, false).total).toBe(165);
  });
});
