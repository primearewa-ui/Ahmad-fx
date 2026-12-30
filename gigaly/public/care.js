// Loaded only when a support panel is opened. Keep drafts across incoming messages.
export function openDesk({mode,api,sb,presence,load}) {
  const root = $("desk-body"), status = $("desk-status"), staff = S.user.role==="admin";
  const chat = mode==="chat";
  let stopped=false, peer=null, channel, fallback, heartbeat, active=false, fetching=false, queued=false, page=0;
  const call = (op,args={})=>api("me",{action:chat?"support":"refund",op,...args});
  const date = t=>new Date(t).toLocaleString();
  const button = (op,label)=>`<button class="pill glass" type="button" data-op="${op}">${label}</button>`;
  const message = text=>{ if (!stopped) status.textContent=text; };
  const showChat = data=>{
    presence(data);
    if (!$("desk-log")) {
      root.innerHTML=`${staff?'<div id="staff-controls"></div><label for="peer">Conversations</label><select id="peer"></select>':""}
        <div id="desk-state" class="sub"></div><div role="log" aria-label="Messages" id="desk-log"></div>
        <form id="desk-compose"><label for="desk-text">Message · never send a PIN or password</label>
        <textarea id="desk-text" rows="2" required maxlength="1200"></textarea>
        <div class="row"><button class="pill acc">Send</button>${staff?button("close","Resolve"):""}</div></form>
        ${button("refresh","Refresh")}`;
    }
    if (staff) {
      $("staff-controls").innerHTML=button("toggle",active?"Go offline":"Go online");
      const threads=data.threads||[];
      $("peer").innerHTML='<option value="">'+(threads.length?"Choose a customer":"No conversations yet")+'</option>'+
        threads.map(t=>`<option value="${esc(t.user_id)}" ${t.user_id===peer?"selected":""}>${t.unread?"● New · ":""}${esc(t.email)} · ${t.closed?"Resolved":"Open"}</option>`).join("");
      $("desk-compose").hidden=!peer;
    }
    $("desk-state").textContent=(data.online?"Online":"Offline · leave a message or use WhatsApp")+
      (peer||!staff ? (data.closed?" · Resolved. Sending reopens this chat.":" · Open"):"");
    const log=$("desk-log"), bottom=log.scrollHeight-log.clientHeight-log.scrollTop<32;
    log.innerHTML=(data.messages||[]).map(m=>`<p class="${m.staff?"reply":""}"><small>${m.staff?"Support":"Customer"} · ${date(m.created_at)}</small>${esc(m.body)}</p>`).join("")||"<p>No messages yet.</p>";
    if (bottom) log.scrollTop=log.scrollHeight;
  };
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
      const data=await call(chat?"read":"list",chat?{peer}:{page});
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
          $("staff-controls").innerHTML=button("toggle",on?"Go offline":"Go online");
          $("desk-state").textContent=summary.online?"Online":"Offline";
        }
      } catch { message("Presence unavailable. Check your connection."); }
    };
    if (on) heartbeat=setInterval(beat,20000);
    await beat();
  }
  function disconnect() {
    clearInterval(fallback);
    if (channel) { const old=channel; channel=null; void sb.removeChannel(old); }
    if (active) { presence(null); void availability(false); }
  }
  function connect() {
    if (document.hidden || stopped) return disconnect();
    void refresh();
    if (!chat || channel) return;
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
    if (!staff) watchPresence();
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
  root.onchange=e=>{
    if (e.target.id!=="peer") return;
    peer=e.target.value||null;
    $("desk-text").value="";
    $("desk-log").replaceChildren();
    $("desk-compose").hidden=true;
    void refresh();
  };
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
  return ()=>{
    stopped=true;
    document.removeEventListener("visibilitychange",visible);
    window.removeEventListener("pagehide",disconnect);
    clearInterval(presencePoll);
    disconnect();
    root.onclick=root.onchange=root.onsubmit=null;
  };
}
