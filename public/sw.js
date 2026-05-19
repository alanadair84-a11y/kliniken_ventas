self.addEventListener('install', (e) => {
  console.log('SW: Instalado');
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  console.log('SW: Activado');
  return self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  e.respondWith(
    fetch(e.request).catch(() => {
      return new Response('La aplicación está funcionando en modo sin conexión.');
    })
  );
});