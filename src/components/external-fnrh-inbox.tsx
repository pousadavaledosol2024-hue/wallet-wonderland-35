import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Copy, ExternalLink, MessageCircle, ClipboardCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { getExternalFnrhLink, resolveExternalFnrh } from "@/lib/external-fnrh.functions";
import { externalCandidates, externalChannel, externalFnrhPath, formattedAddress, type ExternalStay } from "@/lib/external-fnrh";
import { externalInboxOptions } from "@/lib/external-fnrh-client";
import { precheckinWhatsApp } from "@/lib/precheckin";
import { managementOptions, formatDate } from "@/lib/management";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { toast } from "sonner";
import { FNRH_PURPOSES } from "@/lib/fnrh";
import { configOptions } from "@/lib/admin-config";

type Submission = Tables<"external_fnrh_submissions">;
export function ExternalFnrhTools() {
  const getLink = useServerFn(getExternalFnrhLink);
  const [busy, setBusy] = useState(false), [share, setShare] = useState(false), [url, setUrl] = useState(""), [phone, setPhone] = useState("");
  async function link(action: "copy" | "share") {
    setBusy(true);
    try {
      const { token } = await getLink(); const value = `${window.location.origin}${externalFnrhPath(token)}`; setUrl(value);
      if (action === "copy") { await navigator.clipboard.writeText(value); toast.success("Link FNRH copiado."); } else setShare(true);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível copiar o link."); } finally { setBusy(false); }
  }
  return <><div className="flex w-full flex-wrap gap-2"><Button type="button" variant="outline" className="h-auto max-w-full whitespace-normal py-2 text-left" disabled={busy} onClick={() => void link("copy")}><Copy className="h-4 w-4 shrink-0" />Copiar Link FNRH (Direta / Booking / Airbnb)</Button><Button type="button" variant="outline" disabled={busy} onClick={() => void link("share")}><MessageCircle className="h-4 w-4" />Compartilhar FNRH</Button></div>
    <Dialog open={share} onOpenChange={setShare}><DialogContent><DialogHeader><DialogTitle>Link público da FNRH</DialogTitle><DialogDescription>Enviar ao hóspede</DialogDescription></DialogHeader><div className="space-y-3"><Label htmlFor="external-share-phone">WhatsApp do hóspede</Label><Input id="external-share-phone" type="tel" maxLength={20} value={phone} onChange={e => setPhone(e.target.value)} /><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => window.open(url, "_blank", "noopener,noreferrer")}><ExternalLink className="h-4 w-4" />Abrir formulário</Button><Button disabled={Boolean(phone && !/^\+?[\d\s().-]{8,20}$/.test(phone))} onClick={() => window.open(precheckinWhatsApp(phone, url, "hóspede"), "_blank", "noopener,noreferrer")}><MessageCircle className="h-4 w-4" />Enviar no WhatsApp</Button></div></div></DialogContent></Dialog>
  </>;
}

export function ExternalFnrhInbox({ rooms, reservations }: { rooms: Tables<"rooms">[]; reservations: Tables<"reservations">[] }) {
  const { data: rows } = useSuspenseQuery(externalInboxOptions);
  const { data: config } = useSuspenseQuery(configOptions);
  const qc = useQueryClient(); const resolve = useServerFn(resolveExternalFnrh);
  const [selected, setSelected] = useState<Submission | null>(null), [dismiss, setDismiss] = useState<Submission | null>(null);
  const [target, setTarget] = useState(""); const [roomId, setRoomId] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => { void qc.invalidateQueries({ queryKey: externalInboxOptions.queryKey }); void qc.invalidateQueries({ queryKey: managementOptions.queryKey }); }, 150); };
    const channel = supabase.channel(`external-fnrh:${config.accountId}`, { config: { private: true } }).on("broadcast", { event: "updated" }, refresh).subscribe(state => { if (state === "SUBSCRIBED") refresh(); });
    window.addEventListener("focus", refresh);
    return () => { clearTimeout(timer); window.removeEventListener("focus", refresh); void supabase.removeChannel(channel); };
  }, [qc, config.accountId]);
  const form = selected?.payload as unknown as ExternalStay | undefined;
  const matches = form ? externalCandidates(reservations, form) : [];
  const selectedReservation = reservations.find(r => r.id === target);
  const freeRooms = form ? rooms.filter(room => room.capacity >= form.guestsCount && !reservations.some(r => r.room_id === room.id && ["pre_reserva", "confirmada", "hospedado", "bloqueio"].includes(r.status) && r.check_in < form.checkOut && r.check_out > form.checkIn)) : [];
  async function confirm(row: Submission, discard = false) {
    setBusy(true);
    try { await resolve({ data: { id: row.id, reservationId: discard ? null : target || null, roomId: discard ? null : roomId || null, dismiss: discard } }); await Promise.all([qc.invalidateQueries({ queryKey: externalInboxOptions.queryKey }), qc.invalidateQueries({ queryKey: managementOptions.queryKey }), qc.invalidateQueries({ queryKey: ["reservation-guests"] })]); setSelected(null); setDismiss(null); toast.success(discard ? "Ficha dispensada. Histórico preservado." : "FNRH vinculada à reserva."); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível conferir a ficha."); } finally { setBusy(false); }
  }
  if (rows.length === 0) return null;
  return <section className="space-y-3"><h3 className="flex items-center gap-2 text-xl font-semibold"><ClipboardCheck className="h-5 w-5" />FNRH recebidas — conferir vínculo <Badge variant="secondary">{rows.length}</Badge></h3><div className="divide-y rounded-lg border bg-card">{rows.map(row => {
    const p = row.payload as unknown as ExternalStay;
    return <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div className="min-w-0 space-y-1"><p className="break-words font-semibold">{p.people[0]?.full_name}</p><p className="text-sm text-muted-foreground">{formatDate(p.checkIn)} → {formatDate(p.checkOut)} · {p.guestsCount} hóspedes{p.locator ? ` · ${p.locator}` : ""}</p><div className="flex flex-wrap gap-2"><Badge variant="outline">{externalChannel(p)}</Badge><Badge variant="secondary">FNRH Preenchida</Badge><Badge variant="outline">Vínculo pendente</Badge></div></div><div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={() => { const candidates = externalCandidates(reservations, p); setTarget(candidates.length === 1 ? candidates[0]?.id ?? "" : ""); setRoomId(p.roomId); setSelected(row); }}>Conferir e vincular</Button><Button variant="ghost" size="icon" aria-label={`Dispensar ficha de ${p.people[0]?.full_name}`} onClick={() => setDismiss(row)}><Trash2 className="h-4 w-4 text-destructive" /></Button></div></div>;
  })}</div>
    <Dialog open={Boolean(selected)} onOpenChange={open => { if (!busy && !open) setSelected(null); }}><DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>Conferir FNRH e reserva</DialogTitle><DialogDescription>O vínculo preserva as datas, o quarto e o valor da reserva existente.</DialogDescription></DialogHeader>{selected && form && <div className="space-y-4"><div className="flex flex-wrap gap-2"><Badge>{externalChannel(form)}</Badge><Badge variant="outline">{formatDate(form.checkIn)} → {formatDate(form.checkOut)}</Badge></div><p className="text-sm">{form.origin === "balcao" || form.origin === "site" ? "" : `Código no parceiro: ${form.locator || "Não informado"} · `}{form.breakfast ? "Com Café" : "Sem Café"} · {FNRH_PURPOSES[form.travelPurpose]}</p><div className="space-y-1"><Label htmlFor="fnrh-existing">Reserva existente</Label><select id="fnrh-existing" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={target} onChange={e => setTarget(e.target.value)}><option value="">Criar pré-reserva em acomodação livre</option>{matches.map(r => <option key={r.id} value={r.id}>{rooms.find(room => room.id === r.room_id)?.name} — {r.guest_name} · {r.source}</option>)}</select></div>{!target && <div className="space-y-1"><Label htmlFor="fnrh-assign-room">Acomodação livre</Label><select id="fnrh-assign-room" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={roomId} onChange={e => setRoomId(e.target.value)}><option value="">Selecione</option>{freeRooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>}
      {selectedReservation && (selectedReservation.check_in !== form.checkIn || selectedReservation.check_out !== form.checkOut) && <p role="alert" className="text-sm text-destructive">As datas informadas pelo hóspede são diferentes. O vínculo manterá o período da reserva: {formatDate(selectedReservation.check_in)} → {formatDate(selectedReservation.check_out)}.</p>}
      {form.people.map((p, i) => <section key={i} className="space-y-2 border-t pt-3 text-sm"><h3 className="font-semibold">{i === 0 ? "Titular" : `Acompanhante ${i}`} — {p.full_name}</h3><dl className="grid gap-2 sm:grid-cols-2"><div><dt className="text-muted-foreground">Documento</dt><dd>{p.document || "Menor sem documento"}</dd></div><div><dt className="text-muted-foreground">Nascimento / Nacionalidade</dt><dd>{formatDate(p.birth_date)} · {p.nationality}</dd></div><div><dt className="text-muted-foreground">RG / Órgão</dt><dd>{p.rg || "—"} {p.rg_issuer}</dd></div><div><dt className="text-muted-foreground">Telefone</dt><dd>{p.phone}</dd></div><div className="sm:col-span-2"><dt className="text-muted-foreground">E-mail</dt><dd className="break-words">{p.email}</dd></div><div className="sm:col-span-2"><dt className="text-muted-foreground">Endereço</dt><dd className="break-words">{formattedAddress(p.address)}</dd></div><div><dt className="text-muted-foreground">Última procedência</dt><dd>{p.previous.city}/{p.previous.state} · {p.previous.country}</dd></div><div><dt className="text-muted-foreground">Próximo destino</dt><dd>{p.next.city}/{p.next.state} · {p.next.country}</dd></div></dl></section>)}
      <Button disabled={busy || (!target && !freeRooms.some(r => r.id === roomId))} onClick={() => void confirm(selected)}>{busy ? "Vinculando…" : target ? "Confirmar vínculo à reserva" : "Criar pré-reserva e vincular FNRH"}</Button></div>}</DialogContent></Dialog>
    <AlertDialog open={Boolean(dismiss)} onOpenChange={open => { if (!open) setDismiss(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Dispensar ficha recebida?</AlertDialogTitle><AlertDialogDescription>As informações ficam preservadas no histórico e nenhuma reserva será alterada.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={() => { if (dismiss) void confirm(dismiss, true); }}>Dispensar ficha</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </section>;
}