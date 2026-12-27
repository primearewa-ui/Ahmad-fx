import crypto from "node:crypto";
import { admin, userFrom, bad } from "../lib/db.js";
export default async function handler(req, res) {
  if (req.method !== "POST") return bad(res, 405, "POST only.");
  const u = await userFrom(req); if (!u) return bad(res, 401, "Log in first.");
  const key = "gk_live_" + crypto.randomBytes(24).toString("hex");
  await admin.from("profiles").update({ api_key_hash: crypto.createHash("sha256").update(key).digest("hex"), key_prefix: key.slice(0, 12) }).eq("id", u.id);
  res.json({ key }); // shown once; only the hash is stored
}
