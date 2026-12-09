import type { Transaction } from "@/components/financeiro/transaction-dialog";
import type { FinancialBill } from "./financial-bills";
import type { Reservation } from "./management";

/**
 * Fluxo de caixa projetado (fatia da P13 — Financeiro completo, v1).
 * Só leitura: nada aqui cria lançamento, conta ou reserva.
 *
 * Fontes, nesta ordem:
 * (1) Saldo inicial = saldo acumulado de transactions PAGAS até ontem
 *     (receitas − despesas, com due_date < hoje). É o saldo financeiro,
 *     não o dinheiro do turno aberto — o Caixa físico continua separado.
 * (2) Contas a pagar/receber com vencimento no horizonte (a vencer ou
 *     vencidas). Vencidas entram no primeiro dia do horizonte: já
 *     deveriam ter entrado/saído.
 * (3) Entradas PREVISTAS, marcadas como "não confirmado", separadas das
 *     contas: saldo a receber de reservas (pre_reserva, confirmada ou
 *     hospedado, total_amount − paid_amount > 0, na data do check-in —
 *     ou hoje, se o check-in já passou) e saldo de comandas abertas
 *     (total − amount_received, hoje).
 *
 * Horizontes: 90 dias — dia a dia nos primeiros 30, semana a semana do
 * dia 31 ao 90. Cada balde carrega o saldo acumulado; saldo negativo é
 * sinalizado para o usuário agir antes de o dia chegar.
 */

export interface ProjectionBucket {
  label: string;
  start: string;
  end: string;
  entradaConfirmada: number;
  saidaConfirmada: number;
  entradaPrevista: number;
  saidaPrevista: number;
  saldo: number;
}

export interface CashFlowProjection {
  openingBalance: number;
  buckets: ProjectionBucket[];
  totalEntradaConfirmada: number;
  totalSaidaConfirmada: number;
  totalEntradaPrevista: number;
  totalSaidaPrevista: number;
  finalBalance: number;
  hasNegativeBalance: boolean;
}

export interface ProjectionInput {
  transactions: Pick<Transaction, "type" | "amount" | "due_date" | "status">[];
  bills: Pick<FinancialBill, "kind" | "amount" | "due_date" | "status" | "transaction_id">[];
  reservations: Pick<
    Reservation,
    "status" | "check_in" | "check_out" | "total_amount" | "paid_amount"
  >[];
  orders: { status: string; total: number; amount_received: number | null }[];
  today: string;
  horizonDays?: number;
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function fmt(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

export function buildCashFlowProjection(input: ProjectionInput): CashFlowProjection {
  const horizon = input.horizonDays ?? 90;
  const today = input.today;
  const end = addDays(today, horizon - 1);

  let openingBalance = 0;
  for (const t of input.transactions) {
    if (t.status !== "pago" || t.due_date >= today) continue;
    openingBalance += (t.type === "receita" ? 1 : -1) * Number(t.amount);
  }

  // Baldes: dia a dia nos primeiros 30 dias, semana a semana depois.
  const ranges: { start: string; end: string; label: string }[] = [];
  for (let d = 0; d < Math.min(30, horizon); d++) {
    const day = addDays(today, d);
    ranges.push({ start: day, end: day, label: fmt(day) });
  }
  for (let d = 30; d < horizon; d += 7) {
    const start = addDays(today, d);
    const last = addDays(today, Math.min(d + 6, horizon - 1));
    ranges.push({ start, end: last, label: `${fmt(start)} – ${fmt(last)}` });
  }

  const buckets: ProjectionBucket[] = ranges.map((r) => ({
    label: r.label,
    start: r.start,
    end: r.end,
    entradaConfirmada: 0,
    saidaConfirmada: 0,
    entradaPrevista: 0,
    saidaPrevista: 0,
    saldo: 0,
  }));

  const bucketFor = (iso: string): ProjectionBucket | null => {
    if (iso < today || iso > end) return null;
    return buckets.find((b) => iso >= b.start && iso <= b.end) ?? null;
  };

  for (const bill of input.bills) {
    if (bill.status === "pago" || bill.status === "cancelado" || bill.transaction_id) continue;
    // Vencida entra no primeiro dia: já deveria ter entrado/saído.
    const bucket = bucketFor(bill.due_date < today ? today : bill.due_date);
    if (!bucket) continue;
    if (bill.kind === "receber") bucket.entradaConfirmada += Number(bill.amount);
    else bucket.saidaConfirmada += Number(bill.amount);
  }

  for (const r of input.reservations) {
    if (!["pre_reserva", "confirmada", "hospedado"].includes(r.status)) continue;
    const balance = Number(r.total_amount) - Number(r.paid_amount);
    if (balance <= 0) continue;
    const date = r.check_in < today ? today : r.check_in;
    const bucket = bucketFor(date);
    if (bucket) bucket.entradaPrevista += balance;
  }

  for (const o of input.orders) {
    if (o.status !== "aberta") continue;
    const balance = Number(o.total) - Number(o.amount_received ?? 0);
    if (balance <= 0) continue;
    const bucket = bucketFor(today);
    if (bucket) bucket.entradaPrevista += balance;
  }

  let saldo = openingBalance;
  let totalEntradaConfirmada = 0;
  let totalSaidaConfirmada = 0;
  let totalEntradaPrevista = 0;
  let totalSaidaPrevista = 0;
  let hasNegativeBalance = openingBalance < 0;
  for (const b of buckets) {
    saldo += b.entradaConfirmada - b.saidaConfirmada + b.entradaPrevista - b.saidaPrevista;
    b.saldo = saldo;
    totalEntradaConfirmada += b.entradaConfirmada;
    totalSaidaConfirmada += b.saidaConfirmada;
    totalEntradaPrevista += b.entradaPrevista;
    totalSaidaPrevista += b.saidaPrevista;
    if (saldo < 0) hasNegativeBalance = true;
  }

  return {
    openingBalance,
    buckets,
    totalEntradaConfirmada,
    totalSaidaConfirmada,
    totalEntradaPrevista,
    totalSaidaPrevista,
    finalBalance: saldo,
    hasNegativeBalance,
  };
}
