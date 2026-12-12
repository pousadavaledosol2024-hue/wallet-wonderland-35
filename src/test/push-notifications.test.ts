import { describe, it, expect } from "vitest";
import {
  buildOrderPushPayload,
  deviceLabelFromUserAgent,
  guestFirstName,
  isGonePushStatus,
  isIosUserAgent,
  pushSubscriptionSchema,
  pushSupportState,
  urlBase64ToUint8Array,
} from "@/lib/push-notifications";

describe("Push de pedidos — payload da notificação", () => {
  it("monta título, corpo com número, primeiro nome, local e total, e abre Pedidos", () => {
    const payload = buildOrderPushPayload({
      kind: "novo",
      number: 42,
      customerName: "Bernardo Piragine Ferroz",
      total: 87.5,
      place: "Suíte privativa térrea",
    });
    expect(payload.title).toBe("Novo pedido do cardápio");
    expect(payload.body).toContain("Pedido #42");
    expect(payload.body).toContain("Bernardo");
    expect(payload.body).not.toContain("Piragine");
    expect(payload.body).toContain("Suíte privativa térrea");
    expect(payload.body).toContain("87,50");
    expect(payload.url).toBe("/pedidos");
    expect(payload.tag).toBe("pedido-cardapio-42");
  });

  it("usa títulos próprios para alteração e cancelamento", () => {
    expect(
      buildOrderPushPayload({ kind: "alterado", number: 1, customerName: "Ana", total: 10 }).title,
    ).toBe("Pedido do cardápio alterado");
    expect(
      buildOrderPushPayload({ kind: "cancelado", number: 1, customerName: "Ana", total: 10 }).title,
    ).toBe("Pedido do cardápio cancelado");
  });

  it("sem nome ou sem local, não quebra nem deixa separador sobrando", () => {
    const payload = buildOrderPushPayload({
      kind: "novo",
      number: 7,
      customerName: null,
      total: 0,
      place: "  ",
    });
    expect(payload.body).toContain("Hóspede");
    expect(payload.body).not.toContain("·  ·");
    expect(payload.body.endsWith("·")).toBe(false);
  });
});

describe("Push de pedidos — primeiro nome (LGPD)", () => {
  it("extrai só o primeiro nome", () => {
    expect(guestFirstName("Denise Gonçalves Oliveira")).toBe("Denise");
    expect(guestFirstName("  Ana   Costa ")).toBe("Ana");
    expect(guestFirstName("")).toBe("Hóspede");
    expect(guestFirstName(null)).toBe("Hóspede");
    expect(guestFirstName(undefined)).toBe("Hóspede");
  });
});

describe("Push de pedidos — assinatura do aparelho", () => {
  const valid = {
    endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
    keys: { p256dh: "BExemploChavePublica123", auth: "segredoAuth123" },
    deviceLabel: "Android · Chrome",
  };

  it("aceita a assinatura como o navegador entrega", () => {
    expect(pushSubscriptionSchema.safeParse(valid).success).toBe(true);
    expect(
      pushSubscriptionSchema.safeParse({ endpoint: valid.endpoint, keys: valid.keys }).success,
    ).toBe(true);
  });

  it("rejeita endpoint que não é URL e chaves curtas demais", () => {
    expect(pushSubscriptionSchema.safeParse({ ...valid, endpoint: "nao-e-url" }).success).toBe(
      false,
    );
    expect(
      pushSubscriptionSchema.safeParse({
        ...valid,
        keys: { p256dh: "curta", auth: "segredoAuth123" },
      }).success,
    ).toBe(false);
    expect(
      pushSubscriptionSchema.safeParse({ ...valid, keys: { p256dh: valid.keys.p256dh, auth: "x" } })
        .success,
    ).toBe(false);
  });

  it("rótulo do aparelho a partir do user agent", () => {
    expect(
      deviceLabelFromUserAgent("Mozilla/5.0 (Linux; Android 14) Chrome/120.0 Mobile Safari/537.36"),
    ).toBe("Android · Chrome");
    expect(deviceLabelFromUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604.1")).toBe(
      "iPhone · Safari",
    );
    expect(
      deviceLabelFromUserAgent(
        "Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36 Edg/120.0",
      ),
    ).toBe("Windows · Edge");
    expect(deviceLabelFromUserAgent("")).toBe("Aparelho");
  });
});

describe("Push de pedidos — estado do botão por aparelho", () => {
  const base = {
    hasServiceWorker: true,
    hasPushManager: true,
    hasNotification: true,
    permission: "default" as NotificationPermission | null,
    isIos: false,
    isStandalone: false,
  };

  it("iPhone fora da tela inicial pede instalação primeiro", () => {
    expect(pushSupportState({ ...base, isIos: true })).toBe("ios-needs-install");
    expect(pushSupportState({ ...base, isIos: true, isStandalone: true })).toBe("default");
  });

  it("sem suporte do navegador, marca não suportado", () => {
    expect(pushSupportState({ ...base, hasPushManager: false })).toBe("unsupported");
    expect(pushSupportState({ ...base, hasServiceWorker: false })).toBe("unsupported");
    expect(pushSupportState({ ...base, hasNotification: false })).toBe("unsupported");
  });

  it("reflete a permissão atual", () => {
    expect(pushSupportState({ ...base, permission: "denied" })).toBe("denied");
    expect(pushSupportState({ ...base, permission: "granted" })).toBe("granted");
    expect(pushSupportState({ ...base, permission: null })).toBe("default");
  });

  it("detecta iOS pelo user agent", () => {
    expect(isIosUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)")).toBe(true);
    expect(isIosUserAgent("Mozilla/5.0 (Linux; Android 14)")).toBe(false);
  });
});

describe("Push de pedidos — utilidades", () => {
  it("converte a chave VAPID base64url em bytes", () => {
    // "hello" em base64url
    expect([...urlBase64ToUint8Array("aGVsbG8")]).toEqual([104, 101, 108, 108, 111]);
    // bytes que geram + e / no base64 comum viram - e _ no base64url
    expect([...urlBase64ToUint8Array("-_8")]).toEqual([251, 255]);
  });

  it("404 e 410 marcam assinatura expirada; outros status não", () => {
    expect(isGonePushStatus(404)).toBe(true);
    expect(isGonePushStatus(410)).toBe(true);
    expect(isGonePushStatus(500)).toBe(false);
    expect(isGonePushStatus(undefined)).toBe(false);
  });
});

import { pwaIconResponse } from "@/lib/pwa-icons";

describe("Push de pedidos — ícones do PWA servidos pelo servidor", () => {
  it("serve PNG válido nos três caminhos do manifest", async () => {
    for (const path of ["/icon-192.png", "/icon-512.png", "/icon-maskable-512.png"]) {
      const response = pwaIconResponse(path);
      expect(response).not.toBeNull();
      expect(response!.headers.get("content-type")).toBe("image/png");
      const bytes = new Uint8Array(await response!.arrayBuffer());
      // Assinatura PNG
      expect([...bytes.slice(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      expect(bytes.length).toBeGreaterThan(1000);
    }
  });

  it("retorna null para qualquer outro caminho", () => {
    expect(pwaIconResponse("/")).toBeNull();
    expect(pwaIconResponse("/icon-999.png")).toBeNull();
    expect(pwaIconResponse("/pedidos")).toBeNull();
  });
});
