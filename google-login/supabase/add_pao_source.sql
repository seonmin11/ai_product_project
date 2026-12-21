-- 2026-12-21 : 구글 로그인·서버 저장 기능용
-- 앱이 PAO(개봉 후 사용기간)를 어디서 얻었는지 저장하는 컬럼 (화면의 "검색으로 찾은 값 / AI가 알려 준 값 / 종류별 기본값" 표시용)
-- 개인정보 아님. 기존 데이터에는 영향 없음 (빈 값으로 추가됨)
alter table public.products
  add column if not exists pao_source text
  check (pao_source in ('label', 'search', 'ai', 'default', 'manual'));
