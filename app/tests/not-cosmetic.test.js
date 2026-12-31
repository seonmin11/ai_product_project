// 버그 3: 화장품이 아닌 사진(피부 연고 등)에 값이 채워지면 안 돼요 (2026-12-23)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localCosmeticCheck } from '../js/cosmetic.js';
import { sanitizeRecognition } from '../js/sanitize.js';

test('확실한 의약품 표시·이름은 화장품 아님', () => {
  for (const n of ['후시딘 연고', '마데카솔 케어 연고', '리도멕스 크림', '일반의약품 크림', '인공눈물']) assert.equal(localCosmeticCheck(n), 'no', n);
});
test("'연고' 같은 단어만으로는 막지 않고 AI에게 물어봐요", () => {
  assert.equal(localCosmeticCheck('더마 연고 크림'), 'unknown');
});
test('제약회사 브랜드 화장품·약산성 등은 화장품', () => {
  for (const n of ['마데카 크림', '시카 크림', '약산성 클렌저', '수분 크림']) assert.equal(localCosmeticCheck(n), 'yes', n);
});
test('AI가 화장품 아님이라고 하면 읽은 이름·날짜를 버려요', () => {
  const r = sanitizeRecognition({ is_cosmetic: false, product_name: '마데카솔 케어 연고', category: '기타', expiry_date: '2028-01-01', expiry_precision: 'month', pao_months: null, uncertain_fields: ['expiry_date'] });
  assert.deepEqual(r, { is_cosmetic: false, brand: null, product_name: null, category: '기타', expiry_date: null, expiry_precision: null, pao_months: null, uncertain_fields: [] });
});
