import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { pushSubscriptionSchema } from "@/lib/push-notifications";
import { vapidPublicKey } from "@/lib/push.server";

/** Chave pública VAPID para o navegador assinar; null = push ainda não configurado no servidor. */
export const getPushConfig = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => ({ publicKey: vapidPublicKey() }));

export const savePushSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => pushSubscriptionSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { data: account } = await context.supabase.rpc("account_owner");
    if (!account) throw Error("Sem permissão.");
    const { error } = await context.supabase.from("push_subscriptions").upsert(
      {
        user_id: account,
        endpoint: data.endpoint,
        p256dh: data.keys.p256dh,
        auth: data.keys.auth,
        device_label: data.deviceLabel ?? null,
      },
      { onConflict: "endpoint" },
    );
    if (error) throw Error("Não foi possível ativar as notificações neste aparelho.");
    return { ok: true };
  });

export const deletePushSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ endpoint: z.string().url().max(2048) }).parse(data))
  .handler(async ({ context, data }) => {
    const { data: account } = await context.supabase.rpc("account_owner");
    if (!account) throw Error("Sem permissão.");
    const { error } = await context.supabase
      .from("push_subscriptions")
      .delete()
      .eq("endpoint", data.endpoint)
      .eq("user_id", account);
    if (error) throw Error("Não foi possível desativar as notificações neste aparelho.");
    return { ok: true };
  });
