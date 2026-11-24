import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { findFnrhCep } from "@/lib/external-fnrh.functions";
import type { ExternalPerson } from "@/lib/external-fnrh";
import { Search, Trash2 } from "lucide-react";

export function FnrhPersonFields({ person, index, token, onChange, onRemove, disabled }: { person: ExternalPerson; index: number; token: string; onChange: (p: ExternalPerson) => void; onRemove?: () => void; disabled?: boolean }) {
  const lookup = useServerFn(findFnrhCep);
  const [cepError, setCepError] = useState("");
  const [looking, setLooking] = useState(false);
  const prefix = `occupant-${index}`;
  const set = (key: "full_name" | "document" | "birth_date" | "nationality" | "rg" | "rg_issuer" | "phone" | "email", value: string) => onChange({ ...person, [key]: value });
  async function searchCep() {
    const cep = person.address.cep.replace(/\D/g, "");
    if (cep.length !== 8) return setCepError("Informe os oito dígitos do CEP.");
    setLooking(true); setCepError("");
    try { const result = await lookup({ data: { token, cep } }); onChange({ ...person, address: { ...person.address, city: result.city, state: result.state, street: result.street || person.address.street, district: result.district || person.address.district, country: "BR" } }); }
    catch (e) { setCepError(e instanceof Error ? e.message : "CEP não encontrado."); } finally { setLooking(false); }
  }
  const field = (key: "full_name" | "document" | "birth_date" | "nationality" | "rg" | "rg_issuer" | "phone" | "email", label: string, type = "text", required = true) => <div className="space-y-1"><Label htmlFor={`${prefix}-${key}`}>{label}</Label><Input id={`${prefix}-${key}`} type={type} required={required} maxLength={key === "full_name" ? 200 : key === "email" ? 254 : 60} value={person[key]} onChange={e => set(key, e.target.value)} /></div>;
  return <fieldset disabled={disabled} className="space-y-4 rounded-lg border bg-card p-4 sm:p-5">
    <legend className="px-1 text-lg font-semibold">{index === 0 ? "Titular da reserva" : `Acompanhante ${index}`}</legend>
    {onRemove && <div className="flex justify-end"><Button variant="ghost" size="sm" type="button" onClick={onRemove}><Trash2 className="h-4 w-4" />Remover acompanhante</Button></div>}
    {field("full_name", "Nome completo *")}
    <div className="grid gap-3 sm:grid-cols-2">
      {field("birth_date", "Data de nascimento *", "date")}{field("nationality", "Nacionalidade (país ou sigla) *")}
      <div className="space-y-1"><Label htmlFor={`${prefix}-document-type`}>Tipo de documento</Label><select id={`${prefix}-document-type`} className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={person.document_type} onChange={e => onChange({ ...person, document_type: e.target.value as ExternalPerson["document_type"] })}><option value="cpf">CPF</option><option value="passaporte">Passaporte (estrangeiro)</option></select></div>
      {field("document", person.document_type === "cpf" ? "CPF (adultos obrigatório) *" : "Passaporte *", "text", index === 0)}
      {field("rg", "RG (adultos brasileiros)", "text", false)}{field("rg_issuer", "Órgão emissor do RG", "text", false)}
      {field("phone", "Telefone / WhatsApp *", "tel")}{field("email", "E-mail *", "email")}
    </div>
    <section className="space-y-3 border-t pt-4"><h3 className="font-semibold">Endereço de residência</h3>
      <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1"><Label htmlFor={`${prefix}-cep`}>CEP {person.address.country === "BR" ? "*" : ""}</Label><div className="flex gap-2"><Input id={`${prefix}-cep`} inputMode="numeric" maxLength={9} value={person.address.cep} onChange={e => onChange({ ...person, address: { ...person.address, cep: e.target.value } })} onBlur={() => { if (person.address.country === "BR" && person.address.cep.replace(/\D/g, "").length === 8) void searchCep(); }} /><Button type="button" variant="outline" size="icon" aria-label={`Buscar CEP do hóspede ${index + 1}`} disabled={looking || disabled} onClick={() => void searchCep()}><Search className="h-4 w-4" /></Button></div></div><div className="space-y-1"><Label htmlFor={`${prefix}-country`}>País (sigla, ex.: BR) *</Label><Input id={`${prefix}-country`} required maxLength={2} value={person.address.country} onChange={e => onChange({ ...person, address: { ...person.address, country: e.target.value.toUpperCase() } })} /></div></div>
      {looking && <p className="text-sm text-muted-foreground" role="status">Buscando endereço…</p>}{cepError && <p className="text-sm text-destructive" role="alert">{cepError}</p>}
      <div className="grid gap-3 sm:grid-cols-2">{([['street', 'Logradouro *'], ['number', 'Número *'], ['district', 'Bairro *'], ['complement', 'Complemento'], ['city', 'Cidade *'], ['state', 'Estado / UF *']] as const).map(([key, label]) => <div key={key} className="space-y-1"><Label htmlFor={`${prefix}-address-${key}`}>{label}</Label><Input id={`${prefix}-address-${key}`} required={key !== "complement"} maxLength={key === "number" ? 20 : key === "state" ? 60 : 150} value={person.address[key]} onChange={e => onChange({ ...person, address: { ...person.address, [key]: e.target.value } })} /></div>)}</div>
    </section>
    {([['previous', 'Última procedência'], ['next', 'Próximo destino']] as const).map(([key, title]) => <section key={key} className="space-y-3 border-t pt-4"><h3 className="font-semibold">{title}</h3><div className="grid gap-3 sm:grid-cols-3">{([['city', 'Cidade *'], ['state', 'Estado / UF *'], ['country', 'País (sigla) *']] as const).map(([part, label]) => <div key={part} className="space-y-1"><Label htmlFor={`${prefix}-${key}-${part}`}>{label}</Label><Input id={`${prefix}-${key}-${part}`} required maxLength={part === "country" ? 2 : 120} value={person[key][part]} onChange={e => onChange({ ...person, [key]: { ...person[key], [part]: part === "country" ? e.target.value.toUpperCase() : e.target.value } })} /></div>)}</div></section>)}
  </fieldset>;
}