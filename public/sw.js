/* Service worker: makes the app installable and shows a friendly page when the server cannot be reached.
   It never stores anything from /api (your accounting data). Pages and scripts are fetched fresh when online,
   so an update on the server reaches everyone the next time they open the app. */
const CACHE = 'tcn-shell-v3';
const SHELL = ['/offline.html', '/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
/* A message or task arrived while the app was closed or in the background. Nothing is shown if the app is open in front of the person. */
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch (x) { /* plain text or empty */ }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    if (cs.some(c => c.visibilityState === 'visible' && c.focused)) return;
    return self.registration.showNotification(d.title || 'New alert', { body: d.body || '', tag: d.tag || 'tcn', icon: '/icon-192.png', badge: '/icon-192.png', data: d, renotify: true });
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => { const c = cs[0]; if (c) { if ((e.notification.data || {}).type === 'chat') c.postMessage({ type: 'openChat', id: e.notification.data.channel }); return c.focus(); } return self.clients.openWindow('/'); }));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (r.mode === 'navigate') e.respondWith(fetch(r).catch(() => caches.match('/offline.html')));
});
