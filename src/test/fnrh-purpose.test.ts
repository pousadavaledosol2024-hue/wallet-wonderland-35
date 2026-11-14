import { describe, expect, it } from "vitest";
import { purposeId, transportId } from "@/lib/fnrh";
describe("FNRH motivo/transporte ids", () => {
  it("maps stored free text to official ids", () => {
    expect(purposeId("Lazer/Férias")).toBe("LAZER_FERIAS");
    expect(purposeId("Negócios/Trabalho")).toBe("NEGOCIOS");
    expect(purposeId("Estudos")).toBe("ESTUDOS_CURSOS");
    expect(purposeId("Saúde")).toBe("SAUDE");
    expect(purposeId("NEGOCIOS")).toBe("NEGOCIOS");
  });
  it("never sends an empty motivo", () => { expect(purposeId("")).toBe("LAZER_FERIAS"); expect(purposeId("Outro")).toBe("LAZER_FERIAS"); });
  it("maps transport text", () => { expect(transportId("Carro")).toBe("AUTOMOVEL"); expect(transportId("Ônibus")).toBe("ONIBUS"); expect(transportId(null)).toBe("AUTOMOVEL"); });
});
