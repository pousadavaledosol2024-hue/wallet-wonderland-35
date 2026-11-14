import { describe, it, expect } from "vitest";
import { buildFnrhPayload, fnrhBase, countryCode } from "@/lib/fnrh";
const g = (o: object) => ({ id: "g", full_name: "Ana Silva", document: "123.456.789-09", document_type: "CPF", birth_date: "1990-01-01", nationality: "Brasileira", address: "Rua A, 45, Centro - 37000-000", phone: "(35) 99999-0000", email: null, rg: null, rg_issuer: null, marketing_opt_in: false, notes: null, ...o });
const stay = { id: "r", check_in: "2026-11-13", check_out: "2026-11-15" };
const ref = new Date(Date.UTC(2026, 10, 13, 15));
const places = { "37000000": { ibge: 3106200, uf: "MG", bairro: "Centro", logradouro: "Rua A" } };
describe("FNRH v2 /hospedagem/registrar", () => {
  it("monta titular e criança com responsável, check-in realizado", () => {
    const r = buildFnrhPayload(stay, [{ is_primary: true, guest: g({}) }, { is_primary: false, guest: g({ full_name: "Bia", document: null, birth_date: "2020-05-01", address: null }) }], ref, places);
    if (!r.ok) throw Error(r.problems.join());
    expect(r.payload.reserva).toMatchObject({ quantidade_hospede_adulto: 1, quantidade_hospede_menor: 1, origem_reserva_id: "MEIOHOSPEDAGEM" });
    const [a, c] = r.payload.dados_hospede as any[];
    expect(a.situacao_hospede).toBe("CHECKIN_REALIZADO");
    expect(a.dados_pessoais.documento_id).toEqual({ numero_documento: "12345678909", tipo_documento_id: "CPF" });
    expect(a.dados_pessoais.contato).toMatchObject({ cep: "37000000", numero: "45", cidade_id: 3106200, estado_id: "MG", telefone: "35999990000" });
    expect(c.responsavel).toEqual({ numero_documento: "12345678909", tipo_documento_id: "CPF" });
  });
  it("adulto sem documento bloqueia envio", () => { expect(buildFnrhPayload(stay, [{ is_primary: true, guest: g({ document: null }) }], ref, places).ok).toBe(false); });
  it("adulto brasileiro sem CEP bloqueia envio", () => { expect(buildFnrhPayload(stay, [{ is_primary: true, guest: g({ address: "Rua A, 45" }) }], ref, places).ok).toBe(false); });
  it("sem hóspedes bloqueia envio", () => { expect(buildFnrhPayload(stay, [], ref).ok).toBe(false); });
  it("URL do portal vira base da API de produção", () => {
    expect(fnrhBase("https://fnrh.turismo.serpro.gov.br")).toBe("https://fnrh.turismo.serpro.gov.br/FNRH_API/rest/v2");
    expect(fnrhBase("[https://fnrh.turismo.serpro.gov.br](https://fnrh.turismo.serpro.gov.br)")).toBe("https://fnrh.turismo.serpro.gov.br/FNRH_API/rest/v2");
    expect(countryCode("Argentina")).toBe("AR");
  });
});
