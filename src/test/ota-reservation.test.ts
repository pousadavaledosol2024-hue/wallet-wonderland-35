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