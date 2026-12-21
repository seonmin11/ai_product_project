-- =====================================================================
-- 보유기간에 따른 자동 삭제 (pg_cron, 2026-12-18 적용)
-- cron 시간은 UTC 기준입니다. 18시 = 한국시간 새벽 3시
-- =====================================================================

create extension if not exists pg_cron;

-- AI 인식 기록: 90일 보관 후 삭제 (매일 한국시간 03:00)
select cron.schedule(
  'delete-old-recognition-logs',
  '0 18 * * *',
  $$delete from public.recognition_logs where created_at < now() - interval '90 days'$$
);

-- 익명 사용자: 가입 30일 후 삭제 (매일 한국시간 03:30)
-- 삭제되면 그 사용자의 products, recognition_logs도 CASCADE로 함께 삭제됩니다.
select cron.schedule(
  'delete-stale-anon-users',
  '30 18 * * *',
  $$delete from auth.users where is_anonymous and created_at < now() - interval '30 days'$$
);

-- 확인:  select jobname, schedule, active from cron.job;
-- 해제:  select cron.unschedule('작업이름');
