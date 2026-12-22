// 웹 푸시 (앱을 열지 않아도 매일 오전 8시에 만료 7일 전·당일 알림)
// 알림을 켜면 이 기기의 "알림 발송용 주소와 암호화 키"만 Supabase에 저장해요. 이름·이메일은 저장하지 않아요.
// 알림을 끄거나 로그아웃하면 이 기기의 등록을 지워요.
import { supabase, appConfig } from './supabase.js';

const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

// 아이폰 사파리: 홈 화면에 추가하기 전이라 알림을 켤 수 없는 상태
export const needsInstall = () => isIOS() && !isStandalone();

export function pushSupport() {
  if (!('serviceWorker' in navigator) || !('Notification' in window) || !('PushManager' in window)) {
    if (needsInstall()) return { ok: false, reason: '아이폰은 Safari 공유 버튼 → "홈 화면에 추가"로 설치한 앱에서만 알림을 받을 수 있어요' };
    return { ok: false, reason: '이 브라우저는 알림을 지원하지 않아요' };
  }
  if (!appConfig.vapidPublicKey) return { ok: false, reason: '서버 알림 설정(VAPID_PUBLIC_KEY)이 아직 없어요' };
  return { ok: true };
}

const toBytes = (b64u) => {
  const s = atob(b64u.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64u.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
const sameKey = (a, b) => a && b && a.byteLength === b.byteLength && new Uint8Array(a).every((v, i) => v === b[i]);

async function registration() {
  if (!(await navigator.serviceWorker.getRegistration())) await navigator.serviceWorker.register('sw.js');
  return navigator.serviceWorker.ready; // 설치가 끝난 뒤에만 알림을 등록할 수 있어요
}

async function subscribe(reg) {
  const appKey = toBytes(appConfig.vapidPublicKey);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options?.applicationServerKey, appKey)) { await sub.unsubscribe(); sub = null; } // 서버 키가 바뀐 경우
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey });
  const j = sub.toJSON();
  const { error } = await supabase.rpc('register_push_subscription', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
  if (error) throw new Error('알림 등록을 저장하지 못했어요: ' + error.message);
  return sub;
}

// "알림 켜기" 버튼 (버튼을 누른 그 순간에 호출해야 iPhone에서 권한 창이 떠요)
export async function enablePush() {
  const s = pushSupport();
  if (!s.ok) throw new Error(s.reason);
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied' ? '알림이 차단돼 있어요. 기기 설정에서 이 앱의 알림을 허용해 주세요' : '알림을 허용하지 않았어요');
  await subscribe(await registration());
}

// 앱을 열 때: 이미 허용한 기기라면 지금 로그인한 계정으로 조용히 다시 등록해요
export async function syncPush() {
  if (!pushSupport().ok || Notification.permission !== 'granted') return false;
  try { await subscribe(await registration()); return true; } catch (e) { console.warn('[알림]', e.message); return false; }
}

// "알림 끄기" 또는 로그아웃: 이 기기 등록 삭제
export async function disablePush() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (!sub) return;
    await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    await sub.unsubscribe();
  } catch (e) { console.warn('[알림 끄기]', e.message); }
}

// 로그인 토큰을 붙여 알림 서버를 불러요
async function callPushApi(path, body) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('로그인이 필요해요');
  let r;
  try {
    r = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify(body),
    });
  } catch { throw new Error('서버에 연결할 수 없어요. 인터넷 연결을 확인해 주세요'); }
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(j.error || '알림을 보내지 못했어요');
  return j;
}

// "테스트 알림 보내기": 서버가 이 기기로 확인용 알림을 바로 보내요
export async function sendTestPush() {
  const sub = await (await registration()).pushManager.getSubscription();
  if (!sub) throw new Error('알림을 껐다가 다시 켜 주세요');
  await callPushApi('/api/test-push', { endpoint: sub.endpoint });
}

// 오전 8시 발송이 지난 뒤 저장한 제품: 서버가 확인하고 오늘 알림을 바로 보내요. 이미 알린 상태가 되면 true
const tries = new Map(); // 실패가 이어질 때 1분마다 계속 부르지 않게 제품·만료일마다 3번까지만
export async function pushDueNow(p, todayYmd) {
  const k = `${p.id}:${p.computed_expiry}:${todayYmd}`;
  const n = tries.get(k) || 0;
  if (n >= 3) return false;
  tries.set(k, n + 1);
  try {
    const { result } = await callPushApi('/api/push-now', { id: p.id });
    if (result === 'early') tries.set(k, n); // 아직 오전 8시 발송 전이에요. 나중에 다시 확인해요
    if (result === 'sent' || result === 'already') { tries.delete(k); return true; }
  } catch (e) { console.warn('[알림]', e.message); }
  return false;
}

// 이 기기가 지금 서버 알림을 받는 중인지
export async function pushActive() {
  if (!pushSupport().ok || Notification.permission !== 'granted') return false;
  const reg = await navigator.serviceWorker.getRegistration();
  return !!(await reg?.pushManager.getSubscription());
}
