import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { PAYMENT_METHODS } from "@/lib/payment-methods";
import { buildSettlementTransaction, canSettleBill } from "@/lib/financial-bills";
import type { FinancialBill } from "@/lib/financial-bills";
import { todayISO } from "@/lib/management";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const PAGAMENTOS = [...PAYMENT_METHODS, "Boleto"];

/**
 * Baixa de conta (só total, v1): cria UM lançamento pago em transactions
 * e aponta a conta para ele (transaction_id).
 *
 * Idempotência: antes de inserir, a conta é relida — se já estiver paga
 * ou com transaction_id, a baixa é recusada. Depois do insert, a conta
 * só é marcada como paga quando ainda não tem transaction_id; se outra
 * baixa tiver passado no meio do caminho, o lançamento recém-criado é
 * excluído e o erro é exibido — o dinheiro nunca entra duas vezes.
 * A baixa não vincula ao turno do Caixa (registro financeiro, não
 * movimento de turno).
 */
export function BillSettleDialog({
  bill,
  onClose,
  onSaved,
}: {
  bill: FinancialBill;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [paidAt, setPaidAt] = useState(todayISO());
  const [paymentMethod, setPaymentMethod] = useState("Pix");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setPaidAt(todayISO());
  }, [bill.id]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const today = todayISO();
      if (!canSettleBill(bill, today)) {
        toast.error("Esta conta já foi baixada ou cancelada.");
        onClose();
        return;
      }
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw Error("Sessão expirada. Entre novamente.");

      // Relê a conta: a baixa só vale se ela ainda estiver aberta.
      const { data: fresh, error: readError } = await supabase
        .from("financial_bills")
        .select("*")
        .eq("id", bill.id)
        .single();
      if (readError || !fresh) throw Error("Não foi possível conferir a conta. Tente novamente.");
      if (!canSettleBill(fresh, today)) throw Error("Esta conta já foi baixada por outra pessoa.");

      const { data: inserted, error: insertError } = await supabase
        .from("transactions")
        .insert(
          buildSettlementTransaction(fresh, { paidAt, paymentMethod, userId: userData.user.id }),
        )
        .select("id")
        .single();
      if (insertError || !inserted)
        throw Error("Não foi possível registrar a baixa. Tente novamente.");

      // Marca a conta como paga SOMENTE se ela ainda não tem lançamento.
      const { data: updated, error: updateError } = await supabase
        .from("financial_bills")
        .update({
          status: "pago",
          paid_at: paidAt,
          paid_amount: Number(fresh.amount),
          transaction_id: inserted.id,
          payment_method: paymentMethod,
        })
        .eq("id", fresh.id)
        .is("transaction_id", null)
        .select("id");
      if (updateError || !updated || updated.length === 0) {
        // Outra baixa passou no meio do caminho: desfaz o lançamento.
        await supabase.from("transactions").delete().eq("id", inserted.id);
        throw Error("Esta conta já foi baixada. Nenhum lançamento duplicado foi criado.");
      }
      toast.success(
        bill.kind === "pagar"
          ? "Conta paga e lançamento registrado!"
          : "Conta recebida e lançamento registrado!",
      );
      onSaved();
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível dar baixa na conta.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Dar baixa na conta</DialogTitle>
          <DialogDescription>
            A baixa cria um lançamento pago no Financeiro com o valor total da conta. A conta não
            pode ser baixada duas vezes.
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-md border bg-muted/50 p-3 text-sm">
          <p className="font-semibold">{bill.description}</p>
          <p className="text-muted-foreground">
            {bill.kind === "pagar" ? "A pagar" : "A receber"} · {brl.format(Number(bill.amount))} ·
            vence {bill.due_date.split("-").reverse().join("/")}
            {bill.counterparty ? ` · ${bill.counterparty}` : ""}
          </p>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="settle-date">Data da baixa</Label>
              <Input
                id="settle-date"
                type="date"
                value={paidAt}
                onChange={(e) => setPaidAt(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label>Forma de pagamento</Label>
              <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAGAMENTOS.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Registrando…" : "Confirmar baixa"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
