// 사진 → AI 인식. 서버(api/recognize.js)가 없거나 API 키가 없으면 데모 모드로 동작해요.
import { RECOGNIZE_ENDPOINT, IMAGE_MAX_SIDE, IMAGE_MAX_SIDE_MULTI } from './config.js';
import { sanitizeRecognition } from './sanitize.js';
import { logApiError, startTimer } from './logger.js';
import { tr } from './i18n.js';

// unreachable: 서버가 늦거나 인터넷이 끊겨서 확인하지 못함 (서버가 없는 것과 달라요 → 데모로 바꾸지 않음)
export async function detectBackend(ms = 3000) {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    const r = await fetch(RECOGNIZE_ENDPOINT, { signal: ctl.signal });
    clearTimeout(t);
    if (r.status === 404) return { ok: false, hasKey: false }; // 서버 자체가 없음 (미리보기 등)
    if (!r.ok) { logApiError('ai_status', r, { level: 'warn' }); return { ok: false, hasKey: false, unreachable: true }; }
    const j = await r.json();
    return { ok: !!j.ok, hasKey: !!j.hasKey };
  } catch (e) { logApiError('ai_status', e, { level: 'warn' }); return { ok: false, hasKey: false, unreachable: true }; }
}

// 사진을 줄여서 JPEG base64로 (원본은 어디에도 저장하지 않음)
async function toJpegBase64(file, maxSide) {
  const bmp = await createImageBitmap(file).catch(() => null);
  let w, h, src = bmp;
  if (!bmp) {
    src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  }
  w = src.width; h = src.height;
  const s = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * s); c.height = Math.round(h * s);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  bmp?.close?.();
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}

// files: 같은 제품을 찍은 사진 1~3장. 한 번에 보내서 결과 하나로 받아요
export async function recognizeWithAI(files, signal) {
  const side = files.length > 1 ? IMAGE_MAX_SIDE_MULTI : IMAGE_MAX_SIDE;
  const images = [];
  const took = startTimer();
  try { for (const f of files) images.push(await toJpegBase64(f, side)); }
  catch { logApiError('recognize', 'decode', { level: 'warn' }); throw new Error(tr('사진을 열 수 없어요')); }
  let r;
  try {
    r = await fetch(RECOGNIZE_ENDPOINT, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ images, media_type: 'image/jpeg' }), signal,
    });
  } catch (e) {
    logApiError('recognize', e, { durationMs: took() });
    if (e.name === 'AbortError') throw new Error(tr('시간이 너무 오래 걸려요'));
    throw new Error(tr('네트워크에 연결할 수 없어요'));
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) logApiError('recognize', r, { durationMs: took() });
  if (!r.ok) throw new Error(tr(j.error) || tr('인식에 실패했어요'));
  return sanitizeRecognition(j);
}

// 제품 이름이 화장품인지 AI에 물어봐요. 실패하면 null (이때는 막지 않음)
export async function checkNameWithAI(name) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(RECOGNIZE_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }), signal: ctl.signal });
    if (!r.ok) { logApiError('name_check', r, { level: 'warn' }); return null; }
    const j = await r.json();
    return { is_cosmetic: j.is_cosmetic !== false, category: j.category || null };
  } catch (e) { logApiError('name_check', e, { level: 'warn' }); return null; } finally { clearTimeout(t); }
}

// ---- 데모 모드: 사진을 실제로 읽지 않고, 예시 결과를 차례로 채워요 ----
const SAMPLES = [
  { product_name: tr('수분 크림'), category: '로션·크림', expiry_date: '2028-03-15', expiry_precision: 'day', pao_months: 12, uncertain_fields: [] },
  { product_name: tr('볼륨 마스카라'), category: '마스카라', expiry_date: null, expiry_precision: null, pao_months: 6, uncertain_fields: [] },
  { product_name: tr('데일리 선크림'), category: '선크림', expiry_date: '2027-08', expiry_precision: 'month', pao_months: null, uncertain_fields: [] },
  { product_name: null, category: '스킨·토너', expiry_date: '2027-05-20', expiry_precision: 'day', pao_months: null, uncertain_fields: ['pao_months'] },
  { fail: true },
];
let demoIdx = 0;
export async function recognizeDemo() {
  await new Promise((r) => setTimeout(r, 1200));
  const s = SAMPLES[demoIdx++ % SAMPLES.length];
  if (s.fail) throw new Error(tr('사진에서 글씨를 읽지 못했어요 (데모: 실패 상황 예시)'));
  return sanitizeRecognition(s);
}
