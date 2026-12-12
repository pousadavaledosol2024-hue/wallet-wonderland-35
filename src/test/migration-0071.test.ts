import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Guarda de conteúdo da migration 0071 (push de pedidos do cardápio —
 * tabela push_subscriptions): o SQL não roda aqui — só é aplicado com
 * autorização expressa — então o teste trava as propriedades que a
 * revisão manual não pode garantir sozinha.
 */
const sql = readFileSync(
  join(process.cwd(), "drizzle/migrations/0071_push_subscriptions.sql"),
  "utf-8",
);

describe("Migration 0071 — assinaturas push de pedidos", () => {
  it("cria push_subscriptions com endpoint único e chaves da assinatura", () => {
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.push_subscriptions");
    expect(sql).toContain("endpoint TEXT NOT NULL UNIQUE");
    expect(sql).toContain("p256dh TEXT NOT NULL");
    expect(sql).toContain("auth TEXT NOT NULL");
    expect(sql).toContain("device_label TEXT");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("user_id = public.account_owner()");
    expect(sql).toContain("CREATE INDEX push_subscriptions_user_idx");
  });

  it("não guarda dado de hóspede nem chave privada VAPID", () => {
    const lower = sql.toLowerCase();
    expect(lower).not.toContain("customer");
    expect(lower).not.toContain("guest");
    expect(lower).not.toContain("vapid");
    expect(lower).not.toContain("private");
  });

  it("reexecuta o loop da policy restritiva AAL2 para cobrir a tabela nova", () => {
    expect(sql).toContain("AS RESTRICTIVE");
    expect(sql).toContain("require_aal2_when_enrolled");
    expect(sql).toContain("FROM pg_tables WHERE schemaname='public' AND rowsecurity");
  });
});
