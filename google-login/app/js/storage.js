// 기기 안(localStorage)에는 앱 설정만 저장합니다. 제품은 Supabase에 저장해요(js/remote.js). 사진은 저장하지 않아요.
const SKEY = 'pao.settings.v1';
const mem = {};

function read(k, fallback) {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; }
  catch { return mem[k] ?? fallback; }
}
function write(k, v) {
  mem[k] = v;
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장소가 막힌 환경: 메모리에만 */ }
}

export const loadSettings = () => ({ testToday: null, recognizeMode: 'auto', permAsked: false, ...read(SKEY, {}) });
export const saveSettings = (s) => write(SKEY, s);

// 제품 ID: DB의 uuid 형식에 맞춰요
export const newId = () => {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};
