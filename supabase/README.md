# Supabase 설정 (화장품 사용기한 알림 앱)

이 폴더는 Supabase 프로젝트 `cosmetics_expiration_date_noti`의 DB 구조와 보안 설정을 기록합니다.
API 키, 비밀번호, 실제 사용자 데이터는 넣지 않습니다.

| 파일 | 내용 |
|---|---|
| [ERD.md](./ERD.md) | 테이블 관계도 (GitHub에서 그림으로 표시됨) |
| [schema.sql](./schema.sql) | 테이블, 제약조건, 인덱스, `updated_at` 트리거 |
| [policies.sql](./policies.sql) | RLS 정책과 Data API 권한(GRANT) |
| [cron.sql](./cron.sql) | 보유기간이 지난 데이터 자동 삭제 |

## 테이블 요약

| 테이블 | 역할 | 개인정보 | 접근 권한 |
|---|---|---|---|
| categories | 화장품 카테고리와 기본 PAO | 아니요 | 누구나 읽기 |
| obf_products | 바코드 제품 DB (Open Beauty Facts) | 아니요 | 누구나 읽기 |
| pao_evidence | PAO 근거 자료 | 아니요 | 누구나 읽기 |
| products | 사용자가 등록한 제품 | 예 (`user_id`로 사용자와 연결) | 본인만 조회·추가·수정·삭제 |
| recognition_logs | AI 인식 결과 기록 | 예 (`user_id`로 사용자와 연결) | 본인만 조회·추가 |

로그인 정보(인증 ID)는 Supabase Auth의 `auth.users`가 관리하며, 서비스 테이블에는 이메일·이름을 복사하지 않습니다.

## 보유기간과 삭제

| 데이터 | 보유기간 | 삭제 방법 |
|---|---|---|
| products | 회원 탈퇴 시까지 | 탈퇴(사용자 삭제) 시 CASCADE로 함께 삭제 |
| recognition_logs | 90일 | pg_cron이 매일 자동 삭제 |
| 익명 사용자 | 가입 후 30일 | pg_cron이 매일 자동 삭제 |
| 제품 사진 | 저장하지 않음 | AI 인식에만 사용 (Google Gemini 전송) |

## 새 프로젝트에 적용하는 순서

Supabase SQL Editor에서 아래 순서로 실행합니다.

1. `schema.sql`
2. `policies.sql`
3. `cron.sql`

## 남은 작업

- [ ] 앱에서 제품 등록 시 `products`에 저장하기 (현재는 기기 브라우저에만 저장됨)
- [ ] AI 인식 후 `recognition_logs`에 기록하기
- [ ] 카카오 로그인 연동 후 익명 로그인 끄기
- [ ] 사용자 A / B / 비로그인 접근 테스트
- [ ] 사용기한 알림(`notified_d7`, `notified_d0`) 예약 작업 만들기
