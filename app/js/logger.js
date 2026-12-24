// 공통 로그 수집. sendLog()는 기다리지 않고, 어떤 경우에도 오류를 밖으로 던지지 않아요.
// 제품명·사진·날짜·이메일·토큰·오류 메시지 원문은 보내지 않아요. 정해진 항목만 골라 보내고, 서버가 한 번 더 검사해요.

// 이벤트 허용 목록 (supabase/functions/service-logs/core.mjs의 EVENTS와 같아야 해요)
export const EVENTS = ['page_view', 'login_google_start', 'login_guest', 'logout', 'photo_recognize', 'photo_not_cosmetic',
  'product_create', 'product_update', 'product_trash', 'product_restore', 'product_purge', 'sample_fill',
  'push_enable', 'push_disable', 'push_test', 'api_error', 'js_error'];

const FLUSH_MS = 2000;       // 이만큼 모았다가 한 번에 보내요
const MAX_BATCH = 20;
const MAX_QUEUE = 50;        // 서버 설정을 받기 전에 쌓아 둘 수 있는 양
const MAX_PER_LOAD = 200;    // 앱을 한 번 여는 동안 보낼 수 있는 양
const REPEAT_MS = 30000;     // 같은 오류는 30초에 한 번만
const MAX_FAILS = 3;         // 연속으로 실패하면 이번에는 그만 보내요

let endpoint = null, apiKey = null, token = null;
let page = 'boot';
let queue = [];
let timer = null, sent = 0, fails = 0, pausedUntil = 0;
const lastError = new Map();

export const startTimer = () => { const t = performance.now(); return () => Math.round(performance.now() - t); };

// 로그 한 건을 남겨요. 예: sendLog('product_create', { durationMs: 320 })
export function sendLog(eventName, options) {
  try {
    const { level = 'info', durationMs = null, errorCode = null, sourceLoc = null } = options || {};
    if (!EVENTS.includes(eventName) || sent >= MAX_PER_LOAD || queue.length >= MAX_QUEUE || fails >= MAX_FAILS) return;
    if (errorCode) {
      const k = `${errorCode}|${sourceLoc}`, now = Date.now();
      if (now - (lastError.get(k) ?? -Infinity) < REPEAT_MS) return;
      lastError.set(k, now);
    }
    const log = { event_name: eventName, level, page, occurred_at: new Date().toISOString() };
    if (Number.isFinite(durationMs)) log.duration_ms = Math.min(600000, Math.max(0, Math.round(durationMs)));
    if (errorCode) log.error_code = errorCode;
    if (sourceLoc) log.source_loc = sourceLoc;
    queue.push(log); sent++;
    if (queue.length >= MAX_BATCH) flush(); else timer ??= setTimeout(flush, FLUSH_MS);
  } catch { /* 로그 때문에 앱이 멈추면 안 돼요 */ }
}

export function flush() {
  try {
    clearTimeout(timer); timer = null;
    if (!endpoint || !queue.length || fails >= MAX_FAILS) return;
    if (Date.now() < pausedUntil) { queue = []; return; }
    const logs = queue.splice(0, MAX_BATCH);
    const headers = { 'Content-Type': 'application/json', apikey: apiKey };
    if (token) headers.Authorization = `Bearer ${token}`;
    // keepalive: 화면을 떠나는 중에도 전송을 마쳐요
    fetch(endpoint, { method: 'POST', headers, body: JSON.stringify({ logs }), keepalive: true, credentials: 'omit' })
      .then((r) => {
        if (r.status === 429) pausedUntil = Date.now() + 60000;
        else fails = r.ok ? 0 : fails + 1;
      })
      .catch(() => { fails++; });
    if (queue.length) timer = setTimeout(flush, FLUSH_MS);
  } catch { fails++; }
}

// ---- 연결 정보 ----
export function initLogger(supabaseUrl, publicKey) {
  endpoint = `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/service-logs`;
  apiKey = publicKey;
  if (queue.length) timer ??= setTimeout(flush, FLUSH_MS);
}
// 로그인 토큰은 요청 머리말에만 쓰고 로그 내용에는 넣지 않아요
// 로그인·로그아웃으로 바뀌면 쌓인 로그를 바뀌기 전 상태로 먼저 보내요
export function setLogToken(t) { if (!!t !== !!token) flush(); token = t || null; }

// ---- 화면 ----
export function setLogPage(name) { page = name || 'home'; }
let viewed = false;
export function logPageView(name) {
  if (name === page) return;
  page = name;
  // 첫 화면에는 앱을 연 뒤 화면이 보일 때까지 걸린 시간을 함께 남겨요
  sendLog('page_view', viewed ? {} : { durationMs: performance.now() });
  viewed = true;
}

// ---- 오류 ----
// 오류를 정해진 분류로만 바꿔요. 메시지는 종류를 가릴 때만 보고 보내지 않아요
export function errorKind(e) {
  const code = String(e?.code ?? '');
  if (/^[0-9A-Z]{5}$/.test(code)) return `pg_${code.toLowerCase()}`;
  if (/^PGRST\d{3}$/.test(code)) return code.toLowerCase();
  if (e?.name === 'AbortError' || e?.name === 'TimeoutError') return 'timeout';
  if (Number.isInteger(e?.status) && e.status >= 100 && e.status <= 599) return `http_${e.status}`;
  if (/fetch|network|load failed/i.test(String(e?.message ?? ''))) return 'network';
  return 'unknown';
}
// API 오류. error에는 오류 객체나 'network' 같은 분류를 넣어요
export function logApiError(source, error, { level = 'error', durationMs = null } = {}) {
  try { sendLog('api_error', { level, durationMs, errorCode: `${source}:${typeof error === 'string' ? error : errorKind(error)}` }); } catch { /* 무시 */ }
}

const ERROR_NAMES = ['error', 'typeerror', 'referenceerror', 'rangeerror', 'syntaxerror', 'urierror', 'evalerror', 'domexception'];
// 우리 앱 파일의 이름과 줄 번호만 뽑아요 (주소의 ?뒤 값은 버려요)
function ownLoc(url, line) {
  const m = String(url || '').startsWith(`${location.origin}/js/`) && /\/js\/([a-z-]+\.js)(?:\?|$)/.exec(url);
  return m && line ? `${m[1]}:${line}` : null;
}
function locFromStack(stack) {
  for (const m of String(stack || '').matchAll(/(https?:\/\/[^\s()]+?):(\d+):\d+/g)) { const l = ownLoc(m[1], m[2]); if (l) return l; }
  return null;
}
function logJsError(err, loc) {
  if (!loc) return; // 브라우저 확장 프로그램이나 외부 코드의 오류는 남기지 않아요
  const n = (err instanceof DOMException ? 'domexception' : String(err?.name || '').toLowerCase());
  sendLog('js_error', { level: 'error', errorCode: `js:${ERROR_NAMES.includes(n) ? n : 'unknown'}`, sourceLoc: loc });
}
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('error', (e) => { try { logJsError(e.error, ownLoc(e.filename, e.lineno) || locFromStack(e.error?.stack)); } catch { /* 무시 */ } });
  window.addEventListener('unhandledrejection', (e) => { try { logJsError(e.reason, locFromStack(e.reason?.stack)); } catch { /* 무시 */ } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  window.addEventListener('pagehide', flush);
}
