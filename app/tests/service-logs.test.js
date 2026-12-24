// 서비스 로그: 허용 목록, 입력값 검사, 개인정보 차단, 앱을 방해하지 않는지 (2026-12-24)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import * as core from '../../supabase/functions/service-logs/core.mjs';
import * as logger from '../js/logger.js';

const now = Date.now();
const good = (o = {}) => ({ event_name: 'page_view', level: 'info', page: 'home', occurred_at: new Date(now).toISOString(), ...o });
const ORIGIN = 'https://app.test';
const calls = [];
const deps = (o = {}) => ({
  allowedOrigins: [ORIGIN], publicKeys: ['pk'], hash: async (s) => `h(${s.length})`,
  verifyUser: async (t) => (t === 'guest' ? { id: 'u1', isAnonymous: true } : t === 'member' ? { id: 'u2', isAnonymous: false } : null),
  ingest: async (...a) => { calls.push(a); return 'ok'; }, ...o,
});
const post = (body, headers = {}, d) => core.handle(new Request('https://fn.test', {
  method: 'POST', headers: { origin: ORIGIN, apikey: 'pk', 'content-type': 'application/json', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
}), deps(d));

test('앱과 서버의 이벤트·파일 목록이 같아요', () => {
  assert.deepEqual([...logger.EVENTS].sort(), Object.keys(core.EVENTS).sort());
  const files = readdirSync(new URL('../js/', import.meta.url)).map((f) => f.replace('.js', '')).sort();
  assert.deepEqual([...core.FILES].sort(), files);
});
test('올바른 로그는 통과하고 잘못된 로그는 버려요', () => {
  assert.ok(core.validateLog(good({ duration_ms: 12 })));
  for (const bad of [{ event_name: 'hack' }, { event_name: 'constructor' }, { level: 'error' }, { level: 'debug' }, { page: '수분 크림' }, { duration_ms: -1 }, { duration_ms: 1.5 },
    { duration_ms: '1' }, { occurred_at: 'x' }, { occurred_at: 5 }, { error_code: 'db_save:unknown' }, { source_loc: 'app.js:1' }]) assert.equal(core.validateLog(good(bad)), null, JSON.stringify(bad));
  assert.equal(core.validateLog(good({ event_name: 'api_error', level: 'error' })), null); // 분류 필수
  assert.ok(core.validateLog(good({ event_name: 'api_error', level: 'error', error_code: 'recognize:http_429' })));
  assert.ok(core.validateLog(good({ event_name: 'js_error', level: 'error', error_code: 'js:typeerror', source_loc: 'app.js:10' })));
});
test('모르는 필드(제품명·이메일·메시지 등)가 있으면 저장하지 않아요', () => {
  for (const k of ['message', 'email', 'product_name', 'token', 'actor_type', 'user_id']) assert.equal(core.validateLog(good({ [k]: 'v' })), null);
  assert.equal(core.validateLog(good({ event_name: 'api_error', level: 'error', error_code: 'db_save:홍길동 저장 실패' })), null);
});
test('기기 시계가 틀리면 서버 시각을 써요', () => {
  assert.equal(core.validateLog(good({ occurred_at: '2001-01-01T00:00:00Z' }), now).occurred_at, new Date(now).toISOString());
});
test('출처·키·형식·크기·개수를 확인해요', async () => {
  const ok = { logs: [good()] };
  assert.equal((await post(ok, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await post(ok, { apikey: 'x' })).status, 401);
  assert.equal((await post(ok, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await post('{')).status, 400);
  assert.equal((await post('null')).status, 400);
  assert.equal((await post({ logs: Array(21).fill(good()) })).status, 400);
  assert.equal((await post({ logs: [good()], pad: 'x'.repeat(17000) })).status, 413);
  assert.equal((await post({ logs: [good({ event_name: 'hack' })] })).status, 400);
  const pre = await core.handle(new Request('https://fn.test', { method: 'OPTIONS', headers: { origin: ORIGIN } }), deps());
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), ORIGIN);
});
test('사용자 종류는 서버가 확인한 토큰으로만 정해요', async () => {
  for (const [headers, want] of [[{}, 'visitor'], [{ authorization: 'Bearer guest' }, 'guest'], [{ authorization: 'Bearer member' }, 'member']]) {
    calls.length = 0;
    assert.equal((await post({ logs: [good(), good({ level: 'x' })] }, headers)).status, 200);
    assert.equal(calls[0][2].length, 1);
    assert.equal(calls[0][2][0].actor_type, want);
    assert.ok(!/"u[12]"/.test(JSON.stringify(calls))); // 사용자 ID 원본은 DB로 가지 않아요
  }
  assert.equal((await post({ logs: [good()] }, { authorization: 'Bearer forged' })).status, 401);
});
test('한도를 넘으면 429, 저장 실패는 500', async () => {
  const r = await post({ logs: [good()] }, {}, { ingest: async () => 'limited' });
  assert.equal(r.status, 429);
  assert.equal(r.headers.get('retry-after'), '60');
  const orig = console.error;
  console.error = () => {};
  try { assert.equal((await post({ logs: [good()] }, {}, { ingest: async () => { throw new Error('db'); } })).status, 500); } finally { console.error = orig; }
});
test('오류는 분류로만 바꾸고 메시지는 남기지 않아요', () => {
  assert.equal(logger.errorKind({ code: '23514', message: '수분 크림 a@b.com' }), 'pg_23514');
  assert.equal(logger.errorKind({ code: 'PGRST301' }), 'pgrst301');
  assert.equal(logger.errorKind({ status: 429 }), 'http_429');
  assert.equal(logger.errorKind({ code: '', message: 'TypeError: Failed to fetch' }), 'network');
  assert.equal(logger.errorKind({ message: 'a@b.com' }), 'unknown');
  assert.equal(logger.errorKind(null), 'unknown');
});
test('sendLog는 전송이 실패해도 던지지 않고, 3번 실패하면 멈춰요', async () => {
  const real = globalThis.fetch;
  const bodies = [];
  let mode = 'ok';
  globalThis.fetch = (u, i) => {
    bodies.push(JSON.parse(i.body));
    if (mode === 'throw') throw new Error('x');
    return mode === 'ok' ? Promise.resolve({ ok: true, status: 200 }) : Promise.reject(new TypeError('Failed to fetch'));
  };
  try {
    logger.initLogger('https://db.test/', 'pk');
    logger.setLogPage('edit');
    logger.sendLog('product_create', { durationMs: 12.4, product_name: '수분 크림' });
    logger.sendLog('unknown_event');
    logger.sendLog('product_update', null); // 잘못 불러도 던지지 않아요
    logger.logApiError('db_save', { code: '23514', message: '수분 크림' });
    logger.logApiError('db_save', { code: '23514' }); // 같은 오류 반복은 한 번만
    logger.flush();
    assert.equal(bodies[0].logs.length, 3);
    assert.ok(!JSON.stringify(bodies).includes('수분'));
    for (const l of bodies[0].logs) assert.ok(core.validateLog(l), JSON.stringify(l)); // 앱이 보낸 모양을 서버가 받아요
    mode = 'reject';
    for (let i = 0; i < 5; i++) { logger.sendLog('logout'); logger.flush(); await new Promise((r) => setTimeout(r)); }
    assert.equal(bodies.length, 1 + 3);
  } finally { globalThis.fetch = real; }
});
