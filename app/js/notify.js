// 만료 7일 전(정확히 그날)·당일 알림. 앱을 열 때와 1분마다 확인해요.
import { APP_NAME, ALERT_DAYS_BEFORE } from './config.js';
import { daysBetween } from './expiry.js';

export const notifySupported = () => typeof window !== 'undefined' && 'Notification' in window;
export const permission = () => (notifySupported() ? Notification.permission : 'unsupported');

export async function askPermission() {
  if (!notifySupported() || Notification.permission !== 'default') return permission();
  try { return await Notification.requestPermission(); } catch { return 'denied'; }
}

async function systemNotify(body, id, onClick) {
  if (permission() !== 'granted') return false;
  try {
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (reg) { await reg.showNotification(APP_NAME, { body, tag: id + body.length, data: { id }, icon: 'icons/icon-192.png' }); return true; }
    const n = new Notification(APP_NAME, { body, tag: id, icon: 'icons/icon-192.png' });
    n.onclick = () => { window.focus(); onClick(id); n.close(); };
    return true;
  } catch { return false; }
}

// 오늘이 알림 날(만료 정확히 7일 전 또는 당일)인지
export function isDueDay(p, today) {
  if (!p?.computed_expiry) return false;
  const d = daysBetween(today, p.computed_expiry);
  return d === 0 || d === ALERT_DAYS_BEFORE;
}

// 오늘 보낼 알림 문구. 만료 정확히 7일 전 하루, 만료일 당일 하루만 (그 외 날짜에는 없음)
export function dueAlert(p, today) {
  if (!p.computed_expiry) return null;
  const d = daysBetween(today, p.computed_expiry);
  const name = p.product_name || p.category;
  if (d === 0 && !p.notified_d0) return { key: 'notified_d0', msg: `${name} 오늘 사용기한이 끝나요. 교체해 주세요` };
  if (d === ALERT_DAYS_BEFORE && !p.notified_d7) return { key: 'notified_d7', msg: `${name} 사용기한이 ${d}일 남았어요` };
  return null;
}

// products를 직접 고쳐서 notified_d7 / notified_d0 를 표시하고, 바뀐 게 있으면 true
// serverPush: 이 기기가 서버 웹 푸시(매일 오전 8시)를 받는 중이면, 기록(notified_*)은 서버가 남기므로
//             여기서는 앱 안 알림 카드만 보여 주고 기록·시스템 알림은 하지 않아요 (중복 방지)
const shownInApp = new Set();
export async function checkAndNotify(products, today, { inApp, onClick, serverPush = false }) {
  let changed = false;
  for (const p of products) {
    const a = dueAlert(p, today);
    if (!a) continue;
    if (serverPush) {
      const k = `${p.id}:${a.key}:${today}`;
      if (!shownInApp.has(k)) { shownInApp.add(k); inApp(a.msg, p.id); }
      continue;
    }
    p[a.key] = true;
    changed = true;
    await systemNotify(a.msg, p.id, onClick);
    inApp(a.msg, p.id); // 알림 권한이 없어도 앱 안에서는 항상 보여 줘요
  }
  return changed;
}
