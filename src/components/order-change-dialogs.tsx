import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { addToDraft, CANCEL_REASONS, changeAuthor, changePayload, describeChange, draftFromItems, draftTotal, setDraftQuantity, type ChangeEntry, type DraftLine } from "@/lib/menu-order-changes";

const brl = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
const time = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

export type EditableOrder = {
  id: string; number: number; order_notes: string | null;
  order_items: { id: string; product_id: string | null; product_name: string; quantity: number | string; unit_price: number | string }[];
};
type Product = { id: string; name: string; price: number | string };
const rpcMessage = (e: { code?: string; message?: string }, fallback: string) => e.code === "P0001" && e.message ? e.message : fallback;

/** Staff edit: quantities, removals, new items and notes. Stock and totals follow in the database. */
export function StaffOrderEditDialog({ order, products, onClose, onSaved }: { order: EditableOrder | null; products: Product[]; onClose: () => void; onSaved: () => void }) {
  const [draft, setDraft] = useState<DraftLine[]>([]);
  const [notes, setNotes] = useState(""); const [reason, setReason] = useState(""); const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (order) { setDraft(draftFromItems(order.order_items)); setNotes(order.order_notes ?? ""); setReason(""); setPick(""); } }, [order]);
  async function save() {
    if (!order || busy) return;
    let items; try { items = changePayload(draft); } catch (e) { toast.error(e instanceof Error ? e.message : "Revise o pedido."); return; }
    setBusy(true);
    const { error } = await supabase.rpc("staff_change_order", { _order: order.id, _items: items, _notes: notes, _reason: reason });
    setBusy(false);
    if (error) { toast.error(rpcMessage(error, "Não foi possível alterar o pedido.")); return; }
    toast.success("Pedido alterado. Estoque e total atualizados."); onSaved(); onClose();
  }
  return <Dialog open={Boolean(order)} onOpenChange={o => { if (!o && !busy) onClose(); }}><DialogContent className="max-h-[90vh] overflow-y-auto">
    <DialogHeader><DialogTitle>Alterar pedido #{order?.number}</DialogTitle><DialogDescription>Quantidade zero remove o item; o que sair do pedido volta ao estoque.</DialogDescription></DialogHeader>
    <div className="space-y-3">
      <ul className="space-y-2">{draft.map((l, idx) => <li key={l.itemId ?? l.productId ?? idx} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border p-2 text-sm">
        <div className="min-w-0"><p className={`font-medium ${l.quantity === 0 ? "line-through text-muted-foreground" : ""}`}>{l.name}</p><p className="text-muted-foreground">{brl(l.unitPrice)} cada</p></div>
        <div className="flex shrink-0 items-center gap-2"><Button size="icon" variant="outline" aria-label={`Diminuir ${l.name}`} onClick={() => setDraft(setDraftQuantity(draft, idx, l.quantity - 1))}><Minus className="h-4 w-4" /></Button><span className="w-6 text-center tabular-nums">{l.quantity}</span><Button size="icon" variant="outline" aria-label={`Aumentar ${l.name}`} onClick={() => setDraft(setDraftQuantity(draft, idx, l.quantity + 1))}><Plus className="h-4 w-4" /></Button></div>
      </li>)}</ul>
      <div className="grid gap-1.5"><Label htmlFor="staff-add">Incluir item</Label><div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <select id="staff-add" className="h-10 min-w-0 rounded-md border bg-background px-3 text-sm" value={pick} onChange={e => setPick(e.target.value)}><option value="">Escolha um item</option>{products.map(p => <option key={p.id} value={p.id}>{p.name} · {brl(Number(p.price))}</option>)}</select>
        <Button variant="outline" disabled={!pick} onClick={() => { const p = products.find(x => x.id === pick); if (p) { setDraft(addToDraft(draft, { id: p.id, name: p.name, price: Number(p.price) })); setPick(""); } }}><Plus className="h-4 w-4" />Incluir</Button>
      </div></div>
      <div className="grid gap-1.5"><Label htmlFor="staff-notes">Observações</Label><Textarea id="staff-notes" maxLength={400} value={notes} onChange={e => setNotes(e.target.value)} /></div>
      <div className="grid gap-1.5"><Label htmlFor="staff-change-reason">Motivo da alteração (opcional)</Label><Input id="staff-change-reason" maxLength={200} value={reason} onChange={e => setReason(e.target.value)} placeholder="Ex.: Item em falta" /></div>
      <div className="flex justify-between border-t pt-2 font-semibold"><span>Novo total</span><span>{brl(draftTotal(draft))}</span></div>
      <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={busy} onClick={onClose}>Voltar</Button><Button disabled={busy} onClick={() => void save()}>{busy ? "Salvando…" : "Salvar alterações"}</Button></div>
    </div>
  </DialogContent></Dialog>;
}

/** Staff cancellation with an optional reason; ingredients return to stock and the order leaves every bill. */
export function StaffOrderCancelDialog({ order, onClose, onCancelled }: { order: { id: string; number: number } | null; onClose: () => void; onCancelled: () => void }) {
  const [preset, setPreset] = useState(""); const [other, setOther] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { if (order) { setPreset(""); setOther(""); } }, [order]);
  async function confirm() {
    if (!order || busy) return;
    setBusy(true);
    const reason = preset === "Outro" ? other.trim() : preset;
    const { error } = await supabase.rpc("staff_cancel_order", { _order: order.id, _reason: reason });
    setBusy(false);
    if (error) { toast.error(rpcMessage(error, "Não foi possível cancelar o pedido.")); return; }
    toast.success("Pedido cancelado. Itens devolvidos ao estoque."); onCancelled(); onClose();
  }
  return <Dialog open={Boolean(order)} onOpenChange={o => { if (!o && !busy) onClose(); }}><DialogContent>
    <DialogHeader><DialogTitle>Cancelar pedido #{order?.number}?</DialogTitle><DialogDescription>Os itens voltam ao estoque e o valor sai da comanda e da conta do quarto. O histórico é preservado.</DialogDescription></DialogHeader>
    <div className="space-y-3">
      <div className="grid gap-1.5"><Label htmlFor="cancel-reason">Motivo (opcional)</Label><select id="cancel-reason" className="h-10 rounded-md border bg-background px-3 text-sm" value={preset} onChange={e => setPreset(e.target.value)}><option value="">Sem motivo informado</option>{CANCEL_REASONS.map(r => <option key={r}>{r}</option>)}<option value="Outro">Outro…</option></select></div>
      {preset === "Outro" && <div className="grid gap-1.5"><Label htmlFor="cancel-other">Descreva o motivo</Label><Input id="cancel-other" maxLength={200} value={other} onChange={e => setOther(e.target.value)} /></div>}
      <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={busy} onClick={onClose}>Manter pedido</Button><Button variant="destructive" disabled={busy} onClick={() => void confirm()}>{busy ? "Cancelando…" : "Confirmar cancelamento"}</Button></div>
    </div>
  </DialogContent></Dialog>;
}

export function OrderHistory({ entries }: { entries: ChangeEntry[] }) {
  if (!entries.length) return null;
  return <details className="rounded-md border border-dashed p-2 text-xs"><summary className="cursor-pointer font-medium">Histórico ({entries.length})</summary>
    <ul className="mt-1 space-y-1">{entries.map((h, i) => <li key={i}><p className="font-medium">{h.kind === "cancelado" ? "Cancelado" : "Alterado"} {changeAuthor(h)} · {time(h.at)}</p>
      <p className="text-muted-foreground">{describeChange(h).join(" · ")}{h.kind === "alterado" && h.reason ? ` · Motivo: ${h.reason}` : ""}{h.kind === "alterado" && h.totalBefore !== h.totalAfter ? ` · Total ${brl(h.totalBefore)} → ${brl(h.totalAfter)}` : ""}</p></li>)}</ul>
  </details>;
}
