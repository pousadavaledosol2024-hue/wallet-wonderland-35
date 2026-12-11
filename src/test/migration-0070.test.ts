import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Guarda de conteúdo da migration 0070 (Avaliações do Google — tabela
 * site_reviews): o SQL não roda aqui — só é aplicado na publicação
 * pelo Lovable — então o teste trava as propriedades que a revisão
 * manual não pode garantir sozinha.
 */
const sql = readFileSync(
  join(process.cwd(), "drizzle/migrations/0070_site_reviews.sql"),
  "utf-8",
);

describe("Migration 0070 — avaliações do Google no site público", () => {
  it("cria site_reviews com nota 1–5, fonte Google e visível por padrão", () => {
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.site_reviews");
    expect(sql).toContain("autor TEXT NOT NULL CHECK (length(btrim(autor)) BETWEEN 1 AND 120)");
    expect(sql).toContain("nota INT NOT NULL CHECK (nota BETWEEN 1 AND 5)");
    expect(sql).toContain("data DATE NOT NULL");
    expect(sql).toContain("texto TEXT NOT NULL CHECK (length(btrim(texto)) BETWEEN 1 AND 2000)");
    expect(sql).toContain("fonte TEXT NOT NULL DEFAULT 'Google'");
    expect(sql).toContain("ordem INT NOT NULL DEFAULT 0 CHECK (ordem >= 0)");
    expect(sql).toContain("visivel BOOLEAN NOT NULL DEFAULT true");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("user_id = public.account_owner()");
    expect(sql).toContain("CREATE INDEX site_reviews_user_visible_order_idx");
    expect(sql).toContain("ON public.site_reviews (user_id, visivel, ordem ASC, data DESC)");
  });

  it("não guarda e-mail nem telefone do autor", () => {
    expect(sql.toLowerCase()).not.toContain("email");
    expect(sql.toLowerCase()).not.toContain("phone");
    expect(sql.toLowerCase()).not.toContain("telefone");
  });

  it("reexecuta o loop da policy restritiva AAL2 para cobrir a tabela nova", () => {
    expect(sql).toContain("AS RESTRICTIVE");
    expect(sql).toContain("require_aal2_when_enrolled");
    expect(sql).toContain("FROM pg_tables WHERE schemaname='public' AND rowsecurity");
  });
});
