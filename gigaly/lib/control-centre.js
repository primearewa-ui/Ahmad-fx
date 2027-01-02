import { isLive, partnerEnabled, partnerRequest } from "./vtung.js";
import { reserveSupplierRequests } from "./vtung-catalogue.js";
import { reconcilePartner } from "./vtung-orders.js";
import { adminGuides } from "./admin-guides.js";

const pageSize = 25;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const orderFields = "ref,category,network,plan,target,amount,status,supplier_ref,created_at,profiles(email)";
const fundFields = "reference,amount,method,created_at,profiles(email)";
const logFields = "id,admin_id,action,detail,created_at";

export const canAdjustWallet = user => Boolean(user && user.role === "admin" && !user.suspended &&
  uuid.test(process.env.GIGASUB_OWNER_ID || "") && user.id === process.env.GIGASUB_OWNER_ID.toLowerCase());
export const controlActions = new Set(["controlOverview","controlCustomers","controlCustomer","controlOrders",
  "controlLedger","controlLog","controlDocs","controlSupplier","controlOrder","controlCheckOrder","credit","debit"]);

async function read(query) {
  const { data, error } = await query;
  if (error) throw new Error("Read failed");
  return data;
}

function list(query, offset, sort = "id") {
  query=query.order(sort,{ascending:false});
  if (sort!=="id") query=query.order("id",{ascending:false});
  return read(query.range(offset,offset+pageSize));
}
const pageResult = rows => ({rows:rows.slice(0,pageSize),more:rows.length>pageSize});

export async function checkSupplierWallet(db,request=partnerRequest) {
  const mode=isLive()?"live":"sandbox";
  if(!partnerEnabled())return {state:"not-configured",mode};
  try{await reserveSupplierRequests(db,1)}catch{return {state:"rate-limited",mode}}
  const start=Date.now();
  let result;
  try{result=await request("/wallet")}catch{return {state:"unavailable",mode,ms:Date.now()-start}}
  const ms=Date.now()-start;
  const wallets=Array.isArray(result.body?.data)?result.body.data.filter(w=>w?.currency==="NGN"):[];
  const wallet=wallets.length===1?wallets[0]:null;
  if(result.status!==200||!wallet||!Number.isFinite(wallet.balance))
    return {state:"unavailable",mode,ms,http:result.status};
  const limit=Number(process.env.VTU_LOW_BALANCE_NGN);
  return {state:"connected",mode,ms,balance:wallet.balance,walletStatus:wallet.status==="active"?"active":"unavailable",
    low:mode==="live"&&Number.isFinite(limit)&&limit>0&&wallet.balance<limit};
}

export async function controlCentre(db,user,b,res) {
  res.setHeader("Cache-Control","no-store");
  const fail = (status,error) => res.status(status).json({error});
  if (user?.role !== "admin" || user.suspended) return fail(403,"Active administrators only.");
  const offset = b.offset ?? 0;
  if (!Number.isSafeInteger(offset) || offset<0 || offset>100000) return fail(400,"Invalid page.");
  const term = typeof b.query==="string" ? b.query.trim() : "";
  // Free text is passed as a filter value; strip wildcard control and reject control characters.
  if (term.length>120 || /[\u0000-\u001f\u007f]/.test(term)) return fail(400,"Search text is too long or invalid.");
  const pattern = "%" + term.replace(/[\\%_*]/g,"\\$&") + "%";
  try {
    switch (b.action) {
      case "controlDocs": return res.json({guides:adminGuides,owner:canAdjustWallet(user)});
      case "controlSupplier": {
        const result=await checkSupplierWallet(db);
        if (["connected","unavailable"].includes(result.state)){
          const {state,mode,ms,http}=result;
          await db.from("admin_log").insert({admin_id:user.id,action:"supplier:wallet",detail:{state,mode,ms,http}});
        }
        return res.json(result);
      }
      case "controlOverview": {
        const [metrics,orders,activity] = await Promise.all([
          db.rpc("owner_overview"), read(db.from("orders").select(orderFields).order("id",{ascending:false}).limit(6)),
          read(db.from("admin_log").select(logFields).order("id",{ascending:false}).limit(6))
        ]);
        return res.json({metrics:metrics.error?null:metrics.data,orders,activity});
      }
      case "controlCustomers": {
        let q = db.from("profiles").select("id,name,email,balance,tier,suspended,created_at");
        if (term) q=q.ilike(b.by==="email"?"email":"name",pattern);
        if (b.filter==="active" || b.filter==="suspended") q=q.eq("suspended",b.filter==="suspended");
        return res.json(pageResult(await list(q,offset,"created_at")));
      }
      case "controlCustomer": {
        if (!uuid.test(b.uid||"")) return fail(400,"Invalid customer.");
        const id=b.uid;
        const histories=[
          read(db.from("orders").select(orderFields).eq("user_id",id).order("id",{ascending:false}).limit(10)),
          read(db.from("funds").select(fundFields).eq("user_id",id).order("id",{ascending:false}).limit(10)),
          db.from("support_threads").select("closed,updated_at,assigned_to").eq("user_id",id).maybeSingle(),
          db.from("korapay_topups").select("payment_ref,amount,status,created_at").eq("user_id",id).order("created_at",{ascending:false}).limit(6),
          db.from("opay_deposits").select("transfer_ref,amount,status,created_at").eq("user_id",id).order("created_at",{ascending:false}).limit(6)
        ];
        const [profile,auth,orders,funds,support,kora,opay] = await Promise.all([
          read(db.from("profiles").select("id,name,email,balance,tier,suspended,role,created_at").eq("id",id).single()),
          db.auth.admin.getUserById(id),...histories
        ]);
        return res.json({profile,lastLogin:auth.data?.user?.last_sign_in_at||null,orders,funds,owner:canAdjustWallet(user),
          support:support.error?null:support.data,kora:kora.error?null:kora.data,opay:opay.error?null:opay.data});
      }
      case "controlOrders": {
        const byEmail=term && b.by==="email";
        let q=db.from("orders").select(byEmail?orderFields.replace("profiles(email)","profiles!inner(email)"):orderFields);
        if (term) q=q.ilike(byEmail?"profiles.email":b.by==="phone"?"target":"ref",pattern);
        if (["pending","delivered","failed"].includes(b.filter)) q=q.eq("status",b.filter);
        return res.json(pageResult(await list(q,offset)));
      }
      case "controlOrder": {
        if (typeof b.ref!=="string" || !b.ref || b.ref.length>120) return fail(400,"Invalid transaction.");
        const row=await read(db.from("orders").select(orderFields+",vtu_key,vtu_completed_at").eq("ref",b.ref).maybeSingle());
        if (!row) return fail(404,"Transaction not found.");
        const {vtu_key,...order}=row;
        const refund=await db.from("refund_cases").select("ref,status,updated_at").eq("source_ref",b.ref).maybeSingle();
        return res.json({order,canCheck:!!vtu_key&&row.status==="pending",refund:refund.error?null:refund.data});
      }
      case "controlLedger": {
        let q=db.from("funds").select(fundFields);
        if (term) q=q.ilike("reference",pattern);
        return res.json(pageResult(await list(q,offset)));
      }
      case "controlLog": return res.json(pageResult(await list(db.from("admin_log").select(logFields),offset)));
      case "controlCheckOrder": {
        if (typeof b.ref!=="string" || b.ref.length>120) return fail(400,"Invalid transaction.");
        const order=await read(db.from("orders").select("status,vtu_key,supplier_ref").eq("ref",b.ref).maybeSingle());
        if (!order?.vtu_key || order.status!=="pending") return fail(409,"Only pending VTU.ng orders can be checked here.");
        await read(db.from("admin_log").insert({admin_id:user.id,action:"order:check",detail:{reference:b.ref}}));
        await reconcilePartner(order);
        return res.json({ok:true});
      }
      case "credit":
      case "debit": {
        if (!canAdjustWallet(user)) return fail(403,"Only the configured owner can adjust wallet balances.");
        const n=b.amount, reason=typeof b.reason==="string" ? b.reason.trim() : "";
        if (!uuid.test(b.uid||"") || !uuid.test(b.reference||"") || !Number.isFinite(n) ||
          n<1 || n>500000 || Math.abs(n*100-Math.round(n*100))>1e-6 || reason.length<8 || reason.length>240)
          return fail(400,"Enter an amount from ₦1 to ₦500,000 and a reason (8–240 characters).");
        const { data,error }=await db.rpc("owner_adjust_wallet",{actor:user.id,target:b.uid,delta:b.action==="credit"?n:-n,adjustment_ref:b.reference,reason});
        if (error) return fail(409,"Adjustment not confirmed. Check the ledger and available balance before trying again.");
        return res.json(data);
      }
      default: return fail(400,"Unknown action.");
    }
  } catch { return fail(503,"This section is unavailable. Check your connection and try again."); }
}
