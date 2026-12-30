import { networks, partnerEnabled } from "../lib/vtung.js";
import { cachedPlans } from "../lib/vtung-catalogue.js";
import crypto from "node:crypto";
import { admin, bad } from "../lib/db.js";
import { placeOrder } from "../lib/orders.js";
const MAP = { "data/purchase": "data", "airtime/purchase": "airtime", "exam-pins/buy": "exam", "electricity/pay": "elec", "tv/renew": "tv" };
// Reseller API. Auth: Authorization: Bearer <your API key>
export default async function handler(req, res) {
  const key = (req.headers.authorization || "").replace("Bearer ", "");
  const { data: u } = key ? await admin.from("profiles").select("*").eq("api_key_hash", crypto.createHash("sha256").update(key).digest("hex")).maybeSingle() : {};
  if (!u) return bad(res, 401, "Invalid API key.");
  const p = String(req.query.path || "").replace(/^\/+|\/+$/g, "");
  if (req.method === "GET" && p === "wallet") return res.json({ balance: +u.balance });
  if (req.method === "GET" && p === "plans") {
    const { data } = await admin.from("plans").select("grp,name,price").eq("active", true).order("id");
    if (!partnerEnabled()) return res.json({ plans: data });
    const groups = Object.keys(networks);
    try {
      const { data:setting } = await admin.from("settings").select("value").eq("key","rdisc").maybeSingle();
      const disc = u.tier === "reseller" && u.role !== "admin" ? (+setting?.value || 0) : 0;
      const dynamic = await Promise.all(groups.map(async grp => (await cachedPlans(admin,grp)).map(p => ({ grp, name:p.name, variation_code:p.code, price:disc ? Math.round(p.price*(1-disc/100)) : p.price }))));
      return res.json({ plans: [...(data || []).filter(p => !groups.includes(p.grp)), ...dynamic.flat()] });
    } catch { return bad(res,503,"Data catalogue is unavailable."); }
  }
  if (req.method === "GET" && p.startsWith("orders/")) {
    const { data } = await admin.from("orders").select("ref,status,network,plan,target,amount,token,created_at").eq("ref", p.slice(7)).eq("user_id", u.id).maybeSingle();
    return data ? res.json(data) : bad(res, 404, "Order not found.");
  }
  if (req.method === "POST" && p === "data/bulk") { // up to 50 numbers in one call
    const L = Array.isArray(req.body && req.body.orders) ? req.body.orders.slice(0, 50) : [], results = [];
    for (const b of L) { try { const r = await placeOrder(u, { svc: "data", net: b.network, plan: b.plan, variation_code:b.variation_code, phone: b.phone }, { bulk: true }); results.push({ phone: b.phone, ok: r.status !== "failed", ref: r.ref, status: r.status || "delivered", error: r.status === "failed" ? r.out : undefined }); }
      catch (e) { results.push({ phone: b.phone, ok: false, error: e.message }); } }
    return res.json({ results });
  }
  if (req.method === "POST" && MAP[p]) {
    const b = req.body || {};
    try { res.json(await placeOrder(u, { svc: MAP[p], net: b.network, plan: b.plan, variation_code:b.variation_code, phone: b.phone, tgt: b.meter || b.card, amt: b.amount, disco: b.disco, kind: b.kind })); }
    catch (e) { bad(res, 400, e.message); }
    return;
  }
  bad(res, 404, "Unknown endpoint.");
}
