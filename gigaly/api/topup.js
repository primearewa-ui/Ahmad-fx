import { startCheckout, verifyCheckout, korapaySettings, temporaryCheckoutEnabled, startTemporaryCheckout } from "../lib/korapay.js";
import { admin, userFrom, bad } from "../lib/db.js";
import { verifyAndCredit } from "../lib/pay.js";
export default async function handler(req, res) {
  if (req.method !== "POST") return bad(res, 405, "POST only.");
  const u = await userFrom(req); if (!u) return bad(res, 401, "Log in first.");
  const b = req.body || {};
  if (b.provider === "korapay") {
    if (b.action === "start" && temporaryCheckoutEnabled())
      return bad(res, 409, "KoraPay is in test mode. Refresh Wallet to see the test checkout.");
    if (b.action === "test") {
      if (!temporaryCheckoutEnabled()) return bad(res, 409, "The test checkout is disabled. Refresh Wallet.");
      const result = startTemporaryCheckout(u, b.amount);
      return res.status(result.status || 200).json(result);
    }
    const settings = korapaySettings();
    if (!settings) return bad(res, 503, "KoraPay is unavailable.");
    try {
      const result = b.action === "check" ? await verifyCheckout(admin, b.reference, settings, u.id)
        : b.action === "start" ? await startCheckout(admin, u, b.amount, settings)
        : { status: 400, error: "Unknown checkout action." };
      return res.status(result.status || 200).json(result);
    } catch {
      return bad(res, 503, b.action === "check" ? "Could not verify yet. Check again from Wallet." : "Could not start KoraPay checkout. Check your wallet history.");
    }
  }
  if (b.provider) return bad(res, 400, "Unknown provider.");
  if (b.reference) return res.json(await verifyAndCredit(b.reference));
  const amt = Math.round(+b.amount);
  if (!(amt >= 100 && amt <= 500000)) return bad(res, 400, "Enter an amount from ₦100 to ₦500,000.");
  const ref = "T" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const r = await fetch("https://api.paystack.co/transaction/initialize", {
    method: "POST", headers: { Authorization: "Bearer " + process.env.PAYSTACK_SECRET_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email: u.email, amount: amt * 100, reference: ref, callback_url: `https://${req.headers.host}/`,
      metadata: { uid: u.id }, channels: b.method === "Card" ? ["card"] : ["bank_transfer", "bank"] }) });
  const j = await r.json();
  if (!j.status) return bad(res, 502, "Could not start the payment. Please try again.");
  res.json({ url: j.data.authorization_url });
}
