import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import handler from '../api/push-now.js';
import daily from '../api/send-push.js';
import { checkAndNotify, pushText } from '../js/notify.js';

const k = () => { const e = crypto.createECDH('prime256v1'); e.generateKeys(); return e; };
const vapid = k();
Object.assign(process.env, {
  SUPABASE_URL: 'https://db.test', SUPABASE_PUBLISHABLE_KEY: 'pk', SUPABASE_SECRET_KEY: 'sk', CRON_SECRET: 'c',
  VAPID_PUBLIC_KEY: vapid.getPublicKey('base64url'), VAPID_PRIVATE_KEY: vapid.getPrivateKey('base64url'),
});
const sub = { id: 1, user_id: 'u', endpoint: 'https://web.push.apple.com/a', p256dh: k().getPublicKey('base64url'), auth: crypto.randomBytes(16).toString('base64url') };

// 표시(notified_*)를 실제로 저장하는 가짜 DB
let product, subs, pushes, pushStatus;
const realFetch = globalThis.fetch;
const at = (iso) => mock.timers.enable({ apis: ['Date'], now: new Date(iso) });
beforeEach(() => {
  product = { id: 'p1', user_id: 'u', product_name: '수분 크림', computed_expiry: '2026-12-29', notified_d7: false, notified_d0: false };
  subs = [sub]; pushes = 0; pushStatus = 201;
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    if (u.hostname !== 'db.test') { pushes++; return new Response(null, { status: pushStatus }); }
    const q = u.searchParams;
    if (u.pathname.endsWith('/push_subscriptions')) return Response.json(subs);
    if (u.pathname.endsWith('/categories')) return Response.json([]);
    if (init.method === 'PATCH') {
      const match = ['notified_d7', 'notified_d0'].every((f) => !q.has(f) || q.get(f) === `is.${product[f]}`);
      if (match) Object.assign(product, JSON.parse(init.body));
      return Response.json(match ? [{ id: 'p1' }] : []);
    }
    const due = !q.has('or') || (q.get('or').includes(`computed_expiry.eq.${product.computed_expiry},notified_d7`) && !product.notified_d7);
    return Response.json(due ? [{ ...product }] : []);
  };
});
afterEach(() => { globalThis.fetch = realFetch; mock.timers.reset(); });

async function run(h, req) {
  const out = {};
  const res = { status(c) { out.code = c; return this; }, json(j) { Object.assign(out, j); return this; } };
  await h({ method: 'POST', url: '/', ...req }, res);
  return out;
}
const now = () => run(handler, { headers: { authorization: 'Bearer t' }, body: { id: 'p1' } });
const cron = () => run(daily, { headers: { authorization: 'Bearer c' } });

test('오전 8시가 지나 등록한 7일 전 제품은 바로 한 번만 보내요', async () => {
  at('2026-12-22T13:38:00+09:00');
  assert.equal((await now()).result, 'sent');
  assert.equal((await now()).result, 'already');
  assert.equal((await cron()).due, 0);
  assert.equal(pushes, 1); assert.equal(product.notified_d7, true);
});
test('동시에 여러 번 불러도 한 번만 보내요', async () => {
  at('2026-12-22T13:38:00+09:00');
  const r = await Promise.all([now(), now(), now()]);
  assert.deepEqual(r.map((x) => x.result).sort(), ['already', 'already', 'sent']);
  assert.equal(pushes, 1);
});
test('오전 8시 발송 전에는 보내지 않고, 8시에 보낸 뒤에는 다시 보내지 않아요', async () => {
  at('2026-12-22T07:30:00+09:00');
  assert.equal((await now()).result, 'early');
  assert.equal((await cron()).sent, 1);
  mock.timers.setTime(new Date('2026-12-22T09:00:00+09:00').getTime());
  assert.equal((await now()).result, 'already');
  assert.equal(pushes, 1);
});
test('만료 당일이면 당일 알림을 보내요', async () => {
  at('2026-12-29T20:00:00+09:00');
  assert.equal((await now()).result, 'sent');
  assert.equal(product.notified_d0, true); assert.equal(product.notified_d7, false);
});
test('알림 날이 아니거나 켠 기기가 없으면 표시도 하지 않아요', async () => {
  at('2026-12-23T13:00:00+09:00');
  assert.equal((await now()).result, 'not_due');
  mock.timers.setTime(new Date('2026-12-22T13:00:00+09:00').getTime()); subs = [];
  assert.equal((await now()).result, 'no_device');
  assert.equal(product.notified_d7, false); assert.equal(pushes, 0);
});
test('보내지 못하면 표시를 되돌려 다시 시도할 수 있어요', async () => {
  at('2026-12-22T13:38:00+09:00'); pushStatus = 500;
  assert.equal((await now()).code, 502);
  assert.equal(product.notified_d7, false);
  pushStatus = 201;
  assert.equal((await now()).result, 'sent');
});
test('알림 제목에 제품명이 들어가고 날짜와 할 일을 알려 줘요', () => {
  assert.deepEqual(pushText('수분 크림', false, '2026-12-29'), { title: '수분 크림 사용기한이 7일 남았어요', body: '12월 29일까지 쓸 수 있어요. 새 제품을 미리 준비해 보세요' });
  assert.deepEqual(pushText('수분 크림', true, '2026-12-29'), { title: '수분 크림 오늘까지만 사용하세요', body: '사용기한이 오늘 끝나요. 내일부터는 새 제품으로 바꿔 주세요' });
});
test('앱 안 알림을 보여 줘도 푸시 기록은 바꾸지 않아요', async () => {
  const shown = [], opt = { inApp: (m) => shown.push(m), onClick() {} };
  await checkAndNotify([product], '2026-12-22', opt);
  await checkAndNotify([product], '2026-12-22', opt);
  assert.equal(shown.length, 1); assert.equal(product.notified_d7, false);
});
