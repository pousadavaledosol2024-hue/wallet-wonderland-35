import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { PublicShell } from "@/components/public-shell";

export const Route = createFileRoute("/cadastro-empresa_/$token")({
  head: () => ({ meta: [
    { title: "Ficha de Hóspede (FNRH) — Pousada Vale do Sol" },
    { name: "description", content: "Colaboradores de empresas parceiras preenchem aqui a ficha de hóspede da Pousada Vale do Sol." },
    { property: "og:title", content: "Ficha de Hóspede (FNRH) — Pousada Vale do Sol" },
    { property: "og:description", content: "Preencha sua ficha de hóspede como colaborador de uma empresa parceira." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: EmployeeSignup,
});

const fields = [["nome", "Nome completo", "text"], ["documento", "CPF ou passaporte", "text"], ["data_nascimento", "Data de nascimento", "date"], ["nacionalidade", "Nacionalidade", "text"], ["rg", "RG", "text"], ["orgao_emissor", "Órgão emissor", "text"], ["endereco", "Endereço completo", "text"], ["telefone", "Telefone/WhatsApp com DDD", "tel"], ["email", "E-mail", "email"]] as const;

function EmployeeSignup() {
  const { token } = Route.useParams();
  const [company, setCompany] = useState<string | null>(null);
  const [f, setF] = useState<Record<string, string>>({ nacionalidade: "Brasileira", tipo_documento: "cpf" });
  const [promo, setPromo] = useState(false);
  const [error, setError] = useState(""); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => { fetch(`/api/empresa/${token}`).then(async r => { const b = await r.json(); if (!r.ok) throw Error(b.erro); setCompany(b.empresa); }).catch(e => setError(e instanceof Error && e.message ? e.message : "Link inválido.")); }, [token]);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(""); setBusy(true);
    try {
      const res = await fetch(`/api/empresa/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, aceita_promocoes: promo }) });
      if (!res.ok) throw Error((await res.json()).erro ?? "Não foi possível enviar.");
      setOk(true);
    } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível enviar."); } finally { setBusy(false); }
  }
  return <PublicShell title="Ficha de Hóspede (FNRH)">
    {ok ? <div role="status" className="rounded-lg border bg-card p-5"><p className="font-semibold">Ficha enviada!</p><p className="text-sm text-muted-foreground">Seus dados ficaram vinculados à {company}. Obrigado.</p></div>
    : !company ? <p className={error ? "text-destructive" : "text-muted-foreground"}>{error || "Carregando…"}</p>
    : <form onSubmit={submit} className="space-y-3 rounded-lg border bg-card p-5">
      <p className="text-sm text-muted-foreground">Colaborador da empresa <strong className="text-foreground">{company}</strong></p>
      <div className="grid gap-1.5"><Label htmlFor="tipo">Tipo de documento</Label><select id="tipo" className="h-10 rounded-md border bg-background px-3 text-sm" value={f["tipo_documento"]} onChange={e => setF(p => ({ ...p, tipo_documento: e.target.value }))}><option value="cpf">CPF</option><option value="passaporte">Passaporte</option></select></div>
      {fields.map(([k, label, type]) => <div key={k} className="grid gap-1.5"><Label htmlFor={k}>{label}</Label><Input id={k} type={type} required={!["rg", "orgao_emissor", "email"].includes(k)} value={f[k] ?? ""} onChange={e => setF(p => ({ ...p, [k]: e.target.value }))} /></div>)}
      <label className="flex items-center gap-2 text-sm"><Checkbox checked={promo} onCheckedChange={v => setPromo(v === true)} />Aceito receber promoções da pousada</label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={busy} className="w-full">{busy ? "Enviando…" : "Enviar ficha"}</Button>
    </form>}
  </PublicShell>;
}
