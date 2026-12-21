// Supabase 연결 + 익명 로그인 (1단계)
// 라이브러리는 CDN(jsDelivr)의 supabase-js v2를 써요. URL과 공개 키는 서버 환경변수에서 받아요(/api/config).
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/+esm';

export let supabase = null;

export async function connectSupabase() {
  let cfg;
  try {
    const r = await fetch('/api/config', { cache: 'no-store' });
    cfg = await r.json();
  } catch { throw new Error('서버에 연결할 수 없어요. 인터넷 연결을 확인해 주세요'); }
  if (!cfg?.ok) throw new Error(cfg?.error || 'Supabase 설정을 읽지 못했어요');

  supabase ??= createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });

  // 저장된 세션이 있으면 그대로, 없으면 익명 로그인
  const { data: { session }, error: getErr } = await supabase.auth.getSession();
  if (getErr) throw new Error('세션을 확인하지 못했어요: ' + getErr.message);
  if (session) return { session, isNew: false };

  const { data, error } = await supabase.auth.signInAnonymously();
  if (error) {
    const m = String(error.message || '');
    if (/anonymous.*disabled/i.test(m)) throw new Error('Supabase에서 익명 로그인이 꺼져 있어요 (Authentication → Sign In / Providers → Anonymous sign-ins 켜기)');
    throw new Error('익명 로그인에 실패했어요: ' + m);
  }
  return { session: data.session, isNew: true };
}
