-- 목록(items)·휴지통(trash) 화면의 로그도 받아요 (2026-12-24)
alter table public.service_logs drop constraint if exists service_logs_page_check;
alter table public.service_logs add constraint service_logs_page_check
  check (page in ('boot', 'home', 'items', 'trash', 'login', 'guide', 'sample', 'capture', 'edit', 'settings'));
