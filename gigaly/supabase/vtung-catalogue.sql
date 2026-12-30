-- Apply after vtung.sql in the target Supabase project. Safe to reapply.
begin;
create table if not exists public.vtu_data_plans (
  environment text not null check (environment in ('sandbox','live')),
  network text not null check (network in ('MTN','Airtel','Glo','9mobile')),
  variation_code text not null check (length(variation_code) between 1 and 200),
  name text not null, data_size text, validity text, fixed_price boolean,
  supplier_cost numeric(12,2) not null check (supplier_cost > 0),
  supplier_badges jsonb not null default '{}'::jsonb,
  available boolean not null default true, active boolean not null default true,
  markup_type text not null default 'fixed' check (markup_type in ('fixed','percentage')),
  markup_value numeric(12,2) not null default 0 check (markup_value >= 0),
  manual_price numeric(12,2) check (manual_price > 0),
  featured boolean not null default false, popular boolean not null default false,
  recommended boolean not null default false, best_value boolean not null default false,
  fee_percentage numeric(7,2) check (fee_percentage between 0 and 100),
  fee_fixed numeric(12,2) check (fee_fixed >= 0),
  other_expense numeric(12,2) check (other_expense >= 0),
  last_seen_at timestamptz not null,
  primary key (environment,network,variation_code)
);
create table if not exists public.vtu_catalogue_sync (
  environment text not null, network text not null, started_at timestamptz not null,
  completed_at timestamptz not null default now(), plan_count integer not null,
  primary key(environment,network)
);
alter table public.vtu_catalogue_sync add column if not exists added_count integer not null default 0,
  add column if not exists changed_count integer not null default 0,
  add column if not exists unavailable_count integer not null default 0;
create table if not exists public.vtu_sync_attempts (
  environment text primary key, started_at timestamptz not null
);
alter table public.vtu_sync_attempts enable row level security;
create table if not exists public.vtu_api_budget (environment text not null, requested_at timestamptz not null default clock_timestamp());
create index if not exists vtu_api_budget_time on public.vtu_api_budget(environment,requested_at);
alter table public.vtu_api_budget enable row level security;
alter table public.vtu_data_plans enable row level security;
alter table public.vtu_catalogue_sync enable row level security;
alter table public.orders add column if not exists vtu_environment text,
  add column if not exists vtu_variation_code text,
  add column if not exists vtu_catalogue_cost numeric(12,2),
  add column if not exists vtu_actual_cost numeric(12,2),
  add column if not exists vtu_estimated_expense numeric(12,2),
  add column if not exists vtu_completed_at timestamptz;

-- Reserve request slots across workers using a rolling one-minute window.
create or replace function public.reserve_vtu_requests(env text, slots integer)
returns boolean language plpgsql security definer set search_path=public as $$
declare used integer; limit_count integer;
begin
  if env not in ('sandbox','live') or slots not between 1 and 5 then raise exception 'Invalid request budget'; end if;
  limit_count := case when env='live' then 300 else 10 end;
  perform pg_advisory_xact_lock(hashtext('vtu-api-budget'),hashtext(env));
  delete from vtu_api_budget where environment=env and requested_at < clock_timestamp()-interval '1 minute';
  select count(*) into used from vtu_api_budget where environment=env;
  if used+slots > limit_count then return false; end if;
  insert into vtu_api_budget(environment) select env from generate_series(1,slots);
  return true;
end $$;

-- At most one full catalogue refresh per environment per minute across workers.
create or replace function public.claim_vtu_sync(env text)
returns boolean language plpgsql security definer set search_path=public as $$
begin
  if env not in ('sandbox','live') then raise exception 'Invalid environment'; end if;
  insert into vtu_sync_attempts(environment,started_at) values(env,now())
    on conflict(environment) do update set started_at=excluded.started_at
    where vtu_sync_attempts.started_at < now()-interval '1 minute';
  return found;
end $$;

-- Each network is replaced atomically. Failed or stale syncs do not touch its rows.
create or replace function public.sync_vtu_data_plans(env text, grp text, started timestamptz, entries jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare prior timestamptz; item jsonb; n integer := 0; added integer; changed integer; unavailable integer;
begin
  if env not in ('sandbox','live') or grp not in ('MTN','Airtel','Glo','9mobile') or
     started is null or jsonb_typeof(entries) <> 'array' then raise exception 'Invalid catalogue'; end if;
  perform pg_advisory_xact_lock(hashtext('vtu-catalogue'),hashtext(env || ':' || grp));
  select started_at into prior from vtu_catalogue_sync where environment=env and network=grp;
  if prior is not null and prior >= started then return jsonb_build_object('stale',true); end if;
  if exists(select 1 from jsonb_array_elements(entries) e group by e->>'code' having count(*)>1) then
    raise exception 'Duplicate catalogue code';
  end if;
  for item in select value from jsonb_array_elements(entries) loop
    if coalesce(length(item->>'code'),0) not between 1 and 200 or
       coalesce(length(item->>'name'),0) not between 1 and 1000 or
       jsonb_typeof(item->'cost') <> 'number' or (item->>'cost')::numeric <= 0 or
       (item->>'cost')::numeric > 9999999999.99 or (item->>'cost')::numeric <> round((item->>'cost')::numeric,2)
       then raise exception 'Invalid plan'; end if;
  end loop;
  select count(*) into added from jsonb_array_elements(entries) e
    where not exists (select 1 from vtu_data_plans p where p.environment=env and p.network=grp and p.variation_code=e->>'code');
  select count(*) into changed from jsonb_array_elements(entries) e join vtu_data_plans p
    on p.environment=env and p.network=grp and p.variation_code=e->>'code'
    where (p.name,p.data_size,p.validity,p.fixed_price,p.supplier_cost,p.supplier_badges,p.available)
      is distinct from (e->>'name',e->>'size',e->>'validity',(e->>'fixedPrice')::boolean,(e->>'cost')::numeric,coalesce(e->'badges','{}'::jsonb),coalesce((e->>'available')::boolean,true));
  select count(*) into unavailable from vtu_data_plans p where p.environment=env and p.network=grp and p.available
    and not exists (select 1 from jsonb_array_elements(entries) e where e->>'code'=p.variation_code and coalesce((e->>'available')::boolean,true));
  update vtu_data_plans set available=false where environment=env and network=grp;
  for item in select value from jsonb_array_elements(entries) loop
    insert into vtu_data_plans(environment,network,variation_code,name,data_size,validity,fixed_price,supplier_cost,supplier_badges,available,last_seen_at)
    values(env,grp,item->>'code',item->>'name',item->>'size',item->>'validity',
      case when jsonb_typeof(item->'fixedPrice')='boolean' then (item->>'fixedPrice')::boolean end,
      (item->>'cost')::numeric,coalesce(item->'badges','{}'::jsonb),coalesce((item->>'available')::boolean,true),started)
    on conflict(environment,network,variation_code) do update set name=excluded.name,data_size=excluded.data_size,
      validity=excluded.validity,fixed_price=excluded.fixed_price,supplier_cost=excluded.supplier_cost,
      supplier_badges=excluded.supplier_badges,available=excluded.available,last_seen_at=started;
    n := n+1;
  end loop;
  insert into vtu_catalogue_sync(environment,network,started_at,completed_at,plan_count,added_count,changed_count,unavailable_count)
    values(env,grp,started,now(),n,added,changed,unavailable) on conflict(environment,network) do update
    set started_at=excluded.started_at,completed_at=excluded.completed_at,plan_count=excluded.plan_count,
      added_count=excluded.added_count,changed_count=excluded.changed_count,unavailable_count=excluded.unavailable_count;
  return jsonb_build_object('count',n,'added',added,'changed',changed,'unavailable',unavailable,'stale',false);
end $$;

create or replace function public.vtu_retail_price(cost numeric, kind text, markup numeric, manual numeric)
returns numeric language sql immutable as $$
  select coalesce(manual,round(case when kind='percentage' then cost*(1+markup/100) else cost+markup end,2));
$$;

-- Price, availability, discount, wallet debit and the order snapshot commit together.
create or replace function public.start_vtu_data_order(uid uuid, request_key uuid, env text, net text,
  code text, recipient text, supplier_cost numeric, expected_charge numeric, bulk boolean)
returns jsonb language plpgsql security definer set search_path=public as $$
declare p vtu_data_plans%rowtype; u profiles%rowtype; o orders%rowtype; charge numeric; discount numeric := 0; expense numeric;
begin
  select * into u from profiles where id=uid and not suspended for update;
  if not found then return jsonb_build_object('error','unavailable'); end if;
  select * into p from vtu_data_plans where environment=env and network=net and variation_code=code for update;
  if not found or not p.active or not p.available or supplier_cost is null or p.supplier_cost <> supplier_cost then return jsonb_build_object('error','plan'); end if;
  charge := vtu_retail_price(p.supplier_cost,p.markup_type,p.markup_value,p.manual_price);
  if u.tier='reseller' and u.role<>'admin' then
    select case when value ~ '^[0-9]{1,3}([.][0-9]{1,2})?$' then least(value::numeric,100) else 0 end
      into discount from settings where key='rdisc';
    discount := coalesce(discount,0);
    if discount<>0 then charge := round(charge*(1-discount/100)); end if;
  end if;
  if expected_charge is null or charge is null or charge<=0 or charge>500000 or charge<>expected_charge then return jsonb_build_object('error','price'); end if;
  select * into o from orders where user_id=uid and vtu_key is not null and category='data'
    and network=net and target=recipient and (status='pending' or
      (status='delivered' and vtu_variation_code=code and amount=charge and created_at>=now()-interval '1 minute'))
    order by id desc limit 1;
  if found then return jsonb_build_object('ref',o.ref,'status',o.status,'created',false); end if;
  if not bulk and (select count(*) from orders where user_id=uid and created_at>=now()-interval '1 minute')>=10
    then return jsonb_build_object('error','limit'); end if;
  if not debit_wallet(uid,charge) then return jsonb_build_object('error','balance'); end if;
  if p.fee_percentage is not null and p.fee_fixed is not null and p.other_expense is not null then
    expense := round(charge*p.fee_percentage/100,2)+p.fee_fixed+p.other_expense;
  end if;
  insert into orders(ref,user_id,category,network,plan,target,amount,status,vtu_key,vtu_environment,vtu_variation_code,vtu_catalogue_cost,vtu_estimated_expense)
    values('G-' || request_key::text,uid,'data',net,p.name,recipient,charge,'pending',request_key,env,code,p.supplier_cost,expense) returning * into o;
  insert into funds(user_id,reference,amount,method) values(uid,'DB-' || o.ref,-charge,'VTU.ng purchase');
  return jsonb_build_object('ref',o.ref,'status',o.status,'created',true);
end $$;

-- Reuse the existing locked, idempotent settlement and refund routine.
create or replace function public.finish_vtu_order_with_cost(request_key uuid, provider_ref text, provider_id text, outcome text, actual_cost numeric)
returns jsonb language plpgsql security definer set search_path=public as $$
declare result jsonb;
begin
  if actual_cost is not null and (actual_cost<0 or actual_cost>9999999999.99 or actual_cost<>round(actual_cost,2)) then raise exception 'Invalid supplier cost'; end if;
  result := finish_vtung_order(request_key,provider_ref,provider_id,outcome);
  if result is not null and outcome='delivered' and result->>'status'='delivered' then
    update orders set vtu_actual_cost=coalesce(vtu_actual_cost,actual_cost),
      vtu_completed_at=coalesce(vtu_completed_at,now()) where id=(result->>'id')::bigint;
  end if;
  return result;
end $$;

-- Keep unknown supplier costs and unconfigured expenses visible rather than assuming zero.
create or replace function public.vtu_profit_period(env text, from_time timestamptz)
returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object(
    'completed',count(*) filter(where status='delivered'),
    'pending',count(*) filter(where status='pending'),
    'failed',count(*) filter(where status='failed'),
    'revenue',coalesce(sum(amount) filter(where status='delivered'),0),
    'supplier_cost',coalesce(sum(vtu_actual_cost) filter(where status='delivered'),0),
    'gross_profit_known',coalesce(sum(amount-vtu_actual_cost) filter(where status='delivered' and vtu_actual_cost is not null),0),
    'net_profit_known',coalesce(sum(amount-vtu_actual_cost-vtu_estimated_expense) filter(where status='delivered' and vtu_actual_cost is not null and vtu_estimated_expense is not null),0),
    'unknown_cost',count(*) filter(where status='delivered' and vtu_actual_cost is null),
    'unknown_expense',count(*) filter(where status='delivered' and vtu_estimated_expense is null))
  from orders where category='data' and vtu_environment=env and (from_time is null or coalesce(vtu_completed_at,created_at)>=from_time);
$$;
create or replace function public.vtu_profit_report(env text)
returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object('all',vtu_profit_period(env,null),
    'day',vtu_profit_period(env,date_trunc('day',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos'),
    'week',vtu_profit_period(env,date_trunc('week',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos'),
    'month',vtu_profit_period(env,date_trunc('month',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos'),
    'networks',coalesce((select jsonb_agg(to_jsonb(n) order by n.network) from (
      select network,count(*) as completed,sum(amount) as revenue,coalesce(sum(vtu_actual_cost),0) as supplier_cost,
        coalesce(sum(amount-vtu_actual_cost) filter(where vtu_actual_cost is not null),0) as gross_profit_known,
        coalesce(sum(amount-vtu_actual_cost-vtu_estimated_expense) filter(where vtu_actual_cost is not null and vtu_estimated_expense is not null),0) as net_profit_known,
        count(*) filter(where vtu_actual_cost is null) as unknown_cost,
        count(*) filter(where vtu_estimated_expense is null) as unknown_expense
      from orders where category='data' and vtu_environment=env and status='delivered' group by network) n),'[]'::jsonb),
    'bundles',coalesce((select jsonb_agg(to_jsonb(t) order by t.network,t.plan) from (
      select network,plan,vtu_variation_code as code,count(*) as completed,sum(amount) as revenue,
        coalesce(sum(vtu_actual_cost),0) as supplier_cost,
        coalesce(sum(amount-vtu_actual_cost) filter(where vtu_actual_cost is not null),0) as gross_profit_known,
        coalesce(sum(amount-vtu_actual_cost-vtu_estimated_expense) filter(where vtu_actual_cost is not null and vtu_estimated_expense is not null),0) as net_profit_known,
        count(*) filter(where vtu_actual_cost is null) as unknown_cost,
        count(*) filter(where vtu_estimated_expense is null) as unknown_expense
      from orders where category='data' and vtu_environment=env and status='delivered'
      group by network,plan,vtu_variation_code) t),'[]'::jsonb));
$$;

revoke all on function public.reserve_vtu_requests(text,integer),public.claim_vtu_sync(text),public.vtu_profit_period(text,timestamptz),public.vtu_profit_report(text) from public,anon,authenticated;
grant execute on function public.reserve_vtu_requests(text,integer),public.claim_vtu_sync(text),public.vtu_profit_period(text,timestamptz),public.vtu_profit_report(text) to service_role;

revoke all on function public.sync_vtu_data_plans(text,text,timestamptz,jsonb),
 public.start_vtu_data_order(uuid,uuid,text,text,text,text,numeric,numeric,boolean),
 public.finish_vtu_order_with_cost(uuid,text,text,text,numeric) from public,anon,authenticated;
grant execute on function public.sync_vtu_data_plans(text,text,timestamptz,jsonb),
 public.start_vtu_data_order(uuid,uuid,text,text,text,text,numeric,numeric,boolean),
 public.finish_vtu_order_with_cost(uuid,text,text,text,numeric) to service_role;
commit;
