import { describe, it, expect } from "vitest";
import { mergePrecheckinSnapshot, type PrecheckinFields } from "@/lib/precheckin.functions";

/**
 * Regressão da ficha FNRH duplicada: no primeiro envio do pré-check-in os
 * dados completos iam só para o cadastro (Clientes) e a ficha da reserva
 * ficava com um esqueleto de nulos, porque savePrecheckin escrevia em UM
 * lugar só e o trigger montava birth_date/address/rg nulos no snapshot.
 * Na leitura o ocupante é {...guest, ...fnrh_snapshot}, então os nulos
 * escondiam o cadastro completo.
 */
const fields: PrecheckinFields = {
  full_name: "Ana Teste",
  document: "52998224725",
  document_type: "cpf",
  birth_date: "1990-05-10",
  nationality: "Brasileira",
  address: "Rua Teste, 123, Centro - 37000-000",
  phone: "35999990000",
  email: "ana@example.com",
  rg: "MG123456",
  rg_issuer: "SSP/MG",
};

const guestCompleto = { ...fields, id: "g", marketing_opt_in: false, notes: null };

/** Esqueleto que o trigger antigo gerava no primeiro envio anônimo. */
const legacySkeleton = {
  document_type: "cpf",
  birth_date: null,
  nationality: "Brasileira",
  address: null,
  rg: null,
  rg_issuer: null,
  full_name: "Ana Teste",
  document: "52998224725",
  phone: "35999990000",
  email: "ana@example.com",
};

describe("ficha FNRH duplicada — pré-check-in grava nos dois lugares", () => {
  it("primeiro envio (sem snapshot) gera snapshot com os campos enviados", () => {
    const snap = mergePrecheckinSnapshot(null, fields);
    expect(snap["birth_date"]).toBe("1990-05-10");
    expect(snap["address"]).toBe("Rua Teste, 123, Centro - 37000-000");
    expect(snap["rg"]).toBe("MG123456");
    expect(snap["full_name"]).toBe("Ana Teste");
    expect(snap["document"]).toBe("52998224725");
  });

  it("reenvio cura o esqueleto legado: os nulos somem e o detalhe fica completo", () => {
    const snap = mergePrecheckinSnapshot(legacySkeleton, fields);
    expect(snap["birth_date"]).toBe("1990-05-10");
    expect(snap["address"]).toBe("Rua Teste, 123, Centro - 37000-000");
    expect(snap["rg"]).toBe("MG123456");
    expect(snap["rg_issuer"]).toBe("SSP/MG");
    // A montagem que o detalhe da reserva e a transmissão usam.
    const merged = { ...guestCompleto, ...snap };
    expect(merged.birth_date).toBe("1990-05-10");
    expect(merged.address).toBe("Rua Teste, 123, Centro - 37000-000");
    expect(merged.rg).toBe("MG123456");
  });

  it("preserva fnrh_data (previous/next) do snapshot anterior", () => {
    const prior = {
      ...legacySkeleton,
      fnrh_data: {
        previous: { city: "São Paulo", state: "SP", country: "BR" },
        next: { city: "Rio", state: "RJ", country: "BR" },
        address: { cep: "37000000" },
      },
    };
    const snap = mergePrecheckinSnapshot(prior, fields);
    expect(snap["fnrh_data"]).toEqual({
      previous: { city: "São Paulo", state: "SP", country: "BR" },
      next: { city: "Rio", state: "RJ", country: "BR" },
    });
  });

  it("snapshot só com a identidade enviada não esconde o cadastro completo", () => {
    // É o que o trigger sync_reservation_primary_guest passa a gerar no
    // primeiro envio: só nome, documento, telefone e e-mail. As demais
    // chaves vêm do cadastro — e nunca mais entram nulas no snapshot.
    const triggerSnapshot = {
      full_name: "Ana Teste",
      document: "52998224725",
      phone: "35999990000",
      email: "ana@example.com",
    };
    const merged = { ...guestCompleto, ...triggerSnapshot };
    expect(merged.birth_date).toBe("1990-05-10");
    expect(merged.address).toBe("Rua Teste, 123, Centro - 37000-000");
    expect(merged.rg).toBe("MG123456");
    expect(merged.nationality).toBe("Brasileira");
    // O formato antigo, com as chaves nulas, escondia tudo isso:
    const mergedAntigo = { ...guestCompleto, ...legacySkeleton };
    expect(mergedAntigo.birth_date).toBeNull();
    expect(mergedAntigo.address).toBeNull();
    expect(mergedAntigo.rg).toBeNull();
  });
});
