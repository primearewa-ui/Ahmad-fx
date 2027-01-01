-- Apply after support-agents.sql. Keep existing messages and assignments.
begin;
create or replace function public.support_request(uid uuid, args jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare
 op text:=args->>'op'; manager boolean; agent boolean; desk boolean;
 target uuid:=(args->>'peer')::uuid; member uuid:=(args->>'member')::uuid;
 expected bigint:=(args->>'revision')::bigint; request_key uuid:=(args->>'request')::uuid;
 content text:=trim(args->>'content'); image text:=args->>'image';
 label text:=trim(args->>'label'); person support_agents; thread support_threads;
 roster jsonb; queue jsonb; history jsonb; latest bigint; event_name text;
 sender text; portrait text; previous_staff boolean; duplicate boolean:=false; observed_agent uuid;
begin
 select role='admin' into strict manager from profiles where id=uid and not suspended for share;
 if manager then agent:=false; else
   select * into person from support_agents where user_id=uid and enabled for share;
   agent:=found;
 end if;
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
 -- Lock agents before the conversation, like agent reads and removals.
 -- Check again after locking the thread in case another assignment won the race.
 if op='assign' and manager then
   select assigned_to into strict observed_agent from support_threads where user_id=target;
   perform 1 from support_agents where user_id=observed_agent or user_id=member order by user_id for update;
 end if;
 select * into strict thread from support_threads where user_id=target for update;
 if op='assign' and manager and thread.assigned_to is distinct from observed_agent then
   raise exception 'Assignment changed; refresh first';
 end if;
 if desk and not manager and thread.assigned_to is distinct from uid then raise exception 'Not assigned'; end if;
 if op='upload' then return jsonb_build_object('ok',true); end if;
 if op='assign' then
   if not manager or expected is distinct from thread.revision or thread.closed then raise exception 'Cannot assign'; end if;
   -- Re-selecting the existing agent must not erase their joined identity or invalidate their profile.
   if member is not distinct from thread.assigned_to then
     insert into admin_log(admin_id,action,detail)
       values(uid,'chat:assign',jsonb_build_object('user',target,'agent',member,'unchanged',true));
     return jsonb_build_object('ok',true);
   end if;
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
