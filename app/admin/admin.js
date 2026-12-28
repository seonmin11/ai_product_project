// 관리자 대시보드(/admin). 화면은 누구나 열 수 있지만 로그는 DB 함수가 관리자인지 확인한 뒤에만 보내요.
// 그래서 여기의 확인은 안내 문구용이고, 실제 차단은 supabase/migrations/20261228010000_admin_dashboard.sql이 해요.
import { connectSupabase, signInWithGoogle, isGuest, supabase } from '/js/supabase.js';

const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...kids); // 글자로만 넣어서 로그 값이 HTML로 실행되지 않아요
  return n;
};
const num = (n) => Number(n).toLocaleString('ko-KR');
const ms = (n) => (n == null ? '-' : `${num(n)}ms`);
const when = (t) => new Date(t).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
const shortDay = (d) => { const [, m, day] = d.split('-').map(Number); return `${m}/${day}`; };
const ACTOR = { visitor: '로그인 전', guest: '비로그인 이용', member: 'Google 로그인' };

// ---- 들어오기 전 안내 ----
function gate(title, text = '', button = null, onclick = null) {
  $('dash').hidden = true; $('updated').hidden = true; $('gate').hidden = false;
  $('gateTitle').textContent = title; $('gateText').textContent = text;
  $('gateBtn').hidden = !button; $('gateBtn').disabled = false;
  $('gateBtn').textContent = button || ''; $('gateBtn').onclick = onclick;
}
const denied = () => gate('접근 권한이 없어요', '관리자로 등록된 Google 계정만 볼 수 있어요. 다른 계정을 쓰려면 앱의 설정에서 로그아웃한 뒤 다시 로그인해 주세요.');
const askLogin = () => gate('관리자 로그인이 필요해요', '관리자로 등록된 Google 계정으로 로그인해 주세요. 로그인한 뒤 앱 첫 화면이 나오면 주소 끝에 /admin을 붙여 다시 열어 주세요.', 'Google로 로그인', async () => {
  $('gateBtn').disabled = true;
  try { await signInWithGoogle(); } catch (e) { gate('로그인하지 못했어요', e.message, '다시 시도', start); }
});

async function start() {
  gate('확인하는 중…');
  try {
    const session = await connectSupabase();
    if (!session) return askLogin();
    if (isGuest(session)) return denied();
    const { data, error } = await supabase.rpc('is_admin');
    if (error) throw error;
    if (data !== true) return denied();
  } catch (e) { return gate('연결하지 못했어요', e.message || '잠시 뒤 다시 시도해 주세요', '다시 시도', start); }
  $('gate').hidden = true; $('dash').hidden = false;
  load();
}

// ---- 불러오기 ----
let turn = 0; // 기간을 빠르게 바꿔도 마지막 요청의 결과만 보여 줘요
async function load() {
  const mine = ++turn;
  $('content').classList.add('loading'); $('refresh').disabled = true;
  const [sum, logs] = await Promise.all([
    supabase.rpc('admin_dashboard_summary', { p_days: Number($('days').value) }),
    supabase.rpc('admin_recent_logs', { p_limit: 50, p_level: $('level').value || null, p_hide_page_views: $('hideViews').checked }),
  ]);
  if (mine !== turn) return;
  $('content').classList.remove('loading'); $('refresh').disabled = false;
  const error = sum.error || logs.error;
  if (error?.code === '42501') return denied();
  $('error').hidden = !error;
  if (error) { $('error').textContent = `불러오지 못했어요. 아래 숫자는 마지막으로 불러온 값이에요. (${error.message})`; return; }
  $('updated').hidden = false; $('updated').textContent = `${when(sum.data.generated_at)} 기준`;
  renderCards(sum.data); renderRecognition(sum.data.recognition); renderDaily(sum.data.daily); renderErrors(sum.data); renderLogs(logs.data);
}

// ---- 그리기 ----
function renderCards(d) {
  const guests = d.daily.reduce((s, x) => s + x.login_guest, 0);
  const card = (title, value, note) => el('article', { class: 'card' }, el('h2', {}, title), el('strong', {}, value), el('p', { class: 'fine' }, note));
  $('cards').replaceChildren(
    card('최근 24시간 오류', `${num(d.errors_24h.count)}건`, `최근 ${d.days}일 ${num(d.errors_period.count)}건`),
    card('오늘 비로그인 시작', `${num(d.guest_today)}건`, `최근 ${d.days}일 ${num(guests)}건`),
    card('제품 등록', `${num(d.product_create.count)}건`, `최근 ${d.days}일`),
    card('평균 저장 시간', ms(d.product_create.avg_duration_ms), `최근 ${d.days}일 제품 등록 기준`),
  );
}

function renderRecognition(r) {
  const rows = [['인식 성공', r.success], ['화장품 아님', r.not_cosmetic], ['인식 오류', r.error]];
  const max = Math.max(1, ...rows.map(([, n]) => n));
  $('recognition').replaceChildren(el('dl', { class: 'bars' }, ...rows.map(([name, n]) => {
    const bar = el('i'); bar.style.width = `${(n / max) * 100}%`;
    return el('div', {}, el('dt', {}, el('span', {}, name), el('b', {}, `${num(n)}건`)), el('dd', { 'aria-hidden': 'true' }, bar));
  })));
}

// 세로축은 정수 눈금만 써요 (건수라서 0.5건은 없어요)
function axisStep(max) {
  for (let p = 1; ; p *= 10) for (const s of [1, 2, 5]) if (max / (s * p) <= 4) return s * p;
}
let days = [];
function renderDaily(list) {
  days = list;
  drawDaily();
  $('dailyRows').replaceChildren(...[...list].reverse().map((d) => el('tr', {}, el('td', {}, d.date), el('td', { class: 'num' }, num(d.product_create)), el('td', { class: 'num' }, ms(d.avg_duration_ms)), el('td', { class: 'num' }, num(d.login_guest)))));
}
function drawDaily() {
  const box = $('daily'), W = box.clientWidth, H = 220;
  if (!W || !days.length) return;
  const L = 34, R = 14, T = 12, B = 28;
  const svg = (tag, attrs, text) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (text != null) n.textContent = text; return n; };
  const max = Math.max(...days.map((d) => d.product_create)), step = axisStep(max), top = Math.max(step, Math.ceil(max / step) * step);
  const x = (i) => L + (days.length > 1 ? (i / (days.length - 1)) * (W - L - R) : 0);
  const y = (n) => T + (1 - n / top) * (H - T - B);
  const total = days.reduce((s, d) => s + d.product_create, 0);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', tabindex: '0', 'aria-label': `일별 제품 등록 건수. ${days[0].date}부터 ${days.at(-1).date}까지 모두 ${total}건. 좌우 화살표로 날짜별 값을 볼 수 있어요` });
  for (let v = 0; v <= top; v += step) root.append(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: v ? '#ececf0' : '#c9c9cf' }), svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, num(v)));
  const every = Math.ceil(days.length / Math.max(2, Math.floor((W - L - R) / 56)));
  days.forEach((d, i) => { if ((days.length - 1 - i) % every === 0) root.append(svg('text', { x: x(i), y: H - 8, 'text-anchor': i === days.length - 1 ? 'end' : 'middle' }, shortDay(d.date))); });
  root.append(svg('polyline', { points: days.map((d, i) => `${x(i)},${y(d.product_create)}`).join(' '), fill: 'none', stroke: '#a840d6', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  const guide = svg('line', { y1: T, y2: H - B, stroke: '#9a9aa2', visibility: 'hidden' });
  const dot = svg('circle', { r: 5, fill: '#a840d6', stroke: '#fff', 'stroke-width': 2, visibility: 'hidden' });
  root.append(guide, dot);
  const tip = el('div', { class: 'tip', hidden: '' });
  let at = days.length - 1;
  const show = (i) => {
    at = Math.min(days.length - 1, Math.max(0, i));
    const d = days[at];
    guide.setAttribute('x1', x(at)); guide.setAttribute('x2', x(at)); guide.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', x(at)); dot.setAttribute('cy', y(d.product_create)); dot.setAttribute('visibility', 'visible');
    tip.replaceChildren(el('div', {}, d.date), el('b', {}, `등록 ${num(d.product_create)}건`), el('div', {}, `평균 저장 ${ms(d.avg_duration_ms)}`));
    tip.hidden = false;
    tip.style.left = `${Math.max(0, Math.min(W - tip.offsetWidth, x(at) > W / 2 ? x(at) - tip.offsetWidth - 10 : x(at) + 10))}px`;
  };
  const hide = () => { tip.hidden = true; guide.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); };
  const move = (e) => show(Math.round(((e.clientX - root.getBoundingClientRect().left - L) / (W - L - R)) * (days.length - 1)));
  root.addEventListener('pointermove', move); root.addEventListener('pointerdown', move);
  root.addEventListener('pointerleave', hide); root.addEventListener('blur', hide);
  root.addEventListener('keydown', (e) => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k) { e.preventDefault(); show(tip.hidden ? at : at + k); } });
  box.replaceChildren(root, tip);
}
let lastW = 0;
new ResizeObserver(() => { const w = $('daily').clientWidth; if (w !== lastW) { lastW = w; drawDaily(); } }).observe($('daily'));

const emptyRow = (cols, text) => el('tr', {}, el('td', { class: 'empty', colspan: cols }, text));
function renderErrors(d) {
  const recent = new Map(d.errors_24h.by_code.map((c) => [c.error_code, c]));
  const period = new Map(d.errors_period.by_code.map((c) => [c.error_code, c]));
  // 7일을 골라도 24시간 안의 오류는 항상 기간 안에 들어 있어요
  const rows = [...period.values()].map((c) => el('tr', {}, el('td', {}, c.error_code), el('td', { class: 'num' }, num(recent.get(c.error_code)?.count ?? 0)), el('td', { class: 'num' }, num(c.count)), el('td', {}, when(c.last_at))));
  $('errorRows').replaceChildren(...(rows.length ? rows : [emptyRow(4, '이 기간에는 오류가 없어요')]));
}
function renderLogs(list) {
  $('logCount').textContent = `지금 ${num(list.length)}건`;
  $('logRows').replaceChildren(...(list.length ? list.map((g) => el('tr', {},
    el('td', {}, when(g.occurred_at)), el('td', {}, g.event_name), el('td', { class: `lv-${g.level}` }, g.level), el('td', {}, g.page),
    el('td', {}, [g.error_code, g.source_loc].filter(Boolean).join(' · ') || '-'), el('td', { class: 'num' }, ms(g.duration_ms)), el('td', {}, ACTOR[g.actor_type] || g.actor_type))) : [emptyRow(7, '조건에 맞는 로그가 없어요')]));
}

for (const id of ['days', 'level', 'hideViews']) $(id).onchange = load;
$('refresh').onclick = load;
start();
