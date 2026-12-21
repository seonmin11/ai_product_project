// 기기 안(localStorage)에만 저장합니다. 사진은 저장하지 않아요.
const KEY = 'pao.products.v1';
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

export const loadProducts = () => read(KEY, []);
export const saveProducts = (list) => write(KEY, list);
export const loadSettings = () => ({ testToday: null, recognizeMode: 'auto', permAsked: false, ...read(SKEY, {}) });
export const saveSettings = (s) => write(SKEY, s);
export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
