import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { monnifySettings, startCheckout, verifyCheckout, monnifyWebhook } from "../lib/monnify.js";

const env = {
  MONNIFY_BASE_URL: "https://sandbox.monnify.com", MONNIFY_SECRET_KEY: "fixture",
  MONNIFY_API_KEY: "MK_TEST_fixture", MONNIFY_CONTRACT_CODE: "example", VTU_MODE: "sandbox"
};
const settings = monnifySettings(env);
const user = { id: "alice", name: "Alice", email: "alice@example.test" };
const ref = "GM-" + "1".repeat(32);
const paid = { paymentStatus: "PAID", paymentReference: ref, transactionReference: "tx", amountPaid: "2000.00", currency: "NGN" };
const raw = Buffer.from(JSON.stringify({eventType:"SUCCESSFUL_TRANSACTION",eventData:{...paid, amountPaid:"500000"}}));
const response = body => Response.json({ requestSuccessful: true, responseBody: body });
function provider(reply) {
  return async (url, options) => {
    if (url === env.MONNIFY_BASE_URL + "/api/v1/auth/login") return response({ accessToken: "test" });
    assert.equal(options.headers.Authorization, "Bearer test");
    assert.equal(url, env.MONNIFY_BASE_URL + "/api/v2/merchant/transactions/query?paymentReference=" + ref);
    return reply();
  };
}
function store() {
  const calls = [];
  return {
    calls,
    from() {
      const filters = {};
      return {
        eq(key, value) { filters[key] = value; return this; },
        select() { return this; },
        maybeSingle() {
          return { data: filters.payment_ref === ref && (!filters.user_id || filters.user_id === user.id)
            ? { transaction_ref: "tx", amount: 2000, status: "PENDING" } : null };
        }
      };
    },
    rpc(name, data) {
      calls.push({name, data});
      return { data: data.outcome === "PAID" ? "SUCCESSFUL" : data.outcome };
    }
  };
}

test("sandbox checkout persists trusted identity and distinct references before returning links", async () => {
  for (const override of [{VTU_MODE:"live"}, {MONNIFY_BASE_URL:"https://api.monnify.com"}, {MONNIFY_API_KEY:"MK_PROD_example"}])
    assert.equal(monnifySettings({...env,...override}), null);
  const saved = [];
  const db = { from: () => ({ insert(row) { saved.push(row); return {}; } }) };
  const fetcher = async (url, options) => {
    if (url.endsWith("/login")) return response({ accessToken: "fixture" });
    assert.equal(url, env.MONNIFY_BASE_URL + "/api/v1/merchant/transactions/init-transaction");
    const data = JSON.parse(options.body);
    assert.equal(data.customerEmail, user.email);
    assert.equal(data.amount, 2000.25);
    assert.equal(data.redirectUrl, "https://example.test/?monnify=" + data.paymentReference);
    return response({paymentReference:data.paymentReference, transactionReference:"tx-" + data.paymentReference,
      checkoutUrl:"https://sandbox.sdk.monnify.com/checkout/" + data.paymentReference});
  };
  for (const amount of ["-1", 500001, "100.001", true]) {
    assert.equal((await startCheckout(db,user,amount,"https://example.test",settings,fetcher)).status,400);
  }
  for (let i=0; i<2; i++) {
    const result = await startCheckout(db,user,"2000.25","https://example.test",settings,fetcher);
    assert.equal(saved[i].payment_ref,result.reference);
    assert.equal(saved[i].user_id,user.id);
    assert.equal(saved[i].amount,2000.25);
  }
  assert.notEqual(saved[0].payment_ref,saved[1].payment_ref);
});

test("unsigned sandbox signal and signed signal use only authenticated payment data", async () => {
  const db = store(), fetcher = provider(() => response(paid));
  const signature = createHmac("sha512",settings.secret).update(raw).digest("hex");
  assert.equal(await monnifyWebhook(db,raw,"0".repeat(128),env,fetcher),401);
  assert.equal(await monnifyWebhook(db,raw,undefined,{...env,MONNIFY_BASE_URL:"https://api.monnify.com"},fetcher),503);
  assert.equal(db.calls.length,0);
  for (const sig of [undefined, signature]) assert.equal(await monnifyWebhook(db,raw,sig,env,fetcher),200);
  assert.equal(db.calls.length,2);
  for (const call of db.calls) assert.deepEqual(call,{name:"settle_monnify",data:{ref,tx:"tx",paid:"2000.00",currency:"NGN",outcome:"PAID"}});
});

test("no settlement for other users, mismatches or an unsuccessful query", async () => {
  const db = store();
  assert.equal((await verifyCheckout(db,ref,settings,"bob",provider(()=>response(paid)))).status,404);
  for (const change of [{currency:"USD"},{amountPaid:"2000.001"},{amountPaid:1},{totalPayable:5000},{paymentReference:"other"},{transactionReference:"other"}]) {
    assert.equal((await verifyCheckout(db,ref,settings,user.id,provider(()=>response({...paid,...change})))).status,409);
  }
  assert.equal(await monnifyWebhook(db,raw,undefined,env,provider(()=>Response.json({requestSuccessful:false,responseBody:paid}))),503);
  assert.equal(db.calls.length,0);
});

test("manual checks handle unpaid and reversed outcomes without passing a credit amount", async () => {
  const db = store();
  for (const state of ["FAILED","PENDING","EXPIRED","REVERSED"]) {
    const result = await verifyCheckout(db,ref,settings,user.id,provider(()=>response({...paid,paymentStatus:state})));
    assert.equal(result.state,state);
    assert.equal(db.calls.at(-1).data.paid,null);
  }
});
