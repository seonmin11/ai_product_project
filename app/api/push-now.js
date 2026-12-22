// 오전 8시 발송이 지난 뒤에 등록(또는 수정)한 제품이 오늘 만료 7일 전·당일이면, 기다리지 않고 바로 알림을 보내요.
// (다음 날 8시에는 이미 6일 전이라 7일 전 알림을 영영 못 받기 때문이에요)
//
// 중복 방지: 보내기 전에 notified_d7 / notified_d0을 false → true로 바꾸는 데 성공한 요청만 보내요.
//            send-push도 같은 표시를 보기 때문에 같은 알림이 두 번 가지 않아요.
// 권한: 사용자의 로그인 토큰만 써요. RLS 덕분에 자기 제품과 자기 기기만 보여요.
//
// 응답 result: sent(보냄) · already(이미 보냄) · not_due(오늘 알림 날이 아님) · early(오전 8시 발송 전) · no_device(알림 켠 기기 없음)
import { ALERT_DAYS_BEFORE } from '../js/config.js';
import { sendPush, isPushEndpoint } from '../lib/webpush.js';
import { kstDate, dailyRunDone } from '../lib/expiry-push.js';
import { pushText } from '../js/notify.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST만 허용돼요' });
  const auth = String(req.headers.authorization || '');
  if (!/^Bearer \S+$/.test(auth)) return res.status(401).json({ ok: false, error: '로그인이 필요해요' });
  const id = String(req.body?.id || '');
  if (!/^[\w-]{1,64}$/.test(id)) return res.status(400).json({ ok: false, error: '제품 정보가 올바르지 않아요' });
  if (!dailyRunDone()) return res.status(200).json({ ok: true, result: 'early' });

  const env = process.env;
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim();
  const key = (env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || '').trim();
  const vapid = {
    publicKey: (env.VAPID_PUBLIC_KEY || '').trim(),
    privateKey: (env.VAPID_PRIVATE_KEY || '').trim(),
    subject: (env.VAPID_SUBJECT || 'https://cosmetic-alarm.vercel.app').trim(),
  };
  if (!url || !key || !vapid.publicKey || !vapid.privateKey) return res.status(500).json({ ok: false, error: '서버 알림 설정이 아직 끝나지 않았어요' });

  const rest = async (path, init = {}) => {
    const r = await fetch(`${url}/rest/v1/${path}`, { ...init, headers: { apikey: key, Authorization: auth, 'Content-Type': 'application/json', ...(init.headers || {}) } });
    if (!r.ok) throw new Error(`Supabase ${init.method || 'GET'} ${path.split('?')[0]} 실패 (${r.status})`);
    return r.status === 204 ? null : r.json();
  };

  try {
    const [p] = await rest(`products?select=id,product_name,computed_expiry,notified_d7,notified_d0,categories(name)&status=eq.active&id=eq.${id}`);
    const today = kstDate();
    const isToday = p?.computed_expiry === today;
    if (!p || !(isToday || p.computed_expiry === kstDate(null, ALERT_DAYS_BEFORE))) return res.status(200).json({ ok: true, result: 'not_due' });
    const flag = isToday ? 'notified_d0' : 'notified_d7';
    if (p[flag]) return res.status(200).json({ ok: true, result: 'already' });

    const subs = (await rest('push_subscriptions?select=endpoint,p256dh,auth')).filter((s) => isPushEndpoint(s.endpoint));
    if (!subs.length) return res.status(200).json({ ok: true, result: 'no_device' });

    // 먼저 표시한 요청 하나만 보낼 수 있어요
    const mark = (from, to) => rest(`products?id=eq.${id}&computed_expiry=eq.${p.computed_expiry}&${flag}=is.${from}&select=id`, {
      method: 'PATCH', body: JSON.stringify({ [flag]: to }), headers: { Prefer: 'return=representation' },
    });
    if (!(await mark(false, true)).length) return res.status(200).json({ ok: true, result: 'already' });

    const text = pushText(p.product_name || p.categories?.name || '화장품', isToday, p.computed_expiry);
    const done = await Promise.all(subs.map((s) => sendPush(s, { ...text, id: p.id }, vapid).then((st) => st >= 200 && st < 300, () => false)));
    if (done.some(Boolean)) return res.status(200).json({ ok: true, result: 'sent' });

    await mark(true, false); // 한 대에도 못 보냈으면 표시를 되돌려서 다시 시도할 수 있게 해요
    return res.status(502).json({ ok: false, error: '알림을 보내지 못했어요' });
  } catch (e) {
    console.error('[push-now]', e.message);
    return res.status(502).json({ ok: false, error: '알림을 보내지 못했어요' });
  }
}
