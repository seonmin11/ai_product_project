// 오프라인 실행과 알림 클릭 처리
const CACHE = 'pao-v53';
const SHELL = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'fonts/ChironGoRoundTC.woff2', 'fonts/uicons-rr-subset.woff2',
  'js/app.js', 'js/config.js', 'js/expiry.js', 'js/sanitize.js', 'js/storage.js', 'js/recognize.js', 'js/notify.js', 'js/categorize.js', 'js/cosmetic.js', 'js/supabase.js', 'js/remote.js'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// 네트워크 우선, 안 되면 캐시 (API 요청은 캐시하지 않음)
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.startsWith('/api/') || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const id = e.notification.data?.id;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const c = list[0];
    if (c) { c.postMessage({ type: 'focus', id }); return c.focus(); }
    return self.clients.openWindow('./?focus=' + encodeURIComponent(id || ''));
  }));
});
