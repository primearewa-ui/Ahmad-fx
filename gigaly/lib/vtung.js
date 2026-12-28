import { createHmac, timingSafeEqual } from "node:crypto";

export const networks = { MTN: "mtn", Airtel: "airtel", Glo: "glo", "9mobile": "t2mobile" };
const sandbox = "https://sandbox.vtu.ng/v1";
export const partnerEnabled = () => process.env.VTU_MODE === "sandbox" || !!process.env.VTU_SECRET_KEY || /^https:\/\/(?:sandbox|api)\.vtu\.ng\//.test(process.env.VTU_BASE_URL || "");
export const isLive = () => process.env.VTU_MODE === "live";
function configurationIssues() {
  const issues = [], base = isLive() ? "https://api.vtu.ng/v1" : sandbox;
  if (process.env.VTU_BASE_URL?.replace(/\/$/, "") !== base) issues.push("VTU_BASE_URL");
  if (!process.env.VTU_SECRET_KEY?.startsWith(isLive() ? "vtu_sk_live_" : "vtu_sk_test_")) issues.push("VTU_SECRET_KEY");
  if (!process.env.VTU_WEBHOOK_SECRET) issues.push("VTU_WEBHOOK_SECRET");
  if (isLive() && process.env.VTU_LIVE_AUTHORIZED !== "true") issues.push("VTU_LIVE_AUTHORIZED");
  return issues;
}
export function partnerSettings() {
  const key = process.env.VTU_SECRET_KEY;
  const base = isLive() ? "https://api.vtu.ng/v1" : sandbox;
  if (configurationIssues().length)
    throw new Error("VTU.ng is not configured for this environment.");
  return { base, key };
}

async function request(path, body, id, fetcher = fetch) {
  const { base, key } = partnerSettings();
  for (let attempt = 0; ; attempt++) {
    const response = await fetcher(base + path, {
      method: body ? "POST" : "GET", headers: {
        Authorization: "Bearer " + key, Accept: "application/json",
        ...(body ? { "Content-Type": "application/json", "Idempotency-Key": id } : {})
      }, body: body ? JSON.stringify(body) : undefined, redirect: "error", signal: AbortSignal.timeout(6500)
    });
    if (response.status !== 429 || attempt === 2) return { status: response.status, body: await response.json().catch(() => null) };
    const header = response.headers.get("retry-after");
    const retry = header ? (/^\d+$/.test(header) ? +header * 1000 : Date.parse(header) - Date.now()) : 0;
    const delay = Math.max(250 * 2 ** attempt + Math.random() * 100, retry || 0);
    if (delay > 1750) return { status: 429, body: await response.json().catch(() => null) };
    await new Promise(resolve => setTimeout(resolve, delay));
  }
}

const cache = new Map();
export async function catalogue(group) {
  if (!Object.hasOwn(networks, group)) return [];
  const existing = cache.get(group);
  if (existing && existing.until > Date.now()) return existing.promise;
  const entry = { until: Infinity };
  entry.promise = (async () => {
    let diagnostic = { reason: "request_failed" };
    try {
      const issues = configurationIssues();
      if (issues.length) {
        diagnostic = { reason: "configuration", fields: issues };
        throw new Error();
      }
      const {status, body} = await request("/bills/data-plans?network=" + networks[group]);
      if (status !== 200) {
        diagnostic = { reason: "provider_http", status };
        throw new Error();
      }
      if (!Array.isArray(body?.data)) {
        diagnostic = { reason: "invalid_response" };
        throw new Error();
      }
      const seen = new Set();
      const plans = [];
      for (const p of body.data) {
        if (!p || typeof p.name !== "string" || !/^[\w.-]{1,120}$/.test(p.variation_code || "") || seen.has(p.variation_code) ||
          typeof p.amount !== "number" || !(p.amount > 0 && p.amount <= 500000) || Math.abs(p.amount * 100 - Math.round(p.amount * 100)) > 1e-6) continue;
        const name = p.name.replace(/[<>&"'|\x00-\x1f]/g, " ").trim().slice(0, 150);
        if (!name) continue;
        seen.add(p.variation_code);
        plans.push({ name, code: p.variation_code, price: p.amount, validity: name.match(/\b\d+\s*(?:days?|hrs?|hours?|weeks?|months?)\b/i)?.[0] || "See bundle" });
      }
      if (body.data.length && !plans.length)
        console.warn("VTU catalogue unavailable", JSON.stringify({ network: group, reason: "invalid_plans" }));
      else if (!body.data.length)
        console.warn("VTU catalogue unavailable", JSON.stringify({ network: group, reason: "empty_catalogue" }));
      const counts = new Map();
      for (const p of plans) counts.set(p.name, (counts.get(p.name) || 0) + 1);
      return plans.map(p => counts.get(p.name) > 1 ? { ...p, name: p.name + " (" + p.code + ")" } : p);
    } catch {
      console.warn("VTU catalogue unavailable", JSON.stringify({ network: group, ...diagnostic }));
      entry.until = Date.now() + 30000;
      return [];
    } finally { if (entry.until === Infinity) entry.until = Date.now() + 5 * 60000; }
  })();
  cache.set(group, entry);
  return entry.promise;
}

export async function buyPartner(order, key) {
  const { svc, network, target, code, amount } = order;
  const result = await request("/bills/" + svc, {
    network: networks[network], phone: target, ...(svc === "data" ? { variation_code: code } : { amount })
  }, key);
  if (result.body?.transaction) return { transaction: result.body.transaction };
  const error = result.body?.error?.code;
  // Only documented pre-execution rejection classes are safe to refund without a transaction.
  return { rejected: [400, 401, 403, 422, 429].includes(result.status) &&
    ["validation_failed", "authentication_required", "authentication_failed", "invalid_scope", "rate_limit_exceeded", "environment_mismatch", "ip_not_whitelisted", "sandbox_disabled", "kyc_tier_insufficient", "api_disabled", "too_many_failed_requests"].includes(error) };
}

export function transactionState(tx) {
  if (tx?.type?.value !== "bill_payment" || typeof tx.id !== "string" || !tx.id ||
    typeof tx.reference !== "string" || !tx.reference) return null;
  const status = tx.status?.value;
  if (tx.status?.is_final === true && status === "completed") return "delivered";
  if (tx.status?.is_final === true && ["failed", "refunded", "cancelled"].includes(status)) return "failed";
  return ["pending", "processing"].includes(status) ? "pending" : null;
}

export function validWebhook(raw, signature, secret) {
  if (!secret || typeof signature !== "string" || !/^sha256=[\da-f]{64}$/i.test(signature)) return false;
  return timingSafeEqual(createHmac("sha256", secret).update(raw).digest(), Buffer.from(signature.slice(7), "hex"));
}

export async function lookupPartner(ref, key) {
  if (!isLive()) return null; // VTU.ng does not persist sandbox transactions.
  const lookup = async path => {
    const r = await request(path);
    return r.status === 200 ? r.body?.data : null;
  };
  return (ref && await lookup("/transactions/" + encodeURIComponent(ref))) ||
    await lookup("/transactions/" + encodeURIComponent(key) + "?type=bill_payment");
}
