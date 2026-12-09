import { describe, expect, it } from "vitest";
import {
  buildUnlinkUpdate,
  canUnlinkGuest,
  pickUnlinkSuccessor,
  type UnlinkGuestIdentity,
  type UnlinkLink,
} from "../lib/reservation-guest-unlink";

const titular: UnlinkLink = {
  id: "link-titular",
  guest_id: "guest-errado",
  is_primary: true,
  created_at: "2026-12-01T10:00:00Z",
};
const ocupanteAntigo: UnlinkLink = {
  id: "link-antigo",
  guest_id: "guest-antigo",
  is_primary: false,
  created_at: "2026-12-02T10:00:00Z",
};
const ocupanteNovo: UnlinkLink = {
  id: "link-novo",
  guest_id: "guest-novo",
  is_primary: false,
  created_at: "2026-12-03T10:00:00Z",
};
const sucessorComDocumento: UnlinkGuestIdentity = {
  full_name: "Maria Certa",
  document: "12345678901",
  phone: "(13) 99999-0001",
  email: "maria@exemplo.com",
};
const sucessorSemIdentidade: UnlinkGuestIdentity = {
  full_name: "João Sem Doc",
  document: null,
  phone: null,
  email: null,
};

describe("quem pode ser desvinculado (canUnlinkGuest)", () => {
  it("reserva importada antes do check-in pode desvincular o titular", () => {
    expect(canUnlinkGuest({ status: "pre_reserva", import_feed_id: "feed-airbnb" })).toBe(true);
    expect(canUnlinkGuest({ status: "confirmada", import_feed_id: "feed-booking" })).toBe(true);
  });

  it("reserva direta antes do check-in pode desvincular o titular", () => {
    expect(canUnlinkGuest({ status: "pre_reserva", import_feed_id: null })).toBe(true);
    expect(canUnlinkGuest({ status: "confirmada" })).toBe(true);
  });

  it("reserva hospedada nunca pode desvincular, importada ou não", () => {
    expect(canUnlinkGuest({ status: "hospedado", import_feed_id: null })).toBe(false);
    expect(canUnlinkGuest({ status: "hospedado", import_feed_id: "feed-airbnb" })).toBe(false);
  });

  it("reserva histórica não pode desvincular", () => {
    expect(canUnlinkGuest({ status: "cancelada", import_feed_id: null })).toBe(false);
  });
});

describe("desvincular hóspede titular", () => {
  it("promove o ocupante mais antigo e sincroniza os campos digitados com os dados dele", () => {
    const update = buildUnlinkUpdate(
      [titular, ocupanteNovo, ocupanteAntigo],
      "guest-errado",
      sucessorComDocumento,
    );
    expect(update).toEqual({
      kind: "primary",
      guestId: "guest-antigo",
      guestName: "Maria Certa",
      guestDocument: "12345678901",
      guestPhone: "(13) 99999-0001",
      guestEmail: "maria@exemplo.com",
      promotedName: "Maria Certa",
    });
  });

  it("sem outros ocupantes, zera guest_id e não toca nos campos digitados", () => {
    const update = buildUnlinkUpdate([titular], "guest-errado", null);
    expect(update).toEqual({ kind: "primary", guestId: null, promotedName: null });
    // Só guest_id muda: guest_name/documento/e-mail/telefone NÃO entram no update,
    // senão o trigger de vínculo religaria um hóspede a partir dos campos digitados.
    expect(update).not.toHaveProperty("guestName");
    expect(update).not.toHaveProperty("guestDocument");
  });

  it("com sucessor sem documento nem e-mail, promove só o guest_id (sem criar cadastro duplicado)", () => {
    const update = buildUnlinkUpdate(
      [titular, ocupanteAntigo],
      "guest-errado",
      sucessorSemIdentidade,
    );
    expect(update).toEqual({
      kind: "primary",
      guestId: "guest-antigo",
      promotedName: "João Sem Doc",
    });
    expect(update).not.toHaveProperty("guestName");
  });

  it("escolhe o sucessor pelo vínculo mais antigo", () => {
    expect(pickUnlinkSuccessor([titular, ocupanteNovo, ocupanteAntigo], "guest-errado")).toEqual(
      ocupanteAntigo,
    );
    expect(pickUnlinkSuccessor([titular], "guest-errado")).toBeNull();
  });
});

describe("desvincular hóspede não titular", () => {
  it("remove só a linha de vínculo e não toca em guest_id", () => {
    const update = buildUnlinkUpdate([titular, ocupanteAntigo], "guest-antigo", null);
    expect(update).toEqual({ kind: "link", linkId: "link-antigo", promotedName: null });
  });
});

describe("hóspede não vinculado", () => {
  it("não descreve nenhuma alteração", () => {
    expect(buildUnlinkUpdate([titular, ocupanteAntigo], "guest-inexistente", null)).toBeNull();
  });
});

describe("o cadastro do hóspede nunca é apagado", () => {
  it("nenhum resultado descreve apagar um registro de guests", () => {
    const updates = [
      buildUnlinkUpdate([titular, ocupanteAntigo], "guest-errado", sucessorComDocumento),
      buildUnlinkUpdate([titular], "guest-errado", null),
      buildUnlinkUpdate([titular, ocupanteAntigo], "guest-antigo", null),
    ];
    for (const update of updates) {
      expect(update).not.toBeNull();
      // "link" apaga só a linha de vínculo (reservation_guests); "primary"
      // só atualiza a reserva. Nenhum dos dois mira a tabela guests.
      expect(["link", "primary"]).toContain(update?.kind);
      if (update?.kind === "link") expect(update.linkId).toMatch(/^link-/);
    }
  });
});
