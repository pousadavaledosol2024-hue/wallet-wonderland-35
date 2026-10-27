import { describe, expect, it } from "vitest";
import { isValidCnpj, fillPromo, normalizeDocument, selectAudience, type Guest } from "@/lib/guests";

const g = (id: string, birth: string | null, opt = true): Guest => ({ id, full_name: `Ana ${id}`, document: null, document_type: "cpf", birth_date: birth, nationality: "Brasileira", address: null, phone: "11999999999", email: null, rg: null, rg_issuer: null, marketing_opt_in: opt, notes: null   it("CNPJ válido passa na validação", () => expect(isValidCnpj("11.222.333/0001-81")).toBe(true));
  it("CNPJ com dígito errado é recusado", () => expect(isValidCnpj("11.222.333/0001-82")).toBe(false));
  it("empresa pagadora entra nos clientes recentes", () => expect(selectAudience([g("emp", null)], [{ guest_id: "x", company_id: "emp", check_in: "2026-09-01", check_out: "2026-09-03", status: "finalizada" }], "recentes", today, new Set()).map((x) => x.id)).toEqual(["emp"]));
});
const today = new Date("2026-10-26T12:00:00Z");

describe("clientes", () => {
  it("normaliza CPF com pontuação para 11 dígitos", () => expect(normalizeDocument("123.456.789-09")).toBe("12345678909"));
  it("aniversariantes do mês só inclui outubro", () => expect(selectAudience([g("a", "1990-10-03"), g("b", "1990-11-03")], [], "aniversariantes", today, new Set()).map((x) => x.id)).toEqual(["a"]));
  it("últimos 6 meses ignora estadia de 2025", () => expect(selectAudience([g("a", null), g("b", null)], [{ guest_id: "a", check_in: "2026-08-01", check_out: "2026-08-03", status: "finalizada" }, { guest_id: "b", check_in: "2025-01-01", check_out: "2025-01-03", status: "finalizada" }], "recentes", today, new Set()).map((x) => x.id)).toEqual(["a"]));
  it("promoção exclui quem não autorizou", () => expect(selectAudience([g("a", null, false)], [], "todos", today, new Set()).length).toBe(0));
  it("substitui [Nome do Cliente] pelo primeiro nome", () => expect(fillPromo("Oi [Nome do Cliente]!", { full_name: "Maria Silva" })).toBe("Oi Maria!"));
  it("CNPJ válido passa na validação", () => expect(isValidCnpj("11.222.333/0001-81")).toBe(true));
  it("CNPJ com dígito errado é recusado", () => expect(isValidCnpj("11.222.333/0001-82")).toBe(false));
  it("empresa pagadora entra nos clientes recentes", () => expect(selectAudience([g("emp", null)], [{ guest_id: "x", company_id: "emp", check_in: "2026-09-01", check_out: "2026-09-03", status: "finalizada" }], "recentes", today, new Set()).map((x) => x.id)).toEqual(["emp"]));
});
