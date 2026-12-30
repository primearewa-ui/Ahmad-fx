import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {startCheckout, verifyCheckout, korapayWebhook, korapaySettings, korapaySetupIssues, initiateRefund} from "../lib/korapay.js";

test("hosted checkout, signed events and independent KoraPay charge/refund queries", async t=>{
  const env={GIGALY_SITE_URL:"https://gigaly.example",KORAPAY_SECRET_KEY:"fixture"};
  const cfg=korapaySettings(env), user={id:"fixture-account",email:"customer@example.test"};
  let row, tx,refund,redirect="https://checkout.korapay.com/ref/pay",queries=0;
  const settlements=[];
  const db={
    from(){
      const filters={};
      return {
        async insert(value){row={...value,status:"PENDING"};return {};},
        select(){return this;},eq(k,v){filters[k]=v;return this;},
        async maybeSingle(){return {data:Object.entries(filters).every(([k,v])=>row[k]===v)?row:null};}
      };
    },
    async rpc(name,args){settlements.push({name,args});return {data:args.outcome};}
  };
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    assert.equal(opts.redirect,"error");
    assert.equal(opts.headers.Authorization,"Bearer fixture");
    const path=url.replace("https://api.korapay.com/merchant/api/v1/","");
    const body=opts.body && JSON.parse(opts.body);
    const ok=data=>Response.json({status:true,data});
    if(path==="charges/initialize"){
      assert.equal(row.payment_ref,body.reference);
      assert.equal(body.description,"GIGASUB wallet funding");
      assert.equal(body.notification_url,cfg.origin+"/api/webhooks/korapay");
      assert.equal(body.customer.email,user.email);
      return ok({reference:body.reference,checkout_url:redirect});
    }
    if(path==="refunds/initiate"){refund=body;return ok({status:"processing"});}
    if(path==="refunds/"+refund?.reference) return ok({...refund,status:"success",currency:"NGN"});
    assert.equal(path,"charges/"+row.payment_ref);
    queries++;
    return ok(tx);
  });
  assert.equal((await startCheckout(db,user,"500.25",cfg)).url,redirect);
  const old=row.payment_ref;
  redirect="https://checkout.korapay.com.example.test/";
  await assert.rejects(startCheckout(db,user,500,cfg));
  assert.notEqual(old,row.payment_ref);
  const reference=row.payment_ref;
  assert.equal((await verifyCheckout(db,reference,cfg,"other")).status,404);
  const event=(type,data,signature=createHmac("sha256",cfg.secret).update(JSON.stringify(data)).digest("hex"))=>
    korapayWebhook(db,JSON.stringify({event:type,data}),signature,env);
  const data={reference,amount:500,currency:"NGN",status:"success"};
  assert.equal(await event("charge.success",data,"0".repeat(64)),401);
  assert.equal(queries,0);
  for(const mismatch of [{amount:50},{amount_paid:"499.99"},{currency:"USD"},{reference:old}]){
    tx={...data,amount_paid:500,...mismatch};
    await assert.rejects(event("charge.success",data));
  }
  assert.equal(settlements.length,0);
  tx={...data,status:"pending"};
  assert.equal(await event("charge.success",data),503);
  assert.equal(settlements.at(-1).args.paid,null);
  tx={...data,amount_paid:"500.00"};
  assert.equal(await event("charge.success",data),200);
  assert.deepEqual(settlements.at(-1),{name:"settle_kora",args:{ref:reference,paid:500,outcome:"SUCCESSFUL"}});
  const ref="GR"+"1".repeat(32);
  await initiateRefund({ref,source_ref:reference,amount:500},cfg);
  assert.equal(await event("refund.success",{reference:ref}),200);
  assert.deepEqual(settlements.at(-1),{name:"finish_kora_refund",args:{rid:ref,payment:reference,total:500,succeeded:true}});
});

test("checkout setup accepts a copied site URL and diagnoses missing settings without revealing keys",()=>{
  const env={GIGALY_SITE_URL:" https://gigaly.example/ ",KORAPAY_SECRET_KEY:"fixture"};
  assert.equal(korapaySettings(env).origin,"https://gigaly.example");
  assert.deepEqual(korapaySetupIssues(env),[]);
  for(const site of ["http://gigaly.example","https://user@gigaly.example/","https://gigaly.example/path","https://gigaly.example/?a=1",""]) {
    const bad={...env,GIGALY_SITE_URL:site};
    assert.equal(korapaySettings(bad),null);
    assert.match(korapaySetupIssues(bad).join(),/^GIGALY_SITE_URL/);
    assert.ok(!korapaySetupIssues(bad).join().includes(env.KORAPAY_SECRET_KEY));
  }
  assert.equal(korapaySettings({...env,KORAPAY_SECRET_KEY:" "}),null);
  assert.equal(korapaySetupIssues({}).length,2);
});
