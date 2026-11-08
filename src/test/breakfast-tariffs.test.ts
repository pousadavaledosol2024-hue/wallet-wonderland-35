import { describe, expect, it } from "vitest";
import { calculateStay, finalPrice } from "@/lib/pricing";
import { tariffDraft, tariffSchema } from "@/lib/tariff-config";
import { quoteSchema, siteQuote } from "@/lib/public-api/site-compat";
import { quoteStay, staySchema, type Snapshot } from "@/lib/public-api/contract";

const guests = { adults: 1, children: 0, petSmall: 0, petMedium: 0, petLarge: 0 };
const settings = { base_rate_with_breakfast: "135", base_rate_without_breakfast: "100" };
const from = "2027-02-01", to = "2027-02-02";
const id = "00000000-0000-4000-8000-000000000001";
const snapshot: Snapshot = { settings, blocks: [], rooms: [{ id, name: "Suíte 1", room_type: "suite", capacity: 10, daily_rate: 350, public_description: "", amenities: [], bed_configuration: [], room_position: "", revision: "a".repeat(32), bookable: true }] };
const price = (breakfast: boolean, overrides = {}, counts = guests) => calculateStay(350, from, to, counts, { ...settings, ...overrides }, breakfast);

describe("Breakfast tariff modes", () => {
  it("charges the R$135 breakfast base", () => { expect(price(true).total).toBe(135); });
  it("charges the R$100 no-breakfast base", () => { expect(price(false).total).toBe(100); });
  it("applies extra-adult percent to the selected base", () => { expect(price(false, {}, { ...guests, adults: 2 }).total).toBe(190); expect(price(true, {}, { ...guests, adults: 2 }).total).toBe(256.5); });
  it("applies fixed extra-adult discounts to the selected base", () => { expect(price(false, { extra_adult_discount: "15", extra_adult_discount_type: "valor" }, { ...guests, adults: 2 }).total).toBe(185); });
  it("applies children and pets to the no-breakfast base", () => { expect(price(false, {}, { ...guests, children: 1, petSmall: 1 }).total).toBe(185.7); });
  it("applies percentage maintenance to the selected base", () => { expect(price(false, { maintenance_value: "10" }).total).toBe(110); });
  it("applies fixed maintenance to the selected base", () => { expect(price(false, { maintenance_value: "10", maintenance_type: "valor" }).total).toBe(110); });
  it("applies weekend and holiday balizers to the selected base without stacking", () => { expect(calculateStay(350, "2027-02-05", "2027-02-06", guests, { ...settings, weekend_percent: "10", holiday_percent: "20", holidays: "2027-02-05" }, false).total).toBe(120); });
  it("applies promotion and PIX after the selected-base calculation", () => { expect(finalPrice(price(false).total, { desconto_promocional: "10", desconto_pix: "3" }).totalPix).toBe(87.3); });
  it("honors the default without overriding an explicit choice", () => { expect(calculateStay(350, from, to, guests, { ...settings, breakfast_default: "sem" }).total).toBe(100); expect(price(true, { breakfast_default: "sem" }).total).toBe(135); });
  it("does not subtract legacy breakfast discounts from an explicit no-breakfast base", () => {
    const q = siteQuote(quoteSchema.parse({ acomodacao_id: id, checkin: from, checkout: to, adultos: 1, cafe_da_manha: false }), { ...snapshot, settings: { ...settings, desconto_sem_cafe_valor: "90" } }, from);
    expect(q?.total).toBe(135); expect(q?.total_sem_cafe).toBe(100); expect(q?.total_selecionado).toBe(100); expect(q?.itens[0]?.valor).toBe(100);
  });
  it("keeps both public engines in parity for the chosen modality", () => {
    const q = quoteStay(staySchema.parse({ room_id: id, check_in: from, check_out: to, guests, breakfast: false }), snapshot, from);
    expect(q.price.total).toBe(100); expect(q.price.breakfast).toBe(false);
  });
  it("validates both bases and normalizes decimal commas", () => {
    const draft = tariffDraft(settings, 145);
    expect(tariffSchema.parse({ ...draft, base_rate_without_breakfast: "100,50" }).base_rate_without_breakfast).toBe("100.5");
    expect(tariffSchema.safeParse({ ...draft, base_rate_with_breakfast: "0" }).success).toBe(false);
    expect(tariffSchema.safeParse({ ...draft, base_rate_without_breakfast: "-1" }).success).toBe(false);
  });
});