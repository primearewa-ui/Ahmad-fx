// Delivers an order through your data supplier.
// VTU_MODE=mock  -> pretends to deliver (for testing; tokens are random and NOT real).
// VTU_MODE=live  -> calls your supplier. Edit paths/fields below to match THEIR API docs.
const rnd = n => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join("");
export async function deliver(o) {
  if ((process.env.VTU_MODE || "mock") !== "live")
    return { ok: true, supplierRef: "MOCK-" + o.ref, token: o.svc === "exam" ? rnd(12) : o.svc === "elec" ? rnd(20) : o.svc === "rcard" ? JSON.stringify(Array.from({ length: +o.qty }, () => ({ pin: rnd(16), serial: rnd(10) }))) : "" };
  const paths = { data: "/data", airtime: "/airtime", exam: "/exam-pin", elec: "/electricity", tv: "/tv", rcard: "/recharge-card" };
  const body = {
    data: { network: o.network, plan: o.code, phone: o.target, request_id: o.ref },
    airtime: { network: o.network, amount: o.amount, phone: o.target, request_id: o.ref },
    exam: { type: o.code, phone: o.target, request_id: o.ref },
    elec: { disco: o.disco, type: o.kind, meter: o.target, amount: o.amount, request_id: o.ref },
    tv: { plan: o.code, card: o.target, request_id: o.ref },
    rcard: { network: o.net, value: o.den, quantity: o.qty, request_id: o.ref }
  }[o.svc];
  const r = await fetch(process.env.VTU_BASE_URL + paths[o.svc], {
    method: "POST", signal: AbortSignal.timeout(25000),
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + process.env.VTU_API_KEY },
    body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  return { failed:r.ok && j.status==="failed" && j.success!==true, ok: r.ok && (j.status === "success" || j.success === true), supplierRef: j.reference || j.id, token: j.pins ? JSON.stringify(j.pins) : (j.token || j.pin || ""), error: j.message };
}
