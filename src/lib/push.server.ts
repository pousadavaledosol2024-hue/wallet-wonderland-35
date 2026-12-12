import { PUBLIC_ACCOUNT } from "@/lib/public-api/site.server";
import {
  buildOrderPushPayload,
  isGonePushStatus,
  type OrderPushInput,
} from "@/lib/push-notifications";

/**
 * Envio de push de pedidos do cardápio.
 * As chaves VAPID vivem só em variáveis de ambiente do servidor
 * (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT). Sem elas o push
 * fica silenciosamente desativado. Nenhuma falha aqui pode quebrar o
 * pedido do hóspede: tudo é capturado e apenas registrado em log.
 */

export function vapidConfig(): { subject: string; publicKey: string; privateKey: string } | null {
  const publicKey = process.env["VAPID_PUBLIC_KEY"]?.trim();
  const privateKey = process.env["VAPID_PRIVATE_KEY"]?.trim();
  const subject = process.env["VAPID_SUBJECT"]?.trim();
  if (!publicKey || !privateKey || !subject) return null;
  return { subject, publicKey, privateKey };
}

export function vapidPublicKey(): string | null {
  return vapidConfig()?.publicKey ?? null;
}

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

export async function notifyOrderPush(input: OrderPushInput): Promise<void> {
  try {
    const vapid = vapidConfig();
    if (!vapid) return;
    const db = await admin();
    const { data: subscriptions, error } = await db
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("user_id", PUBLIC_ACCOUNT);
    if (error || !subscriptions?.length) return;

    const webPush = await import("web-push");
    const payload = JSON.stringify(buildOrderPushPayload(input));

    await Promise.allSettled(
      subscriptions.map(async (sub) => {
        try {
          await webPush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            payload,
            { vapidDetails: vapid, TTL: 3600, urgency: "high", timeout: 5000 },
          );
        } catch (err) {
          const statusCode = (err as { statusCode?: number })?.statusCode;
          if (isGonePushStatus(statusCode)) {
            // Aparelho desinstalou/revogou: remove para não tentar de novo.
            await db.from("push_subscriptions").delete().eq("id", sub.id);
          } else {
            console.error("push de pedido falhou", statusCode ?? "sem status");
          }
        }
      }),
    );
  } catch (err) {
    console.error("push de pedido indisponível", err instanceof Error ? err.message : "erro");
  }
}
