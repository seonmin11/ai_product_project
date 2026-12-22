// 사용기한 가이드에 나오는 자료 (로그인 없이 보여 주는 내용)
// 종류별 근거는 data/cosmetics_pao_evidence.csv에서 옮겼어요. 자료를 고치면 여기도 함께 고쳐 주세요.

// category: 앱 카테고리 이름 (config.js CATEGORIES와 같아야 해요)
// months:   계산에 쓰는 기본 개월 수. 로그인 후에는 DB categories.default_pao_months 값을 먼저 써요.
// period:   전문가 자료에 나온 기간
export const GUIDE_TYPES = [
  {
    category: '마스카라', months: 3, period: '3개월',
    note: '눈에 직접 닿고 솔로 세균이 옮겨 가기 쉬워서 가장 짧아요. 말라서 뻑뻑해지면 물을 넣지 말고 버리세요.',
    evidence: [
      { type: '마스카라', value: '최대 3개월', org: '검안학 학술지 논문 (2008)', url: 'https://pubmed.ncbi.nlm.nih.gov/18922495/' },
      { type: '마스카라', value: '2~4개월', org: '미국 식품의약국(FDA)', url: 'https://www.fda.gov/cosmetics/cosmetics-labeling/shelf-life-and-expiration-dating-cosmetics' },
      { type: '마스카라', value: '3개월', org: '미국피부과학회(AAD)', url: 'https://www.aad.org/public/everyday-care/skin-care-secrets/prevent-skin-problems/replace-makeup-sunscreen' },
      { type: '마스카라', value: '3개월', org: '로체스터대 병원 검안사', url: 'https://www.urmc.rochester.edu/news/story/face-facts-keep-an-eye-on-makeups-freshness' },
      { type: '마스카라', value: '6개월', org: '클리블랜드 클리닉 피부과 전문의', url: 'https://health.clevelandclinic.org/when-should-you-toss-your-makeup' },
      { type: '마스카라', value: '4~6개월', org: 'CNBC, 피부과 전문의 인터뷰', url: 'https://www.cnbc.com/2024/01/15/dermatologist-when-to-replace-your-skincare-and-makeup-products.html' },
      { type: '마스카라·리퀴드 아이라이너', value: '3개월', org: '오하이오주립대 병원 안과 전문의', url: 'https://wexnermedical.osu.edu/blog/eye-makeup-risks' },
      { type: '마스카라·리퀴드 아이라이너', value: '3개월', org: '오하이오주립대 병원 피부과 전문의', url: 'https://health.osu.edu/health/skin-and-body/is-it-ok-to-use-expired-makeup' },
    ],
  },
  {
    category: '아이라이너', months: 3, period: '3~6개월',
    note: '리퀴드·크림 타입 기준이에요. 깎아 쓰는 펜슬 타입은 1~2년으로 더 길어요.',
    evidence: [
      { type: '마스카라·리퀴드 아이라이너', value: '3개월', org: '오하이오주립대 병원 안과 전문의', url: 'https://wexnermedical.osu.edu/blog/eye-makeup-risks' },
      { type: '마스카라·리퀴드 아이라이너', value: '3개월', org: '오하이오주립대 병원 피부과 전문의', url: 'https://health.osu.edu/health/skin-and-body/is-it-ok-to-use-expired-makeup' },
      { type: '펜슬 아이라이너·립·브로우 펜슬', value: '1년', org: '오하이오주립대 병원 피부과 전문의', url: 'https://health.osu.edu/health/skin-and-body/is-it-ok-to-use-expired-makeup' },
      { type: '펜슬 아이라이너', value: '1~2년', org: '클리블랜드 클리닉 피부과 전문의', url: 'https://health.clevelandclinic.org/when-should-you-toss-your-makeup' },
      { type: '아이섀도·아이라이너', value: '6~12개월', org: '로체스터대 병원 검안사', url: 'https://www.urmc.rochester.edu/news/story/face-facts-keep-an-eye-on-makeups-freshness' },
    ],
  },
  {
    category: '립', months: 12, period: '6개월~2년',
    note: '전문가마다 기간이 많이 달라요. 입술에 바로 닿으니 냄새와 색을 자주 확인하세요.',
    evidence: [
      { type: '립스틱·립글로스·립밤', value: '6개월', org: '클리블랜드 클리닉 피부과 전문의', url: 'https://health.clevelandclinic.org/when-should-you-toss-your-makeup' },
      { type: '립스틱·립글로스', value: '1~2년', org: '오하이오주립대 병원 피부과 전문의', url: 'https://health.osu.edu/health/skin-and-body/is-it-ok-to-use-expired-makeup' },
      { type: '립스틱', value: '6개월~1년', org: 'CNBC, 피부과 전문의 인터뷰', url: 'https://www.cnbc.com/2024/01/15/dermatologist-when-to-replace-your-skincare-and-makeup-products.html' },
      { type: '립스틱', value: '18개월', org: '로체스터대 병원 검안사', url: 'https://www.urmc.rochester.edu/news/story/face-facts-keep-an-eye-on-makeups-freshness' },
    ],
  },
  {
    category: '파운데이션·쿠션', months: 12, period: '6개월~1년',
    note: '리퀴드 제품 기준이에요. 퍼프와 스펀지도 자주 빨아 주세요.',
    evidence: [
      { type: '리퀴드 파운데이션·컨실러', value: '6개월', org: '클리블랜드 클리닉 피부과 전문의', url: 'https://health.clevelandclinic.org/when-should-you-toss-your-makeup' },
      { type: '리퀴드 파운데이션·컨실러', value: '1년', org: '오하이오주립대 병원 피부과 전문의', url: 'https://health.osu.edu/health/skin-and-body/is-it-ok-to-use-expired-makeup' },
      { type: '파운데이션·컨실러', value: '6개월~1년', org: 'CNBC, 피부과 전문의 인터뷰', url: 'https://www.cnbc.com/2024/01/15/dermatologist-when-to-replace-your-skincare-and-makeup-products.html' },
      { type: '파운데이션·파우더 등 페이스 메이크업', value: '약 1년', org: '로체스터대 병원 검안사', url: 'https://www.urmc.rochester.edu/news/story/face-facts-keep-an-eye-on-makeups-freshness' },
      { type: '크림 블러셔', value: '6개월', org: '클리블랜드 클리닉 피부과 전문의', url: 'https://health.clevelandclinic.org/when-should-you-toss-your-makeup' },
    ],
  },
  {
    category: '파우더·섀도', months: 12, period: '6개월~2년',
    note: '가루 타입은 수분이 적어서 비교적 오래 써요. 눈가에 쓰는 섀도는 더 짧게 잡는 전문가도 있어요.',
    evidence: [
      { type: '파우더류 (블러셔·파운데이션·아이섀도)', value: '1~2년', org: '클리블랜드 클리닉 피부과 전문의', url: 'https://health.clevelandclinic.org/when-should-you-toss-your-makeup' },
      { type: '블러셔·파우더', value: '2년 이상', org: 'CNBC, 피부과 전문의 인터뷰', url: 'https://www.cnbc.com/2024/01/15/dermatologist-when-to-replace-your-skincare-and-makeup-products.html' },
      { type: '아이섀도·아이라이너', value: '6~12개월', org: '로체스터대 병원 검안사', url: 'https://www.urmc.rochester.edu/news/story/face-facts-keep-an-eye-on-makeups-freshness' },
      { type: '리퀴드 아이섀도', value: '6개월~1년', org: '클리블랜드 클리닉 피부과 전문의', url: 'https://health.clevelandclinic.org/when-should-you-toss-your-makeup' },
    ],
  },
  {
    category: '선크림', months: 12, period: '6개월~1년',
    note: '용기에 적힌 사용기한이 먼저예요. 기한이 지나면 자외선 차단 효과가 떨어질 수 있어요.',
    evidence: [
      { type: '선크림', value: '6개월~1년', org: 'CNBC, 피부과 전문의 인터뷰', url: 'https://www.cnbc.com/2024/01/15/dermatologist-when-to-replace-your-skincare-and-makeup-products.html' },
      { type: '선크림', value: '표시된 사용기한 (FDA는 3년간 효능 유지 요구)', org: '미국피부과학회(AAD)', url: 'https://www.aad.org/public/everyday-care/skin-care-secrets/prevent-skin-problems/replace-makeup-sunscreen' },
      { type: 'SPF 함유 메이크업', value: '6개월', org: '클리블랜드 클리닉 피부과 전문의', url: 'https://health.clevelandclinic.org/when-should-you-toss-your-makeup' },
    ],
  },
  {
    category: '스킨·토너', months: 12, period: '6개월~1년',
    note: '물이 많이 들어 있어서 더 짧게 쓰는 것이 좋을 수 있어요.',
    evidence: [
      { type: '토너', value: '6개월~1년', org: 'CNBC, 피부과 전문의 인터뷰', url: 'https://www.cnbc.com/2024/01/15/dermatologist-when-to-replace-your-skincare-and-makeup-products.html' },
      { type: '페이스 보습제·클렌저·세럼·토너', value: '1년', org: 'NBC, 화장품 화학자 인터뷰', url: 'https://www.nbcnews.com/select/amp/rcna196225' },
    ],
  },
  {
    category: '에센스·세럼', months: 12, period: '6개월~1년',
    note: '비타민C 세럼은 6개월에 가깝게 쓰는 것이 좋아요.',
    evidence: [
      { type: '세럼 (비타민C 등)', value: '6개월~1년 (비타민C는 6개월에 가깝게)', org: 'CNBC, 피부과 전문의 인터뷰', url: 'https://www.cnbc.com/2024/01/15/dermatologist-when-to-replace-your-skincare-and-makeup-products.html' },
      { type: '페이스 보습제·클렌저·세럼·토너', value: '1년', org: 'NBC, 화장품 화학자 인터뷰', url: 'https://www.nbcnews.com/select/amp/rcna196225' },
    ],
  },
  {
    category: '로션·크림', months: 12, period: '6개월~1년',
    note: '손가락으로 덜어 쓰는 단지형은 펌프형보다 짧게 쓰세요.',
    evidence: [
      { type: '보습제 (로션·크림)', value: '6개월~1년', org: 'CNBC, 피부과 전문의 인터뷰', url: 'https://www.cnbc.com/2024/01/15/dermatologist-when-to-replace-your-skincare-and-makeup-products.html' },
      { type: '아이크림', value: '6개월~1년', org: 'NBC, 화장품 화학자 인터뷰', url: 'https://www.nbcnews.com/select/amp/rcna196225' },
      { type: '페이스 보습제·클렌저·세럼·토너', value: '1년', org: 'NBC, 화장품 화학자 인터뷰', url: 'https://www.nbcnews.com/select/amp/rcna196225' },
    ],
  },
  {
    category: '클렌저', months: 12, period: '6개월~1년',
    note: '욕실에 두고 쓴다면 뚜껑을 꼭 닫아 주세요.',
    evidence: [
      { type: '클렌저', value: '6개월~1년', org: 'CNBC, 피부과 전문의 인터뷰', url: 'https://www.cnbc.com/2024/01/15/dermatologist-when-to-replace-your-skincare-and-makeup-products.html' },
      { type: '페이스 보습제·클렌저·세럼·토너', value: '1년', org: 'NBC, 화장품 화학자 인터뷰', url: 'https://www.nbcnews.com/select/amp/rcna196225' },
    ],
  },
];

// 제품 라벨 통계: data/open_beauty_facts.xlsx (기간이 표시된 2,655개 중 12개월이 1,840개, 2026-12-16 수집)
export const LABEL_STAT = { total: 2655, twelve: 1840, url: 'https://world.openbeautyfacts.org/' };

const MFDS = { org: '식품의약품안전처', url: 'https://www.korea.kr/news/policyNewsView.do?newsId=148940220' };
const FDA = { org: '미국 식품의약국(FDA)', url: 'https://www.fda.gov/cosmetics/cosmetics-labeling/shelf-life-and-expiration-dating-cosmetics' };
const AAD = { org: '미국피부과학회(AAD)', url: 'https://www.aad.org/public/everyday-care/skin-care-secrets/prevent-skin-problems/replace-makeup-sunscreen' };
const CLEVELAND = { org: '클리블랜드 클리닉', url: 'https://health.clevelandclinic.org/when-should-you-toss-your-makeup' };

// 변질 확인법: 하나라도 해당하면 사용을 멈춰요
export const SPOIL_SIGNS = [
  { title: '냄새가 달라졌어요', desc: '시큼하거나 불쾌한 냄새, 화학약품 같은 냄새가 나요.' },
  { title: '색이 변했어요', desc: '처음보다 바랬거나 어두워졌거나 주황빛이 돌아요.' },
  {
    title: '원래와 달리 층이 나뉘었어요', desc: '섞여 있던 크림이나 파운데이션이 물과 기름처럼 분리됐어요.',
    note: '립앤아이 리무버처럼 원래 두 층으로 나뉜 제품도 있어요. 용기에 "흔들어 사용하세요"라고 적혀 있다면 층이 나뉜 것은 정상이니 잘 흔들어 쓰세요.',
  },
  { title: '질감이 달라졌어요', desc: '뭉치거나 묽어졌어요. 마르고 갈라지거나 가루가 부서지기도 해요.' },
  { title: '피부에 닿는 느낌이 달라요', desc: '평소와 다르게 발리거나 따갑고 가려워요.' },
];
const LABMUFFIN = { org: 'Lab Muffin(화학 박사, 두 층 제품 설명)', url: 'https://labmuffin.com/korean-two-phase-make-up-remover-reviews/' };
export const SPOIL_SOURCES = [MFDS, FDA, AAD, CLEVELAND, LABMUFFIN];

// 쓰던 제품에서 세균이 나온 비율 (제품 종류별 71.96~92.41%, 총 467개)
export const BACTERIA_STUDY = { org: 'Bashir & Lambert, 응용미생물학 학술지(Journal of Applied Microbiology)', url: 'https://doi.org/10.1111/jam.14479' };

export const KEEP_TIPS = [
  '직사광선을 피해 서늘한 곳에 두세요. 더운 차 안은 피하세요.',
  '쓰고 나면 뚜껑을 꼭 닫으세요.',
  '손가락을 직접 넣으면 세균이 들어갈 수 있어요. 깨끗한 도구로 덜어 쓰세요.',
  '다른 사람과 함께 쓰지 마세요.',
];
