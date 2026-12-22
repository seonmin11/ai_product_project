import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import handler, { isPushEndpoint } from '../api/test-push.js';
import { encryptPayload } from '../lib/webpush.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const device = crypto.createECDH('prime256v1'); device.generateKeys();
const auth = crypto.randomBytes(16);
const vapid = crypto.createECDH('prime256v1'); vapid.generateKeys();
Object.assign(process.env, {
  SUPABASE_URL: 'https://db.test', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x',
  VAPID_PUBLIC_KEY: vapid.getPublicKey('base64url'), VAPID_PRIVATE_KEY: vapid.getPrivateKey('base64url'),
});
const endpoint = 'https://web.push.apple.com/abc';
const row = { endpoint, p256dh: device.getPublicKey('base64url'), auth: auth.toString('base64url') };

// 받는 기기 쪽에서 푸는 과정 (RFC 8291)
function decrypt(buf) {
  const salt = buf.subarray(0, 16), asPub = buf.subarray(21, 86), ct = buf.subarray(86);
  const h = (ikm, s, info, n) => Buffer.from(crypto.hkdfSync('sha256', ikm, s, info, n));
  const ikm = h(device.computeSecret(asPub), auth, Buffer.concat([Buffer.from('WebPush: info\0'), device.getPublicKey(), asPub]), 32);
  const d = crypto.createDecipheriv('aes-128-gcm', h(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), h(ikm, salt, 'Content-Encoding: nonce\0', 12));
  d.setAuthTag(ct.subarray(-16));
  return Buffer.concat([d.update(ct.subarray(0, -16)), d.final()]).subarray(0, -1).toString();
}
async function call({ token = 'Bearer user', body = { endpoint }, rows = [row], pushStatus = 201 } = {}) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return String(url).startsWith('https://db.test') ? Response.json(rows) : new Response(null, { status: pushStatus });
  };
  const out = {};
  const res = { status(c) { out.code = c; return this; }, json(j) { out.json = j; return this; } };
  await handler({ method: 'POST', headers: { authorization: token }, body }, res);
  return { ...out, calls };
}

test('암호화한 내용을 기기 쪽 키로 풀 수 있어요', () => {
  assert.equal(decrypt(encryptPayload('안녕', row.p256dh, row.auth)), '안녕');
});
test('내 기기로 테스트 알림을 보내고, 조회에는 사용자 토큰만 써요', async () => {
  const r = await call();
  assert.equal(r.code, 200);
  assert.equal(r.calls[0].init.headers.Authorization, 'Bearer user');
  assert.equal(r.calls[1].url, endpoint);
  assert.match(JSON.parse(decrypt(r.calls[1].init.body)).body, /테스트 알림/);
});
test('로그인하지 않았으면 아무 요청도 하지 않아요', async () => {
  const r = await call({ token: '' });
  assert.equal(r.code, 401); assert.equal(r.calls.length, 0);
});
test('내 기기가 아니면(RLS로 안 보이면) 보내지 않아요', async () => {
  const r = await call({ rows: [] });
  assert.equal(r.code, 404); assert.equal(r.calls.length, 1);
});
test('푸시 서버가 거절하면 실패로 알려요', async () => {
  assert.equal((await call({ pushStatus: 410 })).code, 410);
  assert.equal((await call({ pushStatus: 403 })).code, 502);
});
test('브라우저 회사의 푸시 서버 주소만 허용해요', () => {
  for (const u of [endpoint, 'https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x']) assert.ok(isPushEndpoint(u), u);
  for (const u of ['http://web.push.apple.com/x', 'https://evil.com/x', 'https://fcm.googleapis.com.evil.com/x', 'https://127.0.0.1/', undefined]) assert.ok(!isPushEndpoint(u), String(u));
});
