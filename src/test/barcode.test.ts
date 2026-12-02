import { describe, expect, it } from "vitest";
import { barcodeForSave, barcodeProblem, catalogCode, externalDescription, findByCode, gtinCheckDigitValid, matchesCatalogSearch, normalizeInternalCode } from "@/lib/barcode";

const items = [
  { name: "Refrigerante Coca-Cola 2Lt", barcode: "7894900011517", internal_code: null },
  { name: "Água Mineral", barcode: null, internal_code: "INT-0021" },
  { name: "Pão de hambúrguer", barcode: null, internal_code: "INT-0003" },
];

describe("barcode (EAN/GTIN)", () => {
  it("accepts real EAN-13, EAN-8 and UPC-A codes by check digit", () => {
    expect(gtinCheckDigitValid("7894900011517")).toBe(true);
    expect(gtinCheckDigitValid("96385074")).toBe(true);
    expect(gtinCheckDigitValid("036000291452")).toBe(true);
  });
  it("rejects a misread digit, letters and wrong lengths", () => {
    expect(barcodeProblem("7894900011518")).toMatch(/dígito verificador/);
    expect(barcodeProblem("78949A0011517")).toMatch(/apenas números/);
    expect(barcodeProblem("1234567")).toMatch(/8, 12, 13 ou 14/);
  });
  it("is optional and stored without spaces or hyphens", () => {
    expect(barcodeProblem("")).toBeNull();
    expect(barcodeForSave("  ")).toBeNull();
    expect(barcodeForSave("789 4900-011517")).toBe("7894900011517");
  });
});

describe("internal codes", () => {
  it("normalizes quick typing to the INT-0001 format", () => {
    expect(normalizeInternalCode("int-21")).toBe("INT-0021");
    expect(normalizeInternalCode("INT0003")).toBe("INT-0003");
    expect(normalizeInternalCode("Pão")).toBeNull();
  });
  it("shows the barcode when present, otherwise the internal code", () => {
    expect(catalogCode(items[0]!)).toBe("7894900011517");
    expect(catalogCode(items[1]!)).toBe("INT-0021");
  });
});

describe("finding items by code", () => {
  it("finds the exact item for a scanned barcode or typed internal code", () => {
    expect(findByCode(items, "7894900011517")?.name).toBe("Refrigerante Coca-Cola 2Lt");
    expect(findByCode(items, "int-3")?.name).toBe("Pão de hambúrguer");
    expect(findByCode(items, "7894900000000")).toBeNull();
  });
  it("searches by name without accents and by part of a code", () => {
    expect(items.filter((i) => matchesCatalogSearch(i, "agua")).map((i) => i.name)).toEqual(["Água Mineral"]);
    expect(items.filter((i) => matchesCatalogSearch(i, "0011517")).map((i) => i.name)).toEqual(["Refrigerante Coca-Cola 2Lt"]);
    expect(items.filter((i) => matchesCatalogSearch(i, "INT-0021")).map((i) => i.name)).toEqual(["Água Mineral"]);
  });
});

describe("public database description", () => {
  it("uses the Portuguese name and adds brand and size only when missing", () => {
    expect(externalDescription({ product_name_pt: "Refrigerante Coca-Cola 2Lt", brands: "Coca-Cola", quantity: "2l" })).toBe("Refrigerante Coca-Cola 2Lt");
    expect(externalDescription({ product_name: "Biscoito recheado", brands: "Passatempo, Nestlé", quantity: "130 g" })).toBe("Biscoito recheado Passatempo 130 g");
    expect(externalDescription({ product_name: "  " })).toBeNull();
  });
});
