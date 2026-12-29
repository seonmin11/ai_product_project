// Supabase 연결 + 로그인 (Google 로그인 / 로그인 없이 둘러보기)
// 라이브러리는 CDN(jsDelivr)의 supabase-js v2를 써요. URL과 공개 키는 서버 환경변수에서 받아요(/api/config).
// 개인정보 최소화: 앱은 로그인한 사람의 이메일·이름·프로필 사진을 화면에 보여 주거나 따로 저장하지 않아요.
//                  서비스 데이터는 user_id(무작위 ID)로만 연결돼요.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/+esm';
import { initLogger, setLogToken, logApiError } from './logger.js';
import { tr } from './i18n.js';

export let supabase = null;
export let appConfig = {}; // /api/config 결과 (공개 값만)

// 1) 연결만 하고, 저장된 로그인 세션이 있으면 돌려줘요. (예전처럼 자동으로 익명 로그인하지 않아요)
export async function connectSupabase() {
  let cfg;
  try {
    const r = await fetch('/api/config', { cache: 'no-store' });
    cfg = await r.json();
  } catch { logApiError('config', 'network'); throw new Error(tr('서버에 연결할 수 없어요. 인터넷 연결을 확인해 주세요')); }
  if (!cfg?.ok) logApiError('config', 'missing');
  if (!cfg?.ok) throw new Error(tr(cfg?.error) || tr('Supabase 설정을 읽지 못했어요'));
  appConfig = cfg;
  initLogger(cfg.supabaseUrl, cfg.supabaseKey);

  supabase ??= createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true, // Google 로그인 후 돌아왔을 때 주소의 code로 세션을 만들어요
      flowType: 'pkce',
    },
  });

  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) logApiError('auth', error);
  if (error) throw new Error(tr('로그인 상태를 확인하지 못했어요: ') + error.message);
  setLogToken(session?.access_token);
  cleanAuthParams();
  return session;
}

// Google 로그인에서 돌아온 뒤 주소창에 남은 ?code=... 를 지워요
function cleanAuthParams() {
  const u = new URL(location.href);
  let changed = false;
  for (const k of ['code', 'error', 'error_code', 'error_description', 'state']) {
    if (u.searchParams.has(k)) { u.searchParams.delete(k); changed = true; }
  }
  if (changed) history.replaceState(history.state, '', u.pathname + (u.search || '') + u.hash);
}

// 2) Google로 시작하기: Google 화면으로 이동했다가 이 앱으로 돌아와요
export async function signInWithGoogle() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: location.origin + location.pathname,
      queryParams: { prompt: 'select_account' }, // 여러 구글 계정 중 고를 수 있게
    },
  });
  if (error) logApiError('auth', error);
  if (error) throw new Error(tr('Google 로그인을 시작하지 못했어요: ') + error.message);
}

// 3) 로그인 없이 둘러보기: 익명 로그인 (버튼을 여러 번 눌러도 한 번만 만들어요)
let anonPending = null;
export function browseWithoutLogin() {
  anonPending ??= (async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (session) return session;
    const { data, error } = await supabase.auth.signInAnonymously();
    if (error) {
      logApiError('auth', error);
      const m = String(error.message || '');
      if (/anonymous.*disabled/i.test(m)) throw new Error(tr('지금은 둘러보기를 쓸 수 없어요. Google로 시작해 주세요'));
      throw new Error(tr('둘러보기를 시작하지 못했어요: ') + m);
    }
    return data.session;
  })().finally(() => { anonPending = null; });
  return anonPending;
}

// 4) 로그아웃: 이 기기의 로그인 정보만 지워요 (서버 데이터는 그대로)
export async function signOut() {
  await supabase.auth.signOut({ scope: 'local' });
}

// 5) 탈퇴: 내 계정과 서버에 있는 내 자료를 모두 지워요 (supabase/migrations/20261224070000_delete_my_account.sql)
export async function deleteAccount() {
  const { error } = await supabase.rpc('delete_my_account');
  if (error) { logApiError('db_delete', error); throw new Error(tr('탈퇴하지 못했어요. 잠시 뒤 다시 시도해 주세요')); }
}

export const isGuest = (session) => !!session?.user?.is_anonymous;
