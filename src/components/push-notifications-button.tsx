import { useEffect, useState } from "react";
import { Bell, BellOff, BellRing } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getPushConfig, savePushSubscription, deletePushSubscription } from "@/lib/push.functions";
import {
  deviceLabelFromUserAgent,
  isIosUserAgent,
  pushSupportState,
  urlBase64ToUint8Array,
  type PushSupportState,
} from "@/lib/push-notifications";

type Phase = "loading" | PushSupportState | "unconfigured" | "active";

function currentSupport(): PushSupportState {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as { standalone?: boolean }).standalone === true;
  return pushSupportState({
    hasServiceWorker: "serviceWorker" in navigator,
    hasPushManager: "PushManager" in window,
    hasNotification: "Notification" in window,
    permission: "Notification" in window ? Notification.permission : null,
    isIos: isIosUserAgent(navigator.userAgent),
    isStandalone: standalone,
  });
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

/**
 * Botão "Ativar notificações neste aparelho": cada celular/computador
 * ativa uma vez e passa a receber push a cada pedido do cardápio.
 */
export function PushNotificationsButton() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const support = currentSupport();
      if (support !== "default" && support !== "granted") {
        if (!cancelled) setPhase(support);
        return;
      }
      try {
        const { publicKey } = await getPushConfig();
        if (!publicKey) {
          if (!cancelled) setPhase("unconfigured");
          return;
        }
        const subscription = support === "granted" ? await currentSubscription() : null;
        if (!cancelled) setPhase(subscription ? "active" : support);
      } catch {
        if (!cancelled) setPhase(support);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function activate() {
    if (busy) return;
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPhase(permission === "denied" ? "denied" : "default");
        toast.error("Permissão de notificação não concedida neste aparelho.");
        return;
      }
      const { publicKey } = await getPushConfig();
      if (!publicKey) {
        setPhase("unconfigured");
        toast.error("Notificações ainda não configuradas no servidor.");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        }));
      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.["p256dh"] || !json.keys?.["auth"])
        throw Error("assinatura incompleta");
      await savePushSubscription({
        data: {
          endpoint: json.endpoint,
          keys: { p256dh: json.keys["p256dh"]!, auth: json.keys["auth"]! },
          deviceLabel: deviceLabelFromUserAgent(navigator.userAgent),
        },
      });
      setPhase("active");
      toast.success("Notificações ativadas neste aparelho. Pedidos do cardápio vão apitar aqui.");
    } catch {
      toast.error("Não foi possível ativar as notificações neste aparelho.");
    } finally {
      setBusy(false);
    }
  }

  async function deactivate() {
    if (busy) return;
    setBusy(true);
    try {
      const subscription = await currentSubscription();
      if (subscription) {
        await deletePushSubscription({ data: { endpoint: subscription.endpoint } });
        await subscription.unsubscribe();
      }
      setPhase("default");
      toast.success("Notificações desativadas neste aparelho.");
    } catch {
      toast.error("Não foi possível desativar as notificações neste aparelho.");
    } finally {
      setBusy(false);
    }
  }

  if (phase === "loading") return null;
  if (phase === "unsupported") {
    return (
      <p className="text-sm text-muted-foreground">Este navegador não suporta notificações push.</p>
    );
  }
  if (phase === "ios-needs-install") {
    return (
      <p className="max-w-sm text-sm text-muted-foreground">
        No iPhone, instale o Gestão na tela inicial primeiro: toque em Compartilhar e depois em
        &ldquo;Adicionar à Tela de Início&rdquo;. Abrindo pelo ícone, o botão de ativar notificações
        aparece aqui.
      </p>
    );
  }
  if (phase === "denied") {
    return (
      <p className="max-w-sm text-sm text-muted-foreground">
        Notificações bloqueadas neste aparelho. Libere nas configurações do navegador para este site
        e recarregue a página.
      </p>
    );
  }
  if (phase === "unconfigured") {
    return (
      <p className="max-w-sm text-sm text-muted-foreground">
        Notificações push ainda não configuradas no servidor. Assim que forem, o botão de ativar
        aparece aqui.
      </p>
    );
  }
  if (phase === "active") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-primary">
          <BellRing className="h-4 w-4" /> Notificações ativas neste aparelho
        </span>
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => void deactivate()}>
          <BellOff className="h-4 w-4" /> Desativar
        </Button>
      </div>
    );
  }
  return (
    <Button variant="outline" disabled={busy} onClick={() => void activate()}>
      <Bell className="h-4 w-4" /> Ativar notificações neste aparelho
    </Button>
  );
}
