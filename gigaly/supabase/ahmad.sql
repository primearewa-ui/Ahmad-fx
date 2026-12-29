-- Run on the isolated sandbox database after schema.sql.
begin;
create table if not exists public.ahmad_usage (
  day date not null,
  bucket text not null,
  requests integer not null default 0 check (requests >= 0),
  primary key (day, bucket)
);
alter table public.ahmad_usage enable row level security;
revoke all on public.ahmad_usage from public, anon, authenticated;

create or replace function public.reserve_ahmad_request(uid uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'UTC')::date; used integer;
begin
  if uid is null then return false; end if;
  insert into ahmad_usage(day,bucket,requests) values(today,'all',1)
    on conflict (day,bucket) do update set requests=ahmad_usage.requests+1
    where ahmad_usage.requests < 100 returning requests into used;
  if used is null then return false; end if;
  insert into ahmad_usage(day,bucket,requests) values(today,uid::text,1)
    on conflict (day,bucket) do update set requests=ahmad_usage.requests+1
    where ahmad_usage.requests < 10 returning requests into used;
  if used is null then
    update ahmad_usage set requests=requests-1 where day=today and bucket='all';
    return false;
  end if;
  return true;
end $$;
revoke all on function public.reserve_ahmad_request(uuid) from public,anon,authenticated;
grant execute on function public.reserve_ahmad_request(uuid) to service_role;
commit;
