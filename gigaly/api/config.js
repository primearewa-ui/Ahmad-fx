import { lookupPush, pushOptions } from "../lib/push.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET" && req.query?.notification !== undefined) {
    const { admin } = await import("../lib/db.js");
    const result = await lookupPush(admin, req.query.notification);
    return res.status(result.status || 200).json(result);
  }
  return res.json({ url: process.env.SUPABASE_URL, anon: process.env.SUPABASE_ANON_KEY, pushPublicKey: pushOptions()?.publicKey });
}
