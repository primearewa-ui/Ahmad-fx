-- After schema/update, vtung.sql and vtung-catalogue.sql. No historical rows removed.
begin;
set local search_path = public;
do $$ begin
 if to_regprocedure('public.settle_monnify(text,text,text,numeric,text)') is not null then
  revoke execute on function public.settle_monnify(text,text,text,numeric,text) from public, anon, authenticated, service_role;
 end if;
end $$;

create table if not exists korapay_topups(
 payment_ref text primary key, user_id uuid not null references profiles(id),
 transaction_ref text generated always as (payment_ref) stored,
 amount numeric(12,2) not null check(amount between 100 and 500000),
 status text not null default 'PENDING' check(status in ('PENDING','FAILED','SUCCESSFUL','REVERSED')),
 created_at timestamptz default now(), credited_at timestamptz, checked_at timestamptz
);
create index if not exists kora_history on korapay_topups(user_id,created_at desc);
create index if not exists kora_queue on korapay_topups(checked_at nulls first) where status='PENDING';
create table if not exists refund_cases(
 ref text primary key default ('GR'||replace(gen_random_uuid()::text,'-','')),
 source_ref text unique not null, user_id uuid not null references profiles(id),
 kind text not null check(kind in ('order','payment')),
 amount numeric(12,2) not null check(amount>0), reason text not null,
 status text not null default 'pending' check(status in ('pending','approved','rejected','refunded','reconciled')),
 decision text, provider_ref text unique, processing boolean not null default false,
 created_at timestamptz default now(), updated_at timestamptz default now()
);
create index if not exists case_history on refund_cases(user_id,updated_at desc);
create index if not exists case_queue on refund_cases(status,updated_at);
create table if not exists refund_events(
 id bigserial primary key, case_ref text not null references refund_cases(ref), actor uuid,
 status text not null, detail text, created_at timestamptz default now()
);
create index if not exists refund_timeline on refund_events(case_ref,id);
alter table korapay_topups enable row level security;
alter table refund_cases enable row level security;
alter table refund_events enable row level security;
revoke all on korapay_topups,refund_cases,refund_events from public,anon,authenticated;
grant select,insert,update on korapay_topups to service_role;
grant select on refund_cases,refund_events to service_role;

create or replace function case_notice() returns trigger language plpgsql security definer set search_path=public as $$
declare who uuid:=nullif(current_setting('gigaly.actor',true),'')::uuid;
begin
 insert into refund_events(case_ref,actor,status,detail) values(new.ref,who,new.status,coalesce(new.decision,new.reason));
 insert into user_notices(user_id,title,message) values(new.user_id,'Refund Centre · '||new.status,
 new.source_ref||' · ₦'||new.amount||' · '||coalesce(new.decision,'Request received'));
 return new;
end $$;
drop trigger if exists case_notice on refund_cases;
create trigger case_notice after insert or update on refund_cases for each row execute function case_notice();

-- Observe the original VTU settlement in the same transaction, including late failures.
create or replace function record_wallet_refund() returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into refund_cases(source_ref,user_id,amount,kind,reason,status,decision)
 select ref,user_id,amount,'order','Supplier failure','refunded','Returned to wallet: '||new.reference
 from orders where ref=substr(new.reference,4) and user_id=new.user_id and amount=new.amount
 on conflict(source_ref) do update set status='refunded',updated_at=now(),decision=excluded.decision
 where refund_cases.status<>'refunded';
 return new;
end $$;
drop trigger if exists record_wallet_refund on funds;
create trigger record_wallet_refund after insert on funds for each row
 when(new.method='Refund' and left(new.reference,3)='RF-') execute function record_wallet_refund();

create or replace function settle_kora(ref text,paid numeric,outcome text) returns text
language plpgsql security definer set search_path=public as $$
declare t korapay_topups%rowtype;
begin
 select * into strict t from korapay_topups where payment_ref=ref for update;
 if t.credited_at is not null then return t.status; end if;
 if outcome='SUCCESSFUL' then
  if paid is distinct from t.amount then raise exception 'Amount mismatch'; end if;
  if not credit_wallet(t.user_id,t.amount,ref,'KoraPay') then raise exception 'Ledger conflict'; end if;
  update korapay_topups set credited_at=now() where payment_ref=ref;
  insert into user_notices(user_id,title,message) values(t.user_id,'Wallet funded','KoraPay · ₦'||t.amount||' · '||ref);
  update refund_cases set status='reconciled',decision='Verified payment credited to wallet',updated_at=now()
   where source_ref=t.payment_ref and status='pending';
 elsif outcome not in ('PENDING','FAILED') then raise exception 'Invalid status'; end if;
 update korapay_topups set status=outcome,checked_at=now() where payment_ref=ref;
 return outcome;
end $$;

create or replace function request_refund(uid uuid,source text,problem text) returns text
language plpgsql security definer set search_path=public as $$
declare total numeric; typ text:='order'; rid text;
begin
 if length(trim(problem)) not between 5 and 800 then raise exception 'Explain the problem'; end if;
 select amount into total from orders where ref=source and user_id=uid for update;
 if not found then
  typ:='payment';
  select amount into strict total from korapay_topups where payment_ref=source and user_id=uid and status<>'REVERSED' for update;
 end if;
 if exists(select 1 from funds where reference='RF-'||source) then raise exception 'Already refunded'; end if;
 insert into refund_cases(source_ref,user_id,amount,kind,reason) values(source,uid,total,typ,problem)
 on conflict(source_ref) do update set status='pending',reason=excluded.reason,decision=null,updated_at=now()
 where refund_cases.user_id=uid and refund_cases.status in ('rejected','reconciled')
 returning ref into rid;
 if rid is null then raise exception 'Existing case'; end if;
 return rid;
end $$;
create or replace function review_refund(staff uuid,rid text,op text,note text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare r refund_cases%rowtype; original text; result text; attempt text;
begin
 if not exists(select from profiles where id=staff and role='admin' and not suspended)
 then raise exception 'Admin required'; end if;
 perform set_config('gigaly.actor',staff::text,true);
 select * into strict r from refund_cases where ref=rid;
 -- Lock original before case, as in supplier settlement.
 if r.kind='order' then
  select status into strict original from orders where ref=r.source_ref and user_id=r.user_id and amount=r.amount for update;
 else
  select status into strict original from korapay_topups where payment_ref=r.source_ref and user_id=r.user_id and amount=r.amount for update;
 end if;
 select * into strict r from refund_cases where ref=rid for update;
 if r.processing or r.status not in ('pending','approved') or staff=r.user_id
 or length(trim(coalesce(note,''))) not between 5 and 300 then raise exception 'Cannot review'; end if;
 insert into admin_log(admin_id,action,detail) values(staff,'refund:'||op,jsonb_build_object('case',rid,'note',note,'original',original));
 if op='reject' then result:='rejected';
 else
  if original not in ('failed','delivered','SUCCESSFUL') or original is null
   or exists(select from funds where reference='RF-'||r.source_ref)
   then raise exception 'Not eligible'; end if;
  if op='approve' and r.status='pending' then result:='approved';
  elsif op='process' and r.status='approved' then
   if r.kind='order' then
    if not credit_wallet(r.user_id,r.amount,'RF-'||r.source_ref,'Refund') then raise exception 'Already refunded'; end if;
    -- The ledger trigger closes the case.
    return jsonb_build_object('status','refunded');
   end if;
   if not debit_wallet(r.user_id,r.amount) then raise exception 'Insufficient funds for reversal'; end if;
   attempt:='GR'||replace(gen_random_uuid()::text,'-','');
   insert into funds(user_id,reference,amount,method) values(r.user_id,'HOLD-'||attempt,-r.amount,'KoraPay refund hold');
   update refund_cases set processing=true,provider_ref=attempt,decision='Provider reversal pending: '||attempt,updated_at=now() where ref=rid;
   return jsonb_build_object('initiate',true,'ref',attempt,'source_ref',r.source_ref,'amount',r.amount);
  else raise exception 'Invalid transition'; end if;
 end if;
 update refund_cases set status=result,decision=note,updated_at=now() where ref=rid;
 return jsonb_build_object('status',result);
end $$;

create or replace function finish_kora_refund(rid text,payment text,total numeric,succeeded boolean) returns void
language plpgsql security definer set search_path=public as $$
declare r refund_cases%rowtype;
begin
 perform 1 from korapay_topups where payment_ref=payment for update;
 select * into r from refund_cases where provider_ref=rid and source_ref=payment and amount=total and kind='payment' for update;
 if not found then raise exception 'Refund mismatch'; end if;
 if not r.processing then return; end if;
 if succeeded then
  update korapay_topups set status='REVERSED' where payment_ref=payment;
 elsif succeeded is false then
  if not credit_wallet(r.user_id,total,'RELEASE-'||rid,'Reversal hold released') then raise exception 'Duplicate release'; end if;
 else raise exception 'Unconfirmed'; end if;
 update refund_cases set processing=false,status=case when succeeded then 'refunded' else 'rejected' end,
 decision=case when succeeded then 'KoraPay confirmed reversal' else 'Provider refund failed; wallet hold released. Contact support.' end,
 updated_at=now() where ref=r.ref;
end $$;

-- Legacy supplier path: debit + order, and confirmed failure + refund, each commit together.
create or replace function reserve_purchase(uid uuid,source text,svc text,net text,bundle text,recipient text,total numeric)
returns bigint language plpgsql security definer set search_path=public as $$
declare oid bigint;
begin
 if total is null or total<=0 or not debit_wallet(uid,total) then return null; end if;
 insert into orders(ref,user_id,category,network,plan,target,amount)
 values(source,uid,svc,net,bundle,recipient,total) returning id into oid;
 return oid;
end $$;
create or replace function fail_purchase(oid bigint) returns void language plpgsql security definer set search_path=public as $$
declare o orders%rowtype;
begin
 update orders set status='failed' where id=oid and status='pending' and vtu_key is null returning * into o;
 if found and not credit_wallet(o.user_id,o.amount,'RF-'||o.ref,'Refund') then raise exception 'Credit conflict'; end if;
end $$;
create table if not exists support_threads(
 user_id uuid primary key references profiles(id), closed boolean default false,
 updated_at timestamptz default now(), customer_read bigint default 0, staff_read bigint default 0
);
create table if not exists support_messages(
 id bigserial primary key, user_id uuid not null references support_threads(user_id),
 staff boolean not null, body text not null check(length(trim(body)) between 1 and 1200),
 created_at timestamptz default now()
);
create index if not exists thread_messages on support_messages(user_id,id desc);
create index if not exists active_threads on support_threads(closed,updated_at desc);
create table if not exists support_presence(
 staff uuid primary key references profiles(id), expires timestamptz not null
);
alter table support_presence enable row level security;
alter table support_threads enable row level security;
alter table support_messages enable row level security;
revoke all on support_messages,support_presence,support_threads from public,anon,authenticated;
grant select on support_messages,support_threads,support_presence to service_role;

-- Supabase Realtime can only publish messages visible to the signed-in reader.
create or replace function may_read_chat(owner_id uuid) returns boolean
language sql stable security definer set search_path=public as $$
 select exists(select from profiles where id=auth.uid() and not suspended and (role='admin' or id=owner_id))
$$;
revoke all on function may_read_chat(uuid) from public,anon;
grant execute on function may_read_chat(uuid) to authenticated;
grant select on support_messages to authenticated;
drop policy if exists chat_reader on support_messages;
create policy chat_reader on support_messages for select to authenticated using(may_read_chat(user_id));
do $$ begin
 if exists(select from pg_publication where pubname='supabase_realtime')
 and not exists(select from pg_publication_tables where pubname='supabase_realtime' and tablename='support_messages' and schemaname='public')
 then alter publication supabase_realtime add table support_messages; end if;
end $$;

create or replace function chat_summary(uid uuid) returns jsonb language sql stable security definer set search_path=public as $$
 select jsonb_build_object('ttl',coalesce((select ceil(extract(epoch from max(expires)-now())) from support_presence s join profiles p on p.id=s.staff
 where expires>now() and role='admin' and not suspended),0),'online',exists(select from support_presence s join profiles p on p.id=s.staff
 where expires>now() and role='admin' and not suspended),
 'unread',exists(select from support_threads t join profiles p on p.id=uid
 where (p.role='admin' or t.user_id=uid) and exists(select from support_messages m where m.user_id=t.user_id
 and m.staff<>(p.role='admin') and m.id>case when p.role='admin' then t.staff_read else t.customer_read end)))
$$;

create or replace function support_chat(uid uuid,peer uuid,op text,content text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare manager boolean; target uuid; messages jsonb; latest bigint; threads jsonb; done boolean;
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
  insert into support_messages(user_id,staff,body) values(target,manager,trim(content));
 elsif manager and op='close' then
  update support_threads set closed=true,updated_at=now() where user_id=target;
 elsif op<>'read' then raise exception 'Unknown operation'; end if;
 if manager and op in ('send','close') then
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
 if manager then
  select jsonb_agg(x) into threads from (select t.user_id,p.email,t.closed,
    exists(select from support_messages m where m.user_id=t.user_id and not m.staff and m.id>t.staff_read) as unread
    from support_threads t join profiles p on t.user_id=p.id order by unread desc,t.closed,t.updated_at desc limit 100) x;
 end if;
 return chat_summary(uid)||jsonb_build_object('threads',threads,'messages',messages,'closed',done);
end $$;

revoke all on function case_notice(),record_wallet_refund() from public,anon,authenticated;
revoke all on function settle_kora(text,numeric,text),request_refund(uuid,text,text),review_refund(uuid,text,text,text),
 finish_kora_refund(text,text,numeric,boolean),reserve_purchase(uuid,text,text,text,text,text,numeric),fail_purchase(bigint),
 chat_summary(uuid),support_chat(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function settle_kora(text,numeric,text),request_refund(uuid,text,text),review_refund(uuid,text,text,text),
 finish_kora_refund(text,text,numeric,boolean),reserve_purchase(uuid,text,text,text,text,text,numeric),fail_purchase(bigint),
 chat_summary(uuid),support_chat(uuid,uuid,text,text) to service_role;
commit;
