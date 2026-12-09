import { describe, expect, it } from "vitest";
import { checkFiscalAdjustment, emptyFiscalConfig, fiscalCanEdit, fiscalConfigSchema, fiscalDraftSchema, fiscalRecordSchema, nfseDescription } from "@/lib/nfse";
const draft = { customer_kind: "hospede" as const, name: "Teste Fiscal", document: "52998224725", address: "Rua de Teste, 10, Centro, 10000-000", email: "", description: "Hospedagem de teste", amount: 287.9, adjustment_reason: "" };
describe("NFS-e Mobile rules", () => {
 it("defaults to the supplied issuer CNPJ and service code", () => {
  expect(emptyFiscalConfig.cnpj).toBe("57263029000183"); expect(emptyFiscalConfig.service_code).toBe("09.01.01");
  expect(fiscalConfigSchema.parse(emptyFiscalConfig).cnpj).toBe("57263029000183");
 });
 it("allows CPF guests and CNPJ companies, rejecting invalid documents", () => {
  expect(fiscalDraftSchema.safeParse(draft).success).toBe(true);
  expect(fiscalDraftSchema.safeParse({...draft, customer_kind:"empresa", document:"57263029000183"}).success).toBe(true);
  expect(fiscalDraftSchema.safeParse({...draft, document:"11111111111"}).success).toBe(false);
 });
 it("requires the invoice number when recording Emitida, without inventing a protocol", () => {
  const input={id:"00000000-0000-4000-8000-000000000001",draft,status:"emitida",number:"",key:"",notes:"",guest_names:"Teste"};
  expect(fiscalRecordSchema.safeParse(input).success).toBe(false);
  expect(fiscalRecordSchema.safeParse({...input,number:"1234"}).success).toBe(true);
 });
 it("requires an explanation for Erro", () => {
  const input={id:"00000000-0000-4000-8000-000000000001",draft,status:"erro",number:"",key:"",notes:"",guest_names:"Teste"};
  expect(fiscalRecordSchema.safeParse(input).success).toBe(false);
  expect(fiscalRecordSchema.safeParse({...input,notes:"Portal indisponível"}).success).toBe(true);
 });
 it("keeps the fiscal amount independent and requires a reason for adjustment", () => {
  expect(checkFiscalAdjustment(draft,287.9).amount).toBe(287.9);
  expect(() => checkFiscalAdjustment({...draft,amount:300},287.9)).toThrow("motivo");
  expect(checkFiscalAdjustment({...draft,amount:300,adjustment_reason:"Ajuste fiscal"},287.9).amount).toBe(300);
  expect(draft.amount).toBe(287.9);
 });
 it("permits manual pending/issued/error edits but protects automatic processing/authorization", () => {
  expect(fiscalCanEdit("pendente")).toBe(true);expect(fiscalCanEdit("emitida")).toBe(true);expect(fiscalCanEdit("erro")).toBe(true);
  expect(fiscalCanEdit("processando")).toBe(false);expect(fiscalCanEdit("autorizada")).toBe(false);
 });
 it("writes the service description with the right plural (never \"(s)\")", () => {
  const stay = { check_in: "2026-12-17", check_out: "2026-12-18", breakfast: true, guests_count: 1 };
  expect(nfseDescription(stay, [], "hospede")).toContain("Hóspede: 1 hóspede / 1.");
  expect(nfseDescription({ ...stay, guests_count: 2 }, ["Ana", "Beto"], "hospede")).toContain("Hóspedes: Ana, Beto / 2.");
  expect(nfseDescription({ ...stay, guests_count: 2 }, [], "empresa")).toContain("para 2 colaboradores: 2 hóspedes.");
 });
});
