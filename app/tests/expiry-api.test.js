import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import handler, { CATEGORY_EN } from '../api/expiry.js';
import { CATEGORIES } from '../js/config.js';
import { addMonths } from '../js/expiry.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
Object.assign(process.env, { SUPABASE_URL: 'https://db.test', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' });
const rows = [{ name: '마스카라', default_pao_months: 3 }, { name: '선크림', default_pao_months: 12 }, { name: '기타', default_pao_months: 12 }];
// 미래 개봉일을 막으므로, 언제 돌려도 결과가 같게 오늘을 한국 날짜 2026-12-28로 고정해요
const TODAY = '2026-12-28';
beforeEach(() => mock.timers.enable({ apis: ['Date'], now: new Date(`${TODAY}T00:00:00+09:00`) }));
afterEach(() => mock.timers.reset());
async function call(q, { method = 'GET', reply = () => Response.json(rows) } = {}) {
  const out = { calls: 0 };
  globalThis.fetch = async () => { out.calls++; return reply(); };
  const res = { setHeader() {}, status(c) { out.code = c; return this; }, json(j) { out.json = j; return this; } };
  await handler({ method, url: '/api/expiry?' + new URLSearchParams(q) }, res);
  return out;
}

test('종류와 개봉일만 보내면 기본 사용기간으로 계산해요', async () => {
  const { code, json } = await call({ category: '마스카라', opened: '2026-12-28' });
  assert.equal(code, 200);
  assert.equal(json.expiry_date, '2027-03-28');
  assert.equal(json.basis, '개봉일 + 기본값(마스카라 3개월)');
  assert.equal(json.pao_months, 3); assert.equal(json.pao_source, 'default');
});
test('용기의 사용기간이 기본값보다 먼저고, DB를 부르지 않아요', async () => {
  const r = await call({ category: '마스카라', opened: '2026-12-28', pao: '6' });
  assert.equal(r.json.expiry_date, '2027-06-28'); assert.equal(r.json.pao_source, 'given'); assert.equal(r.calls, 0);
});
test('용기 사용기한과 비교해 빠른 날을 골라요', async () => {
  const a = await call({ category: '선크림', opened: '2026-12-28', expiry: '2027-05-01' });
  assert.equal(a.json.expiry_date, '2027-05-01'); assert.equal(a.json.basis, '용기 사용기한');
  assert.equal(a.json.pao_months, null); assert.equal(a.json.pao_source, null); // 계산에 쓰지 않은 기본값은 알리지 않아요
  const b = await call({ category: '선크림', opened: '2026-12-28', expiry: '2029-05-01' });
  assert.equal(b.json.expiry_date, '2027-12-28'); assert.match(b.json.basis, /기본값\(선크림 12개월\)/);
});
test('개봉 전이면 용기 사용기한, 말일은 그 달 말일로 맞춰요', async () => {
  assert.equal((await call({ expiry: '2028-03-15' })).json.expiry_date, '2028-03-15');
  assert.equal((await call({ opened: '2026-01-31', pao: '1' })).json.expiry_date, '2026-02-28');
});
test('지난 제품은 expired와 음수 일수로 알려요', async () => {
  const { json } = await call({ opened: '2020-01-01', pao: '6' });
  assert.equal(json.expired, true); assert.ok(json.days_left < 0);
});
test("'기타'는 기본값을 쓰지 않아요", async () => {
  assert.equal((await call({ category: '기타', opened: '2026-12-28' })).code, 400);
  const r = await call({ category: '기타', opened: '2026-12-28', expiry: '2029-01-01' });
  assert.equal(r.json.expiry_date, '2029-01-01'); assert.equal(r.json.pao_source, null);
});
test('잘못된 값은 400이고 DB를 부르지 않아요', async () => {
  for (const q of [{}, { category: '마스카라' }, { category: '과자', opened: '2026-12-28' }, { category: '마스카라', opened: '2026-02-30' },
    { opened: '2026-12-28', pao: '61' }, { opened: '2026-12-28', pao: '1.5' }, { opened: '2026-12-28', pao: '-1' }, { opened: '2026-12-28' }, { expiry: '내일' }]) {
    const r = await call(q);
    assert.equal(r.code, 400, JSON.stringify(q)); assert.equal(r.calls, 0);
  }
});
test('2000~2099년 밖의 날짜는 400이에요', async () => {
  for (const q of [{ opened: '1999-12-31', pao: '12' }, { opened: '2100-01-01', pao: '12' }, { opened: '9999-12-31', pao: '12' }, { expiry: '1999-12-31' }, { expiry: '2100-01-01' }]) {
    const { code, json } = await call(q);
    assert.equal(code, 400, JSON.stringify(q)); assert.match(json.error, /2000-01-01부터 2099-12-31/);
  }
  assert.equal((await call({ opened: '2000-01-01', pao: '12' })).json.expiry_date, '2001-01-01');
  assert.equal((await call({ expiry: '2000-01-01' })).json.expired, true);
});
test('개봉일은 한국 날짜로 오늘까지만 받아요', async () => {
  // 한국 0시는 UTC로 아직 전날이라, UTC로 계산하면 오늘 개봉한 제품이 막혀요
  assert.equal((await call({ opened: TODAY, pao: '12' })).code, 200);
  const r = await call({ category: '마스카라', opened: '2026-12-29' });
  assert.equal(r.code, 400); assert.match(r.json.error, /오늘\(한국 날짜 2026-12-28\)보다 뒤/); assert.equal(r.calls, 0);
});
test('용기 사용기한은 개봉일(없으면 오늘)부터 4년까지만 받아요', async () => {
  for (const opened of ['2025-03-10', null]) {
    const cap = addMonths(opened || TODAY, 48), over = cap.slice(0, 8) + String(Number(cap.slice(8)) + 1).padStart(2, '0');
    const q = (expiry) => (opened ? { opened, expiry } : { expiry });
    assert.equal((await call(q(cap))).json.expiry_date, cap);
    const r = await call(q(over));
    assert.equal(r.code, 400); assert.match(r.json.error, opened ? /개봉일보다 4년/ : /오늘보다 4년/); assert.ok(r.json.error.includes(cap));
  }
});
test('GET이 아니면 405, DB 오류는 502', async () => {
  assert.equal((await call({}, { method: 'POST' })).code, 405);
  assert.equal((await call({ category: '마스카라', opened: '2026-12-28' }, { reply: () => new Response('', { status: 500 }) })).code, 502);
});
test('영어 종류 이름도 받아요', async () => {
  for (const c of ['mascara', 'Mascara']) {
    const { json } = await call({ category: c, opened: '2026-12-28' });
    assert.equal(json.category, '마스카라'); assert.equal(json.expiry_date, '2027-03-28');
  }
  assert.deepEqual(Object.values(CATEGORY_EN), CATEGORIES);
  assert.equal((await call({ category: 'constructor', opened: '2026-12-28' })).code, 400);
});
test('개발자센터 문서에 입력·응답 항목과 종류가 모두 있어요', async () => {
  const html = readFileSync(new URL('../developers/index.html', import.meta.url), 'utf8');
  const { json } = await call({ category: '마스카라', opened: '2026-12-28' });
  for (const w of [...Object.keys(json), 'error', 'category', 'opened', 'pao', 'expiry', ...CATEGORIES, ...Object.keys(CATEGORY_EN), '400', '405', '502']) {
    assert.ok(html.includes(`<code>${w}</code>`) || html.includes(`<td>${w}</td>`), w);
  }
});
