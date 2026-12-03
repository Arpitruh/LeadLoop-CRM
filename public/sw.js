/* No authenticated documents, API responses, RSC payloads or mutations are cached. */
const CACHE = "leadloop-public-shell-v1";
const ASSETS = [
  "/pwa/offline.html",
  "/pwa/icon-192.png",
  "/pwa/icon-512.png",
  "/pwa/apple-touch-icon.png",
];
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(
        ASSETS.map((path) => new Request(path, { cache: "reload", credentials: "omit" })),
      );
      await self.skipWaiting();
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith("leadloop-public-shell-") && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request,
    url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (ASSETS.includes(url.pathname) && !url.search) {
    event.respondWith(
      (async () => (await caches.match(request, { cacheName: CACHE })) || fetch(request))(),
    );
    return;
  }
  if (request.mode !== "navigate" || url.pathname.startsWith("/api/")) return;
  event.respondWith(
    (async () => {
      try {
        return await fetch(request, { cache: "no-store" });
      } catch {
        return (
          (await caches.match("/pwa/offline.html", { cacheName: CACHE })) ||
          new Response("Offline. Reconnect to access LeadLoop.", {
            status: 503,
            headers: { "Content-Type": "text/plain" },
          })
        );
      }
    })(),
  );
});
// Only a generic, non-customer-specific reminder. Ignore untrusted payload URLs.
self.addEventListener("push", (event) => {
  event.waitUntil(
    self.registration.showNotification("LeadLoop · Follow-up reminder", {
      body: "Open LeadLoop to review your assigned follow-ups.",
      icon: "/pwa/icon-192.png",
      badge: "/pwa/icon-192.png",
      tag: "leadloop-followups",
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const target = new URL("/tasks", self.location.origin).href;
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const existing = windows.find((client) => client.url === target);
      if (existing) return existing.focus();
      return self.clients.openWindow(target);
    })(),
  );
});
