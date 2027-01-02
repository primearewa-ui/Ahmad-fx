import test from "node:test";
import assert from "node:assert/strict";

test("temporary checkout validates funding without creating a deposit or calling a payment provider", async t => {
  process.env.SUPABASE_URL = "https://checkout-fixture.example";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture";
  process.env.KORAPAY_TEMP_TEST_CHECKOUT = "true";
  let profile = {id:"fixture-user",email:"customer@example.test"};
  t.mock.method(globalThis,"fetch",async (input,options) => {
    const url = new URL(input);
    assert.equal(url.origin, process.env.SUPABASE_URL);
    assert.equal(options.method ?? "GET","GET");
    if (url.pathname === "/auth/v1/user") return Response.json({id:profile.id,aud:"authenticated"});
    assert.equal(url.pathname,"/rest/v1/profiles");
    return Response.json(profile);
  });
  const {default:handler} = await import("../api/topup.js");
  async function post(action, amount, authenticated=true) {
    const response = {code:200, status(code){this.code=code;return this;},json(data){this.data=data;return this;}};
    await handler({method:"POST",headers:authenticated?{authorization:"Bearer fixture-token"}:{},
      body:{provider:"korapay",action,amount}}, response);
    return response;
  }
  assert.equal((await post("test",500,false)).code,401);
  for (const invalid of ["", "99.99","500000.01","100.001","1e3",null])
    assert.equal((await post("test",invalid)).code,400);
  for (const amount of ["100","500.25","500000","500.25"]) {
    const result = await post("test",amount);
    assert.equal(result.code,200);
    assert.deepEqual(result.data,{url:"https://test-checkout.korapay.com/pay/5fYBRDqq1iYwcOW"});
  }
  assert.equal((await post("start",500)).code,409);
  profile = {...profile,suspended:true};
  assert.equal((await post("test",500)).code,403);
  process.env.KORAPAY_TEMP_TEST_CHECKOUT = "false";
  assert.equal((await post("test",500)).code,409);
});
