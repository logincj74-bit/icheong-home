#!/usr/bin/env bash
set -euo pipefail
psql -v ON_ERROR_STOP=1 <<'SQL'
insert into auth.users(id) values('33333333-3333-3333-3333-333333333333');
insert into public.home_admins(user_id) values('33333333-3333-3333-3333-333333333333');
SQL
psql -v ON_ERROR_STOP=1 > /tmp/home-a.log 2>&1 <<'SQL' &
begin;
set local role authenticated;
set local request.jwt.claims='{"sub":"33333333-3333-3333-3333-333333333333","session_id":"33333333-3333-3333-3333-333333333333"}';
select public.home_admin_save((public.home_admin_read()->'config'),1);
select pg_sleep(2);
commit;
SQL
first=$!
sleep 0.5
if psql -v ON_ERROR_STOP=1 > /tmp/home-b.log 2>&1 <<'SQL'
begin;
set local role authenticated;
set local request.jwt.claims='{"sub":"33333333-3333-3333-3333-333333333333","session_id":"33333333-3333-3333-3333-333333333333"}';
select public.home_admin_publish(1,'stale publication');
commit;
SQL
then
  echo 'FAIL stale concurrent publication accepted'
  exit 1
fi
wait "$first"
grep -F home_version_conflict /tmp/home-b.log
psql -v ON_ERROR_STOP=1 -c "do \$\$ begin assert (select count(*) from public.home_publications)=1; end \$\$;"
