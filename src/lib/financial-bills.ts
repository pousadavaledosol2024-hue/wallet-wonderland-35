import type { Tables } from "@/integrations/supabase/types";
import type { Transaction } from "@/components/financeiro/transaction-dialog";

/**
 * Contas a pagar e a receber (fatia da P13 — Financeiro completo, v1).
 *
 * Uma conta é um compromisso futuro com vencimento: luz, fornecedor,
 * salário, repasse a receber. Hoje "pendente" é só um status solto num
 * lançamento manual, sem credor nem baixa — por isso nada vencia de fato.
 *
 * Regras:
 * - A conta NUNCA vira dinheiro duas vezes: a baixa cria UM lançamento
 *   pago em transactions e preenche `transaction_id` na conta. O UNIQUE
 *   em transaction_id + a checagem antes de inserir impedem o duplo
 *   clique de duplicar o dinheiro.
 * - "Vencido" é DERIVADO (due_date < hoje e não pago), nunca guardado —
 *   não precisa de job de atualização. O status guardado só é
 *   a_vencer/pago/cancelado (o CHECK aceita 'vencido' por compatibilidade,
 *   mas o código nunca o escreve).
 * - A baixa NÃO vincula ao turno do Caixa: é registro financeiro, não
 *   movimento de turno. Vincular travaria a baixa com o caixa fechado e
 *   misturaria o dinheiro físico do turno com o registro contábil — o
 *   Caixa continua separado, como hoje.
 * - Estorno do lançamento de uma conta baixada REABRE a conta (status
 *   volta a a_vencer, paid_at/paid_amount/transaction_id limpos). A
 *   reabertura acontece dentro da RPC reverse_transaction (migration
 *   0068) quando ela já está aplicada; no preview, o diálogo de estorno
 *   faz a reabertura pelo cliente (ver ReversalDialog).
 * - Lançamentos pendentes existentes NÃO viram contas sozinhos: a tela
 *   lista os pendentes com "Transformar em conta" — decisão uma a uma,
 *   porque pendente hoje pode ser rascunho.
 */

export type FinancialBill = Tables<"financial_bills">;
export type BillKind = "pagar" | "receber";
export type BillDisplayStatus = "a_vencer" | "vencido" | "pago" | "cancelado";

export function billDisplayStatus(
  bill: Pick<FinancialBill, "status" | "due_date">,
  today: string,
): BillDisplayStatus {
  if (bill.status === "pago" || bill.status === "cancelado") return bill.status;
  return bill.due_date < today ? "vencido" : "a_vencer";
}

export function isOverdue(
  bill: Pick<FinancialBill, "status" | "due_date">,
  today: string,
): boolean {
  return billDisplayStatus(bill, today) === "vencido";
}

/** Só baixa conta aberta (a vencer ou vencida) e ainda sem lançamento. */
export function canSettleBill(
  bill: Pick<FinancialBill, "status" | "due_date" | "transaction_id">,
  today: string,
): boolean {
  if (bill.transaction_id) return false;
  const status = billDisplayStatus(bill, today);
  return status === "a_vencer" || status === "vencido";
}

export function canEditBill(bill: Pick<FinancialBill, "status" | "transaction_id">): boolean {
  return bill.status !== "pago" && !bill.transaction_id;
}

export function canCancelBill(bill: Pick<FinancialBill, "status" | "transaction_id">): boolean {
  return bill.status !== "pago" && bill.status !== "cancelado" && !bill.transaction_id;
}

export interface BillTotals {
  aPagar: number;
  aReceber: number;
  vencidoPagar: number;
  vencidoReceber: number;
  pagoPagar: number;
  pagoReceber: number;
}

export function billTotals(bills: FinancialBill[], today: string): BillTotals {
  const totals: BillTotals = {
    aPagar: 0,
    aReceber: 0,
    vencidoPagar: 0,
    vencidoReceber: 0,
    pagoPagar: 0,
    pagoReceber: 0,
  };
  for (const bill of bills) {
    const status = billDisplayStatus(bill, today);
    const amount = Number(bill.amount);
    if (bill.kind === "pagar") {
      if (status === "a_vencer") totals.aPagar += amount;
      if (status === "vencido") totals.vencidoPagar += amount;
      if (status === "pago") totals.pagoPagar += amount;
    } else {
      if (status === "a_vencer") totals.aReceber += amount;
      if (status === "vencido") totals.vencidoReceber += amount;
      if (status === "pago") totals.pagoReceber += amount;
    }
  }
  return totals;
}

/**
 * Payload do lançamento criado pela baixa. A conta a pagar vira despesa
 * paga; a conta a receber vira receita paga; a data é a data da baixa.
 */
export function buildSettlementTransaction(
  bill: FinancialBill,
  opts: { paidAt: string; paymentMethod: string | null; userId: string },
): Omit<Transaction, "id" | "created_at" | "updated_at"> {
  return {
    type: bill.kind === "pagar" ? "despesa" : "receita",
    category: bill.category,
    description: `Baixa de conta — ${bill.description}`,
    amount: Number(bill.amount),
    due_date: opts.paidAt,
    status: "pago",
    payment_method: opts.paymentMethod,
    business_unit: bill.business_unit,
    user_id: opts.userId,
    cash_register_id: null,
    order_id: null,
    reservation_id: null,
  };
}

/** Payload que reabre a conta quando o lançamento da baixa é estornado. */
export function reopenBillPayload(): Pick<
  FinancialBill,
  "status" | "paid_at" | "paid_amount" | "transaction_id" | "payment_method"
> {
  return {
    status: "a_vencer",
    paid_at: null,
    paid_amount: null,
    transaction_id: null,
    payment_method: null,
  };
}

const BILL_STATUS_LABEL: Record<BillDisplayStatus, string> = {
  a_vencer: "A vencer",
  vencido: "Vencido",
  pago: "Pago",
  cancelado: "Cancelado",
};

/** CSV das contas no mesmo padrão do Financeiro (`;` + BOM UTF-8, pt-BR). */
export function billsToCsv(bills: FinancialBill[], today: string): string {
  const header = [
    "Vencimento",
    "Descrição",
    "Credor/Devedor",
    "Categoria",
    "Valor (R$)",
    "Situação",
    "Setor",
  ];
  const rows = [...bills]
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .map((b) => [
      b.due_date.split("-").reverse().join("/"),
      b.description,
      b.counterparty || "",
      b.category,
      Number(b.amount).toFixed(2).replace(".", ","),
      BILL_STATUS_LABEL[billDisplayStatus(b, today)],
      b.business_unit,
    ]);
  const escape = (value: string) =>
    /[";\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  return `\uFEFF${[header, ...rows].map((row) => row.map(escape).join(";")).join("\r\n")}\r\n`;
}
