-- 이청 Radio moved from ChatGPT Sites to Cloudflare Workers (2026-12-15).
-- Publish the new Radio address once as a normal history entry (restorable from 변경 이력),
-- and update the draft only where it still holds the old address. Running it again changes nothing.
do $$
declare pub public.home_publications%rowtype; next_config jsonb; new_id bigint;
  old_url text:='https://cheongla-radio.logincj.chatgpt.site/';
  new_url text:='https://icheong-radio.icheong.workers.dev/';
begin
  select p.* into pub from public.home_publications p join public.home_current c on c.publication_id=p.id;
  if pub.id is not null and exists(select 1 from jsonb_array_elements(pub.config->'services') s where s->>'id'='radio' and s->>'url'=old_url) then
    next_config:=jsonb_set(pub.config,'{services}',(select jsonb_agg(case when s->>'id'='radio' and s->>'url'=old_url then jsonb_set(s,'{url}',to_jsonb(new_url)) else s end order by o)
      from jsonb_array_elements(pub.config->'services') with ordinality t(s,o)));
    next_config:=home_private.validate_config(next_config);
    insert into public.home_publications(config,published_by,administrator,memo,previous_id,changed)
      values(next_config,null,coalesce((select display_name from public.home_admins where active limit 1),'원장'),'이청 Radio 새 주소 (Cloudflare)',pub.id,
        coalesce((select array_agg(key order by key) from jsonb_each(next_config) where value is distinct from pub.config->key),'{}'))
      returning id into new_id;
    update public.home_current set publication_id=new_id;
  end if;
  update public.home_drafts d set config=jsonb_set(d.config,'{services}',(select jsonb_agg(case when s->>'id'='radio' and s->>'url'=old_url then jsonb_set(s,'{url}',to_jsonb(new_url)) else s end order by o)
      from jsonb_array_elements(d.config->'services') with ordinality t(s,o))),version=version+1,updated_at=now()
    where exists(select 1 from jsonb_array_elements(d.config->'services') s where s->>'id'='radio' and s->>'url'=old_url);
end;
$$;
