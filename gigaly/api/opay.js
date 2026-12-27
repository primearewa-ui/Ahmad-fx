import { admin, bad, userFrom } from "../lib/db.js";
import { opayAccount, transferReference } from "../lib/opay.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return bad(res, 405, "POST only.");
  const u = await userFrom(req);
  if (!u) return bad(res, 401, "Log in first.");
  if (u.suspended) return bad(res, 403, "Your account is suspended.");
  const b = req.body || {};
  let result;
  if (b.action === "submit") {
    if (!opayAccount()) return bad(res, 503, "OPay deposits are currently unavailable.");
    const ref = transferReference(b.reference);
    const raw = String(b.amount ?? "").trim(), amount = Number(raw);
    if (!/^\d{1,6}(\.\d{1,2})?$/.test(raw) || amount < 100 || amount > 500000 || !ref)
      return bad(res, 400, "Enter the exact amount (₦100 to ₦500,000) and the OPay transaction reference.");
    result = await admin.rpc("submit_opay_deposit", { customer: u.id, deposit_amount: amount, bank_ref: ref });
  } else if (b.action === "review") {
    if (u.role !== "admin") return bad(res, 403, "Admins only.");
    if (typeof b.id !== "string" || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(b.id) ||
        !["approved", "rejected"].includes(b.decision)) return bad(res, 400, "Invalid review request.");
    const ref = b.decision === "approved" ? transferReference(b.reference) : null;
    if (b.decision === "approved" && !ref) return bad(res, 400, "Enter the transaction reference from your OPay records.");
    result = await admin.rpc("review_opay_deposit", { actor: u.id, deposit_id: b.id, decision: b.decision, bank_ref: ref });
  } else return bad(res, 400, "Unknown action.");

  if (result.error) return bad(res, 503, "Deposit service unavailable. Please try again.");
  const messages = {
    duplicate: [409, "This transaction reference has already been submitted or credited."],
    reviewed: [409, "This deposit has already been reviewed."],
    mismatch: [400, "The verified reference does not match the customer's reference."],
    missing: [404, "Deposit not found."],
    limit: [429, "Daily submission limit reached. Contact support if you need help."],
    forbidden: [403, "Admins only."],
    unavailable: [403, "Deposits are unavailable for this account."]
  };
  if (["pending", "approved", "rejected"].includes(result.data)) return res.json({ status: result.data });
  const [code, message] = messages[result.data] || [400, "Could not process this deposit."];
  return bad(res, code, message);
}
