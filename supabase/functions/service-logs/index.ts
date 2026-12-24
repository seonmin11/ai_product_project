// 서비스 로그 저장 Edge Function
// 비밀 키는 Supabase가 이 함수에 자동으로 넣어 주는 환경변수에서만 읽어요. 코드에 키를 쓰지 마세요.
import { createClient } from 'npm:@supabase/supabase-js@2.120.1';
import { handle } from './core.mjs';

const env = (k: string) => (Deno.env.get(k) || '').trim();
const named = (k: string): Record<string, string> => { try { return JSON.parse(env(k)) || {}; } catch { return {}; } };

// 새 형식(sb_secret_...)을 먼저 쓰고, 없으면 예전 형식(service_role)을 써요
const secrets = named('SUPABASE_SECRET_KEYS');
const secretKey = secrets.default || Object.values(secrets)[0] || env('SUPABASE_SERVICE_ROLE_KEY');
const publicKeys = [...Object.values(named('SUPABASE_PUBLISHABLE_KEYS')), env('SUPABASE_ANON_KEY')].filter(Boolean);
// 로그를 받을 앱 주소. 바꾸려면 함수 비밀 값 LOG_ALLOWED_ORIGINS에 쉼표로 적어요
const allowedOrigins = (env('LOG_ALLOWED_ORIGINS') || 'https://cosmetic-alarm.vercel.app').split(',').map((s) => s.trim()).filter(Boolean);

const admin = createClient(env('SUPABASE_URL'), secretKey, { auth: { persistSession: false, autoRefreshToken: false } });

// IP와 사용자 ID는 비밀 키로 해시한 값만 빈도 제한에 써요. 날짜를 섞어서 다음 날에는 다른 값이 돼요
const hmacKey = crypto.subtle.importKey('raw', new TextEncoder().encode(secretKey), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
async function hash(text: string) {
  const day = new Date().toISOString().slice(0, 10);
  const sig = await crypto.subtle.sign('HMAC', await hmacKey, new TextEncoder().encode(`${day}|${text}`));
  return [...new Uint8Array(sig)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function verifyUser(token: string) {
  const { data, error } = await admin.auth.getClaims(token);
  const c = data?.claims;
  if (error || c?.role !== 'authenticated' || !c.sub) return null;
  return { id: c.sub, isAnonymous: c.is_anonymous === true };
}

async function ingest(actorKey: string, ipKey: string, logs: unknown[]) {
  const { data, error } = await admin.rpc('ingest_service_logs', { p_actor_key: actorKey, p_ip_key: ipKey, p_logs: logs });
  if (error) throw error;
  return data;
}

Deno.serve((req: Request) => handle(req, { allowedOrigins, publicKeys, verifyUser, hash, ingest }));
