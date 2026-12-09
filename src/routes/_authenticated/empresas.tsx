import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Copy, Mail, MessageCircle, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ConfigShell, configHead } from "@/components/config-shell";
import { CrudActions } from "@/components/crud-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatCnpj, isValidCnpj, whatsappLink } from "@/lib/guests";
import { plural } from "@/lib/management";

type Company = { id: string; full_name: string; trade_name: string | null; document: string | null; contact_name: string | null; email: string | null; phone: string | null; address: string | null; state_registration: string | null; discount_percent: number; partner_status: "ativa" | "inativa"; signup_token: string };
const options = queryOptions({ queryKey: ["empresas-parceiras"], queryFn: async () => {
  const [c, e] = await Promise.all([
    supabase.from("guests").select("id, full_name, trade_name, document, contact_name, email, phone, address, state_registration, discount_percent, partner_status, signup_token").eq("person_type", "pj").order("full_name"),
    supabase.from("guests").select("id, employer_id").not("employer_id", "is", null),
  ]);
  if (c.error) throw c.error; if (e.error) throw e.error;
  return { companies: c.data as Company[], employees: e.data };
} });

export const Route = createFileRoute("/_authenticated/empresas")({
  loader: ({ context }) => context.queryClient.ensureQueryData(options),
  head: () => configHead("Empresas Parceiras", "Empresas parceiras com desconto, links de cadastro de colaboradores e ficha FNRH."),
  component: EmpresasPage,
});

const empty = { full_name: "", trade_name: "", document: "", contact_name: "", email: "", phone: "", address: "", state_registration: "", discount_percent: "0", partner_status: "ativa" as "ativa" | "inativa" };
const origin = () => typeof window !== "undefined" ? window.location.origin : "";
const bookingLinkFor = (c: Company) => `https://pousadavaledosol2024.com.br/?empresa=${c.signup_token}`;
const linkFor = (c: Company) => `${origin()}/cadastro-empresa/${c.signup_token}`;
const message = (c: Company) => `Olá${c.contact_name ? `, ${c.contact_name.split(" ")[0]}` : ""}! A ${c.trade_name || c.full_name} é parceira da Pousada Vale do Sol${true ? `, com 5% de desconto nas hospedagens com café da manhã` : ""}. Peça aos colaboradores que preencham a ficha de hóspede neste link: ${linkFor(c)}`;

function EmpresasPage() {
  const qc = useQueryClient();
  const { data } = useSuspenseQuery(options);
  const [form, setForm] = useState<typeof empty & { id?: string } | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["empresas-parceiras"] });
  async function save() {
    if (!form) return;
    const pct = Number(form.discount_percent.replace(",", "."));
    if (!form.full_name.trim()) { toast.error("Informe o nome da empresa."); return; }
    if (!isValidCnpj(form.document)) { toast.error("CNPJ inválido."); return; }
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) { toast.error("Desconto deve ficar entre 0 e 100%."); return; }
    const row = { full_name: form.full_name.trim(), trade_name: form.trade_name.trim() || null, document: form.document.replace(/\D/g, ""), contact_name: form.contact_name.trim() || null, email: form.email.trim() || null, phone: form.phone.trim() || null, address: form.address.trim() || null, state_registration: form.state_registration.trim() || null, discount_percent: pct, partner_status: form.partner_status };
    let error;
    if (form.id) ({ error } = await supabase.from("guests").update(row).eq("id", form.id));
    else { const { data: owner } = await supabase.rpc("account_owner"); ({ error } = await supabase.from("guests").insert({ ...row, user_id: owner as string, person_type: "pj", document_type: "outro" })); }
    if (error) { toast.error(error.code === "23505" ? "Este CNPJ já está cadastrado." : "Não foi possível salvar. Só administradores gerenciam empresas."); return; }
    setForm(null); refresh(); toast.success("Empresa salva.");
  }
  async function remove(c: Company) {
    const { error } = await supabase.from("guests").delete().eq("id", c.id);
    if (error) { toast.error("Não foi possível excluir."); throw error; } refresh();
  }
  const copy = (text: string, msg: string) => void navigator.clipboard.writeText(text).then(() => toast.success(msg), () => toast.error("Não foi possível copiar."));

  return <ConfigShell title="Empresas Parceiras" action={<div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => copy(`${origin()}/cadastro-empresa`, "Link para novas empresas copiado.")}><Copy className="h-4 w-4" />Link para novas empresas</Button><Button onClick={() => setForm({ ...empty })}><Plus className="h-4 w-4" />Nova Empresa</Button></div>}>
    <p className="text-sm text-muted-foreground">Visível só para administradores. Empresas que se cadastram pelo link público começam inativas. O desconto é aplicado sozinho no check-in quando a empresa é escolhida como pagadora.</p>
    <section className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="border-b text-left text-muted-foreground"><tr>{["Nome", "CNPJ", "Contato", "E-mail", "Telefone", "Benefício", "Status", "Ações"].map(h => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
        <tbody>
          {data.companies.length === 0 && <tr><td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">Nenhuma empresa cadastrada.</td></tr>}
          {data.companies.map(c => <tr key={c.id} className="border-b align-top last:border-0">
            <td className="px-3 py-2"><p className="font-medium">{c.trade_name || c.full_name}</p>{c.trade_name && <p className="text-xs text-muted-foreground">{c.full_name}</p>}<p className="text-xs text-muted-foreground">{plural(data.employees.filter(e => e.employer_id === c.id).length, "colaborador", "colaboradores")}</p></td>
            <td className="px-3 py-2 whitespace-nowrap">{c.document ? formatCnpj(c.document) : "—"}</td>
            <td className="px-3 py-2">{c.contact_name || "—"}</td><td className="px-3 py-2">{c.email || "—"}</td><td className="px-3 py-2 whitespace-nowrap">{c.phone || "—"}</td>
            <td className="px-3 py-2"><Badge variant={c.partner_status === "ativa" ? "secondary" : "outline"}>{c.partner_status === "ativa" ? "Benefício ativo: 5% com café" : "Benefício inativo"}</Badge></td>
            <td className="px-3 py-2"><Badge variant={c.partner_status === "ativa" ? "default" : "outline"}>{c.partner_status === "ativa" ? "Ativa" : "Inativa"}</Badge></td>
            <td className="space-y-1 px-3 py-2">
              <div className="flex flex-wrap gap-1">
                <Button size="icon" className="h-8 w-8" disabled={c.partner_status !== "ativa"} title={c.partner_status !== "ativa" ? "Ative a empresa para liberar o link" : "Copiar link de reserva com desconto"} aria-label="Copiar link de reserva com desconto" onClick={() => copy(bookingLinkFor(c), "Link de reserva com desconto copiado.")}><Copy className="h-3.5 w-3.5" /></Button>
                <Button size="icon" variant="outline" className="h-8 w-8" disabled={c.partner_status !== "ativa"} title={c.partner_status !== "ativa" ? "Ative a empresa para liberar o link" : "Copiar link de cadastro"} aria-label="Copiar link de cadastro" onClick={() => copy(linkFor(c), "Link de cadastro copiado.")}><Copy className="h-3.5 w-3.5" /></Button>
                <Button size="icon" variant="outline" className="h-8 w-8" disabled={c.partner_status !== "ativa" || !c.phone} title={c.partner_status !== "ativa" ? "Ative a empresa para liberar o link" : "Enviar via WhatsApp"} aria-label="Enviar via WhatsApp" onClick={() => window.open(whatsappLink(c.phone ?? "", message(c)), "_blank", "noopener")}><MessageCircle className="h-3.5 w-3.5" /></Button>
                <Button size="icon" variant="outline" className="h-8 w-8" disabled={c.partner_status !== "ativa" || !c.email} title={c.partner_status !== "ativa" ? "Ative a empresa para liberar o link" : "Enviar por e-mail"} aria-label="Enviar por e-mail" onClick={() => { window.location.href = `mailto:${c.email}?subject=${encodeURIComponent("Parceria Pousada Vale do Sol — ficha dos colaboradores")}&body=${encodeURIComponent(message(c))}`; }}><Mail className="h-3.5 w-3.5" /></Button>
              </div>
              <CrudActions name={c.trade_name || c.full_name} onEdit={() => setForm({ id: c.id, full_name: c.full_name, trade_name: c.trade_name ?? "", document: formatCnpj(c.document ?? ""), contact_name: c.contact_name ?? "", email: c.email ?? "", phone: c.phone ?? "", address: c.address ?? "", state_registration: c.state_registration ?? "", discount_percent: String(c.discount_percent).replace(".", ","), partner_status: c.partner_status })} onDelete={() => remove(c)} description="A empresa sai da lista. Reservas e colaboradores ficam no histórico, sem vínculo." />
            </td>
          </tr>)}
        </tbody>
      </table>
    </section>
    <Dialog open={!!form} onOpenChange={o => !o && setForm(null)}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{form?.id ? "Editar empresa" : "Nova Empresa"}</DialogTitle></DialogHeader>
      {form && <div className="space-y-3">
        {([["full_name", "Razão social"], ["trade_name", "Nome fantasia"], ["document", "CNPJ"], ["state_registration", "Inscrição estadual / Isento"], ["contact_name", "Contato / responsável"], ["email", "E-mail"], ["phone", "Telefone/WhatsApp"], ["address", "Endereço completo"]] as const).map(([k, label]) => <div key={k} className="grid gap-1.5"><Label htmlFor={`e-${k}`}>{label}</Label><Input id={`e-${k}`} value={form[k]} onChange={e => setForm({ ...form, [k]: k === "document" ? formatCnpj(e.target.value) : e.target.value })} /></div>)}
        <div className="grid gap-1.5"><Label htmlFor="e-status">Status</Label><select id="e-status" className="h-10 rounded-md border bg-background px-3 text-sm" value={form.partner_status} onChange={e => setForm({ ...form, partner_status: e.target.value as "ativa" | "inativa" })}><option value="ativa">Ativa</option><option value="inativa">Inativa</option></select></div>
        <Button className="w-full" onClick={() => void save()}>Salvar</Button>
      </div>}
    </DialogContent></Dialog>
  </ConfigShell>;
}
