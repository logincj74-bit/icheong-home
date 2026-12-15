-- Runs after 20261215060000_home_radio_service.sql.
do $$
declare cfg jsonb; ids text;
begin
  cfg:=public.home_public_read()->'config';
  select string_agg(s->>'id',',' order by o) into ids from jsonb_array_elements(cfg->'services') with ordinality as t(s,o);
  if ids is distinct from 'edu,trip,radio' then raise exception 'FAIL order %',ids; end if;
  if position('이청 Radio' in cfg->>'introBody')=0 and position('이청 Trip과 이청 Edu를' in cfg->>'introBody')>0 then raise exception 'FAIL intro'; end if;
  if (select memo from public.home_publications p join public.home_current c on c.publication_id=p.id) <> '메뉴 정리: 이청 Edu · 이청 Trip · 이청 Radio' then raise exception 'FAIL memo'; end if;
  if not exists(select 1 from jsonb_array_elements((select config from public.home_drafts)->'services') s where s->>'id'='radio') then raise exception 'FAIL draft'; end if;
  -- Older two-service history stays valid for restore.
  perform home_private.validate_config(jsonb_set(cfg,'{services}',(select jsonb_agg(s) from jsonb_array_elements(cfg->'services') s where s->>'id'<>'radio')));
  begin perform home_private.validate_config(jsonb_set(cfg,'{services,2,id}','"other"')); raise exception 'FAIL unknown id'; exception when check_violation then null; end;
  begin perform home_private.validate_config(jsonb_set(cfg,'{services,2,url}','"javascript:alert(1)"')); raise exception 'FAIL radio url'; exception when check_violation then null; end;
end;
$$;
-- Running the migration twice publishes nothing new.
