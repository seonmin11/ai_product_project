// 브랜드 칸: 표기 통일, 제품명 속 브랜드 빼기, 저장·불러오기, 검색, 사진 인식 (2026-12-31)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BRAND_NAMES, canonicalBrand, brandLabel, catalogBrand, stripBrand, nameParts, nameOnly, fullName, suggestBrands } from '../js/brands.js';
import { sanitizeRecognition } from '../js/sanitize.js';
import { filterProducts } from '../js/shelf.js';
import { sameProduct } from '../js/agent.js';
import { dueAlert } from '../js/notify.js';
import { rankByExpiry } from '../api/plan.js';
import { register } from 'node:module';

// remote.js가 CDN에서 받는 supabase-js는 Node에서 불러올 수 없어서 빈 것으로 바꿔요
register('data:text/javascript,' + encodeURIComponent(`export const resolve = (s, c, next) => s.startsWith('https:') ? { url: 'data:text/javascript,export const createClient = () => ({})', shortCircuit: true } : next(s, c);`));
const { toRow, fromRow } = await import('../js/remote.js');

test('같은 브랜드의 여러 표기를 하나로 맞춰요', () => {
  for (const s of ['ETUDE', 'etude', ' Etude  House ', '에뛰드하우스', '에뛰드']) assert.equal(canonicalBrand(s), '에뛰드');
  assert.equal(canonicalBrand('Avène'), '아벤느');
  assert.equal(canonicalBrand('ROM&ND'), '롬앤');
  assert.equal(canonicalBrand('우리동네 공방'), '우리동네 공방');           // 모르는 브랜드는 그대로
  assert.equal(canonicalBrand('mybrand', ['에뛰드', 'My Brand']), 'My Brand'); // 내 제품에 있던 표기를 따라요
  assert.equal(canonicalBrand(null), '');
});
test('목록의 이름은 서로 겹치지 않고, 영어로 바꿨다가 돌아와도 같아요', () => {
  assert.equal(new Set(BRAND_NAMES).size, BRAND_NAMES.length);
  for (const b of BRAND_NAMES) { assert.equal(canonicalBrand(b), b); assert.equal(canonicalBrand(brandLabel(b, true)), b); }
});
test('DB에 이미 채워 둔 브랜드 표기는 바뀌지 않아요', () => {
  for (const b of ['넘버즈인', '니베아', '더샘', '동국제약', '라곰', '라운드랩', '레 코스메티크 디자인 파리', '로레알', '롬앤', '마몽드', '마에사', '바닐라코', '바이오더마', '부르조아', '불독', '브링그린', '비온드', '삐아', '세타필', '스트라이덱스', '식물나라', '씨케이디', '아누아', '아렌시아', '아벤느', '앰플엔', '에뛰드', '정샘물', '컬러그램', '코스노리', '클라랑스', '클라뷰', '투쿨포스쿨', '푸드어홀릭']) {
    assert.ok(BRAND_NAMES.includes(b), b);
  }
});
test('제품명에 남은 브랜드를 빼서 두 번 나오지 않아요', () => {
  assert.equal(stripBrand('에뛰드 컬 픽스 마스카라 01 블랙', '에뛰드'), '컬 픽스 마스카라 01 블랙');
  assert.equal(stripBrand('ETUDE Ginger Sugar Overnight Lip Mask', '에뛰드'), 'Ginger Sugar Overnight Lip Mask');
  assert.equal(stripBrand('too cool for school FIXING NUDE FIT CUSHION', '투쿨포스쿨'), 'FIXING NUDE FIT CUSHION');
  assert.equal(stripBrand('롬앤(rom&nd) 쥬시 틴트', '롬앤'), '쥬시 틴트');
  assert.equal(stripBrand('클라뷰 밸런싱 포어 밤 프라이머 KLAVUU BALANCING PORE BALM PRIMER', '클라뷰'), '밸런싱 포어 밤 프라이머 BALANCING PORE BALM PRIMER');
  assert.equal(stripBrand('더샘물 크림', '더샘'), '더샘물 크림');       // 다른 낱말의 앞부분은 빼지 않아요
  assert.equal(stripBrand('에뛰드 틴트', ''), '에뛰드 틴트');
  assert.equal(stripBrand('우리공방 비누', '우리공방'), '비누');
});
test('화면에 보여 줄 브랜드와 이름', () => {
  const old = { brand: '에뛰드', product_name: 'ETUDE Lip Mask', category: '립' };
  assert.deepEqual(nameParts(old, false), { brand: '에뛰드', name: 'Lip Mask' });
  assert.equal(fullName(old, true), 'ETUDE Lip Mask');                       // 영어 화면
  assert.equal(fullName({ brand: '에뛰드', product_name: '에뛰드' }, false), '에뛰드'); // 제품명이 브랜드뿐
  assert.equal(fullName({ brand: null, product_name: '에뛰드 틴트' }, false), '에뛰드 틴트');
  assert.equal(fullName({ brand: null, product_name: null, category: '립' }, false), '립');
  assert.equal(nameOnly({ brand: '에뛰드', product_name: null }), '');
});
test('둘러보기 제품: 한글 브랜드가 먼저, 없으면 원문', () => {
  assert.equal(catalogBrand({ brand_ko: '클로란', brand_original: 'Klorane' }), '클로란');
  assert.equal(catalogBrand({ brand_ko: null, brand_original: 'Some Lab' }), 'Some Lab');
  assert.equal(catalogBrand({ brand_ko: null, brand_original: 'Anua' }), '아누아');
  assert.equal(catalogBrand({ brand_ko: null, brand_original: 'null' }), '');
});
test('브랜드 추천', () => {
  assert.equal(suggestBrands('etu')[0], '에뛰드');
  assert.equal(suggestBrands('에뛰')[0], '에뛰드');
  assert.equal(suggestBrands('라', ['라운드랩'])[0], '라운드랩');
  assert.deepEqual(suggestBrands('', ['ETUDE', '에뛰드', null, '라곰']), ['에뛰드', '라곰']);
  assert.deepEqual(suggestBrands('없는브랜드이름'), []);
  assert.ok(suggestBrands('a').length <= 4);
});
test('사진 인식: 브랜드와 제품명을 따로, 안 보이면 비워 둬요', () => {
  const r = sanitizeRecognition({ brand: ' ETUDE ', product_name: 'ETUDE 컬 픽스 마스카라', category: '마스카라', uncertain_fields: ['brand'] });
  assert.deepEqual([r.brand, r.product_name, r.uncertain_fields], ['ETUDE', '컬 픽스 마스카라', ['brand']]);
  for (const brand of [undefined, null, '', ' ', 'null', 3]) {
    const n = sanitizeRecognition({ brand, product_name: '에뛰드 틴트', category: '립', uncertain_fields: ['brand'] });
    assert.deepEqual([n.brand, n.product_name, n.uncertain_fields], [null, '에뛰드 틴트', []]);
  }
});
test('저장하고 불러올 때 브랜드가 그대로 남아요', () => {
  const row = toRow({ id: '1', brand: '에뛰드', product_name: '틴트', category: '립' }, 9);
  assert.equal(row.brand, '에뛰드');
  assert.equal(toRow({ id: '1', brand: '', product_name: '틴트' }, 9).brand, null);
  assert.equal(fromRow({ ...row, needs_check: [] }, '립').brand, '에뛰드');
  assert.equal(sameProduct({ brand: '에뛰드', product_name: '틴트', category: '립', pao_months: 6 }, null, 'n').brand, '에뛰드'); // 새로 샀어요 (Agent)
});
test('브랜드로 검색돼요 (한글·영어, 이어 적기)', () => {
  const L = [{ id: 'a', brand: '에뛰드', product_name: '컬 픽스', category: '마스카라' }, { id: 'b', brand: '라곰', product_name: 'LAGOM CELLUP', category: '클렌저' }, { id: 'c', product_name: '수분 크림', category: '로션·크림' }];
  const find = (q) => filterProducts(L, { q }, '2026-12-31').map((p) => p.id).join('');
  assert.deepEqual(['에뛰드', 'etude', '에뛰드 컬', '라곰', 'cellup', '수분', '%', '없음'].map(find), ['a', 'a', 'a', 'b', 'b', 'c', '', '']);
});
test('알림과 Agent에는 브랜드를 붙인 이름을 써요', () => {
  const p = { id: '1', brand: '에뛰드', product_name: '틴트', category: '립', expiry_date: '2027-01-07', needs_check: [] };
  assert.match(dueAlert({ ...p, computed_expiry: '2027-01-07' }, '2026-12-31').msg, /^에뛰드 틴트 /);
  const names = (lang) => rankByExpiry({ products: [p], defaults: {}, today: '2026-12-31', lang }).usable[0].name;
  assert.deepEqual([names('ko'), names('en')], ['에뛰드 틴트', 'ETUDE 틴트']);
});
test('api/recognize: AI에게 브랜드를 따로 묻고, 답도 따로 돌려줘요', async (t) => {
  Object.assign(process.env, { GEMINI_API_KEY: 'test-key', GEMINI_MODEL: 'main-model' });
  const { default: handler } = await import('../api/recognize.js');
  let sent;
  t.mock.method(globalThis, 'fetch', async (_, o) => {
    sent = JSON.parse(o.body);
    const answer = { is_cosmetic: true, brand: 'ETUDE', product_name: '컬 픽스 마스카라', category: '마스카라', expiry_date: null, expiry_precision: null, pao_months: 6, uncertain_fields: [] };
    return Response.json({ candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify(answer) }] } }] });
  });
  const res = { status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handler({ method: 'POST', body: { images: ['aGk='] } }, res);
  assert.deepEqual([res.code, res.body.brand, res.body.product_name], [200, 'ETUDE', '컬 픽스 마스카라']);
  const schema = sent.generationConfig.responseJsonSchema;
  assert.ok(schema.required.includes('brand') && schema.properties.brand.type.includes('null'));
  assert.match(JSON.stringify(sent.systemInstruction), /추측하지 마세요/);
});
