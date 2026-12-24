// 화면 언어(한국어·영어). 한국어 문장을 그대로 열쇠로 쓰고, 영어 문장은 js/en.js에 있어요.
// 저장하는 값(카테고리 이름, 만료일 근거)은 언어와 상관없이 한국어 그대로 두고, 화면에 보여 줄 때만 바꿔요.
import { EN } from './en.js';

const KEY = 'pao.lang';
export const lang = (() => { try { return localStorage.getItem(KEY) === 'en' ? 'en' : 'ko'; } catch { return 'ko'; } })();
export const isEn = lang === 'en';
const HANGUL = /[가-힣]/;

const look = (ko) => {
  const en = EN[ko];
  if (en === undefined && HANGUL.test(ko) && typeof window !== 'undefined') (window.__noEn ??= new Set()).add(ko); // 번역이 빠진 문장 (테스트에서 확인)
  return en ?? ko;
};
// tr('한국어 문장') → 지금 언어의 문장
export const tr = (ko) => (isEn && typeof ko === 'string' ? look(ko) : ko);
// T`한국어 ${값} 문장` → 열쇠는 '한국어 {0} 문장'
export const fill = (s, vals) => s.replace(/\{(\d+)\}/g, (_, i) => String(vals[i]));
export function T(parts, ...vals) {
  const key = parts.reduce((s, p, i) => s + `{${i - 1}}` + p);
  return fill(isEn ? look(key) : key, vals);
}

// 만료일 근거·상태 문장은 계산 규칙(expiry.js)이 한국어로 만들어요. 화면에 보여 줄 때만 바꿔요
export function trBasis(b) {
  if (!isEn || !b) return b;
  let m;
  if ((m = /^개봉일 \+ PAO (\d+)개월$/.exec(b))) return `Opened + PAO ${m[1]} mo`;
  if ((m = /^개봉일 \+ 기본값\((.+) (\d+)개월\)$/.exec(b))) return `Opened + typical ${m[2]} mo for ${tr(m[1])}`;
  if ((m = /^만료 \+(\d+)일$/.exec(b))) return `${m[1]} days past`;
  return look(b);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (m) => MONTHS[m - 1];
// 'YYYY-MM-DD' → 2027년 6월 24일 / June 24, 2027
export function longDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return isEn ? `${monthName(m)} ${d}, ${y}` : `${y}년 ${m}월 ${d}일`;
}

// index.html에 적힌 글자와 안내(placeholder 등)를 한 번에 바꿔요
const clean = (s) => s.trim().replace(/\s+/g, ' ');
export function translatePage(root = document.body) {
  document.documentElement.lang = lang;
  if (!isEn) return;
  document.title = tr(document.title);
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) {
    if (!HANGUL.test(n.data) || n.parentElement.closest('script, [data-keep]')) continue;
    n.data = n.data.match(/^\s*/)[0] + tr(clean(n.data)) + n.data.match(/\s*$/)[0];
  }
  for (const a of ['placeholder', 'aria-label', 'alt']) {
    for (const el of root.querySelectorAll(`[${a}]`)) if (HANGUL.test(el.getAttribute(a)) && !el.closest('[data-keep]')) el.setAttribute(a, tr(el.getAttribute(a)));
  }
}

// 푸시 알림은 앱이 꺼져 있을 때 sw.js가 보여 줘요. sw.js는 localStorage를 못 읽어서 언어를 캐시에도 적어 둬요
export async function shareLang(l = lang) {
  try { await (await caches.open('pao-prefs')).put('/__lang', new Response(l)); } catch { /* 저장소가 막힌 환경 */ }
}
export async function setLang(l) {
  try { localStorage.setItem(KEY, l); } catch { return; }
  await shareLang(l);
  location.reload();
}
