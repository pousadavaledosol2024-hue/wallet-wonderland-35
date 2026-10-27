import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCnpj } from "@/lib/guests";
import { PublicShell } from "@/components/public-shell";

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


const empFields = [["nome", "Nome completo", "text"], ["documento", "CPF ou passaporte", "text"], ["data_nascimento", "Data de nascimento", "date"], ["nacionalidade", "Nacionalidade", "text"], ["endereco", "Endereço completo", "text"], ["telefone", "Telefone/WhatsApp com DDD", "tel"], ["email", "E-mail", "email"]] as const;
type Emp = Record<string, string>;
const blankEmp = (): Emp => ({ tipo_documento: "cpf", nacionalidade: "Brasileira" });

function CompanySignup() {
  const [f, setF] = useState<Record<string, string>>({});
  const [step, setStep] = useState<1 | 2>(1);
  const [emps, setEmps] = useState<Emp[]>([blankEmp()]);
  const setEmp = (i: number, k: string, v: string) => setEmps(l => l.map((x, j) => j === i ? { ...x, [k]: v } : x));
  const [error, setError] = useState(""); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError("");
    if (step === 1) { setStep(2); window.scrollTo(0, 0); return; }
    setBusy(true);
    try {
      const res = await fetch("/api/empresas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, colaboradores: emps }) });
      if (!res.ok) throw Error((await res.json()).erro ?? "Não foi possível enviar.");
      setOk(true);
    } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível enviar."); } finally { setBusy(false); }
  }
  return <PublicShell title="Cadastro de Empresa Parceira">
    {ok ? <div role="status" className="rounded-lg border bg-card p-5"><p className="font-semibold">Cadastro recebido!</p><p className="text-sm text-muted-foreground">A pousada vai analisar e ativar a parceria. Os colaboradores informados já ficaram registrados com a ficha de hóspede, vinculados à empresa.</p></div>
    : <form onSubmit={submit} className="space-y-3 rounded-lg border bg-card p-5">
      <div className="flex gap-2 text-sm" aria-label="Etapas"><span className={step === 1 ? "font-semibold text-primary" : "text-muted-foreground"}>1. Dados da empresa</span><span className="text-muted-foreground">›</span><span className={step === 2 ? "font-semibold text-primary" : "text-muted-foreground"}>2. Cadastrar Colaboradores</span></div>
      {step === 1 ? fields.map(([k, label]) => <div key={k} className="grid gap-1.5"><Label htmlFor={k}>{label}</Label><Input id={k} required={["razao_social", "cnpj", "telefone"].includes(k)} type={k === "email" ? "email" : "text"} value={f[k] ?? ""} onChange={e => setF(p => ({ ...p, [k]: k === "cnpj" ? formatCnpj(e.target.value) : e.target.value }))} /></div>) : <>
        <p className="text-sm text-muted-foreground">Informe os colaboradores que virão se hospedar. Todos os campos da Ficha Nacional de Registro de Hóspedes (FNRH) são obrigatórios.</p>
        {emps.map((emp, i) => <fieldset key={i} className="space-y-3 rounded-md border p-4">
          <legend className="px-1 text-sm font-semibold">Colaborador {i + 1}</legend>
          <div className="grid gap-1.5"><Label htmlFor={`tipo-${i}`}>Tipo de documento</Label><select id={`tipo-${i}`} className="h-10 rounded-md border bg-background px-3 text-sm" value={emp["tipo_documento"]} onChange={e => setEmp(i, "tipo_documento", e.target.value)}><option value="cpf">CPF</option><option value="passaporte">Passaporte</option></select></div>
          {empFields.map(([k, label, type]) => <div key={k} className="grid gap-1.5"><Label htmlFor={`${k}-${i}`}>{label}</Label><Input id={`${k}-${i}`} type={type} required value={emp[k] ?? ""} onChange={e => setEmp(i, k, e.target.value)} /></div>)}
          {emps.length > 1 && <Button type="button" variant="outline" size="sm" onClick={() => setEmps(l => l.filter((_, j) => j !== i))}>Remover colaborador</Button>}
        </fieldset>)}
        <Button type="button" variant="secondary" className="w-full" onClick={() => setEmps(l => [...l, blankEmp()])}>+ Adicionar colaborador</Button>
      </>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">{step === 2 && <Button type="button" variant="outline" onClick={() => setStep(1)}>Voltar</Button>}<Button type="submit" disabled={busy} className="flex-1">{step === 1 ? "Próximo: Cadastrar Colaboradores" : busy ? "Enviando…" : "Enviar cadastro"}</Button></div>
    </form>}
  </PublicShell>;
}
