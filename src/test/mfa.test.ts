import { describe, it, expect } from "vitest";
import { findTotpFactor, needsMfaVerification } from "@/lib/mfa";

describe("Autenticação em dois fatores", () => {
  it("findTotpFactor encontra o fator TOTP verificado", () => {
    const factors = [
      { id: "f-phone", factor_type: "phone", status: "verified" },
      { id: "f-totp-unverified", factor_type: "totp", status: "unverified" },
      { id: "f-totp", factor_type: "totp", status: "verified" },
    ];
    expect(findTotpFactor(factors)?.id).toBe("f-totp");
  });
  it("findTotpFactor ignora telefone e TOTP não verificado", () => {
    expect(
      findTotpFactor([{ id: "f1", factor_type: "phone", status: "verified" }]),
    ).toBeUndefined();
    expect(
      findTotpFactor([{ id: "f2", factor_type: "totp", status: "unverified" }]),
    ).toBeUndefined();
    expect(findTotpFactor([])).toBeUndefined();
  });
  it("needsMfaVerification: só AAL1 com próximo nível AAL2 exige o código", () => {
    expect(needsMfaVerification({ currentLevel: "aal1", nextLevel: "aal1" })).toBe(false);
    expect(needsMfaVerification({ currentLevel: "aal1", nextLevel: "aal2" })).toBe(true);
    expect(needsMfaVerification({ currentLevel: "aal2", nextLevel: "aal2" })).toBe(false);
  });
});
