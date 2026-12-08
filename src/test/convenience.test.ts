import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORIES, STOCK_REASONS, STOCK_UNITS, catalogCategories, inventoryDelta, parseStockNumber, stockReasonLabel } from "@/lib/convenience";

describe("conveniência e estoque", () => {
  it("traz as 15 categorias padrão pedidas", () => { expect(DEFAULT_CATEGORIES).toHaveLength(15); expect(DEFAULT_CATEGORIES).toContain("Cervejas e Destilados"); expect(DEFAULT_CATEGORIES).toContain("Farmácia / Primeiros Socorros"); expect(DEFAULT_CATEGORIES).toContain("Eletrônicos / Acessórios (cabos, carregadores, pilhas)"); });
  it("categorias criadas e as já usadas por produtos antigos continuam disponíveis", () => { const list = catalogCategories(["Souvenirs"], ["Lanches"]); expect(list).toContain("Souvenirs"); expect(list).toContain("Lanches"); });
  it("categoria renomeada não reaparece com o nome padrão antigo", () => expect(catalogCategories(["Bebidas"], [])).toEqual(["Bebidas"]));
  it("unidades de medida: un, cx, pct, kg, lt", () => expect([...STOCK_UNITS]).toEqual(["un", "cx", "pct", "kg", "lt"]));
  it("motivos de ajuste exigidos", () => expect(Object.values(STOCK_REASONS)).toEqual(["Perda / Quebra", "Validade Vencida", "Consumo Interno (Pousada/Equipe)", "Cortesia / Degustação", "Furto / Extravio", "Acerto de Inventário (contagem física)"]));
  it("compra soma, ajuste por motivo subtrai e inventário leva ao valor contado", () => { expect(inventoryDelta("compra", 5, 10)).toBe(5); expect(inventoryDelta("ajuste", 2, 10)).toBe(-2); expect(inventoryDelta("inventario", 7, 10)).toBe(-3); });
  it("quantidades aceitam vírgula e recusam negativos ou texto", () => { expect(parseStockNumber("1,5")).toBe(1.5); expect(parseStockNumber("-1")).toBeNull(); expect(parseStockNumber("abc")).toBeNull(); });
  it("movimentos antigos sem motivo aparecem como histórico anterior", () => { expect(stockReasonLabel(null)).toBe("Histórico anterior"); expect(stockReasonLabel("estorno_venda")).toBe("Estorno de venda"); });
});
