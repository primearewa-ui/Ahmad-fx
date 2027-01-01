const CACHE = "gigaly-shell-v10";
const LOGOS = new Set(["/brand/gigaly-mark.svg", "/brand/gigaly-192.png", "/brand/gigaly-512.png", "/brand/gigaly-maskable-512.png",
  "/brand/gigaly-apple-180.png", "/logos/mtn.png", "/logos/airtel.png", "/logos/glo.jpeg", "/logos/9mobile.jpeg"]);
const SHELL = ["/", "/manifest.webmanifest", "/prod.js", ...LOGOS];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("gigaly-shell-") && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/") || url.pathname.startsWith("/v1/")) return;
  if (!url.search && LOGOS.has(url.pathname)) {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(request)).catch(() => null)
      .then(cached => cached || fetch(request)));
    return;
  }
  event.respondWith(fetch(request).then(response => {
    if (response.ok) {
      const key = request.mode === "navigate" ? new Request("/") : request;
      event.waitUntil(caches.open(CACHE).then(cache => cache.put(key, response.clone())).catch(error => console.warn("App cache could not update.", error)));
    }
    return response;
  }).catch(async () => (await caches.match(request)) || (request.mode === "navigate" ? caches.match("/") : undefined)));
});

const messageId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
self.addEventListener("push", event => {
  let payload;
  try { payload = event.data?.json(); } catch { /* Ignore invalid payload contents. */ }
  const id = messageId.test(payload?.id ?? "") ? payload.id : null;
  let image;
  try { if (new URL(payload?.image).protocol === "https:") image = payload.image; }
  catch { /* A photo is optional. */ }
  const title = typeof payload?.title === "string" ? payload.title.slice(0, 60) : "GIGASUB";
  const options = {
    body: typeof payload?.body === "string" ? payload.body.slice(0, 200) : "Open GIGASUB to see what's new.",
    icon: "/brand/gigaly-192.png", tag: id ?? "gigaly", data: payload?.support ? "support" : id, ...(image ? { image } : {})
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const id = event.notification.data;
  const url = new URL(id==="support" ? "/#admin" : messageId.test(id ?? "") ? "/?notification=" + id + "#notification" : "/", self.location.origin);
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = windows.find(client => client.url === url.href);
    if (open) return open.focus();
    return self.clients.openWindow(url.href);
  })());
});
