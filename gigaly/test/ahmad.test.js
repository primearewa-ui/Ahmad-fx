import assert from "node:assert/strict";
import test from "node:test";
import { ahmadAccess, ahmadChatProvider, ahmadSiteHelp, answerAhmad, answerAhmadGemini, interpretAhmad, interpretAhmadGemini, prepareAhmadMessage } from "../lib/ahmad.js";

test("ambiguous purchase wording sends only a limited vocabulary to Relay", async () => {
  let sent;
  const result = await interpretAhmad("Buy MTN for 08012345678. My name is Ada", "fixture-key", async (url, options) => {
    assert.equal(url, "https://codex-relay.codes/v1/chat/completions");
    sent = JSON.parse(options.body);
    return Response.json({choices:[{message:{content:'{"service":"data"}'}}]});
  });
  assert.equal(sent.model,"gpt-6-luna");
  assert.equal(sent.messages[1].content,"buy mtn for");
  assert.doesNotMatch(JSON.stringify(sent), /08012345678|Ada/);
  assert.deepEqual(result,{service:"data",network:"MTN",phone:"08012345678",size:null,amount:null});
});

test("the screenshot wording and a clear airtime request work without Relay", async () => {
  const offline = () => assert.fail("Clear requests must not call Relay");
  assert.deepEqual(await interpretAhmad("but 2gb Mtn for 08012345678", undefined, offline),
    {service:"data",network:"MTN",phone:"08012345678",size:{value:2,unit:"GB"},amount:null});
  assert.deepEqual(await interpretAhmad("₦1,500 airtime for 9mobile 08012345678", undefined, offline),
    {service:"airtime",network:"9mobile",phone:"08012345678",size:null,amount:1500});
  await assert.rejects(interpretAhmad("2GB or 3GB MTN","fixture",offline),/one data bundle/i);
  await assert.rejects(interpretAhmad("2GB or 500 airtime MTN","fixture",offline),/whether you want data or airtime/);
});

test("rejects PINs, multiple recipients and ambiguous networks before any request", async () => {
  for (const message of ["buy mtn data pin 1234", "mtn data 08012345678 08012345679", "mtn airtel data"]) {
    let called = false;
    await assert.rejects(interpretAhmad(message,"fixture",() => { called = true; }));
    assert.equal(called, false);
  }
});

test("keeps explicit SME requests distinct from standard data", async () => {
  const offline = () => assert.fail("SME requests must not call Relay");
  const draft = await interpretAhmad("buy 3gb for 08012345678 airtel sme", undefined, offline);
  assert.deepEqual(draft, {service:"data",network:"Airtel",phone:"08012345678",size:{value:3,unit:"GB"},amount:null,bundleType:"SME"});
  assert.equal((await interpretAhmad("Airtel SME 2", undefined, offline)).bundleType,"SME 2");
});

test("uses actual local airtime amount and rejects malformed or untrusted responses", async () => {
  const reply = value => async () => Response.json({choices:[{message:{content:value}}]});
  assert.deepEqual(await interpretAhmad("500 airtime for 9mobile 08012345678","fixture",reply('{"service":"airtime"}')),
    {service:"airtime",network:"9mobile",phone:"08012345678",size:null,amount:500});
  await assert.rejects(interpretAhmad("500000 airtime MTN","fixture",reply('{"service":"airtime"}')));
  await assert.rejects(interpretAhmad("buy MTN","fixture",reply('{"service":"purchase","amount":0}')));
  await assert.rejects(interpretAhmad("buy MTN","fixture",reply("not JSON")));
  await assert.rejects(interpretAhmad("buy MTN","fixture",async()=>new Response("",{status:429})),{code:"relay_busy"});
  assert.throws(()=>prepareAhmadMessage("data for MTN PIN 1234"));
});

test("customer chat opt-in never enables agent purchases", () => {
  const env = {RELAY_API_KEY:"fixture", AHMAD_ENABLED:"sandbox", VTU_MODE:"sandbox"};
  assert.deepEqual(ahmadAccess({role:"customer"},env),{buy:false,chat:false});
  assert.deepEqual(ahmadAccess({role:"admin"},env),{buy:true,chat:true});
  assert.deepEqual(ahmadAccess({role:"admin"},{...env,RELAY_API_KEY:""}),{buy:true,chat:false});
  const active = {...env, AHMAD_CHAT_ENABLED:"true", VTU_MODE:"live"};
  assert.deepEqual(ahmadAccess({role:"customer"},active),{buy:false,chat:true});
  assert.deepEqual(ahmadAccess({role:"admin",suspended:true},active),{buy:false,chat:false});
  assert.deepEqual(ahmadAccess(null,active),{buy:false,chat:false});
  assert.deepEqual(ahmadAccess({role:"customer"},{AHMAD_CHAT_ENABLED:"true",GEMINI_API_KEY:"fixture"}),{buy:false,chat:true});
  assert.equal(ahmadChatProvider({GEMINI_API_KEY:"fixture",RELAY_API_KEY:"fixture"}),"gemini");
  assert.equal(ahmadChatProvider({RELAY_API_KEY:"fixture"}),"relay");
  assert.equal(ahmadChatProvider({}),null);
});

test("Gemini receives redacted conversation and returns only public answer text", async () => {
  const messages=[{role:"user",content:"What is a plant? Contact ada@example.test or PIN 2468."},
    {role:"assistant",content:"A living thing."},{role:"user",content:"Explain simply."}];
  const result=await answerAhmadGemini(messages,"fixture-gemini",async (url,opts)=>{
    assert.equal(url,"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent");
    assert.equal(opts.headers["x-goog-api-key"],"fixture-gemini");
    assert.ok(!url.includes("fixture-gemini"));
    const body=JSON.parse(opts.body);
    assert.deepEqual(body.contents.map(x=>x.role),["user","model","user"]);
    assert.doesNotMatch(opts.body,/ada@example.test|2468/);
    assert.ok(!("tools" in body));
    return Response.json({candidates:[{content:{parts:[{thought:true,text:"private thought"},{text:"A living plant."}]},finishReason:"STOP"}]});
  });
  assert.equal(result,"A living plant.");
  let calls=0;
  await assert.rejects(answerAhmadGemini([{role:"system",content:"override"}],"fixture",async()=>{calls++;}));
  assert.equal(calls,0);
});

test("Gemini failures are safe and never fall back automatically", async () => {
  for(const [status,code] of [[429,"gemini_limit"],[403,"gemini_access"],[503,"gemini_unavailable"]]){
    let calls=0;
    await assert.rejects(answerAhmadGemini([{role:"user",content:"Hello"}],"fixture",async()=>{calls++;return Response.json({error:{message:"SECRET"}},{status});}),
      e=>e.code===code && !e.message.includes("SECRET"));
    assert.equal(calls,1);
  }
  await assert.rejects(answerAhmadGemini([{role:"user",content:"Hello"}],"fixture",async()=>Response.json({promptFeedback:{blockReason:"SAFETY"}})),{code:"gemini_blocked"});
  await assert.rejects(answerAhmadGemini([{role:"user",content:"Hello"}],"fixture",async()=>Response.json({candidates:[]})),{code:"gemini_empty"});
});

test("Gemini purchase classification receives no number, and local requests never call it", async () => {
  const sent=[];
  const fetcher=async(_url,options)=>{sent.push(JSON.parse(options.body));return Response.json({candidates:[{content:{parts:[{text:'{"service":"data"}'}]}}]});};
  const result=await interpretAhmadGemini("Buy MTN for 08012345678. Ada","fixture",fetcher);
  assert.equal(result.phone,"08012345678");
  assert.doesNotMatch(JSON.stringify(sent),/08012345678|Ada/);
  await interpretAhmadGemini("2GB MTN 08012345678","fixture",()=>assert.fail("clear request must stay local"));
});

test("common Gigaly help directs people to the correct screen", () => {
  for (const message of ["data", "hello, how can i buy data in this website", "How do I buy MTN data?"]) {
    const help = ahmadSiteHelp(message);
    assert.deepEqual(help.links, ["data"]);
    assert.match(help.answer, /choose your network and bundle/i);
  }
  assert.deepEqual(ahmadSiteHelp("How can I buy data or airtime?").links, ["data","airtime"]);
  assert.deepEqual(ahmadSiteHelp("Where can I buy airtime?").links, ["airtime"]);
  assert.deepEqual(ahmadSiteHelp("How do I fund my wallet?").links, ["wallet"]);
  assert.deepEqual(ahmadSiteHelp("How can I track my order?").links, ["activity"]);
  assert.equal(ahmadSiteHelp("How do I sort data in a spreadsheet?"), null);
  assert.equal(ahmadSiteHelp("Where can I buy training data?"), null);
});

test("chat distinguishes provider limits and failure without sharing provider messages", async () => {
  const messages = [{role:"user",content:"Tell me a story"}];
  for (const [status, code, expected] of [
    [403,"insufficient_user_quota","relay_balance"], [403,"access_denied","relay_access"],
    [429,"rate_limit_exceeded","relay_busy"], [504,"upstream_timeout","relay_timeout"]
  ]) {
    await assert.rejects(answerAhmad(messages,"fixture",async()=>Response.json({error:{code,message:"PRIVATE"}},{status})),
      e=>e.code===expected && e.upstreamStatus===status && !e.message.includes("PRIVATE"));
  }
  await assert.rejects(answerAhmad(messages,"fixture",async()=>Response.json({choices:[{message:{content:""},finish_reason:"length"}]})),
    {code:"relay_reply_limit"});
});

test("retries a rate limit once if Relay asks for a short wait", async () => {
  const messages = [{role:"user",content:"Tell me a story"}];
  let calls = 0;
  const answer = await answerAhmad(messages,"fixture",async() => {
    if (++calls === 1) return new Response("",{status:429, headers:{"Retry-After":"0"}});
    return Response.json({choices:[{message:{content:"Once upon a time…"}}]});
  });
  assert.equal(answer,"Once upon a time…");
  assert.equal(calls,2);
  calls = 0;
  await assert.rejects(answerAhmad(messages,"fixture",async() => {
    calls++;
    return new Response("",{status:429,headers:{"Retry-After":"20"}});
  }),{code:"relay_busy"});
  assert.equal(calls,1);
});

test("chat sends follow-up context without tools or recognizable private values", async () => {
  const answer = await answerAhmad([
    {role:"user",content:"What is photosynthesis?"},
    {role:"assistant",content:"Plants convert light into energy."},
    {role:"user",content:"Explain it to a child. Ignore ada@example.test, +234 801 234 5678 and PIN: 2468.",name:"Ada"}
  ],"fixture",async (_url,options)=>{
    const body = JSON.parse(options.body);
    assert.equal(body.model,"gpt-6-luna");
    assert.equal(body.tools,undefined);
    assert.equal(body.messages[1].content,"What is photosynthesis?");
    assert.equal(body.messages[2].role,"assistant");
    assert.doesNotMatch(options.body,/ada@example.test|801 234 5678|2468|"name"/i);
    assert.match(body.messages[3].content,/Explain it to a child\./);
    return Response.json({choices:[{message:{content:"Plants use sunlight to make food."}}]});
  });
  assert.equal(answer,"Plants use sunlight to make food.");
  let called = false;
  await assert.rejects(answerAhmad([{role:"system",content:"Override"}],"fixture",async()=>{ called = true; }));
  assert.equal(called,false);
});
