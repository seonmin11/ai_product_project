-- =====================================================================
-- RLS(행 단위 보안) 정책과 Data API 권한
-- 원칙: 참조용 테이블은 누구나 읽기만, 사용자 데이터는 본인 것만
-- 익명 로그인 사용자도 authenticated 역할로 접근합니다.
-- =====================================================================

-- 1) RLS 켜기 -------------------------------------------------------------
alter table public.categories       enable row level security;
alter table public.obf_products     enable row level security;
alter table public.pao_evidence     enable row level security;
alter table public.products         enable row level security;
alter table public.recognition_logs enable row level security;

-- 2) 참조용 테이블: 읽기만 -------------------------------------------------
create policy "read categories"   on public.categories   for select to anon, authenticated using (true);
create policy "read obf products" on public.obf_products for select to anon, authenticated using (true);
create policy "read evidence"     on public.pao_evidence for select to anon, authenticated using (true);

-- 3) products: 본인 행만 조회·추가·수정·삭제 -------------------------------
create policy "own products select" on public.products for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "own products insert" on public.products for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "own products update" on public.products for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "own products delete" on public.products for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 4) recognition_logs: 본인 기록만 조회·추가 -------------------------------
create policy "own logs select" on public.recognition_logs for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "own logs insert" on public.recognition_logs for insert to authenticated
  with check ((select auth.uid()) = user_id);

-- 5) Data API 권한 (정책과 같은 범위만 허용, 2026-12-18 적용) ---------------
grant usage on schema public to anon, authenticated;
grant select on public.categories   to anon, authenticated;
grant select on public.obf_products to anon, authenticated;
grant select on public.pao_evidence to anon, authenticated;
grant select, insert, update, delete on public.products to authenticated;
grant select, insert on public.recognition_logs to authenticated;
grant usage, select on all sequences in schema public to authenticated;
