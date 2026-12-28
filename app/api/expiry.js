// 화장품 사용기한 계산 API (다른 서비스나 AI가 불러 쓰는 공개 API)
// 예) GET /api/expiry?category=마스카라&opened=2026-12-28  → 만료일 2027-03-28
//   category: 화장품 종류 (js/config.js의 CATEGORIES 또는 아래 영어 이름)
//   opened  : 개봉일 YYYY-MM-DD (2000-01-01부터 오늘까지, 한국 날짜 기준)
//   pao     : (선택) 용기에 적힌 개봉 후 사용기간, 0~60개월. 없으면 종류별 기본값을 써요
//   expiry  : (선택) 용기에 적힌 사용기한 YYYY-MM-DD (2000년~2099년, 개봉일부터 최대 4년, 개봉일이 없으면 오늘부터). 있으면 둘 중 빠른 날이 만료일이에요
// 사용 설명서: /developers (developers/index.html). 입력이나 응답을 바꾸면 그 문서도 같이 고쳐요.
// 계산 규칙은 앱과 같은 js/expiry.js를 써요. 입력값은 저장하거나 로그에 남기지 않아요.
import { CATEGORIES, MAX_SHELF_YEARS } from '../js/config.js';
import { computeExpiry, getDefaultPao, isDate, maxExpiryFrom, statusOf } from '../js/expiry.js';

// 영어로 보내도 되는 종류 이름 (대소문자는 구분하지 않아요)
export const CATEGORY_EN = {
  toner: '스킨·토너', cream: '로션·크림', serum: '에센스·세럼', sunscreen: '선크림', cleanser: '클렌저', foundation: '파운데이션·쿠션',
  mascara: '마스카라', eyeliner: '아이라이너', lip: '립', powder: '파우더·섀도', other: '기타',
};
const toCategory = (v) => (Object.hasOwn(CATEGORY_EN, v.toLowerCase()) ? CATEGORY_EN[v.toLowerCase()] : v);

// 받는 날짜 범위. 9999년처럼 너무 먼 날짜는 계산 결과가 깨져서 막아요
const MIN_DATE = '2000-01-01', MAX_DATE = '2099-12-31';
const inRange = (d) => d >= MIN_DATE && d <= MAX_DATE;

// 요청 값을 검사해요. 문제가 있으면 { error }를 돌려줘요. today는 한국 날짜예요
export function readInput(params, today) {
  const get = (k) => params.get(k)?.trim() || null;
  const categoryText = get('category'), category = categoryText && toCategory(categoryText);
  const opened = get('opened'), expiry = get('expiry'), paoText = get('pao');
  if (category && !CATEGORIES.includes(category)) return { error: `category는 다음 중 하나로 보내 주세요: ${CATEGORIES.join(', ')} (영어: ${Object.keys(CATEGORY_EN).join(', ')})` };
  if (opened && !isDate(opened)) return { error: 'opened(개봉일)는 2026-12-28 같은 실제 날짜로 보내 주세요' };
  if (expiry && !isDate(expiry)) return { error: 'expiry(용기 사용기한)는 2026-12-28 같은 실제 날짜로 보내 주세요' };
  if (opened && !inRange(opened)) return { error: `opened(개봉일)는 ${MIN_DATE}부터 ${MAX_DATE} 사이로 보내 주세요` };
  if (expiry && !inRange(expiry)) return { error: `expiry(용기 사용기한)는 ${MIN_DATE}부터 ${MAX_DATE} 사이로 보내 주세요` };
  // 앱의 등록 화면과 같은 기준이에요: 미래 개봉일과, 개봉일(없으면 오늘)에서 4년 넘게 뒤인 사용기한은 받지 않아요
  if (opened && opened > today) return { error: `opened(개봉일)가 오늘(한국 날짜 ${today})보다 뒤예요` };
  const cap = maxExpiryFrom(opened || today);
  if (expiry && expiry > cap) return { error: `expiry(용기 사용기한)가 ${opened ? '개봉일' : '오늘'}보다 ${MAX_SHELF_YEARS}년 넘게 뒤예요. ${cap}까지 보낼 수 있어요` };
  if (paoText && !(/^\d{1,2}$/.test(paoText) && Number(paoText) <= 60)) return { error: 'pao(개봉 후 사용기간)는 0~60 사이 정수로 보내 주세요' };
  if (!opened && !expiry) return { error: 'opened(개봉일)나 expiry(용기 사용기한) 중 하나는 꼭 보내 주세요' };
  if (!expiry && !paoText && (!category || category === '기타')) return { error: "pao(개봉 후 사용기간)를 보내 주세요. '기타'를 뺀 category를 보내면 기본값으로 계산해요" };
  return { category, opened, expiry, pao: paoText === null ? null : Number(paoText) };
}

// 종류별 기본 사용기간. 기준값은 DB categories 한 곳이라 공개 키로 읽어 와요
async function loadDefaults(env) {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim();
  const key = (env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || '').trim();
  if (!url || !key) throw new Error('Supabase 설정이 없어요');
  const r = await fetch(`${url}/rest/v1/categories?select=name,default_pao_months`, { headers: { apikey: key }, signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`Supabase 조회 실패 (${r.status})`);
  return Object.fromEntries((await r.json()).map((c) => [c.name, c.default_pao_months]));
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*'); // 다른 사이트의 화면에서도 부를 수 있어요
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'GET만 허용돼요' });
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 한국 날짜
  const input = readInput(new URL(req.url, 'http://x').searchParams, today);
  if (input.error) return res.status(400).json({ ok: false, error: input.error });

  const { category, opened, expiry, pao } = input;
  let usedPao = pao, basis = null;
  if (pao === null && opened && category) {
    try { usedPao = getDefaultPao(category, await loadDefaults(process.env)); }
    catch (e) {
      console.error('[expiry]', e.name === 'TimeoutError' ? 'timeout' : e.message);
      return res.status(502).json({ ok: false, error: '종류별 기본 사용기간을 불러오지 못했어요. pao를 직접 보내면 계산할 수 있어요' });
    }
    if (usedPao === null && !expiry) return res.status(502).json({ ok: false, error: '이 종류의 기본 사용기간이 없어요. pao를 직접 보내 주세요' });
    if (usedPao !== null) basis = `개봉일 + 기본값(${category} ${usedPao}개월)`;
  }

  const r = computeExpiry({ category, opened_date: opened, expiry_date: expiry, pao_months: usedPao }, {});
  const { days, status } = statusOf(r.date, today);
  const byPao = r.basis.startsWith('개봉일'); // 개봉 후 사용기간으로 정해진 만료일인지 (아니면 용기 사용기한)
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    ok: true,
    category,
    expiry_date: r.date,
    days_left: days,                       // 오늘(한국 날짜)부터 남은 일수. 지났으면 음수
    expired: status === 'expired',
    basis: byPao && basis ? basis : r.basis,
    pao_months: byPao ? usedPao : null,    // 만료일 계산에 쓴 사용기간만 알려요
    pao_source: byPao ? (basis ? 'default' : 'given') : null, // default면 제품 표시가 아니라 종류별 기본값이에요
  });
}
