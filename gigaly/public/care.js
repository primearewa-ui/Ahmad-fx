// Loaded only when a support panel is opened. Keep drafts across incoming messages.
export function openDesk({mode,api,sb,presence,load}) {
  const root = $("desk-body"), status = $("desk-status"), staff = S.user.role==="admin";
  const chat = mode==="chat";
  let stopped=false, peer=null, channel, fallback, heartbeat, active=false, fetching=false, queued=false, page=0;
  const call = (op,args={})=>api("me",{action:chat?"support":"refund",op,...args});
  const date = t=>new Date(t).toLocaleString();
  const button = (op,label)=>`<button class="pill glass" type="button" data-op="${op}">${label}</button>`;
  const message = text=>{ if (!stopped) status.textContent=text; };
  let customer="", messages=[], more=false;
  function paintLog(prepend=false) {
    const log=$("desk-log"), height=log.scrollHeight, top=log.scrollTop;
    const bottom=height-log.clientHeight-top<32;
    log.innerHTML=(more?button("older","Earlier messages"):"")+(
      messages.map(m=>`<p class="${m.staff===staff?"mine":""}">${esc(m.body)}<small>${date(m.created_at)}</small></p>`).join("")||"<p>How can we help?</p>");
    if(prepend) log.scrollTop=top+log.scrollHeight-height;
    else if(bottom) log.scrollTop=log.scrollHeight;
  }
  function showChat(data) {
    presence(data);
    if (!$("desk-state")) {
      root.innerHTML=`${staff?'<div class="row" id="staff-controls"></div>':""}
        <div id="desk-state" class="sub"></div><div id="inbox"></div>
        <div id="thread"><div role="log" aria-label="Messages" id="desk-log"></div>
        <form id="desk-compose"><textarea id="desk-text" aria-label="Message" placeholder="Write a message…" rows="1" required maxlength="1200"></textarea>
        <button class="pill acc">Send</button></form></div>`;
    }
    const inbox=staff&&!peer;
    $("thread").hidden=inbox;
    if(staff){
      $("staff-controls").innerHTML=inbox?button("toggle",active?"Go offline":"Go online"):
        button("back","← Inbox")+button(data.closed?"reopen":"close",data.closed?"Reopen":"Resolve");
      const threads=data.threads||[];
      $("inbox").innerHTML=inbox?(threads.map(t=>`<button class="conversation glass" data-op="open" data-peer="${esc(t.user_id)}">
        <b>${esc(t.email)}</b><small>${date(t.updated_at)} · ${t.closed?"Resolved":"Open"}${t.pending?" · "+t.pending+" unread":""}</small></button>`).join("")||"<p>No conversations here.</p>")+
        `<div class="row">${page?button("prev","Previous"):""}${threads.length===25?button("next","Next"):""}</div>`:"";
    }
    $("desk-state").textContent=inbox?(data.online?"Online":"Offline")+" · "+data.count+" unread":
      (staff?customer:data.online?"Online":"Offline")+(data.closed?" · Resolved":"");
    if(inbox)return;
    const latest=data.messages||[];
    if(!messages.length)more=latest.length===60;
    messages=[...new Map([...messages,...latest].map(m=>[m.id,m])).values()];
    paintLog();
  }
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
    const target=peer;
    fetching=true;
    try {
      const data=await call(chat?"read":"list",chat?{peer,page}:{page});
      if (stopped || target!==peer) return;
      message("");
      if (chat) showChat(data); else showRefunds(data);
    } catch(e) {
      message(e.message);
      if (!stopped && !root.children.length) root.innerHTML=button("refresh","Retry");
    } finally {
      fetching=false;
      if (queued) { queued=false; void refresh(); }
    }
  }
  async function availability(on) {
    clearInterval(heartbeat);
    active=on;
    const beat=async()=>{
      try {
        const summary=await call(on?"online":"offline");
        if (!stopped && active===on) {
          presence(summary);
          if(!$("staff-controls"))return;
          if (peer) return;
          $("staff-controls").innerHTML=button("toggle",on?"Go offline":"Go online");
          $("desk-state").textContent=(summary.online?"Online":"Offline")+" · "+summary.count+" unread";
        }
      } catch { message("Presence unavailable. Check your connection."); }
    };
    if (on) heartbeat=setInterval(beat,20000);
    await beat();
  }
  function disconnect() {
    clearInterval(fallback);
    clearInterval(presencePoll);
    if (channel) { const old=channel; channel=null; void sb.removeChannel(old); }
    if (active) void availability(false);
  }
  function connect() {
    if (document.hidden || stopped) return disconnect();
    void refresh();
    if (!chat || staff || channel) return;
    const current=sb.channel("support-"+Date.now());
    channel=current;
    current.on("postgres_changes",{event:"INSERT",schema:"public",table:"support_messages"},refresh)
      .subscribe(state=>{
        if (channel!==current) return;
        clearInterval(fallback);
        if (state==="SUBSCRIBED") void refresh();
        else fallback=setInterval(refresh,15000);
      });
    // Presence expires even when nobody sends a message.
    watchPresence();
  }
  let presencePoll;
  function watchPresence(){
    clearInterval(presencePoll);
    presencePoll=setInterval(async()=>{
      if (stopped||document.hidden) return;
      try {
        const summary=await call("summary");
        if (!stopped) {
          presence(summary);
          const label=$("desk-state");
          if (label && summary.online!==label.textContent.startsWith("Online")) void refresh();
        }
      } catch { if (!stopped) presence(null); }
    },30000);
  }
  root.onsubmit=async e=>{
    e.preventDefault();
    const form=e.target, input=$("desk-text"), value=input.value.trim(), submit=form.querySelector("button");
    if (submit.disabled || value.length<(chat?1:5)) return message("Please add more detail.");
    submit.disabled=true;
    const target=peer;
    try {
      if (chat) {
        const result=await call("send",{peer,content:value});
        if (!stopped && target===peer) {
          if (input.value.trim()===value) input.value="";
          showChat(result);
          message("");
          $("desk-log").scrollTop=$("desk-log").scrollHeight;
        }
      } else {
        await call("request",{source:$("source").value,note:value});
        page=0;
        await refresh();
      }
    } catch(err) { message(err.message); }
    finally { submit.disabled=false; }
  };
  root.onclick=async e=>{
    const btn=e.target.closest("[data-op]");
    if (!btn) return;
    const op=btn.dataset.op;
    if(op==="open"||op==="back"){
      $("desk-alert").textContent="";
      peer=btn.dataset.peer||null;
      customer=btn.querySelector("b")?.textContent||"";
      messages=[]; more=false;
      root.replaceChildren();
      message("Loading…");
      return refresh();
    }
    if(op==="older"){
      btn.disabled=true;
      const target=peer;
      try {
        const result=await call("older",{peer,before:messages[0].id});
        if(stopped||target!==peer)return;
        const previous=result.messages||[];
        more=previous.length===60;
        messages=previous.concat(messages);
        paintLog(true);
      }catch(err){message(err.message);btn.disabled=false}
      return;
    }
    if (op==="toggle") return availability(!active);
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
      if(chat){
        const target=peer, data=await call(op,{peer});
        if(!stopped && target===peer)showChat(data);
        return;
      }
      await call(op,{peer,ref,note});
      await refresh();
      if (!chat && !stopped) await load();
    } catch(err) { message(err.message); }
    finally { btn.disabled=false; }
  };
  function visible() {
    if (document.hidden) disconnect();
    else if (chat) connect();
  }
  document.addEventListener("visibilitychange",visible);
  window.addEventListener("pagehide",disconnect);
  connect();
  return {refresh:chat?refresh:null,stop(){
    stopped=true;
    document.removeEventListener("visibilitychange",visible);
    window.removeEventListener("pagehide",disconnect);
    clearInterval(presencePoll);
    disconnect();
    root.onclick=root.onsubmit=null;
  }};
}
