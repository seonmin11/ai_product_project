// 둘러보기: 한글 검색어를 영어로 바꾸기, 언어별 제품 이름 (2026-12-24)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { altQuery, productName, brandName } from '../js/browse.js';

test('한글 검색어로 해외 제품도 찾게 영어 검색어를 만들어요', () => {
  assert.equal(altQuery('더블세럼'), 'doubleserum');
  assert.equal(altQuery('클라랑스 세럼'), '클라랑스 serum');
  assert.equal(altQuery(' 선크림 '), 'sun');
  assert.equal(altQuery('double serum'), null);
  assert.equal(altQuery(''), null);
});
test('번역한 이름이 없으면 원래 이름을 보여 줘요', () => {
  const p = { name_ko: null, name_en: 'Mineral enhancer pink', name_original: 'Embellisseur Minéral rose', brand_ko: '부르조아', brand_en: null, brand_original: 'Bourjois' };
  assert.equal(productName(p, false), 'Embellisseur Minéral rose');
  assert.equal(productName(p, true), 'Mineral enhancer pink');
  assert.equal(brandName(p, false), '부르조아');
  assert.equal(brandName(p, true), 'Bourjois');
});
