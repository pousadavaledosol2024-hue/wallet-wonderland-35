export const percentageKeys = new Set([
  "weekend_percent", "holiday_percent", "extra_adult_discount",
  "child_rate", "pet_small", "pet_medium", "pet_large", "desconto_pix", "desconto_promocional",
]);

export const pricingDefaults: Record<string, string> = {
  extra_adult_discount: "10", desconto_pix: "3", child_rate: "65", pet_small: "20.7", pet_medium: "27.6", pet_large: "34.5",
};

export function decimalNumber(value: string) {
  const normalized = value.trim().replace(",", ".");
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized) ? Number(normalized) : NaN;
}

export function withPricingDefaults(settings: Record<string, string>) {
  const result = { ...settings };
  for (const [key, value] of Object.entries(pricingDefaults)) {
    if (!result[key]?.trim()) result[key] = value;
  }
  return result;
}

/** children = 4 to 10 years; infants = 0 to 3 years (the first one is free, the others pay the child rate). */
export type StayGuests = { adults: number; children: number; petSmall: number; petMedium: number; petLarge: number; infants?: number };
const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function defaultBreakfast(settings: Record<string, string>) { return settings["breakfast_default"] !== "sem"; }

export function configuredBaseRate(fallback: number, settings: Record<string, string>, breakfast = defaultBreakfast(settings)) {
  const value = (settings[breakfast ? "base_rate_with_breakfast" : "base_rate_without_breakfast"] || settings["base_rate"])?.trim();
  if (!value) return fallback;
  const rate = decimalNumber(value);
  if (!Number.isFinite(rate) || rate <= 0) throw Error("Confira a diária base em Tarifas.");
  return rate;
}

/** Fixed adjustments affect one adult's nightly rate; fixed discounts are capped at their basis. */
function adjustment(basis: number, value: string, mode = "percentual", cap = true) {
  const n = decimalNumber(value);
  if (!Number.isFinite(n) || n < 0 || (mode !== "valor" && n > 100)) throw Error("Confira os descontos e reajustes em Tarifas.");
  const amount = mode === "valor" ? n : basis * n / 100;
  return cap ? Math.min(basis, amount) : amount;
}

export function calculateStay(baseRate: number, checkIn: string, checkOut: string, guests: StayGuests, rawSettings: Record<string, string>, breakfast = defaultBreakfast(rawSettings)) {
  const settings = withPricingDefaults(rawSettings);
  baseRate = configuredBaseRate(baseRate, settings, breakfast);
  baseRate = money(baseRate + adjustment(baseRate, settings["maintenance_value"] || "0", settings["maintenance_type"], false));
  const percent = (key: string) => {
    const n = decimalNumber(settings[key] ?? "0");
    if (!Number.isFinite(n) || n < 0 || n > 100) throw Error("Confira os percentuais em Tarifas e políticas.");
    return n / 100;
  };
  const counts = Object.values(guests);
  if (!Number.isFinite(baseRate) || baseRate < 0 || guests.adults < 1 || counts.some((n) => !Number.isInteger(n) || n < 0)) throw Error("Informe quantidades válidas de hóspedes e pets.");
  const start = new Date(`${checkIn}T00:00:00Z`), end = new Date(`${checkOut}T00:00:00Z`);
  const nights = (end.getTime() - start.getTime()) / 86400000;
  if (!Number.isInteger(nights) || nights < 1 || nights > 366 || start.toISOString().slice(0, 10) !== checkIn || end.toISOString().slice(0, 10) !== checkOut) throw Error("Informe um período válido de até 366 noites.");
  const holidays = new Set((settings["holidays"] ?? "").split("\n").map((d) => d.trim()).filter(Boolean));
  const childFactor = (guests.children + Math.max(0, (guests.infants ?? 0) - 1)) * percent("child_rate");
  const petFactor = guests.petSmall * percent("pet_small") + guests.petMedium * percent("pet_medium") + guests.petLarge * percent("pet_large");
  const days = Array.from({ length: nights }, (_, i) => {
    const day = new Date(start.getTime() + i * 86400000);
    const date = day.toISOString().slice(0, 10);
    // The original panel charges Friday and Saturday nights, without stacking holidays.
    const weekend = day.getUTCDay() === 5 || day.getUTCDay() === 6;
    const holiday = holidays.has(date);
    const surcharge = Math.max(weekend ? percent("weekend_percent") : 0, holiday ? percent("holiday_percent") : 0);
    const adultRate = baseRate * (1 + surcharge);
    // Without breakfast the adult rate stays strictly the base; only child/pet rules apply.
    const extraDiscount = !breakfast ? 0 : adjustment(adultRate, settings["extra_adult_discount"] ?? "10", settings["extra_adult_discount_type"]);
    const adults = money(adultRate + (guests.adults - 1) * (adultRate - extraDiscount)), children = money(adultRate * childFactor), pets = money(adultRate * petFactor);
    return { date, surcharge: surcharge * 100, adults, children, pets, total: money(adults + children + pets) };
  });
  return { nights, days, breakfast, baseRate, total: money(days.reduce((sum, day) => sum + day.total, 0)) };
}
/** Host promotional discount (% or R$ per stay), then PIX (%) on the final value. */
export function finalPrice(total: number, rawSettings: Record<string, string>, breakfast = true) {
  const settings = withPricingDefaults(rawSettings);
  const pct = (key: string) => { const n = decimalNumber(settings[key] ?? "0"); return Number.isFinite(n) && n > 0 ? Math.min(n, 100) / 100 : 0; };
  const promo = !breakfast ? 0 : money(adjustment(total, settings["desconto_promocional"] || "0", settings["desconto_promocional_tipo"]));
  const withPromo = money(total - promo);
  const pix = money(withPromo * pct("desconto_pix"));
  return { promo, total: withPromo, pix, totalPix: money(withPromo - pix) };
}

/** Partner company discount (%) applied to a manual reservation's total. */
export function companyDiscount(total: number, percent: number) {
  const pct = Number.isFinite(percent) ? Math.min(Math.max(percent, 0), 100) : 0;
  return money(total * (1 - pct / 100));
}
