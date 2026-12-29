import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import handler, { uvLevel } from '../api/uv.js';
import { pickSunscreen, sunscreenShort, sunscreenText } from '../js/uv.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
async function call(query = '', { method = 'GET', reply = () => Response.json({ daily: { time: ['2026-12-28'], uv_index_max: [6.6] } }) } = {}) {
  const urls = [], out = {};
  globalThis.fetch = async (u) => { urls.push(new URL(u)); return reply(); };
  const res = { setHeader() {}, status(c) { out.code = c; return this; }, json(j) { out.json = j; return this; } };
  await handler({ method, url: '/api/uv' + query }, res);
  return { ...out, urls };
}

test('좌표가 없으면 서울 기준으로 답해요', async () => {
  const r = await call();
  assert.equal(r.code, 200);
  assert.deepEqual(r.json, { ok: true, date: '2026-12-28', uv: 7, level: '높음', isDefault: true });
  assert.equal(r.urls[0].searchParams.get('latitude'), '37.6');
});
test('좌표는 소수 첫째 자리로 줄여서 보내요', async () => {
  const r = await call('?lat=35.17954&lon=129.07564');
  assert.equal(r.json.isDefault, false);
  assert.equal(r.urls[0].searchParams.get('latitude'), '35.2');
  assert.equal(r.urls[0].searchParams.get('longitude'), '129.1');
});
test('해외 좌표도 받고, 그 지역 시간으로 오늘을 정해요', async () => {
  for (const [lat, lon] of [['-33.9', '151.2'], ['40.7', '-74'], ['0', '0']]) {
    const r = await call(`?lat=${lat}&lon=${lon}`);
    assert.equal(r.code, 200);
    assert.equal(r.urls[0].searchParams.get('latitude'), lat);
    assert.equal(r.urls[0].searchParams.get('longitude'), lon);
    assert.equal(r.urls[0].searchParams.get('timezone'), 'auto');
  }
});
test('잘못된 좌표는 400이고 날씨 서버를 부르지 않아요', async () => {
  for (const q of ['?lat=91&lon=127', '?lat=37&lon=181', '?lat=abc&lon=127', '?lat=37', '?lat=&lon=']) {
    const r = await call(q);
    assert.equal(r.code, 400, q); assert.equal(r.urls.length, 0, q);
  }
});
test('GET이 아니면 405, 날씨 서버 오류는 502, 시간 초과는 504', async () => {
  assert.equal((await call('', { method: 'POST' })).code, 405);
  assert.equal((await call('', { reply: () => new Response('', { status: 500 }) })).code, 502);
  assert.equal((await call('', { reply: () => Response.json({ daily: { uv_index_max: [null] } }) })).code, 502);
  assert.equal((await call('', { reply: () => { throw new DOMException('t', 'TimeoutError'); } })).code, 504);
});
test('자외선 단계', () => {
  assert.deepEqual([0, 2, 3, 5, 6, 7, 8, 10, 11].map(uvLevel), ['낮음', '낮음', '보통', '보통', '높음', '높음', '매우높음', '매우높음', '위험']);
});
test('내 선크림 안내', () => {
  const today = '2026-12-28', sun = (product_name, computed_expiry) => ({ category: '선크림', product_name, computed_expiry });
  const list = [{ category: '립', product_name: '틴트', computed_expiry: '2026-12-29' }, sun('지난 선크림', '2026-12-01'), sun('나중', '2027-06-01'), sun('데일리 선크림', '2027-01-09')];
  assert.equal(pickSunscreen(list, today).product_name, '데일리 선크림');
  assert.equal(sunscreenText(list, today), '데일리 선크림: 12일 뒤 만료돼요');
  assert.equal(sunscreenText([sun('A', today)], today), 'A: 오늘까지 쓸 수 있어요');
  assert.match(sunscreenText([sun('A', '2026-12-01')], today), /만료됐어요/);
  assert.match(sunscreenText([sun('A', null)], today), /계산하지 못했어요/);
  assert.match(sunscreenText([], today), /등록한 선크림이 없어요/);
});
test('한 줄 요약용 선크림 안내', () => {
  const s = (computed_expiry) => [{ category: '선크림', product_name: 'A', computed_expiry }];
  assert.deepEqual(['2027-01-06', '2026-12-28', '2026-12-01', null].map((d) => sunscreenShort(s(d), '2026-12-28')), ['A D-9', 'A D-day', 'A 만료', 'A']);
  assert.equal(sunscreenShort([], '2026-12-28'), '');
});
