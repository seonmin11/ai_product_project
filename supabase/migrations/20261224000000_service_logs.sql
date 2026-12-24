-- 서비스 로그 (2026-12-24)
-- 쓰기: Edge Function(service-logs)이 ingest_service_logs()로만 저장해요.
-- 읽기: Supabase 대시보드(관리자)에서만 봐요. 일반 사용자는 조회·추가·수정·삭제 모두 할 수 없어요.
-- 사용자 ID, IP, 제품명, 오류 메시지 원문은 저장하지 않아요.

create table if not exists public.service_logs (
  id          bigint generated always as identity primary key,
  event_name  text        not null check (event_name ~ '^[a-z][a-z_]{2,39}$'),
  level       text        not null check (level in ('info', 'warn', 'error')),
  page        text        not null check (page in ('boot', 'home', 'login', 'guide', 'sample', 'capture', 'edit', 'settings')),
  duration_ms integer     check (duration_ms between 0 and 600000),
  error_code  text        check (error_code ~ '^[a-z_]{2,20}:[a-z0-9_]{2,30}$'),
  source_loc  text        check (source_loc ~ '^[a-z-]{1,30}\.js:[0-9]{1,6}$'),
  actor_type  text        not null check (actor_type in ('visitor', 'guest', 'member')),
  occurred_at timestamptz not null,
  received_at timestamptz not null default now()
);
comment on table  public.service_logs is '서비스 로그. 개인정보와 입력 원문은 저장하지 않음. 30일 후 자동 삭제';
comment on column public.service_logs.duration_ms is '처리 시간(밀리초)';
comment on column public.service_logs.error_code  is '정해진 오류 분류. 예: db_save:pg_23514, recognize:http_429';
comment on column public.service_logs.source_loc  is '프로그램 오류가 난 우리 코드의 위치. 예: app.js:512';
comment on column public.service_logs.actor_type  is 'visitor=로그인 전, guest=익명 로그인, member=Google 로그인';
comment on column public.service_logs.occurred_at is '브라우저에서 이벤트가 발생한 시각';

create index if not exists service_logs_received_at_idx on public.service_logs (received_at desc);
create index if not exists service_logs_problem_idx on public.service_logs (occurred_at desc) where level <> 'info';

-- 요청 빈도 제한 카운터. bucket에는 되돌릴 수 없는 해시만 들어가요.
create table if not exists public.service_log_limits (
  bucket   text primary key,
  hits     integer     not null,
  reset_at timestamptz not null
);

-- RLS를 켜고 정책은 만들지 않아요 → 일반 사용자에게는 모든 행이 막혀요.
alter table public.service_logs       enable row level security;
alter table public.service_log_limits enable row level security;
-- TRUNCATE는 RLS가 막지 못해서 권한 자체를 회수해요.
revoke all on table public.service_logs, public.service_log_limits from public, anon, authenticated, service_role;
grant insert on table public.service_logs to service_role;
grant select, insert, update on table public.service_log_limits to service_role;

-- 카운터를 올리고, 한도 안이면 true
create or replace function public.hit_service_log_limit(p_bucket text, p_n integer, p_max integer, p_window interval)
returns boolean language sql security invoker set search_path = '' as $$
  insert into public.service_log_limits as l (bucket, hits, reset_at)
  values (p_bucket, p_n, now() + p_window)
  on conflict (bucket) do update set
    hits     = case when l.reset_at <= now() then excluded.hits     else least(l.hits + excluded.hits, 1000000) end,
    reset_at = case when l.reset_at <= now() then excluded.reset_at else l.reset_at end
  returning hits <= p_max;
$$;

-- 빈도 제한 확인과 저장을 한 번에 처리해요. 결과: 'ok' 또는 'limited'
create or replace function public.ingest_service_logs(p_actor_key text, p_ip_key text, p_logs jsonb)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  n integer := jsonb_array_length(p_logs);
begin
  if n < 1 or n > 20 then raise exception 'invalid batch size' using errcode = '22023'; end if;
  -- 사용자별 1분 120건 → 같은 IP 1분 300건 → 서비스 전체 하루 20,000건
  if not public.hit_service_log_limit('a:' || p_actor_key, n, 120, interval '1 minute') then return 'limited'; end if;
  if not public.hit_service_log_limit('i:' || p_ip_key,    n, 300, interval '1 minute') then return 'limited'; end if;
  if not public.hit_service_log_limit('global',            n, 20000, interval '1 day')  then return 'limited'; end if;

  insert into public.service_logs (event_name, level, page, duration_ms, error_code, source_loc, actor_type, occurred_at)
  select x.event_name, x.level, x.page, x.duration_ms, x.error_code, x.source_loc, x.actor_type, x.occurred_at
  from jsonb_to_recordset(p_logs) as x(event_name text, level text, page text, duration_ms integer,
    error_code text, source_loc text, actor_type text, occurred_at timestamptz);
  return 'ok';
end;
$$;

revoke all on function public.hit_service_log_limit(text, integer, integer, interval) from public, anon, authenticated;
revoke all on function public.ingest_service_logs(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.hit_service_log_limit(text, integer, integer, interval) to service_role;
grant execute on function public.ingest_service_logs(text, text, jsonb) to service_role;

-- 매일 한국시간 오전 4시: 30일 지난 로그와 만료된 카운터 삭제 (pg_cron은 이미 쓰고 있어요)
select cron.schedule('delete-old-service-logs', '0 19 * * *', $$
  delete from public.service_logs where received_at < now() - interval '30 days';
  delete from public.service_log_limits where reset_at < now() - interval '1 day';
$$);
