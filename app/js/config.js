// 앱 설정을 한 곳에 모아 둔 파일입니다. 숫자를 바꾸면 앱 전체에 바로 반영돼요.

export const APP_NAME = '화장품 기한 알리미';

// 카테고리 목록 (AI 응답의 category 값도 이 목록 중 하나여야 해요)
// 선민 2026-12-18: 사용기간 근거 데이터가 있는 카테고리만 써요. 샴푸·바디·향수 등은 등록은 되지만 '기타'로 분류해요.
export const CATEGORIES = [
  '스킨·토너', '로션·크림', '에센스·세럼', '선크림', '클렌저',
  '파운데이션·쿠션', '마스카라', '아이라이너', '립', '파우더·섀도', '기타',
];

// 카테고리 기본 PAO(개월). 용기에 PAO가 없을 때만 씁니다.
// ⚠️ 임시 예시 숫자입니다. 근거 자료(data/cosmetics_pao_evidence.csv)를 보고 여기만 고치면 돼요.
export const DEFAULT_PAO = {
  '마스카라': 3,
  '아이라이너': 3, // 리퀴드 기준
  '파운데이션·쿠션': 12,
  '선크림': 12,
  '로션·크림': 12,
  '에센스·세럼': 12,
  '스킨·토너': 12,
  '클렌저': 12,
  '립': 12,
  '파우더·섀도': 24,
  '기타': 12,
};

// 만료 며칠 전에 미리 알릴지 (그날 하루만 알림, 이 기간 안이면 "곧 만료"로 표시)
export const ALERT_DAYS_BEFORE = 7;

// 이 시간이 지나도 인식 결과가 없으면 "직접 입력하기" 버튼을 보여 줘요
export const RECOGNIZE_SOFT_TIMEOUT_MS = 5000;
// 이 시간이 지나면 인식 요청을 끊어요
export const RECOGNIZE_HARD_TIMEOUT_MS = 20000;

// AI 인식 서버 주소 (api/recognize.js)
export const RECOGNIZE_ENDPOINT = '/api/recognize';

// 사진을 보내기 전에 줄이는 최대 크기(px). 작을수록 빠르고, 너무 작으면 글씨를 못 읽어요.
export const IMAGE_MAX_SIDE = 1600;
