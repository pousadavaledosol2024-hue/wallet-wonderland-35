import { describe, expect, it } from "vitest";
import { priceOrder, publishedMenuCategories } from "@/lib/night-menu";
import { calculateStay, companyDiscount, finalPrice } from "@/lib/pricing";

const menu = [{ id: "a", name: "X-Burguer", price: 25.5 }, { id: "b", name: "Refrigerante", price: 7 }];

describe("cardápio noturno", () => {
  it("calcula o total com os preços do servidor", () => {
    expect(priceOrder(menu, [{ id: "a", quantity: 2 }, { id: "b", quantity: 1 }]).total).toBe(58);
  });
  it("recusa item indisponível", () => {
    expect(() => priceOrder(menu, [{ id: "z", quantity: 1 }])).toThrow();
  });
});

describe("tarifas R$ 145", () => {
  const settings = { extra_adult_discount: "10", child_rate: "65", weekend_percent: "0" };
  // 2026-11-02 is a Monday.
  const stay = (g: Partial<Parameters<typeof calculateStay>[3]>) => calculateStay(145, "2026-11-02", "2026-11-03", { adults: 1, children: 0, petSmall: 0, petMedium: 0, petLarge: 0, ...g }, settings).total;
  it("adulto adicional com 10% de desconto", () => expect(stay({ adults: 2 })).toBe(275.5));
  it("1ª criança de 0 a 3 grátis, 2ª paga 65%", () => {
    expect(stay({ infants: 1 })).toBe(145);
    expect(stay({ infants: 2 })).toBe(239.25);
  });
  it("criança de 4 a 10 paga 65%", () => expect(stay({ children: 1 })).toBe(239.25));
  it("pet pequeno 20,7%", () => expect(stay({ petSmall: 1 })).toBe(175.01));
  it("PIX 3% no valor final", () => expect(finalPrice(1000, {}).totalPix).toBe(970));
  it("desconto promocional do anfitrião antes do PIX", () => expect(finalPrice(1000, { desconto_promocional: "10" })).toMatchObject({ total: 900, totalPix: 873 }));
  it("desconto da empresa parceira", () => expect(companyDiscount(500, 15)).toBe(425));
});

describe("publicação por categoria", () => {
 it("inclui uma categoria nova quando o item foi publicado", () => expect(publishedMenuCategories([{ category: "Snacks e Salgadinhos" }, { category: "Bebidas" }])).toEqual(["Bebidas", "Snacks e Salgadinhos"]));
 it("não cria seções para categorias sem produtos publicados", () => expect(publishedMenuCategories([])).toEqual([]));
 it("renomeação e itens repetidos geram apenas a categoria vigente", () => expect(publishedMenuCategories([{ category: "Gelados" }, { category: "Gelados" }])).toEqual(["Gelados"]));
});
