import crypto from "node:crypto";
import { admin } from "./db.js";
const perr = m => Object.assign(new Error(m), { code: "pin" });
const scr = (pin, salt) => crypto.scryptSync(pin, salt, 32);
export function makePin(pin) {
  if (!/^\d{4}$/.test(pin || "")) throw perr("Use exactly 4 digits.");
  const salt = crypto.randomBytes(16).toString("hex");
  return salt + ":" + scr(pin, salt).toString("hex");
}
// 3 wrong tries lock the PIN for 5 minutes. The PIN is never stored in plain form.
export async function checkPin(u, pin) {
  if (!u.pin_hash) throw perr("Create your PIN first.");
  if (u.pin_locked_until && new Date(u.pin_locked_until) > new Date())
    throw perr("Too many tries. Try again in " + Math.ceil((new Date(u.pin_locked_until) - Date.now()) / 60000) + " min.");
  const [salt, h] = u.pin_hash.split(":");
  if (/^\d{4}$/.test(pin || "") && crypto.timingSafeEqual(Buffer.from(h, "hex"), scr(pin, salt))) {
    if (u.pin_tries) await admin.from("profiles").update({ pin_tries: 0 }).eq("id", u.id);
    return;
  }
  const t = (u.pin_tries || 0) + 1;
  if (t >= 3) { await admin.from("profiles").update({ pin_tries: 0, pin_locked_until: new Date(Date.now() + 300000).toISOString() }).eq("id", u.id); throw perr("Wrong PIN. Locked for 5 minutes."); }
  await admin.from("profiles").update({ pin_tries: t }).eq("id", u.id);
  throw perr("Wrong PIN. " + (3 - t) + " tries left.");
}
