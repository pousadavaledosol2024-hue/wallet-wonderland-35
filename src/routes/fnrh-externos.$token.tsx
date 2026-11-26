import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { PublicShell } from "@/components/public-shell";
import { FnrhPersonFields } from "@/components/fnrh-person-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FNRH_PURPOSES, FNRH_TRANSPORTS, type FnrhPurpose } from "@/lib/fnrh";
import { OTA_CHANNELS, blankExternalPerson, externalChannel, externalStaySchema, type ExternalStay } from "@/lib/external-fnrh";
import { getExternalFnrh, saveExternalFnrh } from "@/lib/external-fnrh.functions";
import { ORIGIN_LABELS, type OriginKind } from "@/lib/ota-reservation";
import { CheckCircle2, Send, UserPlus } from "lucide-react";

export const Route = createFileRoute("/fnrh-externos/$token")({
  head: () => ({ meta: [
    { title: "FNRH Digital — Pousada Vale do Sol" },
    { name: "description", content: "Pré-check-in e ficha FNRH para hóspedes com reserva direta ou por Booking.com, Airbnb e outros parceiros da Pousada Vale do Sol." },
    { property: "og:title", content: "FNRH Digital — Pousada Vale do Sol" },
    { property: "og:description", content: "Envie suas fichas de hospedagem antes da chegada à Pousada Vale do Sol." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex, nofollow" },
  ] }),
  component: ExternalFnrhPage,
});

const initial = (): ExternalStay => ({ origin: "ota", channel: "Booking.com", otherChannel: "", locator: "", checkIn: "", checkOut: "", roomId: "", guestsCount: 1, breakfast: true, travelPurpose: "LAZER_FERIAS", purposeOther: "", transport: "AUTOMOVEL", people: [blankExternalPerson()] });
const selectClass = "h-10 w-full rounded-md border bg-background px-3 text-sm";

function ExternalFnrhPage() {
  const { token } = Route.useParams();
  const get = useServerFn(getExternalFnrh), save = useServerFn(saveExternalFnrh);
  const [info, setInfo] = useState<Awaited<ReturnType<typeof getExternalFnrh>> | null>(null);
  const [form, setForm] = useState<ExternalStay>(initial);
  const [receipt, setReceipt] = useState("");
  const [purpose, setPurpose] = useState<FnrhPurpose | "OUTROS" | "">("");
  const [otherCategory, setOtherCategory] = useState<FnrhPurpose | "">("");
  const [channel, setChannel] = useState<ExternalStay["channel"] | "">("");
  const [origin, setOrigin] = useState<OriginKind | "">("");
  const [error, setError] = useState(""); const [status, setStatus] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    const key = `fnrh-receipt-${token}`;
    let id: string = crypto.randomUUID();
    try { const prior = localStorage.getItem(key); if (prior && /^[0-9a-f-]{36}$/.test(prior)) id = prior; localStorage.setItem(key, id); } catch { /* The form still works without persistent browser storage. */ }
    setReceipt(id);
    void get({ data: { token, receipt: id } }).then(result => {
      if (!active) return; setInfo(result);
      if (result.saved) { const kind = result.saved.form.origin ?? "ota"; setForm({ ...result.saved.form, origin: kind }); setOrigin(kind); setChannel(kind === "ota" ? result.saved.form.channel : ""); setPurpose(result.saved.form.purposeOther ? "OUTROS" : result.saved.form.travelPurpose); setOtherCategory(result.saved.form.travelPurpose); setStatus(result.saved.status); }
    }).catch(e => { if (active) setError(e instanceof Error ? e.message : "Link inválido."); });
    return () => { active = false; };
  }, [token]);
  const change = <K extends keyof ExternalStay>(key: K, value: ExternalStay[K]) => setForm(s => ({ ...s, [key]: value }));
  function addPerson() {
    const holder = form.people[0]; const person = blankExternalPerson();
    if (holder) { person.phone = holder.phone; person.email = holder.email; person.address = { ...holder.address }; person.previous = { ...holder.previous }; person.next = { ...holder.next }; }
    setForm(s => ({ ...s, people: [...s.people, person], guestsCount: Math.max(s.guestsCount, s.people.length + 1) }));
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError("");
    if (!origin) return setError("Selecione como a reserva foi feita.");
    if (origin === "ota" && !channel) return setError("Selecione o canal da reserva.");
    if (!purpose) return setError("Selecione o motivo da viagem.");
    if (purpose === "OUTROS" && !form.purposeOther.trim()) return setError("Descreva o motivo da viagem.");
    if (purpose === "OUTROS" && !otherCategory) return setError("Selecione a categoria oficial correspondente ao motivo.");
    const candidate = { ...form, origin, channel: origin === "ota" ? channel : "Outros", otherChannel: origin === "ota" ? form.otherChannel : "", locator: origin === "ota" ? form.locator : "", travelPurpose: purpose === "OUTROS" ? otherCategory : purpose, purposeOther: purpose === "OUTROS" ? form.purposeOther : "" };
    const parsed = externalStaySchema.safeParse(candidate);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Confira as fichas.");
    setBusy(true);
    try { const result = await save({ data: { token, receipt, form: parsed.data } }); setStatus(result.status); window.scrollTo({ top: 0, behavior: "smooth" }); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível enviar as fichas."); } finally { setBusy(false); }
  }
  if (!info) return <PublicShell title="FNRH Digital"><p role={error ? "alert" : "status"} className={error ? "text-destructive" : "text-muted-foreground"}>{error || "Carregando…"}</p></PublicShell>;
  if (status) return <PublicShell title="FNRH Digital"><section className="space-y-4 py-4"><CheckCircle2 className="h-10 w-10 text-success" /><h2 className="text-2xl font-semibold">FNRH preenchida</h2><p className="text-muted-foreground">Suas fichas foram recebidas pela Pousada Vale do Sol.</p><dl className="grid grid-cols-2 gap-4 border-y py-4 text-sm"><div><dt className="text-muted-foreground">Origem da reserva</dt><dd>{externalChannel(form)}</dd></div><div><dt className="text-muted-foreground">Hóspedes</dt><dd>{form.guestsCount}</dd></div><div><dt className="text-muted-foreground">Entrada</dt><dd>{form.checkIn.split("-").reverse().join("/")}</dd></div><div><dt className="text-muted-foreground">Saída</dt><dd>{form.checkOut.split("-").reverse().join("/")}</dd></div></dl><p className="text-sm text-muted-foreground">{status === "vinculada" ? "Fichas vinculadas à reserva. A transmissão ao Ministério do Turismo ocorre no check-in." : status === "dispensada" ? "Entre em contato com a recepção para conferir sua reserva." : "A recepção está conferindo o vínculo com sua reserva e a acomodação. Nenhuma reserva duplicada foi criada."}</p></section></PublicShell>;
  return <PublicShell title="FNRH Digital"><form onSubmit={submit} className="space-y-6">
    <section className="space-y-4"><h2 className="text-xl font-semibold">Sua reserva</h2><div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="external-origin">Como você fez a reserva? *</Label><select id="external-origin" required className={selectClass} value={origin} onChange={e => { const v = e.target.value as OriginKind; setOrigin(v); change("origin", v); }}><option value="" disabled>Selecione a origem</option>{(Object.keys(ORIGIN_LABELS) as OriginKind[]).map(k => <option key={k} value={k}>{ORIGIN_LABELS[k]}</option>)}</select><p className="text-sm text-muted-foreground">{origin === "balcao" ? "Reserva feita direto com a pousada (recepção, telefone ou WhatsApp)." : origin === "site" ? "Reserva feita pelo site da pousada." : origin === "ota" ? "Reserva feita em um site parceiro, como Booking.com ou Airbnb." : "Escolha a opção que corresponde à sua reserva."}</p></div>
      {origin === "ota" && <div className="space-y-1"><Label htmlFor="external-channel">Canal / parceiro da reserva *</Label><select id="external-channel" required className={selectClass} value={channel} onChange={e => { const v = e.target.value as ExternalStay["channel"]; setChannel(v); change("channel", v); }}><option value="" disabled>Selecione o parceiro</option>{OTA_CHANNELS.map(c => <option key={c}>{c}</option>)}</select></div>}
      {origin === "ota" && <div className="space-y-1"><Label htmlFor="external-locator">Código da reserva no parceiro</Label><Input id="external-locator" maxLength={120} value={form.locator} onChange={e => change("locator", e.target.value)} /></div>}
      {origin === "ota" && channel === "Outros" && <div className="space-y-1 sm:col-span-2"><Label htmlFor="external-other">Nome do site / parceiro *</Label><Input id="external-other" required maxLength={100} value={form.otherChannel} onChange={e => change("otherChannel", e.target.value)} /></div>}
      <div className="space-y-1"><Label htmlFor="external-in">Data de check-in *</Label><Input id="external-in" required type="date" value={form.checkIn} onChange={e => change("checkIn", e.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="external-out">Data de check-out *</Label><Input id="external-out" required type="date" min={form.checkIn} value={form.checkOut} onChange={e => change("checkOut", e.target.value)} /></div>
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="external-room">Suíte / acomodação reservada</Label><select id="external-room" className={selectClass} value={form.roomId} onChange={e => change("roomId", e.target.value)}><option value="">Não sei — confirmar na recepção</option>{info.rooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
      <div className="space-y-1"><Label htmlFor="external-count">Quantidade de hóspedes *</Label><Input id="external-count" required type="number" min={1} max={30} value={form.guestsCount} onChange={e => change("guestsCount", Number(e.target.value))} /></div>
      <div className="space-y-1"><Label htmlFor="external-breakfast">Café da manhã *</Label><select id="external-breakfast" className={selectClass} value={form.breakfast ? "com" : "sem"} onChange={e => change("breakfast", e.target.value === "com")}><option value="com">Com Café da Manhã</option><option value="sem">Sem Café da Manhã</option></select></div>
    </div></section>
    <section className="space-y-3 border-t pt-5"><h2 className="text-xl font-semibold">Sua viagem</h2><div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1"><Label htmlFor="external-purpose">Motivo da viagem *</Label><select id="external-purpose" required className={selectClass} value={purpose} onChange={e => setPurpose(e.target.value as typeof purpose)}><option value="" disabled>Selecione</option>{Object.entries(FNRH_PURPOSES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}<option value="OUTROS">Outros</option></select></div><div className="space-y-1"><Label htmlFor="external-transport">Meio de transporte *</Label><select id="external-transport" className={selectClass} value={form.transport} onChange={e => change("transport", e.target.value as ExternalStay["transport"])}>{Object.entries(FNRH_TRANSPORTS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></div></div>
      {purpose === "OUTROS" && <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1"><Label htmlFor="external-purpose-other">Descreva o motivo *</Label><Input id="external-purpose-other" required maxLength={200} value={form.purposeOther} onChange={e => change("purposeOther", e.target.value)} /></div><div className="space-y-1"><Label htmlFor="external-purpose-category">Categoria oficial correspondente *</Label><select id="external-purpose-category" required className={selectClass} value={otherCategory} onChange={e => setOtherCategory(e.target.value as FnrhPurpose)}><option value="" disabled>Selecione a categoria</option>{Object.entries(FNRH_PURPOSES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></div></div>}
    </section>
    {form.people.map((person, index) => <FnrhPersonFields key={index} person={person} index={index} token={token} disabled={busy} onChange={p => setForm(s => ({ ...s, people: s.people.map((current, i) => i === index ? typeof p === "function" ? p(current) : p : current) }))} {...(index > 0 ? { onRemove: () => setForm(s => ({ ...s, people: s.people.filter((_, i) => i !== index), guestsCount: Math.max(1, s.guestsCount - 1) })) } : {})} />)}
    <div className="flex flex-wrap items-center justify-between gap-3"><Button type="button" variant="outline" disabled={busy || form.people.length >= 30} onClick={addPerson}><UserPlus className="h-4 w-4" />Adicionar acompanhante</Button><span className="text-sm text-muted-foreground">{form.people.length} de {form.guestsCount} fichas</span></div>
    {error && <p role="alert" className="break-words text-sm text-destructive">{error}</p>}
    <Button type="submit" className="h-auto w-full whitespace-normal py-3" disabled={busy}><Send className="h-4 w-4" />{busy ? "Enviando fichas…" : "Enviar FNRH à pousada"}</Button>
  </form></PublicShell>;
}