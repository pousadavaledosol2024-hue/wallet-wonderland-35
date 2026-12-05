import { describe, expect, it } from "vitest";
import { guestSaveError, guestSaveFields, isValidCnpj, fillPromo, normalizeDocument, selectAudience, type Guest } from "@/lib/guests";

const g = (id: string, birth: string | null, opt = true): Guest => ({ id, full_name: `Ana ${id}`, document: null, document_type: "cpf", birth_date: birth, nationality: "Brasileira", address: null, phone: "11999999999", email: null, rg: null, rg_issuer: null, marketing_opt_in: opt, notes: null });
const today = new Date("2026-10-26T12:00:00Z");

describe("clientes", () => {
  it("normaliza CPF com pontuação para 11 dígitos", () => expect(normalizeDocument("123.456.789-09")).toBe("12345678909"));
  it("aniversariantes do mês só inclui outubro", () => expect(selectAudience([g("a", "1990-10-03"), g("b", "1990-11-03")], [], "aniversariantes", today, new Set()).map((x) => x.id)).toEqual(["a"]));
  it("últimos 6 meses ignora estadia de 2025", () => expect(selectAudience([g("a", null), g("b", null)], [{ guest_id: "a", check_in: "2026-08-01", check_out: "2026-08-03", status: "finalizada" }, { guest_id: "b", check_in: "2025-01-01", check_out: "2025-01-03", status: "finalizada" }], "recentes", today, new Set()).map((x) => x.id)).toEqual(["a"]));
  it("promoção exclui quem não autorizou", () => expect(selectAudience([g("a", null, false)], [], "todos", today, new Set()).length).toBe(0));
  it("substitui [Nome do Cliente] pelo primeiro nome", () => expect(fillPromo("Oi [Nome do Cliente]!", { full_name: "Maria Silva" })).toBe("Oi Maria!"));
  it("normaliza CNPJ com pontuação para 14 dígitos", () => expect(normalizeDocument("11.222.333/0001-81")).toBe("11222333000181"));
  it("CNPJ válido passa na validação", () => expect(isValidCnpj("11.222.333/0001-81")).toBe(true));
  it("CNPJ com dígito errado é recusado", () => expect(isValidCnpj("11.222.333/0001-82")).toBe(false));
  it("empresa pagadora entra nos clientes recentes", () => expect(selectAudience([g("emp", null)], [{ guest_id: "x", company_id: "emp", check_in: "2026-09-01", check_out: "2026-09-03", status: "finalizada" }], "recentes", today, new Set()).map((x) => x.id)).toEqual(["emp"]));
});

describe("salvar ficha do cliente", () => {
  const stored = { id: "g1", user_id: "u", full_name: " Ana Souza ", document: "123.456.789-09", document_type: "cpf", birth_date: "1990-05-10", nationality: "Argentina", address: "", phone: "13 99199-9253", email: " ANA@Mail.com ", rg: "12.345", rg_issuer: "", marketing_opt_in: true, notes: "", person_type: "pf", trade_name: "", state_registration: "", contact_name: "", employer_id: "", signup_token: "t", created_at: "x", updated_at: "y", discount_percent: 0, partner_status: "ativa" };
  it("envia só os campos da ficha, sem vínculos, ids ou datas do registro", () => {
    const f = guestSaveFields(stored) as Record<string, unknown>;
    for (const k of ["id", "user_id", "employer_id", "signup_token", "created_at", "updated_at", "discount_percent", "partner_status"]) expect(f).not.toHaveProperty(k);
  });
  it("grava campos opcionais vazios como nulos e mantém nascimento, nacionalidade e documento", () => {
    expect(guestSaveFields(stored)).toMatchObject({ full_name: "Ana Souza", document: "12345678909", birth_date: "1990-05-10", nationality: "Argentina", address: null, rg: "12.345", rg_issuer: null, email: "ana@mail.com", notes: null, marketing_opt_in: true });
  });
  it("nascimento vazio vira nulo e nacionalidade vazia volta ao padrão", () => expect(guestSaveFields({ ...stored, birth_date: "", nationality: " " })).toMatchObject({ birth_date: null, nationality: "Brasileira" }));
  it("empresa usa um tipo de documento aceito pelo banco e não guarda dados de pessoa física", () => expect(guestSaveFields({ ...stored, person_type: "pj", document_type: "cnpj", state_registration: "isento" })).toMatchObject({ document_type: "outro", birth_date: null, rg: null, state_registration: "ISENTO" }));
  it("mostra o detalhe técnico do erro real", () => expect(guestSaveError({ code: "22P02", message: "invalid input syntax for type uuid" })).toContain("invalid input syntax for type uuid"));
  it("documento repetido tem mensagem própria", () => expect(guestSaveError({ code: "23505", message: "dup" })).toBe("Já existe um cliente com este documento."));
});
