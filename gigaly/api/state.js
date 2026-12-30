import { brandCopy } from "../lib/brand.js";
import { korapaySettings, korapaySetupIssues } from "../lib/korapay.js";
import { networks, partnerEnabled } from "../lib/vtung.js";
import { cachedPlans, environment } from "../lib/vtung-catalogue.js";
import { admin, userFrom } from "../lib/db.js";
import { opayAccount } from "../lib/opay.js";
import { lag } from "../lib/rewards.js";
import { ahmadAccess, ahmadChatProvider } from "../lib/ahmad.js";
const hhmm = d => new Date(d).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });
// One call that gives the page everything it may show. Secrets (PIN hash, keys) never leave the server.
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const u = await userFrom(req);
  const [pl, nt, st, chat] = await Promise.all([
    admin.from("plans").select("*").eq("active", true).order("price").order("id"),
    admin.from("notices").select("*").order("id"),
    admin.from("settings").select("*"),admin.rpc("chat_summary",{uid:u?.id||null})]);
  const c = Object.fromEntries((st.data || []).map(r => [r.key, r.value]));
  const isA0 = u && u.role === "admin", disc = u && u.tier === "reseller" && !isA0 ? (+c.rdisc || 0) : 0, plans = {};
  for (const p of pl.data || []) (plans[p.grp] ??= []).push([p.name, disc ? Math.round(+p.price * (1 - disc / 100)) : +p.price, p.validity || "30 days", isA0 ? (p.code || "") : ""]);
  let vtuCatalogueError = false;
  if (partnerEnabled()) await Promise.all(Object.keys(networks).map(async n => {
    try { plans[n] = (await cachedPlans(admin,n)).map(p => [p.name, disc ? Math.round(p.price * (1 - disc / 100)) : p.price, p.validity || "See bundle", "", {best:p.best_value,popular:p.popular,recommended:p.recommended,featured:p.featured}, p.code]); }
    catch { plans[n] = []; vtuCatalogueError = true; }
  }));
  const out = { chat:chat.data, plans, user: null, orders: [], users: [], funds: [], sched: [], ahmad: ahmadAccess(u), ahmadProvider: u ? ahmadChatProvider() : null,
    notices: (nt.data || []).map(n => ({ id: n.id, t: brandCopy(n.title), m: brandCopy(n.message), d: new Date(n.created_at).toDateString().slice(0, 10), at: n.created_at })),
    cfg: { vtuCatalogue: partnerEnabled(), paystack: Boolean(process.env.PAYSTACK_SECRET_KEY), wa: "234168844131", dev: c.dev, bonus: +c.bonus || 0, ptv: +c.ptv || 0, rdisc: +c.rdisc || 0, rfee: +c.rfee || 0, off: JSON.parse(c.off || "{}") } };
  if (u) {
    if (u.role === "admin" && !u.suspended && partnerEnabled()) {
      const all = await Promise.all(Object.keys(networks).map(n => cachedPlans(admin,n,true).catch(() => { vtuCatalogueError = true; return []; })));
      const sync = await admin.from("vtu_catalogue_sync").select("network,completed_at,plan_count,added_count,changed_count,unavailable_count").eq("environment",environment());
      const report = await admin.rpc("vtu_profit_report",{env:environment()});
      out.vtuAdmin = { plans:all.flat(), sync:sync.data || [], syncError:!!sync.error || vtuCatalogueError, report:report.data || null, reportError:!!report.error };
    }
    const kora = korapaySettings();
    if (kora) {
      const payments = await admin.from("korapay_topups")
        .select("payment_ref,transaction_ref,amount,status,created_at,credited_at")
        .eq("user_id", u.id).order("created_at", { ascending: false }).limit(30);
      out.korapay = { history: payments.data || [], unavailable: !!payments.error };
    }
    if (u.role === "admin" && !u.suspended) {
      if (kora) out.koraWebhook = kora.origin + "/api/webhooks/korapay";
      else out.koraIssue = korapaySetupIssues().join(". ") + ". Check this deployment’s Vercel variables and redeploy.";
    }
    const isA = u.role === "admin";
    out.user = { name: u.name, email: u.email, role: u.role, code: u.ref_code };
    let oq = admin.from("orders").select("*, profiles(email)").order("id", { ascending: false }).limit(300);
    let fq = admin.from("funds").select("*, profiles(email)").order("id", { ascending: false }).limit(100);
    if (!isA) { oq = oq.eq("user_id", u.id); fq = fq.eq("user_id", u.id); }
    const deposits = admin.from("opay_deposits").select("id,amount,transfer_ref,status,created_at")
      .eq("user_id", u.id).order("created_at", { ascending: false }).limit(20);
    const queue = isA ? admin.from("opay_deposits").select("id,amount,transfer_ref,created_at,profiles!opay_deposits_user_id_fkey(email)")
      .eq("status", "pending").order("created_at").limit(100) : { data: [] };
    const [o, f, ct, cl, sc, pr, al, un, dep, pending] = await Promise.all([oq, fq,
      admin.from("contacts").select("*").eq("user_id", u.id).order("id"),
      admin.from("mission_claims").select("*").eq("user_id", u.id).order("week", { ascending: false }).limit(10),
      admin.from("schedules").select("*").eq("user_id", u.id).eq("active", true).order("id"),
      isA ? admin.from("profiles").select("id,name,email,balance,points,streak,last_checkin,suspended,pin_hash,tier").order("created_at") : { data: [] },
      admin.from("price_alerts").select("*").eq("user_id", u.id).order("id"),
      admin.from("user_notices").select("*").eq("user_id", u.id).order("id"), deposits, queue]);
    out.opay = { account: dep.error || u.suspended ? null : opayAccount(), history: dep.data || [],
      queue: pending.data || [], queueError: Boolean(pending.error) };
    out.orders = (o.data || []).reverse().map(x => ({ id: x.ref, t: hhmm(x.created_at), d: x.status === "delivered" ? lag(x.created_at) : "", net: x.network, plan: x.plan, phone: x.target, amt: +x.amount, u: x.profiles.email, tok: x.token || "", st: x.status, vtu: Boolean(x.vtu_key) }));
    out.funds = (f.data || []).reverse().map(x => ({ id: x.reference, t: hhmm(x.created_at), d: x.method === "Paystack" ? lag(x.created_at) : "", amt: +x.amount, u: x.profiles.email, m: x.method }));
    const base = p => ({ id: p.id, name: p.name, email: p.email, balance: +p.balance, pin: !!p.pin_hash, pts: p.points || 0, streak: p.streak || 0, last: p.last_checkin || null, off: !!p.suspended, tier: p.tier });
    const self = { ...base(u), dva: u.dva_number ? { bank: u.dva_bank, number: u.dva_number, name: u.dva_name } : null, key: u.key_prefix ? u.key_prefix + "••••••••••••" : null,
      ben: (ct.data || []).map(x => ({ id: x.id, n: x.name, p: x.phone })), mc: Object.fromEntries((cl.data || []).map(x => [x.mission, x.week])),
      al: (al.data || []).map(x => ({ id: x.id, net: x.grp, plan: x.plan, price: +x.target, done: !x.active })) };
    out.rm = u.email_receipts !== false;
    out.notices = out.notices.concat((un.data || []).map(x => ({ id: "u" + x.id, t: brandCopy(x.title), m: brandCopy(x.message), d: new Date(x.created_at).toDateString().slice(0, 10), at: x.created_at }))).sort((a, b) => new Date(a.at) - new Date(b.at));
    out.users = isA ? (pr.data || []).map(p => p.id === u.id ? self : base(p)) : [self];
    out.sched = (sc.data || []).map(s => ({ id: s.id, label: s.label, days: s.every_days, next: s.next_run, last: s.last_status || "" }));
  }
  res.json(out);
}
