create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid$$;
grant usage on schema auth to anon, authenticated, service_role;
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid() primary key,bucket_id text,name text,metadata jsonb);
alter table storage.objects enable row level security;
grant usage on schema storage to anon,authenticated,service_role;
grant select on storage.objects to anon,authenticated;
-- ICHEONG ONE ID 세션 검사용 (Supabase auth 의 열 일부를 흉내 낸다)
alter table auth.users add column is_anonymous boolean not null default false;
create table auth.sessions(id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade, not_after timestamptz);
create function auth.jwt() returns jsonb language sql stable as $$select nullif(current_setting('request.jwt.claims',true),'')::jsonb$$;
grant execute on function auth.jwt() to anon, authenticated, service_role;
-- 테스트 고정값: 회원마다 "회원 UUID = 세션 UUID"인 로그인 세션 하나
create function auth.stub_default_session() returns trigger language plpgsql as $$
begin insert into auth.sessions(id, user_id) values (new.id, new.id) on conflict do nothing; return new; end $$;
create trigger stub_default_session after insert on auth.users for each row execute function auth.stub_default_session();
