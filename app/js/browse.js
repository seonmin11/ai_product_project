// 둘러보기: Open Beauty Facts 제품을 사진으로 구경하고, 내가 쓰는 제품이 있는지 찾아요.
// 검색은 Supabase 함수 browse_products가 해요 (supabase/migrations/20261224060000_browse_country.sql)
import { CATEGORIES, BROWSE_FIRST, BROWSE_PAGE, COUNTRY_MIN } from './config.js';
import { tr, T, isEn, lang } from './i18n.js';
import { logApiError } from './logger.js';
import { artHTML } from './art.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 한글 이름이 없는 해외 제품도 찾도록, 자주 쓰는 한글 낱말을 영어로 바꾼 검색어를 하나 더 만들어요 (긴 낱말부터)
const WORDS = Object.entries({
  더블: 'double', 세럼: 'serum', 쎄럼: 'serum', 에센스: 'essence', 앰플: 'ampoule', 크림: 'cream', 로션: 'lotion', 토너: 'toner', 미스트: 'mist',
  클렌징: 'cleansing', 클렌저: 'cleanser', 미셀라: 'micella', 워터: 'water', 오일: 'oil', 젤: 'gel', 폼: 'foam', 밤: 'balm', 스크럽: 'scrub', 마스크: 'mask', 팩: 'mask',
  선크림: 'sun', 썬크림: 'sun', 선스틱: 'sun', 마스카라: 'mascara', 아이라이너: 'eyeliner', 립스틱: 'lipstick', 립밤: 'lip', 립: 'lip', 글로스: 'gloss',
  파운데이션: 'foundation', 컨실러: 'concealer', 파우더: 'powder', 블러셔: 'blush', 아이섀도: 'eyeshadow', 섀도: 'shadow', 팔레트: 'palette',
  샴푸: 'shampoo', 컨디셔너: 'conditioner', 바디: 'body', 핸드: 'hand', 헤어: 'hair', 페이스: 'face', 데오드란트: 'deo', 샤워: 'shower', 비누: 'soap', 향수: 'parfum',
  레티놀: 'retinol', 비타민: 'vitamin', 콜라겐: 'collagen', 히알루론: 'hyaluron', 알로에: 'aloe', 하이드라: 'hydra', 센시티브: 'sensitive', 나이트: 'night', 데이: 'day', 맨: 'men',
}).sort((a, b) => b[0].length - a[0].length);
// DB의 한글 이름 칸(brand_ko)이 국내 브랜드는 거의 비어 있어서, 한글 브랜드 이름을 DB에 있는 영어 이름으로 바꿔 찾아요 (선민 2026-12-29)
const BRANDS = Object.entries({
  아누아: 'anua', 메디힐: 'mediheal', 라네즈: 'laneige', 코스알엑스: 'cosrx', 조선미녀: 'beautyofjoseon', 구달: 'goodal', 바이오던스: 'biodance', 메디큐브: 'medicube', 에르보리앙: 'erborian',
  네이처리퍼블릭: 'naturerepublic', 롬앤드: 'romnd', 롬앤: 'romnd', 스킨1004: 'skin1004', 설화수: 'sulwhasoo', 빌리프: 'belif', 한스킨: 'hanskin', 이니스프리: 'innisfree', 쿤달: 'kundal', 토니모리: 'tonymoly',
  홀리카홀리카: 'holikaholika', 딘토: 'dinto', 퓨리토: 'purito', 이즈앤트리: 'isntree', 아비브: 'abib', 더샘: 'thesaem', 토리든: 'torriden', 미즌: 'mizon', 스킨푸드: 'skinfood', 어퓨: 'apieu',
  에뛰드하우스: 'etude', 에뛰드: 'etude', 믹순: 'mixsoon', 더페이스샵: 'thefaceshop', 일리윤: 'illiyoon', 라운드랩: 'roundlab', 닥터자르트: 'drjart', 바닐라코: 'banilaco', 아임프롬: 'imfrom', 디어클레어스: 'klairs', 클레어스: 'klairs',
  헤이미쉬: 'heimish', 미샤: 'missha', 듀이트리: 'dewytree', 하루하루원더: 'haruharuwonder', 스킨79: 'skin79', 메이크프렘: 'makeprem', 브링그린: 'bringgreen', 댕기머리: 'daenggimeori',
}).sort((a, b) => b[0].length - a[0].length);
export function altQuery(q) {
  const s = String(q || '').trim();
  const brand = BRANDS.reduce((t, [ko, en]) => t.replace(new RegExp(`(^|\\s)${ko}`, 'g'), `$1${en} `), s);
  const out = WORDS.reduce((t, [ko, en]) => t.replaceAll(ko, en), brand).trim().replace(/\s+/g, ' ');
  return out === s ? null : out;
}

// 화면 언어에 맞는 이름. 번역이 없으면 원래 이름
export const productName = (p, en = isEn) => (en ? p.name_en : p.name_ko) || p.name_original;
export const brandName = (p, en = isEn) => (en ? p.brand_en : p.brand_ko) || p.brand_original || '';
// 국가 코드(ISO 두 글자) → 화면 언어의 이름. 바코드 앞자리로 정한 국가예요
const COUNTRY_NAMES = { ko: { KR: '한국', HK: '홍콩', MO: '마카오' }, en: { HK: 'Hong Kong', MO: 'Macao' } };
export function countryName(code, l = lang) {
  if (!code) return '';
  try { return COUNTRY_NAMES[l][code] || new Intl.DisplayNames([l], { type: 'region' }).of(code); } catch { return code; }
}
// 고를 국가 목록: 한국을 맨 앞에, 나머지는 제품이 많은 순서. 제품이 너무 적은 국가는 빼요
export const countryList = (rows) => rows.filter((r) => r.n >= COUNTRY_MIN).sort((a, b) => (b.country === 'KR') - (a.country === 'KR') || b.n - a.n);
// 목록에서는 작은 사진(200px)을 써서 빨리 보여 줘요
const thumb = (url) => String(url).replace(/\.400\.jpg$/, '.200.jpg');
const photo = (p, small) => (p.image_url
  ? `<img src="${esc(small ? thumb(p.image_url) : p.image_url)}" alt="${esc(productName(p))}" ${small ? 'loading="lazy"' : ''} decoding="async" referrerpolicy="no-referrer">` : '')
  + `<span class="nophoto">${artHTML(p.category)}<small>${tr('사진 없음')}</small></span>`;

let opts = {};
let q = '', cat = '', country = '', items = [], total = 0, run = 0, timer = 0, loaded = false;

export function initBrowse(o) {
  opts = o;
  $('bCats').innerHTML = ['', ...CATEGORIES].map((c) => `<button type="button" class="gchip" data-bcat="${esc(c)}" aria-pressed="${c === cat}">${tr(c || '전체')}</button>`).join('');
  $('bCats').onclick = (e) => {
    const b = e.target.closest('[data-bcat]');
    if (!b) return;
    cat = b.dataset.bcat;
    for (const x of $('bCats').children) x.setAttribute('aria-pressed', String(x === b));
    load();
  };
  $('bCountry').onchange = () => { country = $('bCountry').value; load(); };
  $('bSearch').oninput = () => { clearTimeout(timer); timer = setTimeout(search, 350); };
  $('bForm').onsubmit = (e) => { e.preventDefault(); clearTimeout(timer); search(); $('bSearch').blur(); };
  $('bMore').onclick = () => load(true);
  $('bRetry').onclick = () => load();
  $('bList').onclick = (e) => { const c = e.target.closest('[data-code]'); if (c) opts.onOpen(items.find((p) => p.barcode === c.dataset.code)); };
  // 사진을 못 불러오면 '사진 없음'을 보여 줘요
  for (const id of ['bList', 'pPhoto']) $(id).addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);
  $('bPhotoAdd').onclick = () => opts.onRegister();
  $('bManualAdd').onclick = () => opts.onRegister({ manual: true, product_name: q });
}
function search() {
  const next = $('bSearch').value.trim();
  if (next === q) return;
  q = next;
  load();
}
// 화면을 열 때: 처음이면 불러오고, 아니면 '관리 중' 표시만 새로 맞춰요
export function showBrowse() { if (loaded) render(); else load(); }

// 국가 목록은 한 번만 불러와요. 못 불러오면 고르는 칸을 숨겨 두고 다음에 다시 불러와요
async function loadCountries(db) {
  if ($('bCountry').options.length) return;
  const { data, error } = await db.rpc('browse_countries');
  if (error || !data || $('bCountry').options.length) return;
  $('bCountry').innerHTML = `<option value="">${tr('모든 국가')}</option>` + countryList(data).map((r) => `<option value="${esc(r.country)}">${esc(countryName(r.country))} (${r.n.toLocaleString()})</option>`).join('');
  $('bCountry').hidden = false;
}

async function load(more = false) {
  const my = ++run;
  if (!more) { items = []; total = 0; }
  $('bList').setAttribute('aria-busy', 'true');
  $('bErr').hidden = true; $('bRetry').hidden = true; $('bMore').hidden = true; $('bAsk').hidden = true;
  $('bCountryNote').hidden = !country;
  $('bInfo').textContent = tr('불러오는 중…');
  if (!more) $('bList').innerHTML = '';
  try {
    const db = await opts.client();
    loadCountries(db).catch(() => {});
    const { data, error } = await db.rpc('browse_products', {
      p_q: q || null, p_alt: altQuery(q), p_category: cat || null, p_first: q ? null : BROWSE_FIRST, p_limit: BROWSE_PAGE, p_offset: items.length, p_country: country || null,
    });
    if (my !== run) return; // 그사이 다른 검색을 했으면 버려요
    if (error) { logApiError('db_load', error); throw new Error(tr('제품을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요')); }
    const have = new Set(items.map((p) => p.barcode));
    items = [...items, ...data.filter((p) => !have.has(p.barcode))];
    total = data[0]?.total ?? (more ? items.length : 0);
    loaded = true;
    render();
  } catch (e) {
    if (my !== run) return;
    $('bInfo').textContent = '';
    $('bErr').textContent = e.message; $('bErr').hidden = false; $('bRetry').hidden = false;
  } finally { if (my === run) $('bList').removeAttribute('aria-busy'); }
}

function render() {
  const mine = opts.owned();
  $('bInfo').textContent = !items.length ? '' : q ? T`검색 결과 ${total.toLocaleString()}개` : country ? T`${countryName(country)} 제품 ${total.toLocaleString()}개` : tr('이런 제품들이 있어요');
  $('bList').innerHTML = items.map((p) => `<button type="button" class="pcard" data-code="${esc(p.barcode)}">
      <span class="pphoto">${photo(p, true)}${mine.has(p.barcode) ? `<span class="pmine">${tr('관리 중')}</span>` : ''}</span>
      <span class="pmeta">${esc([brandName(p), tr(p.category)].filter(Boolean).join(' · '))}</span><span class="pname">${esc(productName(p))}</span></button>`).join('');
  $('bMore').hidden = items.length >= total;
  $('bAsk').hidden = !q && items.length > 0;
  $('bAskTitle').textContent = items.length ? tr('찾는 제품이 없나요?') : cat || country ? tr('고른 조건에 맞는 제품이 없어요') : tr('아직 없는 제품이에요');
}

// 제품 자세히 보기
export function renderProduct(p, owned) {
  $('pPhoto').innerHTML = photo(p, false);
  $('pBrand').textContent = [brandName(p), tr(p.category)].filter(Boolean).join(' · ');
  $('pName').textContent = productName(p);
  // 번역한 이름을 보여 줄 때는 용기와 비교할 수 있게 원래 이름도 함께 적어요
  $('pOriginal').textContent = productName(p) === p.name_original ? '' : p.name_original;
  $('pOriginal').hidden = !$('pOriginal').textContent;
  $('pPao').textContent = p.pao_months ? T`${p.pao_months}개월` : tr('등록된 정보 없음');
  $('pCountry').textContent = countryName(p.country);
  $('pCountryRow').hidden = !p.country;
  $('pHave').textContent = owned ? tr('내 화장품에서 보기') : tr('나도 있어요');
  $('pAgain').hidden = !owned;
}
