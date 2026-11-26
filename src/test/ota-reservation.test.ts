import { describe, expect, it } from "vitest";
import { locatorFromNotes, otaLocator, isOtaReservation } from "@/lib/ota-reservation";

describe("Número da reserva OTA", () => {
  it("usa o campo editável antes de qualquer número nas observações", () => {
    expect(otaLocator({ ota_locator: "  BOOK-123  ", notes: "numero_reserva_OTA: BOOK-OLD" })).toBe("BOOK-123");
  });
  it.each(["numero_reserva_OTA: 9876543210", "Número da reserva no parceiro (OTA): 9876543210", "Localizador Booking.com: 9876543210", "Código da reserva Airbnb: 9876543210", "Localizador: 9876543210"])("extrai o número identificado em %s", notes => {
    expect(locatorFromNotes(notes)).toBe("9876543210");
  });
  it("preserva localizadores alfanuméricos e usa a última informação rotulada", () => {
    expect(locatorFromNotes("Localizador: OLD\nnumero_reserva_OTA: HMABC-123")).toBe("HMABC-123");
  });
  it("não transforma CPF, valores ou datas em localizador", () => {
    expect(locatorFromNotes("CPF: 52998224725\nValor líquido: 287,90\nEntrada: 2026-11-25")).toBeNull();
  });
  it("identifica OTA pela origem ou localizador, sem usar dados pessoais", () => {
    expect(isOtaReservation({ source: "Booking.com" })).toBe(true);
    expect(isOtaReservation({ source: "Balcão" })).toBe(false);
  });
});
import { reservationOrigin, isOtaReservation as isOta } from "@/lib/ota-reservation";
import { buildFnrhPayload as build } from "@/lib/fnrh";
import { suggestedStayTotal } from "@/lib/reservation-amount";
import type { Guest as G } from "@/lib/guests";

describe("origem da reserva", () => {
  it.each([["Balcão", "balcao"], ["Direto", "balcao"], ["Site público", "site"], ["Booking.com", "ota"], ["Airbnb", "ota"]] as const)("%s é inferida como %s", (source, kind) => expect(reservationOrigin({ source })).toBe(kind));
  it("reserva importada de canal é sempre OTA", () => expect(reservationOrigin({ source: "iCal · Booking.com", import_feed_id: "f", origin_kind: "balcao" })).toBe("ota"));
  it("a escolha explícita vale sobre o nome da origem", () => { expect(reservationOrigin({ source: "Doces melaré", origin_kind: "ota" })).toBe("ota"); expect(reservationOrigin({ source: "Booking.com", origin_kind: "balcao" })).toBe("balcao"); });
  it("código escrito nas observações não transforma reserva direta em OTA", () => expect(isOta({ source: "Balcão", notes: "Localizador: 123456" })).toBe(false));
});

describe("FNRH e numero_reserva_OTA", () => {
  const guest = { full_name: "Ana Teste", birth_date: "1990-01-01", nationality: "Brasileira", document: "52998224725", document_type: "cpf", address: "Rua A, 10 - 37000-000", email: "a@example.com", phone: "35999990000" } as unknown as G;
  const stay = { id: "r1", check_in: "2026-12-10", check_out: "2026-12-12", status: "hospedado" };
  const places = { "37000000": { ibge: 3100000, uf: "MG", bairro: "Centro", logradouro: "Rua A" } };
  const send = (extra: object) => build({ ...stay, ...extra }, [{ is_primary: true, guest }], new Date("2026-12-10T15:00:00Z"), places);
  it.each(["Balcão", "Site público", "Doces melaré"])("reserva direta (%s) é enviada sem exigir o código", source => {
    const r = send({ source, notes: "Localizador: 999" });
    if (!r.ok) throw Error(r.problems.join(" "));
    expect(r.payload.reserva).toMatchObject({ origem_reserva_id: "MEIOHOSPEDAGEM", numero_reserva_ota: "" });
  });
  it("reserva OTA sem código é barrada antes do envio", () => { const r = send({ source: "Booking.com" }); expect(r.ok).toBe(false); });
  it("reserva OTA com código envia origem OTA e o número", () => {
    const r = send({ source: "Doces melaré", origin_kind: "ota", ota_locator: "ABC-1" });
    if (!r.ok) throw Error(r.problems.join(" "));
    expect(r.payload.reserva).toMatchObject({ origem_reserva_id: "OTA", numero_reserva_ota: "ABC-1" });
  });
});

describe("valor sugerido pelas tarifas", () => {
  const settings = { base_rate_with_breakfast: "135", base_rate_without_breakfast: "100", weekend_percent: "0", holiday_percent: "0" };
  it("usa a diária configurada da modalidade da reserva", () => {
    // 2026-12-08 → 2026-12-10: duas noites de terça e quarta.
    expect(suggestedStayTotal({ check_in: "2026-12-08", check_out: "2026-12-10", guests_count: 1, breakfast: true }, 145, settings)).toBe(270);
    expect(suggestedStayTotal({ check_in: "2026-12-08", check_out: "2026-12-10", guests_count: 1, breakfast: false }, 145, settings)).toBe(200);
  });
});
