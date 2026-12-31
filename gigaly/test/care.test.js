import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";

test("refund, funding, permissions and support transactions against upgraded database", async()=>{
  const db=new PGlite();
  const uid="11111111-1111-4111-8111-111111111111", staff="22222222-2222-4222-8222-222222222222";
  const other="33333333-3333-4333-8333-333333333333";
  const q=async(sql,...args)=>(await db.query(sql,args)).rows[0]?.v;
  const balance=async()=>Number(await q("select balance v from profiles where id=$1",uid));
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
      create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid')::uuid $$;`);
    const apply=async name=>db.exec(await readFile(new URL("../supabase/"+name+".sql",import.meta.url),"utf8"));
    for(const name of ["schema","vtung","vtung-catalogue","monnify"]) await apply(name);
    await q("insert into auth.users(id,email) values($1,'customer'),($2,'admin'),($3,'other')",uid,staff,other);
    await q("update profiles set role='admin' where id=$1",staff);
    await q("select credit_wallet($1,2000,'old','Historical')",uid);
    await apply("gigaly-care");
    await apply("gigaly-care");
    await apply("support-inbox");
    assert.equal(await balance(),2000);
    await q("insert into korapay_topups(payment_ref,user_id,amount) values ('PAY',$1,500)",uid);
    await assert.rejects(q("select settle_kora('PAY',501,'SUCCESSFUL')"));
    await q("select settle_kora('PAY',null,'PENDING')");
    assert.equal(await balance(),2000);
    for(let i=0;i<2;i++) await q("select settle_kora('PAY',500,'SUCCESSFUL')");
    assert.equal(await balance(),2500);
    const request=(source,user=uid)=>q("select request_refund($1,$2,'Duplicate charge') v",user,source);
    const review=(rid,op,user=staff)=>q("select review_refund($1,$2,$3,'Verified duplicate') v",user,rid,op);
    await assert.rejects(request("PAY",other));
    const p=await request("PAY");
    await assert.rejects(review(p,"approve",other));
    await review(p,"approve");
    const attempt=await review(p,"process");
    assert.equal(attempt.initiate,true);
    await assert.rejects(review(p,"process"));
    assert.equal(await balance(),2000);
    for(let i=0;i<2;i++) await q("select finish_kora_refund($1,'PAY',500,false)",attempt.ref);
    assert.equal(await balance(),2500);
    await request("PAY");
    await review(p,"approve");
    const next=await review(p,"process");
    assert.notEqual(next.ref,attempt.ref);
    await assert.rejects(q("select finish_kora_refund($1,'PAY',501,true)",next.ref));
    for(let i=0;i<2;i++) await q("select finish_kora_refund($1,'PAY',500,true)",next.ref);
    assert.equal(await balance(),2000);
    assert.equal(await q("select status v from korapay_topups where payment_ref='PAY'"),"REVERSED");
    await q("insert into korapay_topups(payment_ref,user_id,amount) values ('late',$1,500)",uid);
    const late=await request("late");
    await q("select settle_kora('late',500,'SUCCESSFUL')");
    assert.equal(await q("select status v from refund_cases where ref=$1",late),"reconciled");
    const key="44444444-4444-4444-8444-444444444444";
    const order=await q("select start_vtung_order($1,$2,'airtime','MTN','Airtime','08012345678',100,false) v",uid,key);
    const id=await request(order.ref);
    await assert.rejects(review(id,"approve"));
    assert.equal(await balance(),2400);
    for(let i=0;i<2;i++) await q("select finish_vtung_order($1,'tx','supplier','failed')",key);
    assert.equal(await balance(),2500);
    assert.equal(await q("select status v from refund_cases where ref=$1",id),"refunded");
    await assert.rejects(review(id,"process"));
    await q("select reserve_purchase($1,'legacy','data','MTN','1GB','08012345678',200)",uid);
    await q("update orders set status='delivered' where ref='legacy'");
    const rid=await request("legacy");
    await review(rid,"reject");
    await request("legacy");
    await review(rid,"approve");
    await review(rid,"process");
    await assert.rejects(review(rid,"process"));
    assert.equal(await balance(),2500);
    assert.equal(Number(await q("select count(*) v from admin_log where action like 'refund:%'")),7);
    assert.equal(Number(await q("select count(*) v from refund_events where case_ref=$1",rid)),5);
    const chat=(u,to,op,text=null)=>q("select support_chat($1,$2,$3,$4) v",u,to,op,text);
    assert.equal((await chat(uid,null,"send","Hello")).event,"New conversation");
    assert.equal((await chat(uid,null,"send","Second")).event,"New message");
    assert.equal((await q("select chat_summary($1) v",staff)).count,2);
    assert.equal(await q("select support_inbox($1,0) v",other),null);
    assert.equal(await q("select support_history($1,$2,100) v",other,uid),null);
    assert.equal((await q("select support_history($1,$2,2) v",staff,uid))[0].body,"Hello");
    assert.equal((await chat(staff,uid,"read")).count,0);
    await chat(uid,null,"send","Again");
    assert.equal((await chat(other,uid,"read")).messages,null);
    assert.equal((await chat(staff,null,"read")).threads[0].unread,true);
    await chat(staff,uid,"send","Welcome");
    assert.equal((await q("select chat_summary($1) v",uid)).unread,true);
    assert.equal((await chat(uid,null,"read")).messages.at(-1).body,"Welcome");
    assert.equal((await chat(staff,uid,"close")).closed,true);
    await assert.rejects(chat(other,uid,"reopen"));
    assert.equal((await chat(staff,uid,"reopen")).closed,false);
    assert.equal((await chat(uid,null,"send","Thanks")).event,"Customer reply");
    await assert.rejects(chat(other,null,"online"));
    assert.equal((await chat(staff,null,"online")).online,true);
    await apply("support-availability");
    const change=(id,on,version)=>q("select set_support_availability($1,$2,$3) v",id,on,version);
    await assert.rejects(change(other,false,1));
    await q("update support_presence set expires=now()-interval '1 second'");
    assert.equal((await chat(uid,null,"read")).online,true);
    await chat(staff,null,"offline");
    assert.equal((await chat(uid,null,"read")).online,true);
    assert.equal((await change(staff,false,1)).online,false);
    await assert.rejects(change(staff,true,1));
    await apply("support-availability");
    assert.equal((await chat(uid,null,"send","Offline")).online,false);
    await change(staff,true,2);
    await apply("support-availability");
    assert.equal((await chat(uid,null,"read")).online,true);
    assert.equal(await q("select has_function_privilege('authenticated','set_support_availability(uuid,boolean,bigint)','execute') v"),false);
    await db.exec("set test.uid='"+other+"';set role authenticated;");
    assert.equal(Number(await q("select count(*) v from support_messages")),0);
    await assert.rejects(q("select settle_kora('PAY',500,'SUCCESSFUL')"));
  } finally { await db.close(); }
});

test("VTU.ng data and airtime reserve before send, then wait for final outcomes", async t=>{
  Object.assign(process.env,{SUPABASE_URL:"https://fixture.example.test",SUPABASE_SERVICE_ROLE_KEY:"fixture",
    VTU_MODE:"sandbox",VTU_BASE_URL:"https://sandbox.vtu.ng/v1",VTU_SECRET_KEY:"vtu_sk_test_fixture",VTU_WEBHOOK_SECRET:"fixture"});
  const {admin}=await import("../lib/db.js");
  const {purchasePartner}=await import("../lib/vtung-orders.js");
  let outcome, reserved, sent;
  t.mock.method(admin,"rpc",async(name,args)=>{
    if (name==="reserve_vtu_requests") return {data:true};
    if (name.startsWith("start_vtu")) {
      reserved=args.request_key;
      return {data:{created:true,ref:"order",status:"pending"}};
    }
    assert.equal(name,"finish_vtu_order_with_cost");
    assert.equal(args.request_key,reserved);
    return {data:{status:args.outcome}};
  });
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    if(url.endsWith("data-plans?network=mtn")) return Response.json({data:[{name:"1GB",variation_code:"P1",amount:200,fixed_price:true}]});
    assert.ok(reserved);
    assert.equal(opts.headers["Idempotency-Key"],reserved);
    sent=JSON.parse(opts.body);
    if (outcome==="timeout") throw Error("timeout");
    return Response.json({transaction:{id:"provider",reference:"ref",type:{value:"bill_payment"},
      status:{value:outcome,is_final:true},idempotency_key:reserved}});
  });
  for(const [svc,state,expected] of [["data","completed","delivered"],["airtime","failed","failed"],["airtime","timeout","pending"]]){
    reserved=null;
    outcome=state;
    const result=await purchasePartner({id:"customer"},{svc,amount:250,code:"P1",target:"08012345678",network:"MTN"},{});
    assert.equal(result.status,expected);
    assert.equal(svc==="data"?sent.variation_code:sent.amount,svc==="data"?"P1":250);
  }
});
