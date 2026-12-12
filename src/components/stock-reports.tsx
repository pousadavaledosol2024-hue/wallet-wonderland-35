import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Download, Printer } from "lucide-react";
import { toast } from "sonner";
import type { Tables } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { money } from "@/lib/operations";
import { downloadCsv } from "@/lib/finance-export";
import {
  buildInventory,
  buildMovementsReport,
  buildReplenishmentTrails,
  buildSalesReport,
  inPeriod,
  linkProductsToStockItems,
  inventoryToCsv,
  movementsToCsv,
  periodFor,
  replenishmentToCsv,
  salesToCsv,
  spDate,
  type MovementInput,
  type PeriodPreset,
  type SaleLineInput,
} from "@/lib/stock-report";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Props = {
  ingredients: Tables<"ingredients">[];
  products: Tables<"products">[];
  stockMovements: Tables<"stock_movements">[];
};

const qty = (value: number) =>
  value.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const dateBr = (iso: string) => spDate(iso).split("-").reverse().join("/");

/**
 * Área de relatórios da tela Estoque: inventário valorizado, vendas com
 * CMV/lucro/margem, movimentações do período e trilha da última reposição.
 * Somente leitura sobre os dados existentes.
 */
export function StockReports({ ingredients, products, stockMovements }: Props) {
  const [preset, setPreset] = useState<PeriodPreset>("mes");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const period = periodFor(preset, new Date(), {
    start: customStart,
    end: customEnd,
  });

  const salesQuery = useQuery({
    queryKey: ["stock-report-sales"],
    queryFn: async () => {
      const [orders, items, recipes] = await Promise.all([
        supabase
          .from("orders")
          .select("id, status, origin, discount, subtotal, closed_at, created_at")
          .eq("status", "fechada"),
        supabase.from("order_items").select("*"),
        supabase.from("product_ingredients").select("*"),
      ]);
      if (orders.error || items.error || recipes.error) {
        throw Error("Não foi possível carregar as vendas.");
      }
      return {
        orders: orders.data ?? [],
        items: items.data ?? [],
        recipes: recipes.data ?? [],
      };
    },
  });

  const itemInputs = useMemo(
    () =>
      linkProductsToStockItems(
        ingredients.map((i) => ({
          id: i.id,
          name: i.name,
          sector: i.business_unit === "pousada" ? "Pousada" : "Lanchonete",
          unit: i.unit,
          quantity: Number(i.stock_quantity),
          unitCost: Number(i.unit_cost),
          minStock: Number(i.min_stock),
          barcode: i.barcode,
        })),
        products.map((p) => ({
          id: p.id,
          name: p.name,
          price: Number(p.price),
          cost: Number(p.cost),
          stockIngredientId: p.stock_ingredient_id,
          barcode: p.barcode,
        })),
        (salesQuery.data?.recipes ?? []).map((r) => ({
          productId: r.product_id,
          ingredientId: r.ingredient_id,
          quantity: Number(r.quantity),
        })),
      ),
    [ingredients, products, salesQuery.data],
  );

  const inventory = useMemo(() => buildInventory(itemInputs), [itemInputs]);

  const movementInputs = useMemo<MovementInput[]>(() => {
    const nameById = new Map(ingredients.map((i) => [i.id, i]));
    return stockMovements.map((m) => ({
      ingredientId: m.ingredient_id,
      itemName: nameById.get(m.ingredient_id)?.name ?? "Item removido",
      unit: nameById.get(m.ingredient_id)?.unit ?? "un",
      movementType: m.movement_type,
      reason: m.movement_reason,
      quantity: Number(m.quantity),
      balanceBefore: m.balance_before === null ? null : Number(m.balance_before),
      balanceAfter: m.balance_after === null ? null : Number(m.balance_after),
      totalCost: m.total_cost === null ? null : Number(m.total_cost),
      unitCost: m.unit_cost === null ? null : Number(m.unit_cost),
      createdAt: m.created_at,
    }));
  }, [ingredients, stockMovements]);

  const movements = useMemo(
    () =>
      buildMovementsReport(
        movementInputs.filter((m) => inPeriod(m.createdAt, period)),
      ),
    [movementInputs, period.start, period.end],
  );

  const trails = useMemo(
    () => buildReplenishmentTrails(itemInputs, movementInputs),
    [itemInputs, movementInputs],
  );

  const sales = useMemo(() => {
    if (!salesQuery.data) return null;
    const { orders, items, recipes } = salesQuery.data;
    const ingredientCost = new Map(
      ingredients.map((i) => [i.id, Number(i.unit_cost)]),
    );
    const recipeCost = new Map<string, number>();
    for (const line of recipes) {
      const cost = ingredientCost.get(line.ingredient_id) ?? 0;
      recipeCost.set(
        line.product_id,
        (recipeCost.get(line.product_id) ?? 0) + cost * Number(line.quantity),
      );
    }
    const orderById = new Map(orders.map((o) => [o.id, o]));
    const lines: SaleLineInput[] = [];
    for (const item of items) {
      const order = orderById.get(item.order_id);
      if (!order) continue;
      const when = order.closed_at ?? order.created_at;
      if (!inPeriod(when, period)) continue;
      const revenue =
        item.total === null
          ? Number(item.quantity) * Number(item.unit_price)
          : Number(item.total);
      const discountShare =
        Number(order.subtotal) > 0
          ? (Number(order.discount) * revenue) / Number(order.subtotal)
          : 0;
      lines.push({
        productId: item.product_id,
        productName: item.product_name,
        quantity: Number(item.quantity),
        revenue,
        discountShare,
        origin: order.origin === "cardapio" ? "Cardápio" : "PDV",
      });
    }
    return buildSalesReport(
      lines,
      products.map((p) => ({
        id: p.id,
        name: p.name,
        cost: Number(p.cost),
        recipeCost: recipeCost.get(p.id) ?? null,
      })),
    );
  }, [salesQuery.data, ingredients, products, period.start, period.end]);

  const periodLabel = `${dateBr(period.start)} a ${dateBr(period.end)}`;

  return (
    <section className="min-w-0 space-y-6 border-t pt-6" aria-label="Relatórios de estoque">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Relatórios de estoque e vendas</h2>
          <p className="text-sm text-muted-foreground">
            Inventário valorizado, lucro das vendas e movimentações. Vendas =
            comandas fechadas do PDV e pedidos do cardápio, pelo fechamento.
          </p>
        </div>
        <Button variant="outline" onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> Imprimir
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="stock-report-period">Período</Label>
          <select
            id="stock-report-period"
            className="h-10 rounded-md border bg-background px-3 text-sm"
            value={preset}
            onChange={(e) => setPreset(e.target.value as PeriodPreset)}
          >
            <option value="hoje">Hoje</option>
            <option value="7dias">Últimos 7 dias</option>
            <option value="mes">Mês atual</option>
            <option value="personalizado">Personalizado</option>
          </select>
        </div>
        {preset === "personalizado" && (
          <>
            <div className="space-y-1">
              <Label htmlFor="stock-report-start">De</Label>
              <Input
                id="stock-report-start"
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="stock-report-end">Até</Label>
              <Input
                id="stock-report-end"
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
              />
            </div>
          </>
        )}
        <p className="pb-2 text-sm text-muted-foreground">{periodLabel}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard label="Valor em estoque (a custo)" value={money(inventory.totalAtCost)} />
        <SummaryCard label="Valor a preço de venda" value={money(inventory.totalAtSale)} />
        <SummaryCard
          label="Itens para repor"
          value={`${inventory.lowCount} de ${inventory.items}`}
          hint={inventory.zeroCount ? `${inventory.zeroCount} zerado(s)` : undefined}
        />
        <SummaryCard
          label="Lucro bruto no período"
          value={sales ? money(sales.profit) : "…"}
          hint={
            sales?.margin !== null && sales
              ? `Margem ${sales.margin.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`
              : undefined
          }
        />
      </div>
      {inventory.missingCostCount > 0 && (
        <p className="flex items-center gap-2 text-sm text-amber-600">
          <AlertTriangle className="h-4 w-4" />
          {inventory.missingCostCount} item(ns) sem custo cadastrado — o valor
          em estoque deles entra como zero até cadastrar o custo.
        </p>
      )}

      <ReportBlock
        title="Inventário"
        onCsv={() => downloadCsv("inventario-estoque.csv", inventoryToCsv(inventory))}
      >
        <div className="max-w-full overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm [&_td]:whitespace-nowrap [&_td]:pr-3 [&_th]:whitespace-nowrap [&_th]:pr-3">
            <thead>
              <tr className="border-b text-left">
                <th className="py-2">Produto</th><th>Setor</th><th>Qtd.</th>
                <th>Custo unit.</th><th>Valor a custo</th><th>Preço venda</th>
                <th>Valor a venda</th><th>Situação</th>
              </tr>
            </thead>
            <tbody>
              {inventory.rows.map((row) => (
                <tr key={row.id} className="border-b">
                  <td className="py-2">{row.name}</td>
                  <td>{row.sector}</td>
                  <td>{qty(row.quantity)} {row.unit}</td>
                  <td>{row.missingCost ? "sem custo" : money(row.unitCost)}</td>
                  <td>{money(row.valueAtCost)}</td>
                  <td>{row.salePrice === null ? "—" : money(row.salePrice)}</td>
                  <td>{row.valueAtSale === null ? "—" : money(row.valueAtSale)}</td>
                  <td>
                    {row.zero ? (
                      <Badge variant="destructive">Zerado</Badge>
                    ) : row.low ? (
                      <Badge variant="outline">Repor</Badge>
                    ) : (
                      "Regular"
                    )}
                  </td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td className="py-2">Total</td><td colSpan={3} />
                <td>{money(inventory.totalAtCost)}</td><td />
                <td>{money(inventory.totalAtSale)}</td><td />
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-sm text-muted-foreground">
          {inventory.bySector
            .map((s) => `${s.sector}: ${s.items} itens, ${money(s.totalAtCost)} a custo`)
            .join(" · ")}
        </p>
      </ReportBlock>

      <ReportBlock
        title={`Vendas e lucro — ${periodLabel}`}
        onCsv={() =>
          sales
            ? downloadCsv("vendas-lucro-estoque.csv", salesToCsv(sales, period))
            : toast.info("Vendas ainda carregando.")
        }
      >
        {salesQuery.isLoading && <p className="text-sm">Carregando vendas…</p>}
        {salesQuery.isError && (
          <p className="text-sm text-destructive">Não foi possível carregar as vendas.</p>
        )}
        {sales && (
          <>
            <p className="text-sm text-muted-foreground">
              Receita {money(sales.revenue)} · CMV {money(sales.cmv)} · Lucro
              bruto {money(sales.profit)}
              {sales.margin !== null &&
                ` · Margem ${sales.margin.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}
              {sales.byOrigin.length > 0 &&
                ` · ${sales.byOrigin.map((o) => `${o.origin} ${money(o.revenue)}`).join(" · ")}`}
              . Desconto da comanda rateado por item; acréscimo não entra na
              receita por produto.
            </p>
            {sales.missingCostProducts.length > 0 && (
              <p className="flex items-center gap-2 text-sm text-amber-600">
                <AlertTriangle className="h-4 w-4" />
                Sem custo cadastrado (fora do lucro):{" "}
                {sales.missingCostProducts.join(", ")} — receita de{" "}
                {money(sales.missingCostRevenue)}.
              </p>
            )}
            <div className="max-w-full overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm [&_td]:whitespace-nowrap [&_td]:pr-3 [&_th]:whitespace-nowrap [&_th]:pr-3">
                <thead>
                  <tr className="border-b text-left">
                    <th className="py-2">Produto</th><th>Qtd. vendida</th>
                    <th>Receita</th><th>CMV</th><th>Lucro bruto</th><th>Margem</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.rows.map((row) => (
                    <tr key={row.productId ?? row.productName} className="border-b">
                      <td className="py-2">{row.productName}</td>
                      <td>{qty(row.quantity)}</td>
                      <td>{money(row.revenue)}</td>
                      <td>{row.cmv === null ? "sem custo" : money(row.cmv)}</td>
                      <td>{row.profit === null ? "—" : money(row.profit)}</td>
                      <td>
                        {row.margin === null
                          ? "—"
                          : `${row.margin.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}
                      </td>
                    </tr>
                  ))}
                  {sales.rows.length === 0 && (
                    <tr><td className="py-2" colSpan={6}>Nenhuma venda fechada no período.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </ReportBlock>

      <ReportBlock
        title={`Movimentações — ${periodLabel}`}
        onCsv={() => downloadCsv("movimentacoes-estoque.csv", movementsToCsv(movements, period))}
      >
        <p className="text-sm text-muted-foreground">
          Compras {money(movements.purchasesValue)} · Perdas{" "}
          {money(movements.lossesValue)} · Ajustes/consumo/cortesia{" "}
          {money(movements.adjustmentsValue)} (valores a custo gravados na
          movimentação).
        </p>
        <div className="max-w-full overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm [&_td]:whitespace-nowrap [&_td]:pr-3 [&_th]:whitespace-nowrap [&_th]:pr-3">
            <thead>
              <tr className="border-b text-left">
                <th className="py-2">Movimentação</th><th>Registros</th>
                <th>Quantidade</th><th>Valor a custo</th>
              </tr>
            </thead>
            <tbody>
              {movements.groups.map((group) => (
                <tr key={group.key} className="border-b">
                  <td className="py-2">{group.label}</td>
                  <td>{group.count}</td>
                  <td>{group.quantity > 0 ? "+" : ""}{qty(group.quantity)}</td>
                  <td>{money(group.value)}</td>
                </tr>
              ))}
              {movements.groups.length === 0 && (
                <tr><td className="py-2" colSpan={4}>Nenhuma movimentação no período.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </ReportBlock>

      <ReportBlock
        title="Última reposição e saídas depois dela"
        onCsv={() => downloadCsv("ultima-reposicao-estoque.csv", replenishmentToCsv(trails))}
      >
        <p className="text-sm text-muted-foreground">
          Conferência por produto: saldo após a última reposição, menos as
          saídas posteriores, deve fechar com a quantidade atual. Produto
          "sem dados" ainda não tem reposição registrada no histórico — a
          trilha passa a valer das próximas reposições em diante, quando
          cada entrada e saída fica registrada.
        </p>
        <div className="max-w-full overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm [&_td]:whitespace-nowrap [&_td]:pr-3 [&_th]:whitespace-nowrap [&_th]:pr-3">
            <thead>
              <tr className="border-b text-left">
                <th className="py-2">Produto</th><th>Última reposição</th>
                <th>Saldo após</th><th>Saídas depois</th><th>Atual</th><th>Confere</th>
              </tr>
            </thead>
            <tbody>
              {trails.map((trail) => (
                <tr key={trail.itemId} className="border-b align-top">
                  <td className="py-2">{trail.itemName}</td>
                  <td>
                    {trail.lastEntry ? (
                      <>
                        {dateBr(trail.lastEntry.date)} · +
                        {qty(trail.lastEntry.quantity)} {trail.unit}
                        {trail.lastEntry.unitCost !== null &&
                          ` · ${money(trail.lastEntry.unitCost)}/un`}
                      </>
                    ) : (
                      "sem registro"
                    )}
                  </td>
                  <td>
                    {trail.lastEntry?.balanceAfter === null ||
                    trail.lastEntry === null
                      ? "—"
                      : `${qty(trail.lastEntry.balanceAfter)} ${trail.unit}`}
                  </td>
                  <td>
                    {trail.exitsAfter.length
                      ? trail.exitsAfter
                          .map((e) => `${e.label}: ${qty(e.quantity)}`)
                          .join(" · ")
                      : "nenhuma"}
                    {trail.otherEntriesAfter > 0 &&
                      ` · outras entradas: +${qty(trail.otherEntriesAfter)}`}
                  </td>
                  <td>{qty(trail.currentQuantity)} {trail.unit}</td>
                  <td>
                    {trail.matches === null ? (
                      <span className="text-muted-foreground">
                        sem dados{trail.note ? ` — ${trail.note}` : ""}
                      </span>
                    ) : trail.matches ? (
                      <Badge variant="outline">Confere</Badge>
                    ) : (
                      <Badge variant="destructive">Difere</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ReportBlock>
    </section>
  );
}

function SummaryCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string | undefined;
}) {
  return (
    <div className="rounded-lg border p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold">{value}</p>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}

function ReportBlock({
  title,
  onCsv,
  children,
}: {
  title: string;
  onCsv: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{title}</h3>
        <Button variant="outline" size="sm" onClick={onCsv}>
          <Download className="h-4 w-4" /> CSV
        </Button>
      </div>
      {children}
    </div>
  );
}
