// 화장대 관리 Agent: AI가 도구를 고르고, 서버가 확인하고, 승인한 것만 실행 (2026-12-30)
import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, { SUPABASE_URL: 'https://db.test', SUPABASE_PUBLISHABLE_KEY: 'pk', GEMINI_API_KEY: 'test-key', GEMINI_MODEL: 'main-model', GEMINI_FALLBACK_MODELS: 'spare-model,third-model' });
const { default: handler, checkActions, checkPlan, plainIntent, rankByExpiry, LIMITS } = await import('../api/plan.js');

const { execute, sameProduct } = await import('../js/agent.js');
const { setDefaultPao } = await import('../js/expiry.js');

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

// AI가 도구를 부르는 답. 여러 개면 한 번에 부른 것이에요
const use = (...calls) => () => Response.json({ candidates: [{ content: { role: 'model', parts: calls.map(([name, args = {}], i) => ({ functionCall: { id: 'c' + i, name, args }, thoughtSignature: 'c2ln' })) } }] });
const CHECK = use(['check_my_products']);
const PLAN = use(['propose_plan', { range: 'all', matches: [], reasons: [] }]);
const CLEAN = use(['propose_actions', { scope: 'expired', actions: [{ no: 1, action: 'discard' }] }]);
const fail = (s) => () => Response.json({ error: { code: s, message: 'x' } }, { status: s });
async function call({ auth = jwt(UID), body = { request: '정리' }, db = [() => Response.json(ROWS)], ai = [CHECK, PLAN], method = 'POST', user = 200 } = {}) {
  const calls = { db: [], ai: [] };
  globalThis.fetch = async (u, init) => {
    const url = String(u?.url || u);
    if (url.startsWith('https://db.test')) assert.ok(!init.method || init.method === 'GET'); // 서버는 읽기만 해요
    if (url.endsWith('/auth/v1/user')) return new Response('{}', { status: user });
    if (url.includes('/categories?')) return Response.json(CATS);
    if (url.startsWith('https://db.test')) { calls.db.push({ url, init }); return (db[calls.db.length - 1] || db.at(-1))(); }
    calls.ai.push({ model: /models\/([\w-]+)/.exec(url)[1], body: String(init.body) });
    return (ai[calls.ai.length - 1] || ai.at(-1))();
  };
  const out = { lines: [] };
  const res = { status(c) { out.code = c; return this; }, json(j) { out.json = j; }, writeHead(c) { out.code = c; }, write(s) { out.lines.push(JSON.parse(s)); }, end() {} };
  await handler({ method, headers: { authorization: auth }, body }, res);
  return { ...out, last: out.lines.at(-1), result: out.lines.at(-1)?.result, calls };
}
const names = (l) => l.map((p) => p.name);
// AI가 보는 순서: 만료 → 쓸 수 있는 것(가까운 순) → 날짜 없음
// 1 지난 크림, 2 급한 크림, 3 립밤, 4 여름 크림, 5 여유 크림, 6 새 크림, 7 모름

test('정리 요청: AI가 목록을 확인하고 만료된 제품을 제안해요 (AI 2번)', async () => {
  const r = await call({ ai: [CHECK, CLEAN] });
  assert.deepEqual(r.lines.slice(0, -1), [{ step: 'understand' }, { step: 'products' }, { step: 'propose', count: 7 }]);
  assert.deepEqual(r.result, { type: 'actions', ai: true, scope: 'expired', actions: [{ id: '지난 크림', action: 'discard', expiry: '2026-12-29', days: -1 }] });
  assert.equal(r.calls.ai.length, 2); assert.equal(r.calls.db.length, 1);
  assert.match(r.calls.ai[1].body, /지난 크림/); assert.match(r.calls.ai[1].body, /c2ln/); // 도구 결과와 생각 기록을 돌려줘요
});
test('본인 토큰과 ID로 사용 중인 제품만 조회하고, 사용자 ID는 AI에 보내지 않아요', async () => {
  const { calls } = await call();
  assert.equal(calls.db[0].init.headers.Authorization, jwt(UID));
  assert.match(calls.db[0].url, new RegExp(`status=eq\\.active&user_id=eq\\.${UID}`));
  assert.ok(calls.ai.every((c) => !c.body.includes(UID)));
});
test('로그인이 없거나 토큰이 이상하면 조회하지 않아요', async () => {
  assert.equal((await call({ auth: '' })).code, 401);
  const r = await call({ auth: jwt('x&user_id=neq.1') });
  assert.equal(r.last.error, 'login'); assert.equal(r.calls.db.length, 0);
  const fake = await call({ user: 401 }); // 가짜 토큰으로는 AI도 부르지 못해요
  assert.equal(fake.last.error, 'login'); assert.equal(fake.calls.ai.length + fake.calls.db.length, 0);
  assert.equal((await call({ method: 'GET' })).code, 405);
});
test('요청은 1~200자만 받아요', async () => {
  for (const request of ['가'.repeat(201), '  ', 5, undefined]) assert.equal((await call({ body: { request } })).code, 400);
  assert.equal((await call({ body: { request: '가'.repeat(200) } })).code, 200);
});
test('제안 확인: 없는 번호, 모르는 행동, 중복, 만료 전 제품(만료 정리일 때)은 빼요', () => {
  const items = [{ id: 'a', status: 'expired', expiry: '2026-12-01', days: -29 }, { id: 'b', status: 'usable', expiry: '2027-01-02', days: 3 }];
  const all = [{ no: 1, action: 'discard' }, { no: 1, action: 'replace' }, { no: 2, action: 'discard' }, { no: 0, action: 'discard' }, { no: 9, action: 'discard' }, { no: 2, action: 'purge' }];
  assert.deepEqual(checkActions({ scope: 'expired', actions: all }, items).actions.map((a) => a.id), ['a']);
  assert.deepEqual(checkActions({ scope: 'named', actions: all }, items).actions.map((a) => [a.id, a.action]), [['a', 'discard'], ['b', 'discard']]);
  assert.equal(checkActions({ scope: 'x', actions: [] }, items), null);
  const opened = (o) => checkActions({ scope: 'named', actions: [{ no: 1, action: 'replace', opened: o }] }, items).actions[0].opened;
  assert.equal(opened('today'), 'today'); assert.equal(opened('unknown'), null); assert.equal(opened(undefined), null); // 말하지 않은 개봉일은 비워 둬요
});
test('사용 계획: 요청에 맞는 제품만, 순서는 서버가 정해요', async () => {
  const some = await call({ ai: [CHECK, use(['propose_plan', { range: 'some', matches: [5, 2, 99, 4, 1], reasons: [{ no: 2, reason: '3일 남아 가장 급해요.' }] }])] });
  assert.deepEqual(names(some.result.picks), ['급한 크림', '여름 크림', '여유 크림']);
  assert.equal(some.result.picks[0].days, 3); // 한국 날짜 기준
  assert.equal(some.result.picks[0].reason, '3일 남아 가장 급해요.'); assert.equal(some.result.urgent, true);
  const all = (await call()).result;
  assert.deepEqual(names(all.picks), ['급한 크림', '립밤', '여름 크림']); assert.deepEqual(names(all.expired), ['지난 크림']);
  assert.deepEqual(all.missing.map((p) => [p.name, p.need]), [['새 크림', 'unopened'], ['모름', 'info']]);
});
test('AI가 쓴 이유에 다른 숫자나 날짜가 있으면 쓰지 않아요', () => {
  const p = { id: 'a', name: 'a', days: 3, expiry: '2027-01-02' };
  const reason = (s) => checkPlan({ range: 'all', matches: [], reasons: [{ no: 1, reason: s }] }, [p], { usable: [p], expired: [], missing: [] }).picks[0].reason;
  assert.equal(reason('3일 남았어요'), '3일 남았어요');
  for (const bad of ['1월 5일까지예요', '30일 남았어요', '', null, 'x'.repeat(161)]) assert.equal(reason(bad), null);
});
test('목록을 보지 않고 한 제안은 받지 않고 다시 고르게 해요', async () => {
  const early = await call({ ai: [CLEAN, CHECK, CLEAN] });
  assert.equal(early.calls.ai.length, 3); assert.equal(early.result.actions.length, 1);
  const both = await call({ ai: [use(['check_my_products'], ['propose_actions', { scope: 'named', actions: [{ no: 2, action: 'discard' }] }]), CLEAN] });
  assert.equal(both.calls.ai.length, 2); assert.deepEqual(both.result.actions.map((a) => a.id), ['지난 크림']);
});
test('AI는 요청 하나에 최대 4번, 없는 도구는 실행하지 않아요', async () => {
  const r = await call({ ai: [use(['delete_all'])], body: { request: '아무거나' } });
  assert.equal(r.calls.ai.length, 4); assert.equal(LIMITS.aiCalls, 4); assert.equal(r.calls.db.length, 0); assert.equal(r.last.error, 'ai');
});
test('도울 수 없는 요청은 이유만 알리고 제품을 조회하지 않아요', async () => {
  const r = await call({ ai: [use(['tell_user', { reason: 'unsupported' }])] });
  assert.deepEqual(r.result, { type: 'tell', reason: 'unsupported' }); assert.equal(r.calls.db.length, 0);
});
test('조회는 일시적인 오류일 때만 한 번 더', async () => {
  const down = (s) => () => new Response('{}', { status: s });
  const ok = await call({ db: [down(503), () => Response.json(ROWS)] });
  assert.equal(ok.calls.db.length, 2); assert.equal(ok.result.type, 'plan');
  const no = await call({ db: [down(503)] });
  assert.equal(no.calls.db.length, 2); assert.equal(no.last.error, 'load');
  const login = await call({ db: [down(401)] });
  assert.equal(login.calls.db.length, 1); assert.equal(login.last.error, 'login');
});
test('한도 초과·서버 오류면 예비 모델로 처음부터 한 번 더. 제품은 다시 조회하지 않아요', async () => {
  const r = await call({ ai: [CHECK, fail(429), CHECK, CLEAN] });
  assert.deepEqual(r.calls.ai.map((c) => c.model), ['main-model', 'main-model', 'spare-model', 'spare-model']);
  assert.equal(r.calls.db.length, 1); assert.equal(r.result.ai, true);
  assert.ok(!r.calls.ai[2].body.includes('c2ln')); // 다른 모델의 생각 기록은 보내지 않아요
  assert.equal((await call({ ai: [fail(400)] })).calls.ai.length, 1); // 키·형식 오류는 다시 해도 같아요
});
test('AI가 답하지 못하면 뜻이 분명한 요청만 앱의 계산으로 제안해요', async () => {
  const ask = async (request) => (await call({ body: { request }, ai: [fail(503)] }));
  const clean = await ask('만료된 거 정리해 줘');
  assert.equal(clean.calls.ai.length, 2); assert.equal(clean.result.ai, false); assert.deepEqual(clean.result.actions.map((a) => a.id), ['지난 크림']);
  assert.deepEqual(names((await ask('이번 주에 뭐부터 써야 해?')).result.picks), ['급한 크림', '립밤', '여름 크림']);
  assert.equal((await ask('립밤 버려 줘')).last.error, 'ai');
  for (const s of ['만료된거 정리해줘', '만료된 제품 버려주세요', 'Clean up expired products']) assert.equal(plainIntent(s), 'clean', s);
  for (const s of ['모든 제품', 'What should I use first this week?']) assert.equal(plainIntent(s), 'plan', s);
  for (const s of ['만료된 거 빼고 정리해 줘', '만료된 립만 정리해 줘', '만료된 거 정리하지 마', '다 버려 줘', '기초 제품만']) assert.equal(plainIntent(s), null, s);
});
test('제품이 없으면 AI를 한 번만 불러요', async () => {
  const r = await call({ db: [() => Response.json([])] });
  assert.deepEqual(r.result, { type: 'empty' }); assert.equal(r.calls.ai.length, 1);
});
test('제품 이름과 요청은 서버 로그에 남기지 않아요', async () => {
  await call({ body: { request: '비밀 요청' }, ai: [CHECK, () => { throw new Error('급한 크림 비밀 요청'); }] });
  const logged = JSON.stringify(quiet.mock.calls.map((c) => c.arguments));
  assert.ok(quiet.mock.callCount() > 0); assert.ok(!/비밀|크림/.test(logged));
});
test('개봉 여부를 답하지 않은 제품은 개봉일을 안내해요', () => {
  const r = rankByExpiry({ products: [{ id: 'a', category: '립', pao_months: 12, needs_check: ['opened_date'] }], defaults: {}, today: '2026-12-30' });
  assert.equal(r.missing[0].need, 'open_date');
});

// ---------- 승인한 일 실행 ----------
function fakeDb(ids, { save = true, trash = true, load = true } = {}) {
  const now = new Set(ids), log = [];
  return { now, log,
    save: async (i) => { log.push('save'); if (!save) throw new Error('x'); now.add(i.id); },
    trash: async (l) => { log.push('trash ' + l); if (!trash) throw new Error('x'); for (const id of l) now.delete(id); },
    load: async () => { if (!load) throw new Error('x'); return [...now].map((id) => ({ id })); } };
}
const JOBS = [{ id: 'a' }, { id: 'b', item: { id: 'b2' } }];
test('실행: 승인한 것만 바꾸고, 새로 등록한 다음에 이전 제품을 버려요', async () => {
  const db = fakeDb(['a', 'b', 'c']);
  assert.deepEqual((await execute(JOBS, db)).state, { a: 'done', b: 'done' });
  assert.deepEqual([...db.now], ['c', 'b2']); assert.deepEqual(db.log, ['save', 'trash a,b']);
});
test('실행 실패: 등록이 안 되면 이전 제품을 남기고, 확인한 상태대로 알려요', async () => {
  const noSave = fakeDb(['a', 'b'], { save: false });
  assert.deepEqual((await execute(JOBS, noSave)).state, { a: 'done', b: 'fail' }); assert.ok(noSave.now.has('b'));
  assert.deepEqual((await execute(JOBS, fakeDb(['a', 'b'], { trash: false }))).state, { a: 'fail', b: 'half' });
  assert.deepEqual((await execute(JOBS, fakeDb(['a', 'b'], { load: false }))).state, { a: 'unsure', b: 'unsure' });
  const silent = fakeDb(['a']); silent.trash = async () => {}; // 오류 없이 아무것도 안 바뀐 경우
  assert.deepEqual((await execute([{ id: 'a' }], silent)).state, { a: 'fail' });
});
test('새로 산 같은 제품: 이전 사용기한은 옮기지 않고 사용기간으로 계산해요', () => {
  setDefaultPao({ 립: 12, 기타: 12 });
  const old = { product_name: '틴트', category: '립', expiry_date: '2026-12-01', pao_months: 6, pao_source: 'manual', opened_date: '2026-01-01', needs_check: [] };
  const n = sameProduct(old, '2026-12-30', 'n1');
  assert.deepEqual([n.id, n.product_name, n.expiry_date, n.computed_expiry, n.basis_state], ['n1', '틴트', null, '2027-06-30', 'ok']);
  assert.equal(sameProduct(old, null, 'n').basis_state, 'pending');
  assert.equal(sameProduct({ ...old, pao_months: null }, null, 'n').pao_source, 'default');
  assert.equal(sameProduct({ ...old, category: '기타', pao_months: null }, null, 'n').basis_state, 'need_input');
});
