// Service worker : l'application fonctionne hors ligne (sauf le jeu en ligne)
const CACHE = 'echecs-v3';
const ASSETS = ['./', 'index.html', 'css/style.css', 'js/app.js', 'js/board.js', 'js/coach.js', 'js/engine.js', 'js/engine-client.js',
  'js/engine-worker.js', 'js/pieces.js', 'js/puzzles.js', 'js/p2p.js', 'lib/chess.js', 'lib/peerjs.min.js', 'lib/qrcode.mjs', 'lib/jsQR.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// réseau d'abord (toujours la dernière version), cache en secours hors ligne
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
