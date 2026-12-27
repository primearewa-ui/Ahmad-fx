import { admin } from "./db.js";
// Never trust the browser. Ask Paystack directly whether the payment succeeded, then credit once.
export async function verifyAndCredit(ref) {
  const r = await fetch("https://api.paystack.co/transaction/verify/" + encodeURIComponent(ref),
    { headers: { Authorization: "Bearer " + process.env.PAYSTACK_SECRET_KEY } });
  const d = (await r.json()).data;
  if (!d || d.status !== "success") return { ok: false };
  let uid = d.metadata && d.metadata.uid; // card payments carry the user id; bank transfers to a personal account are matched by email
  if (!uid && d.customer && d.customer.email) { const { data: pr } = await admin.from("profiles").select("id").eq("email", String(d.customer.email).toLowerCase()).maybeSingle(); uid = pr && pr.id; }
  if (!uid) return { ok: false };
  const { data } = await admin.rpc("credit_wallet", { uid, amt: d.amount / 100, ref: d.reference, method: "Paystack" });
  return { ok: true, credited: !!data };
}
