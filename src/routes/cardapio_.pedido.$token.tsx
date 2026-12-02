import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type ReactNode } from "react";
import { Ban, History, MessageCircle, Minus, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { cancelGuestOrder, changeGuestOrder, getGuestOrder } from "@/lib/menu-orders.functions";
import { addToDraft, changeAuthor, changePayload, describeChange, draftFromItems, draftTotal, GUEST_BLOCKED_MESSAGE, guestCanChange, setDraftQuantity, type DraftLine } from "@/lib/menu-order-changes";
import { kitchenStatus, POUSADA_WHATSAPP, type KitchenStatus } from "@/lib/night-menu";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const orderOptions = (token: string) => queryOptions({
  queryKey: ["pedido-hospede", token],
  queryFn: () => getGuestOrder({ data: { token } }),
  // The guest has no live channel; a light refresh shows when the kitchen starts.
  refetchInterval: 15000,
});

export const Route = createFileRoute("/cardapio_/pedido/$token")({
  loader: ({ context, params }) => {
    if (!UUID.test(params.token)) throw notFound();
    return context.queryClient.ensureQueryData(orderOptions(params.token));
  },
  head: () => ({ meta: [
    { title: "Acompanhar pedido — Pousada Vale do Sol" },
    { name: "description", content: "Acompanhe, altere ou cancele seu pedido do cardápio noturno da Pousada Vale do Sol." },
    { property: "og:title", content: "Acompanhar pedido — Pousada Vale do Sol" },
    { property: "og:description", content: "Status do seu pedido do cardápio noturno." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: GuestOrderPage,
  errorComponent: () => <Shell><p role="alert" className="text-destructive">Não foi possível carregar o pedido agora. Atualize a página em instantes.</p></Shell>,
  notFoundComponent: () => <Shell><p className="text-muted-foreground">Pedido não encontrado. Confira o link recebido ao enviar o pedido.</p><Button asChild variant="outline"><Link to="/cardapio">Voltar ao cardápio</Link></Button></Shell>,
});

const brl = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
const time = (iso: string | null) => iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "";
type MenuItem = { id: string; nome: string; categoria: string; preco: number };

function Shell({ children }: { children: ReactNode }) {
  return <div className="min-h-screen bg-background">
    <header className="border-b bg-card"><div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4"><img src="/logo.png" alt="" className="h-10 w-10 rounded-full object-contain" /><div><h1 className="text-xl font-semibold">Seu pedido</h1><p className="text-sm text-muted-foreground">Pousada Vale do Sol · Cardápio Noturno</p></div></div></header>
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">{children}</main>
  </div>;
}

function GuestOrderPage() {
  const { token } = Route.useParams();
  const qc = useQueryClient();
  const { data: order } = useSuspenseQuery(orderOptions(token));
  const [draft, setDraft] = useState<DraftLine[] | null>(null);
  const [notes, setNotes] = useState("");
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [pick, setPick] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const change = useServerFn(changeGuestOrder);
  const cancel = useServerFn(cancelGuestOrder);
  const refresh = () => qc.invalidateQueries({ queryKey: ["pedido-hospede", token] });

  const saveMut = useMutation({
    mutationFn: (items: ReturnType<typeof changePayload>) => change({ data: { token, items, notes } }),
    onSuccess: r => { if (r.error) toast.error(r.error); else { toast.success("Pedido alterado. A cozinha já vê a nova versão."); setDraft(null); } void refresh(); },
    onError: () => toast.error("Não foi possível alterar o pedido."),
  });
  const cancelMut = useMutation({
    mutationFn: () => cancel({ data: { token } }),
    onSuccess: r => { setConfirmCancel(false); if (r.error) toast.error(r.error); else toast.success("Pedido cancelado."); void refresh(); },
    onError: () => toast.error("Não foi possível cancelar o pedido."),
  });

  const canChange = guestCanChange({ status: order.status, kitchen_status: order.kitchenStatus });
  const cancelled = order.status === "cancelada";
  const status = (order.kitchenStatus ?? "pendente") as KitchenStatus;

  function startEdit() {
    setDraft(draftFromItems(order.items)); setNotes(order.notes); setPick("");
    fetch("/api/cardapio").then(r => r.ok ? r.json() : Promise.reject()).then((m: { itens: MenuItem[] }) => setMenu(m.itens)).catch(() => toast.error("Não foi possível carregar o cardápio para incluir itens."));
  }
  function save() {
    if (!draft) return;
    try { saveMut.mutate(changePayload(draft)); } catch (e) { toast.error(e instanceof Error ? e.message : "Revise o pedido."); }
  }
  const whatsapp = `https://wa.me/${POUSADA_WHATSAPP}?text=${encodeURIComponent(`Olá! Gostaria de falar sobre o pedido nº ${order.number} do cardápio noturno.`)}`;

  return <Shell>
    <section className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0"><h2 className="text-lg font-semibold">Pedido nº {order.number}</h2><p className="text-sm text-muted-foreground">{order.customerName} · {order.place} · {time(order.openedAt)}</p></div>
        <span data-testid="status-pedido" className={`rounded px-2 py-1 text-sm font-medium ${cancelled ? "bg-destructive text-destructive-foreground" : status === "pendente" ? "bg-secondary text-secondary-foreground" : "bg-accent text-accent-foreground"}`}>{cancelled ? "Cancelado" : kitchenStatus[status]}</span>
      </div>

      {cancelled && <div role="status" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
        <p className="font-semibold">Pedido cancelado {order.cancelledBy === "hospede" ? "por você" : "pela pousada"} às {time(order.cancelledAt)}.</p>
        {order.cancelReason && <p>Motivo: {order.cancelReason}</p>}
        <p className="text-muted-foreground">Nenhum valor deste pedido será cobrado.</p>
      </div>}

      {!draft && <>
        <ul className={`space-y-1 text-sm ${cancelled ? "text-muted-foreground line-through" : ""}`}>{order.items.map(i => <li key={i.id} className="flex justify-between gap-2"><span>{i.quantity}x {i.product_name}</span><span>{brl(i.total)}</span></li>)}</ul>
        {order.notes && <p className="text-sm text-muted-foreground">Obs.: {order.notes}</p>}
        <div className="flex justify-between border-t pt-2 font-semibold"><span>{cancelled ? "Valor cobrado" : "Total"}</span><span>{brl(cancelled ? 0 : order.total)}</span></div>
      </>}

      {draft && <div className="space-y-3">
        <p className="text-sm text-muted-foreground">Ajuste as quantidades. Quantidade zero remove o item.</p>
        <ul className="space-y-2">{draft.map((l, idx) => <li key={l.itemId ?? l.productId ?? idx} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border p-2 text-sm">
          <div className="min-w-0"><p className={`font-medium ${l.quantity === 0 ? "line-through text-muted-foreground" : ""}`}>{l.name}</p><p className="text-muted-foreground">{brl(l.unitPrice)} cada</p></div>
          <div className="flex shrink-0 items-center gap-2"><Button size="icon" variant="outline" aria-label={`Diminuir ${l.name}`} onClick={() => setDraft(setDraftQuantity(draft, idx, l.quantity - 1))}><Minus className="h-4 w-4" /></Button><span className="w-6 text-center tabular-nums">{l.quantity}</span><Button size="icon" variant="outline" aria-label={`Aumentar ${l.name}`} onClick={() => setDraft(setDraftQuantity(draft, idx, l.quantity + 1))}><Plus className="h-4 w-4" /></Button></div>
        </li>)}</ul>
        {menu.length > 0 && <div className="grid gap-1.5"><Label htmlFor="add-item">Incluir item</Label><div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <select id="add-item" className="h-10 min-w-0 rounded-md border bg-background px-3 text-sm" value={pick} onChange={e => setPick(e.target.value)}><option value="">Escolha um item do cardápio</option>{menu.map(m => <option key={m.id} value={m.id}>{m.nome} · {brl(m.preco)}</option>)}</select>
          <Button variant="outline" disabled={!pick} onClick={() => { const m = menu.find(x => x.id === pick); if (m) { setDraft(addToDraft(draft, { id: m.id, name: m.nome, price: m.preco })); setPick(""); } }}><Plus className="h-4 w-4" />Incluir</Button>
        </div></div>}
        <div className="grid gap-1.5"><Label htmlFor="guest-notes">Observações</Label><Textarea id="guest-notes" maxLength={400} value={notes} onChange={e => setNotes(e.target.value)} /></div>
        <div className="flex justify-between border-t pt-2 font-semibold"><span>Novo total estimado</span><span>{brl(draftTotal(draft))}</span></div>
        <div className="grid grid-cols-2 gap-2"><Button variant="outline" disabled={saveMut.isPending} onClick={() => setDraft(null)}>Voltar</Button><Button disabled={saveMut.isPending} onClick={save}>{saveMut.isPending ? "Salvando…" : "Salvar alterações"}</Button></div>
        <p className="text-xs text-muted-foreground">Se a cozinha iniciar o preparo antes de você salvar, a alteração não será aceita.</p>
      </div>}

      {!draft && canChange && <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={startEdit}><Pencil className="h-4 w-4" />Alterar Pedido</Button>
        <Button variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive hover:text-destructive-foreground" onClick={() => setConfirmCancel(true)}><Ban className="h-4 w-4" />Cancelar Pedido</Button>
      </div>}
      {!draft && !canChange && !cancelled && <div role="note" className="space-y-2 rounded-md border border-warning/60 bg-warning/15 p-3 text-sm">
        <p className="font-medium">{GUEST_BLOCKED_MESSAGE}</p>
        <Button asChild variant="outline" size="sm"><a href={whatsapp} target="_blank" rel="noopener"><MessageCircle className="h-4 w-4" />Falar com a recepção</a></Button>
      </div>}
    </section>

    {order.history.length > 0 && <section className="space-y-2 rounded-lg border bg-card p-4"><h2 className="flex items-center gap-2 font-semibold"><History className="h-4 w-4" />Histórico do pedido</h2>
      <ul className="space-y-2 text-sm">{order.history.map((h, i) => <li key={i} className="border-t pt-2 first:border-t-0 first:pt-0">
        <p className="font-medium">{h.kind === "cancelado" ? "Cancelado" : "Alterado"} {changeAuthor(h)} às {time(h.at)}</p>
        <ul className="text-muted-foreground">{describeChange(h).map(d => <li key={d}>{d}</li>)}</ul>
        {h.kind === "alterado" && h.reason && <p className="text-muted-foreground">Motivo: {h.reason}</p>}
        {h.kind === "alterado" && h.totalBefore !== h.totalAfter && <p className="text-muted-foreground">Total: {brl(h.totalBefore)} → {brl(h.totalAfter)}</p>}
      </li>)}</ul>
    </section>}

    <Button asChild variant="outline"><Link to="/cardapio">Fazer outro pedido</Link></Button>

    <AlertDialog open={confirmCancel} onOpenChange={v => { if (!cancelMut.isPending) setConfirmCancel(v); }}><AlertDialogContent className="max-w-[calc(100%-2rem)] sm:max-w-lg">
      <AlertDialogHeader><AlertDialogTitle>Cancelar o pedido nº {order.number}?</AlertDialogTitle><AlertDialogDescription>A cozinha será avisada e nenhum valor será cobrado. Esta ação não pode ser desfeita.</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel disabled={cancelMut.isPending}>Manter pedido</AlertDialogCancel><Button variant="destructive" disabled={cancelMut.isPending} onClick={() => cancelMut.mutate()}>{cancelMut.isPending ? "Cancelando…" : "Confirmar cancelamento"}</Button></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
  </Shell>;
}
