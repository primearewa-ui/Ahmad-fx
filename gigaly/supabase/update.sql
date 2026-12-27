-- Run ONCE in Supabase > SQL Editor. Safe to run again. Works whether you set up before or after earlier updates.
alter table profiles add column if not exists ref_code text unique default ('G'||upper(substr(md5(random()::text||clock_timestamp()::text),1,6)));
alter table profiles add column if not exists referred_by uuid references profiles(id);
alter table profiles add column if not exists pin_hash text, add column if not exists pin_tries int not null default 0,
  add column if not exists pin_locked_until timestamptz, add column if not exists points int not null default 0 check (points >= 0),
  add column if not exists streak int not null default 0, add column if not exists last_checkin date,
  add column if not exists suspended boolean not null default false;
create table if not exists admin_log(id bigserial primary key, admin_id uuid, action text, detail jsonb, created_at timestamptz default now());
create table if not exists contacts(id bigserial primary key, user_id uuid not null references profiles(id) on delete cascade, name text not null, phone text not null, unique(user_id, phone));
create table if not exists mission_claims(user_id uuid references profiles(id) on delete cascade, mission text, week date, primary key(user_id, mission, week));
create table if not exists schedules(id bigserial primary key, user_id uuid not null references profiles(id) on delete cascade, params jsonb not null, label text,
  every_days int not null, next_run date not null, active boolean not null default true, last_status text, created_at timestamptz default now());
alter table admin_log enable row level security; alter table contacts enable row level security;
alter table mission_claims enable row level security; alter table schedules enable row level security;
insert into settings values ('ptv','100') on conflict do nothing;
update profiles set ref_code='G'||upper(substr(md5(random()::text||id::text),1,6)) where ref_code is null;

create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin insert into profiles(id,email,name,referred_by) values(new.id,new.email,coalesce(new.raw_user_meta_data->>'name','Customer'),(select id from profiles where ref_code=upper(nullif(new.raw_user_meta_data->>'ref','')))); return new; end $$;
create or replace function add_points(uid uuid, n int) returns void language plpgsql security definer set search_path=public as $$
begin update profiles set points=points+n where id=uid; end $$;
create or replace function redeem_points(uid uuid, cost int, naira numeric, ref text) returns boolean language plpgsql security definer set search_path=public as $$
begin update profiles set points=points-cost, balance=balance+naira where id=uid and points>=cost;
 if not found then return false; end if;
 insert into funds(user_id,reference,amount,method) values(uid,ref,naira,'Points reward'); return true; end $$;
revoke all on function add_points(uuid,int), redeem_points(uuid,int,numeric,text) from public, anon, authenticated;
grant execute on function add_points(uuid,int), redeem_points(uuid,int,numeric,text) to service_role;

-- Version 3: email receipts and price alerts
alter table profiles add column if not exists email_receipts boolean not null default true;
create table if not exists price_alerts(id bigserial primary key, user_id uuid not null references profiles(id) on delete cascade, grp text not null, plan text not null,
  target numeric(12,2) not null, active boolean not null default true, created_at timestamptz default now());
create table if not exists user_notices(id bigserial primary key, user_id uuid not null references profiles(id) on delete cascade, title text not null, message text not null, created_at timestamptz default now());
alter table price_alerts enable row level security; alter table user_notices enable row level security;

-- Version 4: plan validity, reseller prices, bank-transfer funding, smaller data plans
alter table plans add column if not exists validity text not null default '30 days';
alter table profiles add column if not exists tier text not null default 'user' check (tier in ('user','reseller')),
  add column if not exists dva_bank text, add column if not exists dva_number text, add column if not exists dva_name text;
insert into settings values ('rdisc','5'),('rfee','1000') on conflict do nothing;
insert into plans(grp,name,price,validity)
select v.grp,v.name,v.price,v.validity from (values ('MTN','100 MB',60,'1 day'),('MTN','300 MB',130,'7 days'),('MTN','500 MB',170,'30 days'),('Airtel','100 MB',50,'1 day'),('Airtel','300 MB',120,'7 days'),('Airtel','500 MB',160,'30 days'),('Glo','100 MB',50,'1 day'),('Glo','300 MB',120,'7 days'),('Glo','500 MB',160,'30 days'),('9mobile','100 MB',60,'1 day'),('9mobile','300 MB',140,'7 days'),('9mobile','500 MB',180,'30 days')) as v(grp,name,price,validity)
where not exists (select 1 from plans p where p.grp=v.grp and p.name=v.name);
