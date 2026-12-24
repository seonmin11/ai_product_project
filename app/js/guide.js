// 로그인·등록 없이 보는 사용기한 가이드 (종류별 사용기간 / 변질 확인법 / 등록하는 법)
import { GUIDE_TYPES, LABEL_STAT, SPOIL_SIGNS, SPOIL_SOURCES, BACTERIA_STUDY, KEEP_TIPS } from './guide-data.js';
import { UNOPENED_MONTHS } from './config.js';
import { addMonths, isDate, statusOf, getDefaultPao } from './expiry.js';
import { tr, T, longDate } from './i18n.js';

const $ = (id) => document.getElementById(id);
const link = (s) => `<a href="${s.url}" target="_blank" rel="noopener">${tr(s.org)}</a>`;

// 계산에 쓰는 개월 수: 로그인해서 DB 값을 불러왔으면 그 값을 써서 등록 화면과 결과가 같아요
export const guideMonths = (type) => getDefaultPao(type.category) ?? type.months;

// 종류별 참고 안내 (계산에는 쓰지 않아요). 개봉 전 36개월은 브랜드 공식 FAQ와 상품정보제공고시에서 가장 흔한 값이에요.
// '기타'는 근거 있는 개봉 후 기간이 없어 숫자를 적지 않아요.
export function shelfNote(category) {
  const type = GUIDE_TYPES.find((t) => t.category === category);
  if (!type) return T`보통 개봉 전 제조일로부터 ${UNOPENED_MONTHS}개월이에요. 개봉 후 기간은 용기 표시를 확인해 주세요.`;
  return T`보통 개봉 전 제조일로부터 ${UNOPENED_MONTHS}개월 · 개봉 후 ${guideMonths(type)}개월. 용기에 적힌 기한이 있으면 그 기한을 따라 주세요.`;
}

export const typeChips = (selected) => GUIDE_TYPES.map((t) =>
  `<button type="button" class="gchip" data-type="${t.category}" aria-pressed="${t.category === selected}">${tr(t.category)}</button>`).join('');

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
  $('gHowAdd').onclick = () => onRegister();
  $('signs').innerHTML = SPOIL_SIGNS.map((s) => `<li class="sign"><b>${tr(s.title)}</b><small>${tr(s.desc)}</small>${s.note ? `<small class="signnote">${tr(s.note)}</small>` : ''}</li>`).join('');
  $('keepTips').innerHTML = KEEP_TIPS.map((t) => `<li>${tr(t)}</li>`).join('');
  $('spoilSrc').innerHTML = T`출처: ${SPOIL_SOURCES.map(link).join(', ')}`;
  $('studySrc').innerHTML = T`출처: ${link(BACTERIA_STUDY)}`;
  $('labelStat').innerHTML = T`Open Beauty Facts에서 기간이 표시된 제품 ${LABEL_STAT.total.toLocaleString()}개(주로 해외 제품)를 보면 12개월 표시가 ${Math.round(LABEL_STAT.twelve / LABEL_STAT.total * 100)}%로 가장 많았어요.<br>${$('dataCredit').innerHTML}`; // 라이선스 표기: 설정 화면의 문구와 항상 같게
}

// 가이드를 열 때마다 처음 상태로 맞춰요. type: 고른 종류, tab: 'period' | 'spoil' | 'how'
export function openGuide({ type, tab = 'period' } = {}) {
  opened = '';
  $('gOpened').value = ''; $('gOpened').max = getToday();
  selectType(type || current.category);
  showTab(tab);
}

function showTab(tab) {
  for (const b of document.querySelectorAll('[data-gtab]')) b.setAttribute('aria-pressed', String(b.dataset.gtab === tab));
  $('gPeriod').hidden = tab !== 'period';
  $('gSpoil').hidden = tab !== 'spoil';
  $('gHow').hidden = tab !== 'how';
  window.scrollTo(0, 0);
}

function selectType(category) {
  current = GUIDE_TYPES.find((t) => t.category === category) || GUIDE_TYPES[0];
  $('guideTypes').innerHTML = typeChips(current.category);
  $('gName').textContent = tr(current.category);
  $('gPeriodText').textContent = tr(current.period);
  $('gNote').textContent = tr(current.note);
  $('gShelf').textContent = shelfNote(current.category);
  $('gEvCount').textContent = T`근거 자료 ${current.evidence.length}건 보기`;
  $('gEvidence').innerHTML = current.evidence.map((e) => `<li><b>${tr(e.value)}</b> <span>${tr(e.type)}</span><br>${link(e)}</li>`).join('');
  renderCalc();
}

function setOpened(v) { opened = v; $('gOpened').value = v; renderCalc(); }
const validOpened = () => isDate(opened) && opened <= getToday();

function renderCalc() {
  const box = $('gResult');
  const m = guideMonths(current);
  if (!opened) { box.innerHTML = tr('<span class="fine">개봉한 날을 고르면 언제까지 쓸 수 있는지 알려 드려요.</span>'); return; }
  if (!validOpened()) { box.innerHTML = tr('<span class="err">오늘이나 그 이전 날짜를 골라 주세요.</span>'); return; }
  const end = addMonths(opened, m);
  const s = statusOf(end, getToday());
  box.innerHTML = s.status === 'expired'
    ? T`<b>${longDate(end)}에 기한이 지났어요</b><br><span class="fine">이제 쓰지 않는 것이 좋아요. 앱에서 쓰는 기본값인 ${m}개월 기준이에요.</span>`
    : T`<b>${longDate(end)}까지 쓰세요</b><br><span class="fine">${s.days ? T`${s.days}일 남았어요` : tr('오늘이 마지막 날이에요')}. 앱에서 쓰는 기본값인 ${m}개월 기준이에요.</span>`;
}
