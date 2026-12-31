// 제품 사진 칸. 둘러보기에서 고른 제품은 Open Beauty Facts 사진을, 나머지는 종류별 그림을 보여 줘요.
// 사용자가 찍은 사진은 저장하지 않기 때문에 여기에 나오지 않아요.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// a = 진한 라벤더(뚜껑), b = 흰 몸통, c = 중간 라벤더(라벨)
const SHAPES = {
  '스킨·토너': '<rect class="a" x="25" y="8" width="14" height="10" rx="3"/><rect class="b" x="18" y="18" width="28" height="39" rx="8"/><rect class="c" x="18" y="32" width="28" height="13"/>',
  '로션·크림': '<rect class="a" x="13" y="18" width="38" height="12" rx="4"/><rect class="b" x="10" y="30" width="44" height="24" rx="9"/><rect class="c" x="20" y="38" width="24" height="7" rx="3.5"/>',
  '에센스·세럼': '<rect class="a" x="28" y="6" width="8" height="12" rx="4"/><rect class="c" x="24" y="17" width="16" height="8" rx="2"/><rect class="b" x="18" y="25" width="28" height="32" rx="8"/><rect class="c" x="24" y="36" width="16" height="11" rx="3"/>',
  '선크림': '<path class="b" d="M19 9h26l-4 37H23z"/><rect class="a" x="22" y="46" width="20" height="11" rx="3"/><circle class="c" cx="32" cy="26" r="7"/>',
  '클렌저': '<path class="a" d="M29 18v-6h-9V7h16v11z"/><rect class="a" x="24" y="16" width="16" height="7" rx="2"/><rect class="b" x="16" y="23" width="32" height="34" rx="9"/><circle class="c" cx="28" cy="41" r="5"/><circle class="c" cx="37" cy="36" r="3"/>',
  '파운데이션·쿠션': '<circle class="a" cx="32" cy="22" r="15"/><circle class="b" cx="32" cy="22" r="10.500"/><rect class="b" x="14" y="38" width="36" height="17" rx="8.500"/><rect class="c" x="20" y="43" width="24" height="7" rx="3.500"/>',
  '마스카라': '<rect class="a" x="17" y="7" width="12" height="25" rx="4"/><rect class="b" x="17" y="32" width="12" height="25" rx="4"/><rect class="a" x="40" y="7" width="8" height="20" rx="3"/><rect class="c" x="43" y="27" width="2" height="8"/><rect class="c" x="39.500" y="34" width="9" height="22" rx="4.500"/>',
  '아이라이너': '<g transform="rotate(35 32 32)"><rect class="a" x="27" y="4" width="10" height="24" rx="4"/><rect class="b" x="27" y="28" width="10" height="22" rx="1"/><path class="c" d="M27 50h10l-5 11z"/></g>',
  '립': '<path class="c" d="M25 29V14l14-7v22z"/><rect class="b" x="23" y="27" width="18" height="10" rx="2"/><rect class="a" x="20" y="36" width="24" height="21" rx="4"/>',
  '파우더·섀도': '<rect class="a" x="9" y="16" width="46" height="34" rx="8"/><rect class="b" x="14" y="21" width="16" height="24" rx="4"/><rect class="c" x="34" y="21" width="16" height="10" rx="3"/><rect class="b" x="34" y="35" width="16" height="10" rx="3"/>',
  '기타': '<rect class="a" x="22" y="9" width="20" height="12" rx="4"/><rect class="b" x="15" y="21" width="34" height="36" rx="9"/><circle class="c" cx="32" cy="39" r="7"/>',
};
export const artHTML = (category) => `<svg class="art" viewBox="0 0 64 64" aria-hidden="true">${SHAPES[category] || SHAPES['기타']}</svg>`;

let photos = new Map(); // 바코드 → 사진 주소
export const setPhotos = (rows) => { for (const r of rows || []) if (r.image_url) photos.set(r.barcode, r.image_url); };
export const missingPhotos = (products) => [...new Set(products.map((p) => p.obf_barcode).filter((c) => c && !photos.has(c)))];
// 그림을 밑에 깔고 사진을 위에 얹어요. 사진을 못 불러오면 사진만 치워서 그림이 보여요 (app.js)
export function photoHTML(p) {
  const url = p.obf_barcode && photos.get(p.obf_barcode);
  return `<span class="shot">${artHTML(p.category)}${url ? `<img src="${esc(String(url).replace(/\.400\.jpg$/, '.200.jpg'))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ''}</span>`;
}
