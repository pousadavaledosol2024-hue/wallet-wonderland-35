import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileText, RefreshCw, Save, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from "@/components/ui/alert-dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NFSE_LABELS, fiscalCanEdit, fiscalDraftSchema, nfseDescription, type FiscalDraft } from "@/lib/nfse";
import { consultFiscalStatus, getFiscalReservation, recordFiscalMobile } from "@/lib/nfse.functions";
import { formatDate, money, plural } from "@/lib/management";
import { Link } from "@tanstack/react-router";

const blank: FiscalDraft = { customer_kind: "hospede", name: "", document: "", address: "", email: "", description: "", amount: 0, adjustment_reason: "" };
export function NfseReservationAction({ reservationId, disabled = false }: { reservationId: string; disabled?: boolean }) {
 const [open, setOpen] = useState(false), [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false);
 const read = useServerFn(getFiscalReservation), save = useServerFn(recordFiscalMobile), consult = useServerFn(consultFiscalStatus);
 const query = useQuery({ queryKey: ["fiscal", "reservation", reservationId], queryFn: () => read({ data: { id: reservationId } }), enabled: open, staleTime: 15000 });
 const qc = useQueryClient();
 const [manualStatus, setManualStatus] = useState("nao_emitida"), [number, setNumber] = useState(""), [key, setKey] = useState(""), [notes, setNotes] = useState("");
 const [form, setForm] = useState<FiscalDraft>(blank), [value, setValue] = useState("");
 const data = query.data;
 useEffect(() => {
  if (!data) return;
  const prev = fiscalDraftSchema.safeParse(data.document?.payload);
  const next = prev.success ? prev.data : { ...blank, ...data.guest, amount: Number(data.reservation.total_amount), description: nfseDescription(data.reservation, data.names, "hospede") };
  setManualStatus(data.document?.status ?? "nao_emitida"); setNumber(data.document?.invoice_number ?? ""); setKey(data.document?.verification_code ?? ""); setNotes(data.document?.observations ?? "");
  setForm(next); setValue(next.amount > 0 ? next.amount.toFixed(2) : "");
 }, [data]);
 const status = data?.document?.status ?? "nao_emitida";
 const editable = Boolean(data?.admin) && fiscalCanEdit(status);
 const changed = Math.round(Number(value) * 100) !== Math.round(Number(data?.reservation.total_amount ?? 0) * 100);
 async function persist() {
  setBusy(true);
  try {
   const result = await save({ data: { id: reservationId, status: manualStatus as "nao_emitida" | "pendente" | "emitida" | "erro", number, key, notes, guest_names: data?.names.join(", ") ?? "", draft: { ...form, amount: Number(value.replace(",", ".")) } } });
   await qc.invalidateQueries({ queryKey: ["fiscal"] }); setConfirm(false);
   toast.success("Registro fiscal salvo. Nenhuma emissão automática foi realizada.");
  } catch(e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar a nota."); } finally { setBusy(false); }
 }
 function choose(kind: "hospede" | "empresa") { const person = kind === "hospede" ? data?.guest : data?.company; setForm((f) => ({ ...f, customer_kind: kind, name: person?.name ?? "", document: person?.document ?? "", email: person?.email ?? "", address: person?.address ?? "", description: data ? nfseDescription(data.reservation, data.names, kind) : f.description })); }
 return <>
  <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => setOpen(true)}><FileText className="h-4 w-4" /> NFS-e / Preparar nota</Button>
  <Dialog open={open} onOpenChange={(v) => { if (!busy) setOpen(v); }}><DialogContent className="max-h-[90vh] max-w-[calc(100%-1rem)] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>Nota Fiscal de Serviço (NFS-e)</DialogTitle><DialogDescription>{data?.reservation.guest_name ?? "Reserva"} · Hospedagem</DialogDescription></DialogHeader>
   {query.isLoading ? <p>Carregando dados fiscais…</p> : query.error ? <p role="alert" className="text-sm text-destructive">{query.error instanceof Error ? query.error.message : "Falha ao carregar."}</p> : data && <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2"><Badge variant={status === "erro" ? "destructive" : status === "autorizada" ? "default" : "outline"}>{NFSE_LABELS[status]}</Badge><Button size="sm" variant="ghost" disabled={busy} onClick={async () => { setBusy(true); try { const r=await consult({ data: { id: reservationId } }); await query.refetch(); toast.info(r.message); } catch(e) { toast.error(e instanceof Error ? e.message : "Falha na consulta."); } finally { setBusy(false); } }}><RefreshCw className="h-4 w-4" /> Consultar status</Button></div>
    <div className="rounded-md border bg-muted/40 p-3 text-sm"><p className="font-medium">NFS-e Mobile · Portal Nacional</p><p>CNPJ emissor: 57.263.029/0001-83 · Serviço: 09.01.01</p><p className="mt-1 text-xs text-muted-foreground">Emissão realizada no Portal Nacional; este painel prepara os dados e registra a nota. NFS-e não impede check-out ou fechamento de caixa.</p>{data.admin && <Button variant="link" asChild className="h-auto px-0"><Link to="/fiscal">Configurações / Fiscal</Link></Button>}</div>
    <dl className="grid grid-cols-2 gap-2 text-sm"><div><dt className="text-muted-foreground">Valor cobrado</dt><dd>{money.format(Number(data.reservation.total_amount))}</dd></div><div><dt className="text-muted-foreground">Valor recebido</dt><dd>{money.format(Number(data.reservation.paid_amount))}</dd></div><div className="col-span-2"><dt className="text-muted-foreground">Período da estadia</dt><dd>{formatDate(data.reservation.check_in)} → {formatDate(data.reservation.check_out)}</dd></div></dl>
    {data.document?.last_error && <p role="alert" className="break-words text-sm text-destructive">{data.document.last_error}</p>}
    {data.document?.invoice_number && <p className="text-sm">Número NFS-e: <strong>{data.document.invoice_number}</strong></p>}
    {data.document?.verification_code && <p className="break-all text-sm">Código de verificação: {data.document.verification_code}</p>}
    {data.document?.protocol && <p className="break-all text-sm">Protocolo: {data.document.protocol}</p>}
    <p className="text-sm">{plural(data.reservation.guests_count, "hóspede", "hóspedes")}: {data.names.join(", ")} · {data.reservation.breakfast ? "Com café da manhã" : "Sem café da manhã"}</p>
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); setConfirm(true); }}>
     <Tabs value={form.customer_kind} onValueChange={(v) => choose(v === "empresa" ? "empresa" : "hospede")}><TabsList className="w-full"><TabsTrigger disabled={!editable || busy} value="hospede">Hóspede (CPF)</TabsTrigger><TabsTrigger disabled={!editable || busy} value="empresa">Empresa / Tomador (CNPJ)</TabsTrigger></TabsList></Tabs>
     {form.customer_kind === "empresa" && !data.company && <p className="text-xs text-muted-foreground">Sem empresa vinculada à reserva. Preencha o tomador abaixo; o cadastro do hóspede não será alterado.</p>}
     <fieldset disabled={!editable || busy} className="space-y-3">
      {([["name", form.customer_kind === "empresa" ? "Razão social do tomador" : "Nome completo do tomador"], ["document", form.customer_kind === "empresa" ? "CNPJ" : "CPF"], ["email", "E-mail do tomador (opcional)"]] as const).map(([key,label]) => <div key={key} className="space-y-1"><Label htmlFor={`nfse-${key}`}>{label}</Label><Input id={`nfse-${key}`} type={key === "email" ? "email" : "text"} required={key !== "email"} maxLength={key === "document" ? 20 : 200} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></div>)}
      <div className="space-y-1"><Label htmlFor="nfse-address">Endereço completo do tomador (inclua CEP, cidade e UF)</Label><Textarea id="nfse-address" required maxLength={1000} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
      <div className="space-y-1"><Label htmlFor="nfse-description">Descrição do serviço</Label><Textarea id="nfse-description" required maxLength={3000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /><Button type="button" variant="outline" size="sm" onClick={async () => { try { await navigator.clipboard.writeText(form.description); toast.success("Descrição copiada."); } catch { toast.error("Não foi possível copiar."); } }}><Copy className="h-4 w-4" />Copiar descrição</Button></div>
      <div className="space-y-1"><Label htmlFor="nfse-amount">Valor da nota (R$)</Label><Input id="nfse-amount" type="number" required min="0.01" max="1000000" step="0.01" value={value} onChange={(e) => setValue(e.target.value)} /><p className="text-xs text-muted-foreground">Este ajuste é só fiscal: não altera o valor da reserva nem registra novo recebimento.</p></div>
      {changed && <div className="space-y-1"><Label htmlFor="nfse-reason">Motivo do ajuste fiscal</Label><Input id="nfse-reason" required minLength={5} maxLength={500} value={form.adjustment_reason} onChange={(e) => setForm({ ...form, adjustment_reason: e.target.value })} /></div>}
      <div className="space-y-1"><Label htmlFor="nfse-status">Status no Portal Nacional</Label><select id="nfse-status" className="h-10 w-full rounded-md border bg-background px-3" value={manualStatus} onChange={(e) => setManualStatus(e.target.value)}>{["nao_emitida","pendente","emitida","erro"].map((v) => <option key={v} value={v}>{NFSE_LABELS[v]}</option>)}</select></div>
      <div className="space-y-1"><Label htmlFor="nfse-number">Número da nota</Label><Input id="nfse-number" required={manualStatus === "emitida"} maxLength={120} value={number} onChange={(e) => setNumber(e.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="nfse-key">Chave / código de verificação</Label><Input id="nfse-key" maxLength={200} value={key} onChange={(e) => setKey(e.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="nfse-notes">Observações fiscais</Label><Textarea id="nfse-notes" required={manualStatus === "erro"} maxLength={3000} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
     </fieldset>
     {editable && <Button type="submit" disabled={busy}><Save className="h-4 w-4" />Salvar registro fiscal</Button>}
    </form>
    <section className="space-y-2 border-t pt-3"><h3 className="text-sm font-semibold">Histórico fiscal</h3>{data.events.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma ação fiscal nesta reserva.</p> : <ul className="space-y-2">{data.events.map((ev) => <li key={ev.id} className="border-b pb-2 text-xs"><p className="font-medium">{new Date(ev.created_at).toLocaleString("pt-BR")} · {ev.action === "registro_manual" ? "Registro manual NFS-e Mobile" : ev.action === "preparacao_salva" ? "Preparação salva" : ev.action === "emissao_nao_enviada" ? "Emissão não enviada" : ev.action}</p><p>{NFSE_LABELS[ev.status]}{ev.message ? ` · ${ev.message}` : ""}</p></li>)}</ul>}</section>
   </div>}
  </DialogContent></Dialog>
  <AlertDialog open={confirm} onOpenChange={setConfirm}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Salvar registro fiscal de {money.format(Number(value) || 0)}?</AlertDialogTitle><AlertDialogDescription>Confirme que o status, o número e a chave correspondem à nota no NFS-e Mobile. Este registro não emite nem cancela notas no governo e não altera pagamentos ou caixa.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel><Button disabled={busy} onClick={() => void persist()}>Confirmar registro</Button></AlertDialogFooter></AlertDialogContent></AlertDialog>
 </>;
}
