import assert from "node:assert/strict";
import test from "node:test";
import { ahmadAccess, answerAhmad, interpretAhmad, prepareAhmadMessage } from "../lib/ahmad.js";

test("sends only a limited vocabulary to Relay and keeps recipient and size local", async () => {
  let sent;
  const result = await interpretAhmad("Buy 2GB MTN for 08012345678. My name is Ada", "fixture-key", async (url, options) => {
    assert.equal(url, "https://codex-relay.codes/v1/chat/completions");
    sent = JSON.parse(options.body);
    return Response.json({choices:[{message:{content:'{"service":"data"}'}}]});
  });
  assert.equal(sent.model,"gpt-6-luna");
  assert.equal(sent.messages[1].content,"buy gb mtn for");
  assert.doesNotMatch(JSON.stringify(sent), /08012345678|Ada|2GB/);
  assert.deepEqual(result,{service:"data",network:"MTN",phone:"08012345678",size:{value:2,unit:"GB"},amount:null});
});

test("rejects PINs, multiple recipients and ambiguous networks before any request", async () => {
  for (const message of ["buy mtn data pin 1234", "mtn data 08012345678 08012345679", "mtn airtel data"]) {
    await assert.rejects(interpretAhmad(message,"fixture",() => { throw new Error("should not call"); }));
  }
});

test("uses actual local airtime amount and rejects malformed or untrusted responses", async () => {
  const reply = value => async () => Response.json({choices:[{message:{content:value}}]});
  assert.deepEqual(await interpretAhmad("500 airtime for 9mobile 08012345678","fixture",reply('{"service":"airtime"}')),
    {service:"airtime",network:"9mobile",phone:"08012345678",size:null,amount:500});
  await assert.rejects(interpretAhmad("500000 airtime MTN","fixture",reply('{"service":"airtime"}')));
  await assert.rejects(interpretAhmad("buy data MTN","fixture",reply('{"service":"purchase","amount":0}')));
  await assert.rejects(interpretAhmad("buy data MTN","fixture",reply("not JSON")));
  await assert.rejects(interpretAhmad("buy data MTN","fixture",async()=>new Response("",{status:429})));
  assert.throws(()=>prepareAhmadMessage("data for MTN PIN 1234"));
});

test("customer chat opt-in never enables agent purchases", () => {
  const env = {RELAY_API_KEY:"fixture", AHMAD_ENABLED:"sandbox", VTU_MODE:"sandbox"};
  assert.deepEqual(ahmadAccess({role:"customer"},env),{buy:false,chat:false});
  assert.deepEqual(ahmadAccess({role:"admin"},env),{buy:true,chat:true});
  const active = {...env, AHMAD_CHAT_ENABLED:"true", VTU_MODE:"live"};
  assert.deepEqual(ahmadAccess({role:"customer"},active),{buy:false,chat:true});
  assert.deepEqual(ahmadAccess({role:"admin",suspended:true},active),{buy:false,chat:false});
  assert.deepEqual(ahmadAccess(null,active),{buy:false,chat:false});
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
