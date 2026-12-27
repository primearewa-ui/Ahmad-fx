import { userFrom, bad } from "../lib/db.js";
import { placeOrder } from "../lib/orders.js";
import { checkPin } from "../lib/pin.js";
export default async function handler(req, res) {
  if (req.method !== "POST") return bad(res, 405, "POST only.");
  const u = await userFrom(req); if (!u) return bad(res, 401, "Log in first.");
  const b = req.body || {};
  try { await checkPin(u, b.pin); res.json(await placeOrder(u, b)); }
  catch (e) { bad(res, e.code === "pin" ? 403 : 400, e.message, e.code); }
}
