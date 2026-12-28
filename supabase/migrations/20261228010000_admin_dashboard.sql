-- 관리자 대시보드 집계 함수 (2026-12-28 운영 프로젝트에 적용함). 먼저 20261228000000_admins.sql을 실행해야 해요
create function public.admin_dashboard_summary(p_days integer default 14)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_from_date date;
  v_from timestamptz;
  v_result jsonb;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if p_days is null or p_days < 1 or p_days > 90 then
    raise exception 'p_days must be between 1 and 90' using errcode = '22023';
  end if;

  v_from_date := v_today - (p_days - 1);
  v_from := v_from_date::timestamp at time zone 'Asia/Seoul';

  select jsonb_build_object(
    'generated_at', now(),
    'timezone', 'Asia/Seoul',
    'days', p_days,
    'from_date', v_from_date,
    'to_date', v_today,
    'errors_24h', jsonb_build_object(
      'count', (select count(*) from public.service_logs
                where level = 'error' and occurred_at >= now() - interval '24 hours'),
      'by_code', (select coalesce(jsonb_agg(jsonb_build_object(
                    'error_code', c.code, 'count', c.n, 'last_at', c.last_at) order by c.n desc, c.last_at desc), '[]'::jsonb)
                  from (select coalesce(error_code, '(none)') as code, count(*) as n, max(occurred_at) as last_at
                        from public.service_logs
                        where level = 'error' and occurred_at >= now() - interval '24 hours'
                        group by 1) c)
    ),
    'errors_period', jsonb_build_object(
      'count', (select count(*) from public.service_logs
                where level = 'error' and occurred_at >= v_from),
      'by_code', (select coalesce(jsonb_agg(jsonb_build_object(
                    'error_code', c.code, 'count', c.n, 'last_at', c.last_at) order by c.n desc, c.last_at desc), '[]'::jsonb)
                  from (select coalesce(error_code, '(none)') as code, count(*) as n, max(occurred_at) as last_at
                        from public.service_logs
                        where level = 'error' and occurred_at >= v_from
                        group by 1) c)
    ),
    'recognition', (select jsonb_build_object(
        'success', count(*) filter (where event_name = 'photo_recognize'),
        'not_cosmetic', count(*) filter (where event_name = 'photo_not_cosmetic'),
        'error', count(*) filter (where event_name = 'api_error' and error_code like 'recognize:%'))
      from public.service_logs where occurred_at >= v_from),
    'product_create', (select jsonb_build_object(
        'count', count(*), 'avg_duration_ms', round(avg(duration_ms)))
      from public.service_logs where event_name = 'product_create' and occurred_at >= v_from),
    'guest_today', (select count(*) from public.service_logs
      where event_name = 'login_guest' and occurred_at >= v_today::timestamp at time zone 'Asia/Seoul'),
    'daily', (select jsonb_agg(jsonb_build_object(
        'date', d.day,
        'product_create', coalesce(l.creates, 0),
        'avg_duration_ms', l.avg_ms,
        'login_guest', coalesce(l.guests, 0)) order by d.day)
      from (select v_from_date + i as day from generate_series(0, p_days - 1) i) d
      left join (select (occurred_at at time zone 'Asia/Seoul')::date as day,
                   count(*) filter (where event_name = 'product_create') as creates,
                   round(avg(duration_ms) filter (where event_name = 'product_create')) as avg_ms,
                   count(*) filter (where event_name = 'login_guest') as guests
                 from public.service_logs
                 where occurred_at >= v_from and event_name in ('product_create', 'login_guest')
                 group by 1) l on l.day = d.day)
  ) into v_result;
  return v_result;
end;
$$;
comment on function public.admin_dashboard_summary(integer) is '관리자 전용. 대시보드 지표 집계(한국 시간 기준, 최근 1~90일)';

create function public.admin_recent_logs(
  p_limit integer default 50,
  p_level text default null,
  p_hide_page_views boolean default false
)
returns table (
  id bigint, occurred_at timestamptz, event_name text, level text, page text,
  error_code text, source_loc text, duration_ms integer, actor_type text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 200 then
    raise exception 'p_limit must be between 1 and 200' using errcode = '22023';
  end if;
  if p_level is not null and p_level not in ('info', 'warn', 'error') then
    raise exception 'invalid p_level' using errcode = '22023';
  end if;

  return query
    select s.id, s.occurred_at, s.event_name, s.level, s.page,
           s.error_code, s.source_loc, s.duration_ms, s.actor_type
    from public.service_logs s
    where (p_level is null or s.level = p_level)
      and (not coalesce(p_hide_page_views, false) or s.event_name <> 'page_view')
    order by s.occurred_at desc, s.id desc
    limit p_limit;
end;
$$;
comment on function public.admin_recent_logs(integer, text, boolean) is '관리자 전용. 최근 로그 목록(최신순, 최대 200건)';

revoke all on function public.admin_dashboard_summary(integer) from public, anon, service_role;
revoke all on function public.admin_recent_logs(integer, text, boolean) from public, anon, service_role;
grant execute on function public.admin_dashboard_summary(integer) to authenticated;
grant execute on function public.admin_recent_logs(integer, text, boolean) to authenticated;
