-- Apply after support-availability.sql. Support is a separate permission, never a financial role.
begin;
create table if not exists public.support_agents(
 user_id uuid primary key references public.profiles(id),
 display_name text not null check(length(trim(display_name)) between 2 and 40),
 avatar text, available boolean not null default false, enabled boolean not null default true,
 revision bigint not null default 1
);
alter table public.support_agents enable row level security;
revoke all on public.support_agents from public,anon,authenticated;
grant select on public.support_agents to authenticated,service_role;
alter table public.support_threads
 add column if not exists assigned_to uuid references public.support_agents(user_id),
 add column if not exists joined_name text,
 add column if not exists joined_avatar text,
 add column if not exists revision bigint not null default 1;
alter table public.support_messages
 add column if not exists agent_name text,
 add column if not exists avatar text,
 add column if not exists photo text,
 add column if not exists request_id uuid,
 add column if not exists welcome boolean not null default false;
create unique index if not exists support_requests on public.support_messages(user_id,request_id) where request_id is not null;
create index if not exists support_assigned on public.support_threads(assigned_to,updated_at desc);
create index if not exists support_photos on public.support_messages(photo) where photo is not null;
create index if not exists support_avatars on public.support_messages(avatar) where avatar is not null;

-- Limit work before decoding or storing an upload, including failed attempts.
create table if not exists public.support_upload_limits(
 actor uuid primary key references public.profiles(id) on delete cascade,
 started timestamptz not null default now(), attempts integer not null default 1
);
alter table public.support_upload_limits enable row level security;
revoke all on public.support_upload_limits from public,anon,authenticated;
create or replace function public.may_read_chat(owner_id uuid) returns boolean
language sql stable security definer set search_path=public as $$
 select exists(select from profiles p where p.id=auth.uid() and not p.suspended and
  (p.role='admin' or p.id=owner_id or exists(
    select from support_agents a join support_threads t on t.assigned_to=a.user_id
    where a.enabled and a.user_id=p.id and t.user_id=owner_id)))
$$;
grant select on public.support_threads to authenticated;
drop policy if exists thread_reader on public.support_threads;
create policy thread_reader on public.support_threads for select to authenticated using(public.may_read_chat(user_id));
create or replace function public.support_admin() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select from profiles where id=auth.uid() and role='admin' and not suspended)
$$;
revoke all on function public.support_admin() from public,anon;
grant execute on function public.support_admin() to authenticated;
drop policy if exists roster_reader on public.support_agents;
create policy roster_reader on public.support_agents for select to authenticated using(user_id=auth.uid() or public.support_admin());

-- The existing broadcast bucket is public. Support images belong in a separate private bucket.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('gigasub-support','gigasub-support',false,1048576,array['image/jpeg'])
 on conflict(id) do nothing;
do $$ begin
 if exists(select from storage.buckets where id='gigasub-support' and public) then raise exception 'Support bucket must be private'; end if;
end $$;
create or replace function public.support_image(path text) returns boolean
language sql stable security definer set search_path=public as $$
 select exists(select from support_messages m where (m.photo=path or m.avatar=path) and may_read_chat(m.user_id))
 or exists(select from support_agents a where a.avatar=path and a.enabled and
   (support_admin() or a.user_id=auth.uid() or exists(select from support_threads t where t.assigned_to=a.user_id and t.user_id=auth.uid() and may_read_chat(t.user_id))))
$$;
revoke all on function public.support_image(text) from public,anon;
grant execute on function public.support_image(text) to authenticated;
drop policy if exists support_download on storage.objects;
create policy support_download on storage.objects for select to authenticated
 using(bucket_id='gigasub-support' and public.support_image(name));
-- Also constrain any existing broad policies on storage.objects.
drop policy if exists support_private on storage.objects;
create policy support_private on storage.objects as restrictive for select to authenticated
 using(bucket_id<>'gigasub-support' or (auth.uid() is not null and public.support_image(name)));
drop policy if exists support_no_anon on storage.objects;
create policy support_no_anon on storage.objects as restrictive for select to anon using(bucket_id<>'gigasub-support');
drop policy if exists support_insert on storage.objects;
create policy support_insert on storage.objects as restrictive for insert to anon,authenticated with check(bucket_id<>'gigasub-support');
drop policy if exists support_update on storage.objects;
create policy support_update on storage.objects as restrictive for update to anon,authenticated using(bucket_id<>'gigasub-support') with check(bucket_id<>'gigasub-support');
drop policy if exists support_delete on storage.objects;
create policy support_delete on storage.objects as restrictive for delete to anon,authenticated using(bucket_id<>'gigasub-support');

do $$ declare tab text; begin
 if exists(select from pg_publication where pubname='supabase_realtime') then
  foreach tab in array array['support_threads','support_agents','support_messages'] loop
   if not exists(select from pg_publication_tables where pubname='supabase_realtime' and tablename=tab and schemaname='public')
   then execute format('alter publication supabase_realtime add table public.%I',tab); end if;
  end loop;
 end if;
end $$;

create or replace function public.chat_summary(uid uuid) returns jsonb language sql stable security definer set search_path=public as $$
 select jsonb_build_object('online',a.online,'revision',a.revision,'agent',
   exists(select from support_agents s join profiles p on p.id=s.user_id where s.user_id=uid and s.enabled and not p.suspended),
   'unread',n>0,'count',n)
 from (
   select count(*) n from support_threads t join profiles p on p.id=uid and not p.suspended
   join support_messages m on m.user_id=t.user_id
   where (t.user_id=uid and m.staff and m.id>t.customer_read)
    or ((p.role='admin' or t.assigned_to=uid) and not m.staff and m.id>t.staff_read)
 ) counts cross join support_availability a
$$;

-- Called only by /api/me with the authenticated profile ID. Personal and staff views stay distinct.
create or replace function public.support_request(uid uuid, args jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare
 op text:=args->>'op'; manager boolean; agent boolean; desk boolean;
 target uuid:=(args->>'peer')::uuid; member uuid:=(args->>'member')::uuid;
 expected bigint:=(args->>'revision')::bigint; request_key uuid:=(args->>'request')::uuid;
 content text:=trim(args->>'content'); image text:=args->>'image';
 label text:=trim(args->>'label'); person support_agents; thread support_threads;
 roster jsonb; queue jsonb; history jsonb; latest bigint; event_name text;
 sender text; portrait text; previous_staff boolean; duplicate boolean:=false;
begin
 select role='admin' into strict manager from profiles where id=uid and not suspended for share;
 select * into person from support_agents where user_id=uid and enabled for share;
 agent:=found;
 desk:=manager or coalesce((args->>'desk')::boolean,false);
 if desk and not (manager or agent) then raise exception 'Staff only'; end if;

 if op in ('avatar-check','upload') then
   insert into support_upload_limits(actor) values(uid)
   on conflict(actor) do update set
     started=case when support_upload_limits.started<=now()-interval '1 hour' then now() else support_upload_limits.started end,
     attempts=case when support_upload_limits.started<=now()-interval '1 hour' then 1 else support_upload_limits.attempts+1 end
     where support_upload_limits.attempts<30 or support_upload_limits.started<=now()-interval '1 hour';
   if not found then raise exception 'Upload limit'; end if;
 end if;
 if op='avatar-check' then
   if not manager and not agent then raise exception 'Staff only'; end if;
   perform 1 from support_agents where user_id=member and enabled and revision=expected and (manager or member=uid);
   if not found then raise exception 'Stale agent'; end if;
   return jsonb_build_object('ok',true);
 end if;
 if op in ('promote','edit','remove','avatar') then
   if not manager and not (op='avatar' and agent and member is not distinct from uid) then raise exception 'Admin only'; end if;
   if op='promote' then
     select id into strict member from profiles where lower(email)=lower(trim(args->>'email')) and role='user' and not suspended;
     insert into support_agents(user_id,display_name) values(member,label)
       on conflict(user_id) do update set enabled=true,display_name=excluded.display_name,available=false,
         avatar=null,revision=support_agents.revision+1 where not support_agents.enabled;
   elsif op='edit' then
     update support_agents set display_name=label,available=(args->>'available')::boolean,revision=revision+1
       where user_id=member and enabled and revision=expected;
   elsif op='avatar' and image is not null then
     update support_agents set avatar=image,revision=revision+1 where user_id=member and enabled and revision=expected;
   elsif op='remove' then
     update support_agents set enabled=false,available=false,revision=revision+1
       where user_id=member and enabled and revision=expected;
     if not found then raise exception 'Stale agent'; end if;
     update support_threads set assigned_to=null,joined_name=null,joined_avatar=null,revision=revision+1 where assigned_to=member;
   else raise exception 'Missing photo'; end if;
   if not found and op<>'remove' then raise exception 'Stale agent'; end if;
   insert into admin_log(admin_id,action,detail) values(uid,'support:'||op,jsonb_build_object('agent',member));
   return jsonb_build_object('ok',true);
 end if;

 if desk and target is null and op='read' then
   select jsonb_agg(x order by x.display_name) into roster from (
     select a.user_id,a.display_name,a.avatar,a.available and not p.suspended as available,a.revision
     from support_agents a join profiles p on p.id=a.user_id where a.enabled and (manager or a.user_id=uid)
   ) x;
   select jsonb_agg(x order by x.updated_at desc,x.user_id) into queue from (
     select t.user_id,p.email,t.closed,t.updated_at,t.assigned_to,t.revision,t.joined_name,
       (select count(*) from support_messages m where m.user_id=t.user_id and not m.staff and m.id>t.staff_read) as pending
     from support_threads t join profiles p on p.id=t.user_id
     where (manager or t.assigned_to=uid) and case args->>'filter'
       when 'waiting' then not t.closed and t.joined_name is null
       when 'active' then not t.closed and t.joined_name is not null
       when 'resolved' then t.closed else true end
     order by t.updated_at desc,t.user_id limit 25 offset greatest((args->>'page')::int,0)*25
   ) x;
   return chat_summary(uid)||jsonb_build_object('threads',queue,'roster',roster);
 end if;

 if not desk then
   if target is not null or op not in ('read','older','send','upload') then raise exception 'Personal chat only'; end if;
   target:=uid;
   if op in ('read','send') then
     insert into support_threads(user_id) values(uid) on conflict do nothing;
     if found then
       insert into support_messages(user_id,staff,body,welcome) values(uid,true,
        'We are connecting you to an agent right now. Please wait a moment while we get someone to assist you.',true);
     end if;
   end if;
 end if;
 select * into strict thread from support_threads where user_id=target for update;
 if desk and not manager and thread.assigned_to is distinct from uid then raise exception 'Not assigned'; end if;
 if op='upload' then return jsonb_build_object('ok',true); end if;
 if op='assign' then
   if not manager or expected is distinct from thread.revision or thread.closed then raise exception 'Cannot assign'; end if;
   if member is not null then
     perform 1 from support_agents a join profiles p on p.id=a.user_id where a.user_id=member
       and a.available and a.enabled and not p.suspended for share;
     if not found or member=target then raise exception 'Agent unavailable'; end if;
   end if;
   update support_threads set assigned_to=member,joined_name=null,joined_avatar=null,updated_at=now(),revision=revision+1 where user_id=target;
   -- The old assignee loses SELECT immediately, so signal their own roster row too.
   update support_agents set revision=revision+1 where user_id=thread.assigned_to;
   insert into admin_log(admin_id,action,detail) values(uid,'chat:assign',jsonb_build_object('user',target,'agent',member));
   return jsonb_build_object('ok',true);
 elsif op in ('close','reopen') then
   if not desk or expected is distinct from thread.revision then raise exception 'Stale conversation'; end if;
   update support_threads set closed=op='close',updated_at=now(),revision=revision+1 where user_id=target;
 elsif op='send' then
   duplicate:=exists(select from support_messages where user_id=target and request_id=request_key);
   if duplicate and not exists(select from support_messages where user_id=target and request_id=request_key and staff=desk
     and body=coalesce(nullif(content,''),'Photo') and (photo is null)=(image is null)) then raise exception 'Retry mismatch'; end if;
   if not duplicate then
     if desk and (thread.closed or expected is distinct from thread.revision) then raise exception 'Stale conversation'; end if;
     if (select count(*) from support_messages where user_id=target and staff=desk and created_at>now()-interval '1 minute')>=20
       then raise exception 'Message limit'; end if;
     if desk then
       sender:=case when manager then 'GigaSub Support' else person.display_name end;
       portrait:=case when not manager then person.avatar end;
     else
       select staff into previous_staff from support_messages where user_id=target and not welcome order by id desc limit 1;
       event_name:=case when not found then 'New conversation' when previous_staff then 'Customer reply' else 'New message' end;
     end if;
     insert into support_messages(user_id,staff,body,agent_name,avatar,photo,request_id)
       values(target,desk,coalesce(nullif(content,''),case when image is not null then 'Photo' end),sender,portrait,image,request_key);
     update support_threads set closed=false,updated_at=now(),revision=revision+1,
       joined_name=case when desk then sender when closed then null else joined_name end,
       joined_avatar=case when desk then portrait when closed then null else joined_avatar end where user_id=target;
   end if;
 elsif op not in ('read','older') or op is null then raise exception 'Unknown operation'; end if;
 if desk and not duplicate and op in ('send','close','reopen') then
   insert into admin_log(admin_id,action,detail) values(uid,'chat:'||op,jsonb_build_object('user',target));
 end if;
 select jsonb_agg(m order by m.id),max(m.id) into history,latest from (
   select id,staff,body,created_at,agent_name,avatar,photo,welcome from support_messages
   where user_id=target and (op<>'older' or id<(args->>'before')::bigint) order by id desc limit 60
 ) m;
 if op='older' then return jsonb_build_object('messages',history); end if;
 if desk then
   update support_threads set staff_read=latest where user_id=target and staff_read<latest;
 else
   update support_threads set customer_read=latest where user_id=target and customer_read<latest;
 end if;
 select * into thread from support_threads where user_id=target;
 return chat_summary(uid)||jsonb_build_object('messages',history,'closed',thread.closed,'version',thread.revision,
   'email',case when desk then (select email from profiles where id=target) end,'joined',thread.joined_name,'avatar',thread.joined_avatar,'event',event_name,'duplicate',duplicate);
end $$;
revoke all on function public.support_request(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.support_request(uuid,jsonb) to service_role;
commit;
