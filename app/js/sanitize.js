// AI 응답을 앱에서 쓰기 전에 검사·정리합니다. (서버와 브라우저가 같이 씀)
import { CATEGORIES } from './config.js';
import { isDate } from './expiry.js';

const FIELDS = ['product_name', 'category', 'expiry_date', 'pao_months'];

export function sanitizeRecognition(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const unc = new Set(Array.isArray(r.uncertain_fields) ? r.uncertain_fields.filter((f) => FIELDS.includes(f)) : []);
  const out = { is_cosmetic: r.is_cosmetic !== false, product_name: null, category: '기타', expiry_date: null, expiry_precision: null, pao_months: null, uncertain_fields: [] };

  if (typeof r.product_name === 'string' && r.product_name.trim()) out.product_name = r.product_name.trim().slice(0, 60);

  if (CATEGORIES.includes(r.category)) out.category = r.category;
  else unc.add('category');

  // 사용기한: YYYY-MM-DD 또는 YYYY-MM 만 받음. 제조번호처럼 날짜가 아닌 값은 버림.
  let exp = typeof r.expiry_date === 'string' ? r.expiry_date.trim() : null;
  let precision = r.expiry_precision === 'month' ? 'month' : 'day';
  if (exp && /^\d{4}-\d{2}$/.test(exp)) { exp += '-01'; precision = 'month'; }
  if (exp && precision === 'month' && /^\d{4}-\d{2}-\d{2}$/.test(exp)) exp = exp.slice(0, 8) + '01';
  if (exp && isDate(exp)) {
    const y = Number(exp.slice(0, 4));
    if (y >= 2015 && y <= 2045) {
      out.expiry_date = exp;
      out.expiry_precision = precision;
      if (precision === 'month') unc.add('expiry_date'); // 연·월만 → 1일로 채우고 확인 필요
    } else unc.add('expiry_date');
  } else if (r.expiry_date != null && r.expiry_date !== '') unc.add('expiry_date');

  const pao = Number(r.pao_months);
  if (r.pao_months != null && Number.isInteger(pao) && pao >= 1 && pao <= 60) out.pao_months = pao;
  else if (r.pao_months != null && r.pao_months !== '') unc.add('pao_months');

  out.uncertain_fields = [...unc];
  // 화장품이 아니면 읽은 값을 쓰지 않아요 (연고 사진에 이름·사용기한이 채워지던 문제)
  if (!out.is_cosmetic) Object.assign(out, { product_name: null, category: '기타', expiry_date: null, expiry_precision: null, pao_months: null, uncertain_fields: [] });
  return out;
}
