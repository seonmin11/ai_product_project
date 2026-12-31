// 로그 요청 검사 (Deno Edge Function과 Node 테스트가 같이 써요. 외부 라이브러리 없음)

const PROBLEM = ['warn', 'error'];
// 이벤트 허용 목록과 이벤트마다 쓸 수 있는 로그 레벨. 앱(js/logger.js)의 EVENTS와 같아야 해요.
export const EVENTS = {
  page_view: ['info'],
  login_google_start: ['info'], login_guest: ['info'], logout: ['info'],
  photo_recognize: ['info'], photo_not_cosmetic: ['warn'],
  product_create: ['info'], product_update: ['info'], product_trash: ['info'], product_restore: ['info'], product_purge: ['info'], sample_fill: ['info'],
  push_enable: ['info'], push_disable: ['info'], push_test: ['info'],
  api_error: PROBLEM, js_error: ['error'],
};
export const PAGES = ['boot', 'home', 'items', 'trash', 'login', 'guide', 'sample', 'capture', 'edit', 'settings', 'browse', 'product'];
export const API_SOURCES = ['config', 'ai_status', 'recognize', 'name_check', 'auth', 'db_load', 'db_save', 'db_delete', 'push', 'test_push', 'plan'];
const API_CODE = new RegExp(`^(${API_SOURCES.join('|')}):(network|timeout|decode|missing|unknown|http_[1-5]\\d{2}|pg_[0-9a-z]{5}|pgrst\\d{3})$`);
const JS_CODE = /^js:(error|typeerror|referenceerror|rangeerror|syntaxerror|urierror|evalerror|domexception|unknown)$/;
export const FILES = ['agent', 'art', 'shelf', 'app', 'brands', 'browse', 'categorize', 'config', 'cosmetic', 'en', 'expiry', 'guide-data', 'guide', 'i18n', 'logger', 'nav', 'notify', 'plan', 'push', 'recognize', 'remote', 'sanitize', 'storage', 'supabase', 'trash', 'uv'];
const LOC = new RegExp(`^(${FILES.join('|')})\\.js:\\d{1,6}$`);

const FIELDS = ['event_name', 'level', 'page', 'duration_ms', 'error_code', 'source_loc', 'occurred_at'];
export const MAX_BATCH = 20;
export const MAX_BODY = 16 * 1024;
const DAY = 86400000;

// 올바르면 저장할 모양으로, 아니면 null. 모르는 필드가 하나라도 있으면 버려서 원문이 섞여 들어오지 못해요.
export function validateLog(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (Object.keys(raw).some((k) => !FIELDS.includes(k))) return null;
  const { event_name, level, page, duration_ms = null, error_code = null, source_loc = null, occurred_at } = raw;
  if (typeof event_name !== 'string' || !Object.hasOwn(EVENTS, event_name) || !EVENTS[event_name].includes(level)) return null;
  if (!PAGES.includes(page)) return null;
  if (duration_ms !== null && !(Number.isInteger(duration_ms) && duration_ms >= 0 && duration_ms <= 600000)) return null;
  const codeRule = { api_error: API_CODE, js_error: JS_CODE }[event_name];
  if (codeRule ? !(typeof error_code === 'string' && codeRule.test(error_code)) : error_code !== null) return null;
  if (source_loc !== null && !(event_name === 'js_error' && typeof source_loc === 'string' && LOC.test(source_loc))) return null;
  if (typeof occurred_at !== 'string' || occurred_at.length > 30) return null;
  const t = Date.parse(occurred_at);
  if (Number.isNaN(t)) return null;
  // 기기 시계가 크게 틀리면(하루 넘게 이전, 5분 넘게 이후) 서버 시각을 써요
  const at = t < now - DAY || t > now + 300000 ? now : t;
  return { event_name, level, page, duration_ms, error_code, source_loc, occurred_at: new Date(at).toISOString() };
}

// 크기 제한을 넘으면 끝까지 읽지 않고 null
async function readLimited(req) {
  if (Number(req.headers.get('content-length')) > MAX_BODY) return null;
  if (!req.body) return '';
  const reader = req.body.getReader();
  const dec = new TextDecoder();
  let size = 0, text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + dec.decode();
    size += value.byteLength;
    if (size > MAX_BODY) { await reader.cancel(); return null; }
    text += dec.decode(value, { stream: true });
  }
}

// deps: allowedOrigins[], publicKeys[], verifyUser(token) → {id, isAnonymous}|null, hash(text) → string, ingest(actorKey, ipKey, logs) → 'ok'|'limited'
export async function handle(req, deps) {
  const origin = req.headers.get('origin') || '';
  const allowed = deps.allowedOrigins.includes(origin);
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin' };
  if (allowed) Object.assign(headers, {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
    'Access-Control-Max-Age': '86400',
  });
  const send = (status, body, extra) => new Response(body ? JSON.stringify(body) : null, { status, headers: { ...headers, ...extra } });

  if (!allowed) return send(403, { error: 'origin_not_allowed' });
  if (req.method === 'OPTIONS') return send(204);
  if (req.method !== 'POST') return send(405, { error: 'method_not_allowed' });
  if (!deps.publicKeys.includes(req.headers.get('apikey') || '')) return send(401, { error: 'invalid_key' });
  if (!/^application\/json\b/i.test(req.headers.get('content-type') || '')) return send(415, { error: 'json_only' });

  const text = await readLimited(req);
  if (text === null) return send(413, { error: 'too_large' });
  let body;
  try { body = JSON.parse(text); } catch { return send(400, { error: 'invalid_json' }); }
  const raw = body?.logs;
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_BATCH) return send(400, { error: 'invalid_logs' });
  const logs = raw.map((l) => validateLog(l)).filter(Boolean);
  if (!logs.length) return send(400, { error: 'invalid_logs' });

  try {
    // 사용자 종류는 브라우저 말을 믿지 않고 서버가 확인한 토큰으로만 정해요
    const auth = req.headers.get('authorization');
    let user = null;
    if (auth) {
      const token = /^Bearer\s+(\S+)$/i.exec(auth)?.[1];
      user = token ? await deps.verifyUser(token) : null;
      if (!user) return send(401, { error: 'invalid_token' });
    }
    // 앞쪽 x-forwarded-for는 꾸밀 수 있어서 cf-connecting-ip를 먼저 써요. 어느 쪽이든 하루 전체 한도가 마지막으로 막아요
    const ip = req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
    const ipKey = await deps.hash(`ip:${ip}`);
    const actorKey = user ? await deps.hash(`user:${user.id}`) : `v:${ipKey}`;
    const actor_type = !user ? 'visitor' : user.isAnonymous ? 'guest' : 'member';
    const result = await deps.ingest(actorKey, ipKey, logs.map((l) => ({ ...l, actor_type })));
    if (result === 'limited') return send(429, { error: 'rate_limited' }, { 'Retry-After': '60' });
    return send(200, { ok: true, accepted: logs.length, rejected: raw.length - logs.length });
  } catch (e) {
    console.error('service-logs failed:', String(e?.code || e?.name || 'unknown')); // 내용은 남기지 않아요
    return send(500, { error: 'server_error' });
  }
}
