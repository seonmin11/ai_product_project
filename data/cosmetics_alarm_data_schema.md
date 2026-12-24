# 화장품 기한 알리미 데이터 스키마 (cosmetics_alarm_data_schema)

화장품 개봉일·사용기한 관리 앱의 Supabase(PostgreSQL) 데이터 사전입니다.
MVP에 필요한 필드만 정의했으며, 예시 값은 실제 개인정보가 아닌 샘플입니다.

## 테이블 목록

| 테이블 | 설명 | 필드 수 |
| --- | --- | --- |
| [`products`](#products) | 사용자가 등록한 내 화장품 (1개 = 1행) | 20 |
| [`categories`](#categories) | 제품 카테고리와 카테고리별 기본 개봉 후 사용기간(PAO) | 4 |
| [`pao_evidence`](#pao_evidence) | 카테고리 기본 PAO의 근거 자료 | 9 |
| [`category_pao_evidence`](#category_pao_evidence) | 카테고리와 근거 자료의 연결 (N:M) | 2 |
| [`obf_products`](#obf_products) | Open Beauty Facts 기반 참고용 제품 데이터 | 11 |
| [`push_subscriptions`](#push_subscriptions) | 사용자 기기의 웹 푸시 알림 구독 정보 | 6 |
| [`recognition_logs`](#recognition_logs) | AI 사진 인식 요청 기록 | 8 |
| [`service_logs`](#service_logs) | 서비스 이용·오류 로그 (개인정보 없음) | 10 |
| [`service_log_limits`](#service_logs) | 로그 요청 빈도 제한 카운터 | 3 |
| [`category_pao_summary`](#category_pao_summary) (뷰) | 카테고리별 근거 요약과 기본 PAO 추천값 | 8 |

## 관계 (ERD)

```mermaid
erDiagram
    auth_users ||--o{ products : "등록"
    categories ||--o{ products : "분류"
    categories ||--o{ category_pao_evidence : "연결"
    pao_evidence ||--o{ category_pao_evidence : "연결"
    categories ||--o{ obf_products : "분류"
    obf_products |o--o{ products : "참고"
    auth_users ||--o{ push_subscriptions : "구독"
    auth_users ||--o{ recognition_logs : "인식"
    products |o--o{ recognition_logs : "기록"

    auth_users {
        uuid id PK
    }
    products {
        uuid id PK
        uuid user_id FK
        smallint category_id FK
        text obf_barcode FK
        text brand
    }
    categories {
        smallint id PK
        text name
        smallint default_pao_months
    }
    pao_evidence {
        bigint id PK
        text evidence_type
    }
    category_pao_evidence {
        smallint category_id PK, FK
        bigint evidence_id PK, FK
    }
    obf_products {
        text barcode PK
        smallint category_id FK
    }
    push_subscriptions {
        bigint id PK
        uuid user_id FK
        text endpoint
    }
    recognition_logs {
        bigint id PK
        uuid user_id FK
        uuid product_id FK
    }
```

| 관계 | FK | 삭제 시 | 비고 |
| --- | --- | --- | --- |
| `auth.users` 1 : N `products` | `products.user_id` → `auth.users.id` | CASCADE (사용자 제품도 함께 삭제) | Supabase 익명 + Google 로그인 사용자 |
| `categories` 1 : N `products` | `products.category_id` → `categories.id` | RESTRICT (제품이 있으면 카테고리 삭제 불가) | |
| `categories` N : M `pao_evidence` | `category_pao_evidence.category_id` → `categories.id`<br>`category_pao_evidence.evidence_id` → `pao_evidence.id` | CASCADE (연결 행만 삭제) | 한 근거가 여러 카테고리에 해당할 수 있음. 연결 행이 없는 근거도 있음 |
| `categories` 1 : N `obf_products` | `obf_products.category_id` → `categories.id` | RESTRICT | |
| `obf_products` 0..1 : N `products` | `products.obf_barcode` → `obf_products.barcode` | SET NULL (참조만 비움) | 선택. OBF에서 찾은 제품으로 등록했을 때만 채움 |
| `auth.users` 1 : N `push_subscriptions` | `push_subscriptions.user_id` → `auth.users.id` | CASCADE | 기기(브라우저)마다 1행 |
| `auth.users` 1 : N `recognition_logs` | `recognition_logs.user_id` → `auth.users.id` | CASCADE | |
| `products` 0..1 : N `recognition_logs` | `recognition_logs.product_id` → `products.id` | SET NULL (기록은 남김) | 선택. 등록하지 않은 인식은 비어 있음 |

---

## products

사용자가 등록한 제품입니다.

| 필드명 | 자료형 | 필수 여부 | 키 구분 | 설명 / 예시 |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | 필수 | PK | 등록한 제품의 고유 ID, 자동 생성(`gen_random_uuid`). 예: `3f2a9c1e-8b4d-4e2a-9c7f-1a2b3c4d5e6f` |
| `user_id` | `uuid` | 필수 | FK | 제품을 등록한 사용자. `auth.users.id` 참조, 로그인한(익명 또는 Google) 사용자로 자동 입력. 예: `7c1d2e3f-0a1b-4c2d-9e3f-abcdef012345` |
| `product_name` | `text` | 선택 | 일반 | 제품명(AI 인식 또는 사용자 입력). 예: 수분 크림 |
| `brand` | `text` | 선택 | 일반 | 브랜드명(AI 인식 또는 사용자 입력). 예: The Body Shop |
| `category_id` | `smallint` | 필수 | FK | 제품 카테고리. `categories.id` 참조. 예: `2` (로션·크림) |
| `obf_barcode` | `text` | 선택 | FK | 참고한 Open Beauty Facts 제품. `obf_products.barcode` 참조, 찾지 못했으면 비움. 예: `5028197942021` |
| `expiry_date` | `date` | 선택 | 일반 | 용기에 적힌 사용기한. 예: `2027-08-31` |
| `expiry_precision` | `text` | 선택 | 일반 | 사용기한을 읽은 정밀도: `day` 또는 `month`(연·월만 읽히면 1일로 채움). 예: `month` |
| `pao_months` | `smallint` | 선택 | 일반 | 개봉 후 사용기간(0\~60개월). `0` = 개봉 당일 만료. 예: `12` |
| `pao_source` | `text` | 선택 | 일반 | `pao_months` 값의 출처: `label`(용기 표시를 AI가 읽음) / `search`(상품정보제공고시 검색) / `ai`(검색 실패 시 AI가 알고 있는 값, 확인 필요) / `default`(카테고리 기본값) / `manual`(직접 입력). `pao_months`가 비어 있으면 비움. 예: `label` |
| `opened_date` | `date` | 선택 | 일반 | 개봉일. 비어 있으면 미개봉, 오늘 이후 날짜는 불가. 예: `2026-12-01` |
| `manual_expiry` | `date` | 선택 | 일반 | 사용자가 직접 입력한 만료일. 예: `2027-03-01` |
| `computed_expiry` | `date` | 선택 | 일반 | 앱(`js/expiry.js`)이 계산해 저장한 최종 만료일. 앱은 불러올 때마다 다시 계산함. 미개봉이고 PAO만 있으면 비어 있음. 예: `2027-12-01` |
| `basis` | `text` | 선택 | 일반 | 만료일 계산 근거: `printed_expiry` / `printed_pao` / `category_pao` / `manual` / `pending`. 예: `printed_pao` |
| `needs_check` | `text[]` | 필수 | 일반 | '확인 필요'로 표시할 필드 이름 목록, 기본값 빈 배열. 예: `{expiry_date}` |
| `notified_d7` | `boolean` | 필수 | 일반 | 만료 7일 전 알림을 보냈는지 여부, 기본값 `false`. 예: `false` |
| `notified_d0` | `boolean` | 필수 | 일반 | 만료 당일 알림을 보냈는지 여부, 기본값 `false`. 예: `true` |
| `status` | `text` | 필수 | 일반 | 제품 상태: `active`(사용 중) / `discarded`(버림), 기본값 `active`. 앱은 `active`인 제품만 불러옴. 예: `active` |
| `created_at` | `timestamptz` | 필수 | 일반 | 등록 시각, 자동 입력. 예: `2026-12-18 15:00:00+09` |
| `updated_at` | `timestamptz` | 필수 | 일반 | 마지막 수정 시각, 트리거가 자동 갱신. 예: `2026-12-19 09:30:00+09` |

## categories

제품 카테고리와, 용기에 PAO가 없을 때 쓰는 기본 개봉 후 사용기간입니다.

| 필드명 | 자료형 | 필수 여부 | 키 구분 | 설명 / 예시 |
| --- | --- | --- | --- | --- |
| `id` | `smallint` | 필수 | PK | 카테고리 ID. 예: `7` |
| `name` | `text` | 필수 | 일반 | 카테고리 이름(중복 불가). 예: 마스카라 |
| `default_pao_months` | `smallint` | 필수 | 일반 | 용기에 PAO가 없을 때 쓰는 기본 개봉 후 사용기간(1\~60개월). 앱(`js/remote.js`)이 불러와 만료일 계산에 쓰는 유일한 기준값. [기본값 정하는 규칙](#기본-pao-정하는-규칙)에 따라 정함. 예: `3` |
| `sort_order` | `smallint` | 필수 | 일반 | 화면에 보여 줄 순서, 기본값 `0`. 예: `7` |

### 기본 PAO 정하는 규칙

1. 카테고리에 연결된 근거 중 개봉 후 사용기간 근거(`is_pao = true`)만 씁니다.
2. 출처는 기관 단위로 묶습니다(주소의 마지막 두 단어, 예: `health.osu.edu`와 `wexnermedical.osu.edu`는 `osu.edu` 하나). 한 기관이 그 카테고리에 여러 값을 말했으면 가장 짧은 상한(`pao_max_months`, 없으면 `pao_min_months`) 하나를 씁니다.
3. 기관별 값의 **중앙값**을 구해, 용기 PAO 단위(3·6·9·12·18·24·36개월) 중 바로 아래 값으로 내립니다.
4. 규제기관·학회·논문 근거가 있으면 그 상한을 넘지 않게 합니다.
5. 예외: `아이라이너`는 리퀴드(3개월)와 펜슬(1\~2년) 근거가 섞여 있어 3개월을 유지합니다. `기타`는 근거가 없어 12개월입니다.

계산 결과는 [`category_pao_summary`](#category_pao_summary) 뷰에서 확인합니다.

## pao_evidence

카테고리 기본 PAO를 정한 근거 자료입니다. 원본: [`data/cosmetics_pao_evidence.csv`](data/cosmetics_pao_evidence.csv)
어느 카테고리의 근거인지는 [`category_pao_evidence`](#category_pao_evidence)에서 연결합니다.

| 필드명 | 자료형 | 필수 여부 | 키 구분 | 설명 / 예시 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | 필수 | PK | 근거 자료 ID, 자동 증가. 예: `1` |
| `product_type` | `text` | 필수 | 일반 | 근거 자료에 적힌 제품유형 원문. 예: 마스카라·리퀴드 아이라이너 |
| `pao_text` | `text` | 필수 | 일반 | 근거 자료에 적힌 개봉 후 사용기간 원문. 예: 6개월\~1년 |
| `pao_min_months` | `smallint` | 선택 | 일반 | 기간의 최소 개월 수(원문에 없으면 비움). 예: `6` |
| `pao_max_months` | `smallint` | 선택 | 일반 | 기간의 최대 개월 수(원문에 없으면 비움). 예: `12` |
| `source_name` | `text` | 필수 | 일반 | 출처 이름. 예: AAD - When to toss your makeup and sunscreen |
| `url` | `text` | 필수 | 일반 | 앱에서 근거 링크로 보여 줄 주소. 예: `https://www.aad.org/...` |
| `is_pao` | `boolean` | 필수 | 일반 | 개봉 후 사용기간 근거인지 여부(`false`면 통계에서 제외), 기본값 `true`. 예: `true` |
| `evidence_type` | `text` | 필수 | 일반 | 근거 유형: `regulator`(규제기관) / `society`(학회) / `paper`(논문) / `medical_institution`(의료기관이 직접 낸 글) / `media`(언론 인터뷰). 신뢰 순서는 규제기관·학회 > 논문 > 의료기관 > 언론. 예: `society` |

## category_pao_evidence

카테고리와 근거 자료를 잇는 연결 테이블입니다. 한 근거가 여러 카테고리에 해당하면 행을 여러 개 둡니다.
근거의 제품유형 원문에 나온 제품을 앱의 이름 분류(`js/categorize.js`) 기준으로 카테고리에 연결합니다. 단, `크림 블러셔`는 파우더와 성분·사용기간이 달라 `파운데이션·쿠션`(크림·리퀴드 얼굴 메이크업)에 연결합니다.

| 필드명 | 자료형 | 필수 여부 | 키 구분 | 설명 / 예시 |
| --- | --- | --- | --- | --- |
| `category_id` | `smallint` | 필수 | PK, FK | 카테고리. `categories.id` 참조. 예: `8` (아이라이너) |
| `evidence_id` | `bigint` | 필수 | PK, FK | 근거 자료. `pao_evidence.id` 참조. 예: `1` |

> 예: 근거 `4`(마스카라·리퀴드 아이라이너)는 `(7, 4)`, `(8, 4)` 두 행으로 마스카라와 아이라이너에 모두 연결합니다.

## obf_products

Open Beauty Facts 기반 참고용 제품 데이터입니다. 원본: [`data/open_beauty_facts.xlsx`](data/open_beauty_facts.xlsx)

공개 파일: [`open_beauty_facts_classified.csv`](open_beauty_facts_classified.csv) · 라이선스: [ODbL 1.0 안내](OPEN_BEAUTY_FACTS_LICENSE.md)

| 필드명 | 자료형 | 필수 여부 | 키 구분 | 설명 / 예시 |
| --- | --- | --- | --- | --- |
| `barcode` | `text` | 필수 | PK | 제품 바코드(앞자리 0을 지키려고 `text`). 예: `5028197942021` |
| `name_original` | `text` | 필수 | 일반 | 라벨에 적힌 원문 제품명(용량 제외). 예: Moringa Body Butter |
| `name_en` | `text` | 선택 | 일반 | 영어 제품명, 카테고리 자동 분류의 기준. 예: Moringa Body Butter |
| `name_ko` | `text` | 선택 | 일반 | 한글 제품명(번역본). 예: 모링가 바디 버터 |
| `brand_original` | `text` | 선택 | 일반 | 라벨에 적힌 원문 브랜드명. 예: The Body Shop |
| `brand_en` | `text` | 선택 | 일반 | 영어 브랜드명(일부는 번역됨). 예: The Body Shop |
| `brand_ko` | `text` | 선택 | 일반 | 한글 브랜드명. 예: 더바디샵 |
| `pao_months` | `smallint` | 선택 | 일반 | 라벨의 개봉 후 사용기간(0\~60개월). `0` = 개봉 당일 만료, 비어 있음 = 표시 없음 또는 입력 오류. 예: `12` |
| `brand_key` | `text` | 선택 | 일반 | 브랜드 비교용 소문자 키(`brand_en` 기준). 브랜드로 OBF 제품을 찾을 때 쓰며, 현재 앱 코드에서는 아직 쓰지 않음. 예: `the body shop` |
| `category_id` | `smallint` | 필수 | FK | 영어 제품명 키워드로 분류한 앱 카테고리. `categories.id` 참조. 예: `11` (기타) |
| `is_cosmetic` | `boolean` | 필수 | 일반 | 화장품 여부. 치약·가글 등 구강용품(국내 의약외품)은 `false`, 기본값 `true`. 예: `true` |

## push_subscriptions

사용자 기기(브라우저)의 웹 푸시 알림 구독 정보입니다. 앱(RLS)에서는 본인 구독만 조회·삭제할 수 있습니다.

| 필드명 | 자료형 | 필수 여부 | 키 구분 | 설명 / 예시 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | 필수 | PK | 구독 ID, 자동 증가. 예: `1` |
| `user_id` | `uuid` | 필수 | FK | 구독한 사용자. `auth.users.id` 참조, 로그인한 사용자로 자동 입력. 예: `7c1d2e3f-0a1b-4c2d-9e3f-abcdef012345` |
| `endpoint` | `text` | 필수 | 일반 | 푸시 서비스 주소(중복 불가). 예: `https://fcm.googleapis.com/fcm/send/...` |
| `p256dh` | `text` | 필수 | 일반 | 푸시 메시지 암호화용 공개 키. 예: `BNc...` |
| `auth` | `text` | 필수 | 일반 | 푸시 메시지 암호화용 인증 비밀값. 예: `tBH...` |
| `created_at` | `timestamptz` | 필수 | 일반 | 구독 시각, 자동 입력. 예: `2026-12-21 13:40:00+09` |

## recognition_logs

AI 사진 인식 요청 기록입니다. 앱(RLS)에서는 본인 기록만 추가·조회할 수 있습니다.

| 필드명 | 자료형 | 필수 여부 | 키 구분 | 설명 / 예시 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | 필수 | PK | 기록 ID, 자동 증가. 예: `1` |
| `user_id` | `uuid` | 필수 | FK | 인식을 요청한 사용자. `auth.users.id` 참조, 로그인한 사용자로 자동 입력. 예: `7c1d2e3f-0a1b-4c2d-9e3f-abcdef012345` |
| `product_id` | `uuid` | 선택 | FK | 인식 결과로 등록한 제품. `products.id` 참조, 제품을 지우면 비움. 예: `3f2a9c1e-8b4d-4e2a-9c7f-1a2b3c4d5e6f` |
| `ai_result` | `jsonb` | 필수 | 일반 | AI가 돌려준 인식 결과. 예: `{"product_name": "수분 크림", "pao_months": 12}` |
| `succeeded` | `boolean` | 필수 | 일반 | 인식 성공 여부. 예: `true` |
| `latency_ms` | `integer` | 선택 | 일반 | 인식에 걸린 시간(밀리초). 예: `3200` |
| `fields_edited` | `text[]` | 필수 | 일반 | 사용자가 인식 결과에서 고친 필드 이름 목록, 기본값 빈 배열. 예: `{pao_months}` |
| `created_at` | `timestamptz` | 필수 | 일반 | 기록 시각, 자동 입력. 예: `2026-12-21 13:45:00+09` |

## service_logs

서비스 로그입니다. Edge Function만 저장할 수 있고 일반 사용자는 조회·추가·수정·삭제할 수 없습니다. 30일 후 자동 삭제합니다. 자세한 내용: [`docs/service-logs.md`](../docs/service-logs.md)

| 필드명 | 자료형 | 필수 여부 | 키 구분 | 설명 / 예시 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | 필수 | PK | 로그 ID, 자동 증가. 예: `1` |
| `event_name` | `text` | 필수 | 일반 | 이벤트명(허용 목록). 예: `product_create` |
| `level` | `text` | 필수 | 일반 | 로그 레벨: `info` / `warn` / `error`. 예: `info` |
| `page` | `text` | 필수 | 일반 | 이벤트가 발생한 화면. 예: `edit` |
| `duration_ms` | `integer` | 선택 | 일반 | 처리 시간(밀리초). 예: `320` |
| `error_code` | `text` | 선택 | 일반 | 오류 분류. 예: `recognize:http_429` |
| `source_loc` | `text` | 선택 | 일반 | 프로그램 오류가 난 파일과 줄. 예: `app.js:512` |
| `actor_type` | `text` | 필수 | 일반 | `visitor`(로그인 전) / `guest`(익명) / `member`(Google). 예: `guest` |
| `occurred_at` | `timestamptz` | 필수 | 일반 | 이벤트 발생 시각. 예: `2026-12-24 10:00:00+09` |
| `received_at` | `timestamptz` | 필수 | 일반 | 서버가 받은 시각, 자동 입력. 예: `2026-12-24 10:00:02+09` |

## category_pao_summary

카테고리별 근거를 요약하고 기본 PAO 추천값을 계산하는 뷰입니다([규칙](#기본-pao-정하는-규칙)). 읽기 전용이며, 근거를 추가하면 바로 다시 계산됩니다.

| 필드명 | 자료형 | 설명 / 예시 |
| --- | --- | --- |
| `category_id` | `smallint` | 카테고리 ID. 예: `7` |
| `name` | `text` | 카테고리 이름. 예: 마스카라 |
| `source_count` | `bigint` | 근거를 낸 기관 수. 예: `7` |
| `median_months` | `double precision` | 기관별 상한의 중앙값(개월). 예: `3` |
| `trusted_cap` | `smallint` | 규제기관·학회·논문 근거의 가장 짧은 상한, 없으면 비움. 예: `3` |
| `recommended_months` | `smallint` | 규칙으로 계산한 추천 기본값. 근거가 없으면 비움. 예: `3` |
| `current_months` | `smallint` | 지금 `categories.default_pao_months` 값. 예: `3` |
| `weak_evidence` | `boolean` | 근거 부족 여부(기관 2곳 이하이거나 규제기관·학회·논문 근거가 없음). 예: `false` |

---

## 변경 이력

| 날짜 | 내용 |
| --- | --- |
| 2026-12-24 | 서비스 로그용 `service_logs`, `service_log_limits` 추가 |
| 2026-12-21 | `products`에 `brand`, `obf_barcode` 추가, 코드에서 쓰던 `pao_source`, `status`를 문서에 반영. `pao_evidence.category_id`를 `category_pao_evidence`(N:M)로 바꿈. `pao_months` 범위를 0\~60으로 통일(`categories` 기본값은 1\~60 유지). 관계별 삭제 정책 명시. 카테고리 기본 PAO를 `config.js` 대신 `categories.default_pao_months`에서 읽도록 앱 수정 |
