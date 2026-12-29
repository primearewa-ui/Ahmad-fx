-- Sandbox database only. Apply after schema.sql and update.sql.
begin;
create table if not exists public.monnify_topups (
  payment_ref text primary key,
  transaction_ref text unique not null,
  user_id uuid not null references public.profiles(id),
  amount numeric(12,2) not null check (amount between 100 and 500000),
  status text not null default 'PENDING'
    check (status in ('PENDING','SUCCESSFUL','FAILED','EXPIRED','REVERSED')),
  created_at timestamptz not null default now(),
  checked_at timestamptz,
  credited_at timestamptz
);
create index if not exists monnify_history on public.monnify_topups(user_id,created_at desc);
alter table public.monnify_topups enable row level security;
revoke all on public.monnify_topups from public, anon, authenticated;
grant select, insert on public.monnify_topups to service_role;

create or replace function public.settle_monnify(
  ref text, tx text, outcome text, paid numeric, currency text
) returns text language plpgsql security definer set search_path = public as $$
declare t monnify_topups%rowtype;
begin
  select * into t from monnify_topups where payment_ref=ref and transaction_ref=tx for update;
  if not found then raise exception 'Unknown top-up'; end if;
  if outcome is null or outcome not in ('PAID','PENDING','FAILED','EXPIRED','REVERSED')
    then raise exception 'Invalid outcome'; end if;
  -- Reversals after credit require review: never silently take funds from a customer.
  if outcome='REVERSED' then
    update monnify_topups set status='REVERSED', checked_at=now() where payment_ref=ref;
    return 'REVERSED';
  end if;
  if t.status <> 'PENDING' then return t.status; end if;
  if outcome='PAID' then
    if currency is distinct from 'NGN' or paid is distinct from t.amount then
      raise exception 'Top-up mismatch';
    end if;
    if not credit_wallet(t.user_id,t.amount,t.payment_ref,'Monnify sandbox') then
      raise exception 'Ledger conflict';
    end if;
    update monnify_topups set status='SUCCESSFUL',credited_at=now(),checked_at=now() where payment_ref=ref;
    return 'SUCCESSFUL';
  end if;
  update monnify_topups set status=outcome,checked_at=now() where payment_ref=ref;
  return outcome;
end $$;
revoke all on function public.settle_monnify(text,text,text,numeric,text) from public,anon,authenticated;
grant execute on function public.settle_monnify(text,text,text,numeric,text) to service_role;
commit;
