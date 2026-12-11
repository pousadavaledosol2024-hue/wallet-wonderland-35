import type { FnrhDetails } from "@/lib/external-fnrh";
export type Guest = { id: string; full_name: string; document: string | null; document_type: string; birth_date: string | null; nationality: string; address: string | null; phone: string | null; email: string | null; rg: string | null; rg_issuer: string | null; marketing_opt_in: boolean; notes: string | null; person_type?: string; trade_name?: string | null; state_registration?: string | null; contact_name?: string | null; fnrh_data?: FnrhDetails };
export type GuestStay = { guest_id: string | null; company_id?: string | null; check_in: string; check_out: string; status: string };
export type Audience = "todos" | "recentes" | "aniversariantes" | "manual";

export function normalizeDocument(doc: string): string {
  const t = doc.trim(); const digits = t.replace(/\D/g, "");
  if (!t) return "";
  return (digits.length === 11 || digits.length === 14) && !/[a-z]/i.test(t) ? digits : t.replace(/\s+/g, "").toUpperCase();
}

/** Returns guests in the chosen audience; promotional lists include only guests who authorized marketing. */
export function selectAudience(guests: Guest[], stays: GuestStay[], audience: Audience, today: Date, manual: Set<string>): Guest[] {
  const consented = guests.filter((g) => g.marketing_opt_in);
  if (audience === "manual") return consented.filter((g) => manual.has(g.id));
  if (audience === "aniversariantes") return consented.filter((g) => g.birth_date && Number(g.birth_date.slice(5, 7)) === today.getMonth() + 1);
  if (audience === "recentes") {
    const limit = new Date(today); limit.setMonth(limit.getMonth() - 6);
    const from = limit.toISOString().slice(0, 10), to = today.toISOString().slice(0, 10);
    const ids = new Set(stays.flatMap((s) => [s.guest_id, s.company_id].filter(Boolean).map((id) => ({ ...s, guest_id: id as string }))).filter((s) => ["hospedado", "finalizada"].includes(s.status) && s.check_in <= to && s.check_out >= from).map((s) => s.guest_id));
    return consented.filter((g) => ids.has(g.id));
  }
  return consented;
}

export const fillPromo = (text: string, g: Pick<Guest, "full_name">) => text.replaceAll("[Nome do Cliente]", g.full_name.split(" ")[0] ?? g.full_name);
export const whatsappLink = (phone: string, text: string) => { const d = phone.replace(/\D/g, ""); return `https://wa.me/${d.length <= 11 ? "55" + d : d}?text=${encodeURIComponent(text)}`; };

/** Validates a CNPJ (14 digits with the two official check digits). */
export function isValidCnpj(value: string): boolean {
  const d = value.replace(/\D/g, "");
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const check = (len: number) => { const w = len === 12 ? [5,4,3,2,9,8,7,6,5,4,3,2] : [6,5,4,3,2,9,8,7,6,5,4,3,2]; const sum = w.reduce((a, x, i) => a + x * Number(d[i]), 0); const r = sum % 11; return r < 2 ? 0 : 11 - r; };
  return check(12) === Number(d[12]) && check(13) === Number(d[13]);
}
export const formatCnpj = (v: string) => v.replace(/\D/g, "").slice(0, 14).replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");

/** Máscaras de exibição (LGPD): lista e detalhe da reserva usam; edição mantém o valor completo. */
export function maskDocument(doc: string | null | undefined): string {
  if (!doc) return "Sem documento";
  const digits = doc.replace(/\D/g, "");
  if (digits.length === 11) return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
  if (digits.length === 14) return `**.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-**`;
  return `***${doc.trim().slice(-3)}`;
}
export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return "sem telefone";
  const d = phone.replace(/\D/g, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d[2]}****-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ****-${d.slice(6)}`;
  return d.length > 4 ? `${d.slice(0, 2)}****-${d.slice(-4)}` : "sem telefone";
}
/** Máscara de exibição (LGPD) para nome de hóspede em telas de resumo: primeiro nome + iniciais dos sobrenomes. */
export function maskGuestName(name: string | null | undefined): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "Hóspede";
  const first = words[0].charAt(0).toLocaleUpperCase("pt-BR") + words[0].slice(1).toLocaleLowerCase("pt-BR");
  const particles = new Set(["de", "da", "do", "das", "dos", "e"]);
  const initials = words
    .slice(1)
    .filter((w) => !particles.has(w.toLocaleLowerCase("pt-BR")))
    .map((w) => `${w.charAt(0).toLocaleUpperCase("pt-BR")}.`);
  return [first, ...initials].join(" ");
}
/** Máscara de exibição (LGPD) para RG no detalhe da reserva; edição mantém o valor completo. */
export function maskRg(rg: string | null | undefined): string {
  const t = (rg ?? "").trim();
  if (!t) return "—";
  return `***${t.slice(-3)}`;
}

export type GuestForm = { full_name: string; document: string; document_type: string; birth_date: string; nationality: string; address: string; phone: string; email: string; rg: string; rg_issuer: string; marketing_opt_in: boolean; notes: string; person_type: string; trade_name: string; state_registration: string; contact_name: string };
const blankToNull = (v: string | null | undefined) => (v ?? "").trim() || null;
/** Only the columns the client form owns are written, so ids, links (employer, signup token), discounts and timestamps of the stored record are never sent back. */
export function guestSaveFields(form: GuestForm) {
  const pj = form.person_type === "pj";
  const type = ["cpf", "passaporte", "outro"].includes(form.document_type) ? form.document_type : "cpf";
  return {
    person_type: pj ? "pj" : "pf", full_name: form.full_name.trim(), document: normalizeDocument(form.document ?? "") || null, document_type: pj ? "outro" : type,
    birth_date: pj ? null : blankToNull(form.birth_date), nationality: blankToNull(form.nationality) ?? "Brasileira", address: blankToNull(form.address), phone: blankToNull(form.phone),
    email: blankToNull(form.email)?.toLowerCase() ?? null, rg: pj ? null : blankToNull(form.rg), rg_issuer: pj ? null : blankToNull(form.rg_issuer), marketing_opt_in: form.marketing_opt_in === true, notes: blankToNull(form.notes),
    trade_name: pj ? blankToNull(form.trade_name) : null, state_registration: pj ? blankToNull(form.state_registration)?.toUpperCase() ?? null : null, contact_name: pj ? blankToNull(form.contact_name) : null,
  };
}
/** Turns a database failure into an actionable message that keeps the technical detail visible. */
export function guestSaveError(error: { code?: string | null; message?: string | null; details?: string | null } | null | undefined): string {
  const detail = [error?.message, error?.details].filter(Boolean).join(" — ") || "sem detalhe informado";
  const code = error?.code ? ` (código ${error.code})` : "";
  if (error?.code === "23505") return "Já existe um cliente com este documento.";
  if (error?.code === "42501") return `Sem permissão para salvar este cadastro. Empresas e colaboradores vinculados só podem ser alterados por administradores. Detalhe: ${detail}${code}`;
  if (error?.code === "23514") return `Um dos campos tem valor não aceito. Confira documento, nome e tipo de documento. Detalhe: ${detail}${code}`;
  if (error?.code === "22P02" || error?.code === "22007" || error?.code === "22008") return `Um dos campos está em formato inválido (confira a data de nascimento). Detalhe: ${detail}${code}`;
  return `Não foi possível salvar. Detalhe: ${detail}${code}`;
}
