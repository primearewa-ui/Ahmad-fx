import { korapayWebhook } from "../lib/korapay.js";
import { admin } from "../lib/db.js";
import { isLive, validWebhook } from "../lib/vtung.js";
import { settlePartner } from "../lib/vtung-orders.js";

export const config = { api: { bodyParser: false } };
const terminal = new Set(["completed", "failed", "refunded", "cancelled"]);

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  const chunks = [];
  let length = 0;
  try {
    for await (const chunk of req) {
      const buf = Buffer.from(chunk);
      length += buf.length;
      if (length > 65536) return res.status(413).end();
      chunks.push(buf);
    }
    const raw = Buffer.concat(chunks);
    if (req.query?.provider === "korapay" || req.url?.split("?")[0] === "/api/webhooks/korapay") {
      const code = await korapayWebhook(admin, raw, req.headers["x-korapay-signature"]);
      return res.status(code).end();
    }
    if (!validWebhook(raw, req.headers["x-vtu-signature-256"], process.env.VTU_WEBHOOK_SECRET)) return res.status(401).end();
    let event;
    try { event = JSON.parse(raw); } catch { return res.status(400).end(); }
    if (event?.event === "ping") return res.status(204).end();
    const status = event?.data?.status?.value;
    if (event?.livemode !== isLive() || event.event !== "transaction." + status || !terminal.has(status))
      return res.status(204).end();
    await settlePartner(event.data);
    return res.status(204).end();
  } catch {
    console.warn("VTU.ng webhook processing failed");
    return res.status(503).end();
  }
}
