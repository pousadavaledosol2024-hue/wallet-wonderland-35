import { guestAge, ageGroup } from "@/lib/reservation-guests";
import type { Guest } from "@/lib/guests";

export type FnrhStatus = "pendente" | "enviado" | "erro" | "aguardando_credenciais";
export const fnrhLabel: Record<FnrhStatus, string> = { pendente: "FNRH pendente", enviado: "FNRH enviada", erro: "Erro na FNRH", aguardando_credenciais: "FNRH aguardando credenciais" };

type Stay = { id: string; check_in: string; check_out: string };
export type FnrhGuest = { nome: string; documento: string | null; tipo_documento: string; data_nascimento: string; nacionalidade: string; faixa: "Adulto" | "Criança"; titular: boolean; telefone: string | null; email: string | null; endereco: string | null };
export type FnrhPayload = { reserva: string; entrada: string; saida: string; hospedes: FnrhGuest[] };

/**
 * Builds the submission from linked occupants. Field names are provisional until
 * the official FNRH Digital technical layout is available; adjust only here.
 */
export function buildFnrhPayload(stay: Stay, guests: { is_primary: boolean; guest: Guest }[], ref: Date): { ok: true; payload: FnrhPayload } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  if (!guests.length) problems.push("Nenhum hóspede vinculado à reserva.");
  const hospedes = guests.map(({ guest: g, is_primary }) => {
    const age = guestAge(g.birth_date, ref), faixa = ageGroup(age);
    const label = g.full_name || "Hóspede sem nome";
    if (!g.full_name?.trim()) problems.push("Hóspede sem nome completo.");
    if (!g.birth_date || faixa === null) problems.push(`${label}: data de nascimento ausente.`);
    if (!g.nationality?.trim()) problems.push(`${label}: nacionalidade ausente.`);
    if (faixa === "Adulto" && !g.document?.trim()) problems.push(`${label}: documento obrigatório para adultos.`);
    return { nome: g.full_name.trim(), documento: g.document?.replace(/\D/g, "") || g.document || null, tipo_documento: g.document_type, data_nascimento: g.birth_date ?? "", nacionalidade: g.nationality, faixa: faixa ?? "Adulto", titular: is_primary, telefone: g.phone, email: g.email, endereco: g.address };
  });
  return problems.length ? { ok: false, problems } : { ok: true, payload: { reserva: stay.id, entrada: stay.check_in, saida: stay.check_out, hospedes } };
}
