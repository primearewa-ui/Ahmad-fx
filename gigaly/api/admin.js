import { networks, partnerEnabled } from "../lib/vtung.js";
import { admin, userFrom, bad } from "../lib/db.js";
import { adminPush } from "../lib/push.js";
const id = () => "ADM" + Date.now() + Math.random().toString(36).slice(2, 6);
export default async function handler(req, res) {
  if (req.method !== "POST") return bad(res, 405, "POST only.");
  const u = await userFrom(req); if (!u || u.role !== "admin") return bad(res, 403, "Admins only.");
  const b = req.body || {}, n = Math.round(+b.amount);
  if (partnerEnabled() && ["price","code","addplan"].includes(b.action) && Object.hasOwn(networks,b.grp))
    return bad(res,400,"VTU.ng manages data plans and prices.");
  try {
    switch (b.action) {
      case "pushStart":
      case "pushContinue": {
        const result = await adminPush(admin, u, b);
        return res.status(result.status || 200).json(result);
      }
      case "credit": if (!(n > 0)) return bad(res, 400, "Enter an amount."); await admin.rpc("credit_wallet", { uid: b.uid, amt: n, ref: id(), method: "Admin credit" }); break;
      case "debit": {
        if (!(n > 0)) return bad(res, 400, "Enter an amount.");
        const { data: ok } = await admin.rpc("debit_wallet", { uid: b.uid, amt: n });
        if (!ok) return bad(res, 400, "That user has less than that.");
        await admin.from("funds").insert({ user_id: b.uid, reference: id(), amount: -n, method: "Admin debit" }); break; }
      case "post": await admin.from("notices").insert({ title: String(b.t).slice(0, 60), message: String(b.m).slice(0, 200) }); break;
      case "delnote": await admin.from("notices").delete().eq("id", b.id); break;
      case "cfg": for (const [k, v] of Object.entries(b.cfg || {})) if (["wa","dev","bonus","ptv","rdisc","rfee","off"].includes(k)) await admin.from("settings").upsert({ key: k, value: String(v) }); break;
      case "suspend": await admin.from("profiles").update({ suspended: !!b.value }).eq("id", b.uid); break;
      case "pinreset": await admin.from("profiles").update({ pin_hash: null, pin_tries: 0, pin_locked_until: null }).eq("id", b.uid); break;
      case "addplan": {
        const name = String(b.name || "").trim().slice(0, 40), price = Math.round(+b.price);
        if (!name || !(price > 0)) return bad(res, 400, "Enter a plan name and a price.");
        const { data: g } = await admin.from("plans").select("id").eq("grp", b.grp).limit(1);
        if (!g || !g.length) return bad(res, 400, "Unknown group.");
        const { data: ex } = await admin.from("plans").select("id").eq("grp", b.grp).eq("name", name).limit(1);
        if (ex && ex.length) return bad(res, 400, "That plan already exists.");
        await admin.from("plans").insert({ grp: b.grp, name, price, validity: String(b.validity || "30 days").slice(0, 30), code: String(b.code || "").slice(0, 60) || null }); break; }
      case "code": await admin.from("plans").update({ code: String(b.code || "").slice(0, 60) || null }).eq("grp", b.grp).eq("name", b.plan); break;
      case "price": {
        const { data } = await admin.from("plans").select("id,name").eq("grp", b.grp).eq("active", true).order("price").order("id");
        const p = b.plan ? (data || []).find(r => r.name === b.plan) : data && data[+b.index]; if (!p) return bad(res, 404, "Plan not found.");
        await admin.from("plans").update({ price: Math.max(0, Math.round(+b.price)) }).eq("id", p.id);
        const { data: row } = await admin.from("plans").select("name,grp,price").eq("id", p.id).single();
        const { data: al } = await admin.from("price_alerts").select("*").eq("grp", row.grp).eq("plan", row.name).eq("active", true).gte("target", row.price);
        for (const a of al || []) {
          await admin.from("user_notices").insert({ user_id: a.user_id, title: "Price drop", message: `${row.grp} ${row.name} is now ₦${Number(row.price).toLocaleString("en-NG")}.` });
          await admin.from("price_alerts").update({ active: false }).eq("id", a.id);
        }
        break; }
      default: return bad(res, 400, "Unknown action.");
    }
    await admin.from("admin_log").insert({ admin_id: u.id, action: b.action, detail: { uid: b.uid, amount: n, grp: b.grp, price: b.price } });
    res.json({ ok: true });
  } catch (e) { bad(res, 500, "Something went wrong."); }
}
