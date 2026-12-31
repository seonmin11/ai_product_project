// 홈 화면의 "화장대 관리 Agent" (서버: api/plan.js, 승인한 일 실행: js/agent.js)
// 요청과 제안은 이 화면에만 잠깐 있고 저장하지 않아요.
import { supabase } from './supabase.js';
import { logApiError } from './logger.js';
import { localToday } from './expiry.js';
import { sameProduct } from './agent.js';
import { fullName } from './brands.js';
import { tr, T, trBasis, isEn, lang, monthName } from './i18n.js';

const TIMEOUT_MS = 29000; // 서버 제한(25초)보다 조금 길게
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MAX = 200;

// ---------- 서버 호출: 진행 상태(step)를 받을 때마다 알려 주고, 마지막에 제안을 돌려줘요 ----------
async function askAgent(request, onStep, signal) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw 'login';
  const r = await fetch('/api/plan', {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ request, lang }),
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
      if (m.result) return m.result;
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
const needText = (need) => need === 'unopened' ? tr('개봉하면 개봉일을 입력해 주세요.')
  : need === 'open_date' ? tr('개봉했다면 개봉일이 필요해요.')
  : need === 'failed' ? tr('만료일을 계산하지 못했어요. 입력한 내용을 확인해 주세요.')
  : tr('사용기한이나 개봉 후 사용기간이 필요해요.');
const needRow = (p) => `<li><span><strong>${nameOf(p)}</strong><span>${needText(p.need)}${p.need === 'unopened' ? '' : ` <button type="button" class="link" data-plan-edit="${esc(p.id)}" aria-label="${T`${nameOf(p)} 정보 입력하기`}">${tr('입력하기')}</button>`}</span></span></li>`;
const section = (title, rows, cls = '') => (rows.length ? `<h3>${title}</h3><ul class="planlist${cls}">${rows.join('')}</ul>` : '');

const fine = (ai) => (ai ? `<p class="planfine">${tr('AI가 만든 답변이며 틀릴 수 있습니다.')} ${tr('날짜는 앱이 계산했어요.')}</p>` : '');
const btn = (act, label, cls = 'planagain', off = false) => `<button type="button" class="${cls}" data-plan="${act}"${off ? ' disabled' : ''}>${label}</button>`;
const again = () => btn('again', tr('다른 요청하기'));

function planHTML(plan) {
  const { picks, expired, missing } = plan;
  const notes = [];
  if (!picks.length && plan.range === 'some') notes.push(tr('요청에 맞는 제품이 없어요. 요청을 바꿔 다시 적어 보세요.'));
  else if (!picks.length && !missing.length) notes.push(tr('쓸 수 있는 제품이 없어요. 만료된 제품은 사용을 멈춰 주세요.'));
  else if (!picks.length) notes.push(tr('만료일을 아는 제품 중에는 쓸 수 있는 것이 없어요. 아래 정보를 입력하면 계획에 넣을 수 있어요.'));
  else {
    if (!plan.ai) notes.push(tr('AI가 응답하지 않아 앱이 계산한 결과만 보여 드려요.'));
    if (!plan.urgent) notes.push(plan.range === 'some' ? tr('요청에 맞는 제품 중 7일 안에 만료되는 것은 없어요. 급하지 않으니 만료일이 가까운 순서로 쓰세요.') : tr('7일 안에 만료되는 제품이 없어요. 급하지 않으니 만료일이 가까운 순서로 쓰세요.'));
  }
  return notes.map(note).join('')
    + section(tr('먼저 쓸 제품'), picks.map((p) => useRow(p, plan.ai)))
    + section(tr('정보가 부족한 제품'), missing.map(needRow), ' wide')
    + (expired.length ? note(T`만료된 제품이 ${expired.length}개 있어요. 사용을 멈춰 주세요.`) + btn('clean', tr('만료된 제품 정리하기'), 'plango') : '')
    + fine(plan.ai) + again();
}
function tellHTML(reason) {
  if (reason === 'new_product') return note(tr('처음 등록하는 제품은 용기 사진이나 직접 입력으로 등록해 주세요.')) + btn('add', tr('제품 등록하기'), 'plango') + again();
  if (reason === 'unsupported') return note(tr('화장품 목록을 정리하고 먼저 쓸 제품을 고르는 일만 도울 수 있어요.')) + again();
  return note(tr('요청을 이해하지 못했어요. "만료된 거 정리해 줘"처럼 적어 주세요.')) + again();
}
function errorHTML(code) {
  if (code === 'login') return note(tr('로그인이 만료됐어요. 다시 로그인해 주세요.')) + btn('login', tr('다시 로그인하기'), 'plango');
  if (code === 'calc') return note(tr('기한을 계산하지 못했어요. 제품 목록에서 만료일을 확인해 주세요.')) + btn('list', tr('제품 목록 보기'));
  const msg = code === 'timeout' ? tr('시간이 오래 걸려 멈췄어요. 잠시 뒤 다시 시도해 주세요.')
    : code === 'ai' ? tr('AI가 지금 답하지 못했어요. 잠시 뒤 다시 시도해 주세요. 제품은 바뀌지 않았어요.')
    : tr('제품을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.');
  return note(msg) + btn('run', tr('다시 시도'), 'plango') + again();
}
const STEPS = ['understand', 'products', 'propose'];
function stepsHTML(now, count) {
  const at = STEPS.indexOf(now);
  const label = [at > 0 ? tr('요청을 읽고 할 일을 골랐어요') : tr('요청을 읽고 할 일을 고르는 중'), at > 1 ? T`제품 ${count}개와 만료일을 확인했어요` : tr('제품과 만료일 확인'), tr('제안 만드는 중')];
  return STEPS.map((_, i) => `<li class="${i < at ? 'ok' : i === at ? 'now' : ''}"><i aria-hidden="true">${i < at ? '✓' : ''}</i>${label[i]}</li>`).join('');
}

// ---------- 제안: 뺄 것은 체크를 풀고 승인해요 ----------
// act: { id, action, expiry, days, on, when: null | 'today' | 'unopened' | 'date', date, newId, p: 지금 제품 }
const openedOf = (a) => (a.when === 'today' ? localToday() : a.when === 'date' ? a.date : null);
const ready = (a) => a.action === 'discard' || a.when === 'today' || a.when === 'unopened' || (a.when === 'date' && !!a.date);
const titleOf = (a) => esc(fullName(a.p));
const dateLine = (a) => a.days == null ? tr('만료일을 계산할 수 없는 제품이에요')
  : a.days < 0 ? T`${shortDate(a.expiry)}에 만료, ${-a.days}일 지났어요`
  : `<span class="notyet">${T`아직 만료되지 않았어요. ${shortDate(a.expiry)}까지`}</span>`;
function actHTML(a, i) {
  if (a.action === 'edit' || a.blocked) {
    return `<div class="act plain"><span><span class="do">${a.blocked ? tr('새로 등록하기') : tr('수정하기')}</span><strong>${titleOf(a)}</strong><small>${a.blocked ? tr('사용기간을 알 수 없어 직접 입력해야 해요.') : tr('고칠 내용은 제품 화면에서 직접 입력해 주세요.')}</small>
      <button type="button" class="link" data-plan-${a.blocked ? 'rebuy' : 'edit'}="${esc(a.id)}">${tr('제품 화면 열기')}</button></span></div>`;
  }
  const replace = a.action === 'replace';
  const pick = (w, label) => `<button type="button" data-when="${w}" data-i="${i}" aria-pressed="${a.when === w}">${label}</button>`;
  return `<div class="act${a.on ? '' : ' off'}"><label><input type="checkbox" data-i="${i}"${a.on ? ' checked' : ''}><span><span class="do">${replace ? tr('새로 등록하고 이전 제품 버리기') : tr('버리기')}</span><strong>${titleOf(a)}</strong><small>${dateLine(a)}</small></span></label>${replace && a.on ? `
    <div class="when" role="group" aria-label="${tr('새 제품은 언제 열었나요?')}"><p>${tr('새 제품은 언제 열었나요?')}</p><div>${pick('today', tr('오늘'))}${pick('unopened', tr('안 열었어요'))}${pick('date', tr('다른 날짜'))}</div>
    ${a.when === 'date' ? `<input type="date" data-date="${i}" min="2000-01-01" max="${localToday()}" value="${a.date || ''}" aria-label="${tr('개봉일')}">` : ''}
    <small>${T`같은 제품 정보로 등록해요. 개봉 후 ${a.pao}개월`} · ${tr('용기에 사용기한이 있으면 등록한 뒤 넣어 주세요.')}</small></div>` : ''}</div>`;
}
function proposalHTML(s) {
  const doable = s.acts.filter((a) => a.action !== 'edit' && !a.blocked), on = doable.filter((a) => a.on);
  if (!s.acts.length) return note(s.scope === 'expired' ? tr('정리할 만료된 제품이 없어요.') : tr('요청에 맞는 제품을 찾지 못했어요. 제품 이름을 확인해 주세요.')) + again();
  const wait = on.some((a) => !ready(a));
  return (s.ai === false ? note(tr('AI가 응답하지 않아 앱이 계산한 결과만 보여 드려요.')) : '')
    + `<h3>${tr('이렇게 정리할까요?')}</h3>`
    + (doable.length ? `<p class="planlead">${tr('뺄 것은 체크를 풀어 주세요. 승인하기 전에는 아무것도 바뀌지 않아요.')}</p>` : '')
    + `<div class="acts">${s.acts.map(actHTML).join('')}</div>`
    + (doable.length ? btn('approve', !on.length ? tr('실행할 것을 골라 주세요') : wait ? tr('새 제품을 언제 열었는지 골라 주세요') : T`${on.length}개 승인하고 실행하기`, 'plango main', !on.length || wait) : '')
    + btn('close', tr('취소')) + fine(s.ai);
}

// ---------- 실행 결과 ----------
function doneHTML(s) {
  const acts = s.acts.filter((a) => a.action !== 'edit' && !a.blocked);
  const count = acts.filter((a) => a.state === 'done').length, bad = acts.filter((a) => ['fail', 'half'].includes(a.state));
  const text = (a) => {
    const re = a.action === 'replace';
    if (a.state === 'undone') return tr('실행하기 전으로 되돌렸어요.');
    if (a.state === 'done') return re ? tr('새 제품을 등록하고 이전 제품은 휴지통으로 옮긴 것을 확인했어요.') : tr('휴지통으로 옮긴 것을 확인했어요. 30일 동안 되돌릴 수 있어요.');
    if (a.state === 'unsure') return tr('실행했지만 결과를 확인하지 못했어요. 제품 목록을 확인해 주세요.');
    if (a.state === 'half') return tr('새 제품은 등록했지만 이전 제품을 휴지통으로 옮기지 못했어요.');
    if (a.state === 'fail') return tr('실행하지 못해서 그대로 있어요.');
    return tr('체크를 풀어서 그대로 두었어요.');
  };
  const icon = { done: ['ok', '✓'], undone: ['ok', '✓'], unsure: ['bad', '!'], half: ['bad', '!'], fail: ['bad', '!'] };
  const undoable = acts.some((a) => ['done', 'unsure'].includes(a.state));
  const undone = acts.some((a) => a.state === 'undone');
  return `<h3>${undone ? tr('되돌렸어요') : count ? T`${count}개를 정리했어요` : tr('정리하지 못한 제품이 있어요')}</h3>`
    + (s.undoError ? note(tr('되돌리지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.')) : '')
    + `<ul class="planresult">${acts.map((a) => { const [c, m] = icon[a.state] || ['', '–']; return `<li class="${c}"><i aria-hidden="true">${m}</i><span><strong>${titleOf(a)}</strong><small>${text(a)}</small></span></li>`; }).join('')}</ul>`
    + (bad.length ? btn('retry', tr('실패한 것 다시 시도'), 'plango') : '')
    + `<div class="plantwo">${undoable ? btn('undo', tr('되돌리기')) : ''}${again()}</div>`;
}

// ---------- 카드 움직임 ----------
// act: { add, login, edit(id), rebuy(id), find(id), newId(), run(jobs), undo({ restore, remove }) } — 저장과 화면 이동은 app.js가 해요
export function initPlan(act) {
  const box = document.getElementById('plan');
  let request = '', running = null, sig = null, shown = false; // shown: 제안이나 오류가 보이는 중
  let state = null;   // 지금 보여 주는 제안과 실행 결과
  let acting = false; // 승인한 일을 실행하는 중 (제품이 바뀌어도 카드를 닫지 않아요)
  const title = `<h2 id="planTitle" tabindex="-1">${tr('화장대 관리 Agent')}</h2>`;
  const head = (label = tr('닫기'), what = 'close') => `<div class="planhead">${title}${label ? `<button type="button" class="planx" data-plan="${what}">${label}</button>` : ''}</div>${request ? `<p class="planreq">${esc(request)}</p>` : ''}`;
  const EXAMPLES = [tr('만료된 거 정리해 줘'), tr('이번 주에 뭐부터 써야 해?')];
  const showForm = () => {
    shown = false; state = null;
    box.innerHTML = `${title}<p class="planlead">${tr('할 일을 적으면 확인하고 제안해요. 실행은 승인한 뒤에만 해요.')}</p>
    <form id="planForm"><textarea id="planText" rows="2" maxlength="${MAX}" enterkeyhint="send" aria-label="${tr('Agent에게 할 요청')}" placeholder="${tr('예: 마스카라는 새로 샀고 립스틱은 버려 줘')}">${esc(request)}</textarea>
    <div class="planchips">${EXAMPLES.map((s) => `<button type="button" data-example="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    <button type="submit" class="plango">${tr('요청하기')}</button>
    <p class="planfine">${tr('요청과 제품 정보는 Google Gemini로 전송돼요.')}</p></form>`;
  };
  const focusTitle = () => { document.getElementById('planTitle').focus({ preventScroll: true }); if (box.getBoundingClientRect().top < 0) box.scrollIntoView({ block: 'start' }); };
  const showResult = (html) => { shown = true; box.innerHTML = head() + html; focusTitle(); };
  const showProposal = (focus) => { box.innerHTML = head() + proposalHTML(state); shown = true; if (focus) box.querySelector(focus)?.focus({ preventScroll: true }); else focusTitle(); };
  function propose({ actions, scope, ai }) {
    const acts = actions.map((a) => {
      const p = act.find(a.id);
      if (!p) return null;
      const next = a.action === 'replace' ? sameProduct(p, null, null) : null;
      return { ...a, p, on: true, when: a.opened || null, date: '', newId: next && act.newId(), pao: next?.pao_months, blocked: next?.basis_state === 'need_input' };
    }).filter(Boolean);
    state = { acts, scope, ai };
    showProposal();
  }

  async function run() {
    if (running || acting || !request) return; // 두 번 누르기 방지
    const job = running = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; job.abort(); }, TIMEOUT_MS);
    shown = false; state = null;
    box.innerHTML = head(tr('멈추기'), 'stop') + `<ul id="planSteps" class="plansteps" role="status">${stepsHTML('understand')}</ul><button type="button" class="plango" disabled>${tr('확인하는 중…')}</button>`;
    focusTitle();
    let result, code;
    try {
      result = await askAgent(request, (m) => {
        if (running === job) document.getElementById('planSteps').innerHTML = stepsHTML(m.step, m.count);
      }, job.signal);
    } catch (e) {
      code = timedOut || e === 'limit' ? 'timeout' : typeof e === 'string' ? e : 'load';
      if (running === job) logApiError('plan', timedOut ? 'timeout' : typeof e === 'string' ? 'unknown' : e);
    } finally { clearTimeout(timer); }
    if (running !== job) return; // 그사이 멈췄거나 로그아웃했거나 제품이 바뀌었어요
    running = null;
    if (code) return showResult(errorHTML(code));
    if (result.type === 'actions') return propose(result);
    if (result.type === 'plan') { state = { plan: result }; return showResult(planHTML(result)); }
    if (result.type === 'tell') return showResult(tellHTML(result.reason));
    showResult(note(tr('등록한 제품이 없어요. 먼저 제품을 등록해 주세요.')) + btn('add', tr('제품 등록하기'), 'plango'));
  }

  // 실행하는 동안에는 다른 버튼을 없애서 두 번 실행되지 않게 해요
  async function during(label, work) {
    if (acting) return;
    acting = true;
    const mine = state;
    box.innerHTML = head('') + `<ul class="plansteps" role="status"><li class="now"><i aria-hidden="true"></i>${label}</li></ul>`;
    try { await work(mine); } finally { acting = false; }
    if (state !== mine) return; // 그사이 로그아웃했어요
    showResult(doneHTML(mine));
  }
  const perform = (pick) => during(tr('승인한 일을 실행하고 확인하는 중'), async (s) => {
    const todo = s.acts.filter(pick);
    const jobs = todo.map((a) => (a.action === 'replace' ? { id: a.id, item: sameProduct(a.p, openedOf(a), a.newId) } : { id: a.id }));
    const states = await act.run(jobs);
    for (const a of todo) a.state = states[a.id];
  });
  const undo = () => during(tr('되돌리는 중'), async (s) => {
    const back = s.acts.filter((a) => ['done', 'unsure'].includes(a.state));
    s.undoError = false;
    try {
      await act.undo({ restore: back.map((a) => a.id), remove: back.filter((a) => a.action === 'replace').map((a) => a.newId) });
      for (const a of back) a.state = 'undone';
    } catch { s.undoError = true; }
  });
  function reset(keep = false) { running?.abort(); running = null; if (!keep) request = ''; showForm(); }

  box.addEventListener('submit', (e) => {
    e.preventDefault();
    request = document.getElementById('planText').value.replace(/\s+/g, ' ').trim();
    if (request) run(); else document.getElementById('planText').focus();
  });
  box.addEventListener('keydown', (e) => { // Enter로 보내기. 한글을 조합하는 중이면 보내지 않아요
    if (e.target.id === 'planText' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.target.form.requestSubmit(); }
  });
  box.addEventListener('change', (e) => {
    const { i, date } = e.target.dataset;
    if (e.target.type === 'checkbox') { state.acts[i].on = e.target.checked; showProposal(`input[data-i="${i}"]`); }
    else if (date != null) {
      const v = e.target.value;
      state.acts[date].date = v >= '2000-01-01' && v <= localToday() ? v : '';
      showProposal(`[data-date="${date}"]`);
    }
  });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.planEdit) return act.edit(d.planEdit);
    if (d.planRebuy) return act.rebuy(d.planRebuy);
    if (d.example) { request = d.example; return run(); }
    if (d.when) { state.acts[d.i].when = d.when; return showProposal(`[data-when="${d.when}"][data-i="${d.i}"]`); }
    const what = d.plan;
    if (what === 'close') reset();
    else if (what === 'stop') reset(true);
    else if (what === 'again') { reset(); document.getElementById('planText').focus(); }
    else if (what === 'run') run();
    else if (what === 'clean') propose({ scope: 'expired', actions: state.plan.expired.map((p) => ({ id: p.id, action: 'discard', expiry: p.expiry, days: p.days })) });
    else if (what === 'approve') perform((a) => a.on && a.action !== 'edit' && !a.blocked);
    else if (what === 'retry') perform((a) => ['fail', 'half'].includes(a.state));
    else if (what === 'undo') undo();
    else if (what === 'list') document.getElementById('listTitle').scrollIntoView({ behavior: 'smooth' });
    else if (what) act[what]();
  });
  showForm();

  // 홈을 다시 그릴 때마다 불러요. 제품이나 날짜가 바뀌면 옛 제안을 치워요 (승인한 일을 실행하는 중에는 그대로 둬요)
  return {
    update({ products, today, loggedIn }) {
      box.hidden = !loggedIn;
      const next = loggedIn ? JSON.stringify([today, ...products.map((p) => [p.id, p.brand, p.product_name, p.category, p.computed_expiry, p.basis_state]).sort()]) : null;
      if (!loggedIn) reset();
      else if (!acting && sig !== null && next !== sig && (shown || running)) reset();
      sig = next;
    },
  };
}
