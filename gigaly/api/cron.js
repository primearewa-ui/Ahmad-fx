import { admin } from "../lib/db.js";
import { placeOrder } from "../lib/orders.js";
import { lag } from "../lib/rewards.js";
// Runs once a day (see vercel.json). Vercel sends the CRON_SECRET automatically.
export default async function handler(req, res) {
  if (!process.env.CRON_SECRET || req.headers.authorization !== "Bearer " + process.env.CRON_SECRET) return res.status(401).end();
  const { data } = await admin.from("schedules").select("*, profiles(*)").eq("active", true).lte("next_run", lag(Date.now())).limit(100);
  let ok = 0, fail = 0;
  for (const s of data || []) {
    let st = "ok";
    try { await placeOrder(s.profiles, s.params); ok++; } catch (e) { st = String(e.message).slice(0, 120); fail++; }
    await admin.from("schedules").update({ next_run: lag(Date.now() + s.every_days * 864e5), last_status: st }).eq("id", s.id);
  }
  res.json({ ok, fail });
}
