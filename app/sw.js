// 오프라인 실행과 알림 클릭 처리
const CACHE = 'pao-v74';
const SHELL = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'icons/icon.svg?v=2', 'icons/icon-192.png?v=2', 'images/alert-example.png', 'fonts/ChironGoRoundTC.woff2', 'fonts/uicons-rr-subset.woff2', 'fonts/uicons-sr-subset.woff2',
  'js/app.js', 'js/logger.js', 'js/config.js', 'js/expiry.js', 'js/sanitize.js', 'js/storage.js', 'js/recognize.js', 'js/notify.js', 'js/categorize.js', 'js/cosmetic.js', 'js/supabase.js', 'js/remote.js', 'js/push.js', 'js/guide.js', 'js/guide-data.js', 'js/trash.js'];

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
// 서버(매일 오전 8시)에서 온 웹 푸시를 알림으로 보여 줘요
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data?.text() }; }
  const title = d.title || '화장품 기한 알리미';
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || '사용기한을 확인해 주세요',
    tag: 'expiry-' + (d.id || Date.now()),
    data: { id: d.id || null },
    icon: 'icons/icon-192.png?v=2',
    badge: 'icons/icon-192.png?v=2',
  }));
});
