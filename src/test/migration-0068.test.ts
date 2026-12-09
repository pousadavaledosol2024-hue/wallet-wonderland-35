import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Guarda de conteúdo da migration 0068 (Financeiro completo v1 — contas
 * a pagar e a receber): o SQL não roda aqui — só é aplicado na publicação
 * pelo Lovable — então o teste trava as propriedades que a revisão manual
 * não pode garantir sozinha.
 */
const sql = readFileSync(
  join(process.cwd(), "drizzle/migrations/0068_financial_bills.sql"),
  "utf-8",
);

describe("Migration 0068 — contas a pagar e a receber", () => {
  it("cria financial_bills com RLS por usuário e UNIQUE em transaction_id", () => {
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.financial_bills");
    expect(sql).toContain("kind TEXT NOT NULL CHECK (kind IN ('pagar', 'receber'))");
    expect(sql).toContain("status TEXT NOT NULL DEFAULT 'a_vencer'");
    expect(sql).toContain("CONSTRAINT financial_bills_transaction_unique UNIQUE (transaction_id)");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("auth.uid() = user_id");
    expect(sql).toContain("financial_bills_user_due_date_idx");
  });

  it("reexecuta o loop da policy restritiva AAL2 para cobrir a tabela nova", () => {
    expect(sql).toContain("AS RESTRICTIVE");
    expect(sql).toContain("require_aal2_when_enrolled");
    expect(sql).toContain("FROM pg_tables WHERE schemaname='public' AND rowsecurity");
  });

  it("reverse_transaction aceita estorno de baixa de conta e a reabre", () => {
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.reverse_transaction");
    expect(sql).toContain(
      "SELECT * INTO _bill FROM public.financial_bills WHERE transaction_id=_transaction FOR UPDATE",
    );
    expect(sql).toContain(
      "AND _bill.id IS NULL THEN RAISE EXCEPTION 'Somente lançamentos conciliados podem ser estornados'",
    );
    expect(sql).toContain(
      "UPDATE public.financial_bills SET status='a_vencer', paid_at=NULL, paid_amount=NULL, transaction_id=NULL, payment_method=NULL",
    );
    // O resto do contrato da 0066 continua: trava, AAL2, motivo, sem duplo estorno.
    expect(sql).toContain("FOR UPDATE");
    expect(sql).toContain("Lançamento já estornado");
    expect(sql).toContain(
      "GRANT EXECUTE ON FUNCTION public.reverse_transaction(uuid,text) TO authenticated",
    );
  });
});
