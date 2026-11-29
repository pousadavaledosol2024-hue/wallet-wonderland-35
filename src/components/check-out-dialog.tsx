import { useEffect, useState } from "react";
import type { Tables } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PaymentMethodSelect } from "@/components/payment-method-select";
import { isOtaPayment, paymentBase, paymentWithChannel } from "@/lib/payment-methods";
import { checkoutAmounts } from "@/lib/ota-checkout";
import { money } from "@/lib/operations";
import { formatDate } from "@/lib/management";
import { NfseReservationAction } from "@/components/nfse-reservation";
import { toast } from "sonner";

export function CheckOutDialog({ data, onClose, onSaved }: { data: { room: Tables<"rooms">; res: Tables<"reservations"> } | null; onClose: () => void; onSaved: () => void }) {
  const [method, setMethod] = useState("Pix"), [channel, setChannel] = useState("");
  const [total, setTotal] = useState(""), [consumptionMethod, setConsumptionMethod] = useState("Pix");
  const [saving, setSaving] = useState(false), [loading, setLoading] = useState(false), [loadError, setLoadError] = useState(false);
  const [tabs, setTabs] = useState<{ id: string; number: number; total: number }[]>([]);
  const res = data?.res;
  useEffect(() => {
    setTotal(""); setChannel(res?.payment_method?.split(" — ").slice(1).join(" — ") ?? ""); setMethod(paymentBase(res?.payment_method)); setConsumptionMethod("Pix"); setTabs([]); setLoadError(false);
    if (!res) return;
    let live = true; setLoading(true);
    void supabase.from("orders").select("id, number, total").eq("reservation_id", res.id).eq("status", "aberta").then(({ data: orders, error }) => {
      if (!live) return;
      setLoadError(Boolean(error)); setTabs((orders ?? []).map(order => ({ ...order, total: Number(order.total) }))); setLoading(false);
    });
    return () => { live = false; };
  }, [res]);
  const tabsTotal = tabs.reduce((sum, order) => sum + order.total, 0);
  const amounts = res ? checkoutAmounts({ ...res, total_amount: Number(res.total_amount), paid_amount: Number(res.paid_amount) }, total, method, tabsTotal) : null;
  async function confirm() {
    if (!data || !res || !amounts?.valid || loading || loadError || saving) return;
    setSaving(true);
    try {
      const { error } = await supabase.rpc("settle_checkout_with_ota", { _reservation: res.id, _method: paymentWithChannel(method, channel), ...(amounts.needsOtaTotal ? { _total: amounts.total } : {}), _consumption_method: isOtaPayment(method) ? consumptionMethod : method });
      if (error) throw Error(error.message);
      toast.success(`Check-out concluído. ${data.room.name} enviado para limpeza.`); onClose(); onSaved();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível concluir o check-out."); }
    finally { setSaving(false); }
  }
  return <Dialog open={Boolean(data)} onOpenChange={open => { if (!open && !saving) onClose(); }}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>Check-out — {data?.room.name}</DialogTitle></DialogHeader>
    {res && amounts && <div className="grid min-w-0 gap-4 text-sm">
      <div className="border-b pb-3"><p className="break-words font-medium">{res.guest_name}</p><p className="text-muted-foreground">{formatDate(res.check_in)} → {formatDate(res.check_out)}</p></div>
      {amounts.needsOtaTotal && <div className="space-y-1"><Label htmlFor="checkout-ota-total">Valor líquido a receber / repassado pela OTA (R$)</Label><Input id="checkout-ota-total" type="number" min="0.01" max="1000000" step="0.01" required disabled={saving} value={total} onChange={event => setTotal(event.target.value)} /></div>}
      <div className="grid grid-cols-2 gap-3"><div><p className="text-muted-foreground">Total da hospedagem</p><p className="font-semibold">{money(amounts.valid ? amounts.total : 0)}</p></div><div><p className="text-muted-foreground">Já pago</p><p className="font-semibold">{money(Number(res.paid_amount))}</p></div></div>
      <PaymentMethodSelect id="checkout-payment" value={method} onChange={setMethod} channel={channel} onChannelChange={setChannel} disabled={saving} />
      {isOtaPayment(method) && <div className="border-y py-3"><p className="font-semibold text-primary">Pago via OTA (Repasse Plataforma)</p><p className="mt-1">Saldo pela plataforma: <strong>{money(amounts.platform)}</strong></p><p className="text-muted-foreground">Sem nova cobrança da hospedagem ao hóspede.</p></div>}
      {loading && <p role="status">Carregando consumo…</p>}{loadError && <p role="alert" className="text-destructive">Não foi possível carregar o consumo. Feche e abra novamente.</p>}
      {tabs.length > 0 && <section className="space-y-2 border-b pb-3"><p className="font-semibold">Consumo na lanchonete</p>{tabs.map(order => <p key={order.id} className="flex justify-between gap-2"><span>Comanda #{order.number}</span><span>{money(order.total)}</span></p>)}{isOtaPayment(method) && tabsTotal > 0 && <PaymentMethodSelect id="checkout-consumption" value={consumptionMethod} onChange={setConsumptionMethod} directOnly disabled={saving} label="Pagamento do consumo adicional" />}</section>}
      <section className="space-y-2 border-t pt-3"><NfseReservationAction reservationId={res.id} disabled={saving} /><p className="text-xs text-muted-foreground">NFS-e pode ser registrada agora ou depois na ficha da reserva, sem impedir o check-out.</p></section>
      <p className="flex flex-wrap justify-between gap-2 text-base font-semibold"><span>A receber no balcão</span><span className="text-success">{money(amounts.counter)}</span></p>
    </div>}
    <DialogFooter><Button variant="destructive" disabled={saving || loading || loadError || !amounts?.valid} onClick={() => void confirm()}>{saving ? "Concluindo…" : "Confirmar check-out"}</Button></DialogFooter>
  </DialogContent></Dialog>;
}