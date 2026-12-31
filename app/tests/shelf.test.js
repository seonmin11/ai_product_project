import { test } from 'node:test';
import assert from 'node:assert/strict';
import { thisMonth, nextUp, counts, filterProducts } from '../js/shelf.js';
const P = (id, product_name, category, computed_expiry) => ({ id, product_name, category, computed_expiry, created_at: '2026-01-01' });
const L = [P('a', '수분 크림', '로션·크림', '2026-12-31'), P('b', '립스틱', '립', '2026-12-10'), P('c', '보습 립밤', '립', '2027-01-05'), P('d', '토너', '스킨·토너', null), P('e', '선크림', '선크림', '2026-12-30'), P('f', '쿠션', '파운데이션·쿠션', '2027-12-30')];
const ids = (l) => l.map((p) => p.id).join('');
const T = '2026-12-30';
test('이번 달 만료 예정: 오늘부터 말일까지, 지난 것과 내년 같은 달은 빼요', () => assert.equal(ids(thisMonth(L, T)), 'ea'));
test('다음 만료 제품', () => { assert.equal(nextUp(L, '2027-01-01').id, 'c'); assert.equal(nextUp([L[3]], T), null); });
test('요약 숫자', () => assert.deepEqual(counts(L, T), { all: 6, soon: 3, expired: 1 }));
test('검색·필터를 함께 써요', () => {
  assert.equal(ids(filterProducts(L, {}, T)), 'beacfd');
  assert.equal(ids(filterProducts(L, { category: '립' }, T)), 'bc');
  assert.equal(ids(filterProducts(L, { category: '립', status: 'expired' }, T)), 'b');
  assert.equal(ids(filterProducts(L, { q: ' 수분크림' }, T)), 'a');
  assert.equal(ids(filterProducts(L, { q: '토너' }, T)), 'd');
  assert.equal(ids(filterProducts(L, { q: '없는 이름' }, T)), '');
});
