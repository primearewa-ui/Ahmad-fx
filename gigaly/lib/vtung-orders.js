import { randomUUID } from "node:crypto";
import { admin } from "./db.js";
import { sendReceipt } from "./mail.js";
import { buyPartner, transactionState, partnerSettings, lookupPartner } from "./vtung.js";
import { readSupplierPlans, environment, reserveSupplierRequests } from "./vtung-catalogue.js";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export async function settlePartner(tx, key) {
  const outcome = transactionState(tx);
  if (!outcome) return null;
  if (tx.idempotency_key != null && (!uuid.test(tx.idempotency_key) || (key && tx.idempotency_key !== key)))
    throw new Error("VTU.ng transaction identity mismatch.");
  const actual = tx.amount?.currency === "NGN" && typeof tx.net_amount?.raw === "number" && Number.isFinite(tx.net_amount.raw) ? tx.net_amount.raw : null;
  return settle(key || tx.idempotency_key || null, tx.reference, tx.id, outcome, actual);
}

async function settle(key, ref, id, outcome, actual = null) {
  const { data, error } = await admin.rpc("finish_vtu_order_with_cost", { request_key:key, provider_ref:ref, provider_id:id, outcome, actual_cost:actual });
  if (error) throw new Error("Could not record VTU.ng status.");
  if (data?.changed && data.status === "delivered") {
    try {
      const { data: user } = await admin.from("profiles").select("email,email_receipts").eq("id",data.user_id).single();
      if (user) await sendReceipt(user,data);
    } catch { console.warn("VTU.ng delivery receipt unavailable"); }
  }
  return data;
}

export async function purchasePartner(user, order, opts) {
  partnerSettings();
  const key = randomUUID();
  await reserveSupplierRequests(admin,order.svc === "data" ? 2 : 1);
  let startArgs, startFunction;
  if (order.svc === "data") {
    // Recheck the supplier immediately before the atomic wallet reservation.
    const latest = await readSupplierPlans(order.network);
    const plan = latest.find(p => p.code === order.code);
    if (!plan || !plan.available) throw new Error("This bundle is no longer available. Refresh and choose another.");
    startFunction = "start_vtu_data_order";
    startArgs = { uid:user.id, request_key:key, env:environment(), net:order.network, code:order.code,
      recipient:order.target, supplier_cost:plan.cost, expected_charge:order.amount, bulk:!!opts.bulk };
  } else {
    startFunction = "start_vtung_order";
    startArgs = { uid:user.id, request_key:key, svc:order.svc, net:order.network, bundle:order.plan,
      recipient:order.target, charge:order.amount, bulk:!!opts.bulk };
  }
  const { data, error } = await admin.rpc(startFunction, startArgs);
  if (error || !data) throw new Error("Could not start your order. Please check your history before retrying.");
  if (data.error) throw new Error({
    balance:"Your balance is too low. Add money in the Wallet tab.",
    limit:"Too many orders in a minute. Please wait a little and try again.",
    unavailable:"You cannot place an order from this account.", amount:"Invalid order amount.",
    plan:"The supplier plan changed. Ask the admin to sync plans and try again.",
    price:"The bundle price changed. Refresh and confirm the new price."
  }[data.error] || "Could not start your order.");
  let status = data.status;
  if (data.created) {
    try {
      const r = await buyPartner(order, key);
      const o = r.transaction ? await settlePartner(r.transaction, key) :
        r.rejected ? await settle(key, null, null, "failed") : null;
      if (o) status = o.status;
    } catch { console.warn("VTU.ng order awaiting reconciliation"); }
  }
  const out = { pending:"Order is processing. Check Activity for updates.",
    failed:"The supplier could not complete this order. Your wallet was refunded.", delivered:"Order delivered." }[status];
  return { ref:data.ref, status, out:out + " Order " + data.ref + ".", points:0 };
}

export async function reconcilePartner(order) {
  await reserveSupplierRequests(admin,2);
  const tx = await lookupPartner(order.supplier_ref, order.vtu_key);
  if (tx) await settlePartner(tx, order.vtu_key);
}
