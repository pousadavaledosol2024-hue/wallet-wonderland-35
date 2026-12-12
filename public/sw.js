/* Service worker do Gestão — só notificações push de pedidos do cardápio.
   Sem cache de páginas: o painel continua sempre buscando dados frescos. */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = data.title || "Novo pedido do cardápio";
  const options = {
    body: data.body || "Um hóspede fez um pedido pelo cardápio.",
    icon: "/icon-192.png",
    badge: "/favicon.png",
    tag: data.tag || "pedido-cardapio",
    renotify: true,
    data: { url: data.url || "/pedidos" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/pedidos";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        const clientUrl = new URL(client.url);
        if (clientUrl.origin === self.location.origin && "focus" in client) {
          if ("navigate" in client) client.navigate(url);
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
