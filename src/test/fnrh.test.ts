import { describe, it, expect } from "vitest";
import { buildFnrhPayload } from "@/lib/fnrh";
const g = (o: object) => ({ id: "g", full_name: "Ana Silva", document: "123.456.789-09", document_type: "CPF", birth_date: "1990-01-01", nationality: "Brasileira", address: null, phone: null, email: null, rg: null, rg_issuer: null, marketing_opt_in: false, notes: null, ...o });
const stay = { id: "r", check_in: "2026-11-13", check_out: "2026-11-15" };
const ref = new Date(2026, 10, 13);
describe("FNRH", () => {
  it("inclui adultos e crianças", () => {
    const r = buildFnrhPayload(stay, [{ is_primary: true, guest: g({}) }, { is_primary: false, guest: g({ full_name: "Bia", document: null, birth_date: "2020-05-01" }) }], ref);
    expect(r.ok && r.payload.hospedes.map(h => h.faixa)).toEqual(["Adulto", "Criança"]);
    expect(r.ok && r.payload.hospedes[0]!.documento).toBe("12345678909");
  });
  it("adulto sem documento bloqueia envio", () => {
    expect(buildFnrhPayload(stay, [{ is_primary: true, guest: g({ document: null }) }], ref).ok).toBe(false);
  });
  it("sem hóspedes bloqueia envio", () => { expect(buildFnrhPayload(stay, [], ref).ok).toBe(false); });
});
