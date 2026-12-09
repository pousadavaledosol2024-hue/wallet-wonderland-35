import { describe, expect, it } from "vitest";
import { plural, stayHours, isUnnamedChannelStay, displayGuestName } from "@/lib/management";
import { plural as pluralPure } from "@/lib/plural";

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

describe("lote 2 — plurais restantes usam o helper (nunca o padrão '(s)')", () => {
  it("o helper puro e o re-export de management são o mesmo plural", () => {
    expect(pluralPure).toBe(plural);
    expect(pluralPure(1, "hóspede", "hóspedes")).toBe("1 hóspede");
    expect(pluralPure(2, "hóspede", "hóspedes")).toBe("2 hóspedes");
  });

  it("mapa de quartos, detalhe e pré-check-in: hóspede", () => {
    expect(plural(0, "hóspede", "hóspedes")).toBe("0 hóspedes");
    expect(plural(1, "hóspede", "hóspedes")).toBe("1 hóspede");
    expect(plural(2, "hóspede", "hóspedes")).toBe("2 hóspedes");
  });

  it("composição da reserva (notas do balcão/check-in/site): adulto, criança e pets", () => {
    expect(plural(1, "adulto", "adultos")).toBe("1 adulto");
    expect(plural(0, "criança", "crianças")).toBe("0 crianças");
    expect(plural(2, "criança", "crianças")).toBe("2 crianças");
    expect(plural(1, "pequeno", "pequenos")).toBe("1 pequeno");
    expect(plural(2, "médio", "médios")).toBe("2 médios");
    expect(plural(1, "grande", "grandes")).toBe("1 grande");
  });

  it("clientes: estadia e cliente selecionado", () => {
    expect(plural(0, "estadia", "estadias")).toBe("0 estadias");
    expect(plural(1, "estadia", "estadias")).toBe("1 estadia");
    expect(plural(0, "cliente selecionado", "clientes selecionados")).toBe(
      "0 clientes selecionados",
    );
    expect(plural(1, "cliente selecionado", "clientes selecionados")).toBe("1 cliente selecionado");
    expect(plural(3, "cliente selecionado", "clientes selecionados")).toBe(
      "3 clientes selecionados",
    );
  });

  it("canais/iCal e hospedagem: bloqueio, removido e mantido", () => {
    expect(plural(1, "bloqueio", "bloqueios")).toBe("1 bloqueio");
    expect(plural(2, "bloqueio", "bloqueios")).toBe("2 bloqueios");
    expect(plural(1, "bloqueio removido", "bloqueios removidos")).toBe("1 bloqueio removido");
    expect(plural(2, "bloqueio removido", "bloqueios removidos")).toBe("2 bloqueios removidos");
    expect(plural(1, "mantido", "mantidos")).toBe("1 mantido");
    expect(plural(2, "mantido", "mantidos")).toBe("2 mantidos");
    expect(plural(1, "bloqueio selecionado", "bloqueios selecionados")).toBe(
      "1 bloqueio selecionado",
    );
    expect(plural(0, "bloqueio selecionado", "bloqueios selecionados")).toBe(
      "0 bloqueios selecionados",
    );
  });

  it("ocupação mensal e calendário: bloqueada, ocupado, livre, noite e diária", () => {
    expect(plural(1, "bloqueada", "bloqueadas")).toBe("1 bloqueada");
    expect(plural(7, "bloqueada", "bloqueadas")).toBe("7 bloqueadas");
    expect(plural(1, "ocupado", "ocupados")).toBe("1 ocupado");
    expect(plural(0, "livre", "livres")).toBe("0 livres");
    expect(plural(1, "livre", "livres")).toBe("1 livre");
    expect(plural(1, "noite", "noites")).toBe("1 noite");
    expect(plural(2, "noite", "noites")).toBe("2 noites");
    expect(plural(1, "diária", "diárias")).toBe("1 diária");
    expect(plural(3, "diária", "diárias")).toBe("3 diárias");
  });

  it("diagnóstico iCal e sincronização: calendário, evento e reserva externa", () => {
    expect(plural(1, "calendário sincronizado", "calendários sincronizados")).toBe(
      "1 calendário sincronizado",
    );
    expect(plural(2, "calendário sincronizado", "calendários sincronizados")).toBe(
      "2 calendários sincronizados",
    );
    expect(plural(1, "evento", "eventos")).toBe("1 evento");
    expect(plural(5, "evento", "eventos")).toBe("5 eventos");
    expect(plural(1, "reserva externa", "reservas externas")).toBe("1 reserva externa");
    expect(plural(2, "reserva externa", "reservas externas")).toBe("2 reservas externas");
  });
});
