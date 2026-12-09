import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Guarda de conteúdo da migration 0066 (estorno com lock + AAL2): o SQL não
 * roda aqui — só é aplicado na publicação pelo Lovable — então o teste
 * trava as propriedades que a revisão manual não pode garantir sozinha.
 */
const sql = readFileSync(
  join(process.cwd(), "drizzle/migrations/0066_reverse_transaction_aal2.sql"),
  "utf-8",
);

describe("Migration 0066 — estorno com trava + AAL2", () => {
  it("reverse_transaction trava o original e rejeita duplo estorno", () => {
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.reverse_transaction");
    expect(sql).toContain("FOR UPDATE");
    expect(sql).toContain("Lançamento já estornado");
    expect(sql).toContain("Estorno — ");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.reverse_transaction(uuid,text) TO authenticated");
  });
  it("mfa_satisfied exige AAL2 só para quem tem 2FA verificado", () => {
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.mfa_satisfied()");
    expect(sql).toContain("auth.mfa_factors");
    expect(sql).toContain("status = 'verified'");
    expect(sql).toContain("SECURITY DEFINER");
  });
  it("policy restritiva AAL2 cobre as tabelas com RLS sem tocar nas permissivas", () => {
    expect(sql).toContain("AS RESTRICTIVE");
    expect(sql).toContain("require_aal2_when_enrolled");
    expect(sql).toContain("rowsecurity");
    expect(sql).not.toContain("DROP POLICY IF EXISTS \"Users can");
  });
});
