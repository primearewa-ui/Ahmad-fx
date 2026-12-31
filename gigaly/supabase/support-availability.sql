-- Apply after support-inbox.sql. Legacy heartbeat writes cannot affect the new switch.
begin;
create table if not exists public.support_availability(
 singleton boolean primary key default true check(singleton),
 online boolean not null,
 revision bigint not null default 1
);
insert into public.support_availability(online)
 select exists(select from public.support_presence s join public.profiles p on p.id=s.staff
 where expires>now() and role='admin' and not suspended)
 on conflict(singleton) do nothing;
alter table public.support_availability enable row level security;
revoke all on public.support_availability from public,anon,authenticated;
grant select on public.support_availability to authenticated,anon,service_role;
drop policy if exists public_support_status on public.support_availability;
create policy public_support_status on public.support_availability for select to authenticated,anon using(true);
do $$ begin
 if exists(select from pg_publication where pubname='supabase_realtime')
 and not exists(select from pg_publication_tables where pubname='supabase_realtime' and tablename='support_availability' and schemaname='public')
 then alter publication supabase_realtime add table public.support_availability; end if;
end $$;

create or replace function chat_summary(uid uuid) returns jsonb language sql stable security definer set search_path=public as $$
 select jsonb_build_object('online',a.online,'revision',a.revision,
 'unread',n>0,'count',n)
 from (
   select count(*) n from support_threads t join profiles p on p.id=uid and not p.suspended
   join support_messages m on m.user_id=t.user_id and m.staff<>(p.role='admin')
    and m.id>case when p.role='admin' then t.staff_read else t.customer_read end
   where p.role='admin' or t.user_id=uid
 ) unread_messages cross join support_availability a
$$;

create or replace function public.set_support_availability(uid uuid,desired boolean,expected bigint)
returns jsonb language plpgsql security definer set search_path=public as $$
begin
 if not exists(select from profiles where id=uid and role='admin' and not suspended)
 then raise exception 'Admins only'; end if;
 update support_availability set online=desired,revision=revision+1 where revision=expected;
 if not found then raise exception 'Availability changed; refresh first'; end if;
 insert into admin_log(admin_id,action,detail) values(uid,'support:availability',jsonb_build_object('online',desired));
 return chat_summary(uid);
end $$;
revoke all on function public.set_support_availability(uuid,boolean,bigint) from public,anon,authenticated;
grant execute on function public.set_support_availability(uuid,boolean,bigint) to service_role;
commit;
