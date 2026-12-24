-- 둘러보기: 제품 구경과 검색 (2026-12-24)
-- obf_products를 새로 만들면 search_text 칸도 사라져요. 그때는 이 파일을 다시 실행해 주세요. 여러 번 실행해도 안전해요.

-- 1) 검색용 글자: 소문자로 바꾸고 띄어쓰기·문장부호·악센트를 없애요 ("더블 세럼" = "더블세럼", "Crème" = "creme")
create or replace function public.obf_norm(t text)
returns text language sql immutable parallel safe set search_path = ''
as $$ select translate(regexp_replace(lower(coalesce(t, '')), '[\s[:punct:]’‘“”·®™°]+', '', 'g'),
  'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy') $$;

alter table public.obf_products add column if not exists search_text text generated always as (
  public.obf_norm(brand_ko || ' ' || coalesce(name_ko, '')) || ' ' || public.obf_norm(name_ko) || ' ' ||
  public.obf_norm(brand_en || ' ' || coalesce(name_en, '')) || ' ' || public.obf_norm(name_en) || ' ' ||
  public.obf_norm(brand_original || ' ' || name_original) || ' ' || public.obf_norm(name_original) || ' ' || barcode
) stored;

-- 2) 검색어를 낱말마다 like 조건으로 바꿔요. 쓸 글자가 없으면 null
create or replace function public.obf_patterns(q text)
returns text[] language sql immutable parallel safe set search_path = ''
as $$ select array_agg('%' || public.obf_norm(w) || '%') from regexp_split_to_table(left(coalesce(q, ''), 80), '\s+') w where public.obf_norm(w) <> '' $$;

-- 3) p_q: 검색어, p_alt: 같은 뜻의 영어 검색어(앱이 만들어요), p_first: 먼저 보여 줄 바코드
--    검색어가 없으면 사진이 있는 제품만 보여 줘요. 분류를 고르지 않았으면 '기타'도 빼요
create or replace function public.browse_products(
  p_q text default null, p_alt text default null, p_category text default null,
  p_first text[] default null, p_limit integer default 24, p_offset integer default 0)
returns table (barcode text, name_original text, name_en text, name_ko text, brand_original text, brand_en text, brand_ko text,
  pao_months smallint, category text, image_url text, total bigint)
language sql stable security invoker set search_path = ''
as $$
  with a as materialized (select public.obf_patterns(p_q) as q, public.obf_patterns(p_alt) as alt)
  select o.barcode, o.name_original, o.name_en, o.name_ko, o.brand_original, o.brand_en, o.brand_ko,
         o.pao_months, c.name, o.image_url, count(*) over ()
  from public.obf_products o
  join public.categories c on c.id = o.category_id
  cross join a
  where o.is_cosmetic
    and (p_category is null or c.name = p_category)
    and case when coalesce(p_q, '') = '' then o.image_url is not null and (p_category is not null or c.name <> '기타')
             else coalesce(o.search_text like all (a.q), false) or coalesce(o.search_text like all (a.alt), false) end
  order by array_position(p_first, o.barcode) nulls last, (o.name_ko is not null) desc, (o.image_url is not null) desc, (c.name <> '기타') desc, md5(o.barcode)
  limit least(greatest(coalesce(p_limit, 24), 1), 60) offset least(greatest(coalesce(p_offset, 0), 0), 5000)
$$;

revoke execute on function public.browse_products(text, text, text, text[], integer, integer) from public;
grant execute on function public.browse_products(text, text, text, text[], integer, integer) to anon, authenticated;

-- 로그인 전에도 둘러볼 수 있게 읽기만 허용해요 (쓰기 권한은 없어요)
grant select on public.obf_products, public.categories to anon, authenticated;
