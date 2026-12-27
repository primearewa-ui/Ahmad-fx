-- NEW PROJECTS: run this whole file once in Supabase > SQL Editor > New query > Run.
-- (Already set up before? Run update.sql instead.)
create table profiles(
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null, name text not null default 'Customer',
  balance numeric(12,2) not null default 0 check (balance >= 0),
  role text not null default 'user' check (role in ('user','admin')),
  api_key_hash text unique, key_prefix text,
  ref_code text unique default ('G'||upper(substr(md5(random()::text||clock_timestamp()::text),1,6))), referred_by uuid references profiles(id), created_at timestamptz default now());
create table plans(id serial primary key, grp text not null, name text not null,
  price numeric(12,2) not null, code text, active boolean default true);
create table orders(id bigserial primary key, ref text unique not null,
  user_id uuid not null references profiles(id), category text, network text, plan text,
  target text, amount numeric(12,2) not null, status text not null default 'pending',
  token text, supplier_ref text, created_at timestamptz default now());
create table funds(id bigserial primary key, user_id uuid not null references profiles(id),
  reference text unique not null, amount numeric(12,2) not null, method text, created_at timestamptz default now());
create table notices(id bigserial primary key, title text not null, message text not null, created_at timestamptz default now());
create table settings(key text primary key, value text);
create table admin_log(id bigserial primary key, admin_id uuid, action text, detail jsonb, created_at timestamptz default now());
alter table admin_log enable row level security;

-- Only the server (service role) touches these tables. No public policies on purpose.
alter table profiles enable row level security; alter table plans enable row level security;
alter table orders enable row level security; alter table funds enable row level security;
alter table notices enable row level security; alter table settings enable row level security;

create function handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin insert into profiles(id,email,name,referred_by) values(new.id,new.email,coalesce(new.raw_user_meta_data->>'name','Customer'),(select id from profiles where ref_code=upper(nullif(new.raw_user_meta_data->>'ref','')))); return new; end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

create function debit_wallet(uid uuid, amt numeric) returns boolean language plpgsql security definer set search_path=public as $$
begin update profiles set balance=balance-amt where id=uid and balance>=amt; return found; end $$;
create function credit_wallet(uid uuid, amt numeric, ref text, method text) returns boolean language plpgsql security definer set search_path=public as $$
begin insert into funds(user_id,reference,amount,method) values(uid,ref,amt,method) on conflict (reference) do nothing;
 if not found then return false; end if; update profiles set balance=balance+amt where id=uid; return true; end $$;
revoke all on function debit_wallet(uuid,numeric), credit_wallet(uuid,numeric,text,text) from public, anon, authenticated;
grant execute on function debit_wallet(uuid,numeric), credit_wallet(uuid,numeric,text,text) to service_role;

insert into settings values ('wa','2348147944519'),('dev','2348147944519'),('bonus','100'),('off','{}');
insert into plans(grp,name,price) values
('MTN','1 GB',280),('MTN','2 GB',560),('MTN','5 GB',1400),('MTN','10 GB',2800),('MTN','20 GB',5500),('MTN','40 GB',10500),
('Airtel','1 GB',270),('Airtel','2 GB',540),('Airtel','5 GB',1350),('Airtel','10 GB',2700),('Airtel','15 GB',4000),('Airtel','30 GB',7800),
('Glo','1 GB',260),('Glo','3 GB',780),('Glo','7 GB',1800),('Glo','10 GB',2600),('Glo','15 GB',3800),('Glo','25 GB',6200),
('9mobile','1 GB',300),('9mobile','2 GB',600),('9mobile','4 GB',1100),('9mobile','7 GB',1900),('9mobile','11 GB',2900),('9mobile','15 GB',3900),
('Exam pins','WAEC result checker',3500),('Exam pins','NECO result token',1300),('Exam pins','NABTEB result checker',1000),('Exam pins','JAMB UTME PIN',6200),('Exam pins','WAEC GCE registration PIN',18000),
('Cable TV','DStv Padi',4400),('Cable TV','DStv Yanga',6000),('Cable TV','DStv Compact',15700),('Cable TV','GOtv Jolli',5800),('Cable TV','GOtv Max',8500),('Cable TV','StarTimes Nova',1900);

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
