import { z } from "zod";
import type { Transaction } from "@/components/financeiro/transaction-dialog";
export type { Transaction };

/**
 * Estorno no Financeiro por lançamento compensatório (mesmo espírito do
 * fluxo de correção do Caixa, sem RPC): o original NUNCA é editado ou
 * excluído; o estorno é um novo lançamento de tipo oposto, mesmo valor e
 * mesma data de vencimento, com o motivo registrado na descrição.
 * Limitação conhecida: sem RPC com row lock, dois estornos simultâneos do
 * mesmo lançamento poderiam duplicar (a UI checa antes de inserir).
 * Follow-up: RPC `reverse_transaction` + migration Drizzle.
 */

export const reversalReason = z.string().trim().min(1, "Informe o motivo").max(500);

export function reversalDescription(original: Transaction, reason: string): string {
  return `Estorno — ${original.description} (orig. ${original.id.slice(0, 8)}) · Motivo: ${reason}`;
}

export function isReversalRow(t: Transaction): boolean {
  return t.description.startsWith("Estorno — ");
}

export function buildReversal(original: Transaction, reason: string, userId: string) {
  return {
    type: original.type === "receita" ? "despesa" : "receita",
    category: original.category,
    description: reversalDescription(original, reason),
    amount: Number(original.amount),
    due_date: original.due_date,
    status: original.status,
    payment_method: original.payment_method,
    business_unit: original.business_unit,
    user_id: userId,
  };
}

export function findReversal(
  transactions: Transaction[],
  original: Transaction,
): Transaction | undefined {
  return transactions.find(
    (t) =>
      isReversalRow(t) &&
      t.type !== original.type &&
      Number(t.amount) === Number(original.amount) &&
      t.description.includes(original.id.slice(0, 8)),
  );
}

export function canReverseTransaction(t: Transaction, transactions: Transaction[]): boolean {
  if (t.cash_register_id) return false; // caminho: correção do Caixa
  if (isReversalRow(t)) return false; // estorno não se estorna
  if (!t.order_id && !t.reservation_id) return false; // não conciliado: usa Editar/Excluir
  return !findReversal(transactions, t); // sem duplo estorno
}
