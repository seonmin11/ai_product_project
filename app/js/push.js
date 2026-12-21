// 웹 푸시 (앱을 열지 않아도 매일 오전 8시에 만료 7일 전·당일 알림)
// 알림을 켜면 이 기기의 "알림 발송용 주소와 암호화 키"만 Supabase에 저장해요. 이름·이메일은 저장하지 않아요.
// 알림을 끄거나 로그아웃하면 이 기기의 등록을 지워요.
import { supabase, appConfig } from './supabase.js';

const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

export function pushSupport() {
  if (!('serviceWorker' in navigator) || !('Notification' in window) || !('PushManager' in window)) {
    if (isIOS() && !isStandalone()) return { ok: false, reason: '아이폰은 Safari 공유 버튼 → "홈 화면에 추가"로 설치한 앱에서만 알림을 받을 수 있어요' };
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
  const reg = await navigator.serviceWorker.getRegistration();
  if (reg) return reg;
  await navigator.serviceWorker.register('sw.js');
  return navigator.serviceWorker.ready;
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

// 이 기기가 지금 서버 알림을 받는 중인지
export async function pushActive() {
  if (!pushSupport().ok || Notification.permission !== 'granted') return false;
  const reg = await navigator.serviceWorker.getRegistration();
  return !!(await reg?.pushManager.getSubscription());
}
