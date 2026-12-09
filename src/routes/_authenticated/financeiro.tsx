import { Link } from "@tanstack/react-router";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AdminHeader } from "@/components/admin-header";
import { TransactionDialog, type Transaction } from "@/components/financeiro/transaction-dialog";
import { ReversalDialog } from "@/components/financeiro/reversal-dialog";
import {
  BillDialog,
  billFormFromPending,
  type BillFormValues,
} from "@/components/financeiro/bill-dialog";
import { BillSettleDialog } from "@/components/financeiro/bill-settle-dialog";
import { canReverseTransaction, findReversal, isReversalRow } from "@/lib/finance-corrections";
import { downloadCsv, transactionsToCsv } from "@/lib/finance-export";
import { buildDre, dreToCsv } from "@/lib/dre";
import {
  billDisplayStatus,
  billTotals,
  billsToCsv,
  canCancelBill,
  canEditBill,
  canSettleBill,
  type BillKind,
  type FinancialBill,
} from "@/lib/financial-bills";
import { buildCashFlowProjection } from "@/lib/cash-flow-projection";
import { todayISO } from "@/lib/management";
import { CrudActions } from "@/components/crud-actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  Plus,
  Trash2,
  Undo2,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { isOtaPayment, otaPaymentSummary } from "@/lib/payment-methods";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export const Route = createFileRoute("/_authenticated/financeiro")({
  head: () => ({
    meta: [
      { title: "Financeiro — Pousada Vale do Sol" },
      {
        name: "description",
        content: "Receitas, despesas e fluxo de caixa da Pousada Vale do Sol.",
      },
      { property: "og:title", content: "Financeiro — Pousada Vale do Sol" },
      {
        property: "og:description",
        content: "Receitas, despesas e fluxo de caixa da Pousada Vale do Sol.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FinanceiroPage,
});

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function formatDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

type Section = "lancamentos" | "dre" | "pagar" | "receber" | "fluxo";

const SECTION_LABELS: Record<Section, string> = {
  lancamentos: "Lançamentos",
  dre: "DRE",
  pagar: "Contas a pagar",
  receber: "Contas a receber",
  fluxo: "Fluxo projetado",
};

function FinanceiroPage() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth()); // 0-based
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"todos" | "receita" | "despesa">("todos");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  const [reversing, setReversing] = useState<Transaction | null>(null);
  const [unit, setUnit] = useState("todos");
  const [day, setDay] = useState("");
  const [section, setSection] = useState<Section>("lancamentos");
  const [bills, setBills] = useState<FinancialBill[]>([]);
  const [billsLoading, setBillsLoading] = useState(true);
  const [billDialogOpen, setBillDialogOpen] = useState(false);
  const [billKind, setBillKind] = useState<BillKind>("pagar");
  const [editingBill, setEditingBill] = useState<FinancialBill | null>(null);
  const [billInitial, setBillInitial] = useState<BillFormValues | null>(null);
  const [transformTxId, setTransformTxId] = useState<string | null>(null);
  const [settlingBill, setSettlingBill] = useState<FinancialBill | null>(null);
  const [cancellingBill, setCancellingBill] = useState<FinancialBill | null>(null);
  const [projLoading, setProjLoading] = useState(false);
  const [projData, setProjData] = useState<{
    reservations: {
      status: string;
      check_in: string;
      check_out: string;
      total_amount: number;
      paid_amount: number;
    }[];
    orders: { status: string; total: number; amount_received: number | null }[];
    pastPaid: { type: string; amount: number; due_date: string; status: string }[];
  } | null>(null);
  const scoped = transactions.filter(
    (t) => (unit === "todos" || t.business_unit === unit) && (!day || t.due_date === day),
  );

  const monthLabel = useMemo(
    () => new Date(year, month, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }),
    [year, month],
  );

  const load = useCallback(async () => {
    setLoading(true);
    const start = new Date(year, month, 1).toISOString().slice(0, 10);
    const end = new Date(year, month + 1, 0).toISOString().slice(0, 10);
    const { data, error } = await supabase
      .from("transactions")
      .select("*")
      .gte("due_date", start)
      .lte("due_date", end)
      .order("due_date", { ascending: false });
    if (error) {
      toast.error("Erro ao carregar lançamentos.");
    } else {
      setTransactions(data ?? []);
    }
    setLoading(false);
  }, [year, month]);

  const loadBills = useCallback(async () => {
    setBillsLoading(true);
    const { data, error } = await supabase
      .from("financial_bills")
      .select("*")
      .order("due_date", { ascending: true });
    if (error) {
      toast.error("Erro ao carregar contas.");
    } else {
      setBills(data ?? []);
    }
    setBillsLoading(false);
  }, []);

  useEffect(() => {
    load();
    const channel = supabase
      .channel(`finance-${year}-${month}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "transactions" }, () => {
        void load();
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [load]);

  useEffect(() => {
    loadBills();
    const channel = supabase
      .channel("financial-bills")
      .on("postgres_changes", { event: "*", schema: "public", table: "financial_bills" }, () => {
        void loadBills();
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadBills]);

  const loadProjection = useCallback(async () => {
    setProjLoading(true);
    const today = todayISO();
    const results = await Promise.all([
      supabase
        .from("reservations")
        .select("status,check_in,check_out,total_amount,paid_amount")
        .in("status", ["pre_reserva", "confirmada", "hospedado"])
        .order("check_in"),
      supabase.from("orders").select("status,total,amount_received").eq("status", "aberta"),
      supabase
        .from("transactions")
        .select("type,amount,due_date,status")
        .eq("status", "pago")
        .lt("due_date", today),
    ]);
    const failure = results.find((r) => r.error);
    if (failure?.error) {
      toast.error("Erro ao carregar a projeção.");
    } else {
      setProjData({
        reservations: results[0].data ?? [],
        orders: results[1].data ?? [],
        pastPaid: results[2].data ?? [],
      });
    }
    setProjLoading(false);
  }, []);

  useEffect(() => {
    if (section === "fluxo" && !projData) void loadProjection();
  }, [section, projData, loadProjection]);

  function shiftMonth(delta: number) {
    const d = new Date(year, month + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth());
  }

  const totals = useMemo(() => {
    const receitas = scoped.filter((t) => t.type === "receita");
    const despesas = scoped.filter((t) => t.type === "despesa");
    const sum = (list: Transaction[]) => list.reduce((acc, t) => acc + Number(t.amount), 0);
    const recebido = sum(receitas.filter((t) => t.status === "pago"));
    const pago = sum(despesas.filter((t) => t.status === "pago"));
    const aReceber = sum(receitas.filter((t) => t.status === "pendente"));
    const aPagar = sum(despesas.filter((t) => t.status === "pendente"));
    return { recebido, pago, aReceber, aPagar, saldo: recebido - pago };
  }, [transactions, unit, day]);

  const chartData = useMemo(() => {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const map = new Map<
      number,
      { dia: number; pousada: number; lanchonete: number; geral: number; despesas: number }
    >();
    for (let d = 1; d <= daysInMonth; d++)
      map.set(d, { dia: d, pousada: 0, lanchonete: 0, geral: 0, despesas: 0 });
    for (const t of scoped) {
      if (t.status !== "pago") continue;
      const day = Number(t.due_date.slice(8, 10));
      const entry = map.get(day);
      if (entry) {
        if (t.type === "receita") {
          const key =
            t.business_unit === "lanchonete"
              ? "lanchonete"
              : t.business_unit === "geral"
                ? "geral"
                : "pousada";
          entry[key] += Number(t.amount);
        } else entry.despesas += Number(t.amount);
      }
    }
    return Array.from(map.values());
  }, [transactions, year, month, unit, day]);

  const ota = otaPaymentSummary(scoped);
  const filtered = useMemo(
    () => (filter === "todos" ? scoped : scoped.filter((t) => t.type === filter)),
    [transactions, filter, unit, day],
  );

  const dre = useMemo(() => buildDre(scoped, "todos"), [scoped]);
  const totalsBills = useMemo(() => billTotals(bills, todayISO()), [bills]);
  const billTxIds = useMemo(
    () => new Set(bills.filter((b) => b.transaction_id).map((b) => b.transaction_id as string)),
    [bills],
  );
  const projection = useMemo(() => {
    if (!projData) return null;
    return buildCashFlowProjection({
      transactions: projData.pastPaid,
      bills,
      reservations: projData.reservations,
      orders: projData.orders,
      today: todayISO(),
    });
  }, [projData, bills]);

  function openNewBill(kind: BillKind) {
    setBillKind(kind);
    setEditingBill(null);
    setBillInitial(null);
    setTransformTxId(null);
    setBillDialogOpen(true);
  }

  function openTransform(tx: Transaction) {
    setBillKind(tx.type === "despesa" ? "pagar" : "receber");
    setEditingBill(null);
    setBillInitial(billFormFromPending(tx));
    setTransformTxId(tx.id);
    setBillDialogOpen(true);
  }

  async function handleDelete() {
    if (!deleting) return;
    const { error } = await supabase.from("transactions").delete().eq("id", deleting.id);
    if (error) toast.error("Não foi possível excluir.");
    else toast.success("Lançamento excluído.");
    setDeleting(null);
    load();
  }

  async function handleCancelBill() {
    if (!cancellingBill) return;
    const { error } = await supabase
      .from("financial_bills")
      .update({ status: "cancelado" })
      .eq("id", cancellingBill.id)
      .eq("status", "a_vencer");
    if (error) toast.error("Não foi possível cancelar a conta.");
    else toast.success("Conta cancelada.");
    setCancellingBill(null);
    loadBills();
  }

  const today = todayISO();

  return (
    <div className="min-h-screen bg-background">
      <AdminHeader />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        <div className="flex justify-end">
          <Button asChild variant="outline" size="sm">
            <Link to="/fiscal">Notas fiscais / NFS-e</Link>
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={() => shiftMonth(-1)}
              aria-label="Mês anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <h2 className="min-w-40 text-center text-xl font-semibold capitalize">{monthLabel}</h2>
            <Button
              variant="outline"
              size="icon"
              onClick={() => shiftMonth(1)}
              aria-label="Próximo mês"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
          {section === "lancamentos" && (
            <Button
              onClick={() => {
                setEditing(null);
                setDialogOpen(true);
              }}
            >
              <Plus className="mr-2 h-4 w-4" />
              Novo lançamento
            </Button>
          )}
          {(section === "pagar" || section === "receber") && (
            <Button onClick={() => openNewBill(section)}>
              <Plus className="mr-2 h-4 w-4" />
              {section === "pagar" ? "Nova conta a pagar" : "Nova conta a receber"}
            </Button>
          )}
        </div>

        <Tabs value={section} onValueChange={(v) => setSection(v as Section)}>
          <TabsList className="flex h-auto flex-wrap">
            {(Object.keys(SECTION_LABELS) as Section[]).map((s) => (
              <TabsTrigger key={s} value={s}>
                {SECTION_LABELS[s]}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        {(section === "lancamentos" || section === "dre") && (
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label htmlFor="finance-unit" className="text-sm font-medium">
                Setor
              </label>
              <select
                id="finance-unit"
                className="mt-2 block h-10 rounded-md border bg-background px-3"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
              >
                <option value="todos">Todos</option>
                <option value="pousada">Hospedagem</option>
                <option value="lanchonete">Lanchonete</option>
                <option value="geral">Geral</option>
              </select>
            </div>
            <div>
              <label htmlFor="finance-day" className="text-sm font-medium">
                Dia
              </label>
              <input
                id="finance-day"
                type="date"
                className="mt-2 block h-10 rounded-md border bg-background px-3"
                value={day}
                onChange={(e) => setDay(e.target.value)}
              />
            </div>
            {day && (
              <Button variant="outline" onClick={() => setDay("")}>
                Ver mês
              </Button>
            )}
          </div>
        )}

        {section === "lancamentos" && (
          <>
            <section className="grid grid-cols-2 gap-4 border-y py-4">
              {["pousada", "lanchonete"].map((sector) => (
                <div key={sector}>
                  <p className="text-sm text-muted-foreground">
                    Receitas · {sector === "pousada" ? "Hospedagem" : "Lanchonete"}
                  </p>
                  <p className="mt-1 text-xl font-semibold">
                    {brl.format(
                      scoped
                        .filter(
                          (t) =>
                            t.type === "receita" &&
                            t.status === "pago" &&
                            t.business_unit === sector,
                        )
                        .reduce((s, t) => s + Number(t.amount), 0),
                    )}
                  </p>
                </div>
              ))}
            </section>
            <section className="space-y-2 border-b pb-4">
              <p className="text-sm text-muted-foreground">Repasses OTAs / Plataformas</p>
              <p className="text-xl font-semibold text-primary">{brl.format(ota.total)}</p>
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                {Object.entries(ota.channels).map(([channel, amount]) => (
                  <p key={channel}>
                    {channel}: <strong>{brl.format(amount)}</strong>
                  </p>
                ))}
              </div>
            </section>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Recebido
                  </CardTitle>
                  <ArrowUpCircle className="h-4 w-4 text-success" />
                </CardHeader>
                <CardContent>
                  <p className="text-xl font-bold text-success">{brl.format(totals.recebido)}</p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Pago</CardTitle>
                  <ArrowDownCircle className="h-4 w-4 text-destructive" />
                </CardHeader>
                <CardContent>
                  <p className="text-xl font-bold text-destructive">{brl.format(totals.pago)}</p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Saldo do mês
                  </CardTitle>
                  <Wallet className="h-4 w-4 text-primary" />
                </CardHeader>
                <CardContent>
                  <p
                    className={`text-xl font-bold ${totals.saldo >= 0 ? "text-primary" : "text-destructive"}`}
                  >
                    {brl.format(totals.saldo)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Pendentes
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-1">
                  <p className="text-sm">
                    <span className="text-muted-foreground">A receber: </span>
                    <span className="font-semibold text-success">
                      {brl.format(totals.aReceber)}
                    </span>
                  </p>
                  <p className="text-sm">
                    <span className="text-muted-foreground">A pagar: </span>
                    <span className="font-semibold text-destructive">
                      {brl.format(totals.aPagar)}
                    </span>
                  </p>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Movimentação diária (valores quitados)</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 4, right: 8, left: 8, bottom: 0 }}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="var(--color-border)"
                      />
                      <XAxis dataKey="dia" tickLine={false} axisLine={false} fontSize={11} />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        fontSize={11}
                        tickFormatter={(v: number) => (v >= 1000 ? `${v / 1000}k` : String(v))}
                      />
                      <Tooltip
                        formatter={(value) => brl.format(Number(value))}
                        labelFormatter={(label) => `Dia ${label}`}
                      />
                      <Bar
                        dataKey="pousada"
                        name="Hospedagem"
                        stackId="receitas"
                        fill="var(--color-primary)"
                      />
                      <Bar
                        dataKey="lanchonete"
                        name="Lanchonete"
                        stackId="receitas"
                        fill="var(--color-success)"
                      />
                      <Bar
                        dataKey="geral"
                        name="Geral"
                        stackId="receitas"
                        fill="var(--color-muted-foreground)"
                      />
                      <Bar
                        dataKey="despesas"
                        name="Despesas"
                        fill="var(--color-destructive)"
                        radius={[3, 3, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-3">
                <CardTitle className="text-base">Lançamentos</CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={filtered.length === 0}
                    onClick={() =>
                      downloadCsv(
                        `lancamentos-${year}-${String(month + 1).padStart(2, "0")}.csv`,
                        transactionsToCsv(filtered),
                      )
                    }
                  >
                    <Download className="h-3.5 w-3.5" />
                    Exportar CSV
                  </Button>
                  <Tabs value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
                    <TabsList>
                      <TabsTrigger value="todos">Todos</TabsTrigger>
                      <TabsTrigger value="receita">Receitas</TabsTrigger>
                      <TabsTrigger value="despesa">Despesas</TabsTrigger>
                    </TabsList>
                  </Tabs>
                </div>
              </CardHeader>
              <CardContent>
                {loading ? (
                  <p className="py-8 text-center text-muted-foreground">Carregando...</p>
                ) : filtered.length === 0 ? (
                  <p className="py-8 text-center text-muted-foreground">
                    Nenhum lançamento neste mês. Clique em "Novo lançamento" para começar.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Data</TableHead>
                          <TableHead>Descrição</TableHead>
                          <TableHead>Categoria</TableHead>
                          <TableHead>Setor</TableHead>
                          <TableHead>Situação</TableHead>
                          <TableHead className="text-right">Valor</TableHead>
                          <TableHead className="w-20" />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filtered.map((t) => (
                          <TableRow key={t.id}>
                            <TableCell className="whitespace-nowrap">
                              {formatDate(t.due_date)}
                            </TableCell>
                            <TableCell className="max-w-64">
                              <p className="truncate">{t.description}</p>
                              {t.payment_method && (
                                <p className="break-words text-xs text-muted-foreground">
                                  {t.payment_method}
                                </p>
                              )}
                            </TableCell>
                            <TableCell>{t.category}</TableCell>
                            <TableCell>
                              {t.business_unit === "lanchonete"
                                ? "Lanchonete"
                                : t.business_unit === "pousada"
                                  ? "Hospedagem"
                                  : "Geral"}
                            </TableCell>
                            <TableCell>
                              <Badge variant={t.status === "pago" ? "default" : "secondary"}>
                                {t.status === "pago"
                                  ? t.type === "receita"
                                    ? isOtaPayment(t.payment_method)
                                      ? "Pago via OTA"
                                      : "Recebido"
                                    : "Pago"
                                  : "Pendente"}
                              </Badge>
                            </TableCell>
                            <TableCell
                              className={`text-right font-semibold ${
                                t.type === "receita" ? "text-success" : "text-destructive"
                              }`}
                            >
                              {t.type === "receita" ? "+" : "−"} {brl.format(Number(t.amount))}
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-col items-start gap-1">
                                {isReversalRow(t) && <Badge variant="outline">Estorno</Badge>}
                                {!isReversalRow(t) && findReversal(transactions, t) && (
                                  <Badge variant="outline">Estornado</Badge>
                                )}
                                {billTxIds.has(t.id) && (
                                  <Badge variant="outline">Baixa de conta</Badge>
                                )}
                                <div className="flex items-center gap-1">
                                  <CrudActions
                                    name={t.description}
                                    disabled={
                                      Boolean(
                                        t.cash_register_id || t.order_id || t.reservation_id,
                                      ) ||
                                      isReversalRow(t) ||
                                      billTxIds.has(t.id)
                                    }
                                    reason={
                                      t.cash_register_id
                                        ? "Lançamento conciliado com o Caixa: corrija pelo Caixa (reabertura com auditoria); o lançamento financeiro vinculado é ajustado lá."
                                        : isReversalRow(t)
                                          ? "Estorno é registro de auditoria e não pode ser editado nem excluído."
                                          : billTxIds.has(t.id)
                                            ? "Lançamento criado pela baixa de uma conta: para corrigir, estorne o lançamento — a conta é reaberta."
                                            : "Lançamento conciliado: histórico financeiro protegido."
                                    }
                                    onEdit={() => {
                                      setEditing(t);
                                      setDialogOpen(true);
                                    }}
                                    onDelete={async () => {
                                      const { data, error } = await supabase
                                        .from("transactions")
                                        .delete()
                                        .eq("id", t.id)
                                        .select("id")
                                        .single();
                                      if (error || !data) {
                                        toast.error(
                                          "Não foi possível excluir. Lançamentos conciliados são preservados.",
                                        );
                                        throw Error("protected");
                                      }
                                      toast.success("Lançamento excluído");
                                      await load();
                                    }}
                                  />
                                  {canReverseTransaction(t, transactions, billTxIds) && (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => setReversing(t)}
                                    >
                                      <Undo2 className="h-3.5 w-3.5" />
                                      Estornar
                                    </Button>
                                  )}
                                </div>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        )}

        {section === "dre" && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <CardTitle className="text-base">DRE — {monthLabel} (regime de caixa)</CardTitle>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  downloadCsv(
                    `dre-${year}-${String(month + 1).padStart(2, "0")}.csv`,
                    dreToCsv(dre, monthLabel),
                  )
                }
              >
                <Download className="h-3.5 w-3.5" />
                Exportar CSV
              </Button>
            </CardHeader>
            <CardContent>
              <p className="mb-4 text-sm text-muted-foreground">
                Só o que foi pago entra no resultado. O resultado abaixo é igual a Recebido − Pago
                dos cartões de Lançamentos.
              </p>
              {loading ? (
                <p className="py-8 text-center text-muted-foreground">Carregando...</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableBody>
                      <TableRow>
                        <TableCell className="font-semibold">Receita bruta</TableCell>
                        <TableCell className="text-right font-semibold text-success">
                          {brl.format(dre.receitaBrutaTotal)}
                        </TableCell>
                      </TableRow>
                      {dre.receitaBruta.map((l) => (
                        <TableRow key={`r-${l.label}`}>
                          <TableCell className="pl-8 text-muted-foreground">{l.label}</TableCell>
                          <TableCell className="text-right">{brl.format(l.value)}</TableCell>
                        </TableRow>
                      ))}
                      {dre.otaTotal > 0 && (
                        <TableRow>
                          <TableCell className="pl-8 text-muted-foreground">
                            dos quais repasses OTA
                          </TableCell>
                          <TableCell className="text-right">{brl.format(dre.otaTotal)}</TableCell>
                        </TableRow>
                      )}
                      {dre.estornosDeReceita > 0 && (
                        <TableRow>
                          <TableCell className="text-muted-foreground">
                            (−) Estornos de receita
                          </TableCell>
                          <TableCell className="text-right text-destructive">
                            − {brl.format(dre.estornosDeReceita)}
                          </TableCell>
                        </TableRow>
                      )}
                      <TableRow>
                        <TableCell className="font-semibold">(=) Receita líquida</TableCell>
                        <TableCell className="text-right font-semibold">
                          {brl.format(dre.receitaLiquida)}
                        </TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-semibold">(−) Despesas</TableCell>
                        <TableCell className="text-right font-semibold text-destructive">
                          − {brl.format(dre.despesasBrutasTotal)}
                        </TableCell>
                      </TableRow>
                      {dre.despesas.map((l) => (
                        <TableRow key={`d-${l.label}`}>
                          <TableCell className="pl-8 text-muted-foreground">{l.label}</TableCell>
                          <TableCell className="text-right">− {brl.format(l.value)}</TableCell>
                        </TableRow>
                      ))}
                      {dre.estornosDeDespesa > 0 && (
                        <TableRow>
                          <TableCell className="text-muted-foreground">
                            (+) Estornos de despesa
                          </TableCell>
                          <TableCell className="text-right text-success">
                            + {brl.format(dre.estornosDeDespesa)}
                          </TableCell>
                        </TableRow>
                      )}
                      <TableRow>
                        <TableCell className="font-semibold">(=) Despesas líquidas</TableCell>
                        <TableCell className="text-right font-semibold">
                          − {brl.format(dre.despesasLiquidas)}
                        </TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-semibold">(=) Resultado do período</TableCell>
                        <TableCell
                          className={`text-right text-lg font-bold ${dre.resultado >= 0 ? "text-primary" : "text-destructive"}`}
                        >
                          {brl.format(dre.resultado)}
                        </TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="text-muted-foreground">
                          Recebido × A receber
                        </TableCell>
                        <TableCell className="text-right">
                          {brl.format(dre.recebido)} × {brl.format(dre.aReceber)}
                        </TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="text-muted-foreground">Pago × A pagar</TableCell>
                        <TableCell className="text-right">
                          {brl.format(dre.pago)} × {brl.format(dre.aPagar)}
                        </TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {(section === "pagar" || section === "receber") && (
          <BillsSection
            kind={section}
            bills={bills.filter((b) => b.kind === section)}
            totals={totalsBills}
            loading={billsLoading}
            pendingTransactions={transactions.filter(
              (t) =>
                t.status === "pendente" && t.type === (section === "pagar" ? "despesa" : "receita"),
            )}
            onNew={() => openNewBill(section)}
            onEdit={(b) => {
              setBillKind(section);
              setEditingBill(b);
              setBillInitial(null);
              setTransformTxId(null);
              setBillDialogOpen(true);
            }}
            onSettle={setSettlingBill}
            onCancel={setCancellingBill}
            onTransform={openTransform}
            onReload={loadBills}
          />
        )}

        {section === "fluxo" && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <CardTitle className="text-base">
                Fluxo de caixa projetado — próximos 90 dias
              </CardTitle>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setProjData(null);
                  void loadProjection();
                }}
              >
                Atualizar
              </Button>
            </CardHeader>
            <CardContent>
              <p className="mb-4 text-sm text-muted-foreground">
                Saldo inicial: saldo acumulado do Financeiro até ontem (só o que foi pago). Contas
                com vencimento no período entram como confirmadas; reservas futuras e comandas
                abertas entram como previstas, não confirmadas. Nada aqui cria lançamento.
              </p>
              {projLoading || !projection ? (
                <p className="py-8 text-center text-muted-foreground">Carregando...</p>
              ) : (
                <>
                  <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <div>
                      <p className="text-sm text-muted-foreground">Saldo inicial</p>
                      <p className="text-lg font-semibold">
                        {brl.format(projection.openingBalance)}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Entradas confirmadas</p>
                      <p className="text-lg font-semibold text-success">
                        {brl.format(projection.totalEntradaConfirmada)}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Saídas confirmadas</p>
                      <p className="text-lg font-semibold text-destructive">
                        {brl.format(projection.totalSaidaConfirmada)}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Saldo final previsto</p>
                      <p
                        className={`text-lg font-bold ${projection.finalBalance >= 0 ? "text-primary" : "text-destructive"}`}
                      >
                        {brl.format(projection.finalBalance)}
                      </p>
                    </div>
                  </div>
                  <p className="mb-2 text-sm text-muted-foreground">
                    Entradas previstas (reservas + comandas):{" "}
                    {brl.format(projection.totalEntradaPrevista)}
                  </p>
                  {projection.hasNegativeBalance && (
                    <p className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm font-medium text-destructive">
                      Atenção: o saldo previsto fica negativo em pelo menos um dia do período.
                    </p>
                  )}
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Período</TableHead>
                          <TableHead className="text-right">Entrar (conf.)</TableHead>
                          <TableHead className="text-right">Sair (conf.)</TableHead>
                          <TableHead className="text-right">Entrar (prev.)</TableHead>
                          <TableHead className="text-right">Saldo acumulado</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {projection.buckets.map((b) => (
                          <TableRow key={b.label + b.start}>
                            <TableCell className="whitespace-nowrap">{b.label}</TableCell>
                            <TableCell className="text-right">
                              {b.entradaConfirmada > 0 ? brl.format(b.entradaConfirmada) : "—"}
                            </TableCell>
                            <TableCell className="text-right">
                              {b.saidaConfirmada > 0 ? brl.format(b.saidaConfirmada) : "—"}
                            </TableCell>
                            <TableCell className="text-right">
                              {b.entradaPrevista > 0 ? brl.format(b.entradaPrevista) : "—"}
                            </TableCell>
                            <TableCell
                              className={`text-right font-semibold ${b.saldo < 0 ? "text-destructive" : ""}`}
                            >
                              {brl.format(b.saldo)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        )}
      </main>

      <TransactionDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        transaction={editing}
        onSaved={load}
      />

      {reversing && (
        <ReversalDialog
          original={reversing}
          onClose={() => setReversing(null)}
          onSaved={() => {
            load();
            loadBills();
          }}
        />
      )}

      <BillDialog
        open={billDialogOpen}
        onOpenChange={setBillDialogOpen}
        kind={billKind}
        bill={editingBill}
        initial={billInitial}
        transformTransactionId={transformTxId}
        onSaved={() => {
          loadBills();
          load();
        }}
      />

      {settlingBill && (
        <BillSettleDialog
          bill={settlingBill}
          onClose={() => setSettlingBill(null)}
          onSaved={() => {
            loadBills();
            load();
          }}
        />
      )}

      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir lançamento?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleting?.description}" será removido permanentemente.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!cancellingBill}
        onOpenChange={(open) => !open && setCancellingBill(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar conta?</AlertDialogTitle>
            <AlertDialogDescription>
              "{cancellingBill?.description}" será cancelada e não aparecerá mais na projeção.
              Nenhum lançamento é criado.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction onClick={handleCancelBill}>Cancelar conta</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

const BILL_STATUS_BADGE: Record<
  string,
  { variant: "default" | "secondary" | "destructive" | "outline"; label: string }
> = {
  a_vencer: { variant: "secondary", label: "A vencer" },
  vencido: { variant: "destructive", label: "Vencido" },
  pago: { variant: "default", label: "Pago" },
  cancelado: { variant: "outline", label: "Cancelado" },
};

function BillsSection({
  kind,
  bills,
  totals,
  loading,
  pendingTransactions,
  onNew,
  onEdit,
  onSettle,
  onCancel,
  onTransform,
  onReload,
}: {
  kind: BillKind;
  bills: FinancialBill[];
  totals: ReturnType<typeof billTotals>;
  loading: boolean;
  pendingTransactions: Transaction[];
  onNew: () => void;
  onEdit: (b: FinancialBill) => void;
  onSettle: (b: FinancialBill) => void;
  onCancel: (b: FinancialBill) => void;
  onTransform: (t: Transaction) => void;
  onReload: () => void;
}) {
  const today = todayISO();
  const open = bills.filter(
    (b) => billDisplayStatus(b, today) === "a_vencer" || billDisplayStatus(b, today) === "vencido",
  );
  const aVencer = kind === "pagar" ? totals.aPagar : totals.aReceber;
  const vencido = kind === "pagar" ? totals.vencidoPagar : totals.vencidoReceber;
  const pago = kind === "pagar" ? totals.pagoPagar : totals.pagoReceber;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {kind === "pagar" ? "A pagar" : "A receber"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xl font-bold">{brl.format(aVencer)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Vencido</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xl font-bold text-destructive">{brl.format(vencido)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {kind === "pagar" ? "Pago" : "Recebido"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xl font-bold text-success">{brl.format(pago)}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle className="text-base">
            {kind === "pagar" ? "Contas a pagar" : "Contas a receber"}
          </CardTitle>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={bills.length === 0}
              onClick={() => downloadCsv(`contas-${kind}.csv`, billsToCsv(bills, today))}
            >
              <Download className="h-3.5 w-3.5" />
              Exportar CSV
            </Button>
            <Button size="sm" onClick={onNew}>
              <Plus className="mr-2 h-4 w-4" />
              Nova conta
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="py-8 text-center text-muted-foreground">Carregando...</p>
          ) : bills.length === 0 ? (
            <p className="py-8 text-center text-muted-foreground">
              Nenhuma conta {kind === "pagar" ? "a pagar" : "a receber"} cadastrada.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Vencimento</TableHead>
                    <TableHead>Descrição</TableHead>
                    <TableHead>{kind === "pagar" ? "Fornecedor" : "Devedor"}</TableHead>
                    <TableHead>Categoria</TableHead>
                    <TableHead>Situação</TableHead>
                    <TableHead className="text-right">Valor</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bills.map((b) => {
                    const status = billDisplayStatus(b, today);
                    const badge = BILL_STATUS_BADGE[status];
                    return (
                      <TableRow key={b.id}>
                        <TableCell className="whitespace-nowrap">
                          {formatDate(b.due_date)}
                        </TableCell>
                        <TableCell className="max-w-64">
                          <p className="truncate">{b.description}</p>
                          {b.notes && (
                            <p className="break-words text-xs text-muted-foreground">{b.notes}</p>
                          )}
                        </TableCell>
                        <TableCell>{b.counterparty || "—"}</TableCell>
                        <TableCell>{b.category}</TableCell>
                        <TableCell>
                          <Badge variant={badge.variant}>{badge.label}</Badge>
                        </TableCell>
                        <TableCell className="text-right font-semibold">
                          {brl.format(Number(b.amount))}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            {canSettleBill(b, today) && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => onSettle(b)}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Dar baixa
                              </Button>
                            )}
                            {canEditBill(b) && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label="Editar conta"
                                onClick={() => onEdit(b)}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                            )}
                            {canCancelBill(b) && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label="Cancelar conta"
                                onClick={() => onCancel(b)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {pendingTransactions.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Lançamentos pendentes deste mês</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-4 text-sm text-muted-foreground">
              Estes lançamentos ainda não têm vencimento gerenciado. Transforme em conta para
              acompanhá-los aqui, com baixa e projeção — um de cada vez.
            </p>
            <div className="space-y-2">
              {pendingTransactions.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"
                >
                  <div>
                    <p className="font-medium">{t.description}</p>
                    <p className="text-sm text-muted-foreground">
                      {formatDate(t.due_date)} · {t.category} · {brl.format(Number(t.amount))}
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => onTransform(t)}>
                    Transformar em conta
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
      {open.length === 0 && bills.length > 0 && (
        <p className="text-sm text-muted-foreground">Nenhuma conta aberta no momento.</p>
      )}
      <div className="flex justify-end">
        <Button variant="ghost" size="sm" onClick={onReload}>
          Recarregar contas
        </Button>
      </div>
    </div>
  );
}
