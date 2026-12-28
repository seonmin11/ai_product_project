# 관리자 대시보드 (`/admin`)

관리자로 등록된 Google 계정으로 로그인하면 앱의 **설정 → 관리자 대시보드 열기**나 주소 `/admin`으로 들어가요.

## 접근 차단

`/admin` 화면 파일은 누구나 열 수 있지만 로그 데이터는 들어 있지 않아요. 데이터는 아래 DB 함수가 `is_admin()`으로 확인한 뒤에만 보내요.

| 함수 | 하는 일 |
|---|---|
| `is_admin()` | 지금 로그인한 본인이 관리자인지만 알려 줘요 |
| `admin_dashboard_summary(p_days)` | 카드·그래프용 집계 (1~90일, 한국 시간) |
| `admin_recent_logs(p_limit, p_level, p_hide_page_views)` | 최근 로그 (최대 200건) |

`service_role` 키는 쓰지 않아요.

## 관리자 등록

Supabase SQL Editor에서 이메일을 바꿔 실행해요. 이메일이 들어간 SQL은 저장소에 올리지 마세요.

```sql
insert into public.admins (user_id)
select id from auth.users where email = '관리자 이메일' and not is_anonymous;
```

앱에서 탈퇴하면 관리자 등록도 함께 지워져요.

## 로그인 후 `/admin`으로 돌아오기

Supabase → Authentication → URL Configuration → Redirect URLs에 `https://cosmetic-alarm.vercel.app/admin`이 허용돼 있어야 해요. 없으면 로그인은 되지만 앱 첫 화면으로 가요. 그때는 `/admin`을 다시 열면 돼요.
