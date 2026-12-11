import { describe, it, expect } from "vitest";
import { maskDocument, maskGuestName, maskPhone, maskRg } from "@/lib/guests";

describe("Máscaras de exibição (LGPD)", () => {
  it("mascara CPF de 11 dígitos mantendo o miolo", () => {
    expect(maskDocument("12345678909")).toBe("***.456.789-**");
    expect(maskDocument("123.456.789-09")).toBe("***.456.789-**");
  });
  it("mascara CNPJ de 14 dígitos mantendo o miolo", () => {
    expect(maskDocument("12345678000190")).toBe("**.345.678/0001-**");
  });
  it("mascara documento de outro tipo com os últimos 3 caracteres", () => {
    expect(maskDocument("AB123456")).toBe("***456");
  });
  it("retorna 'Sem documento' para nulo ou vazio", () => {
    expect(maskDocument(null)).toBe("Sem documento");
    expect(maskDocument(undefined)).toBe("Sem documento");
    expect(maskDocument("")).toBe("Sem documento");
  });
  it("mascara telefone celular de 11 dígitos", () => {
    expect(maskPhone("13991999253")).toBe("(13) 9****-9253");
  });
  it("mascara telefone fixo de 10 dígitos", () => {
    expect(maskPhone("1133334444")).toBe("(11) ****-4444");
  });
  it("retorna 'sem telefone' para nulo ou vazio", () => {
    expect(maskPhone(null)).toBe("sem telefone");
    expect(maskPhone("")).toBe("sem telefone");
  });
  it("mascara RG mantendo os últimos 3 caracteres", () => {
    expect(maskRg("12345678")).toBe("***678");
    expect(maskRg("MG-12.345.678")).toBe("***678");
  });
  it("retorna '—' para RG nulo ou vazio", () => {
    expect(maskRg(null)).toBe("—");
    expect(maskRg(undefined)).toBe("—");
    expect(maskRg("")).toBe("—");
  });
  it("mascara nome completo com primeiro nome e iniciais dos sobrenomes", () => {
    expect(maskGuestName("Bernardo Piragine Ferroz")).toBe("Bernardo P. F.");
    expect(maskGuestName("MAYCON ALVES CARDOSO")).toBe("Maycon A. C.");
    expect(maskGuestName("Ana Costa")).toBe("Ana C.");
    expect(maskGuestName("Maria de Souza")).toBe("Maria S.");
  });
  it("mantém nome único e trata vazio", () => {
    expect(maskGuestName("João")).toBe("João");
    expect(maskGuestName(null)).toBe("Hóspede");
    expect(maskGuestName("")).toBe("Hóspede");
  });
});
