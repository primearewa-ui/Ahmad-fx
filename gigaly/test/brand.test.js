import test from "node:test";
import assert from "node:assert/strict";
import { brandCopy } from "../lib/brand.js";
import { sendReceipt } from "../lib/mail.js";

test("announcements show the new name without rewriting URLs, emails or references", () => {
  assert.equal(brandCopy("Welcome to Gigaly. Visit https://gigaly.example/gigaly or email gigaly@example.test. Keep gigaly-123."),
    "Welcome to GIGASUB. Visit https://gigaly.example/gigaly or email gigaly@example.test. Keep gigaly-123.");
});

test("email receipts preserve the configured address and order reference", async t => {
  const old = { RESEND_API_KEY: process.env.RESEND_API_KEY, RECEIPT_FROM: process.env.RECEIPT_FROM };
  t.after(() => {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.RESEND_API_KEY = "fixture";
  process.env.RECEIPT_FROM = "Gigaly <gigaly@example.test>";
  const send = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 200 }));
  await sendReceipt({ email: "customer@example.test" }, { ref: "GK-123", network: "MTN", plan: "Data", amount: 100 });
  const body = JSON.parse(send.mock.calls[0].arguments[1].body);
  assert.equal(body.from, "GIGASUB <gigaly@example.test>");
  assert.equal(body.subject, "Your GIGASUB receipt GK-123");
  assert.match(body.html, /<h2>GIGASUB receipt<\/h2>/);
  assert.equal(body.attachments[0].filename, "gigasub.png");
});
