import { z } from "zod";
import type { Transaction } from "@/components/financeiro/transaction-dialog";
export type { Transaction };

/**
 * Estorno no Financeiro por lançamento compensatório (mesmo espírito do
 * fluxo de correção do Caixa): o original NUNCA é editado ou excluído; o
 * estorno é um novo lançamento de tipo oposto, mesmo valor e mesma data de
 * vencimento, com o motivo registrado na descrição.
 *
 * Caminho principal: RPC `reverse_transaction` (migration 0066), que trava o
 * original com SELECT ... FOR UPDATE — dois estornos simultâneos do mesmo
 * lançamento não duplicam: o segundo espera o lock e encontra o estorno já
 * registrado. A RPC também exige AAL2 quando o 2FA está ativo.
 *
 * Fallback: enquanto a migration 0066 não estiver aplicada (preview da
 * branch antes da publicação), a RPC não existe e o diálogo usa o insert
 * direto de antes (`buildReversal`). O fallback só dispara quando o erro é
 * "função não encontrada" (PGRST202); qualquer outro erro da RPC é exibido.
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

export function canReverseTransaction(
  t: Transaction,
  transactions: Transaction[],
  billTransactionIds?: ReadonlySet<string>,
): boolean {
  if (t.cash_register_id) return false; // caminho: correção do Caixa
  if (isReversalRow(t)) return false; // estorno não se estorna
  // Lançamento criado pela baixa de uma conta: é conciliado com a conta
  // (a RPC 0068 o aceita e reabre a conta); não se edita nem exclui.
  if (billTransactionIds?.has(t.id)) return !findReversal(transactions, t);
  if (!t.order_id && !t.reservation_id) return false; // não conciliado: usa Editar/Excluir
  return !findReversal(transactions, t); // sem duplo estorno
}

/**
 * Verdadeiro quando o erro do PostgREST indica que a RPC chamada não existe
 * (ainda) no banco — caso da migration 0066 antes da publicação. Qualquer
 * outro erro (ex.: "Lançamento já estornado") NÃO é ausência da função.
 */
export function isMissingFunctionError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String((error as { code: unknown }).code) : "";
  const message = "message" in error ? String((error as { message: unknown }).message) : "";
  return code === "PGRST202" || /could not find the function/i.test(message);
}
