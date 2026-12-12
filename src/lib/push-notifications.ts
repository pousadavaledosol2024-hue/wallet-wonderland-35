import { z } from "zod";

/**
 * Notificações push de pedidos do cardápio — regras puras (sem rede),
 * compartilhadas entre servidor, painel e testes.
 */

export type OrderPushKind = "novo" | "alterado" | "cancelado";

export type OrderPushInput = {
  kind: OrderPushKind;
  number: number;
  customerName: string | null | undefined;
  total: number;
  place?: string | null;
};

export type OrderPushPayload = {
  title: string;
  body: string;
  url: string;
  tag: string;
};

const TITLES: Record<OrderPushKind, string> = {
  novo: "Novo pedido do cardápio",
  alterado: "Pedido do cardápio alterado",
  cancelado: "Pedido do cardápio cancelado",
};

/** Só o primeiro nome vai para a notificação (LGPD: tela bloqueada não expõe o nome completo). */
export function guestFirstName(name: string | null | undefined): string {
  const first = (name ?? "").trim().split(/\s+/)[0] ?? "";
  return first || "Hóspede";
}

export function formatBrl(value: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    Number(value) || 0,
  );
}

export function buildOrderPushPayload(input: OrderPushInput): OrderPushPayload {
  const place = input.place?.trim();
  const parts = [`Pedido #${input.number}`, guestFirstName(input.customerName)];
  if (place) parts.push(place);
  parts.push(formatBrl(input.total));
  return {
    title: TITLES[input.kind],
    body: parts.join(" · "),
    url: "/pedidos",
    tag: `pedido-cardapio-${input.number}`,
  };
}

/** Assinatura como o navegador entrega em PushSubscription.toJSON(). */
export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url().max(2048),
  keys: z.object({
    p256dh: z.string().min(10).max(512),
    auth: z.string().min(5).max(512),
  }),
  deviceLabel: z.string().trim().max(120).optional(),
});

export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;

/** Rótulo amigável do aparelho a partir do user agent (só para o operador reconhecer a lista). */
export function deviceLabelFromUserAgent(userAgent: string): string {
  const ua = userAgent || "";
  const device = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Macintosh|Mac OS/.test(ua)
            ? "Mac"
            : /Linux/.test(ua)
              ? "Linux"
              : "Aparelho";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua)
          ? "Safari"
          : "";
  return browser ? `${device} · ${browser}` : device;
}

export type PushSupportState =
  "unsupported" | "ios-needs-install" | "denied" | "default" | "granted";

/**
 * Decide o estado do botão de notificações neste aparelho.
 * No iPhone/iPad o push só existe com o Gestão instalado na tela inicial
 * (iOS 16.4+); fora disso a orientação é instalar primeiro.
 */
export function pushSupportState(env: {
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
  permission: NotificationPermission | null;
  isIos: boolean;
  isStandalone: boolean;
}): PushSupportState {
  if (env.isIos && !env.isStandalone) return "ios-needs-install";
  if (!env.hasServiceWorker || !env.hasPushManager || !env.hasNotification) return "unsupported";
  if (env.permission === "denied") return "denied";
  if (env.permission === "granted") return "granted";
  return "default";
}

export function isIosUserAgent(userAgent: string): boolean {
  return /iPhone|iPad|iPod/.test(userAgent || "");
}

/** Converte a chave pública VAPID (base64url) para o formato do pushManager.subscribe(). */
export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

/** Assinatura expirada/removida no serviço de push: apagar do banco e não tentar de novo. */
export function isGonePushStatus(statusCode: number | undefined): boolean {
  return statusCode === 404 || statusCode === 410;
}
