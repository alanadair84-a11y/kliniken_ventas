// Avisos de la agenda (Web Push). Lo carga el service worker de la app (importScripts).
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { title: 'Kliniken', body: event.data && event.data.text() }; }
  event.waitUntil(self.registration.showNotification(data.title || 'Kliniken', {
    body: data.body || '',
    tag: data.tag || undefined,
    renotify: !!data.tag,
    vibrate: [200, 100, 200],
    data: { url: data.url || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if ('focus' in c) {
        c.postMessage({ type: 'open-url', url });
        return c.focus();
      }
    }
    return self.clients.openWindow(url);
  })());
});
