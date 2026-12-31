// 만료 7일 전(정확히 그날)·당일 알림. 앱 안 카드는 앱을 열 때와 1분마다 확인해요.
import { ALERT_DAYS_BEFORE } from './config.js';
import { daysBetween } from './expiry.js';
import { tr, T } from './i18n.js';
import { fullName } from './brands.js';

export const notifySupported = () => typeof window !== 'undefined' && 'Notification' in window;
export const permission = () => (notifySupported() ? Notification.permission : 'unsupported');

export async function askPermission() {
  if (!notifySupported() || Notification.permission !== 'default') return permission();
  try { return await Notification.requestPermission(); } catch { return 'denied'; }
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
  const name = fullName(p);
  if (d === 0 && !p.notified_d0) return { key: 'notified_d0', msg: T`${name} 오늘 사용기한이 끝나요. 교체해 주세요` };
  if (d === ALERT_DAYS_BEFORE && !p.notified_d7) return { key: 'notified_d7', msg: T`${name} 사용기한이 ${d}일 남았어요` };
  return null;
}

// 휴대폰 알림의 제목과 내용 (서버 푸시도 같은 문구를 써요). 아이폰은 앱 이름을 자동으로 붙여서 제목에는 넣지 않아요
export function pushText(name, isToday, expiry) {
  const [, m, d] = expiry.split('-').map(Number);
  return isToday
    ? { title: T`${name} 오늘까지만 사용하세요`, body: tr('사용기한이 오늘 끝나요. 내일부터는 새 제품으로 바꿔 주세요') }
    : { title: T`${name} 사용기한이 ${ALERT_DAYS_BEFORE}일 남았어요`, body: T`${m}월 ${d}일까지 쓸 수 있어요. 새 제품을 미리 준비해 보세요` };
}

// 오늘 알림 날인 제품을 제품 목록 화면의 알림 카드로 보여 줘요 (한 번 열 때 1번씩).
// 휴대폰 푸시는 매일 오전 8시에 서버만 보내요. 8시가 지나 등록한 제품은 이 카드로만 알려요.
// notified_* 표시는 서버가 푸시를 보냈다는 기록이라 여기서 바꾸지 않아요.
// 여기서 표시하면, 앱을 열기만 해도 오전 8시 푸시가 오지 않게 돼요.
const shownInApp = new Set();
export function showDueAlerts(products, today, inApp) {
  for (const p of products) {
    const a = dueAlert(p, today);
    if (!a) continue;
    const k = `${p.id}:${a.key}:${p.computed_expiry}`;
    if (shownInApp.has(k)) continue;
    shownInApp.add(k);
    inApp(a.msg, p.id);
  }
}
// "알림 기록 초기화"
export const resetShown = () => shownInApp.clear();
