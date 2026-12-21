-- =====================================================================
-- cosmetics_expiration_date_noti : 테이블 구조 (public 스키마)
-- 2026-12-21 Supabase 실제 DB에서 읽어 정리한 정의입니다.
-- 순서: categories → obf_products → pao_evidence → products → recognition_logs
-- =====================================================================

-- 1) 카테고리 (스킨·토너, 로션·크림 등 11종) ----------------------------
create table public.categories (
  id                 smallint not null,
  name               text     not null,
  default_pao_months smallint not null,             -- 카테고리 기본 개봉 후 사용기간(개월)
  sort_order         smallint not null default 0,
  constraint categories_pkey primary key (id),
  constraint categories_name_key unique (name),
  constraint categories_default_pao_months_check
    check (default_pao_months >= 1 and default_pao_months <= 60)
);

-- 2) 바코드 제품 DB (Open Beauty Facts 기반) ------------------------------
create table public.obf_products (
  barcode        text     not null,
  name_original  text     not null,
  name_en        text,
  name_ko        text,
  brand_original text,
  brand_en       text,
  brand_ko       text,
  pao_months     smallint,
  brand_key      text,
  category_id    smallint not null,
  is_cosmetic    boolean  not null default true,
  constraint obf_products_pkey primary key (barcode),
  constraint obf_products_category_id_fkey foreign key (category_id) references public.categories (id),
  constraint obf_products_pao_months_check check (pao_months >= 0 and pao_months <= 60)
);

create index if not exists obf_products_brand_key_idx on public.obf_products using btree (brand_key);

-- 3) PAO(개봉 후 사용기간) 근거 자료 -------------------------------------
create table public.pao_evidence (
  id             bigint generated always as identity not null,
  category_id    smallint,
  product_type   text     not null,
  pao_text       text     not null,
  pao_min_months smallint,
  pao_max_months smallint,
  source_name    text     not null,
  url            text     not null,
  is_pao         boolean  not null default true,
  constraint pao_evidence_pkey primary key (id),
  constraint pao_evidence_category_id_fkey foreign key (category_id) references public.categories (id),
  constraint pao_evidence_pao_max_months_check check (pao_max_months >= 1 and pao_max_months <= 60),
  constraint pao_evidence_pao_min_months_check check (pao_min_months >= 1 and pao_min_months <= 60)
);

-- 4) 사용자 등록 제품 -----------------------------------------------------
create table public.products (
  id               uuid        not null default gen_random_uuid(),
  user_id          uuid        not null default auth.uid(),   -- 로그인 사용자 ID 자동 입력
  product_name     text,
  category_id      smallint    not null,
  expiry_date      date,                                      -- 용기에 인쇄된 사용기한
  expiry_precision text,                                      -- 'day' 또는 'month'
  pao_months       smallint,                                  -- 개봉 후 사용기간(개월)
  opened_date      date,                                      -- 개봉일
  manual_expiry    date,                                      -- 사용자가 직접 입력한 기한
  computed_expiry  date,                                      -- 최종 계산된 사용기한(알림 기준)
  basis            text,                                      -- computed_expiry 계산 근거
  needs_check      text[]      not null default '{}'::text[],
  notified_d7      boolean     not null default false,
  notified_d0      boolean     not null default false,
  status           text        not null default 'active',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint products_pkey primary key (id),
  constraint products_category_id_fkey foreign key (category_id) references public.categories (id),
  constraint products_user_id_fkey foreign key (user_id) references auth.users (id) on delete cascade,
  constraint products_basis_check check (basis = any (array['printed_expiry', 'printed_pao', 'category_pao', 'manual', 'pending'])),
  constraint products_expiry_precision_check check (expiry_precision = any (array['day', 'month'])),
  constraint products_opened_date_check check (opened_date is null or opened_date <= current_date),
  constraint products_pao_months_check check (pao_months >= 1 and pao_months <= 60),
  constraint products_status_check check (status = any (array['active', 'discarded']))
);

create index if not exists products_user_expiry_idx
  on public.products using btree (user_id, status, computed_expiry);

-- updated_at 자동 갱신
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  new.updated_at = now();
  return new;
end
$function$;

create trigger products_touch
  before update on public.products
  for each row execute function public.touch_updated_at();

-- 5) AI 인식 기록 ---------------------------------------------------------
create table public.recognition_logs (
  id            bigint generated always as identity not null,
  user_id       uuid        not null default auth.uid(),
  product_id    uuid,
  ai_result     jsonb       not null,                   -- AI가 돌려준 제품 정보만 저장 (사진 저장 안 함)
  succeeded     boolean     not null,
  latency_ms    integer,
  fields_edited text[]      not null default '{}'::text[],
  created_at    timestamptz not null default now(),
  constraint recognition_logs_pkey primary key (id),
  constraint recognition_logs_product_id_fkey foreign key (product_id) references public.products (id) on delete set null,
  constraint recognition_logs_user_id_fkey foreign key (user_id) references auth.users (id) on delete cascade
);

create index if not exists recognition_logs_user_idx
  on public.recognition_logs (user_id, created_at desc);
