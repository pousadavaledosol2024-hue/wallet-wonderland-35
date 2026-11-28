import { z } from "zod";
import { validCpf } from "@/lib/external-fnrh";
import { isValidCnpj } from "@/lib/guests";

export const NFSE_LABELS: Record<string, string> = { nao_emitida: "Não emitida", processando: "Processando", autorizada: "Emitida / Autorizada", erro: "Erro na emissão" };
export const NFSE_UNCONFIGURED = "Emissão não enviada: o emissor e o contrato da API ainda precisam ser configurados e validados. Check-out e caixa continuam disponíveis.";
const doc = z.string().transform((v) => v.replace(/\D/g, ""));
export const fiscalConfigSchema = z.object({
 cnpj: doc.refine((v) => !v || isValidCnpj(v), "CNPJ inválido."), legal_name: z.string().trim().max(200), municipal_registration: z.string().trim().max(60), tax_regime: z.string().trim().max(100), service_code: z.string().trim().max(60), environment: z.enum(["homologacao", "producao"]), issuer: z.string().trim().max(120),
 endpoint: z.string().trim().max(500).refine((v) => { if (!v) return true; try { const u = new URL(v); return u.protocol === "https:" && !u.username && !u.password && !u.search && !u.hash; } catch { return false; } }, "Use um endereço HTTPS sem chave, senha ou parâmetros de acesso."),
});
export type FiscalConfig = z.infer<typeof fiscalConfigSchema>;
export const emptyFiscalConfig: FiscalConfig = { cnpj: "", legal_name: "", municipal_registration: "", tax_regime: "", service_code: "", environment: "homologacao", issuer: "", endpoint: "" };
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
