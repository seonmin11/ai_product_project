// '기타' 종류는 기본 사용기간을 채우지 않아요 (선민 2026-12-22)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeExpiry, getDefaultPao, setDefaultPao } from '../js/expiry.js';

setDefaultPao({ '로션·크림': 12, '마스카라': 3, '기타': 12 });

test("'기타'는 DB에 값이 있어도 기본값이 없어요", () => {
  assert.equal(getDefaultPao('기타'), null);
  assert.equal(getDefaultPao(''), null);
  assert.equal(getDefaultPao('없는 종류'), null); // 다른 종류 값으로 대신 채우지 않음
  assert.equal(getDefaultPao('마스카라'), 3);
});

test("'기타' + 사용기한·PAO 없음 → 직접 입력 요청(저장 막힘)", () => {
  const r = computeExpiry({ category: '기타', opened_date: '2026-12-22', expiry_date: null, pao_months: null });
  assert.equal(r.state, 'need_input');
});

test("'기타' + 용기 사용기한만 있음 → 사용기한 그대로 (12개월로 앞당기지 않음)", () => {
  const r = computeExpiry({ category: '기타', opened_date: '2026-12-22', expiry_date: '2029-01-01', pao_months: null });
  assert.equal(r.date, '2029-01-01');
});

test("'기타' + 직접 입력한 PAO → 그 값으로 계산", () => {
  const r = computeExpiry({ category: '기타', opened_date: '2026-12-22', expiry_date: null, pao_months: 36 });
  assert.equal(r.date, '2029-12-22');
});

test('다른 종류는 기본값을 그대로 써요', () => {
  const r = computeExpiry({ category: '로션·크림', opened_date: '2026-12-22', expiry_date: '2029-01-01', pao_months: null });
  assert.equal(r.date, '2027-12-22');
});
