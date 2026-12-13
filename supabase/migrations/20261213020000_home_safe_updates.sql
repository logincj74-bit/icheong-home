-- Explicit singleton predicates required by production PostgREST safeupdate.
create or replace function public.home_admin_save(p_config jsonb,p_version bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare draft public.home_drafts%rowtype; clean jsonb;
begin
  perform home_private.require_admin();
  select * into draft from public.home_drafts where singleton for update;
  if p_version is distinct from draft.version then raise exception using errcode='40001',message='home_version_conflict',hint='다른 기기에서 저장한 변경사항이 있습니다. 최신 내용을 확인해 주세요.'; end if;
  clean:=home_private.validate_config(p_config);
  update public.home_drafts set config=clean,version=version+1,updated_at=now(),updated_by=auth.uid() where singleton;
  return public.home_admin_read();
end;
$$;

create or replace function public.home_admin_publish(p_version bigint,p_memo text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare draft public.home_drafts%rowtype; clean jsonb; prior public.home_publications%rowtype; pub bigint; changes text[];
begin
  perform home_private.require_admin();
  select * into draft from public.home_drafts where singleton for update;
  if p_version is distinct from draft.version then raise exception using errcode='40001',message='home_version_conflict',hint='다른 기기에서 저장한 변경사항이 있습니다. 최신 내용을 확인해 주세요.'; end if;
  if length(coalesce(p_memo,''))>500 then raise exception using errcode='23514',message='invalid_memo'; end if;
  clean:=home_private.validate_config(draft.config);
  select p.* into prior from public.home_publications p join public.home_current c on c.publication_id=p.id;
  select array_agg(key order by key) into changes from jsonb_each(clean) where value is distinct from prior.config->key;
  insert into public.home_publications(config,published_by,administrator,memo,previous_id,changed)
    select clean,auth.uid(),display_name,coalesce(p_memo,''),prior.id,coalesce(changes,'{}') from public.home_admins where user_id=auth.uid() returning id into pub;
  update public.home_current set publication_id=pub where singleton;
  update public.home_assets set published=true where id=(clean->'background'->>'assetId')::uuid;
  update public.home_drafts set version=version+1,updated_at=now(),updated_by=auth.uid() where singleton;
  return public.home_admin_read();
end;
$$;

create or replace function public.home_admin_restore(p_id bigint,p_version bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare draft public.home_drafts%rowtype; restored jsonb;
begin
  perform home_private.require_admin();
  select * into draft from public.home_drafts where singleton for update;
  if p_version is distinct from draft.version then raise exception using errcode='40001',message='home_version_conflict',hint='다른 기기에서 저장한 변경사항이 있습니다. 최신 내용을 확인해 주세요.'; end if;
  select config into restored from public.home_publications where id=p_id;
  if restored is null then raise exception using errcode='P0002',message='publication_not_found'; end if;
  update public.home_drafts set config=restored,version=version+1,updated_at=now(),updated_by=auth.uid() where singleton;
  return public.home_admin_read();
end;
$$;
