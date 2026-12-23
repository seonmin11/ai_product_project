// 제품 이름으로 카테고리를 추측합니다. (AI가 "기타"로 답했거나 직접 입력할 때 씀)
// 위에서부터 순서대로 확인해요. 더 구체적인 단어를 앞에 둡니다. (예: "선쿠션"은 쿠션보다 먼저)
const RULES = [
  ['선크림', ['선크림', '선쿠션', '선스틱', '선블록', '선블럭', '선젤', '선로션', '선밀크', '선에센스', '선세럼', '썬크림', '썬스틱', '자외선', 'sunscreen', 'sun cream', 'sunblock', 'sun stick']],
  // 샴푸·바디·향수·네일·면도·데오드란트는 화장품이지만 카테고리가 없어서 '기타'예요. 부위 단어보다 먼저 봐요 (예: 네일 리무버, 쉐이빙 폼, 헤어 에센스, 바디워시)
  ['기타', ['쉐이빙', '셰이빙', '쉐이브', '셰이브', '면도크림', '면도폼', '면도젤', '애프터쉐이브', '애프터셰이브', 'shaving', 'shave', 'aftershave',
    '네일', '매니큐어', '큐티클', '탑코트', '베이스코트', '손톱', 'nail', 'manicure', 'cuticle',
    '데오드란트', '데오도란트', '데오도런트', '땀억제', '탈취', 'deodorant', 'antiperspirant',
    '향수', '퍼퓸', '퍼퓨', '오드뚜왈렛', '오드투알렛', '오드코롱', '코롱', 'perfume', 'parfum', 'cologne', 'eaudetoilette', 'fragrance',
    '샴푸', '린스', '컨디셔너', '트리트먼트', '헤어', '두피', '염색', '왁스', 'shampoo', 'conditioner', 'hair', 'scalp',
    '바디', '핸드크림', '핸드워시', '핸드로션', '풋크림', '풋케어', '비누', '샤워', '배쓰', '입욕', 'body', 'handcream', 'soap', 'shower']],
  // 리무버·클렌징은 '립앤아이 리무버', '마스카라 리무버'처럼 부위 단어보다 먼저 봐요
  ['클렌저', ['클렌징', '클렌저', '폼클렌징', '클렌징폼', '페이셜폼', '워시', '리무버', '클렌징밤', 'cleansing', 'cleanser', 'foam', 'wash', 'remover']],
  ['마스카라', ['마스카라', 'mascara']],
  ['립', ['립스틱', '립밤', '립글로스', '립글로즈', '립오일', '립라이너', '립틴트', '틴트', '립', 'lipstick', 'gloss']],
  ['아이라이너', ['아이라이너', '라이너', 'eyeliner', 'liner']],
  ['파운데이션·쿠션', ['쿠션', '파운데이션', '파데', '비비크림', 'bb크림', 'cc크림', '컨실러', '프라이머', 'cushion', 'foundation', 'concealer', 'primer', 'bb cream', 'cc cream']],
  ['파우더·섀도', ['섀도', '쉐도우', '새도우', '아이팔레트', '팔레트', '파우더', '팩트', '블러셔', '하이라이터', '컨투어', '셰이딩', '쉐딩', 'shadow', 'palette', 'powder', 'blush', 'highlighter', 'contour']],
  ['에센스·세럼', ['속눈썹영양제', '속눈썹세럼', '에센스', '세럼', '앰플', '앰풀', '부스터', 'essence', 'serum', 'ampoule', 'ampule', 'booster']],
  ['스킨·토너', ['토너', '스킨', '미스트', '화장수', '패드', 'toner', 'mist', 'skin']],
  ['로션·크림', ['크림', '로션', '에멀전', '에멀젼', '수분젤', '젤크림', '밤', 'cream', 'lotion', 'emulsion', 'moisturizer', 'balm']],
];

// "오일투폼", "크림 투 오일", "gel to foam"처럼 형태가 바뀌는 이름은 보통 클렌저예요 (오일·크림 단어보다 먼저 봐요)
const FORM = '(?:오일|폼|크림|젤|겔|밤|워터|밀크|파우더|무스|로션|버블|oil|foam|cream|gel|balm|water|milk|powder|mousse|lotion|bubble)';
const TRANSFORM = new RegExp(`${FORM}(?:투|to|2)${FORM}`);

// 영어 lip·tint는 짧아서 다른 단어 안에도 들어 있어요 (예: 브랜드 라인 "tintin", "eclipse"). 단어로 떨어져 있거나 립 제품 합성어일 때만 립으로 봐요
const LIP_EN = /(?:^|[^a-z])lips?(?![a-z])|lip(?:tint|balm|gloss|oil|liner|lacquer|cream|colou?r)|tints?(?![a-z])/;

export function guessCategory(name) {
  if (typeof name !== 'string') return null;
  const s = name.toLowerCase().replace(/\s+/g, '');
  if (!s) return null;
  if (TRANSFORM.test(s)) return '클렌저';
  for (const [cat, words] of RULES) {
    if (cat === '립' && LIP_EN.test(name.toLowerCase())) return cat;
    if (words.some((w) => s.includes(w.replace(/\s+/g, '')))) return cat;
  }
  return null;
}
