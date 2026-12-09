import { describe, expect, it } from "vitest";
import { canCheckIn, paymentAmount, paymentStatus } from "../lib/reservation-flow";

describe("pré-reservas", () => {
  const stay = { status: "pre_reserva", check_in: "2026-11-08", check_out: "2026-11-10" };
  it("permite check-in direto de pré-reserva no quarto disponível", () => {
    expect(canCheckIn(stay, "disponivel", "2026-11-08")).toBe(true);
    expect(canCheckIn({ ...stay, status: "confirmada" }, "disponivel", "2026-11-09")).toBe(true);
  });
  it("impede entrada em quarto ocupado ou fora do período", () => {
    expect(canCheckIn(stay, "ocupado", "2026-11-08")).toBe(false);
    expect(canCheckIn(stay, "disponivel", "2026-11-07")).toBe(false);
    expect(canCheckIn({ ...stay, status: "hospedado" }, "disponivel", "2026-11-08")).toBe(false);
  });
  it("permite check-in no dia da saída, inclusive chegada de madrugada", () => {
    // A reserva é de 08/11 a 10/11: no dia da saída (10/11) o hóspede que chegou de madrugada ainda está no período.
    expect(canCheckIn(stay, "disponivel", "2026-11-10")).toBe(true);
    expect(canCheckIn({ ...stay, status: "confirmada" }, "disponivel", "2026-11-10")).toBe(true);
  });
  it("continua bloqueado no dia seguinte à saída", () => {
    expect(canCheckIn(stay, "disponivel", "2026-11-11")).toBe(false);
    expect(canCheckIn(stay, "disponivel", "2026-11-12")).toBe(false);
  });
  it("distingue Pago, Sinal Pago e pendência sem alterar o total", () => {
    expect(paymentStatus(270, 0)).toBe("Pendente");
    expect(paymentStatus(270, 100)).toBe("Sinal Pago");
    expect(paymentStatus(270, 270)).toBe("Pago");
  });
  it("recebe apenas o saldo restante na quitação", () => {
    expect(paymentAmount(270, 100, "integral", 0)).toBe(170);
    expect(paymentAmount(270, 0, "sinal", 100)).toBe(100);
    expect(() => paymentAmount(270, 100, "sinal", 170)).toThrow();
    expect(() => paymentAmount(270, 270, "integral", 0)).toThrow();
  });
});