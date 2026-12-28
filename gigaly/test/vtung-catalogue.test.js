import test from "node:test";
import assert from "node:assert/strict";

const originalEnv = { ...process.env };
const originalFetch = globalThis.fetch, originalWarn = console.warn;
let instance = 0;

async function scenario({ env = {}, response, thrown }) {
  process.env.VTU_MODE = "sandbox";
  process.env.VTU_BASE_URL = "https://sandbox.vtu.ng/v1";
  process.env.VTU_SECRET_KEY = "vtu_sk_test_synthetic_secret";
  process.env.VTU_WEBHOOK_SECRET = "synthetic_webhook_secret";
  Object.assign(process.env, env);
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (thrown) throw new Error("vtu_sk_test_synthetic_secret");
    return new Response(JSON.stringify(response.body), {
      status: response.status, headers: { "retry-after": "2" }
    });
  };
  const logs = [];
  console.warn = (...args) => logs.push(args.join(" "));
  try {
    const { catalogue } = await import(`../lib/vtung.js?test=${instance++}`);
    const plans = await catalogue("MTN");
    const cachedPlans = await catalogue("MTN");
    assert.deepEqual(cachedPlans, plans);
    assert.equal(logs.some(line => /vtu_sk_test_synthetic_secret|synthetic_webhook_secret/.test(line)), false);
    return { plans, logs, calls };
  } finally {
    console.warn = originalWarn;
    globalThis.fetch = originalFetch;
    for (const key of ["VTU_MODE", "VTU_BASE_URL", "VTU_SECRET_KEY", "VTU_WEBHOOK_SECRET", "VTU_LIVE_AUTHORIZED"]) {
      if (originalEnv[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[key];
    }
  }
}

test("catalogue logs safe, actionable errors without exposing secrets", async () => {
  const cases = [
    [{ env: { VTU_SECRET_KEY: "wrong" } }, /configuration.*VTU_SECRET_KEY/, 0],
    [{ response: { status: 401, body: { secret: "vtu_sk_test_synthetic_secret" } } }, /provider_http.*401/, 1],
    [{ response: { status: 429, body: {} } }, /provider_http.*429/, 1],
    [{ response: { status: 200, body: {} } }, /invalid_response/, 1],
    [{ thrown: true }, /request_failed/, 1],
    [{ response: { status: 200, body: { data: [] } } }, /empty_catalogue/, 1],
    [{ response: { status: 200, body: { data: [{ name: "Broken" }] } } }, /invalid_plans/, 1]
  ];
  for (const [input, expected, calls] of cases) {
    const result = await scenario(input);
    assert.deepEqual(result.plans, []);
    assert.equal(result.calls, calls);
    assert.equal(result.logs.length, 1);
    assert.match(result.logs[0], expected);
  }
});

test("a successful catalogue keeps plans and caches the request", async () => {
  const result = await scenario({ response: { status: 200, body: { data: [
    { name: "MTN 1GB Daily", variation_code: "sbx_mtn_1gb", amount: 500 }
  ] } } });
  assert.equal(result.plans[0].code, "sbx_mtn_1gb");
  assert.equal(result.plans[0].price, 500);
  assert.equal(result.calls, 1);
  assert.deepEqual(result.logs, []);
});
