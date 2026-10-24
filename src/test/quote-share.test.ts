import { describe, expect, it } from "vitest";
import { mailtoLink, quoteMessage, validEmail, whatsappLink, whatsappNumber } from "@/lib/quote-share";

const q = { roomName: "Suíte Família", checkIn: "2026-11-20", checkOut: "2026-11-23", nights: 3, adults: 2, children: 1, pets: 2, breakfast: true, total: 1050 };

describe("Compartilhar cotação do simulador", () => {
  it("formats the message with room, period, guests, breakfast and total", () => {
    expect(quoteMessage(q)).toBe([
      "Olá! Segue a cotação da sua reserva na Pousada Vale do Sol:",
      "",
      "🏨 Acomodação: Suíte Família",
      "📅 Período: 20/11/2026 até 23/11/2026 (3 noites)",
      "👥 Hóspedes: 2 Adultos, 1 Criança, 2 Pets",
      "☕ Café da Manhã: Com Café",
      "💰 Valor Total: R$ 1.050,00",
      "",
      "Deseja confirmar a sua pré-reserva? Basta responder a esta mensagem!",
    ].join("\n"));
  });
  it("shows Sem Café and the discounted total when breakfast is excluded", () => {
    const text = quoteMessage({ ...q, breakfast: false, total: 990.5, nights: 1 });
    expect(text).toContain("☕ Café da Manhã: Sem Café");
    expect(text).toContain("💰 Valor Total: R$ 990,50");
    expect(text).toContain("(1 noite)");
  });
  it("adds Brazil's 55 to a number with DDD and rejects short numbers", () => {
    expect(whatsappNumber("(13) 99123-4567")).toBe("5513991234567");
    expect(whatsappNumber("+55 13 99123-4567")).toBe("5513991234567");
    expect(whatsappNumber("99123-4567")).toBeNull();
  });
  it("encodes the message in the WhatsApp and e-mail links", () => {
    expect(whatsappLink("5513991234567", "Olá & tchau")).toBe("https://wa.me/5513991234567?text=Ol%C3%A1%20%26%20tchau");
    expect(mailtoLink("ana@exemplo.com", q)).toMatch(/^mailto:ana%40exemplo\.com\?subject=.+&body=Ol%C3%A1/);
    expect(validEmail("ana@exemplo.com")).toBe(true);
    expect(validEmail("ana@exemplo")).toBe(false);
  });
});
