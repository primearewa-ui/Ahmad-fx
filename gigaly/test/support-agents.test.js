import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import sharp from "sharp";
import {support,supportPhoto} from "../lib/support.js";

test("private support: welcome, role boundaries, assignment, retries, history, storage and removal",async()=>{
  const db=new PGlite();
  const [owner,customer,agent,other]=[1,2,3,4].map(n=>String(n).repeat(8)+"-1111-4111-8111-111111111111");
  const q=async(sql,...params)=>(await db.query(sql,params)).rows[0]?.v;
  const act=(id,op,params={})=>q("select support_request($1,$2) v",id,{op,...params});
  const staff=(id,op,params={})=>act(id,op,{desk:true,peer:customer,...params});
  const apply=async name=>db.exec(await readFile(new URL("../supabase/"+name+".sql",import.meta.url),"utf8"));
  const as=async uid=>db.exec("reset role;set test.uid='"+uid+"';set role authenticated;");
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
    await act(owner,"remove",{member:agent,revision:3});
    await assert.rejects(staff(agent,"read"));
    await as(agent);
    assert.equal(+await q("select count(*) v from storage.objects"),0);
    assert.equal(+await q("select count(*) v from support_messages"),0);
  }finally{await db.close()}
});

test("photo validation, decoding and metadata removal",async()=>{
  const png=await sharp({create:{width:600,height:400,channels:3,background:"blue"}}).png().withMetadata().toBuffer();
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
