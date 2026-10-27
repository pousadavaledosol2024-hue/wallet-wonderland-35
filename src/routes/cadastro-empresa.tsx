import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCnpj } from "@/lib/guests";

export const Route = createFileRoute("/cadastro-empresa")({
  head: () => ({ meta: [
    { title: "Cadastro de Empresa Parceira — Pousada Vale do Sol" },
    { name: "description", content: "Cadastre sua empresa como parceira da Pousada Vale do Sol e receba condições especiais de hospedagem." },
    { property: "og:title", content: "Cadastro de Empresa Parceira — Pousada Vale do Sol" },
    { property: "og:description", content: "Condições especiais de hospedagem para empresas parceiras." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: CompanySignup,
});

const fields = [["razao_social", "Razão social"], ["nome_fantasia", "Nome fantasia"], ["cnpj", "CNPJ"], ["inscricao_estadual", "Inscrição estadual (ou Isento)"], ["contato", "Nome do responsável"], ["telefone", "Telefone/WhatsApp com DDD"], ["email", "E-mail financeiro/reservas"], ["endereco", "Endereço completo"]] as const;

export function PublicShell({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="min-h-screen bg-background"><header className="border-b bg-card"><div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-4"><img src="/logo.png" alt="" className="h-10 w-10 rounded-full object-contain" /><div><h1 className="text-xl font-semibold">{title}</h1><p className="text-sm text-muted-foreground">Pousada Vale do Sol</p></div></div></header><main className="mx-auto max-w-2xl px-4 py-6">{children}</main></div>;
}

function CompanySignup() {
  const [f, setF] = useState<Record<string, string>>({});
  const [error, setError] = useState(""); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(""); setBusy(true);
    try {
      const res = await fetch("/api/empresas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
      if (!res.ok) throw Error((await res.json()).erro ?? "Não foi possível enviar.");
      setOk(true);
    } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível enviar."); } finally { setBusy(false); }
  }
  return <PublicShell title="Cadastro de Empresa Parceira">
    {ok ? <div role="status" className="rounded-lg border bg-card p-5"><p className="font-semibold">Cadastro recebido!</p><p className="text-sm text-muted-foreground">A pousada vai analisar e ativar a parceria. Depois disso, você recebe o link para os colaboradores preencherem a ficha.</p></div>
    : <form onSubmit={submit} className="space-y-3 rounded-lg border bg-card p-5">
      {fields.map(([k, label]) => <div key={k} className="grid gap-1.5"><Label htmlFor={k}>{label}</Label><Input id={k} required={["razao_social", "cnpj", "telefone"].includes(k)} type={k === "email" ? "email" : "text"} value={f[k] ?? ""} onChange={e => setF(p => ({ ...p, [k]: k === "cnpj" ? formatCnpj(e.target.value) : e.target.value }))} /></div>)}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={busy} className="w-full">{busy ? "Enviando…" : "Enviar cadastro"}</Button>
    </form>}
  </PublicShell>;
}
