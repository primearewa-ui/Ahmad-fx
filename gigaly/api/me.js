import { care } from "../lib/care.js";
import { admin, userFrom, bad } from "../lib/db.js";
import { checkPin, makePin } from "../lib/pin.js";
import { findPlan, placeOrder } from "../lib/orders.js";
import { MS, lag, weekStart } from "../lib/rewards.js";
import { changePushDevice } from "../lib/push.js";
import { AhmadError, ahmadAccess, ahmadChatProvider, ahmadSiteHelp, answerAhmad, answerAhmadGemini, prepareAhmadChat, prepareAhmadMessage, localAhmadPurchase, interpretAhmad, interpretAhmadGemini } from "../lib/ahmad.js";
const PHONE = /^0[789][01]\d{8}$/, E = m => { throw new Error(m); };
// Everything a logged-in user does to their own account: PIN, rewards, contacts, auto-buy.
export default async function handler(req, res) {
  if (req.method !== "POST") return bad(res, 405, "POST only.");
  const u = await userFrom(req); if (!u) return bad(res, 401, "Log in first.");
  const b = req.body || {}, now = Date.now();
  try {
    if (["support","refund"].includes(b.action)) return care(admin,u,b,res);
    switch (b.action) {
      case "ahmad":
      case "ahmadChat": {
        res.setHeader("Cache-Control", "no-store");
        const chat = b.action === "ahmadChat";
        if (!ahmadAccess(u)[chat ? "chat" : "buy"])
          return bad(res, 403, chat ? "Chat with Ahmad is unavailable." : "Buy with Agent is available to the admin in the sandbox after setup.");
        try {
          try {
            if (chat) {
              const messages = prepareAhmadChat(b.messages);
              const help = ahmadSiteHelp(messages.at(-1).content);
              if (help) return res.json(help);
            } else {
              const draft = localAhmadPurchase(prepareAhmadMessage(b.message));
              if (draft) return res.json(draft);
              if (!ahmadChatProvider()) return bad(res, 400, "Please say whether you want data or airtime.");
            }
          } catch (e) { return bad(res, 400, e.message); }
          const gemini = ahmadChatProvider() === "gemini";
          const key = gemini ? process.env.GEMINI_API_KEY : process.env.RELAY_API_KEY;
          if (chat) return res.json({answer:await (gemini ? answerAhmadGemini(b.messages, key) : answerAhmad(b.messages, key))});
          return res.json(await (gemini ? interpretAhmadGemini(b.message, key) : interpretAhmad(b.message, key)));
        }
        catch (e) {
          const known = e instanceof AhmadError, code = known ? e.code : "ahmad_internal";
          if (!known || e.status >= 500 || e.status === 429)
            console.warn("Ahmad request failed", {action:b.action, code, upstreamStatus:known ? e.upstreamStatus : undefined});
          if (!chat && (!known || !code.startsWith("purchase_")))
            return bad(res, known ? e.status : 503, "Try a request like “2GB MTN” or “₦500 airtime Airtel”.", code);
          return bad(res, known ? e.status : 503, known ? e.message : "Ahmad couldn’t answer right now. Please try again.", code);
        }
      }
      case "pushOn":
      case "pushOff": {
        try {
          const result = await changePushDevice(admin, u, b);
          return res.status(result.status || 200).json(result);
        } catch { return bad(res, 503, "Could not update phone notifications. Please try again."); }
      }
      case "profileUpdate": {
        if (typeof b.name !== "string") E("Enter a name between 2 and 60 characters.");
        const name = b.name.trim();
        if (name.length < 2 || name.length > 60 || /[\u0000-\u001f\u007f]/.test(name)) E("Enter a name between 2 and 60 characters.");
        const { error } = await admin.from("profiles").update({ name }).eq("id", u.id);
        if (error) E("Could not save your name. Please try again.");
        return res.json({ ok: true, name });
      }
      case "pinSet":
        if (u.pin_hash) await checkPin(u, b.current);
        await admin.from("profiles").update({ pin_hash: makePin(b.pin), pin_tries: 0, pin_locked_until: null }).eq("id", u.id);
        return res.json({ ok: true });
      case "claim": {
        const today = lag(now), y = lag(now - 864e5);
        if (u.last_checkin === today) E("You already claimed today.");
        const streak = u.last_checkin === y ? (u.streak || 0) + 1 : 1, reward = 5 * Math.min(streak, 7);
        const { data } = await admin.from("profiles").update({ streak, last_checkin: today }).eq("id", u.id).or(`last_checkin.is.null,last_checkin.neq.${today}`).select("id");
        if (!data || !data.length) E("You already claimed today.");
        await admin.rpc("add_points", { uid: u.id, n: reward });
        return res.json({ reward, streak });
      }
      case "redeem": {
        const { data: s } = await admin.from("settings").select("value").eq("key", "ptv").maybeSingle();
        const naira = +(s && s.value) || 0; if (naira <= 0) E("Rewards are paused right now.");
        const { data: ok } = await admin.rpc("redeem_points", { uid: u.id, cost: 1000, naira, ref: "PTS" + now + Math.random().toString(36).slice(2, 6) });
        if (!ok) E("You need 1,000 points to redeem.");
        return res.json({ naira });
      }
      case "mission": {
        const m = MS.find(x => x.id === b.id) || E("Unknown mission."), ws = weekStart(now), from = ws + "T00:00:00+01:00";
        const [o, f] = await Promise.all([
          admin.from("orders").select("amount").eq("user_id", u.id).eq("status", "delivered").gte("created_at", from),
          admin.from("funds").select("id").eq("user_id", u.id).eq("method", "Paystack").gte("created_at", from)]);
        const done = m.id === "m1" ? o.data.length : m.id === "m2" ? f.data.length : o.data.reduce((a, x) => a + +x.amount, 0);
        if (done < m.target) E("This mission is not finished yet.");
        const { error } = await admin.from("mission_claims").insert({ user_id: u.id, mission: m.id, week: ws });
        if (error) E("Already claimed this week.");
        await admin.rpc("add_points", { uid: u.id, n: m.reward });
        return res.json({ reward: m.reward });
      }
      case "contactAdd": {
        const name = String(b.name || "").trim().slice(0, 14), phone = String(b.phone || "");
        if (!name || !PHONE.test(phone)) E("Enter a name and a valid 11-digit number.");
        const { data: ex } = await admin.from("contacts").select("id").eq("user_id", u.id);
        if ((ex || []).length >= 8) E("You can save up to 8 contacts.");
        await admin.from("contacts").upsert({ user_id: u.id, name, phone }, { onConflict: "user_id,phone" });
        return res.json({ ok: true });
      }
      case "contactDel": await admin.from("contacts").delete().eq("id", b.id).eq("user_id", u.id); return res.json({ ok: true });
      case "schedAdd": {
        await checkPin(u, b.pin);
        const o = b.order || {}, days = +b.days;
        if (![7, 30].includes(days)) E("Choose weekly or monthly.");
        if (!["data", "airtime", "exam", "elec", "tv"].includes(o.svc)) E("Nothing to repeat yet. Buy something first.");
        const { data: ex } = await admin.from("schedules").select("id").eq("user_id", u.id).eq("active", true);
        if ((ex || []).length >= 5) E("You can have up to 5 auto-buys.");
        const params = { svc: o.svc, net: o.net, phone: o.phone, tgt: o.tgt, amt: o.amt, disco: o.disco, kind: o.kind };
        const grp = { data: o.net, exam: "Exam pins", tv: "Cable TV" }[o.svc];
        if (grp) { const p = await findPlan(grp, { plan: o.plan, pi: o.pi, variation_code:o.variation_code }); params.plan = p.name; if (o.svc === "data" && o.variation_code) params.variation_code = p.code; }
        await admin.from("schedules").insert({ user_id: u.id, params, label: String(o.label || "Auto-buy").slice(0, 80), every_days: days, next_run: lag(now + days * 864e5) });
        return res.json({ ok: true });
      }
      case "bulk": {
        await checkPin(u, b.pin);
        const nums = [...new Set((b.numbers || []).map(String))].filter(n => PHONE.test(n)).slice(0, 50);
        if (!nums.length) E("Add at least one valid number.");
        const svc = b.svc === "airtime" ? "airtime" : "data", results = [];
        for (const n of nums) {
          try { const r = await placeOrder(u, { svc, net: b.net, pi: b.pi, plan: b.plan, variation_code:b.variation_code, amt: b.amt, phone: n }, { bulk: true }); results.push({ phone: n, ok: r.status !== "failed", ref: r.ref, status: r.status || "delivered", msg: r.status === "failed" ? r.out : undefined }); }
          catch (e) { results.push({ phone: n, ok: false, msg: e.message }); }
        }
        return res.json({ results });
      }
      case "alertAdd": {
        const p = await findPlan(String(b.grp), { plan: String(b.plan) }), target = +b.price;
        if (!(target > 0 && target < +p.price)) E("Enter a price lower than today's price.");
        const { data: ex } = await admin.from("price_alerts").select("id").eq("user_id", u.id).eq("active", true);
        if ((ex || []).length >= 5) E("You can have up to 5 alerts.");
        await admin.from("price_alerts").insert({ user_id: u.id, grp: p.grp, plan: p.name, target });
        return res.json({ ok: true });
      }
      case "alertDel": await admin.from("price_alerts").delete().eq("id", b.id).eq("user_id", u.id); return res.json({ ok: true });
      case "prefs": await admin.from("profiles").update({ email_receipts: !!b.email_receipts }).eq("id", u.id); return res.json({ ok: true });
      case "upgrade": {
        const { data: s } = await admin.from("settings").select("key,value").in("key", ["rfee", "rdisc"]);
        const m = Object.fromEntries((s || []).map(r => [r.key, r.value])), fee = +m.rfee || 0;
        if (!(+m.rdisc > 0)) E("Reseller prices are not available right now.");
        if (u.tier === "reseller") E("You are already a reseller.");
        if (fee > 0) {
          const { data: ok } = await admin.rpc("debit_wallet", { uid: u.id, amt: fee });
          if (!ok) E("Your balance is too low. Add money first.");
          await admin.from("funds").insert({ user_id: u.id, reference: "UP" + now + Math.random().toString(36).slice(2, 6), amount: -fee, method: "Reseller upgrade" });
        }
        await admin.from("profiles").update({ tier: "reseller" }).eq("id", u.id);
        return res.json({ ok: true });
      }
      case "dva": { // personal bank account number for transfers (needs Paystack Dedicated Virtual Accounts enabled)
        if (u.dva_number) return res.json({ ok: true });
        const H = { Authorization: "Bearer " + process.env.PAYSTACK_SECRET_KEY, "Content-Type": "application/json" };
        const [first, ...rest] = String(u.name || "Customer").trim().split(/\s+/);
        const c = await fetch("https://api.paystack.co/customer", { method: "POST", headers: H, body: JSON.stringify({ email: u.email, first_name: first, last_name: rest.join(" ") || "-" }) }).then(r => r.json());
        if (!c.status) E("Could not set up your account number. Try again later.");
        const d = await fetch("https://api.paystack.co/dedicated_account", { method: "POST", headers: H, body: JSON.stringify({ customer: c.data.customer_code, preferred_bank: process.env.PAYSTACK_DVA_BANK || "wema-bank" }) }).then(r => r.json());
        if (!d.status) E("Bank transfer funding is not available yet. Use card for now.");
        await admin.from("profiles").update({ dva_bank: d.data.bank.name, dva_number: d.data.account_number, dva_name: d.data.account_name }).eq("id", u.id);
        return res.json({ ok: true });
      }
      case "schedDel": await admin.from("schedules").update({ active: false }).eq("id", b.id).eq("user_id", u.id); return res.json({ ok: true });
      default: E("Unknown action.");
    }
  } catch (e) { bad(res, e.code === "pin" ? 403 : 400, e.message, e.code); }
}
