// 휴지통: 며칠 뒤 자동으로 지워지는지 계산해요. (실제 삭제는 Supabase 예약 작업 delete-old-trash가 해요 → db/trash.sql)
import { TRASH_DAYS } from './config.js';
import { daysBetween } from './expiry.js';
import { tr, T, isEn, monthName } from './i18n.js';

// 서버 시각(timestamptz) → 한국 날짜 YYYY-MM-DD
export const kstDay = (iso) => new Date(new Date(iso).getTime() + 9 * 3600e3).toISOString().slice(0, 10);

export function trashInfo(discardedAt, now = new Date().toISOString()) {
  const day = kstDay(discardedAt);
  const left = Math.max(0, TRASH_DAYS - daysBetween(day, kstDay(now)));
  const [, m, d] = day.split('-').map(Number);
  return { left, text: T`${isEn ? `${monthName(m)} ${d}` : `${m}월 ${d}일`} 삭제 · ${left ? T`${left}일 남음` : tr('곧 자동으로 지워져요')}` };
}
