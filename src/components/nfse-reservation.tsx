import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileText, RefreshCw, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from "@/components/ui/alert-dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NFSE_LABELS, fiscalCanEdit, fiscalDraftSchema, type FiscalDraft } from "@/lib/nfse";
import { consultFiscalStatus, getFiscalReservation, saveFiscalDraft } from "@/lib/nfse.functions";
import { formatDate, money } from "@/lib/management";
import { Link } from "@tanstack/react-router";

const blank: FiscalDraft = { customer_kind: "hospede", name: "", document: "", address: "", email: "", description: "", amount: 0, adjustment_reason: "" };
export function NfseReservationAction({ reservationId, disabled = false }: { reservationId: string; disabled?: boolean }) {
 const [open, setOpen] = useState(false), [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false);
 const read = useServerFn(getFiscalReservation), save = useServerFn(saveFiscalDraft), consult = useServerFn(consultFiscalStatus);
 const query = useQuery({ queryKey: ["fiscal", "reservation", reservationId], queryFn: () => read({ data: { id: reservationId } }), enabled: open, staleTime: 15000 });
 const qc = useQueryClient();
 const [form, setForm] = useState<FiscalDraft>(blank), [value, setValue] = useState("");
 const data = query.data;
 useEffect(() => {
  if (!data) return;
  const prev = fiscalDraftSchema.safeParse(data.document?.payload);
  const next = prev.success ? prev.data : { ...blank, ...data.guest, amount: Number(data.reservation.total_amount), description: `Serviço de hospedagem de ${formatDate(data.reservation.check_in)} a ${formatDate(data.reservation.check_out)}.` };
  setForm(next); setValue(next.amount > 0 ? next.amount.toFixed(2) : "");
 }, [data]);
 const status = data?.document?.status ?? "nao_emitida";
 const editable = Boolean(data?.admin) && fiscalCanEdit(status);
 const changed = Math.round(Number(value) * 100) !== Math.round(Number(data?.reservation.total_amount ?? 0) * 100);
 async function persist(request: boolean) {
  setBusy(true);
  try {
   const result = await save({ data: { id: reservationId, request, draft: { ...form, amount: Number(value.replace(",", ".")) } } });
   await qc.invalidateQueries({ queryKey: ["fiscal"] }); setConfirm(false);
   if (result.document.status === "erro") toast.error(result.message); else toast.success(result.message);
  } catch(e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar a nota."); } finally { setBusy(false); }
 }
 function choose(kind: "hospede" | "empresa") { const person = kind === "hospede" ? data?.guest : data?.company; setForm((f) => ({ ...f, customer_kind: kind, name: person?.name ?? "", document: person?.document ?? "", email: person?.email ?? "", address: person?.address ?? "" })); }
 return <>
  <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => setOpen(true)}><FileText className="h-4 w-4" /> Emitir Nota Fiscal (NFS-e)</Button>
  <Dialog open={open} onOpenChange={(v) => { if (!busy) setOpen(v); }}><DialogContent className="max-h-[90vh] max-w-[calc(100%-1rem)] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>Nota Fiscal de Serviço (NFS-e)</DialogTitle><DialogDescription>{data?.reservation.guest_name ?? "Reserva"} · Hospedagem</DialogDescription></DialogHeader>
   {query.isLoading ? <p>Carregando dados fiscais…</p> : query.error ? <p role="alert" className="text-sm text-destructive">{query.error instanceof Error ? query.error.message : "Falha ao carregar."}</p> : data && <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2"><Badge variant={status === "erro" ? "destructive" : status === "autorizada" ? "default" : "outline"}>{NFSE_LABELS[status]}</Badge><Button size="sm" variant="ghost" disabled={busy} onClick={async () => { setBusy(true); try { const r=await consult({ data: { id: reservationId } }); await query.refetch(); toast.info(r.message); } catch(e) { toast.error(e instanceof Error ? e.message : "Falha na consulta."); } finally { setBusy(false); } }}><RefreshCw className="h-4 w-4" /> Consultar status</Button></div>
    <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm"><p className="font-medium">Emissor ainda não conectado</p><p>As informações podem ser preparadas e salvas. A emissão oficial e a consulta ao portal dependem da configuração do emissor e das credenciais.</p>{data.admin && <Button variant="link" asChild className="h-auto px-0"><Link to="/fiscal">Configurações / Fiscal</Link></Button>}</div>
    <dl className="grid grid-cols-2 gap-2 text-sm"><div><dt className="text-muted-foreground">Valor cobrado</dt><dd>{money.format(Number(data.reservation.total_amount))}</dd></div><div><dt className="text-muted-foreground">Valor recebido</dt><dd>{money.format(Number(data.reservation.paid_amount))}</dd></div><div className="col-span-2"><dt className="text-muted-foreground">Período da estadia</dt><dd>{formatDate(data.reservation.check_in)} → {formatDate(data.reservation.check_out)}</dd></div></dl>
    {data.document?.last_error && <p role="alert" className="break-words text-sm text-destructive">{data.document.last_error}</p>}
    {data.document?.invoice_number && <p className="text-sm">Número NFS-e: <strong>{data.document.invoice_number}</strong></p>}
    {data.document?.verification_code && <p className="break-all text-sm">Código de verificação: {data.document.verification_code}</p>}
    {data.document?.protocol && <p className="break-all text-sm">Protocolo: {data.document.protocol}</p>}
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void persist(false); }}>
     <Tabs value={form.customer_kind} onValueChange={(v) => choose(v === "empresa" ? "empresa" : "hospede")}><TabsList className="w-full"><TabsTrigger disabled={!editable || busy} value="hospede">Hóspede (CPF)</TabsTrigger><TabsTrigger disabled={!editable || busy} value="empresa">Empresa / Tomador (CNPJ)</TabsTrigger></TabsList></Tabs>
     {form.customer_kind === "empresa" && !data.company && <p className="text-xs text-muted-foreground">Sem empresa vinculada à reserva. Preencha o tomador abaixo; o cadastro do hóspede não será alterado.</p>}
     <fieldset disabled={!editable || busy} className="space-y-3">
      {([["name", form.customer_kind === "empresa" ? "Razão social do tomador" : "Nome completo do tomador"], ["document", form.customer_kind === "empresa" ? "CNPJ" : "CPF"], ["email", "E-mail do tomador (opcional)"]] as const).map(([key,label]) => <div key={key} className="space-y-1"><Label htmlFor={`nfse-${key}`}>{label}</Label><Input id={`nfse-${key}`} type={key === "email" ? "email" : "text"} required={key !== "email"} maxLength={key === "document" ? 20 : 200} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></div>)}
      <div className="space-y-1"><Label htmlFor="nfse-address">Endereço completo do tomador (inclua CEP, cidade e UF)</Label><Textarea id="nfse-address" required maxLength={1000} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
      <div className="space-y-1"><Label htmlFor="nfse-description">Descrição do serviço</Label><Textarea id="nfse-description" required maxLength={3000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
      <div className="space-y-1"><Label htmlFor="nfse-amount">Valor da nota (R$)</Label><Input id="nfse-amount" type="number" required min="0.01" max="1000000" step="0.01" value={value} onChange={(e) => setValue(e.target.value)} /><p className="text-xs text-muted-foreground">Este ajuste é só fiscal: não altera o valor da reserva nem registra novo recebimento.</p></div>
      {changed && <div className="space-y-1"><Label htmlFor="nfse-reason">Motivo do ajuste fiscal</Label><Input id="nfse-reason" required minLength={5} maxLength={500} value={form.adjustment_reason} onChange={(e) => setForm({ ...form, adjustment_reason: e.target.value })} /></div>}
     </fieldset>
     {editable && <div className="flex flex-wrap gap-2"><Button type="submit" variant="secondary" disabled={busy}><Save className="h-4 w-4" /> Salvar preparação</Button><Button type="button" disabled={busy} onClick={() => { const p=fiscalDraftSchema.safeParse({ ...form, amount: Number(value) }); if (!p.success) return void toast.error(p.error.issues[0]?.message); if (changed && form.adjustment_reason.trim().length < 5) return void toast.error("Informe o motivo do ajuste fiscal."); setConfirm(true); }}><FileText className="h-4 w-4" />{status === "erro" ? "Reenviar NFS-e" : "Emitir NFS-e"}</Button></div>}
    </form>
    <section className="space-y-2 border-t pt-3"><h3 className="text-sm font-semibold">Histórico fiscal</h3>{data.events.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma ação fiscal nesta reserva.</p> : <ul className="space-y-2">{data.events.map((ev) => <li key={ev.id} className="border-b pb-2 text-xs"><p className="font-medium">{new Date(ev.created_at).toLocaleString("pt-BR")} · {ev.action === "preparacao_salva" ? "Preparação salva" : ev.action === "emissao_nao_enviada" ? "Emissão não enviada" : ev.action}</p><p>{NFSE_LABELS[ev.status]}{ev.message ? ` · ${ev.message}` : ""}</p></li>)}</ul>}</section>
   </div>}
  </DialogContent></Dialog>
  <AlertDialog open={confirm} onOpenChange={setConfirm}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Solicitar NFS-e de {money.format(Number(value) || 0)}?</AlertDialogTitle><AlertDialogDescription>O emissor ainda não está conectado. A tentativa será registrada como erro, sem envio ao governo. A reserva, o check-out e o caixa permanecem inalterados.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel><Button disabled={busy} onClick={() => void persist(true)}>Confirmar solicitação</Button></AlertDialogFooter></AlertDialogContent></AlertDialog>
 </>;
}
