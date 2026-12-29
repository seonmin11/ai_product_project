// 둘러보기: 한글 검색어를 영어로 바꾸기, 언어별 제품 이름 (2026-12-24)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { altQuery, productName, brandName, countryName, countryList } from '../js/browse.js';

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
test('국가 이름을 화면 언어로 보여 주고, 한국을 맨 앞에 둬요', () => {
  assert.equal(countryName('KR', 'ko'), '한국');
  assert.equal(countryName('FR', 'en'), 'France');
  assert.equal(countryName('HK', 'ko'), '홍콩');
  assert.equal(countryName(null), '');
  assert.deepEqual(countryList([{ country: 'FR', n: 7438 }, { country: 'US', n: 3803 }, { country: 'KR', n: 328 }, { country: 'MT', n: 1 }]).map((r) => r.country), ['KR', 'FR', 'US']);
});
test('국내 브랜드는 한글 이름을 DB의 영어 이름으로 바꿔 찾아요', () => {
  assert.equal(altQuery('라네즈'), 'laneige');
  assert.equal(altQuery('라네즈 크림'), 'laneige cream');
  assert.equal(altQuery('롬앤드 틴트'), 'romnd 틴트');
  assert.equal(altQuery('에뛰드하우스'), 'etude');
  assert.equal(altQuery('순한스킨'), null); // 낱말 가운데에 든 브랜드 이름은 바꾸지 않아요
});
