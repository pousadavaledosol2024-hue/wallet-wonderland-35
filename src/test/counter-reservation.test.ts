import { describe, expect, it } from "vitest";
import { counterPaymentKind, isRoomFree, stayProblem } from "@/lib/counter-reservation";

const stays = [
  { room_id: "a", status: "confirmada", check_in: "2026-11-20", check_out: "2026-11-22" },
  { room_id: "a", status: "cancelada", check_in: "2026-11-25", check_out: "2026-11-27" },
  { room_id: "b", status: "bloqueio", check_in: "2026-11-20", check_out: "2026-11-21" },
];
describe("reserva de balcão", () => {
  it("bloqueia quarto com reserva sobreposta", () => expect(isRoomFree("a", stays, "2026-11-21", "2026-11-23")).toBe(false));
  it("permite entrada no dia da saída anterior", () => expect(isRoomFree("a", stays, "2026-11-22", "2026-11-24")).toBe(true));
  it("ignora reservas canceladas", () => expect(isRoomFree("a", stays, "2026-11-25", "2026-11-26")).toBe(true));
  it("bloqueios manuais ocupam o quarto", () => expect(isRoomFree("b", stays, "2026-11-20", "2026-11-21")).toBe(false));
  it("check-in realizado exige hoje dentro da estadia", () => {
    expect(stayProblem("2026-11-14", "2026-11-16", "hospedado", "2026-11-13")).not.toBeNull();
    expect(stayProblem("2026-11-13", "2026-11-14", "hospedado", "2026-11-13")).toBeNull();
  });
  it("classifica o pagamento", () => {
    expect(counterPaymentKind(300, 0)).toBe("nenhum");
    expect(counterPaymentKind(300, 100)).toBe("sinal");
    expect(counterPaymentKind(300, 300)).toBe("integral");
    expect(() => counterPaymentKind(300, 400)).toThrow();
  });
});
