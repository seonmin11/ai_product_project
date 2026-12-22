// 만료 7일 전(정확히 그날)·당일 알림. 앱을 열 때와 1분마다 확인해요.
import { ALERT_DAYS_BEFORE } from './config.js';
import { daysBetween } from './expiry.js';

export const notifySupported = () => typeof window !== 'undefined' && 'Notification' in window;
export const permission = () => (notifySupported() ? Notification.permission : 'unsupported');

export async function askPermission() {
  if (!notifySupported() || Notification.permission !== 'default') return permission();
  try { return await Notification.requestPermission(); } catch { return 'denied'; }
}

async function systemNotify(title, body, id, onClick) {
  if (permission() !== 'granted') return false;
  try {
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (reg) { await reg.showNotification(title, { body, tag: 'expiry-' + id, data: { id }, icon: 'icons/icon-192.png' }); return true; }
    const n = new Notification(title, { body, tag: id, icon: 'icons/icon-192.png' });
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

// 휴대폰 알림의 제목과 내용 (서버 푸시도 같은 문구를 써요). 아이폰은 앱 이름을 자동으로 붙여서 제목에는 넣지 않아요
export function pushText(name, isToday, expiry) {
  const [, m, d] = expiry.split('-').map(Number);
  return isToday
    ? { title: `${name} 오늘까지만 사용하세요`, body: '사용기한이 오늘 끝나요. 내일부터는 새 제품으로 바꿔 주세요' }
    : { title: `${name} 사용기한이 ${ALERT_DAYS_BEFORE}일 남았어요`, body: `${m}월 ${d}일까지 쓸 수 있어요. 새 제품을 미리 준비해 보세요` };
}

// 앱을 열었을 때 오늘 알림을 앱 안 카드로 보여 줘요 (한 번 열 때 1번씩).
// notified_* 표시는 서버가 푸시를 보냈다는 기록이라 여기서 바꾸지 않아요.
// 여기서 표시하면, 알림을 켜지 않은 기기에서 앱을 열기만 해도 휴대폰 푸시가 오지 않게 돼요.
// serverPush: 이 기기가 서버 푸시를 받는 중이면 시스템 알림은 서버에 맡겨요 (중복 방지)
const shownInApp = new Set();
const NKEY = 'pao.notified.v1'; // 이 기기에서 직접 띄운 시스템 알림 기록
const readNotified = () => { try { return JSON.parse(localStorage.getItem(NKEY)) || []; } catch { return []; } };
export async function checkAndNotify(products, today, { inApp, onClick, serverPush = false }) {
  for (const p of products) {
    const a = dueAlert(p, today);
    if (!a) continue;
    const k = `${p.id}:${a.key}:${p.computed_expiry}`;
    if (shownInApp.has(k)) continue;
    shownInApp.add(k);
    inApp(a.msg, p.id); // 알림 권한이 없어도 앱 안에서는 항상 보여 줘요
    if (serverPush || readNotified().includes(k)) continue;
    const { title, body } = pushText(p.product_name || p.category, a.key === 'notified_d0', p.computed_expiry);
    if (await systemNotify(title, body, p.id, onClick)) {
      try { localStorage.setItem(NKEY, JSON.stringify([...readNotified(), k].slice(-200))); } catch { /* 저장소가 막힌 환경 */ }
    }
  }
}
// "알림 기록 초기화"
export function resetNotified() {
  shownInApp.clear();
  try { localStorage.removeItem(NKEY); } catch { /* 저장소가 막힌 환경 */ }
}
