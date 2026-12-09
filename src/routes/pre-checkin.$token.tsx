import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PublicShell } from "@/components/public-shell";
import { getPrecheckin, savePrecheckin } from "@/lib/precheckin.functions";
import { occupantProblem } from "@/lib/precheckin";
import { plural } from "@/lib/management";
import { FNRH_PURPOSES, type FnrhPurpose } from "@/lib/fnrh";

export const Route = createFileRoute("/pre-checkin/$token")({
  head: () => ({ meta: [
    { title: "Pré-check-in — Pousada Vale do Sol" },
    { name: "description", content: "Preencha a ficha de hóspede (FNRH) de todos os ocupantes antes da sua chegada à Pousada Vale do Sol." },
    { property: "og:title", content: "Pré-check-in — Pousada Vale do Sol" },
    { property: "og:description", content: "Agilize sua chegada preenchendo as fichas dos hóspedes." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  component: Precheckin,
});

type Person = { id?: string; is_primary: boolean; full_name: string; document: string; document_type: "cpf" | "passaporte" | "outro"; birth_date: string; nationality: string; address: string; phone: string; email: string; rg: string; rg_issuer: string };
const blank = (primary = false): Person => ({ is_primary: primary, full_name: "", document: "", document_type: "cpf", birth_date: "", nationality: "Brasileira", address: "", phone: "", email: "", rg: "", rg_issuer: "" });
const fmt = (d: string) => d.split("-").reverse().join("/");
const fields = [["full_name", "Nome completo", "text"], ["birth_date", "Data de nascimento", "date"], ["nationality", "Nacionalidade", "text"], ["document", "CPF ou passaporte (obrigatório para maiores de 18)", "text"], ["rg", "RG", "text"], ["rg_issuer", "Órgão emissor", "text"], ["phone", "Telefone/WhatsApp", "tel"], ["email", "E-mail", "email"], ["address", "Endereço completo", "text"]] as const;

function Precheckin() {
  const { token } = Route.useParams();
  const get = useServerFn(getPrecheckin), save = useServerFn(savePrecheckin);
  const [info, setInfo] = useState<Awaited<ReturnType<typeof getPrecheckin>> | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [purpose, setPurpose] = useState<FnrhPurpose | "">("");
  const [locator, setLocator] = useState("");
  const [error, setError] = useState(""), [ok, setOk] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => { get({ data: { token } }).then(res => {
    setInfo(res); setPurpose(res.travelPurpose as FnrhPurpose | "");
    const list: Person[] = res.occupants.map(o => { const g = o as unknown as Record<string, unknown>; return { ...blank(Boolean(g["is_primary"])), ...Object.fromEntries(Object.entries(g).filter(([, v]) => v != null && v !== "")), id: String(g["id"]) } as Person; });
    if (!list.some(p => p.is_primary)) list.unshift({ ...blank(true), full_name: res.guestName });
    while (list.length < res.guestsCount) list.push(blank());
    setPeople(list);
  }).catch(e => setError(e instanceof Error ? e.message : "Link inválido.")); }, [token]);
  const set = (i: number, k: keyof Person, v: string) => setPeople(l => l.map((p, j) => j === i ? { ...p, [k]: v } : p));

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError("");
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const problem = people.map(p => occupantProblem(p, today)).find(Boolean);
    if (problem) return setError(problem);
    if (!purpose) return setError("Selecione o motivo da viagem.");
    setBusy(true);
    try { await save({ data: { token, travelPurpose: purpose, people, ...(info?.needsLocator && locator.trim() ? { locator: locator.trim() } : {}) } }); setOk(true); window.scrollTo(0, 0); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível salvar."); } finally { setBusy(false); }
  }

  if (!info) return <PublicShell title="Pré-check-in"><p className={error ? "text-destructive" : "text-muted-foreground"}>{error || "Carregando reserva…"}</p></PublicShell>;
  return <PublicShell title="Pré-check-in">
    <section className="mb-6 rounded-lg border bg-card p-4 text-sm">
      <p className="font-medium">Reserva de {info.guestName}</p>
      <p className="text-muted-foreground">{info.room} · Entrada {fmt(info.checkIn)} · Saída {fmt(info.checkOut)} · {plural(info.guestsCount, "hóspede", "hóspedes")}</p>
      <p className="text-muted-foreground">Origem da reserva: {info.origin}{info.channel ? ` · ${info.channel}` : ""}</p>
    </section>
    {ok && <p role="status" className="mb-4 rounded-lg border bg-card p-4 text-sm font-medium">Fichas salvas com sucesso! Obrigado — sua chegada será mais rápida. Você pode voltar a este link para corrigir os dados.</p>}
    <form className="space-y-6" onSubmit={submit}>
      <div className="space-y-1 rounded-lg border bg-card p-4"><Label htmlFor="travel-purpose">Motivo da viagem *</Label>
        <select id="travel-purpose" required className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={purpose} onChange={e => setPurpose(e.target.value as FnrhPurpose)}>
          <option value="" disabled>Selecione</option>{Object.entries(FNRH_PURPOSES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></div>
      {info.needsLocator && <div className="space-y-1 rounded-lg border bg-card p-4"><Label htmlFor="ota-locator">Código da reserva no {info.channel || "parceiro"}</Label><Input id="ota-locator" maxLength={120} value={locator} onChange={e => setLocator(e.target.value)} /><p className="text-sm text-muted-foreground">É o número de confirmação enviado pelo site onde você reservou. Se não tiver, deixe em branco.</p></div>}
      {people.map((p, i) => <fieldset key={p.id ?? i} className="space-y-3 rounded-lg border bg-card p-4">
        <div className="flex items-center justify-between"><legend className="font-medium">{p.is_primary ? "Titular" : `Acompanhante ${i}`}</legend>
          {!p.is_primary && !p.id && <Button type="button" size="sm" variant="ghost" onClick={() => setPeople(l => l.filter((_, j) => j !== i))}>Remover</Button>}</div>
        <div className="space-y-1"><Label htmlFor={`dt-${i}`}>Tipo de documento</Label>
          <select id={`dt-${i}`} className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={p.document_type} onChange={e => set(i, "document_type", e.target.value)}><option value="cpf">CPF</option><option value="passaporte">Passaporte</option><option value="outro">Outro</option></select></div>
        {fields.map(([k, label, type]) => <div key={k} className="space-y-1"><Label htmlFor={`${k}-${i}`}>{label}</Label>
          <Input id={`${k}-${i}`} type={type} required={["full_name", "birth_date", "nationality"].includes(k)} maxLength={k === "address" ? 300 : 200} value={p[k]} onChange={e => set(i, k, e.target.value)} /></div>)}
      </fieldset>)}
      <Button type="button" variant="outline" onClick={() => setPeople(l => [...l, blank()])}>+ Adicionar acompanhante (adulto ou criança)</Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy}>{busy ? "Salvando…" : "Salvar fichas"}</Button>
    </form>
  </PublicShell>;
}
