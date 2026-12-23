// 만료일 계산 (화장품법 제10조, 시행규칙 별표4 기준)
// 날짜는 모두 'YYYY-MM-DD' 문자열로 다룹니다.
import { ALERT_DAYS_BEFORE, UNOPENED_MONTHS, MAX_SHELF_YEARS } from './config.js';

// 카테고리 기본 PAO(개월). 기준값은 DB categories.default_pao_months 한 곳이에요.
// remote.js가 카테고리를 불러올 때 setDefaultPao()로 채워요. 불러오기 전에는 비어 있어요.
let defaultPao = {};
export function setDefaultPao(map) { defaultPao = { ...map }; }
// '기타'는 향수·샴푸·바디 등이 섞여 있어 근거 있는 기본 사용기간이 없어요 (선민 2026-12-22: 비워 두고 직접 입력)
export const NO_DEFAULT_CATEGORY = '기타';
// 카테고리의 기본 PAO. '기타'이거나 값이 없으면 null (다른 카테고리 값으로 대신 채우지 않아요)
export function getDefaultPao(category, map = defaultPao) {
  if (!category || category === NO_DEFAULT_CATEGORY) return null;
  return map[category] ?? null;
}

export function parseYMD(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

const fmt = (dt) => dt.toISOString().slice(0, 10);
export const isDate = (s) => parseYMD(s) !== null;

// 개월 단위 더하기. 2026-12-17 + 12 = 2027-12-17
// 다음 달에 같은 날이 없으면 그 달 말일로 맞춤 (예: 1/31 + 1개월 = 2/28)
export function addMonths(s, n) {
  const d = parseYMD(s);
  if (!d) return null;
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + n;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return fmt(new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last))));
}

// a에서 b까지 남은 날 수 (b가 미래면 양수)
export function daysBetween(a, b) {
  return Math.round((parseYMD(b) - parseYMD(a)) / 86400000);
}

// 기기의 "오늘" (UTC가 아니라 현지 날짜)
export function localToday(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

// PAO는 0~60개월 (0 = 개봉 당일 만료, DB 제약과 같음). 범위를 벗어나면 없는 값으로 봐요.
function validPao(v) {
  const n = Number(v);
  return v !== null && v !== '' && Number.isInteger(n) && n >= 0 && n <= 60 ? n : null;
}

/**
 * 제품 정보로 만료일을 계산합니다.
 * 반환: { state: 'ok' | 'pending' | 'need_input', date: 'YYYY-MM-DD' | null, basis: string }
 *  - pending: 사용기한 없음 + PAO 있음 + 미개봉 → 개봉일 입력 전까지 계산 대기
 *  - need_input: 사용기한·PAO 모두 없음 → 사용자에게 직접 입력 요청
 */
export function computeExpiry(p, defaults = defaultPao) {
  const exp = isDate(p.expiry_date) ? p.expiry_date : null;
  const opened = isDate(p.opened_date) ? p.opened_date : null;
  const pao = validPao(p.pao_months);

  // 1·2. 사용기한 O + 개봉함 → 사용기한과 (개봉일 + PAO 또는 기본 PAO) 중 빠른 날
  if (exp && opened) {
    const usedPao = pao ?? getDefaultPao(p.category, defaults);
    // 기본값을 아직 못 불러왔으면 용기 사용기한만으로 계산해요
    const fromOpen = usedPao !== null ? addMonths(opened, usedPao) : null;
    if (fromOpen && fromOpen < exp) {
      const basis = pao !== null
        ? `개봉일 + PAO ${pao}개월`
        : `개봉일 + 기본값(${p.category || '기타'} ${usedPao}개월)`;
      return { state: 'ok', date: fromOpen, basis };
    }
    return { state: 'ok', date: exp, basis: '용기 사용기한' };
  }
  // 3. 사용기한 O + 미개봉 → 사용기한
  if (exp) return { state: 'ok', date: exp, basis: '용기 사용기한 (미개봉)' };
  // 4. 사용기한 X + PAO O + 개봉함 → 개봉일 + PAO
  if (pao !== null && opened) return { state: 'ok', date: addMonths(opened, pao), basis: `개봉일 + PAO ${pao}개월` };
  // 5. 사용기한 X + PAO O + 미개봉 → 계산 대기
  if (pao !== null) return { state: 'pending', date: null, basis: `개봉하면 개봉일을 입력해 주세요. 보통 개봉 전 제조일로부터 ${UNOPENED_MONTHS}개월이 사용기한이에요.` };
  // 6. 사용기한 X + PAO X → 직접 입력 요청 (입력했으면 그 날짜 사용)
  if (isDate(p.manual_expiry)) return { state: 'ok', date: p.manual_expiry, basis: '직접 입력한 만료일' };
  return { state: 'need_input', date: null, basis: '사용기한이나 PAO를 입력하거나, 만료일을 직접 입력해 주세요' };
}

// 오늘 기준 상태: expired(빨강) / soon(주황) / ok(초록) / pending(회색)
export function statusOf(expiryDate, today, alertDays = ALERT_DAYS_BEFORE) {
  if (!expiryDate) return { status: 'pending', days: null, label: '계산 대기' };
  const days = daysBetween(today, expiryDate);
  const label = days > 0 ? `D-${days}` : days === 0 ? 'D-day' : `만료 +${-days}일`;
  const status = days < 0 ? 'expired' : days <= alertDays ? 'soon' : 'ok';
  return { status, days, label };
}

// 개봉일(없으면 기준일)에서 최대 사용기간(4년)을 더한 날. 사용기한·만료일은 이 날보다 뒤일 수 없어요.
export function maxExpiryFrom(base, years = MAX_SHELF_YEARS) { return addMonths(base, years * 12); }
