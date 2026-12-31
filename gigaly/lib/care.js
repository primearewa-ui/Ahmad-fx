import { notifySupport } from "./push.js";
import { korapaySettings, initiateRefund, verifyRefund, verifyCheckout } from "./korapay.js";
import { reconcilePartner } from "./vtung-orders.js";

async function read(query) {
  const { data,error } = await query;
  if (error) throw error;
  return data;
}

async function cases(db,user,page) {
  const staff = user.role === "admin";
  let q = db.from("refund_cases").select("*,refund_events(status,detail,created_at),profiles(email)");
  if (!staff) q = q.eq("user_id",user.id);
  const start = Number.isSafeInteger(page) && page>0 ? page*25 : 0;
  const rows = await read(q.order("updated_at",{ascending:false}).order("ref").range(start,start+24));
  if (!rows.length) return {rows};
  const refs = rows.map(r=>r.source_ref);
  const [orders,payments] = await Promise.all([
    read(db.from("orders").select("ref,user_id,status,category,network,plan,target,supplier_ref,created_at").in("ref",refs)),
    read(db.from("korapay_topups").select("ref:payment_ref,user_id,status,created_at,credited_at").in("payment_ref",refs))
  ]);
  const sources = [...orders,...payments];
  for (const row of rows) row.original = sources.find(x=>x.ref===row.source_ref && x.user_id===row.user_id);
  return {rows};
}

export async function care(db,user,b,res) {
  res.setHeader("Cache-Control","no-store");
  const fail = (error,status=409)=>res.status(status).json({error});
  if (user.suspended) return fail("Account unavailable.",403);
  try {
    if (b.action==="support") {
      if (b.op==="availability") {
        if (user.role!=="admin") return fail("Admins only.",403);
        if (typeof b.online!=="boolean" || !Number.isSafeInteger(b.revision)) return fail("Refresh the support status.");
        const {data,error}=await db.rpc("set_support_availability",{uid:user.id,desired:b.online,expected:b.revision});
        return error?fail("Could not save availability. Refresh and retry."):res.json(data);
      }
      if (b.op==="summary" || b.op==="online" || b.op==="offline") return res.json(await read(db.rpc("chat_summary",{uid:user.id})));
      if (b.op==="older") {
        const messages=await read(db.rpc("support_history",{uid:user.id,peer:b.peer||null,before_id:b.before}));
        return res.json({messages});
      }
      if (b.op==="read" && user.role==="admin" && !b.peer && Number.isSafeInteger(b.page) && b.page>0) {
        const [threads,summary]=await Promise.all([
          read(db.rpc("support_inbox",{uid:user.id,page_num:b.page})),
          read(db.rpc("chat_summary",{uid:user.id}))
        ]);
        return res.json({...summary,threads});
      }
      const chat = await read(db.rpc("support_chat",{uid:user.id,peer:b.peer||null,op:b.op,content:b.content||null}));
      if (b.op==="send" && user.role!=="admin") {
        await notifySupport(db,chat.event||"New message").catch(()=>console.warn("Support push unavailable"));
      }
      return res.json(chat);
    }
    if (b.op==="list") return res.json(await cases(db,user,b.page));
    if (b.op==="request") {
      const ref = await read(db.rpc("request_refund",{uid:user.id,source:b.source,problem:b.note}));
      return res.json({ref});
    }
    if (user.role!=="admin") return fail("Admins only.",403);
    const settings = korapaySettings();
    if (b.op==="check") {
      const row = await read(db.from("refund_cases").select("*").eq("ref",b.ref).single());
      await read(db.from("admin_log").insert({admin_id:user.id,action:"refund:check",detail:{case:b.ref}}));
      if (row.kind==="payment" && settings) {
        if (row.processing) await verifyRefund(db,row.provider_ref,settings);
        else await verifyCheckout(db,row.source_ref,settings,row.user_id);
      } else if (row.kind==="order") {
        const o = await read(db.from("orders").select("status,vtu_key,supplier_ref").eq("ref",row.source_ref).single());
        if (o.status==="pending" && o.vtu_key) await reconcilePartner(o);
        else return fail("No pending VTU.ng lookup available. Check the supplier record.");
      } else return fail("Payment provider unavailable.");
      return res.json({ok:true});
    }
    if (b.op==="process" && !settings) {
      const row = await read(db.from("refund_cases").select("kind").eq("ref",b.ref).single());
      if (row.kind==="payment") return fail("Payment provider unavailable.");
    }
    const result = await read(db.rpc("review_refund",{staff:user.id,rid:b.ref,op:b.op,note:b.note}));
    if (result.initiate) {
      try {
        const response = await initiateRefund(result,settings);
        if (!response) {
          await read(db.rpc("finish_kora_refund",{rid:result.ref,payment:result.source_ref,total:result.amount,succeeded:false}));
        }
      }
      catch { return fail("Reversal unconfirmed. Check KoraPay using the provider reference in history. Do not submit again.",503); }
    }
    return res.json({ok:true});
  } catch {
    return fail(b.action==="support" ? "Chat unavailable. Wait a moment and retry." :
      "Could not complete this action. Check the latest status, eligibility and balance.");
  }
}

export async function reconcilePayments(db) {
  const settings = korapaySettings();
  if (!settings) return;
  const [payments,refunds] = await Promise.all([
    read(db.from("korapay_topups").select("payment_ref").eq("status","PENDING")
      .order("checked_at",{nullsFirst:true}).limit(10)),
    read(db.from("refund_cases").select("provider_ref").eq("processing",true).order("updated_at").limit(5))
  ]);
  const results = await Promise.allSettled([
    ...payments.map(async p=>{
      await read(db.from("korapay_topups").update({checked_at:new Date().toISOString()}).eq("payment_ref",p.payment_ref));
      await verifyCheckout(db,p.payment_ref,settings);
    }),
    ...refunds.map(r=>verifyRefund(db,r.provider_ref,settings))
  ]);
  if (results.some(x=>x.status==="rejected")) console.warn("KoraPay reconciliation deferred");
}
