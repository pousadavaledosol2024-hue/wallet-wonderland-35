import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Copy, Mail, MessageCircle, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ConfigShell, configHead } from "@/components/config-shell";
import { CrudActions } from "@/components/crud-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { plural } from "@/lib/management";
import { formatCnpj, guestSaveError, guestSaveFields, isValidCnpj, fillPromo, maskDocument, maskPhone, maskRg, normalizeDocument, selectAudience, whatsappLink, type Audience, type Guest } from "@/lib/guests";

type Stay = { id: string; guest_id: string | null; company_id: string | null; check_in: string; check_out: string; status: string; total_amount: number; guest_name: string; rooms: { name: string } | null };
const clientsOptions = queryOptions({ queryKey: ["clientes"], queryFn: async () => {
  const [g, r] = await Promise.all([
    supabase.from("guests").select("*").order("full_name"),
    supabase.from("reservations").select("id, guest_id, company_id, guest_name, check_in, check_out, status, total_amount, rooms(name)").or("guest_id.not.is.null,company_id.not.is.null").order("check_in", { ascending: false }),
  ]);
  if (g.error) throw g.error; if (r.error) throw r.error;
  return { guests: g.data as Guest[], stays: r.data as unknown as Stay[] };
} });

export const Route = createFileRoute("/_authenticated/clientes")({
  loader: ({ context }) => context.queryClient.ensureQueryData(clientsOptions),
  head: () => configHead("Clientes / FNRH", "Cadastro de hóspedes com dados da FNRH, histórico de estadias e envio de promoções."),
  component: ClientesPage,
});

const brl = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
const br = (d: string) => d.split("-").reverse().join("/");
const statusLabel: Record<string, string> = { pre_reserva: "Pré-reserva", confirmada: "Confirmada", hospedado: "Check-in feito", finalizada: "Check-out feito", cancelada: "Cancelada" };
const empty = { full_name: "", document: "", document_type: "cpf", birth_date: "", nationality: "Brasileira", address: "", phone: "", email: "", rg: "", rg_issuer: "", marketing_opt_in: false, notes: "", person_type: "pf", trade_name: "", state_registration: "", contact_name: "" };

function ClientesPage() {
  const { data } = useSuspenseQuery(clientsOptions); const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["clientes"] });
  useEffect(() => { const ch = supabase.channel("clientes").on("postgres_changes", { event: "*", schema: "public", table: "guests" }, () => void refresh()).subscribe(); return () => { void supabase.removeChannel(ch); }; }, []);
  const [q, setQ] = useState(""); const [edit, setEdit] = useState<(typeof empty & { id?: string }) | null>(null); const [open, setOpen] = useState<string | null>(null);
  const [audience, setAudience] = useState<Audience>("todos"); const [manual, setManual] = useState<Set<string>>(new Set());
  const [promo, setPromo] = useState("Olá, [Nome do Cliente]! A Pousada Vale do Sol preparou uma oferta especial para você. Responda esta mensagem para saber mais.");
  const [sendList, setSendList] = useState(false); const [busy, setBusy] = useState(false);
  const list = data.guests.filter((g) => !q || `${g.full_name} ${g.trade_name ?? ""} ${g.document ?? ""} ${g.email ?? ""} ${g.phone ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  const selected = useMemo(() => selectAudience(data.guests, data.stays, audience, new Date(), manual), [data, audience, manual]);
  const emails = selected.filter((g) => g.email).map((g) => g.email!);

  async function lookupCnpj() {
    if (!edit) return; const d = edit.document.replace(/\D/g, "");
    if (!isValidCnpj(d)) return void toast.error("CNPJ inválido. Confira os 14 dígitos.");
    try {
      const r = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${d}`); if (!r.ok) throw Error();
      type Cnpj = Partial<Record<"descricao_tipo_de_logradouro" | "logradouro" | "numero" | "complemento" | "bairro" | "municipio" | "uf" | "cep" | "razao_social" | "nome_fantasia" | "ddd_telefone_1" | "email", string | null>>; const c = await r.json() as Cnpj;
      const address = [c.descricao_tipo_de_logradouro, c.logradouro].filter(Boolean).join(" ") + (c.numero ? `, ${c.numero}` : "") + (c.complemento ? ` - ${c.complemento}` : "") + (c.bairro ? `, ${c.bairro}` : "") + (c.municipio ? `, ${c.municipio}/${c.uf ?? ""}` : "") + (c.cep ? `, CEP ${c.cep}` : "");
      setEdit((p) => p && ({ ...p, full_name: p.full_name || (c.razao_social ?? ""), trade_name: p.trade_name || (c.nome_fantasia ?? ""), address: p.address || address, phone: p.phone || (c.ddd_telefone_1 ?? ""), email: p.email || (c.email ?? "").toLowerCase() }));
      toast.success("Dados da empresa preenchidos. Confira antes de salvar.");
    } catch { toast.error("Não foi possível buscar o CNPJ agora. Preencha manualmente."); }
  }

  async function save() {
    if (!edit || !edit.full_name.trim()) return void toast.error(edit?.person_type === "pj" ? "Informe a razão social." : "Informe o nome completo.");
    const pj = edit.person_type === "pj";
    if (pj && !isValidCnpj(edit.document)) return void toast.error("CNPJ inválido. Confira os 14 dígitos.");
    if (busy) return; setBusy(true);
    try {
      const fields = guestSaveFields(edit);
      if (edit.id) {
        const res = await supabase.from("guests").update(fields).eq("id", edit.id).select("id");
        if (res.error) return void toast.error(guestSaveError(res.error), { duration: 12000 });
        if (!res.data.length) return void toast.error("O cadastro não foi alterado: ele não existe mais ou seu usuário não tem permissão para editá-lo (empresas e colaboradores vinculados exigem administrador).", { duration: 12000 });
      } else {
        const { data: account, error: accountError } = await supabase.rpc("account_owner");
        if (accountError || !account) return void toast.error(guestSaveError(accountError ?? { message: "Conta não identificada. Entre novamente." }), { duration: 12000 });
        const res = await supabase.from("guests").insert({ ...fields, user_id: account as string });
        if (res.error) return void toast.error(guestSaveError(res.error), { duration: 12000 });
      }
    } catch (e) { return void toast.error(guestSaveError({ message: e instanceof Error ? e.message : "Falha de conexão." }), { duration: 12000 }); }
    finally { setBusy(false); }
    await refresh();
    toast.success("Cliente salvo com sucesso", { description: "As alterações da ficha foram gravadas." }); setEdit(null);
  }

  return <ConfigShell title="Clientes / FNRH" action={<Button onClick={() => setEdit({ ...empty })}><Plus className="h-4 w-4" /> Novo cliente</Button>}>
    <section className="space-y-3 rounded-lg border bg-card p-4">
      <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input className="pl-9" placeholder="Buscar por nome, CPF, CNPJ, e-mail ou telefone" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {!list.length && <p className="text-sm text-muted-foreground">Nenhum cliente encontrado. Os hóspedes entram aqui sozinhos a cada reserva do site ou check-in.</p>}
      {list.map((g) => { const stays = data.stays.filter((s) => s.guest_id === g.id || s.company_id === g.id); const spent = stays.filter((s) => s.status !== "cancelada").reduce((a, s) => a + Number(s.total_amount), 0); return <div key={g.id} className="border-b pb-3 last:border-0">
        <div className="flex flex-wrap items-center gap-2">
          {audience === "manual" && <Checkbox aria-label={`Selecionar ${g.full_name}`} disabled={!g.marketing_opt_in} checked={manual.has(g.id)} onCheckedChange={(v) => setManual((p) => { const n = new Set(p); v ? n.add(g.id) : n.delete(g.id); return n; })} />}
          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpen(open === g.id ? null : g.id)}>
            <p className="font-medium">{g.full_name} {g.person_type === "pj" && <Badge variant="outline" className="ml-1">PJ</Badge>}</p>
            <p className="text-sm text-muted-foreground">{g.document ? (g.person_type === "pj" ? `CNPJ ${maskDocument(g.document)}` : maskDocument(g.document)) : "Sem documento"} · {maskPhone(g.phone)} · {plural(stays.length, "estadia", "estadias")} · {brl(spent)}</p>
          </button>
          {g.marketing_opt_in ? <Badge variant="secondary">Aceita promoções</Badge> : <Badge variant="outline">Sem autorização</Badge>}
          <CrudActions name={g.full_name} onEdit={() => setEdit({ ...empty, ...Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v ?? ""])), marketing_opt_in: g.marketing_opt_in, id: g.id } as typeof empty & { id: string })} description="O cadastro será removido; as reservas continuam no histórico." onDelete={async () => { const { error } = await supabase.from("guests").delete().eq("id", g.id); if (error) { toast.error("Somente administradores podem excluir."); throw error; } toast.success("Cliente excluído"); void refresh(); }} />
        </div>
        {open === g.id && <div className="mt-2 space-y-1 rounded-md bg-muted/50 p-3 text-sm">
          {g.person_type === "pj" ? <p className="text-muted-foreground">Nome fantasia: {g.trade_name ?? "—"} · IE: {g.state_registration ?? "—"} · Contato: {g.contact_name ?? "—"} · E-mail financeiro: {g.email ?? "—"}</p> : <p className="text-muted-foreground">Nascimento: {g.birth_date ? br(g.birth_date) : "—"} · Nacionalidade: {g.nationality} · RG: {g.rg ? `${maskRg(g.rg)}${g.rg_issuer ? ` (${g.rg_issuer})` : ""}` : "—"} · E-mail: {g.email ?? "—"}</p>}
          <p className="text-muted-foreground">Endereço: {g.address ?? "—"}</p>
          <p className="pt-2 font-medium">Histórico de reservas</p>
          {!stays.length && <p className="text-muted-foreground">Nenhuma reserva vinculada.</p>}
          {stays.map((s) => <p key={s.id}>{br(s.check_in)} a {br(s.check_out)} · {s.rooms?.name ?? "Quarto"} ·{g.person_type === "pj" && ` ${s.guest_name} ·`} {brl(Number(s.total_amount))} · <Badge variant="outline">{statusLabel[s.status] ?? s.status}</Badge></p>)}
        </div>}
      </div>; })}
    </section>

    <section className="space-y-3 rounded-lg border bg-card p-4">
      <h3 className="text-lg font-semibold">Enviar promoção</h3>
      <p className="text-sm text-muted-foreground">Só entram clientes marcados como "Aceita promoções", conforme a LGPD.</p>
      <div className="flex flex-wrap gap-2">{([["todos", "Selecionar todos"], ["recentes", "Visitaram nos últimos 6 meses"], ["aniversariantes", "Aniversariantes do mês"], ["manual", "Seleção manual"]] as const).map(([k, l]) => <Button key={k} size="sm" variant={audience === k ? "default" : "outline"} onClick={() => setAudience(k)}>{l}</Button>)}</div>
      <p className="text-sm">{plural(selected.length, "cliente selecionado", "clientes selecionados")}.</p>
      <div className="space-y-1"><Label htmlFor="promo">Mensagem (use [Nome do Cliente])</Label><Textarea id="promo" rows={4} value={promo} onChange={(e) => setPromo(e.target.value)} /></div>
      <div className="flex flex-wrap gap-2">
        <Button disabled={!selected.length} onClick={() => setSendList(true)}><MessageCircle className="h-4 w-4" /> Enviar Promoção via WhatsApp</Button>
        <Button variant="outline" disabled={!emails.length} onClick={() => { window.location.href = `mailto:?bcc=${encodeURIComponent(emails.join(","))}&subject=${encodeURIComponent("Oferta especial — Pousada Vale do Sol")}&body=${encodeURIComponent(promo.replaceAll("[Nome do Cliente]", "cliente"))}`; }}><Mail className="h-4 w-4" /> Disparar E-mail Promocional</Button>
        <Button variant="ghost" disabled={!emails.length} onClick={() => { void navigator.clipboard.writeText(emails.join(", ")); toast.success("E-mails copiados"); }}><Copy className="h-4 w-4" /> Copiar e-mails</Button>
      </div>
    </section>

    <Dialog open={sendList} onOpenChange={setSendList}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>Enviar pelo WhatsApp</DialogTitle></DialogHeader>
      <p className="text-sm text-muted-foreground">Clique em cada cliente para abrir a conversa com a mensagem pronta.</p>
      {selected.map((g) => g.phone ? <Button key={g.id} asChild variant="outline" className="justify-start"><a href={whatsappLink(g.phone, fillPromo(promo, g))} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" /> {g.full_name}</a></Button> : <p key={g.id} className="text-sm text-muted-foreground">{g.full_name}: sem telefone</p>)}
    </DialogContent></Dialog>

    <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{edit?.id ? "Editar cliente" : "Novo cliente"}</DialogTitle></DialogHeader>
      {edit && <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex gap-2 sm:col-span-2" role="radiogroup" aria-label="Tipo de cadastro">{([["pf", "PF - Pessoa Física"], ["pj", "PJ - Pessoa Jurídica"]] as const).map(([k, l]) => <Button key={k} type="button" role="radio" aria-checked={edit.person_type === k} className="flex-1" variant={edit.person_type === k ? "default" : "outline"} onClick={() => setEdit({ ...edit, person_type: k, document_type: k === "pj" ? "outro" : "cpf" })}>{l}</Button>)}</div>
        {edit.person_type === "pj" ? <>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="c-cnpj">CNPJ *</Label><div className="flex gap-2"><Input id="c-cnpj" inputMode="numeric" placeholder="00.000.000/0000-00" value={edit.document} onChange={(e) => setEdit({ ...edit, document: formatCnpj(e.target.value) || e.target.value })} /><Button type="button" variant="outline" onClick={() => void lookupCnpj()}>Buscar dados</Button></div>{edit.document && !isValidCnpj(edit.document) && <p className="text-xs text-destructive">CNPJ inválido.</p>}<p className="text-xs text-muted-foreground">Busca pública na Receita (BrasilAPI) para preencher razão social, nome fantasia, endereço e contato.</p></div>
          {([["full_name", "Razão social *"], ["trade_name", "Nome fantasia"], ["contact_name", "Contato / Responsável"], ["phone", "Telefone / WhatsApp da empresa"], ["email", "E-mail financeiro / reservas"]] as const).map(([k, l]) => <div key={k} className="space-y-1"><Label htmlFor={`c-${k}`}>{l}</Label><Input id={`c-${k}`} type={k === "email" ? "email" : "text"} value={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} /></div>)}
          <div className="space-y-1"><Label htmlFor="c-ie">Inscrição Estadual</Label><Input id="c-ie" disabled={edit.state_registration === "ISENTO"} value={edit.state_registration} onChange={(e) => setEdit({ ...edit, state_registration: e.target.value })} /><label className="flex items-center gap-2 text-xs"><Checkbox checked={edit.state_registration === "ISENTO"} onCheckedChange={(v) => setEdit({ ...edit, state_registration: v === true ? "ISENTO" : "" })} /> Isento</label></div>
        </> : <>
        {([["full_name", "Nome completo *"], ["document", "CPF ou Passaporte"], ["birth_date", "Data de nascimento"], ["nationality", "Nacionalidade"], ["rg", "RG / Identidade"], ["rg_issuer", "Órgão emissor"], ["phone", "Telefone / WhatsApp"], ["email", "E-mail"]] as const).map(([k, l]) => <div key={k} className="space-y-1"><Label htmlFor={`c-${k}`}>{l}</Label><Input id={`c-${k}`} type={k === "birth_date" ? "date" : k === "email" ? "email" : "text"} value={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} /></div>)}
        <div className="space-y-1"><Label htmlFor="c-type">Tipo de documento</Label><select id="c-type" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={edit.document_type} onChange={(e) => setEdit({ ...edit, document_type: e.target.value })}><option value="cpf">CPF</option><option value="passaporte">Passaporte</option><option value="outro">Outro</option></select></div>
        </>}
        <div className="space-y-1 sm:col-span-2"><Label htmlFor="c-address">Endereço completo</Label><Input id="c-address" value={edit.address} onChange={(e) => setEdit({ ...edit, address: e.target.value })} /></div>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><Checkbox checked={edit.marketing_opt_in} onCheckedChange={(v) => setEdit({ ...edit, marketing_opt_in: v === true })} /> O cliente autorizou receber promoções</label>
        <Button className="sm:col-span-2" disabled={busy} onClick={() => void save()}>{busy ? "Salvando…" : "Salvar"}</Button>
      </div>}
    </DialogContent></Dialog>
  </ConfigShell>;
}
