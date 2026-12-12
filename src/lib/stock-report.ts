import { stockReasonLabel } from "@/lib/convenience";

/**
 * Relatórios de gestão de estoque (inventário, vendas/lucro e movimentações).
 * Funções puras sobre os dados já existentes — nenhuma tabela nova:
 * - itens de estoque: ingredients (quantidade, custo unitário, mínimo, setor);
 * - produtos: products (preço, custo, vínculo stock_ingredient_id e receita
 *   em product_ingredients);
 * - vendas: orders fechadas (PDV e cardápio) + order_items;
 * - movimentações: stock_movements (motivo classificado e custo gravados
 *   pelo trigger prepare_stock_ledger).
 * Custo ausente nunca é inventado: o item entra marcado "sem custo" e fica
 * fora do CMV/lucro, com aviso na tela.
 */

export type StockItemInput = {
  id: string;
  name: string;
  sector: string;
  unit: string;
  quantity: number;
  unitCost: number;
  minStock: number;
  /** Preço de venda do produto vinculado (conveniência), quando houver. */
  salePrice: number | null;
  /** Custo do produto vinculado, usado quando o item não tem custo próprio. */
  productCost?: number | null;
  /** Código de barras do item, para ligar ao produto de mesmo código. */
  barcode?: string | null;
};

export type InventoryRow = StockItemInput & {
  valueAtCost: number;
  valueAtSale: number | null;
  low: boolean;
  zero: boolean;
  missingCost: boolean;
};

export type InventoryReport = {
  rows: InventoryRow[];
  totalAtCost: number;
  totalAtSale: number;
  items: number;
  lowCount: number;
  zeroCount: number;
  missingCostCount: number;
  bySector: { sector: string; items: number; totalAtCost: number }[];
};


export type LinkedProductInput = {
  id: string;
  name: string;
  price: number;
  cost: number;
  stockIngredientId: string | null;
  barcode?: string | null;
};

export type RecipeLineInput = {
  productId: string;
  ingredientId: string;
  quantity: number;
};

const normalizeName = (name: string) =>
  name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/\s+/g, " ");

const normalizeBarcode = (barcode: string | null | undefined) =>
  (barcode ?? "").replace(/\D/g, "") || null;

/**
 * Liga item de estoque ao produto de venda para trazer preço e custo.
 * Ordem: vínculo direto (stock_ingredient_id), código de barras idêntico
 * único dos dois lados (um só produto e um só item com o código — cadastro
 * antigo com nomes diferentes, ex.: "Refrigerante Laranja Fanta Lata 350ml"
 * × "Refrigerante Lata Fanta"), receita 1:1 (produto cuja única linha de
 * receita é este item) e nome idêntico único. Código duplicado não liga.
 * Preço/custo da receita são divididos pela quantidade da linha. Sem
 * ligação segura, salePrice fica null (nunca inventado).
 */
export function linkProductsToStockItems(
  items: Omit<StockItemInput, "salePrice" | "productCost">[],
  products: LinkedProductInput[],
  recipes: RecipeLineInput[],
): StockItemInput[] {
  const byStockId = new Map<string, LinkedProductInput>();
  for (const product of products) {
    if (product.stockIngredientId && !byStockId.has(product.stockIngredientId)) {
      byStockId.set(product.stockIngredientId, product);
    }
  }
  const linesByProduct = new Map<string, RecipeLineInput[]>();
  for (const line of recipes) {
    const list = linesByProduct.get(line.productId) ?? [];
    list.push(line);
    linesByProduct.set(line.productId, list);
  }
  const productById = new Map(products.map((p) => [p.id, p]));
  const byRecipe = new Map<string, { product: LinkedProductInput; quantity: number }>();
  for (const [productId, lines] of linesByProduct) {
    if (lines.length !== 1) continue;
    const line = lines[0]!;
    const product = productById.get(productId);
    if (!product || !(Number(line.quantity) > 0)) continue;
    const current = byRecipe.get(line.ingredientId);
    // Prefere a receita 1:1 exata quando há mais de um produto.
    if (!current || (Number(line.quantity) === 1 && current.quantity !== 1)) {
      byRecipe.set(line.ingredientId, { product, quantity: Number(line.quantity) });
    }
  }
  const byName = new Map<string, LinkedProductInput[]>();
  for (const product of products) {
    const key = normalizeName(product.name);
    byName.set(key, [...(byName.get(key) ?? []), product]);
  }
  const productsByBarcode = new Map<string, LinkedProductInput[]>();
  for (const product of products) {
    const code = normalizeBarcode(product.barcode);
    if (code) productsByBarcode.set(code, [...(productsByBarcode.get(code) ?? []), product]);
  }
  const itemsByBarcode = new Map<string, number>();
  for (const item of items) {
    const code = normalizeBarcode(item.barcode);
    if (code) itemsByBarcode.set(code, (itemsByBarcode.get(code) ?? 0) + 1);
  }
  return items.map((item) => {
    const direct = byStockId.get(item.id);
    if (direct) {
      return { ...item, salePrice: Number(direct.price) || null, productCost: Number(direct.cost) || null };
    }
    const code = normalizeBarcode(item.barcode);
    const coded = code ? (productsByBarcode.get(code) ?? []) : [];
    if (code && coded.length === 1 && itemsByBarcode.get(code) === 1) {
      return { ...item, salePrice: Number(coded[0]!.price) || null, productCost: Number(coded[0]!.cost) || null };
    }
    const recipe = byRecipe.get(item.id);
    if (recipe) {
      return {
        ...item,
        salePrice: Number(recipe.product.price) / recipe.quantity || null,
        productCost: Number(recipe.product.cost) / recipe.quantity || null,
      };
    }
    const named = byName.get(normalizeName(item.name)) ?? [];
    if (named.length === 1) {
      return { ...item, salePrice: Number(named[0]!.price) || null, productCost: Number(named[0]!.cost) || null };
    }
    return { ...item, salePrice: null, productCost: null };
  });
}

export function buildInventory(items: StockItemInput[]): InventoryReport {
  const rows = items
    .map((item) => {
      const quantity = Number(item.quantity) || 0;
      const ownCost = Number(item.unitCost) || 0;
      const linkedCost = Number(item.productCost ?? 0) || 0;
      const unitCost = ownCost > 0 ? ownCost : linkedCost;
      return {
        ...item,
        quantity,
        unitCost,
        valueAtCost: quantity * unitCost,
        valueAtSale:
          item.salePrice === null ? null : quantity * Number(item.salePrice),
        low: quantity <= Number(item.minStock || 0),
        zero: quantity <= 0,
        missingCost: unitCost <= 0,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const sectors = new Map<string, { sector: string; items: number; totalAtCost: number }>();
  for (const row of rows) {
    const entry = sectors.get(row.sector) ?? { sector: row.sector, items: 0, totalAtCost: 0 };
    entry.items += 1;
    entry.totalAtCost += row.valueAtCost;
    sectors.set(row.sector, entry);
  }
  return {
    rows,
    totalAtCost: rows.reduce((sum, r) => sum + r.valueAtCost, 0),
    totalAtSale: rows.reduce((sum, r) => sum + (r.valueAtSale ?? 0), 0),
    items: rows.length,
    lowCount: rows.filter((r) => r.low).length,
    zeroCount: rows.filter((r) => r.zero).length,
    missingCostCount: rows.filter((r) => r.missingCost).length,
    bySector: [...sectors.values()].sort((a, b) => a.sector.localeCompare(b.sector, "pt-BR")),
  };
}

/** Data (AAAA-MM-DD) de um instante no fuso da pousada. */
export function spDate(iso: string | Date): string {
  // Data pura (AAAA-MM-DD) e timestamp sem fuso já estão no relógio local:
  // converter via Date trataria como UTC e voltaria um dia em São Paulo.
  if (typeof iso === "string") {
    const naive = iso.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](?!.*(?:Z|[+-]\d{2}:?\d{2}$))|$)/);
    if (naive) return naive[1]!;
  }
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(typeof iso === "string" ? new Date(iso) : iso);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export type PeriodPreset = "hoje" | "7dias" | "mes" | "personalizado";
export type Period = { start: string; end: string };

function shiftDate(date: string, days: number): string {
  const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + days));
  return shifted.toISOString().slice(0, 10);
}

export function periodFor(
  preset: PeriodPreset,
  now: Date,
  custom?: Period,
): Period {
  const today = spDate(now);
  if (preset === "hoje") return { start: today, end: today };
  if (preset === "7dias") return { start: shiftDate(today, -6), end: today };
  if (preset === "mes") return { start: `${today.slice(0, 8)}01`, end: today };
  const start = custom?.start || today;
  const end = custom?.end || today;
  return start <= end ? { start, end } : { start: end, end: start };
}

export function inPeriod(iso: string, period: Period): boolean {
  const date = spDate(iso);
  return date >= period.start && date <= period.end;
}

export type SaleLineInput = {
  productId: string | null;
  productName: string;
  quantity: number;
  /** Receita bruta da linha (quantidade × preço unitário cobrado). */
  revenue: number;
  /** Desconto do pedido já rateado nesta linha (0 quando não houver). */
  discountShare: number;
  origin: string;
};

export type ProductCostInput = {
  id: string;
  name: string;
  /** Custo cadastrado no produto; 0 = não cadastrado. */
  cost: number;
  /** Custo da receita (soma ingrediente × custo), quando houver receita. */
  recipeCost: number | null;
};

export type SalesRow = {
  productId: string | null;
  productName: string;
  quantity: number;
  revenue: number;
  /** null quando o produto não tem custo cadastrado nem receita com custo. */
  cmv: number | null;
  profit: number | null;
  margin: number | null;
};

export type SalesReport = {
  rows: SalesRow[];
  quantity: number;
  revenue: number;
  /** CMV/lucro/margem só das linhas com custo conhecido. */
  cmv: number;
  profit: number;
  margin: number | null;
  revenueWithCost: number;
  missingCostRevenue: number;
  missingCostProducts: string[];
  byOrigin: { origin: string; revenue: number }[];
};

/** Custo unitário do produto: cadastro primeiro, receita depois. */
export function productUnitCost(product: ProductCostInput | undefined): number | null {
  if (!product) return null;
  if (Number(product.cost) > 0) return Number(product.cost);
  if (product.recipeCost !== null && product.recipeCost > 0) return product.recipeCost;
  return null;
}

export function buildSalesReport(
  lines: SaleLineInput[],
  products: ProductCostInput[],
): SalesReport {
  const byId = new Map(products.map((p) => [p.id, p]));
  const grouped = new Map<string, SalesRow & { missing: boolean }>();
  const origins = new Map<string, number>();
  for (const line of lines) {
    const revenue = Number(line.revenue) - Number(line.discountShare || 0);
    const key = line.productId ?? `nome:${line.productName}`;
    const row =
      grouped.get(key) ??
      ({
        productId: line.productId,
        productName: line.productName,
        quantity: 0,
        revenue: 0,
        cmv: 0,
        profit: null,
        margin: null,
        missing: false,
      } as SalesRow & { missing: boolean });
    row.quantity += Number(line.quantity) || 0;
    row.revenue += revenue;
    const unitCost = productUnitCost(line.productId ? byId.get(line.productId) : undefined);
    if (unitCost === null) row.missing = true;
    else row.cmv = (row.cmv ?? 0) + unitCost * (Number(line.quantity) || 0);
    grouped.set(key, row);
    origins.set(line.origin, (origins.get(line.origin) ?? 0) + revenue);
  }
  const rows: SalesRow[] = [...grouped.values()]
    .map(({ missing, ...row }) => {
      if (missing) return { ...row, cmv: null, profit: null, margin: null };
      const profit = row.revenue - (row.cmv ?? 0);
      return {
        ...row,
        profit,
        margin: row.revenue > 0 ? (profit / row.revenue) * 100 : null,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);
  const withCost = rows.filter((r) => r.cmv !== null);
  const revenueWithCost = withCost.reduce((s, r) => s + r.revenue, 0);
  const cmv = withCost.reduce((s, r) => s + (r.cmv ?? 0), 0);
  const profit = revenueWithCost - cmv;
  return {
    rows,
    quantity: rows.reduce((s, r) => s + r.quantity, 0),
    revenue: rows.reduce((s, r) => s + r.revenue, 0),
    cmv,
    profit,
    margin: revenueWithCost > 0 ? (profit / revenueWithCost) * 100 : null,
    revenueWithCost,
    missingCostRevenue: rows
      .filter((r) => r.cmv === null)
      .reduce((s, r) => s + r.revenue, 0),
    missingCostProducts: rows.filter((r) => r.cmv === null).map((r) => r.productName),
    byOrigin: [...origins.entries()]
      .map(([origin, revenue]) => ({ origin, revenue }))
      .sort((a, b) => b.revenue - a.revenue),
  };
}

export type MovementInput = {
  ingredientId?: string;
  itemName: string;
  unit: string;
  movementType: string;
  reason: string | null;
  quantity: number;
  balanceBefore: number | null;
  balanceAfter: number | null;
  totalCost: number | null;
  unitCost?: number | null;
  createdAt: string;
};

export type MovementGroup = {
  key: string;
  label: string;
  count: number;
  /** Soma dos deltas com sinal (entrada positiva, saída negativa). */
  quantity: number;
  /** Soma dos custos gravados na movimentação. */
  value: number;
};

export type MovementsReport = {
  groups: MovementGroup[];
  entries: number;
  exits: number;
  purchasesValue: number;
  lossesValue: number;
  adjustmentsValue: number;
};

const LOSS_REASONS = new Set(["perda_quebra", "validade_vencida", "furto_extravio"]);

/** Delta com sinal, espelhando o trigger prepare_stock_ledger. */
export function movementDelta(movement: MovementInput): number {
  if (movement.balanceBefore !== null && movement.balanceAfter !== null) {
    return Number(movement.balanceAfter) - Number(movement.balanceBefore);
  }
  const quantity = Number(movement.quantity) || 0;
  if (movement.movementType === "entrada") return Math.abs(quantity);
  if (movement.movementType === "ajuste") return quantity;
  return -Math.abs(quantity);
}

export function buildMovementsReport(movements: MovementInput[]): MovementsReport {
  const groups = new Map<string, MovementGroup>();
  let entries = 0;
  let exits = 0;
  for (const movement of movements) {
    const key = movement.reason ?? "historico";
    const group =
      groups.get(key) ??
      { key, label: stockReasonLabel(movement.reason), count: 0, quantity: 0, value: 0 };
    const delta = movementDelta(movement);
    group.count += 1;
    group.quantity += delta;
    group.value += Number(movement.totalCost ?? 0);
    groups.set(key, group);
    if (delta > 0) entries += delta;
    else exits += -delta;
  }
  const valueOf = (keys: string[]) =>
    keys.reduce((sum, key) => sum + (groups.get(key)?.value ?? 0), 0);
  return {
    groups: [...groups.values()].sort((a, b) => b.count - a.count),
    entries,
    exits,
    purchasesValue: valueOf(["compra"]),
    lossesValue: valueOf([...LOSS_REASONS]),
    adjustmentsValue: valueOf(["inventario", "consumo_interno", "cortesia"]),
  };
}

export type ReplenishmentTrail = {
  itemId: string;
  itemName: string;
  unit: string;
  currentQuantity: number;
  /** Última reposição/entrada (compra ou estoque inicial), se houver registro. */
  lastEntry: {
    date: string;
    label: string;
    quantity: number;
    unitCost: number | null;
    totalCost: number | null;
    /** Saldo logo após a reposição, quando gravado. */
    balanceAfter: number | null;
  } | null;
  /** Saídas posteriores à última reposição, agrupadas por motivo. */
  exitsAfter: { label: string; count: number; quantity: number; value: number }[];
  exitsAfterTotal: number;
  /** Entradas posteriores que não são reposição (ex.: estorno de venda). */
  otherEntriesAfter: number;
  /** Saldo após a reposição + movimentações posteriores, quando reconstruível. */
  expectedQuantity: number | null;
  /** true/false quando dá para conferir; null quando falta dado. */
  matches: boolean | null;
  note: string | null;
};

const ENTRY_REASONS = new Set(["compra", "cadastro"]);

/**
 * Por item: última reposição registrada e o que saiu depois dela, para
 * conferir "saldo após a reposição − saídas = quantidade atual".
 * Sem saldo gravado (histórico antigo) ou sem reposição, sinaliza em vez
 * de inventar a reconstrução.
 */
export function buildReplenishmentTrails(
  items: StockItemInput[],
  movements: MovementInput[],
): ReplenishmentTrail[] {
  const byItem = new Map<string, MovementInput[]>();
  for (const movement of movements) {
    if (!movement.ingredientId) continue;
    const list = byItem.get(movement.ingredientId) ?? [];
    list.push(movement);
    byItem.set(movement.ingredientId, list);
  }
  return items
    .map((item) => {
      const history = [...(byItem.get(item.id) ?? [])].sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt),
      );
      const currentQuantity = Number(item.quantity) || 0;
      let entryIndex = -1;
      history.forEach((movement, index) => {
        if (movement.reason && ENTRY_REASONS.has(movement.reason) && movementDelta(movement) > 0) {
          entryIndex = index;
        }
      });
      if (entryIndex === -1) {
        return {
          itemId: item.id,
          itemName: item.name,
          unit: item.unit,
          currentQuantity,
          lastEntry: null,
          exitsAfter: [],
          exitsAfterTotal: 0,
          otherEntriesAfter: 0,
          expectedQuantity: null,
          matches: null,
          note: history.length
            ? "Sem reposição registrada no histórico; saídas não reconstruídas."
            : "Sem movimentações registradas.",
        };
      }
      const entry = history[entryIndex]!;
      const after = history.slice(entryIndex + 1);
      const exits = new Map<string, { label: string; count: number; quantity: number; value: number }>();
      let exitsAfterTotal = 0;
      let otherEntriesAfter = 0;
      let deltaAfter = 0;
      for (const movement of after) {
        const delta = movementDelta(movement);
        deltaAfter += delta;
        if (delta < 0) {
          exitsAfterTotal += -delta;
          const label = stockReasonLabel(movement.reason);
          const group = exits.get(label) ?? { label, count: 0, quantity: 0, value: 0 };
          group.count += 1;
          group.quantity += -delta;
          group.value += Number(movement.totalCost ?? 0);
          exits.set(label, group);
        } else if (delta > 0) {
          otherEntriesAfter += delta;
        }
      }
      const balanceAfter =
        entry.balanceAfter === null ? null : Number(entry.balanceAfter);
      const expectedQuantity = balanceAfter === null ? null : balanceAfter + deltaAfter;
      const matches =
        expectedQuantity === null
          ? null
          : Math.abs(expectedQuantity - currentQuantity) < 0.001;
      return {
        itemId: item.id,
        itemName: item.name,
        unit: item.unit,
        currentQuantity,
        lastEntry: {
          date: entry.createdAt,
          label: stockReasonLabel(entry.reason),
          quantity: movementDelta(entry),
          unitCost: entry.unitCost == null ? null : Number(entry.unitCost),
          totalCost: entry.totalCost === null ? null : Number(entry.totalCost),
          balanceAfter,
        },
        exitsAfter: [...exits.values()].sort((a, b) => b.quantity - a.quantity),
        exitsAfterTotal,
        otherEntriesAfter,
        expectedQuantity,
        matches,
        note:
          balanceAfter === null
            ? "Reposição antiga sem saldo gravado; conferência indisponível."
            : matches === false
              ? "Saldo reconstruído difere do atual — conferir movimentações."
              : null,
      };
    })
    .sort((a, b) => a.itemName.localeCompare(b.itemName, "pt-BR"));
}

const csvEscape = (value: string) =>
  /[";\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
const csvNumber = (value: number | null) =>
  value === null ? "" : value.toFixed(2).replace(".", ",");

function toCsv(header: string[], rows: string[][]): string {
  return `\uFEFF${[header, ...rows].map((row) => row.map(csvEscape).join(";")).join("\r\n")}\r\n`;
}

export function inventoryToCsv(report: InventoryReport): string {
  return toCsv(
    ["Produto", "Setor", "Unidade", "Quantidade", "Mínimo", "Custo unitário (R$)", "Valor a custo (R$)", "Preço de venda (R$)", "Valor a preço de venda (R$)", "Situação"],
    [
      ...report.rows.map((r) => [
        r.name,
        r.sector,
        r.unit,
        csvNumber(r.quantity),
        csvNumber(r.minStock),
        r.missingCost ? "sem custo" : csvNumber(r.unitCost),
        csvNumber(r.valueAtCost),
        csvNumber(r.salePrice),
        csvNumber(r.valueAtSale),
        r.zero ? "Zerado" : r.low ? "Repor" : "Regular",
      ]),
      ["TOTAL", "", "", "", "", "", csvNumber(report.totalAtCost), "", csvNumber(report.totalAtSale), ""],
    ],
  );
}

export function salesToCsv(report: SalesReport, period: Period): string {
  return toCsv(
    ["Produto", "Quantidade vendida", "Receita (R$)", "CMV (R$)", "Lucro bruto (R$)", "Margem (%)", `Período ${period.start} a ${period.end}`],
    [
      ...report.rows.map((r) => [
        r.productName,
        csvNumber(r.quantity),
        csvNumber(r.revenue),
        r.cmv === null ? "sem custo" : csvNumber(r.cmv),
        csvNumber(r.profit),
        csvNumber(r.margin),
        "",
      ]),
      ["TOTAL", csvNumber(report.quantity), csvNumber(report.revenue), csvNumber(report.cmv), csvNumber(report.profit), csvNumber(report.margin), ""],
    ],
  );
}

export function movementsToCsv(report: MovementsReport, period: Period): string {
  return toCsv(
    ["Movimentação", "Quantidade de registros", "Quantidade (unidades, com sinal)", "Valor a custo (R$)", `Período ${period.start} a ${period.end}`],
    report.groups.map((g) => [g.label, String(g.count), csvNumber(g.quantity), csvNumber(g.value), ""]),
  );
}

export function replenishmentToCsv(trails: ReplenishmentTrail[]): string {
  return toCsv(
    ["Produto", "Última reposição", "Data", "Quantidade reposta", "Custo unitário (R$)", "Saldo após reposição", "Saídas após reposição", "Detalhe das saídas", "Outras entradas", "Quantidade atual", "Confere", "Observação"],
    trails.map((t) => [
      t.itemName,
      t.lastEntry?.label ?? "sem registro",
      t.lastEntry ? spDate(t.lastEntry.date).split("-").reverse().join("/") : "",
      csvNumber(t.lastEntry?.quantity ?? null),
      csvNumber(t.lastEntry?.unitCost ?? null),
      csvNumber(t.lastEntry?.balanceAfter ?? null),
      csvNumber(t.exitsAfterTotal),
      t.exitsAfter.map((e) => `${e.label}: ${e.quantity}`).join(" | "),
      csvNumber(t.otherEntriesAfter),
      csvNumber(t.currentQuantity),
      t.matches === null ? "sem dados" : t.matches ? "sim" : "não",
      t.note ?? "",
    ]),
  );
}
