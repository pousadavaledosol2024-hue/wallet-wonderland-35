import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Guarda de conteúdo da migration 0069 (WhatsApp Etapa A — registro de
 * envios em whatsapp_outbox): o SQL não roda aqui — só é aplicado na
 * publicação pelo Lovable — então o teste trava as propriedades que a
 * revisão manual não pode garantir sozinha.
 */
const sql = readFileSync(
  join(process.cwd(), "drizzle/migrations/0069_whatsapp_outbox.sql"),
  "utf-8",
);

describe("Migration 0069 — registro de envios do WhatsApp", () => {
  it("cria whatsapp_outbox com RLS por conta e índice de idempotência", () => {
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.whatsapp_outbox");
    expect(sql).toContain("reservation_id UUID NOT NULL REFERENCES public.reservations(id)");
    expect(sql).toContain(
      "moment TEXT NOT NULL CHECK (moment IN ('boas_vindas', 'pagamento', 'instrucoes', 'checkin', 'satisfacao', 'checkout', 'agradecimento', 'aniversario', 'confirmacao'))",
    );
    expect(sql).toContain("channel TEXT NOT NULL DEFAULT 'wa_me_manual'");
    expect(sql).toContain("status TEXT NOT NULL DEFAULT 'preparado'");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("user_id = public.account_owner()");
    expect(sql).toContain("CREATE UNIQUE INDEX whatsapp_outbox_idempotency_idx");
    expect(sql).toContain("ON public.whatsapp_outbox (reservation_id, moment)");
    expect(sql).toContain("WHERE status IN ('preparado', 'enviado')");
    expect(sql).toContain("whatsapp_outbox_user_created_idx");
  });

  it("reexecuta o loop da policy restritiva AAL2 para cobrir a tabela nova", () => {
    expect(sql).toContain("AS RESTRICTIVE");
    expect(sql).toContain("require_aal2_when_enrolled");
    expect(sql).toContain("FROM pg_tables WHERE schemaname='public' AND rowsecurity");
  });
});
