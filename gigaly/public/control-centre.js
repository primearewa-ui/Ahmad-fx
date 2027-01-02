// This module loads only in the Owner Control Center.
const actions = {ov:"controlOverview",us:"controlCustomers",od:"controlOrders",opay:"controlLedger",
  logs:"controlLog",supplier:"controlSupplier",docs:"controlDocs",roles:"controlDocs",health:"controlDocs"};
const e = esc; // storefront escaping utility
const money = value => value==null ? "Unavailable" : N(value);
const date = value => value ? new Date(value).toLocaleString("en-NG",{timeZone:"Africa/Lagos"}) : "Unavailable";
const button = (action,label,value="") => `<button type="button" class="pill glass" data-control="${action}" data-value="${e(value)}">${label}</button>`;
const table = (headers,rows) => rows.length ? `<div class="scroll glass control-records" tabindex="0" role="region" aria-label="${e(headers[0])} records"><table role="table"><thead role="rowgroup"><tr role="row">${headers.map(h=>`<th scope="col" role="columnheader">${e(h)}</th>`).join("")}</tr></thead><tbody role="rowgroup">${rows.map(row=>`<tr role="row">${row.map((c,i)=>`<td role="cell"><span class="control-record-label" aria-hidden="true">${e(headers[i])}</span><div class="control-record-value">${c}</div></td>`).join("")}</tr>`).join("")}</tbody></table></div>` : "<p>No matching records.</p>";
const orderEntries = r => [r.ref,date(r.created_at),r.profiles?.email,[r.network,r.plan].filter(Boolean).join(" "),r.target,r.amount,r.status,r.supplier_ref];
const orderHead = ["Reference","Created (Lagos)","Customer","Service","Recipient","Amount (NGN)","Status","Supplier ref"];
const orders = rows => table(orderHead,rows.map(r=>orderEntries(r).map((x,i)=>i===0?button("order",e(x),x):i===5?money(x):e(x??"—"))));
const funds = rows => table(["Ledger reference","Date (Lagos)","Customer","Source","Amount"],rows.map(r=>[e(r.reference),e(date(r.created_at)),e(r.profiles?.email??"—"),e(r.method??"—"),money(r.amount)]));
const log = rows => table(["Action","Date (Lagos)","Administrator","Details"],rows.map(r=>[
  e(r.action),e(date(r.created_at)),e(r.admin_id??"System"),
  ["reference","case","uid","amount","reason","suspended","network","code","state","ms","http"].filter(k=>r.detail?.[k]!=null)
    .map(k=>`<div>${e(k)}: ${e(r.detail[k])}</div>`).join("")||"—"
]));
const opts = (options,value) => options.map(([id,label])=>`<option value="${id}" ${id===value?"selected":""}>${label}</option>`).join("");

function search(t,state){
  if (!["us","od","opay"].includes(t)) return "";
  const by=t==="us"?[["name","Name"],["email","Email"]]:[["ref","Reference"],["phone","Phone number"],["email","Customer email"]];
  const status = t==="us"?[["","All accounts"],["active","Not suspended"],["suspended","Suspended"]]:
    [["","All statuses"],["pending","Pending"],["delivered","Delivered"],["failed","Failed"]];
  return `<form data-control-form="search" class="card glass">
    ${t==="opay"?"":`<label>Search by<select name="by">${opts(by,state.by)}</select></label>`}
    <label>${t==="opay"?"Ledger reference":"Search text"}<input id="control-query" name="query" maxlength="120" value="${e(state.query||"")}"></label>
    ${t==="opay"?"":`<label>Filter<select name="filter">${opts(status,state.filter)}</select></label>`}
    <button class="pill acc">Search</button></form>`;
}

function overview({metrics:m,orders:recent,activity}){
  const metrics=m?[
    ["Registered customers",m.customers],["Signed in in the last 30 days",m.active],["Delivered orders",m.orders.delivered],
    ["Pending orders",m.orders.pending],["Failed orders",m.orders.failed],["Today's sales",money(m.orders.day)],
    ["Weekly sales",money(m.orders.week)],["Monthly sales",money(m.orders.month)],
    ["Wallet liabilities",money(m.liability)],["Gross confirmed deposits",money(m.deposits)],["Wallet refunds credited",money(m.wallet_refunds)]
  ]:[];
  return `${m?`<div class="grid3">${metrics.map(([label,value])=>`<div class="stat glass"><b>${e(value)}</b><span>${label}</span></div>`).join("")}</div>
   <p class="sub">Sales are delivered orders grouped by order date in Lagos time. Deposits are gross verified KoraPay, Paystack and OPay credits before reversals. See Analytics and Reports for supplier costs and covered profit.</p>
   <h4>Most purchased data plans</h4>${table(["Network","Plan","Delivered"],m.popular.map(r=>[e(r.network),e(r.plan),e(r.delivered)]))}`:
   '<p role="status">Summary unavailable. Confirm the Owner Control migration is installed.</p>'}
   <h4>Recent transactions</h4>${orders(recent)}<h4>Recent administrative activity</h4>${log(activity)}`;
}

function details({profile:p,owner,lastLogin,support,kora,opay,orders:recent,funds:ledger}){
  const deposits=(rows,key)=>rows===null?"<p>Deposit history unavailable.</p>":table(["Reference","Date (Lagos)","Status","Amount"],
    rows.map(r=>[e(r[key]),e(date(r.created_at)),e(r.status),money(r.amount)]));
  return `<div class="card glass"><h4>${e(p.name)}</h4>
    <p>${e(p.email)} · ${e(p.tier||"Standard")} · ${p.suspended?"Suspended":"Not suspended"}</p>
    <p>Wallet: ${money(p.balance)} · Registered: ${e(date(p.created_at))} · Last sign-in: ${e(date(lastLogin))}</p>
    <p>Support: ${support?`${support.closed?"Resolved":"Open"} · ${support.assigned_to?"Assigned":"Unassigned"} · ${e(date(support.updated_at))}`:"No conversation shown"}</p>
    <div class="row">${support?button("chat","Open support conversation",p.id):""}${p.role==="user"?button("suspend",p.suspended?"Restore account":"Suspend account")+button("pinreset","Reset purchase PIN"):""}</div>
    ${owner?`<form data-control-form="adjust"><h4>Manual wallet adjustment</h4>
      <label>Direction<select name="action"><option value="credit">Credit</option><option value="debit">Debit</option></select></label>
      <label>Amount in NGN<input name="amount" type="number" min="1" max="500000" step=".01" required></label>
      <label>Reason<textarea name="reason" required minlength="8" maxlength="240" rows="2"></textarea></label><button class="pill acc">Review adjustment</button>
      </form>`:"<p class='sub'>Manual wallet adjustments are reserved for the configured owner.</p>"}
    </div><h4>Recent transactions</h4>${orders(recent)}<h4>Recent wallet entries</h4>${funds(ledger)}
    <h4>KoraPay deposits</h4>${deposits(kora,"payment_ref")}<h4>OPay deposits</h4>${deposits(opay,"transfer_ref")}`;
}

function downloadOrders(rows){
  const quote = value => {
    const plain=String(value??"");
    return '"'+(/^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/.test(plain)?"'":"")+plain.replaceAll('"','""')+'"';
  };
  const url=URL.createObjectURL(new Blob([[orderHead,...rows.map(orderEntries)].map(r=>r.map(quote).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
  const link=document.createElement("a");link.href=url;link.download="gigasub-transactions.csv";link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function createControl({api,render,load,active,tab,openSupportCustomer}){
  const pages=new Map();
  let current,previous;
  const create=()=>({offset:0,query:"",filter:"",status:"idle"});
  function select(t){
    if(!pages.has(t))pages.set(t,create());
    return pages.get(t);
  }
  function repaint(t){if(active()&&tab()===t)render()}
  async function fetchPage(t,state,extra={}){
    state.controller?.abort();
    const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),15000);
    const action=extra.action||actions[t];
    state.controller=controller;state.status="loading";state.error="";
    repaint(t);
    try{
      const data=await api("admin",{action,offset:state.offset,by:state.by,query:state.query,filter:state.filter,...extra},controller.signal);
      if(state.controller!==controller)return;
      state.data=data;state.status="ready";
    }catch(error){
      if(state.controller!==controller)return;
      state.error=error.name==="AbortError"?"The request timed out. Try again.":error.message;
      state.status="error";
    }finally{
      clearTimeout(timer);
      if(state.controller===controller){state.controller=null;repaint(t)}
    }
  }
  function enter(t){
    if(current!==t){
      current=t;previous=null;
      const state=select(t);
      state.detail=null;
    }
    return select(t);
  }
  function html(t){
    const state=enter(t);
    if(t==="supplier"&&state.status==="idle")return button("refresh","Check supplier balance");
    if(state.status==="idle"){
      state.status="scheduled";
      queueMicrotask(()=>{if(pages.get(t)===state && active()&&tab()===t)void fetchPage(t,state);else state.status="idle"});
    }
    const selected=state.detail||state;
    const notice=state.notice?`<p role="status">${e(state.notice)}</p>`:"";
    const back=state.detail?`<div class="row">${button("back","Back to list")}</div>`:"";
    if(selected.status!=="ready")return `${back}${state.detail?"":search(t,state)}${selected.status==="error"?
      `<p role="alert">${e(selected.error)}</p>${button("refresh","Try again")}`:'<p role="status">Loading records…</p>'}`;
    const data=selected.data;
    let content="";
    if(selected===state.detail){
      if(data.profile)content=details(data);
      else {
        const r=data.order;
        content=`<div class="card glass"><h4>${e(r.ref)}</h4><p>${e(r.status)} · ${money(r.amount)} · ${e(date(r.created_at))}</p>
          <p>${e(r.profiles?.email??"—")} · ${e(r.target??"—")} · ${e([r.network,r.plan].filter(Boolean).join(" "))}</p>
          <p>Supplier reference: ${e(r.supplier_ref??"Not recorded")}</p>
          ${r.vtu_completed_at?`<p>Supplier completion recorded: ${e(date(r.vtu_completed_at))}</p>`:""}
          ${data.refund?`<p>Refund ${e(data.refund.ref)} · ${e(data.refund.status)} · ${e(date(data.refund.updated_at))}</p>`:""}
          ${data.canCheck?button("check","Check supplier status",r.ref):""}</div>`;
      }
      return back+notice+content;
    }
    if(t==="ov")return overview(data);
    if(t==="supplier"){
      const message=({
        connected:"Supplier wallet reached.", "not-configured":"VTU.ng is not configured.",
        "rate-limited":"The supplier request budget is unavailable. Try again later.", unavailable:"Supplier wallet unavailable."
      })[data.state]||"Status unavailable.";
      return `<div class="card glass"><p role="status">${message} ${data.ms!=null?e(data.ms)+" ms.":""} ${data.http?"HTTP "+e(data.http)+".":""}</p>
        ${data.state==="connected"?`<p>${data.mode==="sandbox"?"Sandbox balance":"Live supplier balance"}: ${money(data.balance)} · Wallet ${e(data.walletStatus)}</p>`:""}
        ${data.low?'<p role="alert">Supplier balance is below the configured threshold.</p>':""}
        ${button("refresh","Check again")}</div>`;
    }
    if(t==="docs"||t==="roles"||t==="health"){
      const filters={roles:["Roles and sessions"],health:["Backups and recovery","Deployment and rollback"]};
      return `${t==="roles"?`<p>Manual adjustments: ${data.owner?"available to this owner account":"unavailable to this account"}. Manage support staff from Live Support.</p>`:""}
        ${data.guides.filter(g=>!filters[t]||filters[t].includes(g[0])).map(([title,body])=>`<article class="card glass"><h4>${e(title)}</h4><p>${e(body)}</p></article>`).join("")}`;
    }
    if(t==="od")content=orders(data.rows);
    if(t==="opay")content="<h4>Wallet ledger</h4>"+funds(data.rows);
    if(t==="logs")content=log(data.rows);
    if(t==="us")content=table(["Customer","Email","Wallet","Status"],data.rows.map(p=>[
      button("customer",e(p.name),p.id),e(p.email),money(p.balance),p.suspended?"Suspended":"Not suspended"
    ]));
    return search(t,state)+notice+content+`<div class="row">${state.offset?button("prev","Previous"):""}
      <span>Page ${state.offset/25+1}</span>${data.more?button("next","Next"):""}
      ${button("refresh","Refresh")}${t==="od"&&data.rows.length?button("csv","Export this page (CSV)"):""}</div>`;
  }
  function open(t,state,request){
    state.detail?.controller?.abort();
    state.detail={...create(),request};
    void fetchPage(t,state.detail,request);
  }
  async function mutation(t,state,request,resultText,el){
    if(state.busy)return;
    state.busy=true;el.disabled=true;
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
    state.write=controller;
    try{
      const result=await api("admin",request,controller.signal);
      if (request.reference && state.adjustment?.reference===request.reference) state.adjustment=null;
      if(!active()||pages.get(t)!==state||tab()!==t)return;
      state.notice=typeof resultText==="function"?resultText(result):resultText;
      await fetchPage(t,state.detail||state,state.detail?.request);
      if (["credit","debit"].includes(request.action)) await load();
    }catch(error){
      if(pages.get(t)!==state||!active())return;
      state.notice=error.name==="AbortError"?"Request timed out. Check the ledger or current status before trying again.":error.message;
      if (el.form && el.form.isConnected) {
        let feedback=el.form.querySelector("[role=alert]");
        if(!feedback){feedback=document.createElement("p");feedback.setAttribute("role","alert");el.form.append(feedback)}
        feedback.textContent=state.notice;
      }else repaint(t);
    }finally{clearTimeout(timer);state.busy=false;el.disabled=false}
  }
  document.addEventListener("submit",event=>{
    const form=event.target;
    if(!active()||!form.dataset.controlForm)return;
    event.preventDefault();
    const t=tab(),state=select(t),data=Object.fromEntries(new FormData(form));
    if(form.dataset.controlForm==="search"){
      state.detail=null;state.offset=0;state.notice="";Object.assign(state,data);void fetchPage(t,state);return;
    }
    const p=state.detail?.data?.profile;
    if(!p||state.busy)return;
    const action=data.action,amount=Number(data.amount),reason=data.reason.trim();
    if(!confirm(`${action==="credit"?"Credit":"Debit"} ${money(amount)} ${action==="credit"?"to":"from"} ${p.email}?\n\nReason: ${reason}`))return;
    const key=JSON.stringify([action,p.id,amount,reason]);
    if(!state.adjustment||state.adjustment.key!==key)state.adjustment={key,reference:crypto.randomUUID()};
    void mutation(t,state,{action,uid:p.id,amount,reason,reference:state.adjustment.reference},
      result=>`Wallet adjustment recorded: ${result.reference}`,event.submitter||form.querySelector("button"));
  });
  document.addEventListener("click",event=>{
    const el=event.target.closest("[data-control]");
    if(!el||!active())return;
    const t=tab(),state=select(t),op=el.dataset.control,v=el.dataset.value;
    if(state.busy)return;
    if(op==="customer"||op==="order"){
      if(state.detail&&op==="order")previous=state.detail;
      state.notice="";
      open(t,state,op==="customer"?{action:"controlCustomer",uid:v}:{action:"controlOrder",ref:v});return;
    }
    if(op==="back"){
      state.detail?.controller?.abort();state.detail=previous||null;previous=null;state.notice="";repaint(t);return;
    }
    if(op==="csv"){downloadOrders(state.data.rows);return}
    if(op==="chat"){openSupportCustomer(v);return}
    if(op==="suspend"||op==="pinreset"){
      const p=state.detail.data.profile;
      const verb=op==="pinreset"?"Reset purchase PIN for":p.suspended?"Restore":"Suspend";
      if(confirm(`${verb} ${p.email}?`))void mutation(t,state,{action:op,uid:p.id,value:!p.suspended},"Customer updated.",el);
      return;
    }
    if(op==="check"){void mutation(t,state,{action:"controlCheckOrder",ref:v},"Status checked. If still pending, do not submit another purchase.",el);return}
    if(op==="prev"||op==="next"){state.offset=Math.max(0,state.offset+(op==="next"?25:-25));state.notice=""}
    void fetchPage(t,state.detail||state,state.detail?.request);
  });
  return {html,filterOrders(email){
    const state=select("od");
    state.controller?.abort();state.detail?.controller?.abort();
    pages.set("od",{...create(),by:"email",query:email||""});
  },reset(){
    for(const s of pages.values()){s.controller?.abort();s.detail?.controller?.abort();s.write?.abort()}
    pages.clear();current=null;previous=null;
  }};
}
