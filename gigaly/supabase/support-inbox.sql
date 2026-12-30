-- After gigaly-care.sql. Keep existing messages, policies and read markers.
begin;
create index if not exists support_recent on support_threads(updated_at desc,user_id);
create or replace function chat_summary(uid uuid) returns jsonb language sql stable security definer set search_path=public as $$
 select jsonb_build_object('ttl',coalesce((select ceil(extract(epoch from max(expires)-now())) from support_presence s join profiles p on p.id=s.staff
 where expires>now() and role='admin' and not suspended),0),'online',exists(select from support_presence s join profiles p on p.id=s.staff
 where expires>now() and role='admin' and not suspended),
 'unread',n>0,'count',n)
 from (
   select count(*) n from support_threads t join profiles p on p.id=uid and not p.suspended
   join support_messages m on m.user_id=t.user_id and m.staff<>(p.role='admin')
    and m.id>case when p.role='admin' then t.staff_read else t.customer_read end
   where p.role='admin' or t.user_id=uid
 ) unread_messages
$$;

-- Earlier messages never advance read markers. Customer ownership is derived from uid.
create or replace function support_history(uid uuid,peer uuid,before_id bigint) returns jsonb
language sql stable security definer set search_path=public as $$
 select jsonb_agg(m order by m.id) from (
   select s.id,s.staff,s.body,s.created_at from support_messages s
   join profiles p on p.id=uid and not p.suspended
   where s.user_id=case when p.role='admin' then peer else uid end and s.id<before_id
   order by s.id desc limit 60
 ) m
$$;

create or replace function support_inbox(uid uuid,page_num int) returns jsonb
language sql stable security definer set search_path=public as $$
 select jsonb_agg(x order by x.updated_at desc,x.user_id) from (
   select t.user_id,p.email,t.closed,t.updated_at,
     exists(select from support_messages m where m.user_id=t.user_id and not m.staff and m.id>t.staff_read) as unread,
     (select count(*) from support_messages m where m.user_id=t.user_id and not m.staff and m.id>t.staff_read) as pending
   from support_threads t join profiles p on t.user_id=p.id
   where exists(select from profiles a where a.id=uid and a.role='admin' and not a.suspended)
   order by t.updated_at desc,t.user_id limit 25 offset greatest(page_num,0)*25
 ) x
$$;

create or replace function support_chat(uid uuid,peer uuid,op text,content text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare manager boolean; target uuid; messages jsonb; latest bigint; threads jsonb; done boolean; previous_staff boolean;
begin
 select role='admin' into strict manager from profiles where id=uid and not suspended;
 target:=case when manager then peer else uid end;
 if manager and op in ('online','offline') then
  insert into support_presence values(uid,case when op='online' then now()+interval '45 seconds' else now() end)
  on conflict(staff) do update set expires=excluded.expires;
  return chat_summary(uid);
 end if;
 if op='send' then
  if manager and not exists(select from support_threads where user_id=target) then raise exception 'Unknown thread'; end if;
  insert into support_threads(user_id) values(target)
  on conflict(user_id) do update set closed=false,updated_at=now();
  if (select count(*) from support_messages where user_id=target and staff=manager and created_at>now()-interval '1 minute')>=20
   then raise exception 'Message limit'; end if;
  select staff into previous_staff from support_messages where user_id=target order by id desc limit 1;
  insert into support_messages(user_id,staff,body) values(target,manager,trim(content));
 elsif manager and op in ('close','reopen') then
  update support_threads set closed=(op='close'),updated_at=now() where user_id=target;
 elsif op<>'read' then raise exception 'Unknown operation'; end if;
 if manager and op in ('send','close','reopen') then
  insert into admin_log(admin_id,action,detail) values(uid,'chat:'||op,jsonb_build_object('user',target));
 end if;
 if target is not null then
  select jsonb_agg(m order by id),max(id) into messages,latest from
   (select id,staff,body,created_at from support_messages where user_id=target order by id desc limit 60) m;
  if manager then
   update support_threads set staff_read=latest where user_id=target and staff_read<latest;
  else
   update support_threads set customer_read=latest where user_id=target and customer_read<latest;
  end if;
  select closed into done from support_threads where user_id=target;
 end if;
 if manager and target is null then
  threads:=support_inbox(uid,0);
 end if;
 return chat_summary(uid)||jsonb_build_object('threads',threads,'messages',messages,'closed',done,
   'event',case when previous_staff is null then 'New conversation' when previous_staff then 'Customer reply' else 'New message' end);
end $$;
revoke all on function support_history(uuid,uuid,bigint),support_inbox(uuid,int),
 chat_summary(uuid),support_chat(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function support_history(uuid,uuid,bigint),support_inbox(uuid,int),
 chat_summary(uuid),support_chat(uuid,uuid,text,text) to service_role;
commit;
