// 설정의 "테스트 알림 보내기": 로그인한 사람이 지금 쓰는 기기 한 대로 확인용 알림을 바로 보내요.
//
// 권한: 사용자의 로그인 토큰으로 push_subscriptions를 읽어요. 행 단위 보안(RLS) 덕분에 자기 기기만 보여서
//       SUPABASE_SECRET_KEY 없이 동작하고, 다른 사람의 기기로는 보낼 수 없어요.
// 제품의 알림 기록(notified_d7 / notified_d0)은 바꾸지 않아요.
import { APP_NAME } from '../js/config.js';
import { sendPush } from '../lib/webpush.js';

// 브라우저 회사의 푸시 서버로만 보내요 (등록된 주소가 엉뚱한 서버를 가리켜도 요청하지 않게)
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.apple\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
export function isPushEndpoint(endpoint) {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch { return false; }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST만 허용돼요' });
  const auth = String(req.headers.authorization || '');
  if (!/^Bearer \S+$/.test(auth)) return res.status(401).json({ ok: false, error: '로그인이 필요해요' });
  const endpoint = req.body?.endpoint;
  if (!isPushEndpoint(endpoint)) return res.status(400).json({ ok: false, error: '알림 주소가 올바르지 않아요' });

  const env = process.env;
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim();
  const key = (env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || '').trim();
  const vapid = {
    publicKey: (env.VAPID_PUBLIC_KEY || '').trim(),
    privateKey: (env.VAPID_PRIVATE_KEY || '').trim(),
    subject: (env.VAPID_SUBJECT || 'https://cosmetic-alarm.vercel.app').trim(),
  };
  if (!url || !key || !vapid.publicKey || !vapid.privateKey) return res.status(500).json({ ok: false, error: '서버 알림 설정이 아직 끝나지 않았어요' });

  try {
    const r = await fetch(`${url}/rest/v1/push_subscriptions?select=endpoint,p256dh,auth&endpoint=eq.${encodeURIComponent(endpoint)}`, {
      headers: { apikey: key, Authorization: auth },
    });
    if (r.status === 401 || r.status === 403) return res.status(401).json({ ok: false, error: '로그인이 만료됐어요. 앱을 다시 열어 주세요' });
    if (!r.ok) throw new Error(`Supabase 조회 실패 (${r.status})`);
    const [sub] = await r.json();
    if (!sub) return res.status(404).json({ ok: false, error: '이 기기의 알림 등록을 찾지 못했어요. 알림을 껐다가 다시 켜 주세요' });

    const status = await sendPush(sub, { title: APP_NAME, body: '테스트 알림이에요. 만료 7일 전과 당일 오전 8시에 이렇게 알려 드려요', id: null }, vapid);
    if (status >= 200 && status < 300) return res.status(200).json({ ok: true });
    console.error('[test-push] 푸시 서버 응답', status);
    if (status === 404 || status === 410) return res.status(410).json({ ok: false, error: '이 기기의 알림 등록이 만료됐어요. 알림을 껐다가 다시 켜 주세요' });
    return res.status(502).json({ ok: false, error: `푸시 서버가 알림을 거절했어요 (${status})` });
  } catch (e) {
    console.error('[test-push]', e.message);
    return res.status(502).json({ ok: false, error: '테스트 알림을 보내지 못했어요. 잠시 뒤 다시 눌러 주세요' });
  }
}
