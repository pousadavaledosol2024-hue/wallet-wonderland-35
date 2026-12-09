import { describe, expect, it } from "vitest";
import { plural, stayHours, isUnnamedChannelStay, displayGuestName } from "@/lib/management";

const stay = (over: Record<string, unknown> = {}) => ({
  guest_name: "Reserva · Airbnb",
  guest_id: null,
  import_feed_id: "feed-airbnb",
  source: "iCal · Airbnb",
  status: "confirmada",
  ...over,
});

describe("lote 2 — plural, horários e reserva de canal sem nome", () => {
  it("plural usa o singular só para exatamente 1", () => {
    expect(plural(0, "reserva pendente", "reservas pendentes")).toBe("0 reservas pendentes");
    expect(plural(1, "reserva pendente", "reservas pendentes")).toBe("1 reserva pendente");
    expect(plural(2, "hóspede", "hóspedes")).toBe("2 hóspedes");
    expect(plural(1, "colaborador", "colaboradores")).toBe("1 colaborador");
  });

  it("stayHours lê checkin/checkout das configurações e ignora valores inválidos", () => {
    expect(stayHours({ checkin_time: "14:00", checkout_time: "11:00" })).toEqual({
      checkin: "14:00",
      checkout: "11:00",
    });
    expect(stayHours({ checkin_time: "14:00:00", checkout_time: "11:00" })).toEqual({
      checkin: "14:00",
      checkout: "11:00",
    });
    expect(stayHours({})).toEqual({ checkin: null, checkout: null });
    expect(stayHours(undefined)).toEqual({ checkin: null, checkout: null });
    expect(stayHours({ checkin_time: "14h", checkout_time: "" })).toEqual({
      checkin: null,
      checkout: null,
    });
  });

  it("reserva importada sem nome vira 'Reserva via Airbnb · sem nome informado'", () => {
    expect(isUnnamedChannelStay(stay())).toBe(true);
    expect(displayGuestName(stay())).toBe("Reserva via Airbnb · sem nome informado");
    expect(
      displayGuestName(stay({ guest_name: "Reserva · Booking.com", source: "iCal · Booking.com" })),
    ).toBe("Reserva via Booking.com · sem nome informado");
  });

  it("não rotula reservas com hóspede real, diretas ou bloqueios de canal", () => {
    expect(isUnnamedChannelStay(stay({ guest_name: "Maria Silva", guest_id: "g1" }))).toBe(false);
    expect(displayGuestName(stay({ guest_name: "Maria Silva", guest_id: "g1" }))).toBe(
      "Maria Silva",
    );
    expect(isUnnamedChannelStay(stay({ import_feed_id: null }))).toBe(false);
    expect(
      isUnnamedChannelStay(stay({ guest_name: "Bloqueio de canal · Airbnb", status: "bloqueio" })),
    ).toBe(false);
    expect(
      displayGuestName(stay({ guest_name: "João", guest_id: null, import_feed_id: null })),
    ).toBe("João");
  });
});
