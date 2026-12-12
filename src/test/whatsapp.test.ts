import { describe, expect, it } from "vitest";
import { money } from "@/lib/management";
import {
  WHATSAPP_MOMENTS,
  WHATSAPP_REVIEW_URL,
  buildWhatsAppValues,
  formatHourForMessage,
  isValidWhatsAppPhone,
  renderWhatsAppMessage,
  selectableWhatsAppStays,
  whatsappFirstName,
  whatsappMomentTemplate,
  whatsappOutboxKey,
  type WhatsAppMoment,
} from "@/lib/whatsapp";
import type { Reservation } from "@/lib/management";

function reservation(overrides: Record<string, unknown> = {}) {
  return {
    id: "res-1",
    guest_name: "João Silva",
    guest_id: "guest-1",
    import_feed_id: null,
    source: "Direta",
    status: "confirmada",
    check_in: "2026-12-24",
    check_out: "2026-12-26",
    room_id: "room-1",
    guests_count: 2,
    breakfast: true,
    total_amount: 1155,
    paid_amount: 0,
    guest_phone: "5513991999253",
    ...overrides,
  } as Reservation;
}

const SETTINGS = {
  pix_key: "57.263.029/0001-83",
  checkin_time: "14:00",
  checkout_time: "11:00",
  address: "Rodovia Régis Bittencourt, km 464, Pariquera-Açu/SP",
  whatsapp: "5513991999253",
};

describe("isValidWhatsAppPhone", () => {
  it("aceita com DDI e com formatação, e rejeita curto ou vazio", () => {
    expect(isValidWhatsAppPhone("5513991999253")).toBe(true);
    expect(isValidWhatsAppPhone("+55 (13) 99199-9253")).toBe(true);
    expect(isValidWhatsAppPhone("13991999253")).toBe(true);
    expect(isValidWhatsAppPhone("")).toBe(false);
    expect(isValidWhatsAppPhone(null)).toBe(false);
    expect(isValidWhatsAppPhone("12345")).toBe(false);
    expect(isValidWhatsAppPhone("551399199925345678")).toBe(false);
  });
});

describe("formatHourForMessage", () => {
  it("formata 14:00 como 14h e 14:30 como 14h30", () => {
    expect(formatHourForMessage("14:00")).toBe("14h");
    expect(formatHourForMessage("11:00")).toBe("11h");
    expect(formatHourForMessage("14:30")).toBe("14h30");
    expect(formatHourForMessage("")).toBe("");
    expect(formatHourForMessage("14")).toBe("");
    expect(formatHourForMessage(null)).toBe("");
  });
});

describe("buildWhatsAppValues", () => {
  it("preenche nome, quarto, datas, valor e links a partir da reserva", () => {
    const values = buildWhatsAppValues(reservation(), "Suíte privativa térrea", SETTINGS);
    expect(values.nome).toBe("João");
    expect(values.quarto).toBe("Suíte privativa térrea");
    expect(values.checkin).toBe("24/12/2026");
    expect(values.checkout).toBe("26/12/2026");
    expect(values.valor).toBe(money.format(1155));
    expect(values.checkin_time).toBe("14h");
    expect(values.checkout_time).toBe("11h");
    expect(values.cardapio_url).toBe("https://admin.pousadavaledosol2024.com.br/cardapio");
    expect(values.link_avaliacao).toBe(WHATSAPP_REVIEW_URL);
    expect(values.chave_pix).toBe("57.263.029/0001-83");
  });
  it("sem horário nas configurações, usa 14h/11h (horários confirmados da pousada)", () => {
    const values = buildWhatsAppValues(reservation(), "Suíte privativa térrea", {});
    expect(values.checkin_time).toBe("14h");
    expect(values.checkout_time).toBe("11h");
  });
  it("estadia sem nome informado não inventa nome: vira hóspede", () => {
    const unnamed = reservation({
      guest_name: "Reserva · Airbnb",
      guest_id: null,
      import_feed_id: "feed-1",
    });
    expect(whatsappFirstName(unnamed)).toBe("hóspede");
    expect(buildWhatsAppValues(unnamed, "Suíte privativa térrea", SETTINGS).nome).toBe("hóspede");
  });
});

describe("renderWhatsAppMessage", () => {
  it("renderiza os 9 momentos sem tag vazia e sem (s)", () => {
    const r = reservation();
    for (const moment of WHATSAPP_MOMENTS) {
      const rendered = renderWhatsAppMessage(moment, r, "Suíte privativa térrea", SETTINGS);
      expect(rendered.text).not.toMatch(/\{[a-z_]+\}/);
      expect(rendered.text).not.toContain("(s)");
    }
    // Só os momentos que citam o quarto trazem o nome dele; pagamento,
    // check-out, agradecimento e aniversário não citam o quarto.
    for (const moment of ["boas_vindas", "instrucoes", "checkin", "satisfacao", "confirmacao"] as WhatsAppMoment[]) {
      const rendered = renderWhatsAppMessage(moment, r, "Suíte privativa térrea", SETTINGS);
      expect(rendered.text).toContain("Suíte privativa térrea");
    }
  });
  it("boas-vindas traz o guia completo com o cardápio e agradecimento traz o link do Google", () => {
    const r = reservation();
    const welcome = renderWhatsAppMessage("boas_vindas", r, "Suíte privativa térrea", SETTINGS);
    expect(welcome.text).toContain("https://admin.pousadavaledosol2024.com.br/cardapio");
    expect(welcome.text).toContain("Lei do Silêncio");
    expect(welcome.text).toContain("19h às 22h");
    expect(welcome.text).toContain("Suíte privativa térrea");
    expect(welcome.text).toContain("24/12/2026");
    const thanks = renderWhatsAppMessage("agradecimento", r, "Suíte privativa térrea", SETTINGS);
    expect(thanks.text).toContain("https://g.page/r/CUyRM8EVjbA8EBE/review");
  });
  it("agradecimento só menciona família com mais de um hóspede", () => {
    const solo = renderWhatsAppMessage(
      "agradecimento",
      reservation({ guests_count: 1 }),
      "Suíte privativa térrea",
      SETTINGS,
    );
    expect(solo.text).toContain("Foi um prazer receber você aqui na Pousada Vale do Sol.");
    expect(solo.text).not.toContain("família");
    const family = renderWhatsAppMessage(
      "agradecimento",
      reservation({ guests_count: 3 }),
      "Suíte privativa térrea",
      SETTINGS,
    );
    expect(family.text).toContain(
      "Foi um prazer receber você e sua família aqui na Pousada Vale do Sol.",
    );
  });
  it("pagamento traz o valor da reserva", () => {
    const r = reservation({ total_amount: 1155 });
    const rendered = renderWhatsAppMessage("pagamento", r, "Suíte privativa térrea", SETTINGS);
    expect(rendered.text).toContain(money.format(1155));
  });
});

describe("variante de café (nunca mencionar café para quem está sem café)", () => {
  it("check-out com café menciona café; sem café não menciona", () => {
    const withBreakfast = renderWhatsAppMessage(
      "checkout",
      reservation({ breakfast: true }),
      "Suíte privativa térrea",
      SETTINGS,
    );
    expect(withBreakfast.key).toBe("checkout_com_cafe");
    expect(withBreakfast.text).toContain("café da manhã");
    const withoutBreakfast = renderWhatsAppMessage(
      "checkout",
      reservation({ breakfast: false }),
      "Suíte privativa térrea",
      SETTINGS,
    );
    expect(withoutBreakfast.key).toBe("checkout_sem_cafe");
    expect(withoutBreakfast.text).not.toContain("café");
    expect(withoutBreakfast.text).toContain("check-out, até as 11h");
  });
  it("check-in com café menciona café; sem café não menciona", () => {
    const withBreakfast = whatsappMomentTemplate("checkin", { breakfast: true });
    expect(withBreakfast.key).toBe("checkin_com_cafe");
    expect(withBreakfast.text).toContain("café da manhã");
    const withoutBreakfast = whatsappMomentTemplate("checkin", { breakfast: false });
    expect(withoutBreakfast.key).toBe("checkin_sem_cafe");
    expect(withoutBreakfast.text).not.toContain("café");
  });
  it("boas-vindas com café tem a linha do café; sem café não menciona café, mas mantém guia e cardápio", () => {
    const withBreakfast = renderWhatsAppMessage(
      "boas_vindas",
      reservation({ breakfast: true }),
      "Suíte privativa térrea",
      SETTINGS,
    );
    expect(withBreakfast.key).toBe("boas_vindas_com_cafe");
    expect(withBreakfast.text).toContain("Café da manhã: aproveite esse momento");
    expect(withBreakfast.text).toContain("https://admin.pousadavaledosol2024.com.br/cardapio");
    const withoutBreakfast = renderWhatsAppMessage(
      "boas_vindas",
      reservation({ breakfast: false }),
      "Suíte privativa térrea",
      SETTINGS,
    );
    expect(withoutBreakfast.key).toBe("boas_vindas_sem_cafe");
    expect(withoutBreakfast.text).not.toContain("café");
    expect(withoutBreakfast.text).not.toContain("Café");
    expect(withoutBreakfast.text).toContain("Lei do Silêncio");
    expect(withoutBreakfast.text).toContain("https://admin.pousadavaledosol2024.com.br/cardapio");
    expect(withoutBreakfast.text).toContain("Pet Friendly");
  });
  it("os demais momentos não dependem do café", () => {
    for (const moment of ["pagamento", "instrucoes", "satisfacao", "agradecimento", "aniversario", "confirmacao"] as WhatsAppMoment[]) {
      expect(whatsappMomentTemplate(moment, { breakfast: false }).key).toBe(moment);
    }
  });
});

describe("whatsappOutboxKey", () => {
  it("é estável por reserva + momento", () => {
    expect(whatsappOutboxKey("res-1", "boas_vindas")).toBe("res-1:boas_vindas");
    expect(whatsappOutboxKey("res-1", "boas_vindas")).toBe(whatsappOutboxKey("res-1", "boas_vindas"));
    expect(whatsappOutboxKey("res-1", "pagamento")).not.toBe(whatsappOutboxKey("res-1", "boas_vindas"));
  });
});

describe("selectableWhatsAppStays", () => {
  it("lista ativas e futuras, ignora bloqueio, cancelada e saída passada", () => {
    const stays = selectableWhatsAppStays(
      [
        reservation({ id: "a", check_in: "2026-12-10", check_out: "2026-12-12" }),
        reservation({ id: "b", check_in: "2026-12-09", check_out: "2026-12-10", status: "hospedado" }),
        reservation({ id: "c", check_in: "2026-12-10", check_out: "2026-12-10", status: "bloqueio" }),
        reservation({ id: "d", check_in: "2026-12-10", check_out: "2026-12-11", status: "cancelada" }),
        reservation({ id: "e", check_in: "2026-12-08", check_out: "2026-12-09", status: "finalizada" }),
      ],
      "2026-12-10",
    );
    expect(stays.map((s) => s.id)).toEqual(["b", "a"]);
  });
  it("inclui finalizada com saída hoje, para o agradecimento do dia do check-out", () => {
    const stays = selectableWhatsAppStays(
      [reservation({ id: "f", check_in: "2026-12-08", check_out: "2026-12-10", status: "finalizada" })],
      "2026-12-10",
    );
    expect(stays.map((s) => s.id)).toEqual(["f"]);
  });
  it("ordena por check-in", () => {
    const stays = selectableWhatsAppStays(
      [
        reservation({ id: "z", check_in: "2026-12-20", check_out: "2026-12-22" }),
        reservation({ id: "a", check_in: "2026-12-10", check_out: "2026-12-11" }),
      ],
      "2026-12-10",
    );
    expect(stays.map((s) => s.id)).toEqual(["a", "z"]);
  });
});
