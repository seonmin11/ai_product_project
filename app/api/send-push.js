// 매일 한국시간 오전 8시에 Supabase(pg_cron)가 호출해요.
// 오늘 만료 7일 전·당일인 제품을 찾아, 그 사용자가 알림을 켠 기기로 웹 푸시를 보내요.
//
// 필요한 Vercel 환경변수 (Production)
//   CRON_SECRET           : Supabase Vault의 push_cron_secret 값 (이 호출이 Supabase에서 왔는지 확인)
//   SUPABASE_SECRET_KEY   : Supabase 비밀 키(sb_secret_...). 이 서버 함수에서만 써요. 브라우저로 보내지 않아요
//   VAPID_PUBLIC_KEY      : 푸시 공개 키
//   VAPID_PRIVATE_KEY     : 푸시 비밀 키
//   VAPID_SUBJECT         : (선택) 연락처. 기본값 https://cosmetic-alarm.vercel.app
//   SUPABASE_URL 또는 VITE_SUPABASE_URL
//
// 테스트: POST /api/send-push?dry=1&today=2026-12-30  (보내지 않고 대상 개수만 확인)
// 개인정보: 응답과 로그에 이메일·이름·기기 주소를 남기지 않아요.
import crypto from 'node:crypto';
import { ALERT_DAYS_BEFORE } from '../js/config.js';
import { sendPush } from '../lib/webpush.js';
import { pushText } from '../js/notify.js';
import { fullName } from '../js/brands.js';

const kstDate = (base, addDays = 0) => {
  const d = base ? new Date(base + 'T00:00:00Z') : new Date(Date.now() + 9 * 3600e3);
  d.setUTCDate(d.getUTCDate() + addDays);
  return d.toISOString().slice(0, 10);
};

function authorized(req, secret) {
  const got = String(req.headers.authorization || '');
  const want = `Bearer ${secret}`;
  return got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST만 허용돼요' });
  const env = process.env;
  const secret = (env.CRON_SECRET || '').trim();
  if (!secret || !authorized(req, secret)) return res.status(401).json({ ok: false, error: '권한이 없어요' });

  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim();
  const key = (env.SUPABASE_SECRET_KEY || '').trim();
  const vapid = {
    publicKey: (env.VAPID_PUBLIC_KEY || '').trim(),
    privateKey: (env.VAPID_PRIVATE_KEY || '').trim(),
    subject: (env.VAPID_SUBJECT || 'https://cosmetic-alarm.vercel.app').trim(),
  };
  const missing = [['SUPABASE_URL', url], ['SUPABASE_SECRET_KEY', key], ['VAPID_PUBLIC_KEY', vapid.publicKey], ['VAPID_PRIVATE_KEY', vapid.privateKey]]
    .filter(([, v]) => !v).map(([n]) => n);
  if (missing.length) return res.status(500).json({ ok: false, error: `환경변수가 없어요: ${missing.join(', ')}` });

  const q = new URL(req.url, 'http://x').searchParams;
  const dry = q.get('dry') === '1';
  const base = /^\d{4}-\d{2}-\d{2}$/.test(q.get('today') || '') ? q.get('today') : null;
  const today = kstDate(base), d7 = kstDate(base, ALERT_DAYS_BEFORE);

  const rest = async (path, init = {}) => {
    const r = await fetch(`${url}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: key,
        ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}), // 예전 형식(service_role JWT) 키
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
    });
    if (!r.ok) throw new Error(`Supabase ${init.method || 'GET'} ${path.split('?')[0]} 실패 (${r.status})`);
    return r.status === 204 ? null : r.json();
  };

  try {
    // 1) 오늘 알림 대상 제품
    const or = `(and(computed_expiry.eq.${d7},notified_d7.is.false),and(computed_expiry.eq.${today},notified_d0.is.false))`;
    const due = await rest(`products?select=id,user_id,brand,product_name,category_id,computed_expiry&status=eq.active&or=${encodeURIComponent(or)}`);
    if (!due.length) return res.status(200).json({ ok: true, today, due: 0, sent: 0 });

    // 2) 그 사용자들의 알림 기기
    const userIds = [...new Set(due.map((p) => p.user_id))];
    const subs = await rest(`push_subscriptions?select=id,user_id,endpoint,p256dh,auth&user_id=in.(${userIds.join(',')})`);
    const subsByUser = Map.groupBy ? Map.groupBy(subs, (s) => s.user_id) : subs.reduce((m, s) => m.set(s.user_id, [...(m.get(s.user_id) || []), s]), new Map());

    const cats = await rest('categories?select=id,name');
    const catName = new Map(cats.map((c) => [c.id, c.name]));

    if (dry) {
      return res.status(200).json({ ok: true, dry: true, today, due: due.length, users: userIds.length, devices: subs.length });
    }

    // 3) 보내기
    const doneD7 = [], doneD0 = [], gone = new Set();
    let sent = 0, failed = 0;
    for (const p of due) {
      const list = (subsByUser.get(p.user_id) || []).filter((s) => !gone.has(s.id));
      if (!list.length) continue; // 알림을 켠 기기가 없으면 표시하지 않고 넘어가요 (앱을 열면 앱 안에서 알려 줘요)
      const isToday = p.computed_expiry === today;
      const name = (p.product_name && fullName(p, false)) || catName.get(p.category_id) || '화장품';
      const text = pushText(name, isToday, p.computed_expiry);
      let ok = false;
      for (const s of list) {
        try {
          const status = await sendPush(s, { ...text, id: p.id, name, expiry: p.computed_expiry, last: isToday }, vapid);
          if (status === 404 || status === 410) gone.add(s.id);
          else if (status >= 200 && status < 300) { ok = true; sent++; }
          else failed++;
        } catch { failed++; }
      }
      if (ok) (isToday ? doneD0 : doneD7).push(p.id);
    }

    // 4) 보낸 제품은 다시 보내지 않게 표시, 만료된 기기 주소는 삭제
    if (doneD7.length) await rest(`products?id=in.(${doneD7.join(',')})`, { method: 'PATCH', body: JSON.stringify({ notified_d7: true }), headers: { Prefer: 'return=minimal' } });
    if (doneD0.length) await rest(`products?id=in.(${doneD0.join(',')})`, { method: 'PATCH', body: JSON.stringify({ notified_d0: true }), headers: { Prefer: 'return=minimal' } });
    if (gone.size) await rest(`push_subscriptions?id=in.(${[...gone].join(',')})`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });

    return res.status(200).json({ ok: true, today, due: due.length, sent, failed, removedDevices: gone.size });
  } catch (e) {
    console.error('[send-push]', e.message);
    return res.status(500).json({ ok: false, error: e.message });
  }
}
