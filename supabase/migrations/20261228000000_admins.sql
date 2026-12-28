-- 관리자 명단과 확인 함수 (2026-12-28 운영 프로젝트에 적용함)
-- 관리자 등록은 저장소에 남기지 않고 SQL Editor에서 직접 해요. 방법은 docs/admin-dashboard.md
create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
comment on table public.admins is '관리자 명단. 계정 ID만 저장하며 앱(anon, authenticated)에서는 읽기·쓰기 불가';

alter table public.admins enable row level security;
revoke all on table public.admins from public, anon, authenticated, service_role;

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admins a where a.user_id = (select auth.uid())
  );
$$;
comment on function public.is_admin() is '현재 로그인한 본인이 관리자인지 여부만 반환';

revoke all on function public.is_admin() from public, anon, service_role;
grant execute on function public.is_admin() to authenticated;
