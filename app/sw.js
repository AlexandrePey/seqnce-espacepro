// SEQNCE Studio · Espace Pro — service worker
// Réseau d'abord : chaque ouverture récupère la dernière version publiée sur GitHub (mises à jour automatiques).
// Sans réseau : la dernière version connue de l'appli s'affiche quand même.
const CACHE = 'seqnce-app-v2';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', 'index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png']))); });
self.addEventListener('activate', e => { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // les appels au serveur Google ne passent pas par le cache
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
