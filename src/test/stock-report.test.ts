import { describe, expect, it } from "vitest";
import {
  buildInventory,
  buildMovementsReport,
  buildReplenishmentTrails,
  buildSalesReport,
  inPeriod,
  linkProductsToStockItems,
  inventoryToCsv,
  periodFor,
  replenishmentToCsv,
  spDate,
  type MovementInput,
  type StockItemInput,
} from "@/lib/stock-report";

const item = (over: Partial<StockItemInput>): StockItemInput => ({
  id: "i1",
  name: "Água mineral",
  sector: "Lanchonete",
  unit: "un",
  quantity: 10,
  unitCost: 1.5,
  minStock: 5,
  salePrice: 4,
  ...over,
});

describe("inventário", () => {
  it("valoriza a custo e a preço de venda, com alertas e totais", () => {
    const report = buildInventory([
      item({}),
      item({ id: "i2", name: "Toalha", sector: "Pousada", quantity: 0, unitCost: 20, minStock: 2, salePrice: null }),
      item({ id: "i3", name: "Café", quantity: 3, unitCost: 0, minStock: 5, salePrice: null }),
    ]);
    expect(report.totalAtCost).toBe(15);
    expect(report.totalAtSale).toBe(40);
    expect(report.zeroCount).toBe(1);
    expect(report.lowCount).toBe(2);
    expect(report.missingCostCount).toBe(1);
    expect(report.rows.find((r) => r.id === "i3")?.missingCost).toBe(true);
    expect(report.bySector).toHaveLength(2);
    expect(inventoryToCsv(report)).toContain("sem custo");
  });
});

describe("período America/Sao_Paulo", () => {
  it("usa a data local, não UTC", () => {
    // 2026-12-13T01:30Z ainda é 12/12 em São Paulo (UTC-3).
    expect(spDate("2026-12-13T01:30:00Z")).toBe("2026-12-12");
    const now = new Date("2026-12-12T15:00:00Z");
    expect(periodFor("hoje", now)).toEqual({ start: "2026-12-12", end: "2026-12-12" });
    expect(periodFor("7dias", now)).toEqual({ start: "2026-12-06", end: "2026-12-12" });
    expect(periodFor("mes", now)).toEqual({ start: "2026-12-01", end: "2026-12-12" });
    expect(inPeriod("2026-12-13T01:30:00Z", periodFor("hoje", now))).toBe(true);
    expect(
      periodFor("personalizado", now, { start: "2026-12-10", end: "2026-12-01" }),
    ).toEqual({ start: "2026-12-01", end: "2026-12-10" });
  });
});

describe("vendas, CMV e lucro", () => {
  it("calcula lucro/margem e exclui produto sem custo do lucro", () => {
    const report = buildSalesReport(
      [
        { productId: "p1", productName: "Água", quantity: 10, revenue: 40, discountShare: 4, origin: "PDV" },
        { productId: "p2", productName: "Misto", quantity: 2, revenue: 30, discountShare: 0, origin: "Cardápio" },
        { productId: "p3", productName: "Brinde", quantity: 1, revenue: 10, discountShare: 0, origin: "PDV" },
        { productId: null, productName: "Avulso", quantity: 1, revenue: 5, discountShare: 0, origin: "PDV" },
      ],
      [
        { id: "p1", name: "Água", cost: 1.5, recipeCost: null },
        { id: "p2", name: "Misto", cost: 0, recipeCost: 6 },
        { id: "p3", name: "Brinde", cost: 0, recipeCost: null },
      ],
    );
    const agua = report.rows.find((r) => r.productName === "Água")!;
    expect(agua.revenue).toBe(36);
    expect(agua.cmv).toBe(15);
    expect(agua.profit).toBe(21);
    expect(agua.margin).toBeCloseTo(58.33, 1);
    // Receita da receita (ingredientes) quando não há custo no produto.
    expect(report.rows.find((r) => r.productName === "Misto")?.cmv).toBe(12);
    expect(report.missingCostProducts).toEqual(
      expect.arrayContaining(["Brinde", "Avulso"]),
    );
    expect(report.revenue).toBe(81);
    expect(report.cmv).toBe(27);
    expect(report.profit).toBe(39);
    expect(report.missingCostRevenue).toBe(15);
    expect(report.byOrigin[0]).toEqual({ origin: "PDV", revenue: 51 });
  });
});

const movement = (over: Partial<MovementInput>): MovementInput => ({
  ingredientId: "i1",
  itemName: "Água mineral",
  unit: "un",
  movementType: "saida",
  reason: "venda",
  quantity: 1,
  balanceBefore: null,
  balanceAfter: null,
  totalCost: 1.5,
  unitCost: 1.5,
  createdAt: "2026-12-10T12:00:00Z",
  ...over,
});

describe("movimentações", () => {
  it("agrupa por motivo com sinal e valores", () => {
    const report = buildMovementsReport([
      movement({ movementType: "entrada", reason: "compra", quantity: 24, totalCost: 36 }),
      movement({ quantity: 10, totalCost: 15 }),
      movement({ reason: "perda_quebra", quantity: 2, totalCost: 3 }),
      movement({ reason: "inventario", movementType: "ajuste", quantity: -1, totalCost: 1.5 }),
    ]);
    expect(report.purchasesValue).toBe(36);
    expect(report.lossesValue).toBe(3);
    expect(report.adjustmentsValue).toBe(1.5);
    expect(report.groups.find((g) => g.key === "venda")?.quantity).toBe(-10);
    expect(report.entries).toBe(24);
    expect(report.exits).toBe(13);
  });
});

describe("última reposição e saídas depois dela", () => {
  it("reconstrói saldo após reposição menos saídas = atual", () => {
    const trails = buildReplenishmentTrails(
      [item({ quantity: 12 })],
      [
        movement({ movementType: "entrada", reason: "cadastro", quantity: 5, balanceBefore: 0, balanceAfter: 5, createdAt: "2026-12-01T12:00:00Z" }),
        movement({ quantity: 5, balanceBefore: 5, balanceAfter: 0, createdAt: "2026-12-02T12:00:00Z" }),
        movement({ movementType: "entrada", reason: "compra", quantity: 24, balanceBefore: 0, balanceAfter: 24, totalCost: 36, createdAt: "2026-12-05T12:00:00Z" }),
        movement({ quantity: 10, balanceBefore: 24, balanceAfter: 14, createdAt: "2026-12-06T12:00:00Z" }),
        movement({ reason: "perda_quebra", quantity: 2, balanceBefore: 14, balanceAfter: 12, createdAt: "2026-12-07T12:00:00Z" }),
      ],
    );
    const trail = trails[0];
    expect(trail.lastEntry?.label).toContain("Compra");
    expect(trail.lastEntry?.quantity).toBe(24);
    expect(trail.lastEntry?.balanceAfter).toBe(24);
    expect(trail.exitsAfterTotal).toBe(12);
    expect(trail.exitsAfter.map((e) => e.label)).toEqual(
      expect.arrayContaining(["Venda", "Perda / Quebra"]),
    );
    expect(trail.expectedQuantity).toBe(12);
    expect(trail.matches).toBe(true);
    expect(replenishmentToCsv(trails)).toContain("sim");
  });

  it("sinaliza divergência e falta de dados sem inventar", () => {
    const [divergent] = buildReplenishmentTrails(
      [item({ quantity: 9 })],
      [
        movement({ movementType: "entrada", reason: "compra", quantity: 10, balanceBefore: 0, balanceAfter: 10 }),
        movement({ quantity: 3, balanceBefore: 10, balanceAfter: 7 }),
      ],
    );
    expect(divergent.matches).toBe(false);
    expect(divergent.note).toContain("difere");

    const [noEntry] = buildReplenishmentTrails(
      [item({ quantity: 2 })],
      [movement({ quantity: 1 })],
    );
    expect(noEntry.lastEntry).toBeNull();
    expect(noEntry.matches).toBeNull();
    expect(noEntry.note).toContain("Sem reposição");

    const [legacy] = buildReplenishmentTrails(
      [item({ quantity: 8 })],
      [
        movement({ movementType: "entrada", reason: "compra", quantity: 10, balanceBefore: null, balanceAfter: null }),
        movement({ quantity: 2 }),
      ],
    );
    expect(legacy.exitsAfterTotal).toBe(2);
    expect(legacy.matches).toBeNull();
    expect(legacy.note).toContain("sem saldo gravado");
  });
});

describe("vínculo item de estoque → produto", () => {
  const base = (over: object) => ({
    id: "i1", name: "Heineken", sector: "Lanchonete", unit: "un",
    quantity: 10, unitCost: 0, minStock: 2, ...over,
  });
  it("traz preço e custo por receita 1:1 e por nome, sem inventar", () => {
    const items = linkProductsToStockItems(
      [base({}), base({ id: "i2", name: "Skol" }), base({ id: "i3", name: "Toalha" })],
      [
        { id: "p1", name: "Heineken long neck", price: 10, cost: 4.89, stockIngredientId: null },
        { id: "p2", name: " skol ", price: 8, cost: 3.39, stockIngredientId: null },
      ],
      [{ productId: "p1", ingredientId: "i1", quantity: 1 }],
    );
    expect(items[0]).toMatchObject({ salePrice: 10, productCost: 4.89 });
    expect(items[1]).toMatchObject({ salePrice: 8, productCost: 3.39 });
    expect(items[2]).toMatchObject({ salePrice: null, productCost: null });
    const report = buildInventory(items);
    expect(report.totalAtSale).toBe(180);
    expect(report.rows.find((r) => r.id === "i1")?.missingCost).toBe(false);
    expect(report.rows.find((r) => r.id === "i1")?.valueAtCost).toBeCloseTo(48.9);
  });
  it("vínculo direto tem prioridade e custo próprio vence o do produto", () => {
    const [linked] = linkProductsToStockItems(
      [base({ unitCost: 5 })],
      [{ id: "p1", name: "Outro", price: 10, cost: 4.89, stockIngredientId: "i1" }],
      [],
    );
    expect(linked.salePrice).toBe(10);
    expect(buildInventory([linked]).rows[0].unitCost).toBe(5);
  });
  it("liga por código de barras idêntico único, mesmo com nomes diferentes", () => {
    const [fanta] = linkProductsToStockItems(
      [base({ name: "Refrigerante Laranja Fanta Lata 350ml", quantity: 6, unitCost: 3.39, barcode: "7894900030013" })],
      [{ id: "p1", name: "Refrigerante Lata Fanta", price: 8, cost: 3.39, stockIngredientId: null, barcode: "7894900030013" }],
      [],
    );
    expect(fanta).toMatchObject({ salePrice: 8, productCost: 3.39 });
    expect(buildInventory([fanta]).totalAtSale).toBe(48);
  });
  it("código de barras duplicado não liga", () => {
    const duplicatedProduct = linkProductsToStockItems(
      [base({ name: "Fanta estoque", barcode: "7894900030013" })],
      [
        { id: "p1", name: "Fanta A", price: 8, cost: 3.39, stockIngredientId: null, barcode: "7894900030013" },
        { id: "p2", name: "Fanta B", price: 9, cost: 3.5, stockIngredientId: null, barcode: "7894900030013" },
      ],
      [],
    );
    expect(duplicatedProduct[0]).toMatchObject({ salePrice: null, productCost: null });
    const duplicatedItem = linkProductsToStockItems(
      [
        base({ name: "Fanta estoque 1", barcode: "7894900030013" }),
        base({ id: "i2", name: "Fanta estoque 2", barcode: "7894900030013" }),
      ],
      [{ id: "p1", name: "Refrigerante Lata Fanta", price: 8, cost: 3.39, stockIngredientId: null, barcode: "7894900030013" }],
      [],
    );
    expect(duplicatedItem[0].salePrice).toBeNull();
    expect(duplicatedItem[1].salePrice).toBeNull();
  });
});

describe("fronteiras de período", () => {
  it("data pura e timestamp sem fuso não voltam um dia", () => {
    expect(spDate("2026-12-12")).toBe("2026-12-12");
    expect(spDate("2026-12-05T12:44:00")).toBe("2026-12-05");
    expect(spDate("2026-12-05 12:44:00")).toBe("2026-12-05");
  });
  it("inclui o dia inicial inteiro dos últimos 7 dias", () => {
    const period = periodFor("7dias", new Date("2026-12-12T15:00:00Z"));
    expect(period).toEqual({ start: "2026-12-06", end: "2026-12-12" });
    expect(inPeriod("2026-12-06T00:30:00-03:00", period)).toBe(true);
    expect(inPeriod("2026-12-06T12:44:00", period)).toBe(true);
    expect(inPeriod("2026-12-05T23:59:00-03:00", period)).toBe(false);
    expect(inPeriod("2026-12-12T23:59:00-03:00", period)).toBe(true);
  });
});
