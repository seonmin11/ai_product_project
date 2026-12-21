# cosmetics_expiration_date_noti ERD

Supabase `public` 스키마 기준 테이블 구조입니다. (`auth.users`는 Supabase 인증 테이블)

```mermaid
erDiagram
  auth_users ||--o{ products : "보유"
  auth_users ||--o{ recognition_logs : "인식 요청"
  categories ||--o{ products : "분류"
  categories ||--o{ obf_products : "분류"
  categories |o--o{ pao_evidence : "근거"
  products |o--o{ recognition_logs : "인식 결과"

  auth_users {
    uuid id PK
  }

  categories {
    smallint id PK
    text name UK
    smallint default_pao_months "1~60"
    smallint sort_order
  }

  products {
    uuid id PK
    uuid user_id FK
    smallint category_id FK
    text product_name
    date expiry_date
    text expiry_precision
    smallint pao_months
    date opened_date
    date manual_expiry
    date computed_expiry
    text basis "printed_expiry, printed_pao, category_pao, manual, pending"
    text_array needs_check
    boolean notified_d7
    boolean notified_d0
    text status "active, discarded"
    timestamptz created_at
    timestamptz updated_at
  }

  obf_products {
    text barcode PK
    text name_original
    text name_en
    text name_ko
    text brand_original
    text brand_en
    text brand_ko
    text brand_key "index"
    smallint pao_months "0~60"
    smallint category_id FK
    boolean is_cosmetic
  }

  pao_evidence {
    bigint id PK
    smallint category_id FK "nullable"
    text product_type
    text pao_text
    smallint pao_min_months "1~60"
    smallint pao_max_months "1~60"
    text source_name
    text url
    boolean is_pao
  }

  recognition_logs {
    bigint id PK
    uuid user_id FK
    uuid product_id FK "nullable"
    jsonb ai_result
    boolean succeeded
    integer latency_ms
    text_array fields_edited
    timestamptz created_at
  }
```

## 관계 요약

| 부모 | 자식 | 외래키 | 삭제 시 |
|---|---|---|---|
| auth.users | products | `user_id` | CASCADE |
| auth.users | recognition_logs | `user_id` | CASCADE |
| categories | products | `category_id` | - |
| categories | obf_products | `category_id` | - |
| categories | pao_evidence | `category_id` (nullable) | - |
| products | recognition_logs | `product_id` (nullable) | SET NULL |

> `text_array`는 PostgreSQL `text[]` 타입입니다.
