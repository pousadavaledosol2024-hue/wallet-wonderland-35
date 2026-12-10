import { isOtaPayment } from "./payment-methods";
import { isReversalRow } from "./finance-corrections";
import type { Transaction } from "@/components/financeiro/transaction-dialog";

/**
 * DRE por CAIXA (fatia da P13 — Financeiro completo, v1).
 *
 * Só o que foi pago entra no resultado: `status === "pago"`, com `due_date`
 * como data. Não há `paid_at` em transactions, então competência (receita
 * reconhecida na estadia) fica para uma etapa futura — ver PR.
 *
 * Estornos nunca somem dentro de uma categoria: linhas "Estorno — …"
 * (isReversalRow) são destacadas à parte. Um estorno de receita é um
 * lançamento de despesa e vice-versa, então:
 *   receita líquida = receita bruta − estornos de receita
 *   despesas líquidas = despesas brutas − estornos de despesa
 *   resultado = receita líquida − despesas líquidas
 * que é exatamente Recebido − Pago dos cards do Financeiro (o estorno de
 * receita está em "Pago" e o estorno de despesa em "Recebido").
 *
 * Módulo puro: nenhuma query aqui — a tela passa os lançamentos já
 * carregados (mês + setor + dia), e a DRE do mês tem que bater com os
 * cards existentes. Nada muda em transactions.
 */

export const RECEITA_CATEGORIES = ["Hospedagem", "Day use", "Alimentação", "Eventos", "Outros"];
export const DESPESA_CATEGORIES = [
  "Fornecedores",
  "Funcionários",
  "Energia/Água",
  "Manutenção",
  "Marketing",
  "Impostos",
  "Outros",
];

export interface DreLine {
  label: string;
  value: number;
}

export interface Dre {
  receitaBruta: DreLine[];
  receitaBrutaTotal: number;
  /** Repasses OTA dentro da receita bruta (sub-linha, não soma de novo). */
  otaTotal: number;
  /** Estornos de receita (lançamentos de despesa "Estorno — …"). */
  estornosDeReceita: number;
  receitaLiquida: number;
  despesas: DreLine[];
  despesasBrutasTotal: number;
  /** Estornos de despesa (lançamentos de receita "Estorno — …"). */
  estornosDeDespesa: number;
  despesasLiquidas: number;
  resultado: number;
  /** Linhas de apoio — têm que bater com os cards do Financeiro. */
  recebido: number;
  aReceber: number;
  pago: number;
  aPagar: number;
}

function orderLines(map: Map<string, number>, fixed: string[]): DreLine[] {
  const lines: DreLine[] = [];
  for (const label of fixed) {
    const value = map.get(label);
    if (value !== undefined) lines.push({ label, value });
  }
  for (const [label, value] of [...map.entries()].sort((a, b) =>
    a[0].localeCompare(b[0], "pt-BR"),
  )) {
    if (!fixed.includes(label)) lines.push({ label, value });
  }
  return lines;
}

export function buildDre(transactions: Transaction[], unit = "todos"): Dre {
  const scoped =
    unit === "todos" ? transactions : transactions.filter((t) => t.business_unit === unit);
  const sum = (list: Transaction[]) => list.reduce((acc, t) => acc + Number(t.amount), 0);

  const pago = scoped.filter((t) => t.status === "pago");
  const receitaPaga = pago.filter((t) => t.type === "receita");
  const despesaPaga = pago.filter((t) => t.type === "despesa");

  const receitaBrutaMap = new Map<string, number>();
  for (const t of receitaPaga) {
    if (isReversalRow(t)) continue;
    receitaBrutaMap.set(t.category, (receitaBrutaMap.get(t.category) ?? 0) + Number(t.amount));
  }
  const despesasMap = new Map<string, number>();
  for (const t of despesaPaga) {
    if (isReversalRow(t)) continue;
    despesasMap.set(t.category, (despesasMap.get(t.category) ?? 0) + Number(t.amount));
  }

  const receitaBrutaTotal = [...receitaBrutaMap.values()].reduce((a, b) => a + b, 0);
  const despesasBrutasTotal = [...despesasMap.values()].reduce((a, b) => a + b, 0);
  const otaTotal = sum(
    receitaPaga.filter((t) => !isReversalRow(t) && isOtaPayment(t.payment_method)),
  );
  const estornosDeReceita = sum(despesaPaga.filter(isReversalRow));
  const estornosDeDespesa = sum(receitaPaga.filter(isReversalRow));

  const receitaLiquida = receitaBrutaTotal - estornosDeReceita;
  const despesasLiquidas = despesasBrutasTotal - estornosDeDespesa;
  const resultado = receitaLiquida - despesasLiquidas;

  return {
    receitaBruta: orderLines(receitaBrutaMap, RECEITA_CATEGORIES),
    receitaBrutaTotal,
    otaTotal,
    estornosDeReceita,
    receitaLiquida,
    despesas: orderLines(despesasMap, DESPESA_CATEGORIES),
    despesasBrutasTotal,
    estornosDeDespesa,
    despesasLiquidas,
    resultado,
    recebido: sum(scoped.filter((t) => t.type === "receita" && t.status === "pago")),
    aReceber: sum(scoped.filter((t) => t.type === "receita" && t.status === "pendente")),
    pago: sum(scoped.filter((t) => t.type === "despesa" && t.status === "pago")),
    aPagar: sum(scoped.filter((t) => t.type === "despesa" && t.status === "pendente")),
  };
}

/** CSV da DRE no mesmo padrão do Financeiro (`;` + BOM UTF-8, pt-BR). */
export function dreToCsv(dre: Dre, monthLabel: string): string {
  const rows: [string, number][] = [
    [`DRE — ${monthLabel} · Receita bruta`, dre.receitaBrutaTotal],
    ...dre.receitaBruta.map((l): [string, number] => [`  ${l.label}`, l.value]),
  ];
  if (dre.otaTotal > 0) rows.push(["  dos quais repasses OTA", dre.otaTotal]);
  rows.push(["(−) Estornos de receita", -dre.estornosDeReceita]);
  rows.push(["(=) Receita líquida", dre.receitaLiquida]);
  rows.push(["(−) Despesas", -dre.despesasBrutasTotal]);
  for (const l of dre.despesas) rows.push([`  ${l.label}`, -l.value]);
  if (dre.estornosDeDespesa > 0) rows.push(["(+) Estornos de despesa", dre.estornosDeDespesa]);
  rows.push(["(=) Despesas líquidas", -dre.despesasLiquidas]);
  rows.push(["(=) Resultado do período", dre.resultado]);
  rows.push(["Recebido (apoio)", dre.recebido]);
  rows.push(["A receber (apoio)", dre.aReceber]);
  rows.push(["Pago (apoio)", dre.pago]);
  rows.push(["A pagar (apoio)", dre.aPagar]);
  const escape = (value: string) =>
    /[";\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  const lines = [
    ["Item", "Valor (R$)"],
    ...rows.map(([label, value]) => [label, value.toFixed(2).replace(".", ",")]),
  ];
  return `\uFEFF${lines.map((row) => row.map(escape).join(";")).join("\r\n")}\r\n`;
}
