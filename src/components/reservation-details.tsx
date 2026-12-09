import { ReservationResolution } from "@/components/reservation-resolution";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { candidateMatches } from "@/lib/guest-autofill";
import { Badge } from "@/components/ui/badge";
import { formatDate, money, origin, todayISO, managementOptions, isChannelBlock, displayGuestName, stayHours, type Reservation } from "@/lib/management";
import { canCheckIn, paymentAmount, paymentStatus } from "@/lib/reservation-flow";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { configOptions } from "@/lib/admin-config";
import { manageReservation } from "@/lib/reservation-management.functions";
import { CrudActions } from "@/components/crud-actions";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { FileText, LogIn, CreditCard, UserPlus, X, Users } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { ManualBlockForm } from "@/components/manual-block-dialog";
import { ChannelBlockDialog } from "@/components/channel-block-dialog";
import { ageGroup, guestAge, reservationGuestsOptions } from "@/lib/reservation-guests";
import { canUnlinkGuest } from "@/lib/reservation-guest-unlink";
import type { Guest } from "@/lib/guests";
import { maskDocument, maskPhone, maskRg } from "@/lib/guests";
import { fnrhLabel, fnrhCoverageNote, type FnrhStatus } from "@/lib/fnrh";
import { resendFnrh } from "@/lib/fnrh.functions";
import { precheckinPath, precheckinWhatsApp } from "@/lib/precheckin";
import { Copy, MessageCircle } from "lucide-react";
import { parseReservationAmount, reservationFinancialSummary, suggestedStayTotal } from "@/lib/reservation-amount";
import { ORIGIN_CHANNELS, ORIGIN_LABELS, isOtaReservation, originChannel, otaLocator, reservationOrigin, type OriginKind } from "@/lib/ota-reservation";
import { isOtaPayment } from "@/lib/payment-methods";
import { NfseReservationAction } from "@/components/nfse-reservation";
import { PaymentMethodSelect } from "@/components/payment-method-select";

export function ReservationDetails({ reservation, roomName, onClose }: { reservation: Reservation | null; roomName?: string | undefined; onClose: () => void }) {
  const { data: config } = useSuspenseQuery(configOptions);
  /** Check-in/check-out hours come from Site & Galeria settings, never hardcoded. */
  const hours = stayHours(config.settings as Record<string, string>);
  const manage = useServerFn(manageReservation); const qc = useQueryClient();
  const { data: management } = useSuspenseQuery(managementOptions);
  const current = management.reservations.find(r => r.id === reservation?.id) ?? reservation;
  reservation = current;
  const room = management.rooms.find(r => r.id === reservation?.room_id);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [kind, setKind] = useState<"integral" | "sinal">("integral");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("Pix"), [channel, setChannel] = useState(""), [otaTotal, setOtaTotal] = useState("");
  const [editing, setEditing] = useState(false), [busy, setBusy] = useState(false);
  const [fields, setFields] = useState({ name: "", phone: "", email: "", document: "", notes: "", locator: "" });
  const editForm = useRef<HTMLFormElement>(null);
  // Only a different reservation closes the edit form; background refreshes of the same one must not discard it.
  useEffect(() => { setEditing(false); }, [reservation?.id]);
  useEffect(() => { if (editing) { editForm.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); editForm.current?.querySelector("input")?.focus({ preventScroll: true }); } }, [editing]);
  const startEditing = () => { if (!reservation) return; setFields({ name: reservation.guest_name, phone: reservation.guest_phone ?? "", email: reservation.guest_email ?? "", document: reservation.guest_document ?? "", notes: reservation.notes ?? "", locator: otaLocator(reservation) ?? "" }); setEditing(true); };
  useEffect(() => { setPaymentOpen(false); setAmount(""); setKind("integral"); setMethod("Pix"); setChannel(""); setOtaTotal(""); }, [reservation?.id]);
  if (reservation && isChannelBlock(reservation)) return <ChannelBlockDialog block={reservation} roomName={roomName ?? room?.name} admin={config.role === "admin"} onClose={onClose} />;
  if (reservation?.status === "bloqueio") return <ManualBlockForm rooms={config.rooms} block={reservation} open onOpenChange={(open) => { if (!open) onClose(); }} />;
  const financial = reservation ? reservationFinancialSummary(reservation) : null;
  const locked = Boolean(reservation?.import_feed_id) || !["pre_reserva", "confirmada", "hospedado"].includes(reservation?.status ?? "");
  return <Dialog open={Boolean(reservation)} onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="max-h-[85vh] overflow-auto">
      <DialogHeader><DialogTitle className="break-words">{reservation ? displayGuestName(reservation) : ""}</DialogTitle><DialogDescription>{room?.name ?? roomName} · Detalhes da reserva</DialogDescription></DialogHeader>
      {reservation && <div className="space-y-5">
        <ReservationResolution key={`resolution-${reservation.id}`} reservation={reservation} rows={management.reservations} rooms={management.rooms} onComplete={onClose} />
        <div className="flex flex-wrap gap-2"><Badge variant="secondary">{reservation.status === "hospedado" ? "Hospedado" : reservation.status === "pre_reserva" ? "Pré-reserva" : reservation.status === "finalizada" ? "Finalizada" : "Confirmada"}</Badge><Badge variant="outline">{origin(reservation)}</Badge><Badge variant="outline" className="max-w-full whitespace-normal">{paymentStatus(Number(reservation.total_amount), Number(reservation.paid_amount), reservation.payment_method)}</Badge><Badge variant={reservation.breakfast ? "secondary" : "outline"}>{reservation.breakfast ? "Com Café" : "Sem Café"}</Badge>{reservation.precheckin_completed_at && <Badge variant="secondary">FNRH Preenchida</Badge>}{financial?.partner && <Badge>Empresa Parceira (-5%)</Badge>}{financial?.discountApplied && !financial.partner && <Badge variant="secondary">Desconto aplicado</Badge>}</div>
        {financial && <section className="space-y-2 border-y py-3 text-sm"><dl className="flex flex-wrap items-baseline justify-between gap-2 font-semibold"><dt>Valor líquido cobrado (vale este)</dt><dd className="text-lg">{money.format(financial.net)}</dd></dl>{financial.partner && <p className="text-muted-foreground">Desconto Empresa Parceira de 5% incluído no total.</p>}{financial.siteTotal && <Badge variant="outline">Valor enviado pelo site</Badge>}<AmountEditor key={`amount-${reservation.id}`} reservation={reservation} roomRate={Number(room?.daily_rate ?? 0)} settings={config.settings as Record<string, string>} /></section>}
        <dl className="grid grid-cols-2 gap-4 text-sm">
          <div><dt className="text-muted-foreground">Entrada</dt><dd className="font-medium">{formatDate(reservation.check_in)}{hours.checkin ? ` · a partir das ${hours.checkin}` : ""}</dd></div>
          <div><dt className="text-muted-foreground">Saída</dt><dd className="font-medium">{formatDate(reservation.check_out)}{hours.checkout ? ` · até ${hours.checkout}` : ""}</dd></div>
          <div><dt className="text-muted-foreground">Hóspedes</dt><dd>{reservation.guests_count}</dd></div>
          <div><dt className="text-muted-foreground">Origem</dt><dd className="break-words">{ORIGIN_LABELS[reservationOrigin(reservation)]}{reservation.source ? ` · ${origin(reservation)}` : ""}</dd></div>
          {isOtaReservation(reservation) && <div className="col-span-2"><dt className="text-muted-foreground">Número da reserva OTA</dt><dd className="break-words">{otaLocator(reservation) || "Não informado"}</dd></div>}
          {reservation.payment_method && <div className="col-span-2"><dt className="text-muted-foreground">Forma de pagamento</dt><dd className="break-words">{reservation.payment_method}</dd></div>}
          <div><dt className="text-muted-foreground">Total</dt><dd>{money.format(Number(reservation.total_amount))}</dd></div>
          <div><dt className="text-muted-foreground">Pago</dt><dd>{money.format(Number(reservation.paid_amount))}</dd></div>
          {reservation.guest_phone && <div className="col-span-2"><dt className="text-muted-foreground">Telefone</dt><dd>{maskPhone(reservation.guest_phone)}</dd></div>}
        </dl>
        {reservation.notes && <p className="whitespace-pre-wrap break-words border-t pt-4 text-sm">{reservation.notes}</p>}
        {!locked && <div className="flex flex-wrap items-center gap-3 border-t pt-4">
          <Label htmlFor="reservation-breakfast" className="text-sm font-medium">Café da manhã</Label>
          <Select value={reservation.breakfast ? "com" : "sem"} disabled={busy} onValueChange={async v => { const next = v === "com"; if (next === reservation.breakfast) return; setBusy(true); try { await manage({ data: { action: "breakfast", id: reservation.id, breakfast: next } }); await qc.invalidateQueries({ queryKey: managementOptions.queryKey }); toast.success(next ? "Reserva marcada como Com Café." : "Reserva marcada como Sem Café."); } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível atualizar."); } finally { setBusy(false); } }}>
            <SelectTrigger id="reservation-breakfast" className="w-52"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="com">Com Café da Manhã</SelectItem><SelectItem value="sem">Sem Café da Manhã</SelectItem></SelectContent>
          </Select>
        </div>}
        <ReservationGuests reservationId={reservation.id} reservation={reservation} />
        <PrecheckinLink reservation={reservation} />
        <OriginDetails key={`origin-${reservation.id}`} reservation={reservation} />
        <FnrhStatusPanel reservation={reservation} disabled={busy || editing} />
        <NfseReservationAction key={`nfse-${reservation.id}`} reservationId={reservation.id} disabled={busy} />
        {reservation.payment_proof_path && <Button type="button" variant="outline" size="sm" disabled={config.role !== "admin"} onClick={async () => { const { data, error } = await supabase.storage.from("booking-receipts").createSignedUrl(reservation.payment_proof_path ?? "", 60); if (error || !data) return void toast.error("Sem acesso ao comprovante."); window.open(data.signedUrl, "_blank", "noopener,noreferrer"); }}><FileText className="h-4 w-4" />Ver comprovante enviado</Button>}
        {["pre_reserva", "confirmada", "hospedado"].includes(reservation.status) && <section className="space-y-3 border-t pt-4">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={busy || (Number(reservation.total_amount) > 0 && Number(reservation.paid_amount) >= Number(reservation.total_amount))} onClick={() => setPaymentOpen(!paymentOpen)}><CreditCard className="h-4 w-4" />Confirmar pagamento</Button>
            {reservation.status !== "hospedado" && <Button disabled={busy || !canCheckIn(reservation, room?.status, todayISO())} onClick={async () => { setBusy(true); try { await manage({ data: { action: "checkin", id: reservation.id } }); await qc.invalidateQueries({ queryKey: managementOptions.queryKey }); toast.success("Check-in realizado. Quarto ocupado."); onClose(); } catch(e) { toast.error(e instanceof Error ? e.message : "Não foi possível realizar o check-in."); } finally { setBusy(false); } }}><LogIn className="h-4 w-4" />Check-in</Button>}
          </div>
          {reservation.status !== "hospedado" && !canCheckIn(reservation, room?.status, todayISO()) && <p className="text-sm text-muted-foreground">{room?.status !== "disponivel" ? "O quarto precisa estar disponível para o check-in." : "Check-in disponível no período da reserva, até o dia da saída — inclusive para chegada de madrugada."}</p>}
          {paymentOpen && <form className="grid gap-3" onSubmit={async e => { e.preventDefault(); setBusy(true); try { const total = Number(reservation.total_amount) === 0 && isOtaReservation(reservation) ? Number(otaTotal.replace(",", ".")) : Number(reservation.total_amount); const value = paymentAmount(total, Number(reservation.paid_amount), kind, Number(amount.replace(",", "."))); await manage({ data: { action: "payment", id: reservation.id, kind, amount: value, method: method as (typeof import("@/lib/payment-methods").PAYMENT_METHODS)[number], channel, ...(Number(reservation.total_amount) === 0 && isOtaReservation(reservation) ? { total } : {}) } }); await qc.invalidateQueries({ queryKey: managementOptions.queryKey }); setPaymentOpen(false); toast.success(isOtaPayment(method) ? "Pagamento pela plataforma registrado." : "Pagamento confirmado."); } catch(e) { toast.error(e instanceof Error ? e.message : "Não foi possível confirmar pagamento."); } finally { setBusy(false); } }}>
            {Number(reservation.total_amount) === 0 && isOtaReservation(reservation) && <div className="space-y-1"><Label htmlFor="reservation-ota-total">Valor líquido a receber / repassado pela OTA (R$)</Label><Input id="reservation-ota-total" required type="number" min="0.01" max="1000000" step="0.01" value={otaTotal} onChange={event => setOtaTotal(event.target.value)} /></div>}
            <Label htmlFor="reservation-payment-kind">Status de pagamento</Label><Select value={kind} onValueChange={v => setKind(v as "integral" | "sinal")}><SelectTrigger id="reservation-payment-kind"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="integral">Pago integral</SelectItem><SelectItem value="sinal">Sinal Pago</SelectItem></SelectContent></Select>
            {kind === "sinal" ? <div className="space-y-1"><Label htmlFor="reservation-payment-amount">Sinal recebido agora (R$)</Label><Input id="reservation-payment-amount" inputMode="decimal" required value={amount} onChange={e => setAmount(e.target.value)} /></div> : <p className="text-sm">Saldo a confirmar: {money.format(Math.max(0, Number(reservation.total_amount) - Number(reservation.paid_amount)))}</p>}
            <PaymentMethodSelect id="reservation-payment-method" value={method} onChange={setMethod} channel={channel} onChannelChange={setChannel} />
            {isOtaPayment(method) && <p className="text-sm font-medium text-primary">Pago via OTA (Repasse Plataforma) · Sem cobrança da hospedagem no balcão.</p>}
            <div className="flex gap-2"><Button type="submit" disabled={busy}>{busy ? "Confirmando..." : "Confirmar recebimento"}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => setPaymentOpen(false)}>Cancelar</Button></div>
          </form>}
        </section>}
        <CrudActions name="reserva" disabled={busy || locked} deleteDisabled={config.role !== "admin" || reservation.status === "hospedado" || Number(reservation.paid_amount) > 0} reason="Reservas importadas, históricas ou com pagamentos/estadia devem ser preservadas." onEdit={startEditing} deleteLabel="Cancelar" description="Cancelar esta reserva e liberar suas datas? O histórico será mantido. Reservas com comandas não podem ser canceladas aqui." onDelete={async () => { try { await manage({ data: { action: "cancel", id: reservation.id } }); await qc.invalidateQueries({ queryKey: ["management"] }); onClose(); toast.success("Reserva cancelada"); } catch(e) { toast.error(e instanceof Error ? e.message : "Não foi possível cancelar"); throw e; } }} />
        {locked && Boolean(reservation.import_feed_id) && OPEN.includes(reservation.status) && <p className="text-sm text-muted-foreground">Reserva importada do canal: os dados do hóspede vêm das fichas FNRH. Use "Editar origem e número da reserva OTA" para alterar o localizador e as observações.</p>}
        {editing && <form ref={editForm} className="space-y-3 border-t pt-4" onSubmit={async e => { e.preventDefault(); setBusy(true); try { await manage({ data: { action: "edit", id: reservation.id, ...fields } }); await qc.invalidateQueries({ queryKey: ["management"] }); toast.success("Ficha atualizada"); onClose(); } catch(e) { toast.error(e instanceof Error ? e.message : "Não foi possível alterar"); } finally { setBusy(false); } }}>{([["name", "Nome"], ["document", "Documento"], ["phone", "Telefone"], ["email", "E-mail"]] as const).map(([key, label]) => <div key={key} className="space-y-1"><Label htmlFor={`reservation-${key}`}>{label}</Label><Input id={`reservation-${key}`} type={key === "email" ? "email" : "text"} maxLength={key === "phone" ? 30 : key === "document" ? 60 : 120} required={key === "name"} value={fields[key]} onChange={e => setFields({ ...fields, [key]: e.target.value })} /></div>)}<Label htmlFor="reservation-notes">Observações</Label><Textarea id="reservation-notes" maxLength={5000} value={fields.notes} onChange={e => setFields({ ...fields, notes: e.target.value })} /><div className="flex gap-2"><Button type="submit" disabled={busy}>Salvar alterações</Button><Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(false)}>Cancelar</Button></div></form>}
      </div>}
    </DialogContent>
  </Dialog>;
}

/** Full FNRH list of every occupant (adults and children) linked to the reservation. */
function ReservationGuests({ reservationId, reservation }: { reservationId: string; reservation: Reservation }) {
  const qc = useQueryClient();
  const manage = useServerFn(manageReservation);
  const { data: linked } = useSuspenseQuery(reservationGuestsOptions(reservationId));
  const { data: allGuests } = useSuspenseQuery({ queryKey: ["guests-pf"], queryFn: async () => { const { data, error } = await supabase.from("guests").select("*").neq("person_type", "pj").order("full_name"); if (error) throw error; return data as Guest[]; } });
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [unlinkTarget, setUnlinkTarget] = useState<(typeof linked)[number] | null>(null);
  // O titular só pode ser desvinculado antes do check-in; após o check-in a
  // FNRH já foi enviada com ele. Vale em reserva direta e importada: o
  // desvincular só mexe no vínculo local, não nos dados do canal.
  const canUnlink = canUnlinkGuest(reservation);
  const unlinkSuccessor = unlinkTarget ? [...linked].filter(l => l.guest_id !== unlinkTarget.guest_id).sort((a, b) => a.created_at.localeCompare(b.created_at))[0] : undefined;
  const linkedIds = new Set(linked.map(l => l.guest_id));
  const candidates = allGuests.filter(g => !linkedIds.has(g.id) && (!search.trim() || candidateMatches({ full_name: g.full_name, document: g.document ?? "" }, search)));
  const refresh = () => qc.invalidateQueries({ queryKey: ["reservation-guests", reservationId] });
  const add = async (guestId: string) => {
    setBusy(true);
    try {
      const { data: account } = await supabase.rpc("account_owner");
      const { error } = await supabase.from("reservation_guests").insert({ user_id: account as string, reservation_id: reservationId, guest_id: guestId });
      if (error) throw error;
      setSearch(""); setAdding(false); await refresh(); toast.success("Hóspede vinculado à reserva.");
    } catch { toast.error("Não foi possível vincular o hóspede."); } finally { setBusy(false); }
  };
  const remove = async (id: string) => {
    setBusy(true);
    try {
      const { error } = await supabase.from("reservation_guests").delete().eq("id", id);
      if (error) throw error;
      await refresh(); toast.success("Hóspede removido da reserva.");
    } catch { toast.error("Não foi possível remover o hóspede."); } finally { setBusy(false); }
  };
  const confirmUnlink = async () => {
    if (!unlinkTarget) return;
    setBusy(true);
    try {
      await manage({ data: { action: "unlink-guest", id: reservationId, guestId: unlinkTarget.guest_id } });
      await refresh();
      await qc.invalidateQueries({ queryKey: managementOptions.queryKey });
      setUnlinkTarget(null);
      toast.success("Hóspede desvinculado da reserva.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível desvincular o hóspede."); } finally { setBusy(false); }
  };
  const today = new Date();
  const coverageNote = fnrhCoverageNote(linked.length, reservation.guests_count);
  return <section className="space-y-3 border-t pt-4">
    <div className="flex items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><Users className="h-4 w-4" />Hóspedes (FNRH)</h3>
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setAdding(!adding)}><UserPlus className="h-4 w-4" />Vincular hóspede</Button>
    </div>
    {linked.length === 0 && <p className="text-sm text-muted-foreground">Nenhum hóspede cadastrado vinculado a esta reserva.</p>}
    {coverageNote && <p className="text-sm font-medium text-warning-foreground">{coverageNote}</p>}
    <ul className="space-y-3">
      {linked.map(l => { const g = l.guest; const age = guestAge(g.birth_date, today); const group = ageGroup(age); return <li key={l.id} className="rounded-md border p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium break-words">{g.full_name}</span>
          <span className="flex items-center gap-2">
            {l.is_primary && <Badge variant="secondary">Titular</Badge>}
            {l.is_primary && canUnlink && <Button type="button" variant="ghost" size="sm" aria-label={`Desvincular ${g.full_name}`} disabled={busy} onClick={() => setUnlinkTarget(l)}>Desvincular</Button>}
            {group && <Badge variant="outline">{group}{age !== null ? ` · ${age} anos` : ""}</Badge>}
            {!l.is_primary && <Button type="button" variant="ghost" size="icon" aria-label={`Remover ${g.full_name}`} disabled={busy} onClick={() => void remove(l.id)}><X className="h-4 w-4" /></Button>}
          </span>
        </div>
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-muted-foreground">
          <div><dt className="inline">Documento: </dt><dd className="inline text-foreground">{g.document ? maskDocument(g.document) : "—"}</dd></div>
          <div><dt className="inline">Nascimento: </dt><dd className="inline text-foreground">{g.birth_date ? formatDate(g.birth_date) : "—"}</dd></div>
          <div><dt className="inline">Nacionalidade: </dt><dd className="inline text-foreground">{g.nationality || "—"}</dd></div>
          <div><dt className="inline">Telefone: </dt><dd className="inline text-foreground">{g.phone ? maskPhone(g.phone) : "—"}</dd></div>
          <div className="col-span-2"><dt className="inline">E-mail: </dt><dd className="inline break-words text-foreground">{g.email ?? "—"}</dd></div>
          <div className="col-span-2"><dt className="inline">Endereço: </dt><dd className="inline break-words text-foreground">{g.address ?? "—"}</dd></div>
          {g.rg && <div className="col-span-2"><dt className="inline">RG: </dt><dd className="inline text-foreground">{maskRg(g.rg)}{g.rg_issuer ? ` (${g.rg_issuer})` : ""}</dd></div>}
          {g.fnrh_data && <><div className="col-span-2"><dt className="inline">Última procedência: </dt><dd className="inline text-foreground">{g.fnrh_data.previous.city}/{g.fnrh_data.previous.state} · {g.fnrh_data.previous.country}</dd></div><div className="col-span-2"><dt className="inline">Próximo destino: </dt><dd className="inline text-foreground">{g.fnrh_data.next.city}/{g.fnrh_data.next.state} · {g.fnrh_data.next.country}</dd></div></>}
        </dl>
      </li>; })}
    </ul>
    {adding && <div className="space-y-2 rounded-md border p-3">
      <Label htmlFor="reservation-guest-search">Buscar por nome ou CPF</Label>
      <Input id="reservation-guest-search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Nome ou CPF do hóspede" maxLength={120} />
      <ul className="max-h-48 space-y-1 overflow-auto">
        {candidates.length === 0 && <li className="text-sm text-muted-foreground">Nenhum cadastro encontrado. Cadastre em Clientes / FNRH.</li>}
        {candidates.slice(0, 20).map(g => <li key={g.id}><Button type="button" variant="ghost" className="w-full justify-start" disabled={busy} onClick={() => void add(g.id)}>{g.full_name}{g.document ? ` · ${maskDocument(g.document)}` : ""}</Button></li>)}
      </ul>
    </div>}
    <AlertDialog open={Boolean(unlinkTarget)} onOpenChange={value => { if (!busy) setUnlinkTarget(value ? unlinkTarget : null); }}>
      <AlertDialogContent className="max-w-[calc(100%-2rem)] sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>Desvincular {unlinkTarget?.guest.full_name} desta reserva?</AlertDialogTitle>
          <AlertDialogDescription>
            O hóspede será removido desta reserva, mas o cadastro dele em Clientes / FNRH será mantido.
            {unlinkSuccessor ? ` O hóspede ${unlinkSuccessor.guest.full_name} passará a ser o titular.` : ""}
            {" "}Depois você poderá vincular outro hóspede.
            {reservation.import_feed_id ? " Esta reserva veio do canal (Airbnb/Booking): uma nova sincronização do canal pode trazer os dados do hóspede de volta." : ""}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
          <Button variant="destructive" disabled={busy} onClick={() => void confirmUnlink()}>{busy ? "Aguarde…" : "Desvincular hóspede"}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>;
}

function FnrhStatusPanel({ reservation, disabled = false }: { reservation: Reservation; disabled?: boolean }) {
  const resend = useServerFn(resendFnrh); const qc = useQueryClient(); const [busy, setBusy] = useState(false);
  const r = reservation as Reservation & { fnrh_status?: FnrhStatus; fnrh_protocol?: string | null; fnrh_error?: string | null; fnrh_sent_at?: string | null };
  const status = r.fnrh_status ?? "pendente";
  return <section className="space-y-2 border-t pt-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Badge variant={status === "erro" ? "destructive" : status === "enviado" ? "default" : "outline"}>{fnrhLabel[status]}</Badge>
      <Button size="sm" variant="outline" disabled={disabled || busy || reservation.status !== "hospedado"} onClick={async () => { setBusy(true); try { const res = await resend({ data: { id: reservation.id } }); await qc.invalidateQueries({ queryKey: managementOptions.queryKey }); res.status === "enviado" ? toast.success("FNRH enviada.") : toast.error(res.message ?? fnrhLabel[res.status]); } catch (e) { toast.error(e instanceof Error ? e.message : "Falha no envio."); } finally { setBusy(false); } }}>{reservation.status !== "hospedado" ? "Envio automático no check-in" : status === "enviado" ? "Reenviar FNRH" : "Enviar FNRH"}</Button>
    </div>
    {r.fnrh_protocol && <p className="text-sm">Protocolo: <span className="font-medium">{r.fnrh_protocol}</span></p>}
    {r.fnrh_error && status !== "enviado" && <p className="text-sm text-destructive break-words">{r.fnrh_error}</p>}
  </section>;
}

const OPEN = ["pre_reserva", "confirmada", "hospedado"];
const selectClass = "h-10 w-full rounded-md border bg-background px-3 text-sm";

/** Origin of the stay (Balcão / Site / OTA); the partner channel and code appear only for OTA stays. */
function OriginDetails({ reservation }: { reservation: Reservation }) {
  const manage = useServerFn(manageReservation), resend = useServerFn(resendFnrh), qc = useQueryClient();
  const imported = Boolean(reservation.import_feed_id);
  const start = () => ({ kind: reservationOrigin(reservation), ...originChannel(reservation.source), locator: otaLocator(reservation) ?? "", notes: reservation.notes ?? "" });
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [f, setF] = useState(start);
  if (!OPEN.includes(reservation.status)) return null;
  async function save(send: boolean) {
    setBusy(true);
    try {
      if (imported) await manage({ data: { action: "ota-details", id: reservation.id, locator: f.locator, notes: f.notes } });
      else await manage({ data: { action: "origin", id: reservation.id, origin: f.kind, notes: f.notes, ...(f.kind === "ota" ? { channel: f.channel, otherChannel: f.other, locator: f.locator } : {}) } });
      setOpen(false);
      await qc.invalidateQueries({ queryKey: managementOptions.queryKey });
      toast.success("Origem da reserva salva.");
      if (send) {
        const result = await resend({ data: { id: reservation.id } });
        await qc.invalidateQueries({ queryKey: managementOptions.queryKey });
        result.status === "enviado" ? toast.success("FNRH enviada com sucesso.") : toast.error(result.message ?? fnrhLabel[result.status]);
      }
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível salvar."); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3 border-t pt-4">
    <Button type="button" variant="outline" className="h-auto max-w-full whitespace-normal py-2" disabled={busy} onClick={() => { setF(start()); setOpen(!open); }}>{isOtaReservation(reservation) ? "Editar origem e número da reserva OTA" : "Editar origem da reserva"}</Button>
    {open && <form className="space-y-3" onSubmit={event => { event.preventDefault(); void save(false); }}>
      <div className="space-y-1"><Label htmlFor="reservation-origin">Origem da reserva</Label>
        <select id="reservation-origin" className={selectClass} disabled={busy || imported} value={f.kind} onChange={event => setF({ ...f, kind: event.target.value as OriginKind })}>{(Object.keys(ORIGIN_LABELS) as OriginKind[]).map(k => <option key={k} value={k}>{ORIGIN_LABELS[k]}</option>)}</select>
        {imported && <p className="text-sm text-muted-foreground">Reserva importada do calendário do canal; a origem é definida por ele.</p>}</div>
      {f.kind === "ota" && <>
        {!imported && <div className="space-y-1"><Label htmlFor="reservation-origin-channel">Canal / parceiro</Label><select id="reservation-origin-channel" className={selectClass} disabled={busy} value={f.channel} onChange={event => setF({ ...f, channel: event.target.value as typeof f.channel })}>{ORIGIN_CHANNELS.map(c => <option key={c}>{c}</option>)}</select></div>}
        {!imported && f.channel === "Outros" && <div className="space-y-1"><Label htmlFor="reservation-origin-other">Nome do parceiro</Label><Input id="reservation-origin-other" required maxLength={100} disabled={busy} value={f.other} onChange={event => setF({ ...f, other: event.target.value })} /></div>}
        <div className="space-y-1"><Label htmlFor="reservation-ota-locator">Número da reserva OTA</Label><Input id="reservation-ota-locator" maxLength={120} disabled={busy} value={f.locator} onChange={event => setF({ ...f, locator: event.target.value })} /><p className="text-sm text-muted-foreground">Exigido pela FNRH apenas para reservas de parceiros.</p></div>
      </>}
      <div className="space-y-1"><Label htmlFor="reservation-ota-notes">Observações</Label><Textarea id="reservation-ota-notes" maxLength={5000} disabled={busy} value={f.notes} onChange={event => setF({ ...f, notes: event.target.value })} /></div>
      <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>Salvar</Button>{reservation.status === "hospedado" && reservation.fnrh_status !== "enviado" && <Button type="button" disabled={busy || (f.kind === "ota" && !imported && f.channel === "Outros" && !f.other.trim())} variant="outline" onClick={() => void save(true)}>Salvar e enviar FNRH</Button>}<Button type="button" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Cancelar</Button></div>
    </form>}
  </section>;
}

/** Charged amount stays editable while the stay is open, including after check-in. */
function AmountEditor({ reservation, roomRate, settings }: { reservation: Reservation; roomRate: number; settings: Record<string, string> }) {
  const manage = useServerFn(manageReservation), qc = useQueryClient();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [value, setValue] = useState("");
  if (!OPEN.includes(reservation.status)) return null;
  const total = Number(reservation.total_amount), paid = Number(reservation.paid_amount);
  const suggested = suggestedStayTotal(reservation, roomRate, settings);
  const next = parseReservationAmount(value);
  const invalid = next === null ? "Informe um valor válido, por exemplo 145 ou 145,00." : next < paid ? `O valor não pode ficar abaixo do já recebido (${money.format(paid)}).` : null;
  return <div className="space-y-2">
    {total === 0 && <p className="text-warning">Valor cobrado ainda não informado. Informe o valor da estadia para calcular o saldo.</p>}
    <dl className="flex flex-wrap justify-between gap-2 text-muted-foreground"><dt>Saldo a receber</dt><dd className="font-medium text-foreground">{money.format(Math.max(0, total - paid))}</dd></dl>
    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { setValue(total > 0 ? total.toFixed(2).replace(".", ",") : ""); setOpen(!open); }}>Editar valor cobrado</Button>
    {open && <form className="space-y-2" onSubmit={async event => { event.preventDefault(); if (next === null || invalid) return void toast.error(invalid ?? "Valor inválido."); setBusy(true); try { await manage({ data: { action: "amount", id: reservation.id, total: next } }); await qc.invalidateQueries({ queryKey: managementOptions.queryKey }); setOpen(false); toast.success(`Valor cobrado atualizado. Saldo a receber: ${money.format(Math.max(0, next - paid))}.`); } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível atualizar o valor."); } finally { setBusy(false); } }}>
      <Label htmlFor="reservation-total">Valor cobrado da estadia (R$)</Label>
      <Input id="reservation-total" required type="text" inputMode="decimal" autoComplete="off" maxLength={14} placeholder="145,00" aria-invalid={value !== "" && invalid !== null} disabled={busy} value={value} onChange={event => setValue(event.target.value)} />
      {value !== "" && invalid && <p className="text-destructive">{invalid}</p>}
      {paid > 0 && <p className="text-muted-foreground">Já recebido: {money.format(paid)}. O valor não pode ficar abaixo disso.</p>}
      {suggested !== null && <Button type="button" size="sm" variant="ghost" className="h-auto whitespace-normal px-2 py-1 text-left" disabled={busy} onClick={() => setValue(suggested.toFixed(2).replace(".", ","))}>Usar tarifa configurada: {money.format(suggested)} (sem pets)</Button>}
      <div className="flex flex-wrap gap-2"><Button type="submit" size="sm" disabled={busy || value.trim() === ""}>{busy ? "Salvando..." : "Salvar valor"}</Button><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Cancelar</Button></div>
    </form>}
  </div>;
}

function PrecheckinLink({ reservation }: { reservation: Reservation }) {
  const r = reservation as Reservation & { precheckin_token?: string | null; precheckin_completed_at?: string | null };
  if (!r.precheckin_token || !["pre_reserva", "confirmada", "hospedado"].includes(r.status)) return null;
  const url = `${window.location.origin}${precheckinPath(r.precheckin_token)}`;
  return <section className="space-y-2 border-t pt-4">
    <p className="text-sm font-medium">Pré-check-in do hóspede {r.precheckin_completed_at && <Badge variant="secondary" className="ml-1">Fichas enviadas em {new Date(r.precheckin_completed_at).toLocaleDateString("pt-BR")}</Badge>}</p>
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" className="h-auto max-w-full whitespace-normal py-2" onClick={async () => { try { await navigator.clipboard.writeText(url); toast.success("Link copiado."); } catch { toast.error("Não foi possível copiar."); } }}><Copy className="h-4 w-4 shrink-0" />{r.import_feed_id ? "Copiar Link FNRH desta reserva (Booking / Airbnb)" : "Copiar Link de Pré-Check-in"}</Button>
      <Button size="sm" variant="outline" disabled={!r.guest_phone} onClick={() => window.open(precheckinWhatsApp(r.guest_phone, url, r.guest_name), "_blank", "noopener,noreferrer")}><MessageCircle className="h-4 w-4" />Enviar no WhatsApp</Button>
    </div>
  </section>;
}
