// 홈 화면의 "이번 주 사용 계획" (서버: api/plan.js)
// 계획과 조건은 이 화면에만 잠깐 있고 저장하지 않아요.
import { supabase } from './supabase.js';
import { logApiError } from './logger.js';
import { tr, T, trBasis, isEn, lang, monthName } from './i18n.js';

const TIMEOUT_MS = 25000; // 서버 제한(20초)보다 조금 길게
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MAX = 100;

// ---------- 서버 호출: 진행 상태(step)를 받을 때마다 알려 주고, 마지막에 계획을 돌려줘요 ----------
async function requestPlan(condition, onStep, signal) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw 'login';
  const r = await fetch('/api/plan', {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ condition, lang }),
  });
  if (r.status === 401) throw 'login';
  if (!r.ok) throw r;
  const reader = r.body.getReader(), dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    buf += done ? dec.decode() + '\n' : dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      const m = JSON.parse(line);
      if (m.plan) return m.plan;
      if (m.error) throw m.error;
      onStep(m);
    }
    if (done) throw 'load';
  }
}

// ---------- 화면 조각 ----------
const shortDate = (s) => { const [, m, d] = s.split('-').map(Number); return isEn ? `${monthName(m).slice(0, 3)} ${d}` : `${m}월 ${d}일`; };
const nameOf = (p) => esc(p.name || tr(p.category));
const dday = (n) => (n > 0 ? 'D-' + n : 'D-day');
const defaultReason = (p) => (p.days <= 7 ? tr('7일 안에 만료돼요. 먼저 쓰세요.') : tr('다음으로 만료일이 가까워요.'));
const note = (s) => `<p class="plannote">${s}</p>`;
const useRow = (p, ai) => `<li class="${p.days <= 30 ? 'soon' : ''}"><b>${dday(p.days)}</b><span><strong>${nameOf(p)}</strong><small>${T`${shortDate(p.expiry)}까지`} · ${esc(trBasis(p.basis))}</small>${ai ? `<span>${esc(p.reason || defaultReason(p))}</span>` : ''}</span></li>`;
const expRow = (p) => `<li class="exp"><b>${tr('만료')}</b><span><strong>${nameOf(p)}</strong><small>${T`${shortDate(p.expiry)} 만료`} · ${esc(trBasis(p.basis))}</small><span>${tr('사용을 멈춰 주세요.')}</span></span></li>`;
const needText = (need) => need === 'unopened' ? tr('개봉하면 개봉일을 입력해 주세요.')
  : need === 'open_date' ? tr('개봉했다면 개봉일이 필요해요.')
  : need === 'failed' ? tr('만료일을 계산하지 못했어요. 입력한 내용을 확인해 주세요.')
  : tr('사용기한이나 개봉 후 사용기간이 필요해요.');
const needRow = (p) => `<li><span><strong>${nameOf(p)}</strong><span>${needText(p.need)}${p.need === 'unopened' ? '' : ` <button type="button" class="link" data-plan-edit="${esc(p.id)}" aria-label="${T`${nameOf(p)} 정보 입력하기`}">${tr('입력하기')}</button>`}</span></span></li>`;
const section = (title, rows, cls = '') => (rows.length ? `<h3>${title}</h3><ul class="planlist${cls}">${rows.join('')}</ul>` : '');

// 계획 하나를 카드 내용으로. condition: 사용자가 적은 조건
export function planHTML(plan, condition = '') {
  if (plan.status === 'empty') return note(tr('등록한 제품이 없어서 계획을 만들 수 없어요. 먼저 제품을 등록해 주세요.')) + `<button type="button" class="plango" data-plan="add">${tr('제품 등록하기')}</button>`;
  const { picks, expired, missing } = plan;
  const notes = [];
  if (!picks.length && plan.condition === 'applied') notes.push(tr('조건에 맞는 제품이 없어요. 조건을 바꿔 다시 만들어 보세요.'));
  else if (!picks.length && !missing.length) notes.push(tr('쓸 수 있는 제품이 없어요. 만료된 제품은 사용을 멈춰 주세요.'));
  else if (!picks.length) notes.push(tr('만료일을 아는 제품 중에는 쓸 수 있는 것이 없어요. 아래 정보를 입력하면 계획에 넣을 수 있어요.'));
  else {
    if (!plan.ai) notes.push(plan.condition === 'skipped' ? tr('AI가 응답하지 않아 조건은 반영하지 못했어요. 전체 제품의 계산 결과만 보여 드려요.') : tr('AI 설명을 만들지 못해 계산 결과만 보여 드려요.'));
    if (plan.condition === 'unclear') notes.push(tr('조건을 이해하지 못해 전체 제품으로 만들었어요.'));
    if (!plan.urgent) notes.push(plan.condition === 'applied' ? tr('조건에 맞는 제품 중 7일 안에 만료되는 것은 없어요. 급하지 않으니 만료일이 가까운 순서로 쓰세요.') : tr('7일 안에 만료되는 제품이 없어요. 급하지 않으니 만료일이 가까운 순서로 쓰세요.'));
  }
  return (['applied', 'all'].includes(plan.condition) ? `<span class="plancond">${T`조건: ${esc(condition)}`}</span>` : '')
    + notes.map(note).join('')
    + section(tr('먼저 쓸 제품'), picks.map((p) => useRow(p, plan.ai)))
    + section(tr('만료된 제품'), expired.map(expRow))
    + section(tr('정보가 부족한 제품'), missing.map(needRow), ' wide')
    + (plan.ai ? `<p class="planfine">${tr('AI가 만든 답변이며 틀릴 수 있습니다.')} ${tr('날짜는 앱이 계산했어요.')}</p>` : '')
    + `<button type="button" class="planagain" data-plan="again">${tr('다시 만들기')}</button>`;
}
export function errorHTML(code) {
  const btn = (act, label) => `<button type="button" class="${act === 'list' ? 'planagain' : 'plango'}" data-plan="${act}">${label}</button>`;
  if (code === 'login') return note(tr('로그인이 만료됐어요. 다시 로그인해 주세요.')) + btn('login', tr('다시 로그인하기'));
  if (code === 'calc') return note(tr('기한을 계산하지 못했어요. 제품 목록에서 만료일을 확인해 주세요.')) + btn('list', tr('제품 목록 보기'));
  if (code === 'timeout') return note(tr('시간이 오래 걸려 멈췄어요. 잠시 뒤 다시 시도해 주세요.')) + btn('run', tr('다시 시도'));
  return note(tr('제품을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.')) + btn('run', tr('다시 시도'));
}
const STEPS = ['products', 'expiry', 'pick'];
function stepsHTML(now, count, condition) {
  const label = { products: count == null ? tr('제품 확인 중') : T`제품 ${count}개 확인했어요`, expiry: now === 'pick' ? tr('기한 계산했어요') : tr('기한 계산 중'), pick: condition ? tr('조건에 맞는 제품 고르는 중') : tr('추천 이유 쓰는 중') };
  const at = STEPS.indexOf(now);
  return STEPS.map((s, i) => `<li class="${i < at ? 'ok' : i === at ? 'now' : ''}"><i aria-hidden="true">${i < at ? '✓' : ''}</i>${label[s]}</li>`).join('');
}

// ---------- 카드 움직임 ----------
// act: { add, login, edit(id) } — 다른 화면으로 가는 일은 app.js가 해요
export function initPlan(act) {
  const box = document.getElementById('plan');
  let condition = '', running = null, sig = null, shown = false; // shown: 결과나 오류가 보이는 중
  const head = () => `<div class="planhead"><h2 id="planTitle" tabindex="-1">${tr('이번 주 사용 계획')}</h2><button type="button" class="planx" data-plan="close">${tr('닫기')}</button></div>`;
  const form = (busy) => `<form id="planForm"><input id="planCond" type="text" maxlength="${MAX}" autocomplete="off" enterkeyhint="go" aria-label="${tr('원하는 조건 (선택)')}" placeholder="${tr('원하는 조건 (선택) 예: 기초 제품만')}" value="${esc(condition)}"${busy ? ' disabled' : ''}>
    ${busy ? `<ul id="planSteps" class="plansteps" role="status">${stepsHTML('products', null, condition)}</ul>` : ''}
    <button type="submit" class="plango"${busy ? ' disabled' : ''}>${busy ? tr('계획 만드는 중…') : tr('이번 주 사용 계획 만들기')}</button>
    <p class="planfine">${tr('입력한 조건과 제품 정보는 Google Gemini로 전송돼요.')}</p></form>`;
  const showForm = () => { shown = false; box.innerHTML = form(false); };
  const showResult = (html) => { shown = true; box.innerHTML = head() + html; document.getElementById('planTitle').focus({ preventScroll: true }); };

  async function run() {
    if (running) return; // 두 번 누르기 방지
    const job = running = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; job.abort(); }, TIMEOUT_MS);
    shown = false; box.innerHTML = form(true);
    let html;
    try {
      let count = null;
      const plan = await requestPlan(condition, (m) => {
        if (running !== job) return;
        count = m.count ?? count;
        document.getElementById('planSteps').innerHTML = stepsHTML(m.step, count, condition);
      }, job.signal);
      html = planHTML(plan, condition);
    } catch (e) {
      const code = timedOut || e === 'limit' ? 'timeout' : typeof e === 'string' ? e : 'load';
      if (running === job) logApiError('plan', timedOut ? 'timeout' : typeof e === 'string' ? 'unknown' : e);
      html = errorHTML(code);
    } finally { clearTimeout(timer); }
    if (running !== job) return; // 그사이 로그아웃했거나 제품이 바뀌었어요
    running = null;
    showResult(html);
  }
  function reset() { running?.abort(); running = null; condition = ''; showForm(); }

  box.addEventListener('submit', (e) => { e.preventDefault(); condition = document.getElementById('planCond').value.trim(); run(); });
  box.addEventListener('click', (e) => {
    const edit = e.target.closest('[data-plan-edit]'), b = e.target.closest('[data-plan]');
    if (edit) return act.edit(edit.dataset.planEdit);
    const what = b?.dataset.plan;
    if (what === 'close') reset();
    else if (what === 'again') { showForm(); document.getElementById('planCond').focus(); }
    else if (what === 'run') run();
    else if (what === 'list') document.getElementById('listTitle').scrollIntoView({ behavior: 'smooth' });
    else if (what) act[what]();
  });
  showForm();

  // 홈을 다시 그릴 때마다 불러요. 제품이나 날짜가 바뀌면 옛 계획을 치워요
  return {
    update({ products, today, loggedIn }) {
      box.hidden = !loggedIn;
      const next = loggedIn ? JSON.stringify([today, ...products.map((p) => [p.id, p.product_name, p.category, p.computed_expiry, p.basis_state]).sort()]) : null;
      if (sig !== null && next !== sig && (shown || running)) reset();
      if (!loggedIn) reset();
      sig = next;
    },
  };
}
