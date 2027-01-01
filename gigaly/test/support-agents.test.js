import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import sharp from "sharp";
import {support,supportPhoto} from "../lib/support.js";

test("private support: welcome, role boundaries, assignment, retries, history, storage and removal",async()=>{
  const db=new PGlite();
  const [owner,customer,agent,other,replacement]=[1,2,3,4,5].map(n=>String(n).repeat(8)+"-1111-4111-8111-111111111111");
  const q=async(sql,...params)=>(await db.query(sql,params)).rows[0]?.v;
  const act=(id,op,params={})=>q("select support_request($1,$2) v",id,{op,...params});
  const staff=(id,op,params={})=>act(id,op,{desk:true,peer:customer,...params});
  const apply=async name=>db.exec(await readFile(new URL("../supabase/"+name+".sql",import.meta.url),"utf8"));
  const as=async uid=>{await db.exec("reset role");await q("select set_config('test.uid',$1,false) v",uid);await db.exec("set role authenticated");};
  try{
    await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
      create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
      create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
      create table storage.objects(bucket_id text,name text);
      alter table storage.objects enable row level security;
      grant usage on schema auth,storage to authenticated;
      grant select,insert on storage.objects to authenticated;`);
    for(const name of ["schema","vtung","vtung-catalogue","monnify","gigaly-care","support-inbox","support-availability"])await apply(name);
    await q("insert into auth.users(id,email) values($1,'admin'),($2,'me'),($3,'agent'),($4,'other')",owner,customer,agent,other);
    await q("update profiles set role='admin' where id=$1",owner);
    await q("select support_chat($1,null,'send','old')",other);
    await apply("support-agents");
    await apply("support-agents");
    await apply("support-agent-locking");
    await apply("support-agent-locking");
    assert.deepEqual((await act(other,"read")).messages.map(m=>m.body),["old"]);
    assert.equal((await act(customer,"read")).messages[0].body,"We are connecting you to an agent right now. Please wait a moment while we get someone to assist you.");
    assert.equal((await act(customer,"read")).messages.length,1);
    for(let i=0;i<30;i++)assert.equal((await act(customer,"upload")).ok,true);
    await assert.rejects(act(customer,"upload"),/Upload limit/);
    const send={request:other,content:"Hello",image:"customer.jpg"};
    await act(customer,"send",send);
    assert.equal((await act(customer,"send",send)).messages.length,2);
    await assert.rejects(act(customer,"send",{...send,content:"Not the same request"}),/Retry mismatch/);
    const promote={email:"agent",label:"Agent 1"};
    await assert.rejects(act(customer,"promote",promote));
    await assert.rejects(staff(other,"read"));
    await act(owner,"promote",promote);
    assert.equal(await q("select role v from profiles where id=$1",agent),"user");
    await assert.rejects(staff(agent,"read"));
    await assert.rejects(staff(agent,"assign",{member:agent,revision:2}));
    await assert.rejects(staff(owner,"assign",{member:agent,revision:2}));
    await act(owner,"edit",{member:agent,revision:1,label:"Agent 1",available:true});
    await assert.rejects(act(agent,"avatar",{member:other,revision:2,image:"bad.jpg"}));
    assert.equal((await act(agent,"avatar-check",{member:agent,revision:2})).ok,true);
    await act(agent,"avatar",{member:agent,revision:2,image:"face.jpg"});
    await staff(owner,"assign",{member:agent,revision:2});
    await assert.rejects(staff(owner,"assign",{member:null,revision:2}));
    const inbox=await act(agent,"read",{desk:true,filter:"waiting"});
    assert.equal(inbox.threads.length,1);
    assert.equal(inbox.threads[0].pending,1);
    const thread=await staff(agent,"read");
    assert.equal(thread.count,0);
    await staff(agent,"send",{content:"Here",request:agent,image:"response.jpg",revision:thread.version});
    const chat=await act(customer,"read");
    assert.equal(chat.joined,"Agent 1");
    assert.equal(chat.messages.at(-1).avatar,"face.jpg");
    assert.equal(chat.messages.at(-1).photo,"response.jpg");
    const agentVersion=await q("select revision v from support_agents where user_id=$1",agent);
    await staff(owner,"assign",{member:agent,revision:chat.version});
    const sameAssignment=await act(customer,"read");
    assert.equal(sameAssignment.version,chat.version);
    assert.equal(sameAssignment.joined,"Agent 1");
    assert.equal(sameAssignment.avatar,"face.jpg");
    assert.equal(await q("select revision v from support_agents where user_id=$1",agent),agentVersion);
    await assert.rejects(staff(owner,"assign",{member:agent,revision:chat.version-1}));
    await q("update profiles set suspended=true where id=$1",agent);
    await assert.rejects(staff(agent,"read"));
    await assert.rejects(staff(agent,"send",{content:"suspended",request:agent,revision:chat.version}));
    await q("update profiles set suspended=false where id=$1",agent);
    assert.equal((await staff(agent,"older",{before:chat.messages.at(-1).id})).messages.length,2);
    assert.equal((await act(agent,"read",{desk:true,filter:"active"})).threads.length,1);
    const closed=await staff(agent,"close",{revision:chat.version});
    assert.equal((await act(agent,"read",{desk:true,filter:"resolved"})).threads.length,1);
    await staff(agent,"reopen",{revision:closed.version});
    await db.exec("insert into storage.objects values('gigasub-support','response.jpg'),('gigasub-support','customer.jpg'),('gigasub-support','face.jpg')");
    for(const id of [customer,agent,other]){
      await as(id);
      assert.equal(+await q("select count(*) v from storage.objects"),id===other?0:3);
      assert.equal(+await q("select count(*) v from support_messages where user_id=$1",customer),id===other?0:3);
      await assert.rejects(act(id,"promote",promote));
      await assert.rejects(q("update support_agents set enabled=true"));
      await assert.rejects(q("insert into storage.objects values('gigasub-support','other.jpg')"));
    }
    await db.exec("reset role");
    await q("insert into auth.users(id,email) values($1,'replacement')",replacement);
    await act(owner,"promote",{email:"replacement",label:"Agent 2"});
    await act(owner,"edit",{member:replacement,revision:1,label:"Agent 2",available:true});
    const beforeAssign=await staff(owner,"read");
    await staff(owner,"assign",{member:replacement,revision:beforeAssign.version});
    await assert.rejects(staff(agent,"read"));
    await assert.rejects(staff(owner,"assign",{member:agent,revision:beforeAssign.version}));
    const reassigned=await staff(replacement,"read");
    await staff(owner,"assign",{member:agent,revision:reassigned.version});
    await assert.rejects(staff(replacement,"read"));
    await act(owner,"remove",{member:agent,revision:4});
    await assert.rejects(staff(agent,"read"));
    await as(agent);
    assert.equal(+await q("select count(*) v from storage.objects"),0);
    assert.equal(+await q("select count(*) v from support_messages"),0);
  }finally{await db.close()}
});

test("photo validation, decoding and metadata removal",async()=>{
  const png=await sharp({create:{width:600,height:400,channels:3,background:"blue"}}).png().withMetadata().toBuffer();
  assert.ok((await sharp(png).metadata()).exif, "fixture must contain EXIF metadata");
  const image="data:image/png;base64,"+png.toString("base64");
  const result=await sharp(await supportPhoto(image,true)).metadata();
  assert.equal(result.format,"jpeg");
  assert.equal(result.width,256);
  assert.equal(result.exif,undefined);
  assert.equal(await supportPhoto(image.replace("png","jpeg")),null);
  assert.equal(await supportPhoto("data:image/jpeg;base64,/9j/"),null);
  assert.equal(await supportPhoto("data:image/svg+xml;base64,AA=="),null);
  assert.equal(await supportPhoto(image+"A".repeat(1400000)),null);
});

test("support API takes identity from session and ignores client-provided file paths",async()=>{
  const res={status(n){this.code=n;return this},json(x){return x}};
  const db={rpc:async(_,params)=>({data:params})};
  const user={id:"self",role:"user"};
  await support(db,user,{op:"promote"},res);
  assert.equal(res.code,403);
  const saved=await support(db,user,{op:"send",content:"text",uid:"other",image:"private.jpg"},res);
  assert.equal(saved.uid,"self");
  assert.equal(saved.args.image,undefined);
});

test("support upload distinguishes transient failures from lost authorization",async()=>{
  const response=()=>({status(n){this.code=n;return this},json(x){return x}});
  for(const [message,expected] of [["Not assigned",403],["Admin only",403],["Stale agent",409],["Assignment changed; refresh first",409],["Upload limit",429],["statement timeout",503]]){
    const res=response();
    const db={rpc:async()=>({error:{message}})};
    await support(db,{id:"user",role:"user"},{op:"avatar",photo:"photo"},res);
    assert.equal(res.code,expected,message);
  }
});

test("failed image sends clean up only after a confirmed transaction rollback",async()=>{
  const bytes=await sharp({create:{width:16,height:16,channels:3,background:"red"}}).png().toBuffer();
  const photo="data:image/png;base64,"+bytes.toString("base64");
  const request="66666666-6666-4666-8666-666666666666";
  for (const [code,shouldRemove] of [["40P01",true],["40001",true],["P0001",true],["22P02",true],["NETWORK",false]]){
    const removed=[];
    const db={
      rpc:async(_,params)=>params.args.op==="upload"?{data:{ok:true}}:{error:{code}},
      storage:{from:()=>({upload:async()=>({}),remove:async paths=>{removed.push(...paths);return {}}})}
    };
    const res={status(n){this.code=n;return this},json(x){return x}};
    await support(db,{id:"user",role:"user"},{op:"send",desk:false,request,content:"Hi",photo},res);
    assert.equal(removed.length,shouldRemove?1:0,code);
  }
});

test("failed image removal is logged without deleting unrelated files",async t=>{
  const bytes=await sharp({create:{width:16,height:16,channels:3,background:"red"}}).png().toBuffer();
  const photo="data:image/png;base64,"+bytes.toString("base64");
  const request="66666666-6666-4666-8666-666666666666";
  const warnings=[];
  t.mock.method(console,"warn",(...args)=>warnings.push(args));
  for (const mode of ["returned-error","thrown-error"]) {
    let uploaded;
    const removed=[];
    const db={
      rpc:async(_,params)=>params.args.op==="upload"?{data:{ok:true}}:{error:{code:"22P02"}},
      storage:{from:()=>({
        upload:async path=>{uploaded=path;return {}},
        remove:async paths=>{removed.push(...paths);if(mode==="thrown-error")throw Error("fixture");return {error:{message:"fixture"}}}
      })}
    };
    const res={status(n){this.code=n;return this},json(x){return x}};
    await support(db,{id:"user",role:"user"},{op:"send",desk:false,request,content:"Hi",photo},res);
    assert.deepEqual(removed,[uploaded]);
    assert.equal(res.code,409);
  }
  assert.equal(warnings.length,2);
});
