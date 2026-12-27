/* Socio service worker — shows phone notifications for incoming calls (Web Push). */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { }
  const tag = 'socio-call';
  if (d.type === 'cancel') { e.waitUntil(self.registration.getNotifications({ tag }).then(l => l.forEach(n => n.close()))); return; }
  e.waitUntil(self.registration.showNotification(d.title || 'Socio', {
    body: d.body || '', tag, renotify: true, requireInteraction: d.type === 'call', icon: '/assets/ama-icon.png', badge: '/assets/ama-icon.png',
    vibrate: [300, 150, 300, 150, 300], data: { url: d.url || '/messages' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) { if ('focus' in c) return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
