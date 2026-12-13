-- Homepage-only objects. Edu/Trip tables and policies are not changed.
create schema home_private;
revoke all on schema home_private from public;
create table public.home_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  singleton boolean not null default true unique check(singleton),
  display_name text not null default '원장', active boolean not null default true
);
create table public.home_assets (
  id uuid primary key, desktop_path text not null unique, mobile_path text not null unique,
  width integer not null check(width between 1 and 2400), height integer not null check(height between 1 and 2400),
  bytes integer not null check(bytes between 1 and 10485760),
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(), published boolean not null default false
);
create table public.home_publications (
  id bigint generated always as identity primary key, config jsonb not null,
  published_by uuid references auth.users(id) on delete set null,
  administrator text not null, published_at timestamptz not null default now(),
  memo text not null default '', changed text[] not null default '{}', previous_id bigint references public.home_publications(id)
);
create table public.home_current (
  singleton boolean primary key default true check(singleton), publication_id bigint not null references public.home_publications(id)
);
create table public.home_drafts (
  singleton boolean primary key default true check(singleton), config jsonb not null,
  version bigint not null default 1, updated_at timestamptz not null default now(), updated_by uuid references auth.users(id) on delete set null
);
alter table public.home_admins enable row level security;
alter table public.home_assets enable row level security;
alter table public.home_publications enable row level security;
alter table public.home_current enable row level security;
alter table public.home_drafts enable row level security;
revoke all on public.home_admins, public.home_assets, public.home_publications, public.home_current, public.home_drafts from anon, authenticated;
grant all on public.home_assets to service_role;

create function home_private.is_admin() returns boolean
language sql stable security definer set search_path='' as $$
select exists(select 1 from public.home_admins where user_id=auth.uid() and active);
$$;
create function home_private.require_admin() returns void
language plpgsql stable security definer set search_path='' as $$
begin if not home_private.is_admin() then raise exception using errcode='42501',message='home_admin_required'; end if; end;
$$;
create function home_private.text_value(value jsonb, minimum integer, maximum integer) returns text
language plpgsql immutable set search_path='' as $$
declare result text;
begin
  if jsonb_typeof(value) is distinct from 'string' then raise exception using errcode='23514',message='invalid_text'; end if;
  result:=btrim(value#>>'{}', E' \t\n\r');
  if char_length(result) not between minimum and maximum then raise exception using errcode='23514',message='invalid_text_length'; end if;
  return result;
end;
$$;
create function home_private.validate_config(value jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; services jsonb:='[]'; item jsonb; bg jsonb; url text; email text; asset uuid; n numeric;
begin
  if jsonb_typeof(value) is distinct from 'object' then raise exception using errcode='23514',message='invalid_config'; end if;
  email:=home_private.text_value(value->'email',3,254);
  if email !~ '^[A-Za-z0-9.!#$%&''*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then raise exception using errcode='23514',message='invalid_email'; end if;
  bg:=value->'background';
  if jsonb_typeof(bg) is distinct from 'object' or coalesce(bg->>'fit','') not in ('cover','contain') then raise exception using errcode='23514',message='invalid_background'; end if;
  foreach url in array array['x','y'] loop
    if jsonb_typeof(bg->url) is distinct from 'number' then raise exception using errcode='23514',message='invalid_position'; end if;
    n:=(bg->>url)::numeric;
    if n<0 or n>100 then raise exception using errcode='23514',message='invalid_position'; end if;
  end loop;
  if not (bg ? 'assetId') then raise exception using errcode='23514',message='asset_required'; end if;
  begin asset:=(bg->>'assetId')::uuid; exception when invalid_text_representation then raise exception using errcode='23514',message='invalid_asset'; end;
  if asset is not null and not exists(select 1 from public.home_assets a where a.id=asset
    and exists(select 1 from storage.objects where bucket_id='home-images' and name=a.desktop_path)
    and exists(select 1 from storage.objects where bucket_id='home-images' and name=a.mobile_path)) then
    raise exception using errcode='23514',message='image_not_ready';
  end if;
  if jsonb_typeof(value->'services') is distinct from 'array' or jsonb_array_length(value->'services')<>2 then raise exception using errcode='23514',message='invalid_services'; end if;
  if (select array_agg(s->>'id' order by s->>'id') from jsonb_array_elements(value->'services') s) is distinct from array['edu','trip'] then raise exception using errcode='23514',message='invalid_services'; end if;
  for item in select * from jsonb_array_elements(value->'services') loop
    url:=home_private.text_value(item->'url',8,2000);
    if url !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*(:[0-9]{1,5})?([/?#][^[:space:]]*)?$' or url ~ E'[\\\\[:space:]]' or jsonb_typeof(item->'visible') is distinct from 'boolean' then
      raise exception using errcode='23514',message='invalid_service_link';
    end if;
    services:=services||jsonb_build_array(jsonb_build_object('id',item->>'id','name',home_private.text_value(item->'name',1,60),
      'description',home_private.text_value(item->'description',0,500),'buttonLabel',home_private.text_value(item->'buttonLabel',1,40),'url',url,'visible',(item->>'visible')::boolean));
  end loop;
  result:=jsonb_build_object('brand',home_private.text_value(value->'brand',1,60),
    'introTitle',home_private.text_value(value->'introTitle',0,120),'introBody',home_private.text_value(value->'introBody',0,2000),
    'email',email,'background',jsonb_build_object('assetId',asset,'x',(bg->>'x')::numeric,'y',(bg->>'y')::numeric,'fit',bg->>'fit'),'services',services);
  return result;
end;
$$;
create function home_private.asset_info(config jsonb) returns jsonb
language sql stable security definer set search_path='' as $$
select jsonb_build_object('id',id,'desktop_path',desktop_path,'mobile_path',mobile_path) from public.home_assets where id=(config->'background'->>'assetId')::uuid;
$$;
create function public.home_admin_context() returns jsonb
language sql stable security definer set search_path='' as $$
select jsonb_build_object('is_admin',home_private.is_admin(),'name',(select display_name from public.home_admins where user_id=auth.uid() and active));
$$;
create function public.home_public_read() returns jsonb
language sql stable security definer set search_path='' as $$
select jsonb_build_object('version',p.id,'config',p.config,'published_at',p.published_at,'asset',home_private.asset_info(p.config))
from public.home_current c join public.home_publications p on p.id=c.publication_id;
$$;
create function public.home_admin_read() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform home_private.require_admin();
  select jsonb_build_object('version',d.version,'config',d.config,'updated_at',d.updated_at,'asset',home_private.asset_info(d.config),'publication',public.home_public_read()) into result from public.home_drafts d;
  return result;
end;
$$;
create function public.home_admin_save(p_config jsonb,p_version bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare draft public.home_drafts%rowtype; clean jsonb;
begin
  perform home_private.require_admin();
  select * into draft from public.home_drafts for update;
  if p_version is distinct from draft.version then raise exception using errcode='40001',message='home_version_conflict',hint='다른 기기에서 저장한 변경사항이 있습니다. 최신 내용을 확인해 주세요.'; end if;
  clean:=home_private.validate_config(p_config);
  update public.home_drafts set config=clean,version=version+1,updated_at=now(),updated_by=auth.uid();
  return public.home_admin_read();
end;
$$;
create function public.home_admin_publish(p_version bigint,p_memo text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare draft public.home_drafts%rowtype; clean jsonb; prior public.home_publications%rowtype; pub bigint; changes text[];
begin
  perform home_private.require_admin();
  select * into draft from public.home_drafts for update;
  if p_version is distinct from draft.version then raise exception using errcode='40001',message='home_version_conflict',hint='다른 기기에서 저장한 변경사항이 있습니다. 최신 내용을 확인해 주세요.'; end if;
  if length(coalesce(p_memo,''))>500 then raise exception using errcode='23514',message='invalid_memo'; end if;
  clean:=home_private.validate_config(draft.config);
  select p.* into prior from public.home_publications p join public.home_current c on c.publication_id=p.id;
  select array_agg(key order by key) into changes from jsonb_each(clean) where value is distinct from prior.config->key;
  insert into public.home_publications(config,published_by,administrator,memo,previous_id,changed)
    select clean,auth.uid(),display_name,coalesce(p_memo,''),prior.id,coalesce(changes,'{}') from public.home_admins where user_id=auth.uid() returning id into pub;
  update public.home_current set publication_id=pub;
  update public.home_assets set published=true where id=(clean->'background'->>'assetId')::uuid;
  update public.home_drafts set version=version+1,updated_at=now(),updated_by=auth.uid();
  return public.home_admin_read();
end;
$$;
create function public.home_admin_history(p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform home_private.require_admin();
  select coalesce(jsonb_agg(row),'[]') into result from (
    select p.id,p.published_at,p.administrator,p.memo,p.changed,p.config,home_private.asset_info(p.config) as asset,
      p.id=c.publication_id as current from public.home_publications p cross join public.home_current c
    order by p.id desc limit 20 offset greatest(coalesce(p_offset,0),0)
  ) row;
  return result;
end;
$$;
create function public.home_admin_restore(p_id bigint,p_version bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare draft public.home_drafts%rowtype; restored jsonb;
begin
  perform home_private.require_admin();
  select * into draft from public.home_drafts for update;
  if p_version is distinct from draft.version then raise exception using errcode='40001',message='home_version_conflict',hint='다른 기기에서 저장한 변경사항이 있습니다. 최신 내용을 확인해 주세요.'; end if;
  select config into restored from public.home_publications where id=p_id;
  if restored is null then raise exception using errcode='P0002',message='publication_not_found'; end if;
  update public.home_drafts set config=restored,version=version+1,updated_at=now(),updated_by=auth.uid();
  return public.home_admin_read();
end;
$$;
create function public.home_image_readable(p_path text) returns boolean
language sql stable security definer set search_path='' as $$
select home_private.is_admin() or exists(select 1 from public.home_assets where published and (desktop_path=p_path or mobile_path=p_path));
$$;
revoke all on all functions in schema home_private from public,anon,authenticated;
revoke all on function public.home_admin_context(),public.home_public_read(),public.home_admin_read(),public.home_admin_save(jsonb,bigint),public.home_admin_publish(bigint,text),public.home_admin_history(integer),public.home_admin_restore(bigint,bigint),public.home_image_readable(text) from public,anon,authenticated;
grant execute on function public.home_public_read(),public.home_image_readable(text) to anon,authenticated;
grant execute on function public.home_admin_context(),public.home_admin_read(),public.home_admin_save(jsonb,bigint),public.home_admin_publish(bigint,text),public.home_admin_history(integer),public.home_admin_restore(bigint,bigint) to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('home-images','home-images',false,10485760,array['image/webp']);
create policy home_images_read on storage.objects for select to anon,authenticated using(bucket_id='home-images' and public.home_image_readable(name));

-- Initial static homepage snapshot. No owner is granted automatically.
with initial as (
  insert into public.home_publications(config,administrator,memo,changed)
  values('{"brand":"이청(以聽)","introTitle":"들음으로써 마음을 얻는다","introBody":"이청닷컴(icheong.com)은 이청 Trip과 이청 Edu를 만나는 이청의 공식 홈페이지입니다.\n이청은 이청득심(以聽得心)에서 왔습니다. 귀 기울여 들을 때 비로소 사람의 마음을 얻는다는 뜻입니다.\n함께 떠날 사람의 바람을 먼저 듣고, 배우는 사람의 질문을 먼저 듣습니다. 그렇게 들은 이야기를 차곡차곡 기록해 오래 남깁니다.","email":"logincj74@gmail.com","background":{"assetId":null,"x":50,"y":57,"fit":"cover"},"services":[{"id":"trip","name":"이청 Trip","description":"함께 떠나고, 오래 남기는 여행 기록.","buttonLabel":"이청 Trip 열기 ›","url":"https://logincj74-bit.github.io/travel-app/","visible":true},{"id":"edu","name":"이청 Edu","description":"대학 입시정보와 모의고사 기록을 한곳에서 관리하는 서비스입니다.","buttonLabel":"이청 Edu 체험판 열기 ›","url":"https://logincj74-bit.github.io/icheong-edu/","visible":true}]}'::jsonb,'초기 홈페이지','기존 겨울 홈페이지 보존',array['initial']) returning id,config
), current_insert as (
  insert into public.home_current(publication_id) select id from initial
)
insert into public.home_drafts(config) select config from initial;
