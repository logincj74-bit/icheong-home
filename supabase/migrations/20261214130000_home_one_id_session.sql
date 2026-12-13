-- ICHEONG ONE ID: 이청닷컴 관리자 권한에 "살아 있는 로그인 세션" 조건 추가
-- 전제: main 85cb13a 기준 (home_content_management, home_safe_updates, home_jpeg_support 적용 완료). 기존 마이그레이션은 다시 실행하지 않는다.
-- Supabase 는 auth.sessions 행을 지워도(로그아웃·비밀번호 변경 후 다른 기기 로그아웃) 이미 발급된 access token 을 만료 전까지 받아 준다.
-- 그래서 관리자 판단(home_private.is_admin)에 토큰의 session_id 가 아직 auth.sessions 에 있는지를 더한다.
-- home_private.is_admin 을 쓰는 모든 관리자 RPC·home_admin_context·home-image Edge Function 권한 확인에 함께 적용된다.
-- 활성(active) 관리자만 허용하는 기존 조건은 그대로. 이메일·메타데이터는 쓰지 않는다. 표·RLS·권한 변경 없음.
-- 되돌리기:
--   create or replace function home_private.is_admin() returns boolean language sql stable security definer set search_path='' as $f$
--   select exists(select 1 from public.home_admins where user_id=auth.uid() and active); $f$;
begin;
create or replace function home_private.is_admin() returns boolean
language sql stable security definer set search_path='' as $$
select exists(select 1 from public.home_admins where user_id=auth.uid() and active)
   and exists(select 1 from auth.sessions s join auth.users u on u.id = s.user_id
              where s.user_id = auth.uid() and coalesce(u.is_anonymous, false) = false
                and s.id::text = coalesce(auth.jwt() ->> 'session_id', '')
                and (s.not_after is null or s.not_after > now()));
$$;
commit;
