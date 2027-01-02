-- Add service-only operations; existing account, ledger and order data is retained.
begin;
create or replace function public.owner_adjust_wallet(actor uuid, target uuid, delta numeric, adjustment_ref uuid, reason text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  ledger_ref text := 'ADM-' || adjustment_ref::text;
  entry record;
  kind text := case when delta > 0 then 'credit' else 'debit' end;
begin
  if not exists (select 1 from profiles where id=actor and role='admin' and not suspended) then
    raise exception 'Administrator required';
  end if;
  if target is null or adjustment_ref is null or delta is null or abs(delta) not between 1 and 500000
     or scale(delta)>2 or reason is null or length(btrim(reason)) not between 8 and 240 then
    raise exception 'Invalid wallet adjustment';
  end if;
  insert into funds(user_id,reference,amount,method)
    values(target,ledger_ref,delta,case when delta>0 then 'Admin credit' else 'Admin debit' end)
    on conflict (reference) do nothing;
  if not found then
    select user_id,amount into entry from funds where reference=ledger_ref;
    if entry.user_id=target and entry.amount=delta and exists (
      select 1 from admin_log where admin_id=actor and action=kind and
        detail @> jsonb_build_object('reference',ledger_ref,'reason',btrim(reason))
    ) then return jsonb_build_object('reference',ledger_ref,'duplicate',true);
    end if;
    raise exception 'Adjustment reference already used';
  end if;
  update profiles set balance=balance+delta where id=target and balance+delta>=0;
  if not found then raise exception 'Insufficient balance or missing account'; end if;
  insert into admin_log(admin_id,action,detail)
    values(actor,kind,jsonb_build_object('uid',target,'amount',delta,'reference',ledger_ref,'reason',btrim(reason)));
  return jsonb_build_object('reference',ledger_ref,'duplicate',false);
end $$;

create or replace function public.owner_overview()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  with boundaries as (
    select date_trunc('day', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos' as day,
           date_trunc('week',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos' as week,
           date_trunc('month',now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos' as month
  )
  select jsonb_build_object(
    'customers',(select count(*) from profiles where role='user'),
    'active',(select count(*) from profiles p join auth.users a on a.id=p.id
      where p.role='user' and not p.suspended and a.last_sign_in_at>=now()-interval '30 days'),
    'liability',(select coalesce(sum(balance),0) from profiles),
    'deposits',(select coalesce(sum(amount),0) from funds
      where amount>0 and method in ('Paystack','KoraPay','OPay transfer')),
    'wallet_refunds',(select coalesce(sum(amount),0) from funds where amount>0 and method='Refund'),
    'orders',(select jsonb_build_object(
      'delivered',count(*) filter(where status='delivered'),
      'pending',count(*) filter(where status='pending'),
      'failed',count(*) filter(where status='failed'),
      'day',coalesce(sum(amount) filter(where status='delivered' and created_at>=b.day),0),
      'week',coalesce(sum(amount) filter(where status='delivered' and created_at>=b.week),0),
      'month',coalesce(sum(amount) filter(where status='delivered' and created_at>=b.month),0)
    ) from orders cross join boundaries b),
    'popular',(select coalesce(jsonb_agg(rowx order by rowx.delivered desc,rowx.network,rowx.plan),'[]'::jsonb)
      from (select network,plan,count(*) as delivered from orders where category='data' and status='delivered'
        group by network,plan order by delivered desc,network,plan limit 5) rowx)
  )
$$;
revoke all on function public.owner_adjust_wallet(uuid,uuid,numeric,uuid,text),public.owner_overview() from public,anon,authenticated;
grant execute on function public.owner_adjust_wallet(uuid,uuid,numeric,uuid,text),public.owner_overview() to service_role;
commit;
