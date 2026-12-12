import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ExternalLink, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ConfigShell, configHead } from "@/components/config-shell";
import { MenuShare } from "@/components/menu-share";
import { PushNotificationsButton } from "@/components/push-notifications-button";
import { CrudActions } from "@/components/crud-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { isCancelledOrder, kitchenStatus, menuCategories, publishedMenuCategories, type KitchenStatus } from "@/lib/night-menu";
import { parseChangeLog, staffChangeBlock } from "@/lib/menu-order-changes";
import { OrderHistory, StaffOrderCancelDialog, StaffOrderEditDialog } from "@/components/order-change-dialogs";

type Product = { id: string; name: string; description: string | null; category: string; price: number; on_menu: boolean; active: boolean };
type Order = { id: string; number: number; customer_name: string | null; table_label: string | null; total: number; kitchen_status: KitchenStatus; origin: string; order_notes: string | null; opened_at: string; reservation_id: string | null; requested_room_id: string | null; status: string; change_log: unknown; cancelled_at: string | null; cancel_reason: string | null; cancelled_by: string | null; order_items: { id: string; product_id: string | null; product_name: string; quantity: number; unit_price: number; total: number; created_at: string }[] };

const nightOptions = queryOptions({ queryKey: ["cardapio-noturno"], queryFn: async () => {
  const since = new Date(Date.now() - 36 * 3600000).toISOString();
  const [p, o] = await Promise.all([
    supabase.from("products").select("id, name, description, category, price, on_menu, active").eq("active", true).order("name"),
    supabase.from("orders").select("id, number, customer_name, table_label, total, kitchen_status, origin, order_notes, opened_at, reservation_id, requested_room_id, status, change_log, cancelled_at, cancel_reason, cancelled_by, order_items(id, product_id, product_name, quantity, unit_price, total, created_at)").not("kitchen_status", "is", null).or(`kitchen_status.in.(pendente,em_preparo),opened_at.gte.${since}`).order("opened_at", { ascending: false }).limit(100),
  ]);
  if (p.error) throw p.error; if (o.error) throw o.error;
  const orders = (o.data as unknown as Order[]).map(x => ({ ...x, order_items: [...x.order_items].sort((a, b) => a.created_at.localeCompare(b.created_at)) }));
  return { products: p.data as Product[], orders };
} });

export const Route = createFileRoute("/_authenticated/pedidos")({
  loader: ({ context }) => context.queryClient.ensureQueryData(nightOptions),
  head: () => configHead("Cardápio & Pedidos", "Cardápio noturno editável e painel de pedidos em tempo real."),
  component: PedidosPage,
});

const brl = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(v));
const tone: Record<KitchenStatus, string> = { pendente: "bg-destructive text-destructive-foreground", em_preparo: "bg-accent text-accent-foreground", entregue: "bg-secondary text-secondary-foreground", cancelado: "bg-muted text-muted-foreground" };
const empty = { name: "", description: "", category: menuCategories[0] as string, price: "" };

function PedidosPage() {
  const qc = useQueryClient();
  const { data } = useSuspenseQuery(nightOptions);
  const [form, setForm] = useState<typeof empty & { id?: string } | null>(null);
  const [charge, setCharge] = useState<{ order: Order; reservation: { id: string; guest_name: string } } | null>(null);
  const [chargeBusy, setChargeBusy] = useState(false);
  const [editing, setEditing] = useState<Order | null>(null);
  const [cancelling, setCancelling] = useState<Order | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["cardapio-noturno"] });
  useEffect(() => {
    const ch = supabase.channel(`pedidos-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => void qc.invalidateQueries({ queryKey: ["cardapio-noturno"] }))
      .on("postgres_changes", { event: "*", schema: "public", table: "order_items" }, () => void qc.invalidateQueries({ queryKey: ["cardapio-noturno"] }))
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [qc]);

  async function setStatus(o: Order, s: KitchenStatus) {
    if (isCancelledOrder(o)) { toast.error("Pedido cancelado — não pode voltar ao preparo."); return; }
    const { error } = await supabase.from("orders").update({ kitchen_status: s }).eq("id", o.id);
    if (error) { toast.error("Não foi possível atualizar o pedido."); return; }
    toast.success(s === "entregue" ? (o.reservation_id ? "Entregue e lançado na conta do quarto." : "Pedido entregue. Receba no PDV.") : "Pedido em preparo.");
    refresh();
  }
  async function reviewCharge(order: Order) {
    if (!order.requested_room_id || chargeBusy) return;
    setChargeBusy(true);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    const { data: reservation, error } = await supabase.from('reservations').select('id,guest_name').eq('room_id', order.requested_room_id).eq('status', 'hospedado').lte('check_in', today).gte('check_out', today).maybeSingle();
    setChargeBusy(false);
    if (error || !reservation) { toast.error('Quarto sem estadia ativa. Receba este pedido no PDV.'); return; }
    setCharge({ order, reservation });
  }
  async function confirmCharge() {
    if (!charge || chargeBusy) return;
    setChargeBusy(true);
    const { error } = await supabase.rpc('approve_menu_room_charge', { _order: charge.order.id, _reservation: charge.reservation.id });
    setChargeBusy(false); setCharge(null);
    if (error) toast.error('Não foi possível lançar. Confira novamente o hóspede e a estadia.');
    else toast.success('Pedido lançado na estadia após sua confirmação.');
    void refresh();
  }
  async function save() {
    if (!form) return;
    const price = Number(form.price.replace(",", "."));
    if (!form.name.trim() || !Number.isFinite(price) || price < 0) { toast.error("Informe nome e preço válidos."); return; }
    const row = { name: form.name.trim(), description: form.description.trim() || null, category: form.category, price };
    let error;
    if (form.id) ({ error } = await supabase.from("products").update(row).eq("id", form.id));
    else { const { data: owner } = await supabase.rpc("account_owner"); ({ error } = await supabase.from("products").insert({ ...row, user_id: owner as string, on_menu: true })); }
    if (error) { toast.error("Não foi possível salvar o item."); return; }
    setForm(null); refresh(); toast.success("Item salvo.");
  }
  async function toggle(p: Product, on: boolean) {
    const { error } = await supabase.from("products").update({ on_menu: on }).eq("id", p.id);
    if (error) toast.error("Não foi possível alterar."); refresh();
  }
  async function archive(p: Product) {
    const { error } = await supabase.from("products").update({ active: false, on_menu: false }).eq("id", p.id);
    if (error) { toast.error("Não foi possível excluir."); throw error; } refresh();
  }
  const columns: KitchenStatus[] = ["pendente", "em_preparo", "entregue"];
  const activeOrders = data.orders.filter((o) => !isCancelledOrder(o));
  const cancelledOrders = data.orders.filter((o) => isCancelledOrder(o));

  return <ConfigShell title="Cardápio & Pedidos" action={<div className="flex flex-wrap items-center gap-2"><PushNotificationsButton /><MenuShare /><Button variant="outline" asChild><a href="/cardapio" target="_blank" rel="noopener"><ExternalLink className="h-4 w-4" />Abrir cardápio</a></Button></div>}>
    <section className="space-y-3"><h3 className="text-lg font-semibold">Pedidos em tempo real</h3>
      <div className="grid gap-4 md:grid-cols-3">{columns.map(col => <div key={col} className="space-y-2 rounded-lg border bg-card p-3">
        <div className="flex items-center justify-between"><h4 className="font-semibold">{kitchenStatus[col]}</h4><Badge variant="outline">{activeOrders.filter(o => o.kitchen_status === col).length}</Badge></div>
        {activeOrders.filter(o => o.kitchen_status === col).map(o => <article key={o.id} className="space-y-2 rounded-md border bg-background p-3 text-sm">
          <div className="flex items-start justify-between gap-2"><div><p className="font-semibold">#{o.number} · {o.table_label || "Balcão"}</p><p className="text-muted-foreground">{o.customer_name || "Sem nome"} · {new Date(o.opened_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</p></div><span className={`rounded px-2 py-0.5 text-xs ${tone[o.kitchen_status]}`}>{o.origin === "cardapio" ? "Site" : "Painel"}</span></div>
          <ul className="space-y-0.5">{o.order_items.map(i => <li key={i.id} className="flex justify-between gap-2"><span>{Number(i.quantity)}x {i.product_name}</span><span>{brl(i.total)}</span></li>)}</ul>
          {o.order_notes && <p className="text-xs text-muted-foreground">Obs.: {o.order_notes}</p>}
          {parseChangeLog(o.change_log).some(h => h.kind === "alterado") && <Badge variant="outline" className="border-primary/50 text-primary">Pedido alterado</Badge>}
          <div className="flex justify-between border-t pt-2 font-semibold"><span>Total</span><span>{brl(o.total)}</span></div>
          {o.origin === 'cardapio' && o.requested_room_id && !o.reservation_id && o.status === 'aberta' && <Button variant="outline" size="sm" className="min-h-9 h-auto w-full whitespace-normal" disabled={chargeBusy} onClick={() => void reviewCharge(o)}>Confirmar cobrança na conta do quarto</Button>}
          <OrderHistory entries={parseChangeLog(o.change_log)} />
          {staffChangeBlock(o) ? <p className="text-xs text-muted-foreground">{staffChangeBlock(o)}</p> : <div className="grid grid-cols-2 gap-2">
            <Button size="sm" variant="outline" onClick={() => setEditing(o)}>Alterar</Button>
            <Button size="sm" variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive hover:text-destructive-foreground" onClick={() => setCancelling(o)}>Cancelar</Button>
          </div>}
          {col === "pendente" && <Button size="sm" className="w-full" onClick={() => void setStatus(o, "em_preparo")}>Iniciar preparo</Button>}
          {col === "em_preparo" && <Button size="sm" className="w-full" onClick={() => void setStatus(o, "entregue")}>{o.reservation_id ? "Entregue / adicionar à conta do quarto" : "Marcar como entregue"}</Button>}
          {col === "entregue" && <p className="text-xs text-muted-foreground">{o.reservation_id ? "Na conta do quarto — cobrado no check-out." : "Sem quarto vinculado — receba no PDV."}</p>}
        </article>)}
      </div>)}</div>
      {cancelledOrders.length > 0 && <div className="space-y-2 rounded-lg border bg-card p-3"><h4 className="font-semibold">Cancelados recentemente</h4>
        <ul className="grid gap-2 md:grid-cols-2">{cancelledOrders.map(o => <li key={o.id} className="space-y-1 rounded-md border bg-background p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">#{o.number} · {o.table_label || "Balcão"} · {o.customer_name || "Sem nome"}</p><span className={`rounded px-2 py-0.5 text-xs ${tone.cancelado}`}>Cancelado {o.cancelled_by === "hospede" ? "pelo hóspede" : "pela pousada"}</span></div>
          <p className="text-muted-foreground line-through">{o.order_items.map(i => `${Number(i.quantity)}x ${i.product_name}`).join(", ")}</p>
          <p className="text-xs text-muted-foreground">{o.cancelled_at ? new Date(o.cancelled_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : ""}{o.cancel_reason ? ` · Motivo: ${o.cancel_reason}` : ""} · Itens devolvidos ao estoque · Valor não cobrado</p>
          <OrderHistory entries={parseChangeLog(o.change_log)} />
        </li>)}</ul>
      </div>}
    </section>
    <section className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-lg font-semibold">Cardápio noturno</h3><Button onClick={() => setForm({ ...empty })}><Plus className="h-4 w-4" />Incluir item</Button></div>
      {publishedMenuCategories(data.products).map(cat => <div key={cat} className="space-y-2 rounded-lg border bg-card p-3"><h4 className="font-semibold">{cat}</h4>
        {data.products.filter(p => p.category === cat).length === 0 && <p className="text-sm text-muted-foreground">Nenhum item.</p>}
        {data.products.filter(p => p.category === cat).map(p => <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm">
          <div className="min-w-0"><p className="font-medium">{p.name} · {brl(p.price)}</p>{p.description && <p className="text-muted-foreground">{p.description}</p>}</div>
          <div className="flex flex-wrap items-center gap-3"><label className="flex items-center gap-2"><Switch checked={p.on_menu} onCheckedChange={v => void toggle(p, v)} aria-label={`Disponível: ${p.name}`} />{p.on_menu ? "Disponível" : "Indisponível"}</label>
            <CrudActions name={p.name} onEdit={() => setForm({ id: p.id, name: p.name, description: p.description ?? "", category: p.category, price: String(p.price).replace(".", ",") })} onDelete={() => archive(p)} description="O item sai do cardápio; pedidos antigos continuam no histórico." /></div>
        </div>)}
      </div>)}
    </section>
    <Dialog open={Boolean(charge)} onOpenChange={open => { if (!open && !chargeBusy) setCharge(null); }}><DialogContent><DialogHeader><DialogTitle>Confirmar cobrança na estadia</DialogTitle></DialogHeader>
      {charge && <div className="space-y-4 text-sm"><p>Pedido #{charge.order.number} · {charge.order.table_label} · <strong>{brl(charge.order.total)}</strong></p><p>Hóspede da estadia: <strong>{charge.reservation.guest_name}</strong></p><p className="text-muted-foreground">Valor a cobrar no check-out desta estadia.</p><div className="flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={chargeBusy} onClick={() => setCharge(null)}>Cancelar</Button><Button disabled={chargeBusy} onClick={() => void confirmCharge()}>{chargeBusy ? 'Confirmando…' : 'Lançar na estadia deste hóspede'}</Button></div></div>}
    </DialogContent></Dialog>
    <StaffOrderEditDialog order={editing} products={data.products} onClose={() => setEditing(null)} onSaved={() => void refresh()} />
    <StaffOrderCancelDialog order={cancelling} onClose={() => setCancelling(null)} onCancelled={() => void refresh()} />
    <Dialog open={!!form} onOpenChange={o => !o && setForm(null)}><DialogContent><DialogHeader><DialogTitle>{form?.id ? "Editar item" : "Novo item"}</DialogTitle></DialogHeader>
      {form && <div className="space-y-3">
        <div className="grid gap-1.5"><Label htmlFor="pn">Nome</Label><Input id="pn" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
        <div className="grid gap-1.5"><Label htmlFor="pd">Descrição</Label><Input id="pd" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></div>
        <div className="grid grid-cols-2 gap-3"><div className="grid gap-1.5"><Label htmlFor="pc">Categoria</Label><select id="pc" className="h-10 rounded-md border bg-background px-3 text-sm" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{menuCategories.map(c => <option key={c}>{c}</option>)}</select></div>
          <div className="grid gap-1.5"><Label htmlFor="pp">Preço (R$)</Label><Input id="pp" inputMode="decimal" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} /></div></div>
        <Button className="w-full" onClick={() => void save()}>Salvar</Button>
      </div>}
    </DialogContent></Dialog>
  </ConfigShell>;
}
