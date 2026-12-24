-- 둘러보기: 국가별로 보기 (2026-12-24)
-- 국가는 바코드 앞 세 자리(GS1 접두어)로 정해요. 바코드를 등록한 회사가 있는 국가라서, 만든 나라와 다를 수 있어요.
-- 표 출처: https://www.gs1.org/standards/id-keys/company-prefix
-- 20261224050000_browse_products.sql 다음에 실행해요. obf_products를 새로 만들면 두 파일을 차례로 다시 실행해 주세요.

-- 1) 바코드 → 국가 코드(ISO 두 글자). 매장·회사 안에서만 쓰는 번호처럼 국가를 알 수 없으면 null
create or replace function public.obf_country(barcode text)
returns text language sql immutable parallel safe set search_path = ''
as $$
  select case
    when n between 1 and 19 then 'US'  when n between 30 and 39 then 'US'  when n between 60 and 139 then 'US'  when n between 300 and 379 then 'FR'
    when n = 380 then 'BG'  when n = 383 then 'SI'  when n = 385 then 'HR'  when n = 387 then 'BA'
    when n = 389 then 'ME'  when n between 400 and 440 then 'DE'  when n between 450 and 459 then 'JP'  when n between 460 and 469 then 'RU'
    when n = 470 then 'KG'  when n = 471 then 'TW'  when n = 474 then 'EE'  when n = 475 then 'LV'
    when n = 476 then 'AZ'  when n = 477 then 'LT'  when n = 478 then 'UZ'  when n = 479 then 'LK'
    when n = 480 then 'PH'  when n = 481 then 'BY'  when n = 482 then 'UA'  when n = 483 then 'TM'
    when n = 484 then 'MD'  when n = 485 then 'AM'  when n = 486 then 'GE'  when n = 487 then 'KZ'
    when n = 488 then 'TJ'  when n = 489 then 'HK'  when n between 490 and 499 then 'JP'  when n between 500 and 509 then 'GB'
    when n between 520 and 521 then 'GR'  when n = 528 then 'LB'  when n = 529 then 'CY'  when n = 530 then 'AL'
    when n = 531 then 'MK'  when n = 535 then 'MT'  when n = 539 then 'IE'  when n between 540 and 549 then 'BE'
    when n = 560 then 'PT'  when n = 569 then 'IS'  when n between 570 and 579 then 'DK'  when n = 590 then 'PL'
    when n = 594 then 'RO'  when n = 599 then 'HU'  when n between 600 and 601 then 'ZA'  when n = 603 then 'GH'
    when n = 604 then 'SN'  when n = 605 then 'UG'  when n = 606 then 'AO'  when n = 607 then 'OM'
    when n = 608 then 'BH'  when n = 609 then 'MU'  when n = 611 then 'MA'  when n = 613 then 'DZ'
    when n = 615 then 'NG'  when n = 616 then 'KE'  when n = 617 then 'CM'  when n = 618 then 'CI'
    when n = 619 then 'TN'  when n = 620 then 'TZ'  when n = 621 then 'SY'  when n = 622 then 'EG'
    when n = 624 then 'LY'  when n = 625 then 'JO'  when n = 626 then 'IR'  when n = 627 then 'KW'
    when n = 628 then 'SA'  when n = 629 then 'AE'  when n = 630 then 'QA'  when n = 631 then 'NA'
    when n = 632 then 'RW'  when n between 640 and 649 then 'FI'  when n between 680 and 681 then 'CN'  when n between 690 and 699 then 'CN'
    when n between 700 and 709 then 'NO'  when n = 729 then 'IL'  when n between 730 and 739 then 'SE'  when n = 740 then 'GT'
    when n = 741 then 'SV'  when n = 742 then 'HN'  when n = 743 then 'NI'  when n = 744 then 'CR'
    when n = 745 then 'PA'  when n = 746 then 'DO'  when n = 750 then 'MX'  when n between 754 and 755 then 'CA'
    when n = 759 then 'VE'  when n between 760 and 769 then 'CH'  when n between 770 and 771 then 'CO'  when n = 773 then 'UY'
    when n = 775 then 'PE'  when n = 777 then 'BO'  when n between 778 and 779 then 'AR'  when n = 780 then 'CL'
    when n = 784 then 'PY'  when n = 786 then 'EC'  when n between 789 and 790 then 'BR'  when n between 800 and 839 then 'IT'
    when n between 840 and 849 then 'ES'  when n = 850 then 'CU'  when n = 858 then 'SK'  when n = 859 then 'CZ'
    when n = 860 then 'RS'  when n = 865 then 'MN'  when n = 867 then 'KP'  when n between 868 and 869 then 'TR'
    when n between 870 and 879 then 'NL'  when n between 880 and 881 then 'KR'  when n = 883 then 'MM'  when n = 884 then 'KH'
    when n = 885 then 'TH'  when n = 888 then 'SG'  when n = 890 then 'IN'  when n = 893 then 'VN'
    when n = 896 then 'PK'  when n = 899 then 'ID'  when n between 900 and 919 then 'AT'  when n between 930 and 939 then 'AU'
    when n between 940 and 949 then 'NZ'  when n = 955 then 'MY'  when n = 958 then 'MO'
  end
  from (select case
    when barcode ~ '^00000' or barcode !~ '^[0-9]+$' then null
    when length(barcode) = 13 then case when barcode ~ '^000' then 1 else left(barcode, 3)::int end
    when length(barcode) = 14 then substr(barcode, 2, 3)::int
    when length(barcode) = 8 and barcode ~ '^[3-9]' then left(barcode, 3)::int end as n) x
$$;

alter table public.obf_products add column if not exists country text generated always as (public.obf_country(barcode)) stored;

-- 2) 고를 수 있는 국가와 제품 수 (사진이 있는 화장품만 세요)
create or replace function public.browse_countries()
returns table (country text, n bigint)
language sql stable security invoker set search_path = ''
as $$ select o.country, count(*) from public.obf_products o
  where o.is_cosmetic and o.image_url is not null and o.country is not null and o.category_id is not null group by 1 order by 2 desc, 1 $$;

-- 3) 국가로도 골라 볼 수 있게 browse_products에 p_country를 더해요. 앱의 예전 버전은 p_country 없이 불러도 그대로 동작해요
--    p_q: 검색어, p_alt: 같은 뜻의 영어 검색어(앱이 만들어요), p_first: 먼저 보여 줄 바코드
--    검색어가 없으면 사진이 있는 제품만 보여 줘요. 분류도 국가도 고르지 않았으면 '기타'도 빼요
drop function if exists public.browse_products(text, text, text, text[], integer, integer);
create or replace function public.browse_products(
  p_q text default null, p_alt text default null, p_category text default null,
  p_first text[] default null, p_limit integer default 24, p_offset integer default 0, p_country text default null)
returns table (barcode text, name_original text, name_en text, name_ko text, brand_original text, brand_en text, brand_ko text,
  pao_months smallint, category text, image_url text, country text, total bigint)
language sql stable security invoker set search_path = ''
as $$
  with a as materialized (select public.obf_patterns(p_q) as q, public.obf_patterns(p_alt) as alt)
  select o.barcode, o.name_original, o.name_en, o.name_ko, o.brand_original, o.brand_en, o.brand_ko,
         o.pao_months, c.name, o.image_url, o.country, count(*) over ()
  from public.obf_products o
  join public.categories c on c.id = o.category_id
  cross join a
  where o.is_cosmetic
    and (p_category is null or c.name = p_category)
    and (p_country is null or o.country = p_country)
    and case when coalesce(p_q, '') = '' then o.image_url is not null and (p_category is not null or p_country is not null or c.name <> '기타')
             else coalesce(o.search_text like all (a.q), false) or coalesce(o.search_text like all (a.alt), false) end
  order by array_position(p_first, o.barcode) nulls last, (o.name_ko is not null) desc, (o.image_url is not null) desc, (c.name <> '기타') desc, md5(o.barcode)
  limit least(greatest(coalesce(p_limit, 24), 1), 60) offset least(greatest(coalesce(p_offset, 0), 0), 5000)
$$;

revoke execute on function public.browse_products(text, text, text, text[], integer, integer, text), public.browse_countries() from public;
grant execute on function public.browse_products(text, text, text, text[], integer, integer, text), public.browse_countries() to anon, authenticated;
