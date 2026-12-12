import { describe, expect, it } from "vitest";
import { money } from "@/lib/management";
import {
  torreActivity,
  torreGuestsInHouse,
  torreMonthlyRevenue,
  torreOccupancy,
  torreRoutines,
  torreTodayStays,
  type ManagementData,
} from "@/lib/torre-summary";

function room(overrides: Record<string, unknown> = {}) {
  return {
    id: "room-1",
    name: "Suíte privativa térrea",
    status: "disponivel",
    ...overrides,
  } as ManagementData["rooms"][number];
}

function reservation(overrides: Record<string, unknown> = {}) {
  return {
    id: "res-1",
    guest_name: "João Silva",
    guest_id: null,
    import_feed_id: null,
    source: "Direta",
    status: "confirmada",
    check_in: "2026-12-10",
    check_out: "2026-12-12",
    room_id: "room-1",
    guests_count: 2,
    fnrh_status: "pendente",
    created_at: "2026-12-09T10:00:00Z",
    total_amount: 290,
    paid_amount: 0,
    ...overrides,
  } as ManagementData["reservations"][number];
}

function transaction(overrides: Record<string, unknown> = {}) {
  return {
    id: "tx-1",
    type: "receita",
    category: "Hospedagem",
    description: "Pagamento da reserva — João",
    amount: 100,
    due_date: "2026-12-10",
    status: "pago",
    business_unit: "pousada",
    created_at: "2026-12-10T10:00:00Z",
    ...overrides,
  } as ManagementData["transactions"][number];
}

function data(overrides: Partial<ManagementData> = {}): ManagementData {
  return {
    rooms: [room(), room({ id: "room-2", name: "Suíte Privativa Família Pavimento Superior" })],
    reservations: [],
    transactions: [],
    orders: [],
    ingredients: [],
    registers: [],
    ...overrides,
  };
}

const HOURS = { checkin: "14:00", checkout: "11:00" };
const NOON = new Date("2026-12-10T15:00:00Z"); // 12:00 em Brasília

describe("torreOccupancy", () => {
  it("conta só quartos com status ocupado, como a Visão Geral", () => {
    expect(torreOccupancy([room(), room({ id: "room-2", status: "ocupado" })])).toEqual({
      occupied: 1,
      total: 2,
      percent: 50,
    });
    expect(
      torreOccupancy([room({ status: "limpeza" }), room({ id: "room-2", status: "manutencao" })]),
    ).toEqual({
      occupied: 0,
      total: 2,
      percent: 0,
    });
  });
  it("sem quartos, 0% sem dividir por zero", () => {
    expect(torreOccupancy([])).toEqual({ occupied: 0, total: 0, percent: 0 });
  });
});

describe("torreTodayStays", () => {
  it("separa entradas e saídas de hoje e ignora bloqueio e cancelada", () => {
    const d = data({
      reservations: [
        reservation({ id: "a", check_in: "2026-12-10", check_out: "2026-12-11" }),
        reservation({ id: "b", check_in: "2026-12-09", check_out: "2026-12-10" }),
        reservation({
          id: "c",
          check_in: "2026-12-10",
          check_out: "2026-12-10",
          status: "bloqueio",
        }),
        reservation({
          id: "d",
          check_in: "2026-12-10",
          check_out: "2026-12-11",
          status: "cancelada",
        }),
      ],
    });
    const { arrivals, departures } = torreTodayStays(d.reservations, "2026-12-10");
    expect(arrivals.map((r) => r.id)).toEqual(["a"]);
    expect(departures.map((r) => r.id)).toEqual(["b"]);
  });
});

describe("torreMonthlyRevenue", () => {
  it("soma só receita paga; pendente e despesa ficam fora, como a DRE", () => {
    expect(
      torreMonthlyRevenue([
        transaction({ amount: 300 }),
        transaction({ id: "tx-2", amount: 50, status: "pendente" }),
        transaction({ id: "tx-3", amount: 80, type: "despesa" }),
      ]),
    ).toBe(300);
  });
  it("mês sem receita paga é R$ 0,00, não erro", () => {
    expect(torreMonthlyRevenue([])).toBe(0);
  });
});

describe("torreGuestsInHouse", () => {
  it("conta estadias hospedadas cobrindo hoje e soma hóspedes", () => {
    const d = data({
      reservations: [
        reservation({
          id: "a",
          status: "hospedado",
          check_in: "2026-12-09",
          check_out: "2026-12-11",
          guests_count: 2,
        }),
        reservation({
          id: "b",
          status: "confirmada",
          check_in: "2026-12-10",
          check_out: "2026-12-12",
          guests_count: 3,
        }),
        reservation({
          id: "c",
          status: "hospedado",
          check_in: "2026-12-08",
          check_out: "2026-12-09",
          guests_count: 1,
        }),
      ],
    });
    expect(torreGuestsInHouse(d.reservations, "2026-12-10")).toEqual({ stays: 1, guests: 2 });
  });
});

describe("torreRoutines", () => {
  it("check-in pronto quando a entrada de hoje já está hospedada; check-out pronto quando a saída finalizou", () => {
    const d = data({
      reservations: [
        reservation({
          id: "a",
          status: "hospedado",
          check_in: "2026-12-10",
          check_out: "2026-12-12",
        }),
        reservation({
          id: "b",
          status: "finalizada",
          check_in: "2026-12-08",
          check_out: "2026-12-10",
        }),
      ],
    });
    const routines = torreRoutines(d, "2026-12-10", HOURS, NOON);
    expect(routines.find((r) => r.id === "checkin")?.done).toBe(true);
    expect(routines.find((r) => r.id === "checkout")?.done).toBe(true);
    expect(routines.find((r) => r.id === "resumo")?.done).toBe(true);
  });
  it("dia sem entradas ou saídas mostra o estado vazio honesto, sem inventar nomes", () => {
    const routines = torreRoutines(data(), "2026-12-10", HOURS, NOON);
    expect(routines.find((r) => r.id === "checkin")?.subtitle).toBe(
      "Nenhuma entrada prevista hoje",
    );
    expect(routines.find((r) => r.id === "checkout")?.subtitle).toBe("Nenhuma saída prevista hoje");
    expect(routines.some((r) => r.id === "caixa")).toBe(false);
    expect(routines.some((r) => r.id === "fnrh")).toBe(false);
  });
  it("caixa só aparece aberto; FNRH só aparece com ficha pendente ou com erro em estadia hospedada", () => {
    const d = data({
      registers: [{ id: "reg-1", status: "aberto" } as ManagementData["registers"][number]],
      reservations: [
        reservation({
          id: "a",
          status: "hospedado",
          check_in: "2026-12-09",
          check_out: "2026-12-11",
          fnrh_status: "erro",
        }),
        reservation({
          id: "b",
          status: "confirmada",
          check_in: "2026-12-10",
          check_out: "2026-12-12",
          fnrh_status: "pendente",
        }),
      ],
    });
    const routines = torreRoutines(d, "2026-12-10", HOURS, NOON);
    expect(routines.some((r) => r.id === "caixa")).toBe(true);
    expect(routines.find((r) => r.id === "fnrh")?.subtitle).toBe("1 hóspede com ficha pendente");
  });
  it("mascara nomes completos nas entradas e saídas e preserva rótulo de canal sem nome", () => {
    const d = data({
      reservations: [
        reservation({
          id: "arrival",
          guest_name: "Bernardo Piragine Ferroz",
          check_in: "2026-12-10",
          check_out: "2026-12-12",
        }),
        reservation({
          id: "departure",
          guest_name: "Flavia Misse",
          check_in: "2026-12-08",
          check_out: "2026-12-10",
        }),
        reservation({
          id: "ota",
          guest_name: "Reserva · Airbnb",
          guest_id: null,
          import_feed_id: "feed-1",
          source: "iCal · Airbnb",
          check_in: "2026-12-10",
          check_out: "2026-12-12",
        }),
      ],
    });
    const routines = torreRoutines(d, "2026-12-10", HOURS, NOON);
    expect(routines.find((r) => r.id === "checkin")?.subtitle).toBe(
      "2 entradas · Bernardo P. F., Reserva via Airbnb · sem nome informado",
    );
    expect(routines.find((r) => r.id === "checkout")?.subtitle).toBe("1 saída · Flavia M.");
    for (const routine of routines) {
      expect(`${routine.title} ${routine.subtitle}`).not.toMatch(/Piragine|Ferroz|Misse/);
    }
  });
  it("ignora cancelada nas entradas e saídas, batendo com o cartão Hoje na duplicata cancelada", () => {
    const d = data({
      reservations: [
        reservation({
          id: "arrival",
          guest_name: "Bernardo Piragine Ferroz",
          status: "confirmada",
          check_in: "2026-12-10",
          check_out: "2026-12-12",
        }),
        reservation({
          id: "arrival-cancelled",
          guest_name: "Bernardo Piragine Ferroz",
          status: "cancelada",
          check_in: "2026-12-10",
          check_out: "2026-12-12",
        }),
        reservation({
          id: "departure-a",
          guest_name: "Lucas Iost Zampieri",
          status: "hospedado",
          check_in: "2026-12-07",
          check_out: "2026-12-10",
        }),
        reservation({
          id: "departure-duplicate-cancelled",
          guest_name: "Lucas Iost Zampieri",
          status: "cancelada",
          check_in: "2026-12-07",
          check_out: "2026-12-10",
        }),
        reservation({
          id: "departure-b",
          guest_name: "Flavia Misse",
          status: "hospedado",
          check_in: "2026-12-08",
          check_out: "2026-12-10",
        }),
      ],
    });
    const routines = torreRoutines(d, "2026-12-10", HOURS, NOON);
    const today = torreTodayStays(d.reservations, "2026-12-10");
    expect(routines.find((r) => r.id === "checkin")?.subtitle).toBe(
      "1 entrada · Bernardo P. F.",
    );
    expect(routines.find((r) => r.id === "checkout")?.subtitle).toBe(
      "2 saídas · Lucas I. Z., Flavia M.",
    );
    expect(today.arrivals).toHaveLength(1);
    expect(today.departures).toHaveLength(2);
  });
  it("finalizada continua contando como saída concluída na rotina", () => {
    const d = data({
      reservations: [
        reservation({
          id: "done",
          guest_name: "Flavia Misse",
          status: "finalizada",
          check_in: "2026-12-08",
          check_out: "2026-12-10",
        }),
        reservation({
          id: "cancelled",
          guest_name: "Lucas Iost Zampieri",
          status: "cancelada",
          check_in: "2026-12-07",
          check_out: "2026-12-10",
        }),
      ],
    });
    const checkout = torreRoutines(d, "2026-12-10", HOURS, NOON).find(
      (r) => r.id === "checkout",
    );
    expect(checkout?.subtitle).toBe("1 saída · Flavia M.");
    expect(checkout?.done).toBe(true);
  });
  it("nunca cria rotina de campanha, silêncio ou outro item sem fonte", () => {
    const routines = torreRoutines(data(), "2026-12-10", HOURS, NOON);
    expect(routines.map((r) => r.id).sort()).toEqual(["checkin", "checkout", "resumo"]);
  });
});

describe("torreActivity", () => {
  it("ordena por criação (mais recente primeiro), limita a 5 e ignora bloqueio", () => {
    const d = data({
      reservations: [
        reservation({ id: "old", created_at: "2026-12-08T10:00:00Z" }),
        reservation({ id: "new", created_at: "2026-12-10T09:00:00Z", guest_name: "Maria Souza" }),
        reservation({ id: "blk", status: "bloqueio", created_at: "2026-12-10T11:00:00Z" }),
      ],
      transactions: [transaction({ id: "tx-9", created_at: "2026-12-10T08:00:00Z" })],
    });
    const items = torreActivity(d, 5);
    expect(items.map((i) => i.id)).toEqual(["res-new", "tx-tx-9", "res-old"]);
    expect(items[0].title).toBe("Reserva de Maria S. confirmada");
    expect(items[1].title).toContain(money.format(100));
  });

  it("mascara nome completo do hóspede no título e na descrição do lançamento", () => {
    const d = data({
      reservations: [
        reservation({
          id: "r1",
          status: "hospedado",
          guest_name: "Bernardo Piragine Ferroz",
          created_at: "2026-12-10T09:00:00Z",
        }),
      ],
      transactions: [
        transaction({
          id: "tx-1",
          description: "Pagamento da reserva — Bernardo Piragine Ferroz",
          created_at: "2026-12-10T10:00:00Z",
        }),
        transaction({
          id: "tx-2",
          description: "Pagamento da reserva — MAYCON ALVES CARDOSO",
          created_at: "2026-12-10T08:00:00Z",
        }),
      ],
    });
    const items = torreActivity(d, 5);
    const byId = Object.fromEntries(items.map((i) => [i.id, i]));
    expect(byId["res-r1"].title).toBe("Check-in de Bernardo P. F.");
    expect(byId["tx-tx-1"].subtitle).toBe("Pagamento da reserva — Bernardo P. F.");
    expect(byId["tx-tx-2"].subtitle).toBe("Pagamento da reserva — Maycon A. C.");
    for (const item of items) {
      expect(`${item.title} ${item.subtitle}`).not.toMatch(/Piragine|Ferroz|ALVES|CARDOSO/);
    }
  });

  it("mantém o rótulo de reserva de canal sem nome, sem mascarar", () => {
    const d = data({
      reservations: [
        reservation({
          id: "ota",
          guest_name: "Reserva · Airbnb",
          guest_id: null,
          import_feed_id: "feed-1",
          source: "iCal · Airbnb",
          status: "confirmada",
          created_at: "2026-12-10T09:00:00Z",
        }),
      ],
    });
    const items = torreActivity(d, 5);
    expect(items[0].title).toBe(
      "Reserva de Reserva via Airbnb · sem nome informado confirmada",
    );
  });
});
