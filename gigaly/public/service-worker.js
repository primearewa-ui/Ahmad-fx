const CACHE = "gigaly-shell-v2";
const SHELL = ["/", "/manifest.webmanifest", "/prod.js", "/brand/gigaly-mark.svg", "/brand/gigaly-192.png", "/brand/gigaly-512.png", "/brand/gigaly-maskable-512.png", "/brand/gigaly-apple-180.png"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("gigaly-shell-") && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/") || url.pathname.startsWith("/v1/")) return;
  event.respondWith(fetch(request).then(response => {
    if (response.ok) {
      const key = request.mode === "navigate" ? new Request("/") : request;
      event.waitUntil(caches.open(CACHE).then(cache => cache.put(key, response.clone())).catch(error => console.warn("App cache could not update.", error)));
    }
    return response;
  }).catch(async () => (await caches.match(request)) || (request.mode === "navigate" ? caches.match("/") : undefined)));
});
