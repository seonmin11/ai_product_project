// 만료 알림 공통 규칙 (서버 전용): 매일 오전 8시 발송(send-push)과 저장 직후 발송(push-now)이 함께 써요.
import { ALERT_DAYS_BEFORE } from '../js/config.js';

// 한국시간 날짜 (base가 있으면 그 날짜 기준)
export const kstDate = (base, addDays = 0, now = Date.now()) => {
  const d = base ? new Date(base + 'T00:00:00Z') : new Date(now + 9 * 3600e3);
  d.setUTCDate(d.getUTCDate() + addDays);
  return d.toISOString().slice(0, 10);
};
// 오늘 오전 8시 발송이 끝났는지. 발송 중인 제품을 동시에 건드리지 않도록 2분 여유를 둬요
export const dailyRunDone = (now = Date.now()) => new Date(now + 9 * 3600e3).toISOString().slice(11, 16) >= '08:02';

export const expiryBody = (name, isToday) => (isToday ? `${name} 오늘 사용기한이 끝나요. 교체해 주세요` : `${name} 사용기한이 ${ALERT_DAYS_BEFORE}일 남았어요`);
