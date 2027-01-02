import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import {articles,searchArticles} from "../public/help-centre.js";

const owner="11111111-1111-4111-8111-111111111111";
const customer="22222222-2222-4222-8222-222222222222";
const reference="33333333-3333-4333-8333-333333333333";
const debitRef="44444444-4444-4444-8444-444444444444";
const env=process.env;
env.SUPABASE_URL ||= "https://control.example.invalid";
env.SUPABASE_SERVICE_ROLE_KEY ||= "synthetic";
const {controlCentre,checkSupplierWallet}=await import("../lib/control-centre.js");

function reply(){
  return {statusCode:200,setHeader(k,v){this[k]=v},status(code){this.statusCode=code;return this},json(x){this.body=x;return this}};
}
test("private control actions reject customers, agents and suspended admins",async()=>{
  for(const user of [null,{role:"user",agent:true},{role:"admin",suspended:true}]){
    const response=reply();
    await controlCentre({},user,{action:"controlDocs"},response);
    assert.equal(response.statusCode,403);
    assert.equal(response["Cache-Control"],"no-store");
  }
  const response=reply();
  await controlCentre({},{role:"admin"},{action:"controlDocs"},response);
  assert.ok(response.body.guides.length>=8);
});

test("manual adjustments require the configured admin, a reason and a stable request ID",async()=>{
  const original=env.GIGASUB_OWNER_ID;
  env.GIGASUB_OWNER_ID=owner;
  try{
    let response=reply();
    const body={action:"debit",uid:customer,amount:20.25,reason:"Correct duplicate adjustment",reference};
    await controlCentre({},{id:customer,role:"admin"},body,response);
    assert.equal(response.statusCode,403);
    response=reply();
    await controlCentre({},{id:owner,role:"admin"},{...body,reason:""},response);
    assert.equal(response.statusCode,400);
    const db={rpc(name,args){
      assert.equal(name,"owner_adjust_wallet");
      assert.deepEqual(args,{actor:owner,target:customer,delta:-20.25,adjustment_ref:reference,reason:body.reason});
      return {data:{reference:"ADM-"+reference},error:null};
    }};
    response=reply();
    await controlCentre(db,{id:owner,role:"admin"},body,response);
    assert.equal(response.body.reference,"ADM-"+reference);
  }finally{if(original===undefined)delete env.GIGASUB_OWNER_ID;else env.GIGASUB_OWNER_ID=original}
});

test("transaction list queries are bounded and retain filters across pages",async()=>{
  const seen=[];
  const query={select(...x){seen.push(["select",...x]);return this},ilike(...x){seen.push(["ilike",...x]);return this},
    eq(...x){seen.push(["eq",...x]);return this},order(...x){seen.push(["order",...x]);return this},
    range(...x){seen.push(["range",...x]);return {data:Array.from({length:26},(_,i)=>({id:i})),error:null}}};
  const response=reply();
  await controlCentre({from(t){assert.equal(t,"orders");return query}},{role:"admin"},
    {action:"controlOrders",offset:50,filter:"pending",by:"email",query:"reader@example.test"},response);
  assert.equal(response.body.rows.length,25);
  assert.equal(response.body.more,true);
  assert.match(seen[0][1],/profiles!inner/);
  assert.deepEqual(seen[1],["ilike","profiles.email","%reader@example.test%"]);
  assert.deepEqual(seen[2],["eq","status","pending"]);
  assert.deepEqual(seen.at(-1),["range",50,75]);
});

test("adjustment and audit update together, retries deduplicate, and overview excludes pending sales",async()=>{
  const db=new PGlite();
  const exec=async(name)=>db.exec(await readFile(new URL("../supabase/"+name+".sql",import.meta.url),"utf8"));
  const one=async(sql,...p)=>(await db.query(sql,p)).rows[0];
  const adjust=(actor,delta,id,reason="Customer incident correction")=>one("select owner_adjust_wallet($1,$2,$3,$4,$5) value",actor,customer,delta,id,reason);
  try{
    await db.exec(`create role anon;create role authenticated;create role service_role;
      create schema auth;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb,last_sign_in_at timestamptz);
      create function auth.uid() returns uuid language sql as $$select null::uuid$$;`);
    await exec("schema");await exec("owner-control");await exec("owner-control");
    await one("insert into auth.users(id,email,last_sign_in_at) values($1,'admin',now()),($2,'customer',now())",owner,customer);
    await one("update profiles set role='admin' where id=$1",owner);
    await assert.rejects(adjust(customer,100,reference),/Administrator required/);
    await db.exec("set role service_role");
    assert.equal((await adjust(owner,100,reference)).value.duplicate,false);
    assert.equal((await adjust(owner,100,reference)).value.duplicate,true);
    await assert.rejects(adjust(owner,99,reference),/already used/);
    await assert.rejects(adjust(owner,-101,debitRef),/Insufficient balance/);
    assert.equal((await adjust(owner,-20.25,debitRef)).value.duplicate,false);
    await db.exec("reset role");
    assert.equal(Number((await one("select balance from profiles where id=$1",customer)).balance),79.75);
    assert.equal(Number((await one("select count(*) from funds")).count),2);
    assert.equal(Number((await one("select count(*) from admin_log where admin_id=$1 and detail->>'reason'=$2",owner,"Customer incident correction")).count),2);
    await one("insert into orders (ref,user_id,category,network,plan,amount,status) values ('a',$1,'data','MTN','1 GB',25,'delivered'),('b',$1,'data','MTN','2 GB',200,'pending')",customer);
    const {value:m}=await one("select owner_overview() value");
    assert.deepEqual([m.customers,m.active,m.orders.day,m.orders.pending,m.liability,m.deposits],[1,1,25,1,79.75,0]);
    assert.equal(m.popular[0].plan,"1 GB");
    await db.exec("set role authenticated");
    await assert.rejects(one("select owner_overview()"),/permission denied/);
    await assert.rejects(adjust(owner,100,reference),/permission denied/);
  }finally{await db.close()}
});

test("Help Centre search matches topic and body without markup",()=>{
  assert.equal(new Set(articles.map(a=>a.slug)).size,articles.length);
  assert.ok(searchArticles("missing deposit").some(a=>a.slug==="missing-deposit"));
  assert.ok(searchArticles("purchase pin").some(a=>a.slug==="buy-data"));
  assert.deepEqual(searchArticles("<script>"),[]);
});

test("supplier wallet check consumes the request budget and exposes only balance and health",async()=>{
  const mode=env.VTU_MODE, threshold=env.VTU_LOW_BALANCE_NGN;
  try{
    env.VTU_MODE="sandbox";env.VTU_LOW_BALANCE_NGN="2000";
    const db={rpc(name,args){
      assert.equal(name,"reserve_vtu_requests");assert.deepEqual(args,{env:"sandbox",slots:1});
      return {data:true};
    }};
    const result=await checkSupplierWallet(db,async path=>{
      assert.equal(path,"/wallet");
      return {status:200,body:{data:[{currency:"NGN",balance:100,status:"active",id:"do-not-expose"}]}};
    });
    assert.deepEqual({...result,ms:0},{state:"connected",mode:"sandbox",ms:0,balance:100,walletStatus:"active",low:false});
    assert.equal((await checkSupplierWallet({rpc:()=>({data:false})},()=>assert.fail("No provider call"))).state,"rate-limited");
    assert.equal((await checkSupplierWallet(db,async()=>({status:200,body:{data:[{currency:"NGN",balance:"100"}]}}))).state,"unavailable");
  }finally{
    if(mode===undefined)delete env.VTU_MODE;else env.VTU_MODE=mode;
    if(threshold===undefined)delete env.VTU_LOW_BALANCE_NGN;else env.VTU_LOW_BALANCE_NGN=threshold;
  }
});
