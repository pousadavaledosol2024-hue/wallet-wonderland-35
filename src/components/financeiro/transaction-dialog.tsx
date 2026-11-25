import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { PAYMENT_METHODS, paymentBase, paymentWithChannel, isOtaPayment } from "@/lib/payment-methods";

export type Transaction = Tables<"transactions">;

const CATEGORIAS_RECEITA = ["Hospedagem", "Day use", "Alimentação", "Eventos", "Outros"];
const CATEGORIAS_DESPESA = ["Fornecedores", "Funcionários", "Energia/Água", "Manutenção", "Marketing", "Impostos", "Outros"];
const PAGAMENTOS = [...PAYMENT_METHODS, "Boleto"];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  transaction: Transaction | null;
  onSaved: () => void;
}

export function TransactionDialog({ open, onOpenChange, transaction, onSaved }: Props) {
  const [type, setType] = useState<"receita" | "despesa">("receita");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [status, setStatus] = useState<"pago" | "pendente">("pago");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [channel, setChannel] = useState("");
  const [saving, setSaving] = useState(false);
  const [businessUnit, setBusinessUnit] = useState("pousada");

  useEffect(() => {
    if (open) {
      setType(transaction?.type === "despesa" ? "despesa" : "receita");
      setCategory(transaction?.category ?? "");
      setDescription(transaction?.description ?? "");
      setAmount(transaction ? String(transaction.amount) : "");
      setDueDate(transaction?.due_date ?? new Date().toISOString().slice(0, 10));
      setStatus(transaction?.status === "pendente" ? "pendente" : "pago");
      setPaymentMethod(transaction?.payment_method ? paymentBase(transaction.payment_method) : "");
      setChannel(transaction?.payment_method?.split(" — ").slice(1).join(" — ") ?? "");
      setBusinessUnit(transaction?.business_unit ?? "pousada");
    }
  }, [open, transaction]);

  const categorias = type === "receita" ? CATEGORIAS_RECEITA : CATEGORIAS_DESPESA;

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
      type,
      category,
      description,
      amount: value,
      due_date: dueDate,
      status,
      payment_method: paymentMethod ? paymentWithChannel(paymentMethod, channel) : null,
      user_id: userData.user.id,
      business_unit: businessUnit,
    };

    const { error } = transaction
      ? await supabase.from("transactions").update(payload).eq("id", transaction.id)
      : await supabase.from("transactions").insert(payload);

    setSaving(false);
    if (error) {
      toast.error("Não foi possível salvar. Tente novamente.");
      return;
    }
    toast.success(transaction ? "Lançamento atualizado!" : "Lançamento adicionado!");
    onOpenChange(false);
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{transaction ? "Editar lançamento" : "Novo lançamento"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2"><Label htmlFor="transaction-sector">Setor</Label><select id="transaction-sector" className="h-10 w-full rounded-md border bg-background px-3" value={businessUnit} onChange={(e) => setBusinessUnit(e.target.value)}><option value="pousada">Hospedagem</option><option value="lanchonete">Lanchonete</option><option value="geral">Geral</option></select></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Tipo</Label>
              <Select value={type} onValueChange={(v) => { setType(v as "receita" | "despesa"); setCategory(""); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="receita">Receita</SelectItem>
                  <SelectItem value="despesa">Despesa</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Categoria</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>
                  {categorias.map((c) => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="desc">Descrição</Label>
            <Input
              id="desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex.: Reserva suíte 3 — fim de semana"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="amount">Valor (R$)</Label>
              <Input
                id="amount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0,00"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="due">Data</Label>
              <Input
                id="due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Situação</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as "pago" | "pendente")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="pago">{type === "receita" ? "Recebido" : "Pago"}</SelectItem>
                  <SelectItem value="pendente">Pendente</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Forma de pagamento</Label>
              <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                <SelectTrigger className="h-auto min-h-10 [&>span]:whitespace-normal [&>span]:text-left"><SelectValue placeholder="Opcional" /></SelectTrigger>
                <SelectContent>
                  {PAGAMENTOS.map((p) => (
                    <SelectItem key={p} value={p}>{p}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {paymentMethod === "Repasse OTA / Parceiro Externo" && <div className="space-y-1"><Label htmlFor="transaction-ota-channel">Canal / parceiro (opcional)</Label><Input id="transaction-ota-channel" maxLength={80} value={channel} onChange={event => setChannel(event.target.value)} placeholder="Vrbo, Expedia, Tripadvisor, Decolar" /></div>}
          {isOtaPayment(paymentMethod) && <p className="text-sm font-medium text-primary">Repasse Plataforma · Separado da apuração do Caixa.</p>}
          <Button type="submit" className="w-full" disabled={saving}>
            {saving ? "Salvando..." : "Salvar"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
