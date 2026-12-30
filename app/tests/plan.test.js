// 이번 주 사용 계획: 본인 제품만 조회, 앱의 계산 규칙, AI 답 재확인, 재시도와 실패 처리 (2026-12-30)
import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, { SUPABASE_URL: 'https://db.test', SUPABASE_PUBLISHABLE_KEY: 'pk', GEMINI_API_KEY: 'test-key', GEMINI_MODEL: 'main-model', GEMINI_FALLBACK_MODELS: 'spare-model,third-model' });
const { default: handler, checkPicks, meansAll, rankByExpiry, LIMITS } = await import('../api/plan.js');

const UID = '11111111-1111-4111-8111-111111111111';
const jwt = (sub) => `Bearer h.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.s`;
const CATS = [{ id: 1, name: '로션·크림', default_pao_months: 12 }, { id: 2, name: '립', default_pao_months: 12 }, { id: 3, name: '기타', default_pao_months: 12 }];
const row = (id, o) => ({ id, product_name: id, category_id: 1, expiry_date: null, pao_months: null, opened_date: null, manual_expiry: null, needs_check: [], ...o });
// 오늘 = 한국 시간 2026-12-30 (UTC로는 아직 29일)
const ROWS = [
  row('여유 크림', { expiry_date: '2027-06-01' }), row('급한 크림', { opened_date: '2026-01-02', pao_months: 12 }),
  row('립밤', { category_id: 2, expiry_date: '2027-01-19' }), row('지난 크림', { expiry_date: '2026-12-29' }),
  row('새 크림', { pao_months: 12 }), row('모름', { category_id: 3 }), row('여름 크림', { expiry_date: '2027-03-01' }),
];
const realFetch = globalThis.fetch;
let quiet;
beforeEach(() => { mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-29T16:00:00Z') }); quiet = mock.method(console, 'error', () => {}); });
afterEach(() => { globalThis.fetch = realFetch; mock.timers.reset(); quiet.mock.restore(); });

const answer = (o) => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ condition: 'none', matches: [], reasons: [], ...o }) }] } }] });
async function call({ auth = jwt(UID), body = {}, db = [() => Response.json(ROWS)], ai = [() => answer({})], method = 'POST' } = {}) {
  const calls = { db: [], ai: [] };
  globalThis.fetch = async (u, init) => {
    const url = String(u?.url || u);
    if (url.includes('/categories?')) return Response.json(CATS);
    if (url.startsWith('https://db.test')) { calls.db.push({ url, init }); return (db[calls.db.length - 1] || db.at(-1))(); }
    calls.ai.push({ url, body: String(init.body) });
    return (ai[calls.ai.length - 1] || ai.at(-1))();
  };
  const out = { lines: [] };
  const res = { status(c) { out.code = c; return this; }, json(j) { out.json = j; }, writeHead(c) { out.code = c; }, write(s) { out.lines.push(JSON.parse(s)); }, end() {} };
  await handler({ method, headers: { authorization: auth }, body }, res);
  return { ...out, last: out.lines.at(-1), plan: out.lines.at(-1)?.plan, calls };
}
const names = (l) => l.map((p) => p.name);

test('만료일이 가까운 순서로 3개, 만료·정보 부족은 따로', async () => {
  const r = await call({ ai: [() => answer({ reasons: [{ no: 1, reason: '3일 남아 가장 급해요.' }] })] });
  assert.deepEqual(r.lines.slice(0, -1), [{ step: 'products' }, { step: 'expiry', count: 7 }, { step: 'pick' }]);
  assert.deepEqual(names(r.plan.picks), ['급한 크림', '립밤', '여름 크림']);
  assert.equal(r.plan.picks[0].days, 3); // 한국 날짜 기준
  assert.equal(r.plan.picks[0].reason, '3일 남아 가장 급해요.');
  assert.equal(r.plan.urgent, true);
  assert.deepEqual(names(r.plan.expired), ['지난 크림']);
  assert.deepEqual(r.plan.missing.map((p) => [p.name, p.need]), [['새 크림', 'unopened'], ['모름', 'info']]);
});
test('본인 토큰과 ID로 사용 중인 제품만 조회해요', async () => {
  const { calls } = await call();
  assert.equal(calls.db[0].init.headers.Authorization, jwt(UID));
  assert.match(calls.db[0].url, new RegExp(`status=eq\\.active&user_id=eq\\.${UID}`));
  assert.ok(!calls.ai[0].body.includes(UID)); // 사용자 ID는 AI에 보내지 않아요
});
test('로그인이 없거나 토큰이 이상하면 조회하지 않아요', async () => {
  assert.equal((await call({ auth: '' })).code, 401);
  const r = await call({ auth: jwt('x&user_id=neq.1') });
  assert.equal(r.last.error, 'login'); assert.equal(r.calls.db.length, 0);
  assert.equal((await call({ method: 'GET' })).code, 405);
});
test('조건은 100자까지만 받아요', async () => {
  assert.equal((await call({ body: { condition: '가'.repeat(101) } })).code, 400);
  assert.equal((await call({ body: { condition: 5 } })).code, 400);
  assert.equal((await call({ body: { condition: '가'.repeat(100) } })).code, 200);
});
test('조건에 맞는 제품만, 순서는 서버가 정해요', async () => {
  const r = await call({ body: { condition: '크림만' }, ai: [() => answer({ condition: 'applied', matches: [4, 1, 99, 3] })] });
  assert.deepEqual(names(r.plan.picks), ['급한 크림', '여름 크림', '여유 크림']);
  assert.equal(r.plan.condition, 'applied');
});
test('조건이 모호하면 전체 제품으로 만들고 알려요. 조건이 없는데 AI가 고르면 무시해요', async () => {
  const r = await call({ body: { condition: 'ㅁㄴㅇ' }, ai: [() => answer({ condition: 'unclear' })] });
  assert.equal(r.plan.condition, 'unclear'); assert.equal(r.plan.picks.length, 3);
  const none = await call({ ai: [() => answer({ condition: 'applied', matches: [4] })] });
  assert.equal(none.plan.condition, 'none'); assert.equal(none.plan.picks[0].name, '급한 크림');
});
test('"모든 제품"은 전체로 만들어요. 일부만 뜻하는 말은 전체로 보지 않아요', async () => {
  for (const s of ['모든 제품', '전체', '다', '전부 다 보여줘', '모든 화장품으로', '제품 전체', 'All products', 'everything']) assert.ok(meansAll(s), s);
  for (const s of ['기초 제품만', '모든 립 제품', '전체 중 크림만', '립 빼고 다', '다 쓴 제품', '제품', 'ㅁㄴㅇ']) assert.ok(!meansAll(s), s);
  const r = await call({ body: { condition: '모든 제품' }, ai: [() => answer({ condition: 'unclear' })] }); // AI가 못 알아들어도
  assert.equal(r.plan.condition, 'all'); assert.deepEqual(names(r.plan.picks), ['급한 크림', '립밤', '여름 크림']);
  assert.equal((await call({ body: { condition: '가리지 말고' }, ai: [() => answer({ condition: 'all' })] })).plan.condition, 'all');
  assert.equal((await call({ body: { condition: '전체' }, ai: [() => new Response('{}', { status: 503 })] })).plan.condition, 'all');
});
test('AI가 쓴 이유에 다른 숫자나 날짜가 있으면 쓰지 않아요', () => {
  const usable = [{ id: 'a', name: 'a', days: 3, expiry: '2027-01-02' }];
  const reason = (s) => checkPicks({ condition: 'none', matches: [], reasons: [{ no: 1, reason: s }] }, usable, '').picks[0].reason;
  assert.equal(reason('3일 남았어요'), '3일 남았어요');
  for (const bad of ['1월 5일까지예요', '30일 남았어요', '', null, 'x'.repeat(161)]) assert.equal(reason(bad), null);
});
test('조회는 일시적인 오류일 때만 한 번 더', async () => {
  const fail = (s) => () => new Response('{}', { status: s });
  const ok = await call({ db: [fail(503), () => Response.json(ROWS)] });
  assert.equal(ok.calls.db.length, 2); assert.equal(ok.plan.status, 'ok');
  const no = await call({ db: [fail(503)] });
  assert.equal(no.calls.db.length, 2); assert.equal(no.last.error, 'load');
  const login = await call({ db: [fail(401)] });
  assert.equal(login.calls.db.length, 1); assert.equal(login.last.error, 'login');
  assert.equal((await call({ db: [fail(400)] })).calls.db.length, 1);
});
test('Gemini는 한도 초과·서버 오류면 예비 모델로 한 번만, 그래도 안 되면 계산 결과만', async () => {
  const fail = (s) => () => Response.json({ error: { code: s, message: 'x' } }, { status: s });
  const spare = await call({ ai: [fail(429), () => answer({})] });
  assert.deepEqual(spare.calls.ai.map((c) => /models\/([\w-]+)/.exec(c.url)[1]), ['main-model', 'spare-model']);
  assert.equal(spare.plan.ai, true);
  const none = await call({ body: { condition: '크림만' }, ai: [fail(503)] });
  assert.equal(none.calls.ai.length, 2);
  assert.equal(none.plan.ai, false); assert.equal(none.plan.condition, 'skipped'); assert.equal(none.plan.picks.length, 3);
  assert.equal((await call({ ai: [fail(400)] })).calls.ai.length, 1); // 키·형식 오류는 다시 해도 같아요
});
test('제품이 없거나 모두 만료면 AI를 부르지 않아요', async () => {
  const empty = await call({ db: [() => Response.json([])] });
  assert.deepEqual(empty.plan, { status: 'empty' }); assert.equal(empty.calls.ai.length, 0);
  const gone = await call({ db: [() => Response.json([ROWS[3]])] });
  assert.deepEqual(gone.plan.picks, []); assert.equal(gone.plan.expired.length, 1); assert.equal(gone.calls.ai.length, 0);
});
test('제품 이름과 조건은 서버 로그에 남기지 않아요', async () => {
  await call({ body: { condition: '비밀 조건' }, ai: [() => { throw new Error('급한 크림 비밀 조건'); }] });
  const logged = JSON.stringify(quiet.mock.calls.map((c) => c.arguments));
  assert.ok(quiet.mock.callCount() > 0); assert.ok(!/비밀|크림/.test(logged));
});
test('개봉 여부를 답하지 않은 제품은 개봉일을 안내해요', () => {
  const r = rankByExpiry({ products: [{ id: 'a', category: '립', pao_months: 12, needs_check: ['opened_date'] }], defaults: {}, today: '2026-12-30' });
  assert.equal(r.missing[0].need, 'open_date');
  assert.equal(LIMITS.toolCalls, 3);
});
