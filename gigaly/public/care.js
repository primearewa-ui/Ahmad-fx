// Refund Centre dialog. Live support is loaded separately.
export function openDesk({api,load}) {
  const root=$("desk-body"), status=$("desk-status"), staff=S.user.role==="admin";
  let stopped=false, fetching=false, queued=false, page=0;
  const call=(op,args={})=>api("me",{action:"refund",op,...args});
  const date=t=>new Date(t).toLocaleString();
  const button=(op,label)=>`<button class="pill glass" type="button" data-op="${op}">${label}</button>`;
  const message=text=>{if(!stopped)status.textContent=text};
  const showRefunds = ({rows})=>{
    const orders=S.orders.map(o=>[o.id,o.plan,o.amt,o.st]);
    const payments=(S.korapay?.history||[]).map(p=>[p.payment_ref,"KoraPay",p.amount,p.status]);
    const options=[...payments,...orders.reverse()].map(([id,label,amt,state])=>
      `<option value="${esc(id)}">${esc(label)} · ₦${+amt} · ${esc(state)} · ${esc(id)}</option>`).join("");
    root.innerHTML=`<a href="#refund-policy" onclick="this.closest('dialog').close()">Refund Policy</a>
      ${staff?"":`<form><label for="source">Transaction</label><select required id="source">
        <option value="">Choose a purchase or payment</option>${options}</select>
        <label for="desk-text">What went wrong?</label><textarea required minlength="5" maxlength="800" id="desk-text"></textarea>
        <button class="pill acc">Submit request</button></form>`}
      <h3>${staff?"Review requests":"Your requests"}</h3>${button("refresh","Refresh")}
      ${rows.map(r=>{
        const o=r.original||{}, pending=["pending","approved"].includes(r.status);
        return `<section class="note" data-case="${esc(r.ref)}"><b>₦${+r.amount} · ${esc(r.status)}</b>
          <p>${esc(o.plan||r.kind||"Transaction")} · ${esc(o.status||"Unknown")} · ${esc(r.source_ref)}</p>
          <small>${date(r.created_at)} · ${esc(r.ref)}</small>
          ${staff?`<p>${esc(r.profiles.email)} · ${esc([o.network,o.target,o.supplier_ref].filter(Boolean).join(" "))} · ${date(o.created_at)}</p>`:""}
          <p>${esc(r.reason)}</p>
          <details><summary>Resolution history</summary>${r.refund_events.sort((a,b)=>a.created_at.localeCompare(b.created_at)).map(e=>`<p>${date(e.created_at)} · ${esc(e.status)} · ${esc(e.detail||"Received")}</p>`).join("")}</details>
          ${r.decision?`<p>${esc(r.decision)}</p>`:""}
          ${staff&&pending?`<div class="row">${button("check","Check provider")}
            ${r.processing?"":button("reject","Reject")+
              (["failed","delivered","SUCCESSFUL"].includes(o.status)?
              (r.status==="approved"?button("process",r.kind==="payment"?"Reverse via KoraPay":"Refund wallet"):button("approve","Approve")):"")}</div>`:""}</section>`;
      }).join("")||"<p>No cases here.</p>"}
      <div class="row">${page?button("prev","Previous"):""}${rows.length===25?button("next","Next"):""}</div>`;
  };
  async function refresh() {
    if (stopped || document.hidden) return;
    if (fetching) { queued=true; return; }
    fetching=true;
    try {
      const data=await call("list",{page});
      if(stopped)return;
      message("");
      showRefunds(data);
    }catch(e){
      message(e.message);
      if(!stopped&&!root.children.length)root.innerHTML=button("refresh","Retry");
    }finally{
      fetching=false;
      if(queued){queued=false;void refresh()}
    }
  }
  root.onsubmit=async e=>{
    e.preventDefault();
    const submit=e.target.querySelector("button"), value=$("desk-text").value.trim();
    if(submit.disabled||value.length<5)return message("Please add more detail.");
    submit.disabled=true;
    try {
      await call("request",{source:$("source").value,note:value});
      page=0;
      await refresh();
    }catch(err){message(err.message)}
    finally{submit.disabled=false}
  };
  root.onclick=async e=>{
    const btn=e.target.closest("[data-op]");
    if(!btn)return;
    const op=btn.dataset.op;
    if (op==="next") page++;
    if (op==="prev") page--;
    if (["next","prev","refresh"].includes(op)) return refresh();
    const ref=btn.closest("[data-case]")?.dataset.case;
    let note;
    if (["approve","reject","process"].includes(op)) {
      note=prompt("Confirm "+btn.textContent+". Give a reason (5–300 characters). Only approve confirmed errors or duplicate charges.");
      if (!note || note.trim().length<5 || note.length>300) return;
    }
    btn.disabled=true;
    try {
      await call(op,{ref,note});
      await refresh();
      if (!stopped) await load();
    } catch(err) { message(err.message); }
    finally { btn.disabled=false; }
  };
  void refresh();
  return {stop(){stopped=true;root.onclick=root.onsubmit=null}};
}
