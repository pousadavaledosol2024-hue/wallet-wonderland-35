import type { Transaction } from "@/components/financeiro/transaction-dialog";

/**
 * Exportação dos lançamentos do Financeiro para CSV (fatia viável da P13:
 * a DRE, as contas a pagar/receber com vencimentos e o fluxo projetado
 * continuam fora do escopo — são telas novas, não uma exportação).
 * Separador `;` e BOM UTF-8, para abrir direto no Excel em pt-BR.
 * Exporta exatamente o que a tela está mostrando (mês, setor, dia e filtro
 * de tipo aplicados); o arquivo nunca inventa lançamentos.
 */
export function transactionsToCsv(transactions: Transaction[]): string {
  const header = [
    "Data",
    "Descrição",
    "Categoria",
    "Tipo",
    "Valor (R$)",
    "Situação",
    "Pagamento",
    "Setor",
  ];
  const rows = [...transactions]
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .map((t) => [
      t.due_date.split("-").reverse().join("/"),
      t.description,
      t.category,
      t.type === "receita" ? "Receita" : "Despesa",
      Number(t.amount).toFixed(2).replace(".", ","),
      t.status === "pago" ? "Pago" : "Pendente",
      t.payment_method ?? "",
      t.business_unit,
    ]);
  const escape = (value: string) =>
    /[";\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  return `\uFEFF${[header, ...rows].map((row) => row.map(escape).join(";")).join("\r\n")}\r\n`;
}

/** Baixa o CSV no navegador (não envia nada para nenhum servidor). */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
