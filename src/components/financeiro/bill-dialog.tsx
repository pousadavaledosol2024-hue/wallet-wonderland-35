import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { DESPESA_CATEGORIES, RECEITA_CATEGORIES } from "@/lib/dre";
import type { BillKind, FinancialBill } from "@/lib/financial-bills";

export interface BillFormValues {
  category: string;
  description: string;
  counterparty: string;
  amount: number;
  due_date: string;
  business_unit: string;
  notes: string;
}

/** Valores iniciais para "Transformar em conta" a partir de um lançamento pendente. */
export function billFormFromPending(tx: {
  type: string;
  category: string;
  description: string;
  amount: number | string;
  due_date: string;
  business_unit: string;
}): BillFormValues {
  return {
    category: tx.category,
    description: tx.description,
    counterparty: "",
    amount: Number(tx.amount),
    due_date: tx.due_date,
    business_unit: tx.business_unit,
    notes: "",
  };
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: BillKind;
  bill: FinancialBill | null;
  initial?: BillFormValues | null;
  /** Id do lançamento pendente que esta conta substitui (transformação). */
  transformTransactionId?: string | null;
  onSaved: () => void;
}

export function BillDialog({
  open,
  onOpenChange,
  kind,
  bill,
  initial,
  transformTransactionId,
  onSaved,
}: Props) {
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [counterparty, setCounterparty] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [businessUnit, setBusinessUnit] = useState("geral");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const categorias = kind === "pagar" ? DESPESA_CATEGORIES : RECEITA_CATEGORIES;

  useEffect(() => {
    if (open) {
      const src = bill ?? initial;
      setCategory(src?.category ?? "");
      setDescription(src?.description ?? "");
      setCounterparty(src && "counterparty" in src ? src.counterparty : "");
      setAmount(src ? String(src.amount) : "");
      setDueDate(src?.due_date ?? new Date().toISOString().slice(0, 10));
      setBusinessUnit(src?.business_unit ?? "geral");
      setNotes(src && "notes" in src ? src.notes : "");
    }
  }, [open, bill, initial]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const value = parseFloat(amount.replace(",", "."));
    if (!value || value <= 0 || !category || !description || !dueDate) {
      toast.error("Preencha todos os campos obrigatórios.");
      return;
    }
    setSaving(true);
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) {
      toast.error("Sessão expirada. Entre novamente.");
      setSaving(false);
      return;
    }
    const payload = {
      kind,
      category,
      description,
      counterparty: counterparty.trim(),
      amount: value,
      due_date: dueDate,
      business_unit: businessUnit,
      notes: notes.trim(),
      user_id: userData.user.id,
    };
    const { error } = bill
      ? await supabase.from("financial_bills").update(payload).eq("id", bill.id)
      : await supabase.from("financial_bills").insert(payload);
    if (error) {
      toast.error("Não foi possível salvar a conta. Tente novamente.");
      setSaving(false);
      return;
    }
    if (!bill && transformTransactionId) {
      // A conta substitui o lançamento pendente: ele era um rascunho do
      // mesmo compromisso e agora vive como conta, com vencimento e baixa.
      const { error: deleteError } = await supabase
        .from("transactions")
        .delete()
        .eq("id", transformTransactionId)
        .eq("status", "pendente");
      if (deleteError) {
        toast.error(
          "Conta criada, mas o lançamento pendente não pôde ser removido. Exclua-o em Lançamentos.",
        );
        setSaving(false);
        onOpenChange(false);
        onSaved();
        return;
      }
    }
    toast.success(bill ? "Conta atualizada!" : "Conta criada!");
    setSaving(false);
    onOpenChange(false);
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {bill
              ? "Editar conta"
              : kind === "pagar"
                ? "Nova conta a pagar"
                : "Nova conta a receber"}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {transformTransactionId && !bill && (
            <p className="rounded-md border bg-muted/50 p-3 text-sm text-muted-foreground">
              Ao salvar, o lançamento pendente será removido: ele passa a viver como esta conta, com
              vencimento e baixa.
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Categoria</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {categorias.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="bill-sector">Setor</Label>
              <select
                id="bill-sector"
                className="h-10 w-full rounded-md border bg-background px-3"
                value={businessUnit}
                onChange={(e) => setBusinessUnit(e.target.value)}
              >
                <option value="pousada">Hospedagem</option>
                <option value="lanchonete">Lanchonete</option>
                <option value="geral">Geral</option>
              </select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="bill-desc">Descrição</Label>
            <Input
              id="bill-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex.: Conta de luz — dezembro"
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="bill-counterparty">{kind === "pagar" ? "Fornecedor" : "Devedor"}</Label>
            <Input
              id="bill-counterparty"
              value={counterparty}
              onChange={(e) => setCounterparty(e.target.value)}
              placeholder={kind === "pagar" ? "Ex.: Elektro" : "Ex.: Empresa parceira"}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="bill-amount">Valor (R$)</Label>
              <Input
                id="bill-amount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0,00"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="bill-due">Vencimento</Label>
              <Input
                id="bill-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="bill-notes">Observações (opcional)</Label>
            <Input
              id="bill-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex.: boleto no e-mail"
            />
          </div>
          <Button type="submit" className="w-full" disabled={saving}>
            {saving ? "Salvando…" : "Salvar"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
