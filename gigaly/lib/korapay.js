import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

// https://developers.korapay.com/docs/checkout-redirect and /docs/webhooks
const api = "https://api.korapay.com/merchant/api/v1/";
const chargeRef = /^GK[a-f0-9]{32}$/;
const refundRef = /^GR[a-f0-9]{32}$/;
const money = x => ["number","string"].includes(typeof x) && /^\d{1,6}(\.\d{1,2})?$/.test(String(x)) ? Number(x) : NaN;

// A root slash copied from a phone browser is fine. Reject paths,
// credentials and query strings so callbacks always use a clean origin.
function siteOrigin(env) {
  const site = env.GIGALY_SITE_URL?.trim();
  if (!site || !URL.canParse(site)) return null;
  const url = new URL(site);
  if (url.protocol !== "https:" || url.href !== url.origin + "/") return null;
  return url.origin;
}

export function korapaySetupIssues(env = process.env) {
  const issues = [];
  if (!env.KORAPAY_SECRET_KEY?.trim()) issues.push("KORAPAY_SECRET_KEY is missing");
  if (!siteOrigin(env)) issues.push("GIGALY_SITE_URL needs an HTTPS site address without a path");
  return issues;
}

export function korapaySettings(env = process.env) {
  const secret = env.KORAPAY_SECRET_KEY?.trim(), origin = siteOrigin(env);
  return secret && origin ? { secret, origin } : null;
}

async function request(path, settings, body) {
  const response = await fetch(api + path, {
    method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: { Authorization: "Bearer " + settings.secret, "Content-Type": "application/json" },
    body: body && JSON.stringify(body)
  });
  const result = await response.json();
  // Only explicit validation rejections release a hold. Timeout, conflict or
  // server errors might have created a refund, so leave those for lookup.
  if (path==="refunds/initiate" && [200,400,422].includes(response.status) &&
      result?.status===false && result.data===null) return null;
  if (!response.ok) throw Error("KoraPay unavailable");
  if (result?.status !== true || !result.data) throw Error("Payment not confirmed");
  return result.data;
}

export const temporaryCheckoutEnabled = (env = process.env) => env.KORAPAY_TEMP_TEST_CHECKOUT === "true";
const testCheckoutUrl = "https://test-checkout.korapay.com/pay/5fYBRDqq1iYwcOW";

function fundingAmount(user, input) {
  const amount = money(input);
  if (user.suspended || !user.email) return {status:403,error:"Funding unavailable."};
  if (!(amount >= 100 && amount <= 500000)) return {status:400,error:"Enter ₦100 to ₦500,000."};
  return {amount};
}

// The shared payment link does not bind an amount or a reference to this account.
export function startTemporaryCheckout(user, input) {
  const result = fundingAmount(user, input);
  return result.error ? result : {url:testCheckoutUrl};
}

export async function startCheckout(db, user, input, settings) {
  const result = fundingAmount(user, input);
  if (result.error) return result;
  const {amount} = result;
  const reference = "GK" + randomUUID().replaceAll("-","");
  const { error } = await db.from("korapay_topups").insert({user_id:user.id, payment_ref:reference, amount});
  if (error) throw error;
  const data = await request("charges/initialize", settings, {
    amount, currency:"NGN", reference, description:"GIGASUB wallet funding", merchant_bears_cost:true, customer:{email:user.email},
    notification_url:settings.origin + "/api/webhooks/korapay",
    redirect_url:settings.origin + "/?korapay=" + reference
  });
  const url = new URL(data.checkout_url);
  if (data.reference !== reference || url.origin !== "https://checkout.korapay.com" || url.username || url.password)
    throw Error("Invalid checkout");
  return {url:url.href};
}

export async function verifyCheckout(db, ref, settings, uid) {
  if (typeof ref !== "string" || !chargeRef.test(ref)) return {status:400,error:"Invalid reference."};
  let q = db.from("korapay_topups").select("amount,status").eq("payment_ref",ref);
  if (uid) q = q.eq("user_id",uid);
  const {data:row,error} = await q.maybeSingle();
  if (error) throw error;
  if (!row) return {status:404,error:"Payment not found."};
  if (["SUCCESSFUL","REVERSED"].includes(row.status)) return {state:row.status};
  const tx = await request("charges/" + ref, settings);
  if (tx.reference !== ref || tx.currency !== "NGN" || money(tx.amount) !== Number(row.amount))
    throw Error("Charge mismatch");
  const paid = tx.status === "success";
  if (paid && money(tx.amount_paid) !== Number(row.amount)) throw Error("Amount mismatch");
  const result = await db.rpc("settle_kora", {ref, paid:paid ? money(tx.amount_paid) : null,
    outcome:paid ? "SUCCESSFUL" : tx.status === "failed" ? "FAILED" : "PENDING"});
  if (result.error) throw result.error;
  return {state:result.data};
}

// Only a locked, approved case with a wallet hold can start a provider refund.
export async function initiateRefund(row, settings) {
  return request("refunds/initiate", settings, {
    payment_reference:row.source_ref, reference:row.ref, amount:Number(row.amount),
    webhook_url:settings.origin + "/api/webhooks/korapay"
  });
}

export async function verifyRefund(db, ref, settings) {
  if (!refundRef.test(ref)) throw Error("Invalid refund");
  const tx = await request("refunds/" + ref, settings);
  if (tx.reference !== ref || tx.currency !== "NGN" || !chargeRef.test(tx.payment_reference) ||
      !(money(tx.amount)>0)) throw Error("Refund mismatch");
  if (!["success","failed"].includes(tx.status)) return "processing";
  const result = await db.rpc("finish_kora_refund", {rid:ref, payment:tx.payment_reference,
    total:money(tx.amount), succeeded:tx.status==="success"});
  if (result.error) throw result.error;
  return tx.status;
}

export async function korapayWebhook(db, raw, signature, env = process.env) {
  const settings = korapaySettings(env);
  if (!settings) return 503;
  let payload;
  try { payload = JSON.parse(raw); } catch { return 400; }
  if (!payload?.data || typeof signature !== "string" || !/^[a-f\d]{64}$/i.test(signature)) return 401;
  const expected = createHmac("sha256", settings.secret).update(JSON.stringify(payload.data)).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature,"hex"))) return 401;
  const ref = payload.data.reference;
  if (typeof ref !== "string") return 400;
  if (["charge.success","charge.failed"].includes(payload.event) && chargeRef.test(ref)) {
    const result = await verifyCheckout(db,ref,settings);
    if (payload.event==="charge.success" && result.state==="PENDING") return 503;
  }
  if (["refund.success","refund.failed"].includes(payload.event) && refundRef.test(ref))
    if (await verifyRefund(db,ref,settings)==="processing") return 503;
  return 200;
}
