import { readFile } from "node:fs/promises";

// Optional email receipts through Resend (resend.com). Skipped quietly if RESEND_API_KEY is not set.
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function receiptFrom(configured) {
  if (!configured) return "GIGASUB <onboarding@resend.dev>";
  const address = configured.trim().match(/<([^<>]+)>$/)?.[1] || configured.trim();
  return "GIGASUB <" + address + ">";
}
export async function sendReceipt(user, o) {
  if (!process.env.RESEND_API_KEY || user.email_receipts === false) return;
  try {
    const logo = await readFile(new URL("../public/brand/gigaly-192.png", import.meta.url), "base64").catch(() => null);
    await fetch("https://api.resend.com/emails", {
      method: "POST", signal: AbortSignal.timeout(4000),
      headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ from: receiptFrom(process.env.RECEIPT_FROM), to: [user.email], subject: "Your GIGASUB receipt " + o.ref,
        ...(logo ? { attachments: [{ filename: "gigasub.png", content: logo, content_id: "gigaly-logo" }] } : {}),
        html: `<div style="font-family:Arial,sans-serif;max-width:420px">${logo ? '<img src="cid:gigaly-logo" alt="" width="48" height="48">' : ""}<h2>GIGASUB receipt</h2><p>Order <b>${esc(o.ref)}</b></p><table cellpadding="6"><tr><td>Service</td><td><b>${esc(o.network)} ${esc(o.plan)}</b></td></tr><tr><td>Number</td><td>${esc(o.target)}</td></tr><tr><td>Amount</td><td>\u20a6${Number(o.amount).toLocaleString("en-NG")}</td></tr>${o.token && o.token[0] !== "[" ? `<tr><td>Token or PIN</td><td><b>${esc(o.token)}</b></td></tr>` : ""}</table><p style="color:#666;font-size:13px">Never share your PIN or token with anyone.</p></div>` }) });
  } catch (e) {}
}
