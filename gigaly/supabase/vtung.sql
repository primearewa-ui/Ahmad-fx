-- Run after schema.sql and update.sql. This migration is safe to reapply.
begin;
alter table public.orders
  add column if not exists vtu_key uuid unique,
  add column if not exists vtu_transaction_id text unique,
  add column if not exists vtu_checked_at timestamptz;
create unique index if not exists orders_vtu_supplier_ref on public.orders(supplier_ref)
  where vtu_key is not null and supplier_ref is not null;
create index if not exists orders_vtu_dedupe on public.orders(user_id,category,network,target) where vtu_key is not null;

create or replace function public.start_vtung_order(
  uid uuid, request_key uuid, svc text, net text, bundle text, recipient text, charge numeric, bulk boolean
) returns jsonb language plpgsql security definer set search_path=public as $$
declare o orders%rowtype;
begin
  perform 1 from profiles where id=uid and not suspended for update;
  if not found then return jsonb_build_object('error','unavailable'); end if;
  select * into o from orders where user_id=uid and vtu_key is not null and category=svc
    and network=net and target=recipient and (status='pending' or
      (status='delivered' and plan=bundle and amount=charge and created_at>=now()-interval '1 minute'))
    order by id desc limit 1;
  if found then return jsonb_build_object('ref',o.ref,'status',o.status,'created',false); end if;
  if not bulk and (select count(*) from orders where user_id=uid and created_at>=now()-interval '1 minute')>=10
    then return jsonb_build_object('error','limit'); end if;
  if charge is null or charge<=0 or charge>500000 or charge<>round(charge,2)
    then return jsonb_build_object('error','amount'); end if;
  if not debit_wallet(uid,charge) then return jsonb_build_object('error','balance'); end if;
  insert into orders(ref,user_id,category,network,plan,target,amount,status,vtu_key)
    values ('G-' || request_key::text,uid,svc,net,bundle,recipient,charge,'pending',request_key)
    returning * into o;
  insert into funds(user_id,reference,amount,method) values (uid,'DB-' || o.ref,-charge,'VTU.ng purchase');
  return jsonb_build_object('ref',o.ref,'status',o.status,'created',true);
end $$;

create or replace function public.finish_vtung_order(
  request_key uuid, provider_ref text, provider_id text, outcome text
) returns jsonb language plpgsql security definer set search_path=public as $$
declare o orders%rowtype; p profiles%rowtype; bonus numeric;
begin
  if outcome is null or outcome not in ('pending','delivered','failed') then raise exception 'Invalid outcome'; end if;
  select * into o from orders where vtu_key is not null and
    ((request_key is not null and vtu_key=request_key) or (request_key is null and supplier_ref=provider_ref)) for update;
  if not found then return null; end if;
  if (o.supplier_ref is not null and provider_ref is not null and o.supplier_ref<>provider_ref)
      or (o.vtu_transaction_id is not null and provider_id is not null and o.vtu_transaction_id<>provider_id)
    then raise exception 'Supplier identity mismatch'; end if;
  if o.status<>'pending' then return to_jsonb(o) || jsonb_build_object('changed',false); end if;
  update orders set status=outcome,supplier_ref=coalesce(provider_ref,supplier_ref),
    vtu_transaction_id=coalesce(provider_id,vtu_transaction_id) where id=o.id returning * into o;
  if outcome='failed' then
    perform credit_wallet(o.user_id,o.amount,'RF-' || o.ref,'Refund');
  elsif outcome='delivered' then
    perform add_points(o.user_id,floor(o.amount/100)::integer);
    select * into p from profiles where id=o.user_id;
    select value::numeric into bonus from settings where key='bonus' and value ~ '^[0-9]{1,9}(\.[0-9]{1,2})?$';
    if bonus>0 and p.referred_by is not null and o.amount>=200 then
      perform credit_wallet(p.referred_by,bonus,'REFB-' || p.id,'Referral bonus');
    end if;
  end if;
  return to_jsonb(o) || jsonb_build_object('changed',outcome<>'pending');
end $$;
create or replace function public.notify_vtung_price_alerts(catalogue jsonb)
returns void language sql security definer set search_path=public as $$
  with matched as (
    update price_alerts a set active=false from jsonb_to_recordset(catalogue) as p(grp text,name text,price numeric)
    where a.active and a.grp=p.grp and a.plan=p.name and a.target>=p.price
    returning a.user_id, a.grp, a.plan, p.price
  )
  insert into user_notices(user_id,title,message)
  select user_id, 'Price drop', grp || ' ' || plan || ' is now ₦' || price || '.' from matched;
$$;
revoke all on function public.notify_vtung_price_alerts(jsonb) from public,anon,authenticated;
grant execute on function public.notify_vtung_price_alerts(jsonb) to service_role;
revoke all on function public.start_vtung_order(uuid,uuid,text,text,text,text,numeric,boolean),
 public.finish_vtung_order(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.start_vtung_order(uuid,uuid,text,text,text,text,numeric,boolean),
 public.finish_vtung_order(uuid,text,text,text) to service_role;
commit;
