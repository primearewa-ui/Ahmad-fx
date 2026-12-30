import { admin } from "./db.js";
import { partnerEnabled } from "./vtung.js";
import { cachedPlans } from "./vtung-catalogue.js";
import { purchasePartner } from "./vtung-orders.js";
import { deliver } from "./vtu.js";
import { sendReceipt } from "./mail.js";
export const DISCOS = ["Ikeja Electric","Eko Electric","Abuja (AEDC)","Kano (KEDCO)","Ibadan (IBEDC)","Kaduna Electric","Enugu (EEDC)","Port Harcourt (PHED)","Jos (JED)","Yola (YEDC)"];
const NETS = ["MTN","Airtel","Glo","9mobile"], PHONE = /^0[789][01]\d{8}$/, CARD = /^\d{8,13}$/;
const E = m => { throw new Error(m); };
export async function findPlan(grp, i) {
  if (partnerEnabled() && NETS.includes(grp)) {
    const plans = await cachedPlans(admin, grp);
    const matching = i.variation_code ? plans.filter(p => p.code === i.variation_code && (!i.plan || p.name === i.plan)) :
      i.plan ? plans.filter(p => p.name === i.plan) : [plans[Number(i.pi ?? -1)]].filter(Boolean);
    return matching.length === 1 ? { ...matching[0], grp } : E("That bundle is no longer available. Refresh the plans and choose again.");
  }
  const { data } = await admin.from("plans").select("*").eq("grp", grp).eq("active", true).order("price").order("id");
  const p = i.plan ? (data || []).find(r => r.name === i.plan) : (i.pi != null && i.pi !== "" ? (data || [])[+i.pi] : null);
  return p || E("Plan not found.");
}
// Validates, takes money from the wallet, delivers, and refunds automatically if delivery fails.
export async function placeOrder(user, i, opts = {}) {
  const svc = i.svc;
  if (user.suspended) E("Your account is suspended. Please contact support.");
  const { data: st } = await admin.from("settings").select("*");
  const cfg = Object.fromEntries((st || []).map(r => [r.key, r.value]));
  if (JSON.parse(cfg.off || "{}")[svc]) E("This service is paused right now. Please try again later.");
  const disc = user.tier === "reseller" && user.role !== "admin" ? (+cfg.rdisc || 0) : 0, eff = x => disc ? Math.round(+x * (1 - disc / 100)) : +x;
  const badPhone = "Enter a valid 11-digit Nigerian number, like 08012345678.";
  let amount, plan, target, network, code = "", disco = "", kind = "", out;
  if (svc === "data") {
    if (!NETS.includes(i.net)) E("Choose a network."); if (!PHONE.test(i.phone || "")) E(badPhone);
    const p = await findPlan(i.net, i); amount = eff(p.price); plan = p.name; code = p.code || ""; target = i.phone; network = i.net;
    out = `${plan} ${network} sent to ${target}`;
  } else if (svc === "airtime") {
    if (!NETS.includes(i.net)) E("Choose a network."); amount = partnerEnabled() ? Number(i.amt) : Math.round(+i.amt);
    if (!(amount >= 50 && amount <= 50000) || !Number.isInteger(amount)) E("Enter an airtime amount from ₦50 to ₦50,000.");
    if (!PHONE.test(i.phone || "")) E(badPhone); plan = "Airtime"; target = i.phone; network = i.net;
    out = `₦${amount.toLocaleString("en-NG")} ${network} airtime sent to ${target}`;
  } else if (svc === "exam") {
    if (!PHONE.test(i.phone || "")) E(badPhone);
    const p = await findPlan("Exam pins", i); amount = eff(p.price); plan = p.name; code = p.code || ""; target = i.phone; network = "Exam pin";
  } else if (svc === "elec") {
    disco = typeof i.disco === "number" ? DISCOS[i.disco] : i.disco; if (!DISCOS.includes(disco)) E("Choose a distribution company.");
    amount = Math.round(+i.amt); if (!(amount >= 1000 && amount <= 500000)) E("Enter an amount of at least ₦1,000.");
    if (!CARD.test(i.tgt || "")) E("Enter a valid meter number.");
    kind = i.kind === "Postpaid" ? "Postpaid" : "Prepaid"; target = i.tgt; network = "Electricity"; plan = `${disco} ${kind}`;
  } else if (svc === "tv") {
    if (!CARD.test(i.tgt || "")) E("Enter a valid smartcard number.");
    const p = await findPlan("Cable TV", i); amount = eff(p.price); plan = p.name; code = p.code || ""; target = i.tgt; network = "Cable TV";
    out = `${plan} renewed for card ${target}`;
  } else if (svc === "rcard") {
    const den = +i.den, qty = Math.round(+i.qty);
    if (!NETS.includes(i.net)) E("Choose a network."); if (![100, 200, 500, 1000].includes(den)) E("Choose a card value.");
    if (!(qty >= 1 && qty <= 40)) E("Choose 1 to 40 cards.");
    amount = den * qty; network = "Recharge card"; plan = `${qty} × ₦${den} ${i.net}`; target = i.net; code = String(den); out = `${qty} ${i.net} recharge cards ready`;
  } else E("Unknown service.");

  if (partnerEnabled()) {
    if (svc === "data" || svc === "airtime") {
      if (svc === "data" && i.quote != null && Number(i.quote) !== amount) E("The bundle price changed. Refresh and confirm the new price.");
      return purchasePartner(user, { svc, network, plan, code, target, amount }, opts);
    }
    if (process.env.VTU_MODE === "live") E("This service is not connected to the supplier yet.");
  }

  const since = new Date(Date.now() - 60000).toISOString();
  const { count } = await admin.from("orders").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", since);
  if (count >= 10 && !opts.bulk) E("Too many orders in a minute. Please wait a little and try again.");
  const { data: dup } = await admin.from("orders").select("id").eq("user_id", user.id).eq("plan", plan).eq("target", target).eq("amount", amount).neq("status", "failed").gte("created_at", since).limit(1);
  if (dup && dup.length) E("You just sent this same order. If you really want to repeat it, wait a minute.");
  const ref = "G" + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 1296).toString(36).toUpperCase();
  const { data: ok } = await admin.rpc("debit_wallet", { uid: user.id, amt: amount });
  if (!ok) E("Your balance is too low. Add money in the Wallet tab.");
  const refund = () => admin.rpc("credit_wallet", { uid: user.id, amt: amount, ref: "RF-" + ref, method: "Refund" });
  const { data: o, error } = await admin.from("orders").insert({ ref, user_id: user.id, category: svc, network, plan, target, amount, status: "pending" }).select().single();
  if (error) { await refund(); E("Could not save the order. You were not charged."); }
  let r; try { r = await deliver({ svc, network, plan, code, target, amount, disco, kind, ref, qty: i.qty, den: i.den, net: i.net }); } catch (e) { r = { ok: false }; }
  if (!r.ok) { await admin.from("orders").update({ status: "failed" }).eq("id", o.id); await refund(); E("The supplier could not complete this order. Your money was returned to your wallet."); }
  await admin.from("orders").update({ status: "delivered", token: r.token || null, supplier_ref: r.supplierRef || null }).eq("id", o.id);
  await sendReceipt(user, { ref, network, plan, target, amount, token: r.token });
  const points = Math.floor(amount / 100); if (points > 0) await admin.rpc("add_points", { uid: user.id, n: points });
  const bonus = +cfg.bonus || 0; // referral bonus, paid once per referred person (the reference is unique)
  if (bonus > 0 && user.referred_by && amount >= 200) await admin.rpc("credit_wallet", { uid: user.referred_by, amt: bonus, ref: "REFB-" + user.id, method: "Referral bonus" });
  if (svc === "exam") out = `${plan} ready. PIN: ${r.token}. Also sent to ${target}`;
  if (svc === "elec") out = `₦${amount.toLocaleString("en-NG")} ${plan} paid. Token: ${r.token}`;
  return { ref, out: out + ". Order " + ref + ".", token: r.token || "", points };
}
