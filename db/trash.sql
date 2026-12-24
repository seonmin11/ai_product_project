-- =====================================================================
-- 휴지통: 삭제한 제품을 30일 동안 보관한 뒤 자동으로 지워요
-- Supabase → SQL Editor에 전체를 붙여 넣고 한 번에 실행해요. 여러 번 실행해도 안전해요.
-- 이 SQL은 지금 등록된 제품을 지우거나 바꾸지 않아요.
-- =====================================================================

-- 1) 삭제한 날짜 칸 (사용 중인 제품은 비어 있어요) ---------------------------
alter table public.products add column if not exists discarded_at timestamptz;

-- 상태가 '버림'인데 날짜가 없는 제품이 있으면, 오늘 삭제한 것으로 봐요
update public.products set discarded_at = now()
where status = 'discarded' and discarded_at is null;

-- 2) 휴지통으로 옮기면 날짜를 적고, 되돌리면 비워요 ---------------------------
--    기기 시계가 틀려도 30일이 정확하도록 서버 시각으로 적어요.
create or replace function public.set_discarded_at()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if new.status = 'discarded' then
    if tg_op = 'INSERT' or old.status is distinct from 'discarded' then
      new.discarded_at = now();
    else
      new.discarded_at = old.discarded_at;
    end if;
  else
    new.discarded_at = null;
  end if;
  return new;
end
$function$;

drop trigger if exists products_discarded_at on public.products;
create trigger products_discarded_at
  before insert or update on public.products
  for each row execute function public.set_discarded_at();

-- 3) 매일 한국시간 새벽 4시에 30일 지난 휴지통 제품 삭제 (19:00 UTC) ------------
create extension if not exists pg_cron;
select cron.schedule(
  'delete-old-trash',
  '0 19 * * *',
  $$delete from public.products where status = 'discarded' and discarded_at < now() - interval '30 days'$$
);

-- 4) 확인: 아래 결과에 delete-old-trash 가 있고 active 가 true 이면 끝이에요
select jobname, schedule, active from cron.job where jobname = 'delete-old-trash';
