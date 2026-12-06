import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { applyPartnerDiscount } from "@/lib/partner-discount";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Tables } from "@/integrations/supabase/types";
import { managementOptions, todayISO } from "@/lib/management";
import { calculateStay, finalPrice } from "@/lib/pricing";
import { PAYMENT_METHODS, TRAVEL_PURPOSES, isRoomFree, stayProblem } from "@/lib/counter-reservation";
import { createCounterReservation } from "@/lib/counter-reservation.functions";
import { GuestAutofill, guestDirectoryOptions, keepTyped } from "@/components/guest-autofill";

type Companion = { full_name: string; document: string; birth_date: string; nationality: string; child: boolean };
const emptyHolder = { full_name: "", document: "", birth_date: "", phone: "", email: "", nationality: "Brasileira", cep: "", address: "", rg: "", rg_issuer: "" };
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function CounterReservationButton({ rooms, reservations, settings }: { rooms: Tables<"rooms">[]; reservations: Tables<"reservations">[]; settings: Record<string, string> }) {
  const [open, setOpen] = useState(false);
  return (<>
    <Button onClick={() => setOpen(true)}><Plus className="mr-2 h-4 w-4" />Nova Reserva (Balcão)</Button>
    {open && <CounterDialog rooms={rooms} reservations={reservations} settings={settings} onClose={() => setOpen(false)} />}
  </>);
}

function CounterDialog({ rooms, reservations, settings, onClose }: { rooms: Tables<"rooms">[]; reservations: Tables<"reservations">[]; settings: Record<string, string>; onClose: () => void }) {
  const qc = useQueryClient();
  const save = useServerFn(createCounterReservation);
  const today = todayISO();
  const [f, setF] = useState({ checkIn: today, checkOut: "", roomId: "", adults: 1, children: 0, total: "", paid: "0", method: "Pix" as (typeof PAYMENT_METHODS)[number], status: "confirmada" as "confirmada" | "hospedado", notes: "", travelPurpose: "", breakfast: true, companyId: "" });
  const [companies, setCompanies] = useState<{ id: string; full_name: string; trade_name: string | null }[]>([]);
  useEffect(() => { void supabase.from("guests").select("id, full_name, trade_name").eq("person_type", "pj").eq("partner_status", "ativa").order("full_name").then(({ data }) => setCompanies(data ?? [])); }, []);
  const [holder, setHolder] = useState(emptyHolder);
  const [companions, setCompanions] = useState<Companion[]>([]);
  const [later, setLater] = useState(true);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<typeof f>) => setF(s => ({ ...s, ...p }));

  const dateProblem = stayProblem(f.checkIn, f.checkOut, f.status, today);
  const free = useMemo(() => dateProblem ? [] : rooms.filter(r => isRoomFree(r.id, reservations, f.checkIn, f.checkOut) && r.capacity >= f.adults + f.children && (f.status !== "hospedado" || r.status === "disponivel")), [rooms, reservations, f.checkIn, f.checkOut, f.adults, f.children, f.status, dateProblem]);
  const room = free.find(r => r.id === f.roomId);
  const quote = useMemo(() => {
    if (!room || dateProblem) return null;
    try { const p = calculateStay(Number(room.daily_rate), f.checkIn, f.checkOut, { adults: f.adults, children: f.children, petSmall: 0, petMedium: 0, petLarge: 0 }, settings, f.breakfast); const base = finalPrice(p.total, settings, p.breakfast).total; return f.companyId ? applyPartnerDiscount(base, p.breakfast) : { gross: base, discount: 0, net: base }; } catch { return null; }
  }, [room, f.checkIn, f.checkOut, f.adults, f.children, f.breakfast, f.companyId, settings, dateProblem]);
  const suggested = quote?.net ?? null;
  const total = f.total === "" ? suggested ?? 0 : Number(f.total.replace(",", "."));
  const paid = Number(f.paid.replace(",", ".") || 0);

  async function submit() {
    const err = dateProblem ?? (!room ? "Escolha um quarto disponível no período." : !holder.full_name.trim() || !holder.document.trim() ? "Informe nome completo e documento do titular." : !(total >= 0) || !(paid >= 0) || paid > total ? "O valor pago deve estar entre zero e o total." : null);
    if (err || !room) { toast.error(err ?? ""); return; }
    setBusy(true);
    try {
      const r = await save({ data: { ...f, roomId: room.id, total, paid, holder, companions: later ? [] : companions.filter(c => c.full_name.trim()) } });
      r.warnings.forEach(w => toast.warning(w));
      toast.success(r.fnrh === "enviada" ? "Reserva registrada e FNRH acionada" : r.fnrh === "incompleta" ? "Check-in feito; complete as fichas para enviar a FNRH" : "Reserva de balcão registrada");
      await qc.invalidateQueries({ queryKey: managementOptions.queryKey });
      void qc.invalidateQueries({ queryKey: guestDirectoryOptions.queryKey });
      onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setBusy(false); }
  }

  const H = (k: keyof typeof emptyHolder, label: string, type = "text") => (
    <div className="space-y-1"><Label>{label}</Label><Input type={type} value={holder[k]} onChange={e => setHolder(s => ({ ...s, [k]: e.target.value }))} /></div>
  );
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>Nova reserva (Balcão)</DialogTitle></DialogHeader>
        <section className="grid gap-3 sm:grid-cols-2">
          <h4 className="font-semibold sm:col-span-2">Dados da reserva</h4>
          <div className="space-y-1"><Label>Status inicial</Label>
            <Select value={f.status} onValueChange={v => set({ status: v as typeof f.status })}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="confirmada">Confirmada</SelectItem><SelectItem value="hospedado">Check-in realizado</SelectItem></SelectContent></Select></div>
          <div />
          <div className="space-y-1"><Label>Check-in</Label><Input type="date" value={f.checkIn} onChange={e => set({ checkIn: e.target.value, roomId: "" })} /></div>
          <div className="space-y-1"><Label>Check-out</Label><Input type="date" value={f.checkOut} onChange={e => set({ checkOut: e.target.value, roomId: "" })} /></div>
          <div className="space-y-1"><Label>Adultos</Label><Input type="number" min={1} value={f.adults} onChange={e => set({ adults: Math.max(1, Number(e.target.value) || 1) })} /></div>
          <div className="space-y-1"><Label>Crianças</Label><Input type="number" min={0} value={f.children} onChange={e => set({ children: Math.max(0, Number(e.target.value) || 0) })} /></div>
          <div className="space-y-1 sm:col-span-2"><Label>Acomodação disponível</Label>
            <Select value={room ? room.id : ""} onValueChange={v => set({ roomId: v })} disabled={!!dateProblem}>
              <SelectTrigger><SelectValue placeholder={dateProblem ?? (free.length ? "Escolha o quarto" : "Nenhum quarto livre nesse período")} /></SelectTrigger>
              <SelectContent>{rooms.map(r => <SelectItem key={r.id} value={r.id} disabled={!free.some(t => t.id === r.id)}>{r.name} · {isRoomFree(r.id, reservations, f.checkIn, f.checkOut) ? free.some(t => t.id === r.id) ? "Livre" : "Capacidade ou estado incompatível" : "Ocupado no período"} · até {r.capacity} pessoas</SelectItem>)}</SelectContent></Select>
            {!dateProblem && rooms.some(r => !isRoomFree(r.id, reservations, f.checkIn, f.checkOut)) && <p role="alert" className="text-xs text-destructive">Há quartos ocupados ou bloqueados neste período. Escolha somente um quarto livre.</p>}
            {dateProblem && f.checkOut && <p className="text-xs text-destructive">{dateProblem}</p>}
          </div>
          <div className="space-y-1"><Label>Valor total (R$)</Label><Input inputMode="decimal" placeholder={suggested != null ? String(suggested) : "0"} value={f.total} onChange={e => set({ total: e.target.value })} />
            {suggested != null && <p className="text-xs text-muted-foreground">Pela tarifa: {brl(suggested)}{f.total === "" ? " (usado se ficar vazio)" : ""}</p>}
            {quote && quote.discount > 0 && <p className="text-xs text-muted-foreground">Bruto {brl(quote.gross)} − Empresa Parceira (5%) {brl(quote.discount)}. Você pode ajustar o valor.</p>}</div>
          <div className="space-y-1"><Label>Empresa parceira</Label>
            <Select value={f.companyId || "none"} onValueChange={v => set({ companyId: v === "none" ? "" : v })}><SelectTrigger aria-label="Empresa parceira"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="none">Nenhuma</SelectItem>{companies.map(c => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.full_name} (−5% com café)</SelectItem>)}</SelectContent></Select>
            {f.companyId && !f.breakfast && <p className="text-xs text-muted-foreground">Sem café: o desconto de parceiro não se aplica.</p>}</div>
          <div className="space-y-1"><Label>Valor recebido agora (R$)</Label><Input inputMode="decimal" value={f.paid} onChange={e => set({ paid: e.target.value })} /></div>
          <div className="space-y-1"><Label>Forma de pagamento</Label>
            <Select value={f.method} onValueChange={v => set({ method: v as typeof f.method })}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{PAYMENT_METHODS.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1"><Label>Café da manhã</Label>
            <Select value={f.breakfast ? "com" : "sem"} onValueChange={v => set({ breakfast: v === "com" })}><SelectTrigger aria-label="Café da manhã"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="com">Com Café da Manhã</SelectItem><SelectItem value="sem">Sem Café da Manhã</SelectItem></SelectContent></Select></div>
          <div className="space-y-1"><Label>Motivo da viagem</Label>
            <Select value={f.travelPurpose} onValueChange={v => set({ travelPurpose: v })}><SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>{Object.entries(TRAVEL_PURPOSES).map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1 sm:col-span-2"><Label>Observações internas</Label><Textarea value={f.notes} onChange={e => set({ notes: e.target.value })} /></div>
        </section>
        <section className="grid gap-3 border-t pt-4 sm:grid-cols-2">
          <h4 className="font-semibold sm:col-span-2">Titular (FNRH)</h4>
          {H("full_name", "Nome completo *")}{H("document", "CPF / Documento *")}
          <GuestAutofill name={holder.full_name} document={holder.document} onFill={c => {
            setHolder(s => ({ full_name: keepTyped(s.full_name, c.full_name), document: keepTyped(s.document, c.document), birth_date: keepTyped(s.birth_date, c.birth_date), phone: keepTyped(s.phone, c.phone), email: keepTyped(s.email, c.email), nationality: keepTyped(s.nationality, c.nationality), cep: keepTyped(s.cep, c.cep), address: keepTyped(s.address, c.address), rg: keepTyped(s.rg, c.rg), rg_issuer: keepTyped(s.rg_issuer, c.rg_issuer) }));
            if (c.companyId && companies.some(x => x.id === c.companyId)) set({ companyId: c.companyId });
          }} />
          {H("birth_date", "Data de nascimento", "date")}{H("nationality", "Nacionalidade")}
          {H("rg", "RG")}{H("rg_issuer", "Órgão emissor do RG")}
          {H("phone", "Telefone / WhatsApp", "tel")}{H("email", "E-mail", "email")}{H("cep", "CEP")}{H("address", "Endereço")}
        </section>
        <section className="space-y-3 border-t pt-4">
          <h4 className="font-semibold">Acompanhantes</h4>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={later} onCheckedChange={v => setLater(v === true)} />Preencher depois (nos detalhes da reserva)</label>
          {!later && <>
            {companions.map((c, i) => (
              <div key={i} className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
                {(["full_name", "document", "birth_date", "nationality"] as const).map(k => (
                  <div key={k} className="space-y-1"><Label>{{ full_name: "Nome completo", document: "Documento", birth_date: "Nascimento", nationality: "Nacionalidade" }[k]}</Label>
                    <Input type={k === "birth_date" ? "date" : "text"} value={c[k]} onChange={e => setCompanions(l => l.map((x, j) => j === i ? { ...x, [k]: e.target.value } : x))} /></div>))}
                <GuestAutofill label="acompanhante" name={c.full_name} document={c.document} onFill={g => setCompanions(l => l.map((x, j) => j === i ? { ...x, full_name: keepTyped(x.full_name, g.full_name), document: keepTyped(x.document, g.document), birth_date: keepTyped(x.birth_date, g.birth_date), nationality: keepTyped(x.nationality, g.nationality) } : x))} />
                <label className="flex items-center gap-2 text-sm"><Checkbox checked={c.child} onCheckedChange={v => setCompanions(l => l.map((x, j) => j === i ? { ...x, child: v === true } : x))} />Criança</label>
                <Button variant="ghost" size="sm" className="justify-self-end" onClick={() => setCompanions(l => l.filter((_, j) => j !== i))}><Trash2 className="mr-1 h-4 w-4" />Remover</Button>
              </div>))}
            <Button variant="outline" size="sm" onClick={() => setCompanions(l => [...l, { full_name: "", document: "", birth_date: "", nationality: "Brasileira", child: false }])}><Plus className="mr-1 h-4 w-4" />Adicionar acompanhante</Button>
          </>}
        </section>
        <DialogFooter className="gap-2">
          <span className="mr-auto self-center text-sm text-muted-foreground">Total {brl(total || 0)}</span>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button disabled={busy} onClick={submit}>{busy ? "Salvando…" : "Registrar reserva"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
