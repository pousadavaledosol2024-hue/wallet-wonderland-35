import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { correctionInput, correctionReason } from "@/lib/cash-corrections";
import { paymentBase, paymentWithChannel } from "@/lib/payment-methods";
import { PaymentMethodSelect } from "@/components/payment-method-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

export type CashCorrectionTarget = { kind: "reopen"; registerId: string } | { kind: "edit" | "delete"; movement: { id: string; amount: number; description: string | null; payment_method: string | null; movement_type: string } };
export function CashCorrectionDialog({ target, onClose, onReopened }: { target: CashCorrectionTarget; onClose: () => void; onReopened: (id: string) => void }) {
  const qc = useQueryClient();
  const movement = target.kind === "reopen" ? null : target.movement;
  const [amount, setAmount] = useState(String(movement?.amount ?? ""));
  const originalMethod = paymentBase(movement?.payment_method);
  const [method, setMethod] = useState(originalMethod === "Crédito" ? "Cartão de crédito" : originalMethod === "Débito" ? "Cartão de débito" : originalMethod === "Outros" ? "Transferência" : originalMethod);
  const [channel, setChannel] = useState(movement?.payment_method?.split(" — ").slice(1).join(" — ") ?? "");
  const [description, setDescription] = useState(movement?.description ?? "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy) return; setBusy(true);
    try {
      const parsedReason = correctionReason.parse(reason);
      let result;
      if (target.kind === "reopen") result = await supabase.rpc("reopen_cash", { _register: target.registerId, _reason: parsedReason });
      else {
        const values = target.kind === "edit" ? correctionInput.parse({ amount: Number(amount.replace(",", ".")), method: paymentWithChannel(method, channel), description, reason: parsedReason }) : { amount: target.movement.amount, method, description, reason: parsedReason };
        result = await supabase.rpc("correct_cash_movement", { _movement: target.movement.id, _delete: target.kind === "delete", _amount: values.amount, _method: values.method, _description: values.description, _reason: values.reason });
      }
      if (result.error) throw Error(result.error.message);
      await Promise.all([qc.invalidateQueries({ queryKey: ["operations"] }), qc.invalidateQueries({ queryKey: ["transactions"] }), qc.invalidateQueries({ queryKey: ["management"] })]);
      if (target.kind === "reopen") onReopened(target.registerId);
      toast.success(target.kind === "reopen" ? "Caixa reaberto; fechamento anterior preservado" : "Correção registrada na auditoria");
      onClose();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível corrigir o caixa"); }
    finally { setBusy(false); }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent><DialogHeader><DialogTitle>{target.kind === "reopen" ? "Reabrir Caixa" : target.kind === "edit" ? "Corrigir movimentação" : "Excluir movimentação"}</DialogTitle><DialogDescription>{target.kind === "reopen" ? "O fechamento anterior será preservado no histórico do turno." : "O valor anterior ficará na auditoria. O lançamento financeiro vinculado será corrigido; recibos de vendas e reservas serão preservados."}</DialogDescription></DialogHeader><form onSubmit={submit} className="space-y-4">
    {target.kind === "edit" && <><div className="space-y-2"><Label htmlFor="correction-amount">Valor (R$)</Label><Input id="correction-amount" type="number" min="0.01" max="999999999" step="0.01" required value={amount} onChange={e => setAmount(e.target.value)} /></div><PaymentMethodSelect id="correction-method" value={method} onChange={setMethod} channel={channel} onChannelChange={setChannel} disabled={movement?.movement_type === "sangria" || movement?.movement_type === "suprimento"} /><div className="space-y-2"><Label htmlFor="correction-description">Descrição</Label><Input id="correction-description" required maxLength={500} value={description} onChange={e => setDescription(e.target.value)} /></div></>}
    <div className="space-y-2"><Label htmlFor="correction-reason">Motivo {target.kind === "reopen" ? "da reabertura" : "da correção"} (obrigatório)</Label><Textarea id="correction-reason" required maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></div><div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button><Button type="submit" variant={target.kind === "delete" ? "destructive" : "default"} disabled={busy || !reason.trim()}>{busy ? "Registrando…" : target.kind === "reopen" ? "Confirmar reabertura" : target.kind === "delete" ? "Confirmar exclusão" : "Salvar correção"}</Button></div>
  </form></DialogContent></Dialog>;
}