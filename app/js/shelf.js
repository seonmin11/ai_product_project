// 홈의 "이번 달 만료 예정"과 내 화장품의 검색·필터 규칙 (화면과 떼어 두고 테스트해요)
import { statusOf } from './expiry.js';
import { brandMatches } from './brands.js';

export const sortKey = (p) => p.computed_expiry || '9999-99-99';
export const byExpiry = (a, b) => sortKey(a).localeCompare(sortKey(b)) || String(a.created_at).localeCompare(String(b.created_at));

// 오늘부터 이번 달 마지막 날까지 만료되는 제품. 이미 만료된 제품은 '만료' 카드에서 세요
export const thisMonth = (products, today) => products.filter((p) => p.computed_expiry && p.computed_expiry >= today && p.computed_expiry.slice(0, 7) === today.slice(0, 7)).sort(byExpiry);
// 이번 달에 없을 때 알려 줄, 그다음으로 만료되는 제품
export const nextUp = (products, today) => products.filter((p) => p.computed_expiry && p.computed_expiry >= today).sort(byExpiry)[0] || null;

export function counts(products, today) {
  const st = products.map((p) => statusOf(p.computed_expiry, today).status);
  return { all: st.length, soon: st.filter((s) => s === 'soon').length, expired: st.filter((s) => s === 'expired').length };
}

const plain = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');
// status: '' | 'soon' | 'expired', category: '' | 카테고리 이름, names: 검색할 때 카테고리의 화면 이름도 보려고 받아요
export function filterProducts(products, { q = '', status = '', category = '' }, today, names = (c) => c) {
  const word = plain(q);
  return products.filter((p) => (!category || p.category === category)
    && (!status || statusOf(p.computed_expiry, today).status === status)
    && (!word || plain(p.product_name).includes(word) || brandMatches(p, q) || plain(names(p.category)).includes(word))).sort(byExpiry);
}
