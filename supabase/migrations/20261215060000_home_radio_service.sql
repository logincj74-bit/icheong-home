-- 2026-12-15 이청닷컴 세 갈래: 이청 Edu · 이청 Trip · 이청 Radio.
-- Allow an optional third service 'radio'. Two-service configs (edu,trip) stay valid for restoring old history.
create or replace function home_private.validate_config(value jsonb) returns jsonb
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
  if jsonb_typeof(value->'services') is distinct from 'array' or jsonb_array_length(value->'services') not in (2,3) then raise exception using errcode='23514',message='invalid_services'; end if;
  if (select array_agg(s->>'id' order by s->>'id') from jsonb_array_elements(value->'services') s) not in (array['edu','trip'],array['edu','radio','trip']) then raise exception using errcode='23514',message='invalid_services'; end if;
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

-- Publish the new menu order once (Edu → Trip → Radio) as a normal history entry, so it can be restored from 변경 이력.
do $$
declare pub public.home_publications%rowtype; draft public.home_drafts%rowtype; next_config jsonb; next_draft jsonb; new_id bigint;
  radio jsonb:=jsonb_build_object('id','radio','name','이청 Radio','description','문화와 콘텐츠를 전하는 이청의 라디오입니다.',
    'buttonLabel','이청 Radio 열기 ›','url','https://cheongla-radio.logincj.chatgpt.site/','visible',true);
begin
  select p.* into pub from public.home_publications p join public.home_current c on c.publication_id=p.id;
  if pub.id is null or exists(select 1 from jsonb_array_elements(pub.config->'services') s where s->>'id'='radio') then return; end if;
  next_config:=jsonb_set(pub.config,'{services}',(select jsonb_agg(s order by case s->>'id' when 'edu' then 1 else 2 end) from jsonb_array_elements(pub.config->'services') s)||jsonb_build_array(radio));
  next_config:=jsonb_set(next_config,'{introBody}',to_jsonb(replace(next_config->>'introBody','이청 Trip과 이청 Edu를','이청 Edu·이청 Trip·이청 Radio를')));
  next_config:=home_private.validate_config(next_config);
  insert into public.home_publications(config,published_by,administrator,memo,previous_id,changed)
    values(next_config,null,coalesce((select display_name from public.home_admins where active limit 1),'원장'),'메뉴 정리: 이청 Edu · 이청 Trip · 이청 Radio',pub.id,
      coalesce((select array_agg(key order by key) from jsonb_each(next_config) where value is distinct from pub.config->key),'{}'))
    returning id into new_id;
  update public.home_current set publication_id=new_id;
  select * into draft from public.home_drafts for update;
  if draft.config=pub.config then next_draft:=next_config;
  elsif not exists(select 1 from jsonb_array_elements(draft.config->'services') s where s->>'id'='radio') then
    next_draft:=jsonb_set(draft.config,'{services}',(draft.config->'services')||jsonb_build_array(radio));
  else next_draft:=draft.config; end if;
  update public.home_drafts set config=next_draft,version=version+1,updated_at=now();
end;
$$;
