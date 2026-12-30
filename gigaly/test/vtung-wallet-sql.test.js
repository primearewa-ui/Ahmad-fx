import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('catalogue, wallet reservation, refund and profit use database transactions', async () => {
  const db = new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);');
    for (const file of ['schema.sql','vtung.sql','vtung-catalogue.sql','vtung-catalogue.sql'])
      await db.exec(await readFile(new URL('../supabase/'+file,import.meta.url),'utf8'));
    const q = async (sql,params=[]) => (await db.query(sql,params)).rows;
    const uid='11111111-1111-4111-8111-111111111111', a='22222222-2222-4222-8222-222222222222', b='33333333-3333-4333-8333-333333333333';
    await q("insert into auth.users(id,email) values($1,'fixture@example.test')",[uid]);
    await q('update profiles set balance=2000 where id=$1',[uid]);
    const entries=[{code:'provider-code-1',name:'1 GB',cost:500,fixedPrice:true,size:'1 GB',validity:null,available:true,badges:{}}];
    const firstSync=(await q("select sync_vtu_data_plans('sandbox','MTN',now(),$1::jsonb) as r",[JSON.stringify(entries)]))[0].r;
    assert.equal(firstSync.count,1); assert.equal(firstSync.added,1);
    await q("update vtu_data_plans set markup_value=100,fee_percentage=1,fee_fixed=0,other_expense=0 where variation_code='provider-code-1'");
    const start = async key => (await q("select start_vtu_data_order($1,$2,'sandbox','MTN','provider-code-1','08012345678',500,600,false) as r",[uid,key]))[0].r;
    assert.equal((await start(a)).created,true); assert.equal((await start(b)).created,false);
    assert.equal(Number((await q('select balance from profiles where id=$1',[uid]))[0].balance),1400);
    for (let i=0;i<2;i++) await q("select finish_vtu_order_with_cost($1,'provider-ref','provider-id','failed',null)",[a]);
    assert.equal(Number((await q('select balance from profiles where id=$1',[uid]))[0].balance),2000);
    assert.equal((await start(b)).created,true);
    await q("select finish_vtu_order_with_cost($1,'ref2','id2','delivered',450)",[b]);
    const report=(await q("select vtu_profit_report('sandbox') as r"))[0].r;
    assert.equal(report.all.completed,1); assert.equal(Number(report.all.gross_profit_known),150);
    assert.equal(Number(report.all.net_profit_known),144); assert.equal(report.all.failed,1);
    assert.equal(report.networks[0].network,'MTN');
    await q("update profiles set tier='reseller', balance=2000 where id=$1",[uid]);
    await q("update settings set value='5.5' where key='rdisc'");
    const discounted=(await q("select start_vtu_data_order($1,'55555555-5555-4555-8555-555555555555','sandbox','MTN','provider-code-1','08012345679',500,567,false) as r",[uid]))[0].r;
    assert.equal(discounted.created,true);
    const updated=[{...entries[0],validity:'7 days'}];
    const changed=(await q("select sync_vtu_data_plans('sandbox','MTN',now()+interval '1 second',$1::jsonb) as r",[JSON.stringify(updated)]))[0].r;
    assert.equal(changed.changed,1);
    assert.equal(Number((await q("select markup_value from vtu_data_plans where variation_code='provider-code-1'"))[0].markup_value),100);
    const stale=(await q("select sync_vtu_data_plans('sandbox','MTN',now()-interval '1 second','[]'::jsonb) as r"))[0].r;
    assert.equal(stale.stale,true);
    const removed=(await q("select sync_vtu_data_plans('sandbox','MTN',now()+interval '2 seconds','[]'::jsonb) as r"))[0].r;
    assert.equal(removed.unavailable,1);
    assert.equal((await start('44444444-4444-4444-8444-444444444444')).error,'plan');
    assert.equal((await q('select count(*)::int n from vtu_data_plans'))[0].n,1);
    for (const expected of [true,true,false]) assert.equal((await q("select reserve_vtu_requests('sandbox',5) as ok"))[0].ok,expected);
  } finally { await db.close(); }
});
