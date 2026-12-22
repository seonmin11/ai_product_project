import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import daily from '../api/send-push.js';
import { showDueAlerts, pushText } from '../js/notify.js';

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
const cron = () => run(daily, { headers: { authorization: 'Bearer c' } });
const show = (d) => { const shown = []; showDueAlerts([product], d, (m) => shown.push(m)); return shown; };

test('앱을 먼저 열어 목록에서 봤어도 오전 8시 푸시는 한 번 가요', async () => {
  at('2026-12-22T08:00:00+09:00');
  assert.equal(show('2026-12-22').length, 1);
  assert.equal(show('2026-12-22').length, 0); // 같은 카드는 한 번만
  assert.equal(product.notified_d7, false);
  assert.equal((await cron()).sent, 1);
  assert.equal((await cron()).due, 0);
  assert.equal(pushes, 1); assert.equal(product.notified_d7, true);
});
test('비밀값이 틀리면 보내지 않아요', async () => {
  assert.equal((await run(daily, { headers: { authorization: 'Bearer x' } })).code, 401);
  assert.equal(pushes, 0);
});
test('알림 제목에 제품명이 들어가고 날짜와 할 일을 알려 줘요', () => {
  assert.deepEqual(pushText('수분 크림', false, '2026-12-29'), { title: '수분 크림 사용기한이 7일 남았어요', body: '12월 29일까지 쓸 수 있어요. 새 제품을 미리 준비해 보세요' });
  assert.deepEqual(pushText('수분 크림', true, '2026-12-29'), { title: '수분 크림 오늘까지만 사용하세요', body: '사용기한이 오늘 끝나요. 내일부터는 새 제품으로 바꿔 주세요' });
});
