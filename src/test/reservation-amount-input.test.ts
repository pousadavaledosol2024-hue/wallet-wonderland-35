import { describe, expect, it } from "vitest";
import { parseReservationAmount } from "@/lib/reservation-amount";

describe("valor cobrado digitado na ficha da reserva", () => {
  it("aceita inteiro, vírgula e ponto", () => {
    expect(parseReservationAmount("145")).toBe(145);
    expect(parseReservationAmount("145,00")).toBe(145);
    expect(parseReservationAmount("145.5")).toBe(145.5);
    expect(parseReservationAmount("1.234,56")).toBe(1234.56);
  });
  it("recusa texto que não é valor", () => { expect(parseReservationAmount("abc")).toBeNull(); expect(parseReservationAmount("")).toBeNull(); });
});
