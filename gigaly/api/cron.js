import { reconcilePayments } from "../lib/care.js";
import { networks, isLive, partnerEnabled } from "../lib/vtung.js";
import { cachedPlans, syncSupplierPlans } from "../lib/vtung-catalogue.js";
import { reconcilePartner } from "../lib/vtung-orders.js";
import { admin } from "../lib/db.js";
import { placeOrder } from "../lib/orders.js";
import { lag } from "../lib/rewards.js";
// Runs once a day (see vercel.json). Vercel sends the CRON_SECRET automatically.
export default async function handler(req, res) {
  if (!process.env.CRON_SECRET || req.headers.authorization !== "Bearer " + process.env.CRON_SECRET) return res.status(401).end();
  const payments = reconcilePayments(admin).catch(()=>console.warn("Payment checks deferred"));
  if (isLive() && partnerEnabled()) {
    const { data: pending } = await admin.from("orders").select("vtu_key,supplier_ref").not("vtu_key","is",null)
      .eq("status","pending").order("vtu_checked_at",{ascending:true,nullsFirst:true}).order("id").limit(2);
    const results = await Promise.allSettled((pending || []).map(async o => {
      await admin.from("orders").update({vtu_checked_at:new Date().toISOString()}).eq("vtu_key",o.vtu_key);
      await reconcilePartner(o);
    }));
    if (results.some(r => r.status === "rejected")) console.warn("VTU.ng reconciliation deferred");
  }
  if (partnerEnabled()) {
    try { await syncSupplierPlans(admin); } catch { console.warn("VTU.ng catalogue sync deferred"); }
    try {
      const plans = await Promise.all(Object.keys(networks).map(async grp => (await cachedPlans(admin,grp)).map(({name,price})=>({grp,name,price}))));
      if (plans.some(p=>p.length)) await admin.rpc("notify_vtung_price_alerts",{catalogue:plans.flat()});
    } catch { console.warn("VTU.ng price alerts deferred"); }
  }
  const { data } = await admin.from("schedules").select("*, profiles(*)").eq("active", true).lte("next_run", lag(Date.now())).limit(100);
  let ok = 0, fail = 0;
  for (const s of data || []) {
    let st = "ok";
    try { const result = await placeOrder(s.profiles, s.params); st = result.status || "ok"; ok++; } catch (e) { st = String(e.message).slice(0, 120); fail++; }
    await admin.from("schedules").update({ next_run: lag(Date.now() + s.every_days * 864e5), last_status: st }).eq("id", s.id);
  }
  await payments;
  res.json({ ok, fail });
}
