// 앱 설정을 한 곳에 모아 둔 파일입니다. 숫자를 바꾸면 앱 전체에 바로 반영돼요.

export const APP_NAME = '화장품 기한 알리미';

// 카테고리 목록 (AI 응답의 category 값도 이 목록 중 하나여야 해요)
// 선민 2026-12-18: 사용기간 근거 데이터가 있는 카테고리만 써요. 샴푸·바디·향수 등은 등록은 되지만 '기타'로 분류해요.
export const CATEGORIES = [
  '스킨·토너', '로션·크림', '에센스·세럼', '선크림', '클렌저',
  '파운데이션·쿠션', '마스카라', '아이라이너', '립', '파우더·섀도', '기타',
];

// 카테고리 기본 PAO(개월)는 DB categories.default_pao_months에서 관리해요. (js/remote.js가 불러와요)

// 화장품 최대 사용기간(년). 사용기한·만료일은 개봉일(또는 오늘)에서 이 기간보다 뒤일 수 없어요. (선민 2026-12-21)
export const MAX_SHELF_YEARS = 4;

// 안 연 화장품의 일반적인 사용기한(제조일부터 개월). 안내 문구에만 쓰고 계산에는 쓰지 않아요
export const UNOPENED_MONTHS = 36;

// 만료 며칠 전에 미리 알릴지 (그날 하루만 알림)
export const ALERT_DAYS_BEFORE = 7;

// 이 기간 안에 만료되면 "곧 만료"(주황색)로 표시해요. 알림을 보내는 날(7일 전·당일)과는 따로예요 (선민 2026-12-29)
export const SOON_DAYS = 30;

// 휴지통 보관 기간(일). 바꾸려면 Supabase 예약 작업(db/trash.sql)도 함께 바꿔야 해요. (선민 2026-12-24)
export const TRASH_DAYS = 30;

// 이 시간이 지나도 인식 결과가 없으면 "직접 입력하기" 버튼을 보여 줘요
export const RECOGNIZE_SOFT_TIMEOUT_MS = 5000;
// 이 시간이 지나면 인식 요청을 끊어요
export const RECOGNIZE_HARD_TIMEOUT_MS = 20000;

// AI 인식 서버 주소 (api/recognize.js)
export const RECOGNIZE_ENDPOINT = '/api/recognize';

// 사진을 보내기 전에 줄이는 최대 크기(px). 작을수록 빠르고, 너무 작으면 글씨를 못 읽어요.
export const IMAGE_MAX_SIDE = 1600;
// 여러 장일 때는 전체 용량이 커지지 않게 조금 더 줄여요.
export const IMAGE_MAX_SIDE_MULTI = 1280;
// 한 제품에 함께 올릴 수 있는 사진 수 (앱과 서버가 같이 씀)
export const MAX_PHOTOS = 3;

// 둘러보기: 한 번에 불러오는 제품 수, 첫 화면에 먼저 보여 줄 제품(사진이 깔끔한 것)의 바코드
export const BROWSE_PAGE = 24;
export const COUNTRY_MIN = 5; // 둘러보기에서 제품이 이보다 적은 국가는 고르는 목록에서 빼요
export const BROWSE_FIRST = ['3380810149661', '3380810108996', '3052503706283', '3401399372346', '3660005251530', '3052503900674', '3282770100747'];
