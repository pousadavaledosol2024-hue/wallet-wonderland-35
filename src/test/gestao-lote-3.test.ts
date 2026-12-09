import { describe, expect, it } from "vitest";
import { channelBlocksNote } from "@/lib/plural";
import { calendarEntryLabel } from "@/lib/calendar-month";
import { fnrhCoverageNote } from "@/lib/fnrh";

describe("lote 3 — concordância, 'entrada hoje' e cobertura de fichas FNRH", () => {
  it("nota de bloqueios de canal concorda o verbo com a quantidade", () => {
    expect(channelBlocksNote(1)).toBe(
      "1 bloqueio de calendário dos canais ocupa datas só no mapa de ocupação e não aparece aqui.",
    );
    expect(channelBlocksNote(2)).toBe(
      "2 bloqueios de calendário dos canais ocupam datas só no mapa de ocupação e não aparecem aqui.",
    );
    expect(channelBlocksNote(7)).toBe(
      "7 bloqueios de calendário dos canais ocupam datas só no mapa de ocupação e não aparecem aqui.",
    );
  });

  it("'entrada hoje' só quando o dia selecionado é o dia atual", () => {
    expect(calendarEntryLabel("2026-12-09", "2026-12-09", "2026-12-09", "14:00")).toBe(
      " · entrada hoje a partir das 14:00",
    );
    // Dia passado visto no calendário: sem "hoje", só o horário.
    expect(calendarEntryLabel("2026-12-03", "2026-12-03", "2026-12-09", "14:00")).toBe(
      " · entrada a partir das 14:00",
    );
    // Dia futuro: idem.
    expect(calendarEntryLabel("2026-12-20", "2026-12-20", "2026-12-09", "14:00")).toBe(
      " · entrada a partir das 14:00",
    );
    // Reserva que não entra no dia selecionado: nada.
    expect(calendarEntryLabel("2026-12-10", "2026-12-09", "2026-12-09", "14:00")).toBe("");
    // Sem horário configurado: "hoje" continua, sem "a partir das".
    expect(calendarEntryLabel("2026-12-09", "2026-12-09", "2026-12-09", null)).toBe(
      " · entrada hoje",
    );
  });

  it("aviso de cobertura FNRH só quando fichas divergem da reserva", () => {
    expect(fnrhCoverageNote(1, 1)).toBeNull();
    expect(fnrhCoverageNote(2, 2)).toBeNull();
    expect(fnrhCoverageNote(1, 2)).toBe(
      "Fichas incompletas: 1 de 2 hóspedes cadastrados — vincule o hóspede faltante para enviar a FNRH.",
    );
    expect(fnrhCoverageNote(0, 1)).toBe(
      "Fichas incompletas: 0 de 1 hóspede cadastrado — vincule o hóspede faltante para enviar a FNRH.",
    );
    expect(fnrhCoverageNote(3, 2)).toBe(
      "Fichas a mais: 3 hóspedes vinculados para 2 hóspedes na reserva — confira os vínculos.",
    );
  });
});
