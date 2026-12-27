-- Apply after schema.sql and update.sql. Safe to run again.
begin;
create table if not exists public.opay_deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  amount numeric(12,2) not null check (amount between 100 and 500000),
  transfer_ref text not null check (transfer_ref ~ '^[A-Z0-9-]{6,100}$'),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id),
  unique (user_id, transfer_ref)
);
create index if not exists opay_deposits_queue on public.opay_deposits(status, created_at);
alter table public.opay_deposits enable row level security;
revoke all on public.opay_deposits from public, anon, authenticated;
grant select on public.opay_deposits to service_role;

create or replace function public.submit_opay_deposit(customer uuid, deposit_amount numeric, bank_ref text)
returns text language plpgsql security definer set search_path = public as $$
begin
  perform 1 from profiles where id = customer and not suspended for update;
  if not found then return 'unavailable'; end if;
  if exists (select from opay_deposits where user_id = customer and transfer_ref = bank_ref)
    then return 'duplicate'; end if;
  if (select count(*) from opay_deposits where user_id = customer and created_at >= now() - interval '1 day') >= 10
    then return 'limit'; end if;
  insert into opay_deposits(user_id, amount, transfer_ref) values (customer, deposit_amount, bank_ref);
  return 'pending';
end $$;

create or replace function public.review_opay_deposit(actor uuid, deposit_id uuid, decision text, bank_ref text)
returns text language plpgsql security definer set search_path = public as $$
declare d opay_deposits%rowtype;
begin
  if not exists (select from profiles where id = actor and role = 'admin' and not suspended)
    then return 'forbidden'; end if;
  if decision is null or decision not in ('approved','rejected') then return 'invalid'; end if;
  select * into d from opay_deposits where id = deposit_id for update;
  if not found then return 'missing'; end if;
  if d.status <> 'pending' then return 'reviewed'; end if;
  if decision = 'approved' then
    if bank_ref is distinct from d.transfer_ref then return 'mismatch'; end if;
    -- The funds reference is unique across all wallets; this and the review commit together.
    if not credit_wallet(d.user_id, d.amount, 'OPAY-' || d.transfer_ref, 'OPay transfer')
      then return 'duplicate'; end if;
  end if;
  update opay_deposits set status = decision, reviewed_at = now(), reviewed_by = actor where id = d.id;
  insert into admin_log(admin_id, action, detail)
    values (actor, 'opay_' || decision, jsonb_build_object('deposit_id', d.id, 'uid', d.user_id, 'amount', d.amount));
  return decision;
end $$;

revoke all on function public.submit_opay_deposit(uuid,numeric,text), public.review_opay_deposit(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.submit_opay_deposit(uuid,numeric,text), public.review_opay_deposit(uuid,uuid,text,text) to service_role;
commit;
