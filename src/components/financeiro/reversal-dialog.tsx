import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { buildReversal, isMissingFunctionError, reversalReason } from "@/lib/finance-corrections";
import { reopenBillPayload } from "@/lib/financial-bills";
import type { Transaction as TransactionRow } from "@/components/financeiro/transaction-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** Estorna um lançamento conciliado criando um lançamento compensatório; o original é preservado. */
export function ReversalDialog({
  original,
  onClose,
  onSaved,
}: {
  original: TransactionRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const parsedReason = reversalReason.parse(reason);
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) {
        toast.error("Sessão expirada. Entre novamente.");
        setBusy(false);
        return;
      }
      const { error: rpcError } = await supabase.rpc("reverse_transaction", {
        _transaction: original.id,
        _reason: parsedReason,
      });
      if (rpcError) {
        // Migration 0066 ainda não aplicada (preview antes da publicação):
        // a RPC não existe — usa o insert direto de antes. Qualquer outro
        // erro da RPC (ex.: duplo estorno) é exibido, sem fallback.
        if (!isMissingFunctionError(rpcError)) throw Error(rpcError.message);
        const { error } = await supabase
          .from("transactions")
          .insert(buildReversal(original, parsedReason, userData.user.id));
        if (error) throw Error(error.message);
      }
      // O estorno de um lançamento de conta baixada REABRE a conta. A RPC
      // já faz isso quando a migration 0068 está aplicada; no preview, a
      // RPC antiga ainda não tem essa lógica, então a reabertura é feita
      // aqui pelo cliente. Se a RPC já reabriu, não há conta vinculada —
      // a consulta volta vazia e nada acontece.
      const { data: linkedBill } = await supabase
        .from("financial_bills")
        .select("id")
        .eq("transaction_id", original.id)
        .maybeSingle();
      if (linkedBill) {
        const { error: reopenError } = await supabase
          .from("financial_bills")
          .update(reopenBillPayload())
          .eq("id", linkedBill.id);
        if (reopenError) {
          toast.error("Estorno registrado, mas a conta não pôde ser reaberta. Reabra-a manualmente em Contas.");
        }
      }
      toast.success("Estorno registrado. O lançamento original foi preservado.");
      onSaved();
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível registrar o estorno.");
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
          <DialogTitle>Estornar lançamento</DialogTitle>
          <DialogDescription>
            Um lançamento compensatório de mesmo valor será criado com o tipo oposto, na mesma data.
            O lançamento original não é editado nem excluído.
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-md border bg-muted/50 p-3 text-sm">
          <p className="font-semibold">{original.description}</p>
          <p className="text-muted-foreground">
            {original.type === "receita" ? "Receita" : "Despesa"} ·{" "}
            {brl.format(Number(original.amount))} ·{" "}
            {new Date(`${original.due_date}T12:00:00`).toLocaleDateString("pt-BR")}
          </p>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="reversal-reason">Motivo do estorno (obrigatório)</Label>
            <Textarea
              id="reversal-reason"
              required
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy || !reason.trim()}>
              {busy ? "Registrando…" : "Confirmar estorno"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
