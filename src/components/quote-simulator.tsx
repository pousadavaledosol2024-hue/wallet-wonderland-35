import { useEffect, useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { configOptions, useConfigRefresh } from "@/lib/admin-config";
import { Calculator, Copy, Mail, MessageCircle, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { mailtoLink, quoteMessage, validEmail, whatsappLink, whatsappNumber, type ShareQuote } from "@/lib/quote-share";
import { plural } from "@/lib/management";

import { defaultBreakfast } from "@/lib/pricing";

type Room = { id: string; name: string };
type Quote = { disponivel: boolean; noites: number; total: number; itens: { descricao: string; valor: number }[]; desconto_sem_cafe: number; total_sem_cafe: number; motivo?: string };
const brl = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Share buttons for a calculated quote: WhatsApp, e-mail (opens the device mail app) and clipboard. */
function QuoteShare({ share }: { share: ShareQuote }) {
  const [mode, setMode] = useState<"whatsapp" | "email" | null>(null);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const message = quoteMessage(share);

  function sendWhatsapp() {
    const number = whatsappNumber(phone);
    if (!number) return void toast.error("Informe o WhatsApp com DDD, ex.: (13) 99123-4567.");
    window.open(whatsappLink(number, message), "_blank", "noopener,noreferrer");
  }
  function sendEmail() {
    if (!validEmail(email)) return void toast.error("Informe um e-mail válido.");
    window.location.href = mailtoLink(email, share);
  }
  async function copy() {
    try { await navigator.clipboard.writeText(message); toast.success("Resumo copiado"); }
    catch { toast.error("Não foi possível copiar"); }
  }

  return (
    <div className="space-y-3 rounded-lg border p-4" aria-label="Compartilhar cotação">
      <p className="text-sm font-medium">Enviar ao cliente</p>
      <div className="grid gap-2">
        <Button variant={mode === "whatsapp" ? "default" : "outline"} onClick={() => setMode(mode === "whatsapp" ? null : "whatsapp")}><MessageCircle className="mr-2 h-4 w-4" /> Enviar Cotação por WhatsApp</Button>
        <Button variant={mode === "email" ? "default" : "outline"} onClick={() => setMode(mode === "email" ? null : "email")}><Mail className="mr-2 h-4 w-4" /> Enviar Cotação por E-mail</Button>
        <Button variant="outline" onClick={() => void copy()}><Copy className="mr-2 h-4 w-4" /> Copiar Resumo</Button>
      </div>
      {mode === "whatsapp" && (
        <form className="space-y-1" onSubmit={(e) => { e.preventDefault(); sendWhatsapp(); }}>
          <Label htmlFor="q-phone">WhatsApp do cliente (com DDD)</Label>
          <div className="flex gap-2">
            <Input id="q-phone" type="tel" inputMode="tel" autoFocus maxLength={20} placeholder="(13) 99123-4567" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <Button type="submit" aria-label="Abrir WhatsApp"><Send className="h-4 w-4" /></Button>
          </div>
          <p className="text-xs text-muted-foreground">Abre o WhatsApp com a mensagem pronta. Números sem DDI recebem +55.</p>
        </form>
      )}
      {mode === "email" && (
        <form className="space-y-1" onSubmit={(e) => { e.preventDefault(); sendEmail(); }}>
          <Label htmlFor="q-email">E-mail do cliente</Label>
          <div className="flex gap-2">
            <Input id="q-email" type="email" inputMode="email" autoFocus maxLength={254} placeholder="cliente@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Button type="submit" aria-label="Abrir e-mail"><Send className="h-4 w-4" /></Button>
          </div>
          <p className="text-xs text-muted-foreground">Abre o seu aplicativo de e-mail com o assunto e a cotação preenchidos.</p>
        </form>
      )}
      <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-md bg-muted/40 p-3 font-sans text-xs text-muted-foreground">{message}</pre>
    </div>
  );
}

function NumberField({ id, label, value, min = 0, onChange }: { id: string; label: string; value: number; min?: number; onChange: (v: number) => void }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="number" inputMode="numeric" min={min} max={30} value={value} onChange={(e) => onChange(Math.max(min, Math.min(30, Number(e.target.value) || 0)))} />
    </div>
  );
}

/** Quick price simulation through POST /api/cotacao; never creates a reservation. */
export function QuoteSimulator({ rooms }: { rooms: Room[] }) {
  const { data: config } = useSuspenseQuery(configOptions);
  useConfigRefresh();
  const tomorrow = new Date(Date.now() + 86400000);
  const [form, setForm] = useState({ room: rooms[0]?.id ?? "", checkin: iso(tomorrow), checkout: iso(new Date(tomorrow.getTime() + 86400000)), adultos: 2, c03: 0, c410: 0, pp: 0, pm: 0, pg: 0, cafe: defaultBreakfast(config.settings) ? "com" : "sem" });
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setQuote(null); }, [config.settings]);
  useEffect(() => { setForm(f => ({ ...f, cafe: config.settings["breakfast_default"] === "sem" ? "sem" : "com" })); }, [config.settings["breakfast_default"]]);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => { setForm((f) => ({ ...f, [k]: v })); setQuote(null); setError(""); };

  async function simulate() {
    setBusy(true); setError(""); setQuote(null);
    try {
      const res = await fetch("/api/cotacao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acomodacao_id: form.room, checkin: form.checkin, checkout: form.checkout, adultos: form.adultos, criancas_0_3: form.c03, criancas_4_10: form.c410, pets_pequenos: form.pp, pets_medios: form.pm, pets_grandes: form.pg, cafe_da_manha: form.cafe === "com" }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.erro ?? "Não foi possível calcular.");
      else setQuote(data as Quote);
    } catch { setError("Sem conexão. Tente novamente."); }
    finally { setBusy(false); }
  }

  const semCafe = form.cafe === "sem";
  return (
    <Dialog>
      <DialogTrigger asChild><Button><Calculator className="mr-2 h-4 w-4" /> Simular diária</Button></DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display">Simulador de diárias</DialogTitle>
          <DialogDescription>Cotação rápida com as tarifas atuais. Nenhuma reserva é criada.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="space-y-1">
            <Label>Acomodação</Label>
            <Select value={form.room} onValueChange={(v) => set("room", v)}>
              <SelectTrigger aria-label="Acomodação"><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>{rooms.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label htmlFor="q-in">Check-in</Label><Input id="q-in" type="date" value={form.checkin} onChange={(e) => set("checkin", e.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="q-out">Check-out</Label><Input id="q-out" type="date" value={form.checkout} onChange={(e) => set("checkout", e.target.value)} /></div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <NumberField id="q-ad" label="Adultos" min={1} value={form.adultos} onChange={(v) => set("adultos", v)} />
            <NumberField id="q-c03" label="Crianças 0–3" value={form.c03} onChange={(v) => set("c03", v)} />
            <NumberField id="q-c410" label="Crianças 4–10" value={form.c410} onChange={(v) => set("c410", v)} />
            <NumberField id="q-pp" label="Pet pequeno" value={form.pp} onChange={(v) => set("pp", v)} />
            <NumberField id="q-pm" label="Pet médio" value={form.pm} onChange={(v) => set("pm", v)} />
            <NumberField id="q-pg" label="Pet grande" value={form.pg} onChange={(v) => set("pg", v)} />
          </div>
          <RadioGroup value={form.cafe} onValueChange={(v) => set("cafe", v)} className="flex flex-wrap gap-4">
            <div className="flex items-center gap-2"><RadioGroupItem id="q-com" value="com" /><Label htmlFor="q-com">Com café da manhã</Label></div>
            <div className="flex items-center gap-2"><RadioGroupItem id="q-sem" value="sem" /><Label htmlFor="q-sem">Sem café da manhã</Label></div>
          </RadioGroup>
          <Button onClick={simulate} disabled={busy || !form.room}>{busy ? "Calculando..." : "Calcular"}</Button>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          {quote && (
            <div className="space-y-2 rounded-lg border bg-muted/40 p-4" aria-label="Resultado da cotação">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="whitespace-nowrap text-sm text-muted-foreground">{plural(quote.noites, "diária", "diárias")}</span>
                <Badge variant={quote.disponivel ? "default" : "destructive"}>{quote.disponivel ? "Disponível" : quote.motivo ?? "Datas indisponíveis"}</Badge>
              </div>
              {quote.itens.map((i) => <div key={i.descricao} className="flex justify-between gap-3 text-sm"><span>{i.descricao}</span><span className="tabular-nums">{brl(i.valor)}</span></div>)}
              <div className="grid grid-cols-2 gap-2 border-t pt-2">
                <div className={`rounded-md border p-2 ${!semCafe ? "border-primary" : ""}`}><p className="text-xs text-muted-foreground">Total com café</p><p className="font-display text-lg font-semibold tabular-nums text-primary">{brl(quote.total)}</p></div>
                <div className={`rounded-md border p-2 ${semCafe ? "border-primary" : ""}`}><p className="text-xs text-muted-foreground">Total sem café</p><p className="font-display text-lg font-semibold tabular-nums text-primary">{brl(quote.total_sem_cafe)}</p></div>
              </div>
              <p className="text-xs text-muted-foreground">Sem café: sem descontos de adulto adicional ou promocionais; regras de crianças e pets mantidas.</p>
            </div>
          )}
          {quote?.disponivel && (
            <QuoteShare share={{
              roomName: rooms.find((r) => r.id === form.room)?.name ?? "Acomodação",
              checkIn: form.checkin, checkOut: form.checkout, nights: quote.noites,
              adults: form.adultos, children: form.c03 + form.c410, pets: form.pp + form.pm + form.pg,
              breakfast: !semCafe, total: quote.total, totalWithoutBreakfast: quote.total_sem_cafe,
            }} />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
