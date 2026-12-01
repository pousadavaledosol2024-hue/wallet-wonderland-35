import { describe, expect, it } from "vitest";
import { buildGuestDirectory, candidateMatches, lookupGuests, splitAddress, type DirectoryGuest, type DirectoryStay } from "@/lib/guest-autofill";

const guest = (id: string, full_name: string, document: string | null, extra: Partial<DirectoryGuest> = {}): DirectoryGuest => ({ id, full_name, document, birth_date: null, nationality: "Brasileira", address: null, phone: null, email: null, rg: null, rg_issuer: null, person_type: "pf", employer_id: null, ...extra });
const stay = (guest_id: string | null, check_in: string, extra: Partial<DirectoryStay> = {}): DirectoryStay => ({ guest_id, guest_name: "", guest_document: null, guest_phone: null, guest_email: null, company_id: null, check_in, status: "finalizada", ...extra });

const directory = buildGuestDirectory([
  guest("1", "José Antônio da Silva", "12345678909", { phone: "13999990000", email: "jose@ex.com", birth_date: "1980-05-02", address: "Rua A, 10 — CEP 11000-000", rg: "1234567", rg_issuer: "SSP/SP" }),
  guest("2", "Maria Souza", "98765432100"),
  guest("3", "Maria Souza Lima", null),
  guest("4", "Carlos Pereira", "11122233344", { employer_id: "c1" }),
  guest("c1", "Empresa XYZ Ltda", "11222333000181", { person_type: "pj" }),
], [{ guest_id: "2", created_at: "2026-10-01", fnrh_snapshot: { birth_date: "1990-01-01", fnrh_data: { address: { street: "Av. B", number: "5", complement: "", district: "Centro", city: "Santos", state: "SP", country: "BR", cep: "11010-000" } } } }],
[stay("1", "2026-09-01", { company_id: "c1" }), stay(null, "2025-01-10", { guest_name: "Antigo Hóspede", guest_document: "555.666.777-88", guest_phone: "1133334444" })],
[{ id: "c1", full_name: "Empresa XYZ Ltda", trade_name: "XYZ" }]);

describe("autopreenchimento de hóspedes", () => {
  it("CPF com pontos, traço e espaços preenche o cadastro certo", () => {
    const r = lookupGuests(directory, { name: "", document: " 123.456.789-09 " });
    expect(r.auto?.full_name).toBe("José Antônio da Silva");
    expect(r.auto).toMatchObject({ phone: "13999990000", email: "jose@ex.com", birth_date: "1980-05-02", address: "Rua A, 10", cep: "11000-000", rg: "1234567", companyId: "c1", companyName: "XYZ" });
  });
  it("nome completo sem acento e em minúsculas preenche quando é único", () => expect(lookupGuests(directory, { name: "jose antonio da silva", document: "" }).auto?.document).toBe("12345678909"));
  it("nomes parecidos mostram lista sem preencher sozinho", () => {
    const r = lookupGuests(directory, { name: "maria", document: "" });
    expect(r.auto).toBeNull();
    expect(r.list.map(c => c.full_name)).toEqual(["Maria Souza", "Maria Souza Lima"]);
  });
  it("nome exato não sobrescreve outro CPF já digitado", () => expect(lookupGuests(directory, { name: "Maria Souza", document: "00000000191" }).auto).toBeNull());
  it("sem resultado mantém a ficha manual", () => expect(lookupGuests(directory, { name: "Fulano Inexistente", document: "" })).toEqual({ auto: null, list: [] }));
  it("colaborador de empresa parceira traz a empresa vinculada", () => expect(lookupGuests(directory, { name: "", document: "111.222.333-44" }).auto).toMatchObject({ employee: true, companyId: "c1", companyName: "XYZ" }));
  it("empresa (CNPJ) não aparece como hóspede", () => expect(lookupGuests(directory, { name: "", document: "11.222.333/0001-81" }).auto).toBeNull());
  it("ficha FNRH anterior completa dados que faltam no cadastro", () => expect(lookupGuests(directory, { name: "", document: "987.654.321-00" }).auto).toMatchObject({ birth_date: "1990-01-01", address: "Av. B, 5 - Centro - Santos/SP", cep: "11010-000" }));
  it("reserva antiga sem cadastro também é encontrada pelo CPF", () => expect(lookupGuests(directory, { name: "", document: "55566677788" }).auto).toMatchObject({ full_name: "Antigo Hóspede", phone: "1133334444", guestId: null }));
  it("CPF parcial lista sugestões", () => expect(lookupGuests(directory, { name: "", document: "1234" }).list.map(c => c.full_name)).toEqual(["José Antônio da Silva"]));
  it("busca de vínculo ignora acentos e pontuação", () => {
    expect(candidateMatches({ full_name: "José Antônio", document: "12345678909" }, "JOSE ant")).toBe(true);
    expect(candidateMatches({ full_name: "José Antônio", document: "12345678909" }, "123.456")).toBe(true);
  });
  it("separa endereço e CEP salvos juntos", () => expect(splitAddress("Rua X, 1 — CEP 11000-000")).toEqual({ address: "Rua X, 1", cep: "11000-000" }));
});
