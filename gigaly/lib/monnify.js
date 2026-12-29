import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

const sandbox = "https://sandbox.monnify.com";
const reference = /^GM-[a-f0-9]{32}$/;
const unavailable = "Could not confirm this payment yet. Check its status in Wallet.";
const problem = (status, error) => ({ status, error });

export function monnifySettings(env = process.env) {
  const { MONNIFY_API_KEY: key, MONNIFY_SECRET_KEY: secret, MONNIFY_CONTRACT_CODE: contract } = env;
  if (env.VTU_MODE !== "sandbox" || env.MONNIFY_BASE_URL?.replace(/\/$/, "") !== sandbox ||
      !key?.startsWith("MK_TEST_") || !secret || !contract) return null;
  return { key, secret, contract };
}

async function request(path, authorization, body, fetcher) {
  const response = await fetcher(sandbox + path, {
    method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(6000),
    headers: { Authorization: authorization, "Content-Type": "application/json", Accept: "application/json" },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!response.ok) throw new Error("Monnify unavailable");
  const data = await response.json();
  if (data?.requestSuccessful !== true || !data.responseBody) throw new Error("Monnify rejected request");
  return data.responseBody;
}

async function merchant(settings, path, body, fetcher) {
  const basic = Buffer.from(settings.key + ":" + settings.secret).toString("base64");
  const login = await request("/api/v1/auth/login", "Basic " + basic, {}, fetcher);
  if (typeof login.accessToken !== "string" || !login.accessToken) throw new Error("Authentication failed");
  return request("/api/" + path, "Bearer " + login.accessToken, body, fetcher);
}

function kobo(value) {
  if (!["number","string"].includes(typeof value) || !/^\d{1,6}(\.\d{1,2})?$/.test(String(value))) return null;
  return Math.round(Number(value) * 100);
}

export async function startCheckout(db, user, amount, origin, settings, fetcher = fetch) {
  const minor = kobo(amount);
  if (minor < 10000 || minor > 50000000) return problem(400, "Enter ₦100 to ₦500,000 with up to two decimal places.");
  if (user.suspended) return problem(403, "This account cannot start a top-up.");
  if (!origin || new URL(origin).origin !== origin || !origin.startsWith("https://")) throw new Error("Invalid return URL");
  const ref = "GM-" + randomUUID().replaceAll("-", "");
  const init = await merchant(settings, "v1/merchant/transactions/init-transaction", {
    amount: minor / 100, customerName: user.name, customerEmail: user.email, currencyCode: "NGN",
    paymentReference: ref, contractCode: settings.contract, paymentDescription: "Gigaly sandbox wallet top-up",
    paymentMethods: ["CARD", "ACCOUNT_TRANSFER"], redirectUrl: origin + "/?monnify=" + ref
  }, fetcher);
  const url = new URL(init.checkoutUrl);
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      !["sandbox.sdk.monnify.com", "sandbox.monnify.com", "checkout.monnify.com"].includes(url.hostname) ||
      init.paymentReference !== ref || typeof init.transactionReference !== "string" || !init.transactionReference.trim())
    throw new Error("Invalid checkout");
  const { error } = await db.from("monnify_topups").insert({
    payment_ref: ref, transaction_ref: init.transactionReference, user_id: user.id, amount: minor / 100
  });
  if (error) throw new Error("Could not save checkout");
  return { url: url.href, reference: ref };
}

// Only Monnify's authenticated query can supply the settlement outcome.
export async function verifyCheckout(db, ref, settings, userId, fetcher = fetch) {
  const missing = problem(404, "Top-up not found.");
  if (typeof ref !== "string" || !reference.test(ref)) return missing;
  let query = db.from("monnify_topups").select("transaction_ref,amount,status").eq("payment_ref", ref);
  if (userId !== null) query = query.eq("user_id", userId);
  const { data: row, error } = await query.maybeSingle();
  if (error) throw new Error("Lookup failed");
  if (!row) return missing;
  if (row.status === "REVERSED") return { state: row.status };
  const tx = await merchant(settings, "v2/merchant/transactions/query?paymentReference=" + encodeURIComponent(ref), null, fetcher);
  if (tx.paymentReference !== ref || tx.transactionReference !== row.transaction_ref) return problem(409, unavailable);
  const outcome = tx.paymentStatus;
  if (!["PENDING","PAID","FAILED","EXPIRED","REVERSED"].includes(outcome)) return problem(503, unavailable);
  if (outcome === "PAID" && (tx.currency !== "NGN" || kobo(tx.amountPaid) !== kobo(row.amount) ||
      (tx.totalPayable != null && kobo(tx.totalPayable) !== kobo(row.amount)))) return problem(409, unavailable);
  const result = await db.rpc("settle_monnify", {
    ref, tx: row.transaction_ref, outcome, paid: outcome === "PAID" ? tx.amountPaid : null, currency: tx.currency ?? null
  });
  if (result.error || !result.data) throw new Error("Settlement failed");
  return { state: result.data };
}

export async function monnifyWebhook(db, raw, signature, env = process.env, fetcher = fetch) {
  const settings = monnifySettings(env);
  if (!settings) return 503;
  if (signature !== undefined || env.MONNIFY_BASE_URL?.replace(/\/$/, "") !== sandbox) {
    if (typeof signature !== "string" || !/^[a-f\d]{128}$/i.test(signature)) return 401;
    const expected = createHmac("sha512", settings.secret).update(raw).digest();
    if (!timingSafeEqual(expected, Buffer.from(signature, "hex"))) return 401;
  }
  let event;
  try { event = JSON.parse(raw); } catch { return 400; }
  const ref = event?.eventData?.paymentReference;
  if (typeof ref !== "string" || !reference.test(ref)) return 200;
  try {
    const result = await verifyCheckout(db, ref, settings, null, fetcher);
    if (result.status === 404) return 200;
    if (result.error || (result.state === "PENDING" && event.eventType === "SUCCESSFUL_TRANSACTION")) return 503;
    return 200;
  } catch { return 503; }
}
