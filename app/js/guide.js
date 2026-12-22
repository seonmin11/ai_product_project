// 로그인·등록 없이 보는 사용기한 가이드 (종류별 사용기간 / 변질 확인법)
import { GUIDE_TYPES, LABEL_STAT, SPOIL_SIGNS, SPOIL_SOURCES, BACTERIA_STUDY, KEEP_TIPS } from './guide-data.js';
import { addMonths, isDate, statusOf, getDefaultPao } from './expiry.js';

const $ = (id) => document.getElementById(id);
const link = (s) => `<a href="${s.url}" target="_blank" rel="noopener">${s.org}</a>`;
const korDate = (s) => { const [y, m, d] = s.split('-').map(Number); return `${y}년 ${m}월 ${d}일`; };

// 계산에 쓰는 개월 수: 로그인해서 DB 값을 불러왔으면 그 값을 써서 등록 화면과 결과가 같아요
export const guideMonths = (type) => getDefaultPao(type.category) ?? type.months;

export const typeChips = (selected) => GUIDE_TYPES.map((t) =>
  `<button type="button" class="gchip" data-type="${t.category}" aria-pressed="${t.category === selected}">${t.category}</button>`).join('');

let current = GUIDE_TYPES[0];
let opened = '';
let getToday = () => '';
let onRegister = () => {};

export function initGuide(opts) {
  getToday = opts.today;
  onRegister = opts.onRegister;
  $('guideTypes').onclick = (e) => { const b = e.target.closest('[data-type]'); if (b) selectType(b.dataset.type); };
  for (const b of document.querySelectorAll('[data-gtab]')) b.onclick = () => showTab(b.dataset.gtab);
  $('gOpened').oninput = () => setOpened($('gOpened').value);
  $('gAgo').onclick = (e) => { const b = e.target.closest('[data-ago]'); if (b) setOpened(addMonths(getToday(), -Number(b.dataset.ago))); };
  $('gRegister').onclick = () => onRegister({ category: current.category, opened_date: validOpened() ? opened : null, pao_months: guideMonths(current) });
  $('signs').innerHTML = SPOIL_SIGNS.map((s, i) => `<label class="sign"><input type="checkbox" id="sign${i}"><span><b>${s.title}</b><small>${s.desc}</small>${s.note ? `<small class="signnote">${s.note}</small>` : ''}</span></label>`).join('');
  $('signs').onchange = renderVerdict;
  $('keepTips').innerHTML = KEEP_TIPS.map((t) => `<li>${t}</li>`).join('');
  $('spoilSrc').innerHTML = `출처: ${SPOIL_SOURCES.map(link).join(', ')}`;
  $('studySrc').innerHTML = `출처: ${link(BACTERIA_STUDY)}`;
  $('labelStat').innerHTML = `Open Beauty Facts에서 기간이 표시된 제품 ${LABEL_STAT.total.toLocaleString()}개(주로 해외 제품)를 보면 12개월 표시가 ${Math.round(LABEL_STAT.twelve / LABEL_STAT.total * 100)}%로 가장 많았어요. <a href="${LABEL_STAT.url}" target="_blank" rel="noopener">Open Beauty Facts</a> (ODbL)`;
}

// 가이드를 열 때마다 처음 상태로 맞춰요. type: 고른 종류, tab: 'period' | 'spoil'
export function openGuide({ type, tab = 'period' } = {}) {
  opened = '';
  $('gOpened').value = ''; $('gOpened').max = getToday();
  for (const c of $('signs').querySelectorAll('input')) c.checked = false;
  renderVerdict();
  selectType(type || current.category);
  showTab(tab);
}

function showTab(tab) {
  for (const b of document.querySelectorAll('[data-gtab]')) b.setAttribute('aria-pressed', String(b.dataset.gtab === tab));
  $('gPeriod').hidden = tab !== 'period';
  $('gSpoil').hidden = tab !== 'spoil';
  window.scrollTo(0, 0);
}

function selectType(category) {
  current = GUIDE_TYPES.find((t) => t.category === category) || GUIDE_TYPES[0];
  $('guideTypes').innerHTML = typeChips(current.category);
  $('gName').textContent = `${current.category}, 개봉 후`;
  $('gPeriodText').textContent = current.period;
  $('gNote').textContent = current.note;
  $('gEvCount').textContent = `근거 자료 ${current.evidence.length}건 보기`;
  $('gEvidence').innerHTML = current.evidence.map((e) => `<li><b>${e.value}</b> <span>${e.type}</span><br>${link(e)}</li>`).join('');
  renderCalc();
}

function setOpened(v) { opened = v; $('gOpened').value = v; renderCalc(); }
const validOpened = () => isDate(opened) && opened <= getToday();

function renderCalc() {
  const box = $('gResult');
  const m = guideMonths(current);
  if (!opened) { box.innerHTML = '<span class="fine">개봉한 날을 고르면 언제까지 쓸 수 있는지 알려 드려요.</span>'; return; }
  if (!validOpened()) { box.innerHTML = '<span class="err">오늘이나 그 이전 날짜를 골라 주세요.</span>'; return; }
  const end = addMonths(opened, m);
  const s = statusOf(end, getToday());
  box.innerHTML = s.status === 'expired'
    ? `<b>${korDate(end)}에 기한이 지났어요</b><br><span class="fine">이제 쓰지 않는 것이 좋아요. 앱에서 쓰는 기본값인 ${m}개월 기준이에요.</span>`
    : `<b>${korDate(end)}까지 쓰세요</b><br><span class="fine">${s.days ? `${s.days}일 남았어요` : '오늘이 마지막 날이에요'}. 앱에서 쓰는 기본값인 ${m}개월 기준이에요.</span>`;
}

function renderVerdict() {
  const n = $('signs').querySelectorAll('input:checked').length;
  $('verdict').className = 'verdict' + (n ? ' stop' : '');
  $('verdict').innerHTML = n
    ? '<b>사용을 멈추고 버리는 것이 좋아요</b><br>기한이 남아 있어도 마찬가지예요. 피부가 붉거나 가려우면 의사 등 전문가와 상담하세요.'
    : '<b>해당하는 것이 없어도 기한은 꼭 확인하세요</b><br>겉모습만으로는 안전한지 알 수 없어요.';
}
