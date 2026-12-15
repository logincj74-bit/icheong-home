-- Runs after 20261215150000_home_radio_cloudflare_url.sql.
do $$
declare cfg jsonb:=public.home_public_read()->'config';
begin
  if (select s->>'url' from jsonb_array_elements(cfg->'services') s where s->>'id'='radio') <> 'https://icheong-radio.icheong.workers.dev/' then raise exception 'FAIL published radio url'; end if;
  if (select string_agg(s->>'id',',' order by o) from jsonb_array_elements(cfg->'services') with ordinality t(s,o)) <> 'edu,trip,radio' then raise exception 'FAIL order'; end if;
  if (select memo from public.home_publications p join public.home_current c on c.publication_id=p.id) <> '이청 Radio 새 주소 (Cloudflare)' then raise exception 'FAIL memo'; end if;
  if exists(select 1 from jsonb_array_elements((select config from public.home_drafts)->'services') s where s->>'url' like '%chatgpt.site%') then raise exception 'FAIL draft'; end if;
end;
$$;
