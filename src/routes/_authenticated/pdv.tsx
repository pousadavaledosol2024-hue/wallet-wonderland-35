import { StockProductDialog } from "@/components/stock-product-dialog";
import { CategoryPicker,CategoryManager } from "@/components/product-categories";
import { operationsOptions } from "@/lib/operations";
import { useOperationsRealtime } from "@/hooks/use-operations-realtime";
import { catalogCategories } from "@/lib/convenience";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { AdminHeader } from "@/components/admin-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertTriangle, BedDouble, Minus, Plus, Printer, Receipt, Search, ShoppingBag, Utensils, X } from "lucide-react";
import { ReceiptDialog } from "@/components/thermal-receipt";
import { cleanDocument, parseMoney, saleTotals } from "@/lib/receipt";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { configOptions } from "@/lib/admin-config";
import { CrudActions } from "@/components/crud-actions";
import { CatalogDialog } from "@/components/catalog-dialog";
import { deleteCatalogItem } from "@/lib/catalog.functions";
import { toast } from "sonner";
import { BarcodeField } from "@/components/barcode-field";
import { catalogWriteError } from "@/components/catalog-dialog";
import { barcodeForSave, barcodeProblem, catalogCode, findByCode, matchesCatalogSearch } from "@/lib/barcode";

export const Route = createFileRoute("/_authenticated/pdv")({
  loader: async ({ context }) => { await Promise.all([context.queryClient.ensureQueryData(configOptions),context.queryClient.ensureQueryData(operationsOptions)]); },
  head: () => ({
    meta: [
      { title: "Conveniência / Lanchonete / PDV — Pousada Vale do Sol" },
      { name: "description", content: "Vendas da conveniência e lanchonete, comandas de hóspedes e controle de estoque da Pousada Vale do Sol." },
      { property: "og:title", content: "Conveniência / Lanchonete / PDV — Pousada Vale do Sol" },
      { property: "og:description", content: "Vendas da conveniência e lanchonete, comandas de hóspedes e controle de estoque da Pousada Vale do Sol." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PdvPage,
});

type Product = Tables<"products">;
type Order = Tables<"orders">;
type Item = Tables<"order_items">;
type Ingredient = Tables<"ingredients">;
type ActiveRes = Tables<"reservations"> & { rooms: { name: string } | null };

const METHODS = ["Pix", "Dinheiro", "Cartão de crédito", "Cartão de débito"];
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const num = (s: string) => Number(s.replace(",", "."));
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

async function uid() {
  const { data, error } = await supabase.rpc("account_owner");
  if (error || !data) throw Error("Sua sessão expirou. Entre novamente.");
  return data;
}

function orderKind(o: Order) {
  if (o.reservation_id) return { label: "Quarto", icon: BedDouble };
  if (o.table_label === "Balcão") return { label: "Balcão", icon: ShoppingBag };
  return { label: "Mesa", icon: Utensils };
}

function PdvPage() {
  const { data: config } = useSuspenseQuery(configOptions);
  const { data: operations } = useSuspenseQuery(operationsOptions); useOperationsRealtime(); const qc = useQueryClient();
  const removeCatalog = useServerFn(deleteCatalogItem);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [orderName, setOrderName] = useState("");
  const [orderTable, setOrderTable] = useState("");
  const [savingOrder, setSavingOrder] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [lowStock, setLowStock] = useState<Ingredient[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [cat, setCat] = useState("Todos");
  const [q, setQ] = useState("");
  const [newOrder, setNewOrder] = useState(false);
  const [productDlg, setProductDlg] = useState(false);
  const [retailDlg,setRetailDlg]=useState(false);
  const [payOrder, setPayOrder] = useState<Order | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<{ id: string; title: string } | null>(null);

  const load = useCallback(async () => {
    const [p, o, ing] = await Promise.all([
      supabase.from("products").select("*").eq("active", true).order("name"),
      supabase.from("orders").select("*").eq("status", "aberta").order("opened_at"),
      supabase.from("ingredients").select("*").order("name"),
    ]);
    setProducts(p.data ?? []);
    setOrders(o.data ?? []);
    setLowStock((ing.data ?? []).filter((i) => Number(i.stock_quantity) <= Number(i.min_stock)));
  }, []);

  const loadItems = useCallback(async (id: string | null) => {
    if (!id) return void setItems([]);
    const { data } = await supabase.from("order_items").select("*").eq("order_id", id).order("created_at");
    setItems(data ?? []);
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setProducts(operations.products); }, [operations.products]);
  useEffect(() => { loadItems(selected); }, [selected, loadItems]);

  const order = orders.find((o) => o.id === selected) ?? null;
  const total = items.reduce((s, i) => s + Number(i.total ?? 0), 0);
  const shown = useMemo(
    () => products.filter((p) => (cat === "Todos" || p.category === cat) && matchesCatalogSearch(p, q)),
    [products, cat, q],
  );

  async function refresh() {
    // Stock shown on the cards comes from the shared operations data, so every sale change refreshes it too.
    await Promise.all([load(), loadItems(selected), qc.invalidateQueries({ queryKey: operationsOptions.queryKey })]);
  }

  async function quickSale() {
    const { data, error } = await supabase
      .from("orders")
      .insert({ user_id: await uid(), table_label: "Balcão", customer_name: "Venda de balcão" })
      .select()
      .single();
    if (error) return void toast.error("Não foi possível iniciar a venda.");
    setOrders((o) => [...o, data]);
    setSelected(data.id);
  }

  async function addProduct(p: Product) {
    if (!order) return void toast.info("Selecione ou abra uma comanda primeiro.");
    const existing = items.find((i) => i.product_id === p.id);
    const { error } = existing
      ? await supabase.from("order_items").update({ quantity: Number(existing.quantity) + 1 }).eq("id", existing.id)
      : await supabase.from("order_items").insert({
          user_id: await uid(), order_id: order.id, product_id: p.id, product_name: p.name, unit_price: Number(p.price), quantity: 1,
        });
    if (error) return void toast.error("Não foi possível adicionar o item.");
    refresh();
  }

  // Barcode scanners type the code and press Enter: an exact barcode / internal code adds the item at once.
  function searchKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const hit = findByCode(products, q) ?? (shown.length === 1 ? shown[0] : null);
    if (!hit) { if (q.trim() && shown.length === 0) toast.error("Nenhum produto com este código ou nome no cardápio."); return; }
    if (!order) return void toast.info("Selecione ou abra uma comanda primeiro.");
    setQ("");
    void addProduct(hit);
  }

  async function changeQty(i: Item, d: number) {
    const q2 = Number(i.quantity) + d;
    if (q2 <= 0 && !window.confirm(`Excluir ${i.product_name} da comanda? A quantidade volta ao estoque.`)) return;
    const { error } = q2 <= 0
      ? await supabase.from("order_items").delete().eq("id", i.id)
      : await supabase.from("order_items").update({ quantity: q2 }).eq("id", i.id);
    if (error) return void toast.error("Não foi possível alterar o item.");
    refresh();
  }

  async function cancelOrder(o: Order) {

    // Same cancellation as the kitchen: items stay in the history and their ingredients return to stock.
    const { error } = await supabase.rpc("staff_cancel_order", { _order: o.id, _reason: "Cancelada no PDV" });
    if (error) throw Error(error.code === "P0001" ? error.message : "Não foi possível cancelar a comanda.");
    setSelected(null);
    toast.success("Comanda cancelada.");
    void refresh();
  }

  return (
    <div className="min-h-screen bg-background">
      <AdminHeader />
      <main className="mx-auto max-w-7xl space-y-4 px-4 py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-semibold">Lanchonete / Conveniência / PDV</h2>
            <p className="text-sm text-muted-foreground">Comandas de quartos e mesas, e vendas rápidas de balcão.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={config.role !== "admin"} onClick={() => setRetailDlg(true)}><Plus className="mr-2 h-4 w-4" />Novo produto</Button><Button variant="outline" disabled={config.role !== "admin"} onClick={() => setProductDlg(true)}>Produto com receita</Button><CategoryManager />
            <Button variant="secondary" onClick={() => setNewOrder(true)}><Receipt className="mr-2 h-4 w-4" />Nova comanda</Button>
            <Button onClick={quickSale}><ShoppingBag className="mr-2 h-4 w-4" />Venda rápida</Button>
          </div>
        </div>

        {lowStock.length > 0 && (
          <div className="flex items-start gap-2 rounded-md border border-warning/60 bg-warning/15 p-3 text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p><span className="font-medium">Estoque baixo:</span>{" "}
              {lowStock.map((i) => `${i.name} (${Number(i.stock_quantity)} ${i.unit})`).join(", ")}</p>
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-[220px_1fr_340px]">
          {/* Comandas */}
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Comandas abertas</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {orders.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma comanda aberta.</p>}
              {orders.map((o) => {
                const k = orderKind(o);
                return (
                  <button key={o.id} onClick={() => setSelected(o.id)}
                    className={`w-full rounded-md border p-2 text-left text-sm transition-colors hover:bg-muted ${selected === o.id ? "border-primary bg-primary/10" : ""}`}>
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-medium"><k.icon className="h-4 w-4" />{o.table_label}</span>
                      <span className="text-xs text-muted-foreground">#{o.number}</span>
                    </div>
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span className="truncate">{o.customer_name ?? k.label}</span>
                      <span>{brl.format(Number(o.total))}</span>
                    </div>
                  </button>
                );
              })}
            </CardContent>
          </Card>

          {/* Cardápio */}
          <Card>
            <CardHeader className="space-y-3 pb-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input className="pl-8" aria-label="Buscar produto ou código" placeholder="Buscar produto, código ou ler código de barras..." value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={searchKey} />
              </div>
              <Select value={cat} onValueChange={setCat}><SelectTrigger aria-label="Filtrar categoria"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="Todos">Todos</SelectItem>{catalogCategories(operations.categories.map(c=>c.name),products.map(p=>p.category)).map(c=><SelectItem key={c} value={c} className="whitespace-normal">{c}</SelectItem>)}</SelectContent></Select>
            </CardHeader>
            <CardContent>
              {products.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">Cadastre seus produtos em “Novo produto”.</p>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {shown.map((p) => (
                    <article key={p.id} className="min-w-0 rounded-lg border bg-card p-3">
                      <Button variant="ghost" className="h-auto w-full flex-col items-start whitespace-normal p-0 text-left" onClick={() => addProduct(p)} disabled={!order}>
                      <p className="font-medium leading-tight">{p.name}</p>
                      <p className="text-xs text-muted-foreground">{p.category}{catalogCode(p) && <> · <span className="font-mono">{catalogCode(p)}</span></>}</p>
                      <p className="mt-1 font-semibold text-primary">{brl.format(Number(p.price))}</p>{p.stock_ingredient_id && <p className="text-xs text-muted-foreground">Estoque: {operations.ingredients.find(i=>i.id===p.stock_ingredient_id)?.stock_quantity??0} {p.unit}</p>}{!p.on_menu&&<Badge variant="outline" className="mt-1 text-xs">Só balcão</Badge>}
                      </Button><div className="mt-3"><CrudActions name={p.name} disabled={config.role !== "admin"} onEdit={() => setEditingProduct(p)} onDelete={async () => { try { await removeCatalog({ data: { id: p.id, kind: "products" } }); await load(); toast.success("Produto excluído"); } catch(e) { toast.error(e instanceof Error ? e.message : "Não foi possível excluir"); throw e; } }} description="O produto será retirado do catálogo, preservando suas vendas anteriores." /></div>
                    </article>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Comanda selecionada */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center justify-between text-base">
                {order ? <>Comanda #{order.number} — {order.table_label}</> : "Nenhuma comanda selecionada"}
                {order && <Button size="icon" variant="ghost" onClick={() => setSelected(null)}><X className="h-4 w-4" /></Button>}
              </CardTitle>
              {order && <p className="text-sm text-muted-foreground">{order.customer_name}</p>}
            </CardHeader>
            <CardContent className="space-y-3">
              {!order && <p className="text-sm text-muted-foreground">Escolha uma comanda ou clique em “Venda rápida”.</p>}
              {order && items.length === 0 && <p className="text-sm text-muted-foreground">Toque nos produtos para adicionar.</p>}
              {items.map((i) => (
                <div key={i.id} className="flex items-center gap-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{i.product_name}</p>
                    <p className="text-xs text-muted-foreground">{brl.format(Number(i.unit_price))} cada</p>
                  </div>
                  <Button size="icon" variant="outline" className="h-7 w-7" onClick={() => changeQty(i, -1)}><Minus className="h-3 w-3" /></Button>
                  <span className="w-6 text-center">{Number(i.quantity)}</span>
                  <Button size="icon" variant="outline" className="h-7 w-7" onClick={() => changeQty(i, 1)}><Plus className="h-3 w-3" /></Button>
                  <span className="w-20 text-right font-medium">{brl.format(Number(i.total ?? 0))}</span>
                </div>
              ))}
              {order && (
                <>
                  <div className="flex justify-between border-t pt-3 text-lg font-semibold">
                    <span>Total</span><span>{brl.format(total)}</span>
                  </div>
                  {order.reservation_id ? (
                    <>
                      <p className="rounded-md bg-muted p-2 text-xs text-muted-foreground">
                        Conta do quarto: o valor será cobrado junto no check-out do hóspede.
                      </p>
                      <Button variant="outline" className="w-full" disabled={items.length === 0} onClick={() => setReceiptOrder({ id: order.id, title: `Cupom da comanda #${order.number} — débito no quarto` })}>
                        <Printer className="mr-2 h-4 w-4" />Imprimir Cupom / Recibo
                      </Button>
                    </>
                  ) : (
                    <Button className="w-full" disabled={items.length === 0} onClick={() => setPayOrder(order)}>Fechar e receber</Button>
                  )}
                  <CrudActions name={`comanda #${order.number}`} onEdit={() => { setEditingOrder(order); setOrderName(order.customer_name ?? ""); setOrderTable(order.table_label ?? ""); }} deleteLabel="Cancelar" description="Cancelar esta comanda? Os itens voltarão ao estoque e o histórico será preservado." onDelete={async () => { try { await cancelOrder(order); } catch(e) { toast.error(e instanceof Error ? e.message : "Não foi possível cancelar"); throw e; } }} />
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </main>

      <CatalogDialog item={editingProduct} kind="products" onClose={() => setEditingProduct(null)} onSaved={load} />
      <Dialog open={Boolean(editingOrder)} onOpenChange={open => { if (!open && !savingOrder) setEditingOrder(null); }}><DialogContent><DialogHeader><DialogTitle>Editar comanda</DialogTitle></DialogHeader><form className="space-y-4" onSubmit={async e => { e.preventDefault(); if (!editingOrder) return; setSavingOrder(true); try { const { data, error } = await supabase.from("orders").update({ customer_name: orderName.trim() || null, ...(editingOrder.reservation_id ? {} : { table_label: orderTable.trim() }) }).eq("id", editingOrder.id).eq("status", "aberta").select("id").single(); if (error || !data) throw Error("Não foi possível alterar a comanda."); await load(); setEditingOrder(null); toast.success("Comanda atualizada"); } catch(e) { toast.error(e instanceof Error ? e.message : "Não foi possível alterar"); } finally { setSavingOrder(false); } }}><Label htmlFor="order-customer">Cliente</Label><Input id="order-customer" value={orderName} maxLength={120} onChange={e => setOrderName(e.target.value)} /><Label htmlFor="order-table">Mesa / balcão / quarto</Label><Input id="order-table" required disabled={Boolean(editingOrder?.reservation_id)} value={orderTable} maxLength={120} onChange={e => setOrderTable(e.target.value)} /><Button type="submit" disabled={savingOrder}>Salvar alterações</Button></form></DialogContent></Dialog>
      <NewOrderDialog open={newOrder} onClose={() => setNewOrder(false)} onCreated={(o) => { setOrders((x) => [...x, o]); setSelected(o.id); }} />
      {retailDlg && <StockProductDialog item={null} onClose={()=>setRetailDlg(false)} onSaved={refresh} />}
        <ProductDialog open={productDlg} onClose={() => setProductDlg(false)} onSaved={load} />
      <PayDialog order={payOrder} total={total} onClose={() => setPayOrder(null)} onPaid={(o) => { setSelected(null); load(); setReceiptOrder({ id: o.id, title: `Venda #${o.number} finalizada` }); }} />
      <ReceiptDialog orderId={receiptOrder?.id ?? null} title={receiptOrder?.title ?? "Cupom / Recibo"} onClose={() => setReceiptOrder(null)} />
    </div>
  );
}

function NewOrderDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (o: Order) => void }) {
  const [kind, setKind] = useState<"quarto" | "mesa">("quarto");
  const [guests, setGuests] = useState<ActiveRes[]>([]);
  const [resId, setResId] = useState("");
  const [mesa, setMesa] = useState("");
  const [name, setName] = useState("");

  useEffect(() => {
    if (!open) return;
    setResId(""); setMesa(""); setName("");
    supabase.from("reservations").select("*, rooms(name)").eq("status", "hospedado").order("check_in")
      .then(({ data }) => setGuests((data as ActiveRes[]) ?? []));
  }, [open]);

  async function create() {
    const base = { user_id: await uid() };
    let payload;
    if (kind === "quarto") {
      const r = guests.find((g) => g.id === resId);
      if (!r) return void toast.error("Escolha o quarto do hóspede.");
      payload = { ...base, reservation_id: r.id, table_label: r.rooms?.name ?? "Quarto", customer_name: r.guest_name };
    } else {
      if (!mesa.trim()) return void toast.error("Informe o número da mesa.");
      payload = { ...base, table_label: `Mesa ${mesa.trim()}`, customer_name: name.trim() || null };
    }
    const { data, error } = await supabase.from("orders").insert(payload).select().single();
    if (error) return void toast.error("Não foi possível abrir a comanda.");
    toast.success(`Comanda #${data.number} aberta.`);
    onCreated(data);
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Nova comanda</DialogTitle></DialogHeader>
        <Tabs value={kind} onValueChange={(v) => setKind(v as "quarto" | "mesa")}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="quarto">Quarto do hóspede</TabsTrigger>
            <TabsTrigger value="mesa">Mesa</TabsTrigger>
          </TabsList>
        </Tabs>
        {kind === "quarto" ? (
          <div className="grid gap-1.5">
            <Label>Quarto</Label>
            {guests.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum hóspede em estadia no momento.</p>
            ) : (
              <Select value={resId} onValueChange={setResId}>
                <SelectTrigger><SelectValue placeholder="Selecione o quarto" /></SelectTrigger>
                <SelectContent>
                  {guests.map((g) => <SelectItem key={g.id} value={g.id}>{g.rooms?.name} — {g.guest_name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            <p className="text-xs text-muted-foreground">O consumo será cobrado junto com a hospedagem no check-out.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5"><Label>Mesa</Label><Input inputMode="numeric" value={mesa} onChange={(e) => setMesa(e.target.value)} placeholder="Ex.: 4" /></div>
            <div className="grid gap-1.5"><Label>Cliente (opcional)</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
          </div>
        )}
        <DialogFooter><Button onClick={create}>Abrir comanda</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PayDialog({ order, total, onClose, onPaid }: { order: Order | null; total: number; onClose: () => void; onPaid: (o: Order) => void }) {
  const [method, setMethod] = useState("Pix");
  const [discount, setDiscount] = useState("");
  const [surcharge, setSurcharge] = useState("");
  const [received, setReceived] = useState("");
  const [doc, setDoc] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (order) { setMethod("Pix"); setDiscount(""); setSurcharge(""); setReceived(""); setDoc(""); } }, [order]);
  const calc = saleTotals({ gross: total, discount: parseMoney(discount), surcharge: parseMoney(surcharge), method, received: received.trim() ? parseMoney(received) : null });
  const docValue = cleanDocument(doc);
  const shownTotal = "total" in calc && typeof calc.total === "number" ? calc.total : total;
  async function pay() {
    if (!order) return;
    if ("error" in calc) return void toast.error(calc.error);
    if (docValue === null) return void toast.error("CPF/CNPJ inválido. Confira os números ou deixe em branco.");
    setSaving(true);
    const { error } = await supabase.rpc("settle_pdv_sale", {
      _order: order.id, _method: method, _discount: parseMoney(discount), _surcharge: parseMoney(surcharge),
      ...(method === "Dinheiro" ? { _received: calc.received } : {}), ...(docValue ? { _document: docValue } : {}),
    });
    setSaving(false);
    if (error) {
      const known = ["Abra o caixa", "Valor recebido", "Desconto maior", "CPF/CNPJ"].find((k) => error.message.includes(k));
      return void toast.error(known === "Abra o caixa" ? "Abra o caixa antes de receber." : known ? error.message : "Não foi possível receber a comanda.");
    }
    toast.success(`Comanda #${order.number} paga: ${brl.format(calc.total)}`);
    onClose();
    onPaid(order);
  }
  return (
    <Dialog open={!!order} onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Receber comanda #{order?.number}</DialogTitle></DialogHeader>
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">Total bruto {brl.format(total)}</p>
          <p className="text-3xl font-semibold">{brl.format(shownTotal)}</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {METHODS.map((m) => (
            <Button key={m} variant={method === m ? "default" : "outline"} onClick={() => setMethod(m)}>{m}</Button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5"><Label htmlFor="pay-discount">Desconto (R$)</Label><Input id="pay-discount" inputMode="decimal" placeholder="0,00" value={discount} onChange={(e) => setDiscount(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label htmlFor="pay-surcharge">Acréscimo (R$)</Label><Input id="pay-surcharge" inputMode="decimal" placeholder="0,00" value={surcharge} onChange={(e) => setSurcharge(e.target.value)} /></div>
        </div>
        {method === "Dinheiro" && (
          <div className="grid gap-1.5">
            <Label htmlFor="pay-received">Valor recebido (R$)</Label>
            <Input id="pay-received" inputMode="decimal" placeholder={brl.format(shownTotal)} value={received} onChange={(e) => setReceived(e.target.value)} />
            <p className="text-sm">{"error" in calc ? <span className="text-destructive">{calc.error}</span> : <>Troco: <span className="font-semibold">{brl.format(calc.change)}</span></>}</p>
          </div>
        )}
        {method !== "Dinheiro" && "error" in calc && <p className="text-sm text-destructive">{calc.error}</p>}
        <div className="grid gap-1.5">
          <Label htmlFor="pay-doc">CPF/CNPJ no cupom (opcional)</Label>
          <Input id="pay-doc" inputMode="numeric" maxLength={18} value={doc} onChange={(e) => setDoc(e.target.value)} />
          {docValue === null && <p className="text-xs text-destructive">CPF/CNPJ inválido.</p>}
        </div>
        <DialogFooter><Button onClick={pay} disabled={saving || "error" in calc || docValue === null}>{saving ? "Salvando..." : "Confirmar pagamento"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type RecipeLine = { ingredient_id: string; quantity: string };

function ProductDialog({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const empty = { name: "", category: "Lanches", price: "", cost: "", barcode: "" };
  const [f, setF] = useState(empty);
  const [ings, setIngs] = useState<Ingredient[]>([]);
  const [recipe, setRecipe] = useState<RecipeLine[]>([]);
  const [newIng, setNewIng] = useState({ name: "", unit: "un", stock: "", min: "" });
  const [saving, setSaving] = useState(false);

  const loadIngs = useCallback(async () => {
    const { data } = await supabase.from("ingredients").select("*").order("name");
    setIngs(data ?? []);
  }, []);
  useEffect(() => { if (open) { setF(empty); setRecipe([]); loadIngs(); } }, [open, loadIngs]); // eslint-disable-line react-hooks/exhaustive-deps

  async function addIngredient() {
    if (!newIng.name.trim()) return void toast.error("Informe o nome do insumo.");
    const { data, error } = await supabase.from("ingredients").insert({
      user_id: await uid(), name: newIng.name.trim(), unit: newIng.unit,
      stock_quantity: num(newIng.stock || "0"), min_stock: num(newIng.min || "0"),
    }).select().single();
    if (error) return void toast.error("Não foi possível cadastrar o insumo.");
    setIngs((x) => [...x, data]);
    setRecipe((r) => [...r, { ingredient_id: data.id, quantity: "1" }]);
    setNewIng({ name: "", unit: "un", stock: "", min: "" });
  }

  async function save() {
    if (!f.name.trim() || !f.price) return void toast.error("Informe nome e preço.");
    const invalid = barcodeProblem(f.barcode);
    if (invalid) return void toast.error(invalid);
    setSaving(true);
    const user_id = await uid();
    const { data, error } = await supabase.from("products").insert({
      user_id, name: f.name.trim(), category: f.category, price: num(f.price), cost: num(f.cost || "0"), barcode: barcodeForSave(f.barcode),
    }).select().single();
    if (!error) {
      const lines = recipe.filter((r) => r.ingredient_id && num(r.quantity) > 0);
      if (lines.length)
        await supabase.from("product_ingredients").insert(
          lines.map((r) => ({ user_id, product_id: data.id, ingredient_id: r.ingredient_id, quantity: num(r.quantity) })),
        );
    }
    setSaving(false);
    if (error) return void toast.error(catalogWriteError(error, "Não foi possível salvar o produto."));
    const code = catalogCode(data);
    toast.success(code ? `Produto cadastrado — código ${code}` : "Produto cadastrado.");
    onClose();
    onSaved();
  }

  const unitOf = (id: string) => ings.find((i) => i.id === id)?.unit ?? "";

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Novo produto</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <BarcodeField id="product-barcode" kind="products" value={f.barcode} onChange={(barcode) => setF((x) => ({ ...x, barcode }))} currentName={f.name} onUseDescription={(name) => setF((x) => ({ ...x, name }))} />
          <div className="grid gap-1.5"><Label htmlFor="product-name">Nome</Label><Input id="product-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ex.: X-Burguer" /></div>
          <div className="grid gap-3 sm:grid-cols-3">
            <CategoryPicker value={f.category} onChange={category=>setF({...f,category})} />
            <div className="grid gap-1.5"><Label>Preço (R$)</Label><Input inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></div>
            <div className="grid gap-1.5"><Label>Custo (R$)</Label><Input inputMode="decimal" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} /></div>
          </div>

          <div className="space-y-2 rounded-md border p-3">
            <p className="text-sm font-medium">Insumos usados (baixa no estoque a cada venda)</p>
            {recipe.map((r, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <Select value={r.ingredient_id} onValueChange={(v) => setRecipe((x) => x.map((y, j) => (j === idx ? { ...y, ingredient_id: v } : y)))}>
                  <SelectTrigger className="flex-1"><SelectValue placeholder="Insumo" /></SelectTrigger>
                  <SelectContent>{ings.map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}</SelectContent>
                </Select>
                <Input className="w-20" inputMode="decimal" value={r.quantity} onChange={(e) => setRecipe((x) => x.map((y, j) => (j === idx ? { ...y, quantity: e.target.value } : y)))} />
                <span className="w-8 text-xs text-muted-foreground">{unitOf(r.ingredient_id)}</span>
                <Button size="icon" variant="ghost" title="Excluir insumo da receita" aria-label="Excluir insumo da receita" onClick={() => { if (window.confirm("Excluir este insumo da receita?")) setRecipe((x) => x.filter((_, j) => j !== idx)); }}><X className="h-4 w-4" /></Button>
              </div>
            ))}
            {ings.length > 0 && (
              <Button size="sm" variant="outline" onClick={() => setRecipe((x) => [...x, { ingredient_id: "", quantity: "1" }])}>
                <Plus className="mr-1 h-3 w-3" />Adicionar insumo
              </Button>
            )}
            <div className="grid grid-cols-[1fr_70px_70px_70px_auto] items-end gap-2 border-t pt-2">
              <div className="grid gap-1"><Label className="text-xs">Novo insumo</Label><Input value={newIng.name} onChange={(e) => setNewIng({ ...newIng, name: e.target.value })} placeholder="Ex.: Pão" /></div>
              <div className="grid gap-1">
                <Label className="text-xs">Unid.</Label>
                <Select value={newIng.unit} onValueChange={(v) => setNewIng({ ...newIng, unit: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{["un", "kg", "g", "L", "ml"].map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="grid gap-1"><Label className="text-xs">Estoque</Label><Input inputMode="decimal" value={newIng.stock} onChange={(e) => setNewIng({ ...newIng, stock: e.target.value })} /></div>
              <div className="grid gap-1"><Label className="text-xs">Mínimo</Label><Input inputMode="decimal" value={newIng.min} onChange={(e) => setNewIng({ ...newIng, min: e.target.value })} /></div>
              <Button size="icon" variant="secondary" onClick={addIngredient}><Plus className="h-4 w-4" /></Button>
            </div>
          </div>
        </div>
        <DialogFooter><Button onClick={save} disabled={saving}>{saving ? "Salvando..." : "Salvar produto"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
