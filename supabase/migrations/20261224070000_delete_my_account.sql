-- 탈퇴: 로그인한 사람이 자기 계정을 지워요 (2026-12-24)
-- auth.users에서 계정을 지우면 products, push_subscriptions, recognition_logs의 내 자료도 함께 지워져요(on delete cascade).
-- 지울 계정은 로그인 토큰(auth.uid())으로만 정해요. 값을 받지 않아서 다른 사람 계정은 지울 수 없어요.
-- 앞으로 사진 파일을 저장하게 되면 파일도 함께 지우도록 바꿔야 해요.
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = ''
as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  delete from auth.users where id = me;
  if not found then raise exception 'account not found' using errcode = 'P0002'; end if;
end $$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
