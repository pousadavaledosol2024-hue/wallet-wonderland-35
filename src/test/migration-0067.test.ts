import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Guarda de conteúdo da migration 0067 (ficha FNRH duplicada): o SQL não
 * roda aqui — só é aplicado na publicação pelo Lovable — então o teste
 * trava as propriedades que a revisão manual não pode garantir sozinha.
 */
const sql = readFileSync(
  join(process.cwd(), "drizzle/migrations/0067_fnrh_duplicada.sql"),
  "utf-8",
);

describe("Migration 0067 — ficha FNRH duplicada", () => {
  it("sync_reservation_primary_guest não constrói mais o esqueleto com nulos", () => {
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.sync_reservation_primary_guest()");
    expect(sql).toContain(
      "jsonb_build_object('full_name',NEW.guest_name,'document',public.normalize_guest_document(NEW.guest_document),'phone',NEW.guest_phone,'email',NEW.guest_email)",
    );
    expect(sql).not.toContain("'birth_date',NULL");
    expect(sql).not.toContain("'address',NULL");
    expect(sql).not.toContain("'rg',NULL");
    expect(sql).not.toContain("'rg_issuer',NULL");
  });

  it("link_reservation_guest casa pelo guest_id já vinculado antes de inserir", () => {
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.link_reservation_guest()");
    expect(sql).toContain(
      "SELECT * INTO _g FROM public.guests WHERE id=NEW.guest_id AND user_id=NEW.user_id AND person_type='pf'",
    );
    expect(sql).toContain("IS DISTINCT FROM _doc");
    // Não adota o documento novo quando outro cadastro já o possui.
    expect(sql).toContain("AND id<>_g.id");
  });

  it("FNRH externa dedup por e-mail + nome quando não há documento", () => {
    expect(sql).toContain("apply_external_fnrh");
    expect(sql).toContain(
      "public.external_fnrh_name(full_name)=public.external_fnrh_name(p->>''full_name'')",
    );
    expect(sql).toContain("Regra de dedup por documento da FNRH externa não encontrada");
  });
});
