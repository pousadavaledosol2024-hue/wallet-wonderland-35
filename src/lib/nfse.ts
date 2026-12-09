import { z } from "zod";
import { validCpf } from "@/lib/external-fnrh";
import { isValidCnpj } from "@/lib/guests";
import { plural } from "@/lib/plural";

export const NFSE_LABELS: Record<string, string> = { nao_emitida: "Não emitida", pendente: "Pendente", emitida: "Emitida", processando: "Processando", autorizada: "Emitida / Autorizada", erro: "Erro na emissão" };
export const NFSE_UNCONFIGURED = "Emissão não enviada: o emissor e o contrato da API ainda precisam ser configurados e validados. Check-out e caixa continuam disponíveis.";
const doc = z.string().transform((v) => v.replace(/\D/g, ""));
export const fiscalConfigSchema = z.object({
 cnpj: doc.refine((v) => !v || isValidCnpj(v), "CNPJ inválido."), legal_name: z.string().trim().max(200), municipal_registration: z.string().trim().max(60), tax_regime: z.string().trim().max(100), service_code: z.string().trim().max(60), environment: z.enum(["homologacao", "producao"]), issuer: z.string().trim().max(120),
 endpoint: z.string().trim().max(500).refine((v) => { if (!v) return true; try { const u = new URL(v); return u.protocol === "https:" && !u.username && !u.password && !u.search && !u.hash; } catch { return false; } }, "Use um endereço HTTPS sem chave, senha ou parâmetros de acesso."),
});
export type FiscalConfig = z.infer<typeof fiscalConfigSchema>;
export const emptyFiscalConfig: FiscalConfig = { cnpj: "57263029000183", legal_name: "", municipal_registration: "", tax_regime: "", service_code: "09.01.01", environment: "homologacao", issuer: "NFS-e Mobile — Portal Nacional", endpoint: "" };
export const fiscalDraftSchema = z.object({
 customer_kind: z.enum(["hospede", "empresa"]), name: z.string().trim().min(2, "Informe o nome/razão social do tomador.").max(200), document: doc, address: z.string().trim().min(5, "Informe o endereço completo do tomador.").max(1000), email: z.union([z.literal(""), z.string().trim().email("E-mail inválido.").max(200)]), description: z.string().trim().min(5, "Informe a descrição do serviço.").max(3000), amount: z.number().finite().positive("Informe um valor maior que zero.").max(1000000), adjustment_reason: z.string().trim().max(500),
}).superRefine((v, ctx) => { if (!(v.customer_kind === "hospede" ? validCpf(v.document) : isValidCnpj(v.document))) ctx.addIssue({ code: "custom", path: ["document"], message: v.customer_kind === "hospede" ? "CPF inválido." : "CNPJ inválido." }); });
export type FiscalDraft = z.infer<typeof fiscalDraftSchema>;
/** Fiscal amounts are separate from the charged stay: adjusting a draft never creates payment or overwrites reservation totals. */
export function checkFiscalAdjustment(draft: FiscalDraft, storedTotal: number) {
 if (Math.round(draft.amount * 100) !== Math.round(storedTotal * 100) && draft.adjustment_reason.trim().length < 5) throw Error("Informe o motivo do ajuste do valor da nota.");
 return { ...draft, amount: Math.round(draft.amount * 100) / 100 };
}
export function fiscalCanEdit(status: string | null | undefined) { return !["processando", "autorizada"].includes(status ?? ""); }

/** Manual entry is explicitly separate from an API-authorized document. */
export const fiscalRecordSchema = z.object({ id: z.string().uuid(), draft: fiscalDraftSchema, status: z.enum(["nao_emitida", "pendente", "emitida", "erro"]), number: z.string().trim().max(120), key: z.string().trim().max(200), notes: z.string().trim().max(3000), guest_names: z.string().max(2000) }).superRefine((v, ctx) => {
 if (v.status === "emitida" && !v.number) ctx.addIssue({ code: "custom", message: "Informe o número da nota emitida no Portal Nacional." });
 if (v.status === "erro" && v.notes.length < 5) ctx.addIssue({ code: "custom", message: "Descreva o erro nas observações." });
});
export function nfseDescription(stay: { check_in: string; check_out: string; breakfast: boolean; guests_count: number }, names: string[], kind: "hospede" | "empresa") {
 const date = (d: string) => d.split("-").reverse().join("/");
 const people = names.filter(Boolean).join(", ") || plural(stay.guests_count, "hóspede", "hóspedes");
 if (kind === "empresa") return `Prestação de serviços de hospedagem na Pousada Vale do Sol referente ao período de ${date(stay.check_in)} a ${date(stay.check_out)}, para ${plural(stay.guests_count, "colaborador", "colaboradores")}: ${people}.`;
 return `Prestação de serviços de hospedagem (diárias ${stay.breakfast ? "com" : "sem"} café da manhã) na Pousada Vale do Sol. Período: ${date(stay.check_in)} a ${date(stay.check_out)}. ${plural(stay.guests_count, "Hóspede", "Hóspedes")}: ${people} / ${stay.guests_count}.`;
}
