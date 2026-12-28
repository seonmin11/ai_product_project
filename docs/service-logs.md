# 서비스 로그 배포와 확인 방법

앱(`sendLog()`) → Edge Function(`service-logs`) → DB 함수(`ingest_service_logs`) → `service_logs` 테이블 순서로 저장해요.
일반 사용자는 테이블을 읽거나 쓸 수 없고, 로그는 Supabase 대시보드와 관리자 화면([`/admin`](admin-dashboard.md))에서만 봐요.

## 기록하는 것

| 이벤트 | 언제 | 처리 시간 |
|---|---|---|
| `page_view` | 화면이 바뀔 때 (boot·home·items·trash·login·guide·sample·capture·edit·settings). items는 메뉴의 홈, home은 정보예요 | 첫 화면만 |
| `login_google_start`, `login_guest`, `logout` | 로그인 시작, 로그인 없이 등록하기, 로그아웃 | `login_guest`만 |
| `photo_recognize`, `photo_not_cosmetic` | 사진 인식 성공, 화장품이 아니라는 결과 | O |
| `product_create`, `product_update`, `sample_fill` | 제품 기록이 실제로 저장된 뒤 | O |
| `product_trash`, `product_restore`, `product_purge` | 휴지통으로 옮기기, 되돌리기, 완전히 삭제 (여러 개를 한 번에 해도 1건) | O |
| `push_enable`, `push_disable`, `push_test` | 알림 켜기·끄기·테스트 | 끄기 제외 |
| `api_error` | 서버·DB·AI 요청 실패. `error_code`에 분류만 (예: `recognize:http_429`) | 사진 인식만 |
| `js_error` | 앱 코드 오류. 종류와 파일·줄 번호만 (예: `js:typeerror`, `app.js:512`) | |

남기지 않는 것: 제품명, 사진, 입력한 날짜, 이메일, 사용자 ID, IP, 토큰, 키, 오류 메시지 원문.

## 배포 (이 순서대로)

> 2026-12-24에 1번과 2번은 운영 프로젝트에 적용했어요. 허용 목록을 바꿀 때만 다시 하면 돼요.

1. **DB**: Supabase 대시보드 → SQL Editor에 `supabase/migrations/`의 서비스 로그 SQL 파일(`service_logs`가 들어간 이름) 3개를 이름 순서대로 붙여 넣고 Run.
2. **Edge Function**: 저장소 폴더에서 실행해요. `프로젝트ID`는 대시보드 주소의 `/project/` 뒤 값이에요.
   ```bash
   npx supabase login
   npx supabase functions deploy service-logs --project-ref 프로젝트ID --no-verify-jwt
   ```
   비밀 키는 Supabase가 함수에 자동으로 넣어 줘요. 어디에도 복사하지 마세요.
   앱 주소가 `https://cosmetic-alarm.vercel.app`이 아니면 허용할 주소를 등록해요.
   ```bash
   npx supabase secrets set LOG_ALLOWED_ORIGINS=https://주소1,https://주소2 --project-ref 프로젝트ID
   ```
3. **앱**: 변경 파일을 GitHub `main`에 합치면 Vercel이 배포해요. Vercel 환경변수는 바꿀 것이 없어요.

`--no-verify-jwt`는 로그인 전 방문자의 로그도 받기 위한 설정이에요. 대신 함수가 출처, 공개 키, 사용자 토큰을 직접 확인해요.

## 확인

1. 테스트: `cd app && npm install && npm test`
2. 앱에서 가이드 보기 → 로그인 없이 등록하기 → 제품 저장을 한 뒤 SQL Editor에서 확인해요.
   ```sql
   select occurred_at at time zone 'Asia/Seoul' as 발생시각, event_name, level, page, duration_ms, error_code, source_loc, actor_type
   from service_logs order by id desc limit 30;
   ```
3. 권한: 두 줄 모두 `false`여야 해요.
   ```sql
   select r as role, has_table_privilege(r, 'public.service_logs', 'select, insert, update, delete, truncate') as 접근가능
   from unnest(array['anon', 'authenticated']) r;
   ```
4. 허용 목록과 빈도 제한: 앱을 연 브라우저 콘솔에서 실행해요. 처음은 `400`, 그다음은 `200`이 이어지다가 1분에 120건을 넘으면 `429`가 나와요.
   ```js
   const c = await (await fetch('/api/config')).json();
   const post = (event_name) => fetch(c.supabaseUrl + '/functions/v1/service-logs', { method: 'POST',
     headers: { apikey: c.supabaseKey, 'Content-Type': 'application/json' },
     body: JSON.stringify({ logs: Array(20).fill({ event_name, level: 'info', page: 'home', occurred_at: new Date().toISOString() }) }) }).then((r) => r.status);
   console.log(await post('hack'));
   for (let i = 0; i < 7; i++) console.log(await post('page_view'));
   ```
5. 장애 확인: 개발자 도구 Network에서 `service-logs`를 차단(Block request URL)하고 제품을 등록해요. 평소처럼 저장되면 정상이에요.

## 남용 방지

| 단계 | 내용 |
|---|---|
| 앱 | 한 번 열 때 200건까지, 같은 오류는 30초에 한 번, 3번 연속 실패하면 전송 중단 |
| 함수 | 앱 주소만 허용, 16KB·20건 제한, 이벤트·레벨·화면·오류 분류 허용 목록, 모르는 필드가 있으면 버림 |
| DB | 사용자(로그인 전은 IP) 1분 120건, IP 1분 300건, 전체 하루 20,000건. IP와 사용자 ID는 매일 바뀌는 해시로만 카운트 |
| 보관 | 로그 30일, 카운터는 만료 하루 뒤 삭제 |

공개 키와 출처는 브라우저 밖에서 흉내 낼 수 있어요. 그래서 이 둘은 신원 확인이 아니라 거르는 단계이고, 저장량은 DB 한도가 막아요.

## 되돌리기

앱 변경을 되돌리면 전송이 바로 멈춰요. 서버까지 지우려면 아래를 실행해요. (쌓인 로그도 지워져요)

```sql
select cron.unschedule('delete-old-service-logs');
drop function public.ingest_service_logs(text, text, jsonb);
drop function public.hit_service_log_limit(text, integer, integer, interval);
drop table public.service_logs, public.service_log_limits;
```
