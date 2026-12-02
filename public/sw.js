/* Service worker: makes the app installable and shows a friendly page when the server cannot be reached.
   It never stores anything from /api (your accounting data). Pages and scripts are fetched fresh when online,
   so an update on the server reaches everyone the next time they open the app. */
const CACHE = 'tcn-shell-v1';
const SHELL = ['/offline.html', '/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (r.mode === 'navigate') e.respondWith(fetch(r).catch(() => caches.match('/offline.html')));
});
