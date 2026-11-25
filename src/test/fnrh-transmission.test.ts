import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { submitFnrh } from "@/lib/fnrh.server";

const guest = { id: "g", full_name: "Cadastro anterior", document: "52998224725", document_type: "cpf", birth_date: "1990-01-01", nationality: "Brasileira", address: null, phone: "", email: "", rg: null, rg_issuer: null, marketing_opt_in: false, notes: null };
const snapshot = { full_name: "Titular FNRH Externo", document: "52998224725", document_type: "cpf", birth_date: "1990-01-01", nationality: "Brasileira", address: "Rua Teste, 42, Centro — 30130-010", phone: "35999990000", email: "fnrh-test@example.com", fnrh_data: { address: { cep: "30130-010", street: "Rua Teste", number: "42", district: "Centro", complement: "", city: "Belo Horizonte", state: "MG", country: "BR" }, previous: { city: "São Paulo", state: "SP", country: "BR" }, next: { city: "Rio de Janeiro", state: "RJ", country: "BR" } } };
function client(status = "hospedado", count = 2) {
  const updates: Record<string, unknown>[] = []; const logs: Record<string, unknown>[] = [];
  const stay = { id: "reservation-test", check_in: "2026-11-24", check_out: "2026-11-26", status, guests_count: count, source: "Booking.com", ota_locator: "BOOK-TEST", import_feed_id: "feed-test", travel_purpose: "NEGOCIOS", notes: "Transporte: AVIAO", fnrh_status: "pendente", fnrh_protocol: null };
  const links = [{ is_primary: true, guest, fnrh_snapshot: snapshot }, { is_primary: false, guest: { ...guest, id: "child" }, fnrh_snapshot: { ...snapshot, full_name: "Criança FNRH", document: null, birth_date: "2020-01-01" } }];
  const sb = { from: (table: string) => {
    const q = { select: () => q, eq: () => q, single: async () => ({ data: stay, error: null }), update: (values: Record<string, unknown>) => { updates.push(values); return q; }, insert: async (values: Record<string, unknown>) => { logs.push(values); return { error: null }; }, then: (resolve: (v: unknown) => void) => resolve({ data: table === "reservation_guests" ? links : null, error: null }) };
    return q;
  } } as unknown as SupabaseClient<Database>;
  return { sb, updates, logs, stay };
}
describe("envio oficial compartilhado — sem registros reais no governo", () => {
  beforeEach(() => { vi.stubEnv("FNRH_API_URL", "https://fnrh.turismo.serpro.gov.br"); vi.stubEnv("FNRH_USUARIO", "mock-user"); vi.stubEnv("FNRH_CHAVE", "mock-key"); vi.stubEnv("FNRH_CPF_SOLICITANTE", "52998224725"); });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
  function fetcher(response: unknown, status = 200) {
    const sent: Record<string, unknown>[] = [];
    const mock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("viacep")) return Response.json({ ibge: "3106200", uf: "MG", bairro: "Centro", logradouro: "Rua CEP" });
      sent.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return Response.json(response, { status });
    });
    vi.stubGlobal("fetch", mock); return { mock, sent };
  }
  it("check-in transmite snapshots do titular e criança e registra recibo retornado", async () => {
    const c = client(); const f = fetcher({ dados: { reserva: { reserva_id: "TEST-PROTOCOLO" } } });
    const result = await submitFnrh(c.sb, "account-test", "reservation-test", "checkin");
    expect(result).toEqual({ status: "enviado", message: null, protocol: "TEST-PROTOCOLO" });
    expect(f.sent[0]?.["reserva"]).toMatchObject({ origem_reserva_id: "OTA", numero_reserva_ota: "BOOK-TEST" });
    expect(f.sent[0]?.["dados_hospede"]).toMatchObject([{ dados_pessoais: { nome: "TITULAR FNRH EXTERNO" }, dados_ficha: { motivo_viagem_id: "NEGOCIOS", meio_transporte_id: "AVIAO" } }, { responsavel: { numero_documento: "52998224725", tipo_documento_id: "CPF" } }]);
    expect(c.updates[0]).toMatchObject({ fnrh_status: "enviado", fnrh_protocol: "TEST-PROTOCOLO" }); expect(c.logs[0]?.["trigger"]).toBe("checkin");
  });
  it("antes do check-in permanece pendente e não contata o governo", async () => { const c = client("confirmada"); const f = fetcher({}); expect((await submitFnrh(c.sb, "account-test", "reservation-test", "manual")).status).toBe("pendente"); expect(f.mock).not.toHaveBeenCalled(); });
  it("não envia quando falta a ficha de um hóspede", async () => { const c = client("hospedado", 3); const f = fetcher({}); const result = await submitFnrh(c.sb, "account-test", "reservation-test", "checkin"); expect(result.status).toBe("erro"); expect(result.message).toContain("2 de 3"); expect(f.sent).toHaveLength(0); });
  it("preserva o erro do governo no painel para correção e reenvio", async () => { vi.spyOn(console, "error").mockImplementation(() => {}); const c = client(); fetcher({ mensagem: "motivo_viagem_id inválido" }, 400); const result = await submitFnrh(c.sb, "account-test", "reservation-test", "manual"); expect(result.status).toBe("erro"); expect(result.message).toContain("motivo_viagem_id inválido"); expect(c.updates[0]?.["fnrh_status"]).toBe("erro"); });
  it("não fabrica protocolo quando a resposta de sucesso está vazia", async () => { const c = client(); fetcher({}); const result = await submitFnrh(c.sb, "account-test", "reservation-test", "checkin"); expect(result.status).toBe("erro"); expect(result.protocol).toBeNull(); });
  it("reenvia após corrigir localizador nas observações sem refazer check-in", async () => {
    const c = client(); c.stay.ota_locator = ""; c.stay.notes = "numero_reserva_OTA: BOOK-RECUPERADO";
    const f = fetcher({ dados: { reserva: { reserva_id: "PROTOCOLO-REENVIO" } } });
    const result = await submitFnrh(c.sb, "account-test", "reservation-test", "manual");
    expect(result.protocol).toBe("PROTOCOLO-REENVIO");
    expect(f.sent[0]?.["reserva"]).toMatchObject({ numero_reserva_ota: "BOOK-RECUPERADO" });
    expect(c.updates[0]).toEqual({ ota_locator: "BOOK-RECUPERADO" });
    expect(c.updates.every(update => !("status" in update))).toBe(true);
    expect(c.logs[0]?.["trigger"]).toBe("manual");
  });
  it("impede enviar OTA sem localizador e mostra a correção necessária", async () => {
    const c = client(); c.stay.ota_locator = ""; const f = fetcher({});
    const result = await submitFnrh(c.sb, "account-test", "reservation-test", "manual");
    expect(result.status).toBe("erro"); expect(result.message).toContain("Número da reserva no parceiro (OTA)"); expect(f.sent).toHaveLength(0);
  });
});