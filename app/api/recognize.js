// AI 사진 인식 API (Vercel 서버리스 함수 / 로컬 dev-server.js 에서 같이 씀)
// Google Gemini API를 씁니다. 키는 환경변수 GEMINI_API_KEY 에서만 읽어요. 코드에 키를 쓰지 마세요.
import { GoogleGenAI, ApiError } from '@google/genai';
import { CATEGORIES, MAX_PHOTOS } from '../js/config.js';
import { sanitizeRecognition } from '../js/sanitize.js';

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash';

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['is_cosmetic', 'brand', 'product_name', 'category', 'expiry_date', 'expiry_precision', 'pao_months', 'uncertain_fields'],
  properties: {
    is_cosmetic: { type: 'boolean' },
    brand: { type: ['string', 'null'], description: '용기에 보이는 브랜드 이름만. 안 보이면 null' },
    product_name: { type: ['string', 'null'], description: '브랜드를 뺀 제품명' },
    category: { type: 'string', enum: CATEGORIES },
    expiry_date: { type: ['string', 'null'], description: 'YYYY-MM-DD' },
    expiry_precision: { type: ['string', 'null'], enum: ['day', 'month', null] },
    pao_months: { type: ['integer', 'null'] },
    uncertain_fields: { type: 'array', items: { type: 'string', enum: ['brand', 'product_name', 'category', 'expiry_date', 'pao_months'] } },
  },
};

const SYSTEM = `당신은 화장품 용기 사진에서 표시 정보를 읽는 도우미입니다. 보이는 글자만 읽고, 추측하지 않습니다. (단, 카테고리는 아래 순서에 따라 정합니다.)

읽을 항목
- is_cosmetic: 화장품이면 true. 스킨케어·메이크업·선케어·클렌징뿐 아니라 샴푸·린스 같은 두발용 제품, 바디워시·바디로션·비누·핸드크림 같은 인체 세정·바디 제품, 향수, 네일, 면도용 제품, 데오드란트도 모두 화장품(true)입니다. 치약·가글 같은 구강용품, 연고·안약·파스·상처치료제·무좀약·여드름 치료제 같은 의약품과 의약외품(포장에 "일반의약품", "전문의약품", "의약외품", 효능·효과, 용법·용량이 적혀 있음), 인조 속눈썹, 마사지기·미용 기기·면도기·브러시·퍼프 같은 도구, 섬유 탈취제·디퓨저, 전자제품, 음식, 영양제는 false. "기능성화장품"이라고 적힌 제품과 제약회사·병원·약국 브랜드의 화장품(더마·시카 크림 등)은 true. 용기는 화장품 같은데 종류를 모르겠으면 true.
- brand: 용기에 글자나 로고로 보이는 브랜드 이름. 용기에 적힌 표기 그대로 적습니다. 브랜드가 안 보이면 반드시 null입니다. 제품명, 용기 모양, 색으로 브랜드를 추측하지 마세요. 제조사·책임판매업자 이름은 브랜드가 아닙니다.
- product_name: 용기에 보이는 제품명에서 브랜드를 뺀 나머지. 띄어쓰기·대소문자·기호까지 용기에 적힌 그대로 옮겨 적으세요 (예: "la et"을 "laet"으로 붙이거나 철자를 고치지 마세요). 브랜드 이름은 brand에만 적고 product_name에는 넣지 마세요 (예: "ETUDE 컬 픽스 마스카라" → brand "ETUDE", product_name "컬 픽스 마스카라"). 안 보이면 null.
- category: 다음 중 하나 — ${CATEGORIES.join(', ')}.
  샴푸·린스·바디워시·바디로션·비누·핸드크림·향수·네일·쉐이빙 폼·데오드란트→기타. 얼굴용 폼 클렌저→클렌저.
  정하는 순서: (1) 제품명·용기 글자에 있는 종류 단어(예: "볼륨 마스카라"→마스카라, "수분 크림"→로션·크림, "선쿠션"·"SPF 선스틱"→선크림, "틴트"→립, "앰플"→에센스·세럼, "클렌징 폼"→클렌저, "오일투폼"·"크림 투 오일"·"젤 to 폼"처럼 형태가 바뀌는 이름→클렌저)
  (2) 글자가 없으면 용기 모양(마스카라 솔이 달린 가는 통, 쿠션 팩트, 립스틱 케이스, 섀도 팔레트, 펌프·튜브 등)
  (3) 그래도 모르겠으면 "기타". (1)이 아니라 (2)로만 정했다면 uncertain_fields에 "category"를 넣으세요.
  카테고리는 위 목록에 있는 글자 그대로만 쓰세요.
- expiry_date: 사용기한. 예) "사용기한 2027.03.15", "EXP 2027.03", "~까지 2027-03-15", "2027.03.15까지". YYYY-MM-DD로 적습니다.
- expiry_precision: 일까지 읽히면 "day", 연·월만 읽히면 "month"(이때 expiry_date는 그 달 1일로 적고 uncertain_fields에 "expiry_date"를 넣음).
- pao_months: 개봉 후 사용기간. 뚜껑 열린 통 그림 안/옆의 "12M", 또는 "개봉 후 사용기간 12개월". 개월 수 정수.

반드시 지킬 규칙
1. 제조번호(로트 번호, 예: "L2304A", "B123", "LOT 23A01")와 제조일자("MFG", "제조일", "제조연월일")는 사용기한이 아닙니다. expiry_date나 pao_months에 절대 넣지 마세요.
2. 흐리거나 잘려서 확실하지 않은 값은 null로 두거나, 읽은 값을 넣되 uncertain_fields에 그 항목 이름을 넣으세요.
3. 화장품이 아니면 is_cosmetic을 false로 두고, 나머지 값은 모두 null(category는 "기타"), uncertain_fields는 빈 배열로 두세요. 화장품이 아닌 물건의 이름·날짜는 읽지 마세요. 화장품인데 표시 글자만 안 보이면 모든 값을 null(category는 "기타")로 두고 uncertain_fields에 brand를 뺀 모든 항목을 넣으세요. brand가 null이면 uncertain_fields에 "brand"를 넣지 않습니다.
4. 사진이 여러 장이면 같은 제품을 다른 면에서 찍은 것입니다. 모든 사진을 보고 항목마다 값을 찾아 결과 하나로 합치세요. 한 사진에만 보이는 값도 쓰고, 그 값이 다른 사진에 안 보인다는 이유로 uncertain_fields에 넣지 마세요.
5. 사진끼리 값이 서로 다르면 더 또렷한 쪽을 쓰고 uncertain_fields에 그 항목을 넣으세요. 서로 다른 제품으로 보이면 첫 번째 사진의 제품만 읽고 uncertain_fields에 모든 항목을 넣으세요.`;


const NAME_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['is_cosmetic', 'category'],
  properties: { is_cosmetic: { type: 'boolean' }, category: { type: 'string', enum: CATEGORIES } },
};
const NAME_SYSTEM = `제품 이름을 보고 화장품인지 판단합니다.
- true: 스킨케어·메이크업·선케어·클렌징, 샴푸·린스 같은 두발용 제품, 바디워시·바디로션·비누·핸드크림 같은 바디·인체 세정 제품, 향수, 네일, 면도용 제품(쉐이빙 폼 등), 데오드란트 (브랜드명이나 별명만 있어도 그런 제품일 수 있으면 true)
- false: 연고·안약·파스·상처치료제 같은 의약품·의약외품(예: 후시딘, 마데카솔 연고, 리도멕스 크림), 치약·가글 같은 구강용품, 인조 속눈썹, 마사지기·미용 기기·면도기·브러시·퍼프 같은 도구, 섬유 탈취제·디퓨저, 전자제품, 옷·가방, 음식, 영양제
- "마데카 크림"처럼 제약회사 브랜드라도 화장품이면 true. 그 밖에 애매하면 true로 답하세요.
- category: 다음 중 하나 — ${CATEGORIES.join(', ')}. "오일투폼", "크림투오일"처럼 "형태+투+형태" 이름은 클렌저. 샴푸·린스·바디워시·비누·핸드크림·향수·네일·쉐이빙 폼·데오드란트→기타. 모르면 "기타".`;

async function checkName(name, res) {
  const r = await gen({
    model: MODEL,
    contents: [{ role: 'user', parts: [{ text: `제품 이름: ${name}` }] }],
    config: { systemInstruction: NAME_SYSTEM, responseMimeType: 'application/json', responseJsonSchema: NAME_SCHEMA, temperature: 0 },
  }, 8000);
  const j = safeJson(stripFence(r.text)) || {};
  return res.status(200).json({ is_cosmetic: j.is_cosmetic !== false, category: CATEGORIES.includes(j.category) ? j.category : null });
}

// 상품명으로 "개봉 후 사용기간"을 구글 검색해서 찾아요 (상품정보제공고시 기준). 사용기한 날짜는 찾지 않아요.
const PAO_SYSTEM = `화장품 제품명을 받아, 구글 검색으로 그 제품의 "개봉 후 사용기간"을 찾습니다.
- 먼저 "<제품명> 상품정보제공고시 개봉 후 사용기간"으로 찾으세요. 쇼핑몰 상품정보제공고시(올리브영, 쿠팡, 브랜드 공식몰 등)의 "사용기한(또는 개봉 후 사용기간)" 항목을 봅니다.
- 예: "개봉 전 30개월 / 개봉 후 12개월" → pao_months 12. "개봉 후 6개월" → 6. "제조일로부터 36개월"만 있고 개봉 후 기간이 없으면 null.
- "개봉 후 즉시 사용"(1회용 마스크팩 등)이면 pao_months 0, immediate true.
- 같은 이름이라도 다른 제품(용량만 다른 건 괜찮음)이면 쓰지 마세요. 확실하지 않으면 null.
- 제조번호나 날짜를 만들어 내지 마세요.
반드시 JSON 한 줄로만 답하세요: {"pao_months": 정수 또는 null, "immediate": true/false, "matched_name": "찾은 제품명 또는 null", "evidence": "근거 문구 그대로 짧게 또는 null"}`;

const PAO_NOSEARCH = `화장품 제품명을 받아, 당신이 이미 알고 있는 정보로 그 제품의 "개봉 후 사용기간"(상품정보제공고시 기준)을 답합니다.
- 그 제품의 실제 표시 값을 알고 있을 때만 숫자를 쓰고, 모르거나 확실하지 않으면 null로 답하세요. 비슷한 제품으로 짐작하지 마세요.
반드시 JSON 한 줄로만 답하세요: {"pao_months": 정수 또는 null, "immediate": true/false, "matched_name": "제품명 또는 null", "evidence": null}`;

async function lookupPao(name, res) {
  // 검색은 최대 15초, 검색 없이 묻기는 최대 8초
  const ask = (search) => gen({
    model: MODEL,
    contents: [{ role: 'user', parts: [{ text: `제품명: ${name}` }] }],
    config: search
      ? { systemInstruction: PAO_SYSTEM, tools: [{ googleSearch: {} }], temperature: 0 }
      : { systemInstruction: PAO_NOSEARCH, responseMimeType: 'application/json', temperature: 0 },
    ...(search ? { noFallback: true } : {}),
  }, search ? 15000 : 8000);
  let r, via = 'search';
  // 무료 키는 구글 검색이 막혀 있어요. 결제를 등록한 뒤 환경변수 PAO_SEARCH=on 으로 켜면 검색부터 해요.
  // 검색이 한 번 한도(429)에 걸리면 6시간 동안은 검색을 건너뛰어 무료 사용량을 아껴요
  const useSearch = process.env.PAO_SEARCH === 'on' && (blockedUntil.get('search') || 0) <= Date.now();
  if (!useSearch) { r = await ask(false); via = 'knowledge'; }
  else try { r = await ask(true); }
  catch (e) {
    // 구글 검색 사용량이 없거나(무료 등급) 막히거나 너무 오래 걸리면, 검색 없이 AI가 아는 정보로 한 번 더
    const timedOut = e instanceof TimeoutError;
    if (e instanceof ApiError && e.status === 429) blockedUntil.set('search', Date.now() + 6 * 60 * 60 * 1000);
    if (!timedOut && (!(e instanceof ApiError) || (![429, 400, 403, 404].includes(e.status) && e.status < 500))) throw e;
    console.error('pao search unavailable, falling back:', timedOut ? 'timeout' : e.status, timedOut ? '' : String(e.message || '').slice(0, 200));
    r = await ask(false); via = 'knowledge';
  }
  const j = safeJson(stripFence(extractJson(r.text))) || {};
  const n = Number(j.pao_months);
  const pao = j.pao_months != null && Number.isInteger(n) && n >= 1 && n <= 60 ? n : null;
  const chunks = r.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const src = chunks.map((c) => c.web).filter((w) => w?.uri).slice(0, 2).map((w) => ({ title: String(w.title || '').slice(0, 80), uri: w.uri }));
  return res.status(200).json({
    pao_months: pao,
    immediate: j.immediate === true,
    matched_name: typeof j.matched_name === 'string' ? j.matched_name.slice(0, 80) : null,
    evidence: typeof j.evidence === 'string' ? j.evidence.slice(0, 120) : null,
    sources: via === 'search' ? src : [],
    via,
  });
}
function extractJson(t) { if (typeof t !== 'string') return t; const m = t.match(/\{[\s\S]*\}/); return m ? m[0] : t; }

let ai;
// Gemini 호출마다 시간 제한을 걸어요. 응답이 늦으면 끊고, 화면에는 항상 답(JSON)을 돌려줘요.
class TimeoutError extends Error { constructor() { super('timeout'); this.name = 'TimeoutError'; } }
// 무료 키는 모델마다 하루 요청 수 한도가 따로 있어요. 한 모델이 한도(429)에 걸리거나 없으면(404) 다음 모델로 넘어가요.
// 바꾸려면 환경변수 GEMINI_FALLBACK_MODELS 에 쉼표로 적어요.
const FALLBACKS = (process.env.GEMINI_FALLBACK_MODELS || 'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-2.5-flash,gemini-2.5-flash-lite')
  .split(',').map((m) => m.trim()).filter(Boolean);
const blockedUntil = new Map(); // 한도에 걸린 모델은 잠시 건너뛰어요 (같은 서버가 살아 있는 동안)
// 과부하(5xx)나 시간 초과가 난 모델은 5분 동안 맨 뒤로 보내요 (아예 빼지는 않아요)
const busyUntil = new Map();
// ms = 모델을 바꿔 가며 시도하는 시간까지 모두 합친 제한. 한 모델이 최대 절반까지만 쓰게 해서 예비 모델 차례를 남겨요.
async function gen(params, ms) {
  const { noFallback, ...rest } = params;
  const first = params.model || MODEL;
  if (noFallback) return genOnce({ ...rest, model: first }, ms);
  const isBusy = (m) => (busyUntil.get(m) || 0) > Date.now();
  const all = [...new Set([first, ...FALLBACKS])].filter((m) => (blockedUntil.get(m) || 0) <= Date.now());
  const models = [...all.filter((m) => !isBusy(m)), ...all.filter(isBusy)];
  const deadline = Date.now() + ms;
  let last;
  for (const model of models) {
    const left = deadline - Date.now();
    if (last && left < 1000) break;
    try {
      const r = await genOnce({ ...rest, model }, Math.min(left, ms / 2));
      busyUntil.delete(model);
      if (model !== first) console.log('served by fallback model:', model);
      return r;
    } catch (e) {
      const st = e instanceof ApiError ? e.status : 0;
      const timedOut = e instanceof TimeoutError;
      if (!timedOut && st !== 429 && st !== 404 && st < 500) throw e;
      console.error('model unavailable, trying next:', model, timedOut ? 'timeout' : st);
      if (st === 429) blockedUntil.set(model, Date.now() + 30 * 60 * 1000);
      else if (st === 404) blockedUntil.set(model, Date.now() + 24 * 60 * 60 * 1000);
      else busyUntil.set(model, Date.now() + 5 * 60 * 1000);
      last = e;
    }
  }
  throw last || new ApiError({ message: 'all models are over quota', status: 429 });
}
async function genOnce(params, ms) {
  const ctl = new AbortController();
  let t;
  const timer = new Promise((_, rej) => { t = setTimeout(() => { ctl.abort(); rej(new TimeoutError()); }, ms); });
  try {
    return await Promise.race([
      ai.models.generateContent({ ...params, config: { ...params.config, abortSignal: ctl.signal } }),
      timer,
    ]);
  } finally { clearTimeout(t); }
}
const TIMEOUT_MSG = '응답이 너무 오래 걸려요. 잠시 뒤 다시 시도해 주세요';
const MEDIA = ['image/jpeg', 'image/png', 'image/webp'];

export default async function handler(req, res) {
  const key = process.env.GEMINI_API_KEY;
  if (req.method === 'GET') return res.status(200).json({ ok: true, hasKey: !!key });
  if (req.method !== 'POST') return res.status(405).json({ error: '허용되지 않은 요청이에요' });
  if (!key) return res.status(500).json({ error: '서버에 API 키가 설정되지 않았어요' });

  const body = typeof req.body === 'string' ? safeJson(req.body) : req.body || {};
  if (typeof body?.pao_lookup === 'string') {
    const name = body.pao_lookup.trim().slice(0, 60);
    if (!name) return res.status(400).json({ error: '이름이 비어 있어요' });
    ai ??= new GoogleGenAI({ apiKey: key });
    try { return await lookupPao(name, res); }
    catch (err) {
      if (err instanceof TimeoutError) { console.error('pao lookup timeout'); return res.status(504).json({ error: TIMEOUT_MSG }); }
      console.error('pao lookup failed:', err?.status, err?.message); return res.status(502).json({ error: '검색에 실패했어요' });
    }
  }
  // 제품 이름만 보내면 화장품인지 판단해서 돌려줘요
  if (typeof body?.name === 'string') {
    const name = body.name.trim().slice(0, 60);
    if (!name) return res.status(400).json({ error: '이름이 비어 있어요' });
    ai ??= new GoogleGenAI({ apiKey: key });
    try { return await checkName(name, res); }
    catch (err) {
      if (err instanceof TimeoutError) { console.error('name check timeout'); return res.status(504).json({ error: TIMEOUT_MSG }); }
      console.error('name check failed:', err?.status, err?.message); return res.status(502).json({ error: '확인에 실패했어요' });
    }
  }
  // images: base64 사진 1~3장. 예전 앱이 보내는 image(한 장)도 받아요
  const { image, media_type = 'image/jpeg' } = body || {};
  const images = body?.images ?? [image];
  if (!Array.isArray(images) || !images.length || images.some((d) => typeof d !== 'string' || !d) || !MEDIA.includes(media_type)
    || images.reduce((n, d) => n + d.length, 0) > 7_000_000) {
    return res.status(400).json({ error: '사진 형식이 올바르지 않아요' });
  }
  if (images.length > MAX_PHOTOS) return res.status(400).json({ error: `사진은 ${MAX_PHOTOS}장까지 보낼 수 있어요` });

  ai ??= new GoogleGenAI({ apiKey: key });
  const contents = [{ role: 'user', parts: [
    ...images.map((data) => ({ inlineData: { mimeType: media_type, data } })),
    { text: images.length > 1 ? `같은 화장품을 찍은 사진 ${images.length}장입니다. 모두 보고 값을 하나로 합쳐 JSON으로 답해 주세요.` : '이 화장품 용기 사진에서 값을 읽어 JSON으로 답해 주세요.' },
  ] }];
  // 사진 인식은 최대 18초, 형식 없이 다시 묻기는 최대 8초
  const ask = (withSchema) => gen({
    model: MODEL,
    contents,
    config: {
      systemInstruction: SYSTEM,
      responseMimeType: 'application/json',
      ...(withSchema ? { responseJsonSchema: SCHEMA } : {}),
      temperature: 0,
    },
  }, withSchema ? 18000 : 8000);

  try {
    let r;
    try { r = await ask(true); }
    catch (e) {
      // 모델이 스키마 형식을 받지 않으면 스키마 없이 한 번 더 (결과는 아래에서 검사)
      if (e instanceof ApiError && e.status === 400) r = await ask(false);
      else throw e;
    }
    const parsed = safeJson(stripFence(r.text));
    if (!parsed) return res.status(502).json({ error: '인식 결과를 이해하지 못했어요' });
    return res.status(200).json(sanitizeRecognition(parsed));
  } catch (err) {
    const st = err instanceof ApiError ? err.status : 0;
    if (err instanceof TimeoutError) { console.error('recognize timeout'); return res.status(504).json({ error: TIMEOUT_MSG }); }
    console.error('recognize failed:', st, err?.message);
    if (st === 429) return res.status(429).json({ error: '무료 사용량을 넘었어요. 잠시 뒤 다시 시도해 주세요' });
    if (st === 400 || st === 401 || st === 403) return res.status(500).json({ error: 'API 키나 모델 이름을 확인해 주세요' });
    if (st === 404) return res.status(500).json({ error: `모델(${MODEL})을 찾을 수 없어요. GEMINI_MODEL을 확인해 주세요` });
    if (st >= 500) return res.status(503).json({ error: 'AI 서버가 잠시 응답하지 않아요' });
    return res.status(502).json({ error: '인식에 실패했어요' });
  }
}

function stripFence(s) { return typeof s === 'string' ? s.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '') : s; }
function safeJson(s) { try { return JSON.parse(s); } catch { return null; } }
