import assert from "node:assert/strict";
import test from "node:test";
import { interpretAhmad, prepareAhmadMessage } from "../lib/ahmad.js";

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
