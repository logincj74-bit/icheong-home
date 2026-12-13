-- ICHEONG ONE ID: 이청닷컴 관리자 권한의 세션·활성 검사 (테스트 DB 전용)
\set ON_ERROR_STOP on
insert into auth.users(id) values ('44444444-4444-4444-4444-444444444444'), ('55555555-5555-5555-5555-555555555555');
insert into public.home_admins(user_id, display_name) values ('44444444-4444-4444-4444-444444444444', '원장');
insert into auth.sessions(id, user_id, not_after) values
  ('44444444-0000-0000-0000-000000000002', '44444444-4444-4444-4444-444444444444', now() - interval '1 minute');
set role authenticated;
-- 살아 있는 세션: 관리자
set request.jwt.claims='{"sub":"44444444-4444-4444-4444-444444444444","session_id":"44444444-4444-4444-4444-444444444444"}';
do $$ begin assert (public.home_admin_context()->>'is_admin')::boolean, '원장 세션'; end $$;
-- 폐기(없음)·만료·남의 세션·session_id 없음: 관리자 아님, 관리자 RPC 거부
do $$
declare c text;
begin
  foreach c in array array[
    '{"sub":"44444444-4444-4444-4444-444444444444","session_id":"44444444-0000-0000-0000-0000000000ff"}',
    '{"sub":"44444444-4444-4444-4444-444444444444","session_id":"44444444-0000-0000-0000-000000000002"}',
    '{"sub":"44444444-4444-4444-4444-444444444444","session_id":"55555555-5555-5555-5555-555555555555"}',
    '{"sub":"44444444-4444-4444-4444-444444444444"}'] loop
    perform set_config('request.jwt.claims', c, true);
    assert not (public.home_admin_context()->>'is_admin')::boolean, '세션 거부: ' || c;
    begin perform public.home_admin_read(); raise exception 'FAIL 관리자 읽기 %', c;
    exception when insufficient_privilege then null; end;
  end loop;
end $$;
reset role;
-- 비활성 관리자: 살아 있는 세션이어도 거부
update public.home_admins set active = false where user_id = '44444444-4444-4444-4444-444444444444';
set role authenticated;
set request.jwt.claims='{"sub":"44444444-4444-4444-4444-444444444444","session_id":"44444444-4444-4444-4444-444444444444"}';
do $$ begin
  assert not (public.home_admin_context()->>'is_admin')::boolean, '비활성 관리자';
  begin perform public.home_admin_read(); raise exception 'FAIL 비활성 관리자 읽기'; exception when insufficient_privilege then null; end;
end $$;
reset role;
-- 다른 기기 로그아웃(세션 삭제) 뒤 그 토큰 거부
update public.home_admins set active = true where user_id = '44444444-4444-4444-4444-444444444444';
delete from auth.sessions where id = '44444444-4444-4444-4444-444444444444';
set role authenticated;
do $$ begin
  assert not (public.home_admin_context()->>'is_admin')::boolean, '세션 삭제 후';
end $$;
reset role;
delete from public.home_admins where user_id = '44444444-4444-4444-4444-444444444444';  -- 다음 검사(단일 관리자)와 겹치지 않게 정리
select 'home one id test: PASS';
