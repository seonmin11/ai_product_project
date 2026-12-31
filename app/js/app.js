import { guessCategory } from './categorize.js';
import { CATEGORIES, RECOGNIZE_SOFT_TIMEOUT_MS, RECOGNIZE_HARD_TIMEOUT_MS, MAX_PHOTOS, MAX_SHELF_YEARS } from './config.js';
import { computeExpiry, statusOf, localToday, addMonths, isDate, parseYMD, getDefaultPao, maxExpiryFrom } from './expiry.js';
import * as store from './storage.js';
import { detectBackend, recognizeWithAI, recognizeDemo, checkNameWithAI } from './recognize.js';
import { localCosmeticCheck, NOT_COSMETIC_MSG } from './cosmetic.js';
import { showDueAlerts, askPermission, permission, isDueDay, resetShown } from './notify.js';
import { connectSupabase, signInWithGoogle, browseWithoutLogin, signOut, deleteAccount, isGuest, supabase } from './supabase.js';
import * as remote from './remote.js';
import { pushSupport, needsInstall, enablePush, syncPush, disablePush, sendTestPush } from './push.js';
import { trashInfo } from './trash.js';
import { renderUv, useMyPlace } from './uv.js';
import { initPlan } from './plan.js';
import { execute } from './agent.js';
import { initGuide, openGuide, shelfNote } from './guide.js';
import { initBrowse, showBrowse, renderProduct, productName } from './browse.js';
import { createNav } from './nav.js';
import { photoHTML, setPhotos, missingPhotos } from './art.js';
import { canonicalBrand, brandLabel, catalogBrand, learnBrands, suggestBrands, nameOnly, nameParts, fullName } from './brands.js';
import { byExpiry, thisMonth, nextUp, counts, filterProducts } from './shelf.js';
import { tr, T, trBasis, isEn, lang, setLang, shareLang, translatePage, monthName, longDate } from './i18n.js';
import { sendLog, logPageView, setLogPage, setLogToken, startTimer } from './logger.js';

{
translatePage(); shareLang(); // 화면을 만들기 전에 index.html의 글자를 고른 언어로 바꿔요
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 제품은 Supabase에 저장해요. (기기 안에는 설정만 저장)
let products = [];
let session = null;        // 로그인 세션 (Google 또는 둘러보기)
let pushOn = false;        // 이 기기가 서버 웹 푸시(매일 오전 8시)를 받는 중인지
// 서버 저장을 기다리지 않아도 되는 곳(알림 표시 기록 등)에서 쓰는 저장
const saveQuietly = (items) => { if (session && items.length) remote.saveProducts(items).catch((e) => console.error('[저장]', e.message)); };
let settings = store.loadSettings();
let backend = { ok: false, hasKey: false, unreachable: true }; // 확인 전에는 '아직 모름'으로 둬요
let draft = null;          // 확인·수정 화면에서 편집 중인 제품
let editingId = null;      // 기존 제품 수정이면 id
let recToken = 0;          // 진행 중인 인식 요청 구분용

const addDays = (s, n) => { const d = parseYMD(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// 만료일 옆 사용 가능 여부: 만료일 당일까지는 사용가능, 다음 날부터 사용금지. 계산 대기(미개봉)도 사용가능.
const useTag = (status) => status === 'soon' ? `<span class="use soon">${tr('곧 만료')}</span>` : status === 'expired' ? `<span class="use no">${tr('사용금지')}</span>` : `<span class="use ok">${tr('사용가능')}</span>`;
const today = () => (settings.testToday && isDate(settings.testToday) ? settings.testToday : localToday());
// 데모는 직접 고른 때, 또는 서버가 '없다/키가 없다'고 확실히 답한 때만 써요.
// 서버가 늦게 답하거나 연결이 안 된 것(unreachable)은 데모로 바꾸지 않아요 → 아무 사진에나 예시 값이 채워지던 버그 방지
const useDemo = () => settings.recognizeMode === 'demo' || (settings.recognizeMode === 'auto' && !backend.unreachable && !(backend.ok && backend.hasKey));
async function ensureBackend() {
  if (settings.recognizeMode === 'auto' && backend.unreachable) backend = await detectBackend(8000);
  if (settings.recognizeMode === 'auto' && backend.unreachable) throw new Error(tr('인식 서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요'));
}

// ---------- 화면 전환 ----------
// 화면 이름(id)은 서비스 로그에도 쓰여서 메뉴 이름이 바뀌어도 그대로 둬요: items = 홈, mine = 내 화장품, home = 둘러보기 안의 화장품 정보 (선민 2026-12-30)
const TABS = ['items', 'mine', 'browse', 'settings'];
const PARENT = { trash: 'mine', home: 'browse', guide: 'browse', product: 'browse', leave: 'settings' }; // 메뉴 안쪽 화면인데 하단 메뉴 바도 함께 보이는 화면
// 배포된 로그 함수가 아직 browse·product 화면 이름을 받지 않아서 '정보'로 적어요. service-logs를 새로 배포하면 이 줄의 내용을 비워도 돼요
const LOG_PAGE = { mine: 'items', browse: 'home', product: 'home', leave: 'settings' };
let current = '';     // 지금 보이는 화면
const nav = createNav({ hist: history, roots: TABS, onBack: phoneBack });
try { history.scrollRestoration = 'manual'; } catch { /* 지원하지 않는 브라우저 */ }
addEventListener('popstate', () => nav.popstate());
// name이 'back'이면 이전 화면으로 가요. how: 'push' = 지나온 화면이어도 위에 새로 열기, 'reset' = 이동 기록을 비우고 열기
function go(name, how) {
  if (name === 'back') return goBack();
  if (how === 'reset') nav.reset(name); else if (how === 'push') nav.push(name); else nav.to(name);
  show(name);
}
function goBack() {
  const fromLogin = nav.top() === 'login';
  const name = nav.back();
  if (fromLogin) { setIntent(null); hideLogin(); restoreLogPage(); } else show(name);
}
// 휴대폰의 뒤로 가기: 화면의 뒤로 버튼과 똑같이 움직여요. 그대로 있을 때는 false
function phoneBack() {
  if ($('done').open) return leaveDone();
  if ($('leaveAsk').open) { $('leaveAsk').close(); return false; }
  if (nav.top() === 'edit' && askLeave()) return false;
  goBack();
}
function show(name) {
  const from = current;
  current = name;
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== name;
  if (from === 'capture' && name !== 'capture') { recToken++; setBusy(false); } // 화면을 떠나면 인식을 멈춰요. 고른 사진은 남겨 둬요
  // 등록 중에 연 가이드에서는 메뉴 바를 숨겨요 (입력하던 내용을 두고 다른 메뉴로 가지 않게)
  const tab = TABS.includes(name) ? name : name === 'guide' && nav.under() === 'edit' ? null : PARENT[name];
  $('tabbar').hidden = !tab;
  for (const b of $('tabbar').querySelectorAll('[data-tab]')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  hideSnack(); hideDone(); if ($('leaveAsk').open) $('leaveAsk').close();
  window.scrollTo(0, 0);
  logPageView(LOG_PAGE[name] || name);
  if (name === 'items') renderItems();
  if (name === 'mine') renderMine();
  if (name === 'trash') openTrash();
  if (name === 'guide') $('gRegister').hidden = $('gHowAdd').hidden = nav.under() === 'edit'; // 등록 중에 새 등록을 시작해 입력한 내용이 사라지지 않게
  if (name === 'browse') { $('bBack').hidden = nav.under() !== 'capture'; $('bSeg').hidden = !$('bBack').hidden; } // 등록 화면에서 검색하러 왔을 때는 뒤로 버튼만
  if (name === 'browse') { showBrowse(); if (from === 'product') window.scrollTo(0, browseScroll); }
  if (name === 'settings') renderSettings();
  if (name === 'leave') renderLeave();
  if (from === 'settings' && name !== 'settings') runChecks(); // 테스트 날짜나 알림 기록을 바꿨을 수 있어요
}
// 로그인 화면을 닫으면 로그의 화면 이름을 뒤에 있던 화면으로 되돌려요
const restoreLogPage = () => { const id = document.querySelector('.screen:not([hidden])')?.id; setLogPage(LOG_PAGE[id] || id); };
document.addEventListener('click', (e) => {
  const g = e.target.closest('[data-go]'), t = e.target.closest('[data-tab]');
  if (g) go(g.dataset.go);
  else if (t) go(t.dataset.tab);
});

// ---------- 정보(사용기간 안내) · 홈(제품 목록) ----------
// 요약 카드 세 장. 홈에서는 누르면 내 화장품이 그 상태로 걸러져서 열려요 (tag: 예시 화면에서는 div)
const summaryHTML = (n, tag = 'button') => [['', 'all', n.all, tr('전체 제품')], ['soon', 'soon', n.soon, tr('임박 제품')], ['expired', 'exp', n.expired, tr('만료 제품')]]
  .map(([st, cls, v, label]) => `<${tag} class="sumcard p-${cls}${v ? ' on' : ''}"${tag === 'button' ? ` type="button" data-status="${st}"` : ''}><span>${label}</span><b>${v}</b></${tag}>`).join('');
// 정보: 등록하지 않아도 볼 수 있는 가이드와 예시. 로그인 전후에 같은 화면이에요 (선민 2026-12-24)
const row = (start, title, sub) => `<button type="button" class="rowbtn" data-start="${start}"><span>${title}<small>${sub}</small></span></button>`;
const SAMPLE_ROW = row('sample', tr('등록 예시 보기'), tr('등록하면 어떻게 보이는지 미리 봐요'));
const starterHTML = () => `<div class="starter">
  ${row('period', tr('화장품별 사용기간 보기'), tr('종류를 고르면 개봉 후 사용기간을 알려 드려요'))}
  ${row('spoil', tr('변질됐는지 확인하는 법'), tr('냄새, 색, 질감으로 확인해요'))}
  ${row('how', tr('제품 등록하는 법'), tr('사진, 검색, 직접 입력 세 가지 방법을 알려 드려요'))}
  ${SAMPLE_ROW}</div>`;
// 홈: 등록한 제품이 없을 때
const EMPTY_LIST = `<p class="blank"><b>${tr('아직 등록한 제품이 없어요')}</b><br>${tr('등록하면 만료일이 가까운 순서로 보여요.')}</p><button type="button" class="primary big emptyadd" data-add>${tr('제품 등록하기')}</button><div class="starter">
  ${row('browse', tr('제품 둘러보기'), tr('내가 쓰는 제품이 있으면 바로 등록할 수 있어요'))}
  ${row('info', tr('화장품 정보 먼저 보기'), tr('종류별 사용기간과 변질 확인법을 볼 수 있어요'))}
  ${SAMPLE_ROW}</div>`;
// 날짜는 26.12.31처럼 짧게 적어요
const dot = (d) => (d ? d.slice(2).replaceAll('-', '.') : '');
const leftText = (p, s) => p.computed_expiry ? (s.days > 0 ? 'D-' + s.days : s.days === 0 ? 'D-day' : tr('만료')) : p.basis_state === 'need_input' ? tr('입력 필요') : tr('개봉 전');
const openedText = (p) => p.opened_date ? dot(p.opened_date) : (p.needs_check || []).includes('opened_date') ? tr('확인 필요') : tr('아직 안 열었어요');
// 내 화장품 카드: 사진, 제품명, 개봉일, 만료일, 상태 색 (선민 2026-12-30). 예시 화면에서는 누를 수 없는 div라 종류를 카드에 적어요
function cardHTML(p, t, tag = 'button') {
  const s = statusOf(p.computed_expiry, t), { brand, name } = nameParts(p);
  return `<${tag} class="item s-${s.status}" data-id="${esc(p.id)}">${photoHTML(p)}
      <span class="itxt">${tag === 'div' ? `<span class="icat">${esc(tr(p.category))}</span>` : ''}${brand ? `<span class="ibrand">${esc(brand)}</span>` : ''}<span class="name">${esc(name)}</span>
      <span class="idates"><span><i>${tr('개봉일')}</i> ${openedText(p)}</span><span><i>${tr('만료일')}</i> <b>${p.computed_expiry ? dot(p.computed_expiry) : tr('계산 대기')}</b></span></span></span>
      <span class="state">${esc(leftText(p, s))}</span></${tag}>`;
}
// 홈의 한 줄: 그림 없이 이름과 남은 날짜만 보여 줘서 한 화면에 많이 보이게 해요 (선민 2026-12-30)
function rowHTML(p, t) {
  const s = statusOf(p.computed_expiry, t);
  return `<button type="button" class="row s-${s.status}" data-id="${esc(p.id)}"><span><b>${esc(fullName(p))}</b><small>${esc(tr(p.category))}${p.computed_expiry ? ` · ${T`${dot(p.computed_expiry)}까지`}` : ''}</small></span><em>${esc(leftText(p, s))}</em></button>`;
}
// 사진을 못 불러오면 사진만 치워서 밑의 그림이 보이게 해요
document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG' && e.target.closest?.('.shot')) e.target.remove(); }, true);
// 카드를 누르면 제품 화면을 열어요
for (const id of ['list', 'mList', 'month']) $(id).addEventListener('click', (e) => {
  const p = products.find((x) => x.id === e.target.closest('[data-id]')?.dataset.id);
  if (p) openEdit(p);
});
// 자외선 카드에 넘겨주는 지금 상태 (js/uv.js)
const uvState = () => ({ products, today: today(), loggedIn: !!session });
$('uvLocate').onclick = () => useMyPlace(uvState);
const plan = initPlan({
  add: () => startRegister(), login: () => showLogin(),
  edit: (id) => { const p = products.find((x) => x.id === id); if (p) openEdit(p); },
  rebuy: (id) => { const p = products.find((x) => x.id === id); if (p) openRebuy(p); },
  find: (id) => products.find((x) => x.id === id), newId: store.newId,
  run: runApproved, undo: undoApproved,
});
// Agent의 제안 중 승인한 것만 실행하고, 다시 불러온 목록으로 결과를 확인해요
async function runApproved(jobs) {
  const user = session;
  const { state, products: fresh } = await execute(jobs, {
    save: async (item) => {
      const took = startTimer();
      await remote.saveProduct(item);
      sendLog('product_create', { durationMs: took() });
      products = [...products.filter((p) => p.id !== item.id), item];
    },
    trash: moveToTrash, load: remote.loadProducts,
  });
  if (session !== user) return state;
  if (fresh) products = fresh;
  refreshAfterAgent();
  return state;
}
async function undoApproved({ restore: back, remove }) {
  await restore(back);
  if (remove.length) await moveToTrash(remove); // 새로 등록했던 제품
  refreshAfterAgent();
}
function refreshAfterAgent() { runChecks(); showPushUI(); refreshLists(); }
const refreshLists = () => { if (current === 'items') renderItems(); if (current === 'mine') renderMine(); };
// 종류별로 묶어서 종류 이름을 적어요. 가장 먼저 만료되는 제품이 있는 종류가 위에 와요
function groupHTML(list, card) {
  const groups = new Map();
  for (const p of list) groups.set(p.category, [...(groups.get(p.category) || []), p]);
  return [...groups].map(([c, items]) => `<section class="group"><h2>${esc(tr(c))}</h2><div class="gcards">${items.map(card).join('')}</div></section>`).join('');
}
const shortDay = (s) => { const [, m, d] = s.split('-').map(Number); return isEn ? `${monthName(m)} ${d}` : `${m}월 ${d}일`; };
const HOME_ROWS = 8; // 홈에 보여 줄 가까운 제품 수
function renderItems() {
  const t = today();
  const [y, m, d] = t.split('-').map(Number);
  const W = isEn ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] : ['일', '월', '화', '수', '목', '금', '토'].map((x) => x + '요일');
  const day = W[new Date(y, m - 1, d).getDay()];
  $('today').textContent = isEn ? `${day}, ${monthName(m)} ${d}` : `${m}월 ${d}일 ${day}`;
  $('testBanner').hidden = !settings.testToday;
  $('testBanner').textContent = T`테스트 날짜 사용 중: 오늘 = ${t}`;
  const any = products.length > 0;
  $('summary').hidden = $('month').hidden = $('nearHead').hidden = !any;
  $('summary').innerHTML = summaryHTML(counts(products, t));
  $('month').innerHTML = any ? monthHTML(t, m) : '';
  $('list').classList.toggle('none', !any);
  $('list').innerHTML = any ? `<div class="rows">${[...products].sort(byExpiry).slice(0, HOME_ROWS).map((p) => rowHTML(p, t)).join('')}</div>` : EMPTY_LIST;
  renderUv(uvState);
  plan.update(uvState());
}
// 맨 위: 이번 달 만료 예정 제품. 많으면 3개만 보여 주고 나머지는 개수로 알려요
function monthHTML(t, m) {
  const list = thisMonth(products, t), next = nextUp(products, t);
  const head = `<h2>${T`${isEn ? monthName(m) : m}월 만료 예정`}</h2>`;
  if (!list.length) return `${head}<p class="mnone">${tr('이번 달에 만료되는 제품이 없어요')}</p>${next ? `<p class="mnext">${T`다음은 ${longDate(next.computed_expiry)}, ${esc(fullName(next))}`}</p>` : ''}`;
  return `<div class="mhead">${head}<b>${T`${list.length}개`}</b></div><div class="mrows">${list.slice(0, 3).map((p) => {
    const s = statusOf(p.computed_expiry, t);
    return `<button type="button" class="mrow" data-id="${esc(p.id)}"><span><b>${esc(fullName(p))}</b><small>${T`${shortDay(p.computed_expiry)}까지`}</small></span><em>${leftText(p, s)}</em></button>`;
  }).join('')}</div>${list.length > 3 ? `<button type="button" class="link" data-status="soon">${T`${list.length - 3}개 더 보기`}</button>` : ''}`;
}

// ---------- 내 화장품: 검색, 상태, 카테고리 ----------
let filter = { q: '', status: '', category: '' };
function setFilter(next) { filter = { q: '', status: '', category: '', ...next }; $('mSearch').value = filter.q; }
function renderMine() {
  const t = today(), n = counts(products, t);
  $('mTools').hidden = $('mInfo').hidden = !products.length;
  if (!products.length) { $('mList').innerHTML = EMPTY_LIST; return; }
  const cats = CATEGORIES.filter((c) => products.some((p) => p.category === c));
  if (filter.category && !cats.includes(filter.category)) filter.category = ''; // 그 종류의 마지막 제품을 지웠을 때
  $('mStatus').innerHTML = [['', tr('전체'), n.all], ['soon', tr('임박'), n.soon], ['expired', tr('만료'), n.expired]]
    .map(([v, label, c]) => `<button type="button" data-mstatus="${v}" aria-pressed="${v === filter.status}">${label} ${c}</button>`).join('');
  const x = $('mCats').scrollLeft;
  $('mCats').innerHTML = ['', ...cats].map((c) => `<button type="button" class="gchip" data-mcat="${esc(c)}" aria-pressed="${c === filter.category}">${tr(c || '모든 종류')}</button>`).join('');
  $('mCats').scrollLeft = x;
  const list = filterProducts(products, filter, t, tr);
  $('mInfo').textContent = list.length ? T`${list.length}개` : '';
  $('mList').innerHTML = groupHTML(list, (p) => cardHTML(p, t))
    || `<div class="blank"><b>${tr('조건에 맞는 제품이 없어요')}</b><br><button type="button" class="link" data-mreset>${tr('모든 제품 보기')}</button></div>`;
}
$('mForm').onsubmit = (e) => { e.preventDefault(); $('mSearch').blur(); };
$('mSearch').oninput = () => { filter.q = $('mSearch').value; renderMine(); };
$('mine').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const { mstatus, mcat, mreset } = b.dataset;
  if (mreset != null) setFilter(); else if (mstatus != null) filter.status = mstatus; else if (mcat != null) filter.category = mcat; else return;
  renderMine();
  // 버튼을 새로 그려도 누른 버튼에 초점이 남게 해요
  if (mreset == null) $('mine').querySelector(mstatus != null ? `[data-mstatus="${mstatus}"]` : `[data-mcat="${CSS.escape(mcat)}"]`)?.focus({ preventScroll: true });
});
// 홈의 요약 카드 → 그 상태로 거른 내 화장품
$('items').addEventListener('click', (e) => {
  const b = e.target.closest('[data-status]');
  if (b) { setFilter({ status: b.dataset.status }); go('mine'); }
});
// 둘러보기에서 고른 제품의 사진 주소를 불러와요. 못 불러와도 종류별 그림이 보여요
async function loadPhotos() {
  const codes = missingPhotos(products);
  if (!codes.length) return;
  const rows = await remote.loadPhotos(codes);
  if (rows.length) { setPhotos(rows); learnBrands(rows); refreshLists(); }
}
function highlight(id) {
  const el = document.querySelector(`#mList [data-id="${CSS.escape(id)}"]`);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function focusProduct(id) { setFilter(); go('mine'); highlight(id); }

function toast(msg, id) {
  const b = document.createElement('button');
  b.className = 'toast' + (products.find((p) => p.id === id)?.computed_expiry === today() ? ' d0' : '');
  b.dataset.id = id;
  b.innerHTML = `<span>${esc(msg)}</span><small>${tr('보기')} ›</small>`;
  b.onclick = () => { b.remove(); updateAlerts(); focusProduct(id); };
  $('toasts').prepend(b);
  while ($('toasts').children.length > 4) $('toasts').lastChild.remove();
  updateAlerts();
}
// 알림은 한 줄로 접어 두고, 누르면 펼쳐요 (제품 목록이 바로 보이도록)
function updateAlerts() {
  const items = [...$('toasts').children];
  $('alerts').hidden = !items.length;
  if (!items.length) { $('toasts').hidden = true; $('alertBtn').setAttribute('aria-expanded', 'false'); }
  $('alertTxt').textContent = T`새 알림 ${items.length}개`;
  $('alertBtn').classList.toggle('d0', items.some((x) => x.classList.contains('d0')));
  $('alertArrow').textContent = $('toasts').hidden ? tr('펼치기') : tr('접기');
}
$('alertBtn').onclick = () => {
  $('toasts').hidden = !$('toasts').hidden;
  $('alertBtn').setAttribute('aria-expanded', String(!$('toasts').hidden));
  updateAlerts();
};

function runChecks() {
  showDueAlerts(products, today(), toast);
  // 오늘이 7일 전·당일이 아닌 제품(지운 제품 포함)의 알림은 목록에서 치움
  const t = today();
  for (const b of [...$('toasts').children]) {
    const p = products.find((x) => x.id === b.dataset.id);
    if (!p || !isDueDay(p, t)) b.remove();
  }
  updateAlerts();
}

// ---------- 화면 2. 사진 등록 ----------
function openCapture() {
  recToken++;
  clearPhotos();
  const badge = () => { $('modeBadge').textContent = useDemo()
    ? tr('데모 모드: 사진을 실제로 읽지 않고 예시 결과를 채워요')
    : tr('AI가 사진에서 사용기한과 PAO를 읽어요'); };
  badge();
  if (backend.unreachable) detectBackend(8000).then((b) => { if (backend.unreachable) { backend = b; badge(); } });
  go('capture');
}
// 제품을 저장하려면 계정이 필요해서, 로그인 전이면 로그인 화면을 먼저 보여 줘요.
// Google 화면에 다녀와도 하던 일을 이어 가도록 무엇을 등록하려 했는지 잠깐 기억해요.
const INTENT = 'pao.intent';
const setIntent = (v) => { try { if (v) sessionStorage.setItem(INTENT, JSON.stringify(v)); else sessionStorage.removeItem(INTENT); } catch { /* 저장소가 막힌 환경 */ } };
const takeIntent = () => { try { const v = JSON.parse(sessionStorage.getItem(INTENT)); setIntent(null); return v; } catch { return null; } };
function startRegister(prefill) {
  if (!session) { setIntent({ prefill: prefill || null }); showLogin(); }
  else if (prefill?.catalog) openCatalog(prefill.catalog);
  else if (prefill?.manual) openManual(prefill.product_name);
  else if (prefill) openPrefilled(prefill);
  else openCapture();
}
$('starter').innerHTML = starterHTML();
for (const b of document.querySelectorAll('.js-add')) b.onclick = () => startRegister();
document.addEventListener('click', (e) => { if (e.target.closest('[data-add]')) startRegister(); });
$('btnSampleAdd').onclick = () => startRegister();
for (const b of document.querySelectorAll('.js-login')) b.onclick = () => showLogin();

// ---------- 둘러보기 (로그인 없이) ----------
let browseScroll = 0;   // 제품을 보고 돌아오면 보던 자리부터
let viewing = null;     // 자세히 보고 있는 제품
initBrowse({
  client: async () => { if (!supabase) await connect(); return supabase; },
  owned: () => new Set(products.map((p) => p.obf_barcode).filter(Boolean)),
  onOpen: (p) => { browseScroll = window.scrollY; viewing = p; renderProduct(p, ownedOf(p)); go('product'); },
  onRegister: startRegister,
});
function ownedOf(p) { return products.find((x) => x.obf_barcode === p.barcode); }
const registerViewing = () => startRegister({ catalog: viewing });
$('pHave').onclick = () => { const mine = ownedOf(viewing); if (mine) focusProduct(mine.id); else registerViewing(); };
$('pAgain').onclick = registerViewing;

// ---------- 가이드 · 예시 (로그인 없이) ----------
initGuide({ today, onRegister: startRegister });
function showGuide(opts) { go('guide', 'push'); openGuide(opts); }
$('spoilLink').onclick = () => showGuide({ tab: 'spoil' });
document.addEventListener('click', (e) => {
  const start = e.target.closest('[data-start]')?.dataset.start;
  if (start === 'period') showGuide({ tab: 'period' });
  else if (start === 'spoil') showGuide({ tab: 'spoil' });
  else if (start === 'how') showGuide({ tab: 'how' });
  else if (start === 'sample') openSample();
  else if (start === 'info') go('home');
  else if (start === 'browse') go('browse');
});
function openSample() {
  const t = today();
  const items = sampleProducts(t, 7).sort(byExpiry);
  $('sampleSummary').innerHTML = summaryHTML(counts(items, t), 'div');
  $('sampleList').innerHTML = items.map((p) => cardHTML(p, t, 'div')).join('');
  go('sample');
}
$('btnManual').onclick = () => openEdit(null, null);
$('btnSearch').onclick = () => { go('browse', 'push'); $('bSearch').focus(); };
$('btnManualAfter').onclick = () => { recToken++; openEdit(null, null); };
$('fileCam').onchange = (e) => addPhotos(e.target);
$('fileAlbum').onchange = (e) => addPhotos(e.target);
$('btnRecognize').onclick = recognizePhotos;

// 고른 사진 (같은 제품을 찍은 1~3장). 기기 화면에만 보여 주고 저장하지 않아요
let photos = []; // { file, url }
function clearPhotos() {
  for (const p of photos) URL.revokeObjectURL(p.url);
  photos = [];
  setBusy(false);
  renderPhotos();
}
function addPhotos(input) {
  const files = [...input.files];
  input.value = ''; // 같은 사진을 다시 골라도 동작하게
  if (!files.length) return;
  const room = MAX_PHOTOS - photos.length;
  for (const file of files.slice(0, room)) photos.push({ file, url: URL.createObjectURL(file) });
  renderPhotos(files.length > room ? T`사진은 ${MAX_PHOTOS}장까지 올릴 수 있어서 ${files.length - room}장은 뺐어요.` : '');
}
function renderPhotos(msg = '') {
  const n = photos.length;
  $('previewBox').hidden = !n;
  $('recErr').hidden = true;
  $('btnManualAfter').hidden = true;
  $('thumbs').replaceChildren(...photos.map((p, i) => {
    const d = document.createElement('div'); d.className = 'thumb';
    const img = document.createElement('img'); img.src = p.url; img.alt = T`고른 사진 ${i + 1}`;
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', T`사진 ${i + 1} 빼기`);
    b.innerHTML = '<span aria-hidden="true">×</span>';
    b.onclick = () => { URL.revokeObjectURL(p.url); photos = photos.filter((x) => x !== p); renderPhotos(); };
    d.append(img, b);
    return d;
  }));
  $('photoMsg').textContent = msg || (n === 1 ? tr('바닥면이나 뒷면 사진을 더하면 기한을 더 잘 읽어요.') : '');
  $('photoMsg').hidden = !$('photoMsg').textContent;
  $('btnRecognize').textContent = n > 1 ? T`사진 ${n}장 인식하기` : tr('인식하기');
  setAddable(n < MAX_PHOTOS);
}
function setAddable(on) {
  for (const id of ['fileCam', 'fileAlbum']) { $(id).disabled = !on; $(id).closest('.filebtn').classList.toggle('off', !on); }
}
// 인식하는 동안에는 사진을 더하거나 빼지 못하게 해요
function setBusy(on) {
  $('loading').hidden = !on;
  $('btnRecognize').hidden = on;
  for (const b of $('thumbs').querySelectorAll('button')) b.hidden = on;
  setAddable(!on && photos.length < MAX_PHOTOS);
}

// AI가 답한 결과를 보여 주는 곳(인식 결과 확인, 화장품이 아니라는 안내)에 꼭 함께 보여요 (선민 2026-12-23)
const AI_DISCLAIMER = tr('AI가 만든 답변이며 틀릴 수 있습니다');
async function recognizePhotos() {
  if (!photos.length) return;
  const my = ++recToken;
  $('recErr').hidden = true;
  $('photoMsg').hidden = true;
  $('btnManualAfter').hidden = true;
  setBusy(true);
  const soft = setTimeout(() => { if (my === recToken) $('btnManualAfter').hidden = false; }, RECOGNIZE_SOFT_TIMEOUT_MS);
  const took = startTimer();
  const ctl = new AbortController();
  const hard = setTimeout(() => ctl.abort(), RECOGNIZE_HARD_TIMEOUT_MS);
  try {
    await ensureBackend();
    if (my !== recToken) return;
    const result = useDemo() ? await recognizeDemo() : await recognizeWithAI(photos.map((p) => p.file), ctl.signal);
    if (my !== recToken) return; // 사용자가 이미 직접 입력으로 넘어감
    if (!useDemo()) {
      if (result?.is_cosmetic === false) sendLog('photo_not_cosmetic', { level: 'warn', durationMs: took() });
      else sendLog('photo_recognize', { durationMs: took() });
    }
    if (result?.is_cosmetic === false) {
      // 화장품이 아니면 확인 화면으로 넘어가지 않고 여기서 알려요 (아무 값도 채우지 않음)
      setBusy(false);
      $('recErr').hidden = false;
      $('recErr').textContent = tr('화장품이 아닌 것 같아요. 연고·안약 같은 의약품, 치약·가글 같은 구강용품, 도구·기기는 등록할 수 없어요. 화장품이 맞다면 다른 사진으로 다시 하거나 직접 입력해 주세요.');
      if (!useDemo()) { const n = document.createElement('small'); n.className = 'aidisc'; n.textContent = AI_DISCLAIMER; $('recErr').append(n); }
      $('btnManualAfter').hidden = false;
      return;
    }
    clearPhotos(); // 사진은 저장하지 않음
    openEdit(null, result);
  } catch (err) {
    if (my !== recToken) return;
    setBusy(false); // 고른 사진은 남겨 둬서 바로 다시 시도할 수 있어요
    $('recErr').hidden = false;
    $('recErr').textContent = T`${err.message || tr('인식에 실패했어요')}. 다시 시도하거나 직접 입력해 주세요.`;
    $('btnManualAfter').hidden = false;
  } finally {
    clearTimeout(soft); clearTimeout(hard);
  }
}

// ---------- 화면 3. 확인·수정 ----------
$('fCat').innerHTML = tr('<option value="">선택해 주세요</option>') + CATEGORIES.map((c) => `<option value="${esc(c)}">${esc(tr(c))}</option>`).join('');

let catAuto = false;
// ---- 개봉 후 사용기간: 용기에서 못 읽으면 종류별 기본값 ----
let paoManual = false;   // 용기에서 읽었거나 사용자가 직접 입력했는지
function setPaoNote(html, kind) {
  $('paoNote').innerHTML = html; $('paoNote').hidden = !html;
  $('paoNote').className = 'paonote' + (kind ? ' ' + kind : '');
}
const ETC_PAO_NOTE = tr("<span>'기타' 종류는 기본 사용기간이 없어요. 용기에 적힌 개봉 후 사용기간이나 사용기한을 <b>직접 입력해 주세요</b>.</span>");
function defaultNote() {
  const cat = $('fCat').value || '기타';
  return T`<span>${esc(tr(cat))} 종류의 기본값 ${getDefaultPao(cat) ?? '-'}개월이에요. 용기에 적힌 숫자를 <b>확인해 주세요</b>.</span>`;
}
// 비어 있거나 기본값이 들어 있을 때만 채워요. 읽은 값이나 직접 입력한 값은 바꾸지 않아요
function fillDefaultPao() {
  const cat = $('fCat').value;
  if (paoManual || !cat || ($('fPao').value !== '' && draft.pao_source !== 'default')) return;
  const months = getDefaultPao(cat);
  if (months == null) {
    // '기타'처럼 기본값이 없는 종류: 다른 종류에서 채워 둔 기본값은 지우고 직접 입력하도록 안내
    if (draft.pao_source === 'default') { $('fPao').value = ''; draft.pao_source = null; }
    setPaoNote(cat === '기타' ? ETC_PAO_NOTE : '', 'est');
    if (cat === '기타' && !$('fExp').value) $('more').open = true; // 기본값이 없어서 직접 넣어야 해요
    readForm(); refreshEdit();
    return;
  }
  $('fPao').value = months;
  draft.pao_source = 'default';
  setPaoNote(defaultNote(), 'est');
  readForm(); refreshEdit();
}
// ---- 브랜드 (선택 입력) ----
const myBrands = () => products.map((p) => p.brand).filter(Boolean);
let shownBrand = { text: '', brand: '' }; // 칸에 넣어 준 글자와 실제로 저장할 이름. 영어 화면에서는 둘이 달라요
function setBrand(brand) {
  shownBrand = { text: brandLabel(brand), brand: brand || '' };
  $('fBrand').value = shownBrand.text;
  $('brandNote').hidden = true; $('brandList').hidden = true;
}
function showBrands() {
  const text = $('fBrand').value;
  const list = suggestBrands(text, myBrands()).filter((b) => brandLabel(b) !== text.trim());
  $('brandList').innerHTML = list.map((b) => `<button type="button" data-brand="${esc(b)}">${esc(brandLabel(b))}</button>`).join('');
  $('brandList').hidden = !list.length;
}
let catalogName = ''; // 둘러보기에서 고른 제품의 이름
let photoNotCosmetic = null; // 사진에서 화장품 아님으로 나온 때의 제품명
const nameVerdict = new Map(); // 이름별 AI 판단 결과 (같은 이름은 다시 안 물어봄)
function setCosWarn(on) {
  $('cosWarn').textContent = NOT_COSMETIC_MSG;
  $('cosWarn').hidden = !on;
  $('fName').closest('.field').classList.toggle('bad', on);
}
// 화장품인지 확인: true(화장품 또는 판단 불가 → 막지 않음) / false(화장품 아님)
async function isCosmeticName(name) {
  name = (name || '').trim();
  if (photoNotCosmetic !== null && name === photoNotCosmetic) return false;
  if (draft?.obf_barcode && name === catalogName) return true; // 둘러보기에서 고른 화장품
  if (!name) return true; // 이름이 없으면 판단할 수 없으니 막지 않음
  const local = localCosmeticCheck(name);
  if (local !== 'unknown') return local === 'yes';
  if (useDemo()) return true; // AI가 없으면 단어 목록으로만 판단
  if (!nameVerdict.has(name)) {
    const v = await checkNameWithAI(name);
    if (!v) return true; // 네트워크 오류 등은 막지 않음
    nameVerdict.set(name, v);
  }
  return nameVerdict.get(name).is_cosmetic;
}
async function refreshCosWarn() {
  const name = $('fName').value;
  const ok = await isCosmeticName(name);
  if ($('fName').value === name) {
    setCosWarn(!ok);
    // 단어 목록으로 "기타"가 됐는데 AI가 카테고리를 알려 주면 그걸로 바꿈
    const ai = nameVerdict.get(name.trim());
    if (ok && catAuto && $('fCat').value === '기타' && ai?.category && ai.category !== '기타') {
      $('fCat').value = ai.category; readForm(); refreshEdit();
    }
  }
  return ok;
}
function openEdit(existing, recognized) {
  mismatchOk = ''; catalogName = ''; replacing = null; fromPhoto = !existing && !!recognized;
  $('catHead').hidden = true;
  editingId = existing?.id ?? null;
  if (existing) draft = { ...existing, product_name: nameOnly(existing), needs_check: [...(existing.needs_check || [])] };
  else {
    const r = recognized || {};
    draft = {
      brand: canonicalBrand(r.brand, myBrands()), product_name: r.product_name ?? '', category: r.category ?? '', expiry_date: r.expiry_date ?? '',
      expiry_precision: r.expiry_precision ?? null, pao_months: r.pao_months ?? '',
      opened_date: null, manual_expiry: '', needs_check: [...(r.uncertain_fields || [])],
    };
    // 사진에서 읽은 사용기한이 개봉일(등록일)보다 4년 넘게 뒤면 잘못 읽은 것으로 보고 비워요
    if (draft.expiry_date && draft.expiry_date > maxExpiryFrom(today())) {
      draft.expiry_date = ''; draft.expiry_precision = null;
      if (!draft.needs_check.includes('expiry_date')) draft.needs_check.push('expiry_date');
    }
    // AI가 카테고리를 못 정했으면(기타·확인 필요) 인식된 제품명으로 다시 추측
    const g = guessCategory(draft.product_name);
    if (g && (!draft.category || draft.category === '기타' || draft.needs_check.includes('category'))) {
      if (g !== draft.category) draft.category = g;
      draft.needs_check = draft.needs_check.filter((x) => x !== 'category');
    }
  }
  // 사용자가 카테고리를 직접 고르기 전까지는 제품명을 고칠 때 카테고리도 따라 바뀜
  // 사진 인식에서 화장품이 아니라고 나왔으면, 이름을 바꾸기 전까지 저장 막음
  paoManual = !!existing && existing.pao_months != null && existing.pao_source !== 'search';
  draft.pao_source = existing?.pao_source ?? (recognized?.pao_months ? 'label' : null);
  setPaoNote(existing?.pao_source === 'search' ? tr('검색으로 찾은 값이에요.') : existing?.pao_source === 'default' ? defaultNote() : '', existing?.pao_source === 'default' ? 'est' : existing?.pao_source === 'search' ? 'ok' : '');
  if (recognized?.pao_months) paoManual = true; // 용기에서 읽은 값이 있으면 기본값을 안 씀
  photoNotCosmetic = !existing && recognized?.is_cosmetic === false ? (draft.product_name || '') : null;
  setCosWarn(photoNotCosmetic !== null);
  catAuto = !existing && (!draft.category || draft.category === guessCategory(draft.product_name) || draft.category === '기타');
  $('editTitle').textContent = existing ? tr('제품 수정') : recognized ? tr('인식 결과 확인') : tr('직접 입력');
  $('aiNote').hidden = !recognized;
  // 사진으로 등록할 때는 AI가 확신하더라도 항상 용기와 비교하라는 안내를 보여요 (선민 2026-12-22)
  $('aiNote').innerHTML = T`<b>제품명과 카테고리를 용기에 적힌 것과 꼭 비교해 주세요.</b>${useDemo() ? `<br>${tr('데모 결과라서 실제 사진과 다를 수 있어요.')}` : `<small class="aidisc">${AI_DISCLAIMER}</small>`}`;
  setBrand(draft.brand); $('fName').value = draft.product_name || '';
  $('fCat').value = draft.category || '';
  $('fExp').value = draft.expiry_date || '';
  $('fPao').value = draft.pao_months ?? '';
  $('fUnopened').checked = !!existing && !draft.opened_date && !draft.needs_check.includes('opened_date');
  $('fOpen').value = draft.opened_date || '';
  $('fManual').value = draft.manual_expiry || '';
  $('btnDelete').textContent = tr('삭제');
  $('more').open = !!existing && !draft.expiry_date && draft.pao_months == null; pickDate = false; fieldsOpen = false;
  closeInfo();
  $('formErr').hidden = true;
  go('edit');
  refreshEdit();
  if (!existing && photoNotCosmetic === null) fillDefaultPao();
  markClean();
}

// 둘러보기에서 고른 제품: 이름·종류·사용기간을 채우고, 용기와 비교하라고 안내해요
function openCatalog(p) {
  openEdit(null, null);
  catAuto = false;
  const brand = catalogBrand(p, myBrands());
  learnBrands([p]); setBrand(brand);
  const name = nameOnly({ product_name: productName(p), brand });
  catalogName = name.slice(0, 60).trim();
  draft.obf_barcode = p.barcode;
  $('fName').value = catalogName; $('fCat').value = p.category;
  if (p.pao_months) {
    $('fPao').value = p.pao_months; paoManual = true;
    draft.pao_source = 'search';
    setPaoNote(tr('Open Beauty Facts에 등록된 값이에요. 용기 표시와 같은지 확인해 주세요.'), 'ok');
  } else fillDefaultPao();
  mismatchOk = mismatchKey(catalogName, p.category);
  $('editTitle').textContent = tr('이 제품이 맞나요?');
  $('catHead').innerHTML = `${p.image_url ? `<img src="${esc(p.image_url)}" alt="" referrerpolicy="no-referrer">` : ''}<span><small>${esc(brandLabel(brand))}</small><b>${esc(name)}</b></span>`;
  $('catHead').hidden = false;
  readForm(); markClean();
}
// 둘러보기에 없는 제품: 찾던 이름을 채운 채로 직접 입력 화면을 열어요
function openManual(name) {
  openEdit(null, null);
  $('fName').value = String(name || '').slice(0, 60);
  $('fCat').value = guessCategory(name) || '';
  readForm(); fillDefaultPao(); markClean();
}

// 가이드에서 고른 종류·개봉일을 채운 채로 직접 입력 화면을 열어요
function openPrefilled({ category, opened_date, pao_months }) {
  openEdit(null, null);
  catAuto = false; // 사용자가 고른 종류를 그대로 둬요
  $('fCat').value = category;
  $('fPao').value = getDefaultPao(category) ?? pao_months;
  if (opened_date) $('fOpen').value = opened_date;
  draft.pao_source = 'default';
  setPaoNote(defaultNote(), 'est');
  readForm(); markClean();
}
// 만료된 제품에서 '새로 샀어요': 같은 제품 정보로 새로 등록해요. 저장하면 이전 제품은 휴지통으로 옮겨요 (선민 2026-12-29)
function openRebuy(p) {
  openEdit(null, null);
  replacing = p.id; catAuto = false;
  draft.obf_barcode = p.obf_barcode || null;
  if (draft.obf_barcode) catalogName = nameOnly(p);
  setBrand(p.brand); $('fName').value = nameOnly(p); $('fCat').value = p.category;
  if (p.pao_months != null && p.pao_source !== 'default') { $('fPao').value = p.pao_months; paoManual = true; draft.pao_source = p.pao_source; }
  mismatchOk = mismatchKey(nameOnly(p), p.category);
  $('editTitle').textContent = tr('새 제품 등록');
  readForm(); fillDefaultPao(); markClean();
}

// ---- 뒤로 갈 때 안내, 만료된 제품의 버튼 (선민 2026-12-29) ----
let replacing = null;   // '새로 샀어요'로 바꾸는 이전 제품 id
let fromPhoto = false;  // 사진 인식 결과를 확인하는 중인지
let cleanForm = '';     // 화면을 열었을 때의 내용
const formKey = () => ['fBrand', 'fName', 'fCat', 'fExp', 'fPao', 'fOpen', 'fManual'].map((id) => $(id).value).join('|') + $('fUnopened').checked;
const isDirty = () => formKey() !== cleanForm;
function markClean() { cleanForm = formKey(); refreshEdit(); }
// 사라질 내용이 있으면 안내를 띄우고 true를 돌려줘요. 화면의 뒤로 버튼과 휴대폰의 뒤로 가기가 함께 써요
function askLeave() {
  if (!fromPhoto && !isDirty()) return false;
  $('leaveTitle').textContent = fromPhoto ? tr('뒤로 가면 인식된 내용이 사라져요') : tr('뒤로 가면 입력한 내용이 사라져요');
  $('leaveAsk').showModal();
  return true;
}
$('editBack').onclick = () => { if (!askLeave()) go('back'); };
$('leaveStay').onclick = () => $('leaveAsk').close();
$('leaveGo').onclick = () => { $('leaveAsk').close(); go('back'); };
// 만료된 제품: 맨 위에 만료 안내와 '버렸어요', '새로 샀어요'를 두고 입력 칸은 접어요.
// 날짜를 잘못 넣은 경우를 위해, 펼쳐서 내용을 고치면 '저장'이 나와요
let fieldsOpen = false; // 만료된 제품에서 입력 칸을 펼쳤는지
function showActions() {
  const saved = editingId && products.find((p) => p.id === editingId);
  const st = saved && statusOf(saved.computed_expiry, today());
  const expired = st?.status === 'expired';
  $('expBox').hidden = $('fieldsToggle').hidden = !expired;
  $('spoilNote').hidden = expired;
  $('fields').hidden = expired && !fieldsOpen;
  $('fieldsToggle').setAttribute('aria-expanded', String(fieldsOpen));
  $('btnSave').hidden = expired && !isDirty();
  $('btnDelete').hidden = !editingId || expired;
  if (!expired) return;
  $('expName').textContent = fullName(saved);
  $('expWhen').textContent = T`만료일 ${saved.computed_expiry}` + ` · ${T`${-st.days}일 지났어요`}`;
}
$('fieldsToggle').onclick = () => { fieldsOpen = !fieldsOpen; showActions(); };
// 정보 아이콘: 누르면 설명을 보여 줘요
function closeInfo() {
  for (const b of document.querySelectorAll('[data-info]')) { b.setAttribute('aria-expanded', 'false'); $(b.dataset.info).hidden = true; }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-info]');
  if (!b) return;
  const box = $(b.dataset.info);
  box.hidden = !box.hidden;
  b.setAttribute('aria-expanded', String(!box.hidden));
});
// 개봉일 버튼: 오늘, 3개월 전, 6개월 전, 1년 전
$('openAgo').onclick = (e) => {
  const b = e.target.closest('[data-ago]');
  if (!b) return;
  $('fUnopened').checked = false;
  $('fOpen').value = addMonths(today(), -Number(b.dataset.ago));
  draft.needs_check = draft.needs_check.filter((x) => x !== 'opened_date');
  pickDate = false;
  $('formErr').hidden = true;
  readForm(); refreshEdit();
};
// 버튼에 없는 날짜는 '다른 날짜'를 눌러 골라요
let pickDate = false;
$('openPick').onclick = () => { pickDate = !pickDate; refreshEdit(); if (pickDate) $('fOpen').focus(); };
// 언제 열었는지 아직 답하지 않았는지 (미개봉이라고 답한 것과 달라요)
const openUnknown = () => !draft.opened_date && !$('fUnopened').checked;

function readForm() {
  draft.brand = $('fBrand').value === shownBrand.text ? shownBrand.brand : canonicalBrand($('fBrand').value, myBrands());
  draft.product_name = $('fName').value.trim();
  draft.category = $('fCat').value;
  draft.expiry_date = $('fExp').value;
  draft.pao_months = $('fPao').value === '' ? '' : Number($('fPao').value);
  draft.opened_date = $('fUnopened').checked ? null : ($('fOpen').value || null);
  draft.manual_expiry = $('fManual').value;
}

function refreshEdit() {
  // 날짜 칸에 고를 수 있는 가장 늦은 날: 개봉일(없으면 오늘) + 4년
  const capBase = draft.opened_date || today();
  $('fExp').max = maxExpiryFrom(capBase); $('fManual').max = maxExpiryFrom(capBase);
  $('fExp').min = '2000-01-01'; $('fManual').min = '2000-01-01'; $('fOpen').max = today(); $('fOpen').min = '2000-01-01';
  $('fCat').classList.toggle('is-empty', !$('fCat').value);
  $('shelfNote').textContent = shelfNote(draft.category);
  for (const f of document.querySelectorAll('#form .field[data-f]')) f.classList.toggle('need', draft.needs_check.includes(f.dataset.f));
  const r = computeExpiry({ ...draft, category: draft.category || '기타' });
  for (const b of $('openAgo').children) b.setAttribute('aria-pressed', String(!!draft.opened_date && draft.opened_date === addMonths(today(), -Number(b.dataset.ago))));
  const other = !!draft.opened_date && ![...$('openAgo').children].some((b) => b.getAttribute('aria-pressed') === 'true');
  $('fOpen').hidden = !pickDate && !other;
  $('openPick').setAttribute('aria-expanded', String(!$('fOpen').hidden));
  $('moreNote').textContent = draft.pao_months === '' || draft.pao_months == null ? tr('용기에 적혀 있으면 넣어 주세요')
    : T`${draft.pao_months}개월` + (draft.pao_source === 'default' ? tr(' · 종류별 기본값') : '');
  $('more').classList.toggle('need', draft.needs_check.includes('pao_months'));
  showActions();
  $('manualBox').hidden = !(r.state === 'need_input' || (r.basis === '직접 입력한 만료일'));
  const c = $('calc');
  c.classList.toggle('pending', r.state !== 'ok');
  if (r.state === 'ok') {
    const s = statusOf(r.date, today());
    c.innerHTML = `${tr('만료일')} <b>${esc(r.date)}</b> ${useTag(s.status)}<br><span class="basis">${openUnknown() && draft.expiry_date ? tr('이미 열었다면 더 빨리 만료될 수 있어요') : esc(trBasis(r.basis))} · <span class="nowrap">${T`오늘 기준 ${esc(trBasis(s.label))}`}</span></span>`;
  } else if (openUnknown()) {
    c.innerHTML = `<b>${tr('만료일을 계산할게요')}</b><br><span class="basis">${tr('사용기한을 넣거나, 언제 열었는지 골라 주세요')}</span>`;
  } else c.innerHTML = `<b>${r.state === 'pending' ? tr('계산 대기') : tr('입력이 필요해요')}</b> ${r.state === 'pending' ? useTag('pending') : ''}<br><span class="basis">${esc(trBasis(r.basis))}</span>`;
}

const fieldOf = { fBrand: 'brand', fName: 'product_name', fCat: 'category', fExp: 'expiry_date', fPao: 'pao_months', fOpen: 'opened_date', fManual: 'manual_expiry' };
$('form').addEventListener('input', (e) => {
  const f = fieldOf[e.target.id];
  if (e.target.id === 'fOpen' && e.target.value) $('fUnopened').checked = false;
  if (f) draft.needs_check = draft.needs_check.filter((x) => x !== f); // 직접 고친 값은 확인 완료로 봄
  if (e.target.id === 'fExp') draft.expiry_precision = 'day';
  if (e.target.id === 'fName') setCosWarn(false);
  if (e.target.id === 'fPao') { paoManual = $('fPao').value !== ''; draft.pao_source = paoManual ? 'manual' : null; setPaoNote('', ''); }
  if (e.target.id === 'fCat') catAuto = false; // 직접 고르면 자동 선택 멈춤
  if (e.target.id === 'fCat' || e.target.id === 'fName') queueMicrotask(fillDefaultPao); // 종류가 바뀌면 기본값도 바꿈
  if (e.target.id === 'fName' && catAuto) {
    // 이름으로 카테고리를 알 수 있으면 그걸로, 모르겠으면 "기타"로 바로 채움 (이름을 지우면 비움)
    const name = $('fName').value.trim();
    $('fCat').value = guessCategory(name) || (name ? '기타' : '');
    draft.needs_check = draft.needs_check.filter((x) => x !== 'category');
  }
  if (e.target.id === 'fUnopened') {
    if (e.target.checked) $('fOpen').value = '';
    draft.needs_check = draft.needs_check.filter((x) => x !== 'opened_date');
  }
  $('formErr').hidden = true;
  readForm(); refreshEdit();
});
$('form').addEventListener('change', () => { readForm(); refreshEdit(); });
$('fCat').addEventListener('change', () => $('fCat').blur());
$('fName').addEventListener('blur', async () => { await refreshCosWarn(); fillDefaultPao(); });

// ---- 브랜드 추천: 같은 브랜드가 여러 표기로 저장되지 않게 해요 ----
const brandField = $('fBrand').closest('.field');
$('fBrand').addEventListener('focus', showBrands);
$('fBrand').addEventListener('input', () => { $('brandNote').hidden = true; showBrands(); });
$('fBrand').addEventListener('keydown', (e) => { if (e.key === 'Escape') $('brandList').hidden = true; });
// 직접 적은 이름이 아는 브랜드의 다른 표기면 한 가지 표기로 바꾸고 알려 줘요 (예: ETUDE → 에뛰드)
$('fBrand').addEventListener('change', () => {
  const typed = $('fBrand').value.trim();
  readForm();
  const label = brandLabel(draft.brand);
  setBrand(draft.brand);
  if (typed && label !== typed) { $('brandNote').textContent = T`같은 브랜드는 한 가지 이름으로 저장해요: ${label}`; $('brandNote').hidden = false; }
  refreshEdit();
});
$('brandList').addEventListener('pointerdown', (e) => e.preventDefault()); // 누르는 동안 입력 칸의 초점이 사라져 목록이 먼저 닫히지 않게
$('brandList').onclick = (e) => {
  const b = e.target.closest('[data-brand]');
  if (!b) return;
  setBrand(b.dataset.brand);
  draft.needs_check = draft.needs_check.filter((x) => x !== 'brand');
  $('fBrand').focus();
  $('brandList').hidden = true;
  readForm(); refreshEdit();
};
brandField.addEventListener('focusout', (e) => { if (!brandField.contains(e.relatedTarget)) $('brandList').hidden = true; });

// 제품명과 카테고리가 달라 보여도 사용자가 "이대로 등록"을 고른 조합 (이름이나 카테고리를 바꾸면 다시 안내)
let mismatchOk = '';
const mismatchKey = (name, cat) => `${name || ''}|${cat}`;

function formError(msg, fixCat) {
  $('formErr').textContent = msg;
  if (fixCat) { // 추천 카테고리로 바꾸거나, 고른 그대로 등록하는 버튼
    const btn = (label, cls, onclick) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = cls; b.textContent = label; b.onclick = onclick;
      return b;
    };
    const row = document.createElement('div');
    row.className = 'fixrow';
    row.append(
      btn(T`'${tr(fixCat)}'로 바꾸기`, 'fixcat', () => { $('fCat').value = fixCat; catAuto = false; $('formErr').hidden = true; readForm(); refreshEdit(); }),
      btn(editingId ? tr('이대로 저장하기') : tr('이대로 등록하기'), 'fixcat keep', () => {
        readForm();
        mismatchOk = mismatchKey(draft.product_name, draft.category);
        $('formErr').hidden = true;
        $('form').requestSubmit();
      }),
    );
    $('formErr').append(row);
  }
  $('formErr').hidden = false; $('formErr').scrollIntoView({ block: 'center' });
}

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  readForm();
  if (!draft.product_name) return formError(tr('제품명을 입력해 주세요.'));
  if (!draft.category) return formError(tr('카테고리를 골라 주세요.'));
  if (!(await refreshCosWarn())) return formError(NOT_COSMETIC_MSG);
  // 제품명과 카테고리가 안 맞아 보이면 한 번 안내하고, 사용자가 원하면 그대로 저장 (이름만으로 한 추측은 틀릴 수 있음)
  const saved = editingId ? products.find((p) => p.id === editingId) : null;
  const key = mismatchKey(draft.product_name, draft.category);
  const confirmed = key === mismatchOk || (saved && key === mismatchKey(nameOnly(saved), saved.category));
  const g = guessCategory(draft.product_name);
  if (!confirmed && g && g !== '기타' && g !== draft.category) return formError(T`제품명을 보면 '${tr(g)}' 같은데 '${tr(draft.category)}'를 골랐어요. 카테고리를 확인해 주세요.`, g);
  if (draft.pao_months !== '' && !(Number.isInteger(draft.pao_months) && draft.pao_months >= 0 && draft.pao_months <= 60)) return formError(tr('PAO는 0~60 사이의 개월 수로 입력해 주세요. (0 = 개봉 당일 만료)'));
  if (draft.opened_date && draft.opened_date > today()) return formError(tr('개봉일이 오늘보다 뒤예요. 날짜를 확인해 주세요.'));
  // 화장품 최대 사용기간: 개봉일(없으면 오늘)에서 4년까지만
  const capBase = draft.opened_date || today(), cap = maxExpiryFrom(capBase);
  for (const [k, label] of [['expiry_date', tr('사용기한')], ['manual_expiry', tr('만료일')]]) {
    const v = draft[k];
    if (v && !isDate(v)) return formError(T`${label} 날짜 형식이 이상해요. 다시 골라 주세요.`);
    if (v && v > cap) return formError(T`${label}이 ${draft.opened_date ? tr('개봉일') : tr('오늘')}보다 ${MAX_SHELF_YEARS}년 넘게 뒤예요. 화장품은 최대 ${MAX_SHELF_YEARS}년까지만 쓸 수 있어요. 날짜를 확인해 주세요. (최대 ${cap})`);
    if (v && v < '2000-01-01') return formError(T`${label}이 너무 옛날이에요. 날짜를 확인해 주세요.`);
  }
  const r = computeExpiry(draft);
  if (r.state === 'need_input') $('more').open = true;
  if (r.state === 'pending' && openUnknown()) return formError(tr('사용기한이 없으면 언제 열었는지 골라 주세요.'));
  // 개봉일을 답하지 않고 저장하면 '확인 필요'로 남겨서, 다음에 열었을 때 미개봉으로 보이지 않게 해요
  draft.needs_check = [...draft.needs_check.filter((x) => x !== 'opened_date'), ...(openUnknown() ? ['opened_date'] : [])];
  if (r.state === 'need_input') return formError(draft.category === '기타'
    ? tr("'기타' 종류는 기본 사용기간이 없어요. 용기를 보고 사용기한이나 개봉 후 사용기간(PAO)을 입력하거나, 만료일을 직접 입력해 주세요.")
    : tr('사용기한이나 PAO 중 하나를 입력하거나, 만료일을 직접 입력해 주세요.'));

  const prev = editingId ? products.find((p) => p.id === editingId) : null;
  const item = {
    id: prev?.id ?? store.newId(),
    brand: draft.brand || null,
    // 화면에서는 제품명에 남은 브랜드를 빼고 보여 줘요. 브랜드와 제품명을 고치지 않았으면 DB의 원래 제품명을 그대로 둬요
    product_name: prev && draft.product_name === nameOnly(prev) && (draft.brand || null) === (prev.brand || null) ? prev.product_name : draft.product_name || null,
    category: draft.category,
    expiry_date: draft.expiry_date || null,
    expiry_precision: draft.expiry_date ? (draft.expiry_precision || 'day') : null,
    pao_months: draft.pao_months === '' ? null : draft.pao_months,
    pao_source: draft.pao_months === '' ? null : (draft.pao_source || 'manual'),
    opened_date: draft.opened_date,
    manual_expiry: r.basis === '직접 입력한 만료일' ? draft.manual_expiry : null,
    computed_expiry: r.date,
    basis: r.basis,
    basis_state: r.state,
    needs_check: draft.needs_check,
    obf_barcode: draft.obf_barcode || null,
    notified_d7: prev && prev.computed_expiry === r.date ? prev.notified_d7 : false,
    notified_d0: prev && prev.computed_expiry === r.date ? prev.notified_d0 : false,
    created_at: prev?.created_at ?? new Date().toISOString(),
  };
  const saveBtn = $('form').querySelector('[type=submit]');
  saveBtn.disabled = true; saveBtn.textContent = tr('저장 중…');
  const took = startTimer();
  try { await remote.saveProduct(item, { keepNotified: !!prev && prev.computed_expiry === item.computed_expiry }); }
  catch (err) { return formError(T`${err.message}. 인터넷 연결을 확인하고 다시 눌러 주세요.`); }
  finally { saveBtn.disabled = false; saveBtn.textContent = tr('저장'); }
  sendLog(prev ? 'product_update' : 'product_create', { durationMs: took() });
  products = prev ? products.map((p) => (p.id === item.id ? item : p)) : [...products, item];
  loadPhotos();

  // 알림 권한은 지금 저장한 제품이 오늘 알림 날(7일 전·당일)일 때만 물어봐요. 그 외에는 설정에서 켤 수 있어요.
  if (!pushOn && isDueDay(item, today()) && permission() === 'default') { await askPermission(); await refreshPush(); }
  runChecks();
  showPushUI();
  if (replacing) {
    const old = replacing; replacing = null;
    try { await moveToTrash([old]); afterDone = () => showSnack(tr('이전 제품은 휴지통으로 옮겼어요'), [old]); }
    catch (err) { afterDone = () => showSnack(err.message); }
  }
  if (prev) focusProduct(item.id); else showDone(item);
});

// 새 제품을 등록하면 '등록 성공!'을 보여 주고 목록으로 이동해요. 수정할 때는 띄우지 않아요 (선민 2026-12-24)
const DONE_SECONDS = 2;
let doneTimer = 0, doneId = null;
function hideDone() { clearTimeout(doneTimer); if ($('done').open) $('done').close(); }
function showDone(item) {
  doneId = item.id;
  $('doneName').textContent = fullName(item);
  $('doneDate').textContent = item.computed_expiry ? T`만료일 ${item.computed_expiry}` : tr('개봉 전 · 계산 대기');
  $('done').showModal();
  countDone(DONE_SECONDS);
}
// 안내문의 남은 시간이 1초마다 줄어들고, 0이 되면 목록으로 넘어가요
function countDone(left) {
  if (!left) return leaveDone();
  $('doneNote').textContent = T`${left}초 뒤 넘어가요`;
  doneTimer = setTimeout(countDone, 1000, left - 1);
}
let afterDone = null; // 목록으로 넘어간 뒤 보여 줄 안내
const leaveDone = () => { focusProduct(doneId); afterDone?.(); afterDone = null; }; // 화면을 옮기면서 알림도 닫혀요
$('doneGo').onclick = leaveDone;
$('done').addEventListener('cancel', (e) => { e.preventDefault(); leaveDone(); }); // Esc, 안드로이드 뒤로 가기

// 삭제: 한 번 누르면 휴지통으로 옮기고 '되돌리기'를 띄워요 (선민 2026-12-24)
$('btnDelete').onclick = $('btnTossed').onclick = async (e) => {
  const b = e.currentTarget, id = editingId;
  b.disabled = true;
  try { await moveToTrash([id]); }
  catch (err) { $('formErr').textContent = err.message; $('formErr').hidden = false; return; }
  finally { b.disabled = false; }
  go(nav.under() === 'mine' ? 'mine' : 'items');
  showSnack(tr('휴지통으로 옮겼어요'), [id]);
};

$('btnRebuy').onclick = () => openRebuy(products.find((p) => p.id === editingId));

// ---------- 휴지통 ----------
let trash = [];
let trashLoad = 0; // 늦게 온 예전 응답이 새 목록을 덮어쓰지 않게
async function moveToTrash(ids) {
  const took = startTimer();
  await remote.trashProducts(ids);
  if (ids.length) sendLog('product_trash', { durationMs: took() });
  products = products.filter((p) => !ids.includes(p.id));
  runChecks(); showPushUI();
}
async function restore(ids) {
  const took = startTimer();
  const back = await remote.restoreProducts(ids);
  sendLog('product_restore', { durationMs: took() });
  products = [...products.filter((p) => !ids.includes(p.id)), ...back];
  trash = trash.filter((p) => !ids.includes(p.id));
  runChecks(); showPushUI();
}

// 아래쪽에 잠깐 뜨는 안내. undoIds가 있으면 '되돌리기' 버튼도 보여요
let snackTimer = 0, snackIds = [];
function hideSnack() { clearTimeout(snackTimer); $('snack').hidden = true; }
function showSnack(msg, undoIds = []) {
  hideSnack();
  snackIds = undoIds;
  $('snackMsg').textContent = msg;
  $('snackUndo').hidden = !undoIds.length;
  $('snack').hidden = false;
  snackTimer = setTimeout(hideSnack, undoIds.length ? 8000 : 3000);
}
$('snackUndo').onclick = async () => {
  const ids = snackIds;
  hideSnack();
  try { await restore(ids); } catch (e) { showSnack(e.message); return; }
  refreshLists();
  if (current === 'trash') renderTrash();
  showSnack(tr('목록으로 되돌렸어요'));
};

const EMPTY_TRASH = tr('비우기'), PURGE = tr('완전히 삭제');
function trashError(msg) { $('trashErr').hidden = !msg; $('trashErr').textContent = msg || ''; }
function renderTrash() {
  $('btnEmptyTrash').hidden = !trash.length;
  $('btnEmptyTrash').textContent = EMPTY_TRASH;
  $('trashList').innerHTML = trash.map((p) => `<div class="tcard" data-id="${esc(p.id)}">
      <span class="name">${esc(fullName(p))}</span>
      <span class="meta">${esc(tr(p.category))} · ${esc(trashInfo(p.discarded_at).text)}</span>
      <span class="tacts"><button type="button" class="secondary" data-act="restore"><i class="fi fi-rr-undo" aria-hidden="true"></i>${tr('되돌리기')}</button><button type="button" class="secondary" data-act="purge">${PURGE}</button></span></div>`).join('')
    || `<p class="blank">${tr('휴지통이 비어 있어요')}</p>`;
}
async function openTrash() {
  const my = ++trashLoad;
  trashError('');
  $('trashGuest').hidden = !isGuest(session);
  if (!session) { trash = []; renderTrash(); return; }
  if (trash.length) renderTrash();
  else { $('btnEmptyTrash').hidden = true; $('trashList').innerHTML = `<p class="blank">${tr('불러오는 중…')}</p>`; }
  try {
    const items = await remote.loadTrash();
    if (my !== trashLoad) return;
    trash = items; renderTrash();
  } catch (e) {
    if (my !== trashLoad) return;
    trashError(e.message);
    if (!trash.length) $('trashList').innerHTML = `<button type="button" class="secondary big" data-act="reload">${tr('다시 불러오기')}</button>`;
  }
}
// 되돌릴 수 없는 버튼은 두 번 눌러야 실행돼요. 첫 번째로 누르면 문구를 바꾸고 false
function confirmed(b, label, ask) {
  if (b.textContent === ask) return true;
  b.textContent = ask;
  setTimeout(() => { if (b.textContent === ask) b.textContent = label; }, 4000);
  return false;
}
async function changeTrash(b, work, done) {
  trashLoad++; // 불러오는 중이던 예전 목록은 버려요
  trashError(''); b.disabled = true;
  try { await work(); renderTrash(); showSnack(done); }
  catch (e) { trashError(e.message); renderTrash(); window.scrollTo(0, 0); }
  finally { b.disabled = false; }
}
$('trashList').onclick = (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'reload') { openTrash(); return; }
  const id = b.closest('.tcard').dataset.id;
  if (b.dataset.act === 'restore') changeTrash(b, () => restore([id]), tr('목록으로 되돌렸어요'));
  else if (confirmed(b, PURGE, tr('한 번 더 누르기'))) changeTrash(b, () => purge([id]), tr('완전히 삭제했어요'));
};
async function purge(ids) {
  const took = startTimer();
  await remote.purgeProducts(ids);
  if (ids.length) sendLog('product_purge', { durationMs: took() });
  trash = trash.filter((p) => !ids.includes(p.id));
}
$('btnEmptyTrash').onclick = () => {
  const b = $('btnEmptyTrash');
  if (confirmed(b, EMPTY_TRASH, tr('한 번 더 누르면 비워요'))) changeTrash(b, () => purge(trash.map((p) => p.id)), tr('휴지통을 비웠어요'));
};

// ---------- 설정 ----------
function permText() {
  if (pushOn) return tr('알림: 켜짐 — 만료 7일 전과 당일 오전 8시에 알려 드려요 (앱을 열지 않아도 와요)');
  const s = pushSupport();
  if (!s.ok) return T`알림: 꺼짐 — ${s.reason}. 앱을 열면 앱 안 알림 카드로 알려 드려요`;
  if (permission() === 'denied') return tr('알림: 차단됨 — 기기 설정에서 이 앱의 알림을 허용한 뒤 다시 눌러 주세요');
  return tr('알림: 꺼짐 — 켜면 만료 7일 전과 당일 오전 8시에 알려 드려요');
}
function showPushUI() {
  $('sPerm').textContent = permText();
  $('sPermBtn').hidden = pushOn || !pushSupport().ok;
  $('sPushOff').hidden = !pushOn;
  $('sPushTest').hidden = !pushOn;
  // 아이폰 사파리에서는 알림을 켤 수 없어서, 버튼 대신 홈 화면에 추가하는 방법을 알려 줘요
  const install = needsInstall();
  $('pushBanner').hidden = pushOn || !(install || pushSupport().ok) || settings.pushOff || (!install && permission() === 'denied') || !products.length;
  $('pushBannerBtn').hidden = install;
  if (install) $('pushBannerText').textContent = T`만료 알림을 받으려면 공유 버튼 → "홈 화면에 추가"를 누르고, 추가된 앱에서 알림을 켜 주세요. ${isGuest(session) ? tr('지금 등록한 제품은 홈 화면 앱으로 옮겨지지 않아요. Google로 시작하면 같은 목록을 볼 수 있어요.') : tr('같은 Google 계정으로 로그인하면 목록이 그대로 보여요.')}`;
}
async function refreshPush() {
  pushOn = settings.pushOff ? false : await syncPush();
  showPushUI();
}
async function turnOnPush(btn) {
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = tr('켜는 중…');
  try {
    const took = startTimer();
    await enablePush(); // 버튼을 누른 순간 바로 권한 창을 띄워야 해서 다른 작업보다 먼저 불러요
    sendLog('push_enable', { durationMs: took() });
    pushOn = true; settings.pushOff = false; store.saveSettings(settings);
    showPushUI();
  } catch (e) {
    $('sPerm').textContent = e.message;
    $('pushBannerText').textContent = e.message;
  } finally { btn.disabled = false; btn.textContent = label; }
}
for (const b of document.querySelectorAll('[data-lang]')) b.onclick = () => { if (b.dataset.lang !== lang) setLang(b.dataset.lang); };
$('langLink').textContent = isEn ? '한국어' : 'English';
$('langLink').lang = isEn ? 'ko' : 'en';
$('langLink').onclick = () => setLang(isEn ? 'ko' : 'en');
const WIPE = tr('모든 데이터 지우기');
function renderSettings() {
  $('sAuth').textContent = authText(); $('sLogout').textContent = tr('로그아웃');
  $('sToday').value = today();
  $('sMode').value = settings.recognizeMode;
  $('sModeInfo').textContent = backend.ok ? (backend.hasKey ? tr('AI 서버 연결됨') : tr('AI 서버는 있지만 API 키가 없어요 (.env 확인)')) : backend.unreachable ? tr('AI 서버에 아직 연결하지 못했어요 (사진을 인식할 때 다시 연결해요)') : tr('AI 서버 없음: 데모로 동작해요');
  showPushUI();
  showAdminLink();
  $('sWipe').textContent = WIPE;
  for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
}
// 관리자에게만 대시보드 버튼을 보여 줘요. 버튼을 숨기는 것은 편의용이고, 로그 접근은 DB 함수가 막아요
async function showAdminLink() {
  const s = session;
  $('sAdmin').hidden = $('sTest').hidden = true;
  if (!s || isGuest(s)) return resetTestTools();
  try {
    const { data } = await supabase.rpc('is_admin');
    if (session !== s) return;
    $('sAdmin').hidden = $('sTest').hidden = data !== true;
    if (data === false) resetTestTools();
  } catch { /* 확인하지 못하면 숨긴 채로 둬요 */ }
}
// 테스트 도구는 관리자에게만 보여요. 예전에 바꿔 둔 테스트 날짜나 인식 방식이 남아 있으면 되돌릴 수 없으니 원래대로 돌려놔요 (선민 2026-12-29)
function resetTestTools() {
  if (!settings.testToday && settings.recognizeMode === 'auto') return;
  settings.testToday = null; settings.recognizeMode = 'auto'; store.saveSettings(settings);
  refreshLists();
  if (session) runChecks();
}
$('sAdminGo').onclick = () => { location.href = '/admin'; };
$('sToday').onchange = (e) => { settings.testToday = e.target.value && e.target.value !== localToday() ? e.target.value : null; store.saveSettings(settings); };
$('sTodayReset').onclick = () => { settings.testToday = null; store.saveSettings(settings); $('sToday').value = localToday(); };
$('sMode').onchange = (e) => { settings.recognizeMode = e.target.value; store.saveSettings(settings); };
$('sPermBtn').onclick = () => turnOnPush($('sPermBtn'));
$('pushBannerBtn').onclick = () => turnOnPush($('pushBannerBtn'));
$('sPushTest').onclick = async () => {
  const b = $('sPushTest');
  b.disabled = true; b.textContent = tr('보내는 중…');
  try { const took = startTimer(); await sendTestPush(); sendLog('push_test', { durationMs: took() }); $('sPerm').textContent = tr('테스트 알림을 보냈어요. 몇 초 안에 도착해요'); }
  catch (e) { $('sPerm').textContent = e.message; }
  finally { b.disabled = false; b.textContent = tr('테스트 알림 보내기'); }
};
$('sPushOff').onclick = async () => {
  $('sPushOff').disabled = true;
  await disablePush();
  sendLog('push_disable');
  pushOn = false; settings.pushOff = true; store.saveSettings(settings);
  $('sPushOff').disabled = false;
  showPushUI();
};
$('sResetNotif').onclick = () => {
  for (const p of products) { p.notified_d7 = false; p.notified_d0 = false; }
  resetShown(); $('toasts').innerHTML = '';
  saveQuietly(products); $('sResetNotif').textContent = tr('초기화했어요');
  setTimeout(() => ($('sResetNotif').textContent = tr('알림 기록 초기화 (다시 받아보기)')), 1500);
};
// 예시 제품. sunDays: 선크림이 며칠 뒤 만료되는지
function sampleProducts(t, sunDays = 9) {
  const mk = (o) => { const r = computeExpiry(o); return { id: store.newId(), product_name: null, expiry_date: null, expiry_precision: null, pao_months: null, manual_expiry: null, needs_check: [], notified_d7: false, notified_d0: false, created_at: new Date().toISOString(), ...o, computed_expiry: r.date, basis: r.basis, basis_state: r.state }; };
  const samples = [
    mk({ product_name: tr('수분 크림'), category: '로션·크림', expiry_date: addMonths(t, 20), expiry_precision: 'day', pao_months: 12, opened_date: addMonths(t, -11) }),
    mk({ product_name: tr('볼륨 마스카라'), category: '마스카라', pao_months: 6, opened_date: addMonths(t, -7) }),
    mk({ product_name: tr('데일리 선크림'), category: '선크림', expiry_date: addDays(t, sunDays), expiry_precision: 'day', opened_date: addMonths(t, -2) }),
    mk({ product_name: tr('톤업 쿠션'), category: '파운데이션·쿠션', expiry_date: addMonths(t, 4).slice(0, 8) + '01', expiry_precision: 'month', opened_date: addMonths(t, -1), needs_check: ['expiry_date'] }),
    mk({ product_name: tr('약산성 토너'), category: '스킨·토너', expiry_date: addMonths(t, 18), expiry_precision: 'day', opened_date: addMonths(t, -3) }),
    mk({ product_name: tr('새 쿠션 (미개봉)'), category: '파운데이션·쿠션', pao_months: 12, opened_date: null }),
  ];
  for (const s of samples) if (s.pao_months != null) s.pao_source = 'label';
  return samples;
}
$('sSample').onclick = async () => {
  const samples = sampleProducts(today());
  const took = startTimer();
  try { await remote.saveProducts(samples); sendLog('sample_fill', { durationMs: took() }); products.push(...samples); }
  catch (err) { $('sSample').textContent = err.message; return; }
  go('items');
};
// 목록의 제품만 모두 휴지통으로 옮겨요. 휴지통은 휴지통의 '비우기'로 따로 비워요 (선민 2026-12-24)
$('sWipe').onclick = async () => {
  const b = $('sWipe');
  if (b.textContent === WIPE) { b.textContent = tr('한 번 더 누르면 모두 휴지통으로 가요'); return; }
  const ids = products.map((p) => p.id);
  try { await moveToTrash(ids); }
  catch (err) { b.textContent = err.message; return; }
  go('mine');
  showSnack(ids.length ? T`${ids.length}개를 휴지통으로 옮겼어요` : tr('목록에 제품이 없어요'), ids);
};

// ---------- 알림 클릭 → 목록에서 해당 제품 강조 ----------
navigator.serviceWorker?.addEventListener?.('message', (e) => { if (e.data?.type === 'focus') focusProduct(e.data.id); });
const focusParam = new URLSearchParams(location.search).get('focus');

// ---------- 시작 ----------
try { if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {}); } catch { /* 미리보기 환경 등 */ }
setInterval(() => { if (session) runChecks(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && session) { refreshLists(); runChecks(); } });
detectBackend().then((b) => { if (backend.unreachable) backend = b; });

// ---------- 로그인 (Google로 시작 / 로그인 없이 둘러보기) ----------
// 개인정보 최소화: 이메일·이름·프로필 사진은 화면에 보여 주지 않고, 콘솔에도 남기지 않아요.
function showLogin(msg) {
  nav.push('login');
  $('boot').hidden = true;
  $('app').hidden = true;
  $('login').hidden = false;
  logPageView('login');
  $('loginErr').hidden = !msg;
  $('loginErr').textContent = msg || '';
  $('btnGoogle').disabled = false; $('btnBrowse').disabled = false;
}
function hideLogin() { $('login').hidden = true; $('app').hidden = false; }
$('loginBack').onclick = () => go('back');
// 계정에 따라 달라지는 위쪽 표시
function showAccountUI() {
  for (const b of document.querySelectorAll('.js-member')) b.hidden = !session;
  $('sLogout').hidden = !session;
  for (const b of document.querySelectorAll('.js-login')) b.hidden = !!session;
  $('langLink').hidden = !!session; // 로그인한 뒤에는 설정에서 바꿔요
  $('guestBanner').hidden = !isGuest(session);
}
// 로그인 전: 가이드와 예시를 바로 볼 수 있는 첫 화면
function enterVisitor() {
  session = null; products = []; trash = [];
  plan.update(uvState());
  $('boot').hidden = true; $('login').hidden = true; $('app').hidden = false;
  $('toasts').innerHTML = ''; updateAlerts();
  showAccountUI(); showPushUI(); showAdminLink();
  go('items', 'reset');
}
async function enterApp(s) {
  session = s; trash = [];
  $('login').hidden = true;
  $('boot').hidden = false; $('boot').classList.remove('err');
  $('bootMsg').textContent = tr('내 화장품을 불러오는 중…'); $('bootRetry').hidden = true;
  try {
    products = await remote.loadProducts();
  } catch (e) {
    $('boot').classList.add('err');
    $('bootMsg').textContent = e.message;
    $('bootRetry').hidden = false;
    return;
  }
  $('boot').hidden = true;
  $('app').hidden = false;
  showAccountUI();
  // 늘 홈부터 보여 줘요. 제품이 없으면 홈에서 둘러보기·정보·예시로 갈 수 있어요
  go('items', 'reset');
  if (focusParam) focusProduct(focusParam);
  loadPhotos();
  const intent = takeIntent();
  if (intent) startRegister(intent.prefill);
  if (focusParam) history.replaceState(history.state, '', location.pathname);
  showAdminLink();
  await refreshPush();
  runChecks();
}
let authWatching = false;
async function connect() {
  const s = await connectSupabase();
  if (!authWatching) {
    authWatching = true;
    supabase.auth.onAuthStateChange((event, s2) => { setLogToken(s2?.access_token); if (event === 'SIGNED_OUT') enterVisitor(); });
  }
  return s;
}
// 이 기기에 로그인 기록이 있는지 (supabase-js가 'sb-...-auth-token' 이름으로 저장해요)
const hasSavedLogin = () => { try { return Object.keys(localStorage).some((k) => /^sb-.*-auth-token$/.test(k)); } catch { return false; } };
async function startAuth() {
  $('boot').hidden = false; $('boot').classList.remove('err');
  $('bootMsg').textContent = tr('불러오는 중…'); $('bootRetry').hidden = true;
  try {
    const s = await connect();
    if (s) await enterApp(s); else enterVisitor();
  } catch (e) {
    // 로그인한 적이 없으면 서버에 연결하지 못해도 가이드는 볼 수 있어요
    if (!hasSavedLogin()) return enterVisitor();
    $('boot').classList.add('err');
    $('bootMsg').textContent = e.message || tr('연결에 실패했어요');
    $('bootRetry').hidden = false;
  }
}
$('bootRetry').onclick = () => (session ? enterApp(session) : startAuth());
$('btnGoogle').onclick = async () => {
  $('btnGoogle').disabled = true;
  try { if (!supabase) await connect(); sendLog('login_google_start'); await signInWithGoogle(); } // Google 화면으로 이동해요
  catch (e) { showLogin(e.message); }
};
$('btnBrowse').onclick = async () => {
  $('btnBrowse').disabled = true;
  try { if (!supabase) await connect(); const took = startTimer(); const s = await browseWithoutLogin(); setLogToken(s?.access_token); sendLog('login_guest', { durationMs: took() }); await enterApp(s); }
  catch (e) { showLogin(e.message); }
};
$('guestLogin').onclick = async () => {
  const b = $('guestLogin');
  if (b.textContent === tr('Google로 시작하기')) { b.textContent = tr('지금 등록한 제품은 옮겨지지 않아요. 한 번 더 누르면 이동해요'); return; }
  await disablePush(); pushOn = false;
  sendLog('logout');
  await signOut();
  showLogin();
  b.textContent = tr('Google로 시작하기');
};
$('sLogout').onclick = async () => {
  const b = $('sLogout');
  if (isGuest(session) && b.textContent === tr('로그아웃')) { b.textContent = tr('등록한 제품은 다시 볼 수 없어요. 한 번 더 누르면 나가요'); return; }
  await disablePush(); pushOn = false; // 다른 사람이 이 기기로 로그인해도 내 알림이 가지 않게
  sendLog('logout');
  await signOut();
};
// ---- 탈퇴 ----
function renderLeave() {
  $('lvProducts').textContent = T`내 화장품 ${products.length}개`;
  $('lvAccount').textContent = isGuest(session) ? tr('다시 쓰려면 새로 시작해야 해요.') : tr('이 앱에 저장된 정보만 지워요. Google 계정은 그대로 있어요.');
  $('lvOk').checked = false; $('lvOk').disabled = false;
  $('lvGo').disabled = true; $('lvGo').textContent = tr('탈퇴하기');
  $('lvErr').hidden = true;
}
$('sLeave').onclick = () => go('leave');
$('lvOk').onchange = () => { $('lvGo').disabled = !$('lvOk').checked; };
$('lvGo').onclick = async () => {
  if (!$('lvOk').checked) return;
  $('lvGo').disabled = true; $('lvOk').disabled = true; $('lvErr').hidden = true;
  $('lvGo').textContent = tr('지우는 중…');
  try { await deleteAccount(); }
  catch (e) {
    $('lvErr').textContent = e.message; $('lvErr').hidden = false;
    $('lvGo').disabled = false; $('lvOk').disabled = false; $('lvGo').textContent = tr('탈퇴하기');
    return;
  }
  // 서버에서 지운 뒤 이 기기에 남은 알림 등록과 로그인 기록도 지워요
  await disablePush(); pushOn = false;
  resetShown(); setIntent(null);
  settings.pushOff = false; settings.testToday = null; store.saveSettings(settings);
  await signOut();
  showSnack(tr('탈퇴했어요. 이용해 주셔서 고마워요'));
};
const authText = () => !session ? tr('로그인하면 제품을 등록하고 만료 알림을 받을 수 있어요')
  : isGuest(session) ? tr('로그인 없이 쓰는 중 (이 기기에서만 보이고, 30일 후 자동 삭제돼요)')
  : tr('Google로 로그인됨');
startAuth();
}
