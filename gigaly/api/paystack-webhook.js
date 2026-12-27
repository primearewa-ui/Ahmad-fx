import { verifyAndCredit } from "../lib/pay.js";
// Paystack calls this when a payment succeeds. We re-check with Paystack before crediting, so fake calls do nothing.
export default async function handler(req, res) {
  try { const ev = req.body || {}; if (ev.event === "charge.success" && ev.data && ev.data.reference) await verifyAndCredit(ev.data.reference); } catch (e) {}
  res.status(200).end();
}
