import { guestAge, ageGroup } from "@/lib/reservation-guests";
import type { Guest } from "@/lib/guests";
import { isOtaReservation, otaLocator } from "@/lib/ota-reservation";

export type FnrhStatus = "pendente" | "enviado" | "erro" | "aguardando_credenciais";
export const fnrhLabel: Record<FnrhStatus, string> = { pendente: "FNRH pendente", enviado: "Enviado com Sucesso", erro: "Erro na Integração", aguardando_credenciais: "FNRH aguardando credenciais" };

/**
 * Aviso da seção "Hóspedes (FNRH)" quando as fichas vinculadas divergem da
 * quantidade declarada na reserva (guests_count). null quando batem. O envio
 * da FNRH já rejeita fichas incompletas no servidor; isto só deixa a
 * divergência visível no detalhe antes do envio.
 */
export function fnrhCoverageNote(linked: number, total: number): string | null {
  if (linked === total) return null;
  if (linked < total) return `Fichas incompletas: ${linked} de ${total} ${total === 1 ? "hóspede cadastrado" : "hóspedes cadastrados"} — vincule o hóspede faltante para enviar a FNRH.`;
  return `Fichas a mais: ${linked} hóspedes vinculados para ${total} ${total === 1 ? "hóspede" : "hóspedes"} na reserva — confira os vínculos.`;
}

type Stay = { id: string; check_in: string; check_out: string; status?: string; travel_purpose?: string | null; notes?: string | null; source?: string | null; ota_locator?: string | null; import_feed_id?: string | null; origin_kind?: string | null };

/** Official FNRH domain ids (GET /dominios/fnrh/motivos_viagem and /meios_transporte, API v2.4.2). */
export const FNRH_PURPOSES = { LAZER_FERIAS: "Lazer/Férias", NEGOCIOS: "Negócios/Trabalho", CONGRESSO_FEIRA: "Congresso/Feira", PARENTES_AMIGOS: "Parentes/Amigos", ESTUDOS_CURSOS: "Estudos/Cursos", SAUDE: "Saúde", RELIGIAO: "Religião", COMPRAS: "Compras" } as const;
export type FnrhPurpose = keyof typeof FNRH_PURPOSES;
export const FNRH_TRANSPORTS = { AUTOMOVEL: "Automóvel", ONIBUS: "Ônibus", AVIAO: "Avião", MOTO: "Moto", NAVIO_BARCO: "Navio/Barco", PE: "A pé", TREM: "Trem", BICICLETA: "Bicicleta" } as const;
export type FnrhTransport = keyof typeof FNRH_TRANSPORTS;
const fold = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Converts stored free text (or an id) to the FNRH motivo_viagem_id; unknown/empty → LAZER_FERIAS (FNRH has no "Outro"). */
export function purposeId(v: string | null | undefined): FnrhPurpose {
  const t = fold(v ?? "").trim(); const up = t.toUpperCase();
  if (up in FNRH_PURPOSES) return up as FnrhPurpose;
  if (/negoc|trabalh|empres|servic|corporat/.test(t)) return "NEGOCIOS";
  if (/congress|feira|evento|conferen/.test(t)) return "CONGRESSO_FEIRA";
  if (/parent|amig|famil|visita/.test(t)) return "PARENTES_AMIGOS";
  if (/estud|curso|escola|faculd/.test(t)) return "ESTUDOS_CURSOS";
  if (/saude|medic|hospital|tratament/.test(t)) return "SAUDE";
  if (/relig|igreja|romari|fe\b/.test(t)) return "RELIGIAO";
  if (/compra/.test(t)) return "COMPRAS";
  return "LAZER_FERIAS";
}
/** Converts free text (or an id) to the FNRH meio_transporte_id; unknown/empty → AUTOMOVEL. */
export function transportId(v: string | null | undefined): FnrhTransport {
  const t = fold(v ?? "").trim(); const up = t.toUpperCase();
  if (up in FNRH_TRANSPORTS) return up as FnrhTransport;
  if (/onibus|bus/.test(t)) return "ONIBUS";
  if (/aviao|aere|voo/.test(t)) return "AVIAO";
  if (/moto/.test(t)) return "MOTO";
  if (/navio|barco|lancha/.test(t)) return "NAVIO_BARCO";
  if (/\bpe\b|a pe|caminh/.test(t)) return "PE";
  if (/trem/.test(t)) return "TREM";
  if (/bicic|bike/.test(t)) return "BICICLETA";
  return "AUTOMOVEL";
}
const noteValue = (notes: string | null | undefined, key: string) => [...(notes ?? "").matchAll(new RegExp(`${key}:\\s*([^\\n|]+)`, "ig"))].at(-1)?.[1]?.trim() ?? null;
/** Address data resolved from a CEP (ViaCEP), keyed by the 8-digit CEP. */
export type Place = { ibge: number; uf: string; bairro: string; logradouro: string };

/** Layout of POST /hospedagem/registrar, FNRH API v2.4.2 (Ministério do Turismo). */
export type FnrhPayload = {
  reserva: { numero_reserva: string; numero_reserva_ota: string; data_entrada: string; data_saida: string; quantidade_hospede_adulto: number; quantidade_hospede_menor: number; origem_reserva_id: "MEIOHOSPEDAGEM" | "OTA" };
  dados_hospede: Record<string, unknown>[];
};

const COUNTRIES: Record<string, string> = { brasil: "BR", brasileira: "BR", brasileiro: "BR", br: "BR", argentina: "AR", argentino: "AR", uruguai: "UY", uruguaia: "UY", uruguaio: "UY", paraguai: "PY", paraguaia: "PY", paraguaio: "PY", chile: "CL", chilena: "CL", chileno: "CL", "estados unidos": "US", americana: "US", americano: "US", "norte-americana": "US", "norte-americano": "US", portugal: "PT", portuguesa: "PT", "português": "PT", portugues: "PT", "itália": "IT", italia: "IT", italiana: "IT", italiano: "IT", "alemanha": "DE", "alemã": "DE", "alemão": "DE", "frança": "FR", francesa: "FR", "francês": "FR", "espanha": "ES", espanhola: "ES", espanhol: "ES", "colômbia": "CO", colombiana: "CO", colombiano: "CO", peru: "PE", peruana: "PE", peruano: "PE", "bolívia": "BO", boliviana: "BO", boliviano: "BO", venezuela: "VE", venezuelana: "VE", venezuelano: "VE" };
export function countryCode(v: string | null | undefined): string | null {
  const t = (v ?? "").trim(); if (!t) return null;
  if (/^[A-Za-z]{2}$/.test(t)) return t.toUpperCase();
  return COUNTRIES[t.toLowerCase()] ?? null;
}
export const cepOf = (address: string | null | undefined) => address?.match(/\b(\d{5})-?(\d{3})\b/)?.slice(1, 3).join("") ?? null;
const houseNumber = (address: string) => address.replace(/\b\d{5}-?\d{3}\b/, "").match(/,\s*(?:n[ºo°.]?\s*)?(\d+[A-Za-z]?)/i)?.[1] ?? "S/N";

/**
 * Check-in moment as Brasília wall-clock time. The FNRH compares it with its own local clock, so a UTC value reads
 * as hours in the future ("Data de checkin não pode ser superior a data atual"). Kept one minute behind "now" to
 * absorb clock differences, without leaving the current local day.
 */
export function fnrhCheckInAt(ref: Date): string {
  const wall = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(d).replace(" ", "T");
  const now = wall(ref), earlier = wall(new Date(ref.getTime() - 60_000));
  return `${earlier.slice(0, 10) === now.slice(0, 10) ? earlier : `${now.slice(0, 10)}T00:00:00`}Z`;
}

/**
 * Builds the FNRH v2 /hospedagem/registrar body from linked occupants (all with check-in done).
 * The layout lives only here; problems are reported per guest so the panel can show what to fix.
 */
export function buildFnrhPayload(stay: Stay, guests: { is_primary: boolean; guest: Guest }[], ref: Date, places: Record<string, Place> = {}): { ok: true; payload: FnrhPayload } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  // The partner code is required and sent only for OTA stays; direct stays (Balcão / Site) never need it.
  const ota = isOtaReservation(stay), locator = ota ? otaLocator(stay) : null;
  if (ota && !locator) problems.push("Informe o Número da reserva OTA nos detalhes da reserva antes de enviar a FNRH. Se a reserva foi feita direto com a pousada, altere a origem para Balcão ou Site.");
  if (!guests.length) problems.push("Nenhum hóspede vinculado à reserva.");
  const titular = guests.find((x) => x.is_primary)?.guest ?? guests[0]?.guest;
  const titularDoc = titular?.document?.replace(/\W/g, "").toUpperCase() ?? "";
  const titularType = titular?.document_type?.toUpperCase().startsWith("PASS") ? "PASSAPORTE" : "CPF";
  let adults = 0, minors = 0;
  const motivo = purposeId(stay.travel_purpose || noteValue(stay.notes, "Motivo")), transporte = transportId(noteValue(stay.notes, "Transporte"));
  const checkIn = fnrhCheckInAt(ref);
  const checkedIn = stay.status === undefined || stay.status === "hospedado";
  const dados_hospede = guests.map(({ guest: g, is_primary }) => {
    const age = guestAge(g.birth_date, ref), faixa = ageGroup(age);
    const label = g.full_name?.trim() || "Hóspede sem nome";
    if (!g.full_name?.trim()) problems.push("Hóspede sem nome completo.");
    if (!g.birth_date || faixa === null) problems.push(`${label}: data de nascimento ausente.`);
    const nat = countryCode(g.nationality);
    if (!nat) problems.push(`${label}: nacionalidade "${g.nationality || "vazia"}" não reconhecida (use o país, ex.: Brasileira, Argentina ou a sigla AR).`);
    const doc = g.document?.replace(/\W/g, "").toUpperCase() ?? "";
    const docType = g.document_type?.toUpperCase().startsWith("PASS") ? "PASSAPORTE" : "CPF";
    const minor = age !== null && age < 18;
    if (minor) minors++; else adults++;
    if (!minor && !doc) problems.push(`${label}: CPF ou passaporte obrigatório para adultos.`);
    if (doc && docType === "CPF" && doc.length !== 11) problems.push(`${label}: CPF deve ter 11 dígitos.`);
    if (minor && !titularDoc) problems.push(`${label}: menor de idade exige documento do titular responsável.`);
    const detailedAddress = g.fnrh_data?.address;
    const residence = detailedAddress?.country ?? nat ?? "BR";
    const cep = cepOf(g.address), place = cep ? places[cep] : undefined;
    if (residence === "BR" && !minor && !place) problems.push(cep ? `${label}: CEP ${cep} não encontrado.` : `${label}: informe o CEP no endereço (ex.: "Rua X, 123, Bairro - 37000-000").`);
    const contato: Record<string, unknown> = { email: g.email?.trim() ?? "", telefone: g.phone?.replace(/\D/g, "") ?? "", PaisResidencia_id: residence };
    if (place && cep) Object.assign(contato, { cep, logradouro: detailedAddress?.street || place.logradouro || ((g.address ?? "").split(",")[0] ?? "").trim(), numero: detailedAddress?.number || houseNumber(g.address ?? ""), complemento: detailedAddress?.complement ?? "", bairro: detailedAddress?.district || place.bairro || "Centro", cidade_id: place.ibge, estado_id: place.uf });
    if (residence !== "BR" && detailedAddress) Object.assign(contato, { logradouro: detailedAddress.street, numero: detailedAddress.number, complemento: detailedAddress.complement, bairro: detailedAddress.district });
    return {
      is_principal: is_primary, situacao_hospede: checkedIn ? "CHECKIN_REALIZADO" : "PRECHECKIN_PENDENTE", check_in_em: checkedIn ? checkIn : "", check_out_em: "",
      dados_pessoais: {
        nome: label.toUpperCase(), nome_social: "", PaisNacionalidade_id: nat ?? "", genero_id: "NAOINFORMADO", GeneroDescricao: "", data_nascimento: g.birth_date ?? "",
        raca_id: "NAOINFORMAR", deficiencia_id: "NAOINFORMAR", tipo_deficiencia_id: "",
        documento_id: { numero_documento: doc, tipo_documento_id: doc ? docType : "" }, contato,
      },
      responsavel: minor ? { numero_documento: titularDoc, tipo_documento_id: titularType } : { numero_documento: "", tipo_documento_id: "" },
      dados_ficha: { motivo_viagem_id: motivo, meio_transporte_id: transporte },
    };
  });
  if (problems.length) return { ok: false, problems };
  return { ok: true, payload: { reserva: { numero_reserva: stay.id, numero_reserva_ota: locator ?? "", data_entrada: stay.check_in, data_saida: stay.check_out, quantidade_hospede_adulto: adults, quantidade_hospede_menor: minors, origem_reserva_id: ota ? "OTA" : "MEIOHOSPEDAGEM" }, dados_hospede } };
}

/** FNRH base URL (accepts the portal root or the full /FNRH_API/rest/v2 base). */
export const fnrhBase = (url: string) => { const u = (url.match(/https?:\/\/[^\s\[\]()<>"']+/)?.[0] ?? url.trim()).replace(/\/+$/, ""); return /\/FNRH_API\//i.test(u) ? u : `${u}/FNRH_API/rest/v2`; };

/** Turns an FNRH error body into a readable message for the panel. */
export function fnrhErrorMessage(status: number, body: unknown): string {
  const b = (body ?? {}) as Record<string, unknown>;
  const parts: string[] = [];
  for (const k of ["mensagem", "message", "internal_message", "erro", "detail"]) if (typeof b[k] === "string") parts.push(b[k] as string);
  for (const k of ["erros", "errors", "detalhes", "violacoes"]) if (Array.isArray(b[k])) for (const e of b[k] as unknown[]) parts.push(typeof e === "string" ? e : Object.values(e as object).filter((v) => typeof v === "string").join(": "));
  const msg = [...new Set(parts.filter(Boolean))].join(" | ") || (body && typeof body === "object" && Object.keys(b).length ? JSON.stringify(body) : "");
  const prefix = status === 401 ? "Usuário/Chave da FNRH inválidos." : status === 403 ? "Acesso negado pela FNRH." : `Recusado pela FNRH (HTTP ${status}).`;
  return `${prefix}${msg ? " " + msg : ""}`.slice(0, 1000);
}
