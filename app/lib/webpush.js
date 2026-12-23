// 웹 푸시 발송 (서버 전용). 외부 라이브러리 없이 Node 기본 crypto만 써요.
// - 내용 암호화: RFC 8291 (Message Encryption for Web Push, aes128gcm)
// - 발신자 인증: RFC 8292 (VAPID, ES256 JWT)
// 비밀 키(VAPID_PRIVATE_KEY)는 Vercel 환경변수에서만 읽어요. 이 파일에는 키가 없어요.
import crypto from 'node:crypto';

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const fromB64u = (s) => Buffer.from(String(s), 'base64url');
const hkdf = (ikm, salt, info, len) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, len));

// 브라우저 구독 키(p256dh, auth)로 내용을 암호화해요
export function encryptPayload(text, p256dh, auth, { salt = crypto.randomBytes(16), ecdh = null } = {}) {
  const uaPublic = fromB64u(p256dh);   // 65바이트 (0x04 + x + y)
  const authSecret = fromB64u(auth);   // 16바이트
  if (uaPublic.length !== 65 || authSecret.length !== 16) throw new Error('구독 키 형식이 올바르지 않아요');

  const as = ecdh || crypto.createECDH('prime256v1');
  if (!ecdh) as.generateKeys();
  const asPublic = as.getPublicKey();  // 65바이트
  const ecdhSecret = as.computeSecret(uaPublic);

  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
  const ikm = hkdf(ecdhSecret, authSecret, keyInfo, 32);
  const cek = hkdf(ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hkdf(ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12);

  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const plain = Buffer.concat([Buffer.from(text, 'utf8'), Buffer.from([0x02])]); // 마지막 레코드 구분자
  const ct = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);

  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);      // record size
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, ct]);
}

// VAPID 인증 헤더
export function vapidHeader(endpoint, { subject, publicKey, privateKey }) {
  const pub = fromB64u(publicKey);
  if (pub.length !== 65) throw new Error('VAPID_PUBLIC_KEY 형식이 올바르지 않아요');
  const key = crypto.createPrivateKey({
    format: 'jwk',
    key: { kty: 'EC', crv: 'P-256', d: privateKey, x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) },
  });
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claims = b64u(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: subject,
  }));
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${claims}`), { key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${publicKey}`;
}

// 브라우저 회사의 푸시 서버로만 보내요 (등록된 주소가 엉뚱한 서버를 가리켜도 요청하지 않게)
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.apple\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
export function isPushEndpoint(endpoint) {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch { return false; }
}

// 푸시 1건 발송. HTTP 상태 코드를 돌려줘요 (201·200 성공, 404·410 구독 만료)
export async function sendPush(sub, data, vapid) {
  const body = encryptPayload(JSON.stringify(data), sub.p256dh, sub.auth);
  const r = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(12 * 3600),
      Urgency: 'normal',
      Authorization: vapidHeader(sub.endpoint, vapid),
    },
    body,
  });
  return r.status;
}
