// 오프라인 실행과 알림 클릭 처리
const CACHE = 'pao-v94';
const SHELL = ['./', 'index.html', 'style.css', 'lavender.css', 'manifest.webmanifest', 'icons/icon.svg?v=2', 'icons/icon-192.png?v=2', 'images/alert-example.png', 'fonts/pretendard/pretendard.css',
  // 앱 화면에 쓰는 글자가 든 글꼴 조각. 나머지 조각은 필요할 때 받아요
  'fonts/pretendard/woff2-dynamic-subset/PretendardVariable.subset.72.woff2', 'fonts/pretendard/woff2-dynamic-subset/PretendardVariable.subset.78.woff2', 'fonts/pretendard/woff2-dynamic-subset/PretendardVariable.subset.79.woff2', 'fonts/pretendard/woff2-dynamic-subset/PretendardVariable.subset.80.woff2', 'fonts/pretendard/woff2-dynamic-subset/PretendardVariable.subset.81.woff2', 'fonts/pretendard/woff2-dynamic-subset/PretendardVariable.subset.83.woff2', 'fonts/pretendard/woff2-dynamic-subset/PretendardVariable.subset.85.woff2', 'fonts/pretendard/woff2-dynamic-subset/PretendardVariable.subset.86.woff2', 'fonts/pretendard/woff2-dynamic-subset/PretendardVariable.subset.87.woff2', 'fonts/pretendard/woff2-dynamic-subset/PretendardVariable.subset.88.woff2', 'fonts/pretendard/woff2-dynamic-subset/PretendardVariable.subset.89.woff2', 'fonts/pretendard/woff2-dynamic-subset/PretendardVariable.subset.90.woff2', 'fonts/pretendard/woff2-dynamic-subset/PretendardVariable.subset.91.woff2',
  'fonts/uicons-rr-subset.woff2', 'fonts/uicons-sr-subset.woff2',
  'js/app.js', 'js/logger.js', 'js/nav.js', 'js/config.js', 'js/expiry.js', 'js/sanitize.js', 'js/storage.js', 'js/recognize.js', 'js/notify.js', 'js/categorize.js', 'js/cosmetic.js', 'js/supabase.js', 'js/remote.js', 'js/push.js', 'js/guide.js', 'js/browse.js', 'js/i18n.js', 'js/en.js', 'js/guide-data.js', 'js/trash.js', 'js/uv.js', 'js/plan.js', 'js/agent.js', 'js/art.js', 'js/shelf.js', 'js/brands.js'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== 'pao-prefs').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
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
  e.waitUntil(pushWords(d).then(({ title, body }) => self.registration.showNotification(title, {
    body,
    tag: 'expiry-' + (d.id || Date.now()),
    data: { id: d.id || null },
    icon: 'icons/icon-192.png?v=2',
    badge: 'icons/icon-192.png?v=2',
  })));
});
// 서버는 한국어 문구를 보내요. 앱을 영어로 쓰는 기기에서는 함께 온 값으로 영어 문구를 만들어요 (언어는 js/i18n.js의 shareLang이 적어 둬요)
const CATS_EN = { '스킨·토너': 'Toner', '로션·크림': 'Lotion & cream', '에센스·세럼': 'Serum', '선크림': 'Sunscreen', '클렌저': 'Cleanser', '파운데이션·쿠션': 'Foundation & cushion', '마스카라': 'Mascara', '아이라이너': 'Eyeliner', '립': 'Lip', '파우더·섀도': 'Powder & shadow', '기타': 'Cosmetic' };
async function pushWords(d) {
  const ko = { title: d.title || '화장품 기한 알리미', body: d.body || '사용기한을 확인해 주세요' };
  try {
    const saved = await (await caches.open('pao-prefs')).match('/__lang');
    if (!saved || (await saved.text()) !== 'en') return ko;
    if (d.test) return { title: 'This is a test alert', body: "We'll alert you like this 7 days before and on the day a product expires" };
    if (!d.name || !d.expiry) return { title: 'Cosmetic expiry alert', body: 'Please check your products' };
    const name = CATS_EN[d.name] || d.name;
    const day = new Date(d.expiry + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
    return d.last ? { title: `${name}: last day to use it`, body: 'It expires today. Switch to a new one from tomorrow' }
      : { title: `${name}: 7 days left`, body: `Use it by ${day}. Time to plan a replacement` };
  } catch { return ko; }
}
