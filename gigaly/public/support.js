// Loaded only on the dedicated support routes.
const date = time=>new Date(time).toLocaleString();
const btn = (action,label,extra="")=>`<button type="button" class="pill glass" data-chat="${action}" ${extra}>${label}</button>`;
const photoInput = 'type="file" accept="image/jpeg,image/png,image/webp"';
const face = (name,path)=>path
  ? `<img class="agent-face" data-image="${esc(path)}" alt="">`
  : `<span class="agent-face" aria-hidden="true">${esc(name.charAt(0))}</span>`;
const identity = (name,image)=>`<b class="agent-line">${face(name,image)} ${esc(name)} 🎙️</b>`;

async function compress(file,avatar){
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5242880)
    throw Error("Choose a JPEG, PNG or WebP up to 5 MB.");
  const bitmap=await createImageBitmap(file);
  const scale=Math.min(1,(avatar?512:1600)/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement("canvas"), ctx=canvas.getContext("2d");
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));
  canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  ctx.fillStyle="white";
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  bitmap.close();
  const result=canvas.toDataURL("image/jpeg",.84);
  if(result.length>1398100)throw Error("Photo is too large. Crop it and retry.");
  return result;
}

export function openSupport({root,api,sb,presence,availabilityButton,route,upload,onCustomerOrders}){
  const admin=S.user.role==="admin", desk=admin||route==="inbox";
  let peer, stopped=false, channel, timer, debounce, generation=0, busy=false, reading=false, queued=false;
  let page=0, filter="all", version, messages=[], more=false, draft, roster=[], customer="";
  root.innerHTML=`<div class="support-shell glass">
    <div class="support-heading"><h2>${desk?"Support inbox":"Live support"}</h2>
      ${!admin&&desk?'<a href="#support">My chat</a>':!admin&&S.user.agent?'<a href="#inbox">Agent inbox</a>':""}
    </div>
    <div id="chat-body"></div><div class="sub" role="status" id="chat-status"></div>
    <progress hidden aria-label="Uploading photo"></progress>
    <div id="chat-retry" hidden>${btn("refresh","Refresh")}</div></div>`;
  const body=root.querySelector("#chat-body"), status=root.querySelector("#chat-status");
  const retry=root.querySelector("#chat-retry"), progress=root.querySelector("progress");
  const urls=new Map();
  function clearImages(){
    observer.disconnect();
    for(const url of urls.values())void url.then(value=>{if(value)URL.revokeObjectURL(value)});
    urls.clear();
  }
  const observer=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(!isIntersecting)continue;
      observer.unobserve(target);
      const path=target.dataset.image;
      if(!urls.has(path)){
        const task=sb.storage.from("gigasub-support").download(path)
          .then(({data})=>data?URL.createObjectURL(data):null).catch(()=>null);
        urls.set(path,task);
      }
      void urls.get(path).then(url=>{
        if(!target.isConnected)return;
        if(!url){urls.delete(path);target.alt="Photo unavailable";retry.hidden=false;return}
        target.src=url;
        if(target.parentElement.matches("a"))target.parentElement.href=url;
      });
    }
  },{rootMargin:"100px"});
  function pictures(){
    body.querySelectorAll("img[data-image]:not([src])").forEach(el=>observer.observe(el));
  }
  async function call(op,args={}){
    const abort=new AbortController(), timeout=setTimeout(()=>abort.abort(),30000);
    try{
      const payload={action:"support",op,desk,peer,...args};
      const result=args.photo?await upload(payload,progress):await api("me",payload,abort.signal);
      if(!result || !Object.keys(result).length)throw Error("Response missing. Check the conversation before retrying.");
      return result;
    }finally{clearTimeout(timeout)}
  }
  function error(e){
    if(stopped)return;
    if(e.status===403){body.replaceChildren();messages=[];clearImages()}
    status.textContent=e.name==="AbortError"?"Connection timed out. Refresh and retry.":e.message;
    retry.hidden=false;
  }
  function paintLog(older=false){
    const log=$("desk-log"), height=log.scrollHeight, top=log.scrollTop;
    const bottom=height-log.clientHeight-top<50;
    log.innerHTML=(more?btn("older","Earlier messages"):"")+messages.map(m=>
      `<p class="${m.staff===desk?"mine":""}">${m.welcome?"<b>GigaSub · Automatic message</b><br>":
        m.staff?identity(m.agent_name||"GigaSub Support",m.avatar):""}${esc(m.body)}${m.photo?
        `<a target="_blank" rel="noopener"><img class="attachment" alt="Support photo" data-image="${esc(m.photo)}"></a>`:""}<small>${date(m.created_at)}</small></p>`
    ).join("");
    if(older)log.scrollTop=top+log.scrollHeight-height;
    else if(bottom)log.scrollTop=log.scrollHeight;
    pictures();
  }
  function conversation(data){
    if(version!=null && data.version<version)return;
    if(!$("desk-log")){
      body.innerHTML=`<div id="desk-state"></div>
        <div id="desk-log" role="log" aria-label="Messages"></div>
        ${desk?`<div id="quick-replies" class="row">${btn("quick-ref","Ask for transaction reference")}${btn("quick-update","Say we’re checking")}</div>`:""}
        <form id="desk-compose">
          <label class="clip glass" title="Attach photo">${ico("plus",20)}<input ${photoInput} aria-label="Attach photo"></label>
          <textarea id="chat-text" aria-label="Message" placeholder="Write a message…" rows="1" maxlength="1200"></textarea>
          <button class="pill acc">Send</button>
        </form><div id="photo-name" class="sub"></div>`;
    }
    version=data.version;
    const joined=data.joined?identity(data.joined,data.avatar):"";
    $("desk-state").innerHTML=`<div class="support-heading">
      ${desk?`<strong>${esc(customer)}</strong>${btn(data.closed?"reopen":"close",data.closed?"Reopen":"Resolve")}${admin&&data.email?btn("orders","Customer transactions"):""}`:
        '<span>Support · <span id="availability"></span></span>'}
      ${joined}</div>${data.closed?"Resolved"+(desk?"":" · Send a message to reopen"):
      joined?"Agent joined":data.online?"Connecting · Waiting for an agent":"Waiting · Support is offline. You can still send messages."}`;
    $("desk-compose").hidden=desk&&data.closed;
    if(desk)$("quick-replies").hidden=data.closed;
    const latest=data.messages||[];
    // After a long disconnection keep "Earlier messages" contiguous with the newest page.
    if(messages.length&&latest.length===60&&latest[0].id>messages.at(-1).id)messages=[];
    if(!messages.length)more=latest.length===60;
    if(!messages.length||messages.at(-1)?.id!==latest.at(-1)?.id){
      messages=[...new Map([...messages,...latest].map(m=>[m.id,m])).values()].sort((a,b)=>a.id-b.id);
      paintLog();
    }else pictures();
    presence(data);
  }
  function inbox(data){
    if(!$("queue")){
      body.innerHTML=`<div class="support-heading">${admin?availabilityButton():""}<strong id="chat-count"></strong></div>
        <details id="team"><summary>${admin?"Manage support agents":"My agent profile"}</summary>
          ${admin?`<form class="agent-card" id="promote">
            <label>Registered email<input name="email" type="email" required></label>
            <label>Agent name<input name="label" required minlength="2" maxlength="40" placeholder="Agent 1"></label>
            <button class="pill acc">Promote to Support Agent</button></form>`:""}
          <div id="agents"></div></details>
        <div class="row" id="filters"></div><div id="queue"></div>`;
      roster=[];
    }
    presence(data);
    $("chat-count").textContent=data.count+" unread";
    const members=data.roster||[];
    if(JSON.stringify(roster)!==JSON.stringify(members)){
      roster=members;
      $("agents").innerHTML=members.map(a=>`<form class="agent-card" data-member="${a.user_id}" data-version="${a.revision}">
        ${identity(a.display_name,a.avatar)}
        ${admin?`<label>Display name<input name="label" required minlength="2" maxlength="40" value="${esc(a.display_name)}"></label>
          <label>Availability<select name="available"><option value="no">Offline</option>
          <option value="yes" ${a.available?"selected":""}>Available</option></select></label>
          <div class="row"><button class="pill acc">Save</button>${btn("remove","Remove agent")}</div>`:
          `<span>${a.available?"Available":"Offline"}</span>`}
        <label>Update profile photo<input ${photoInput}></label></form>`).join("");
    }
    $("filters").innerHTML=["all","waiting","active","resolved"].map(f=>
      btn("filter",f[0].toUpperCase()+f.slice(1),`data-value="${f}" aria-pressed="${filter===f}" ${filter===f?"disabled":""}`)).join("");
    const editing=$("queue").contains(document.activeElement)&&document.activeElement.tagName==="SELECT";
    if(editing)return;
    $("queue").innerHTML=(data.threads||[]).map(t=>{
      const assigned=members.find(a=>a.user_id===t.assigned_to);
      const options=members.filter(a=>(a.available&&a.user_id!==t.user_id)||a===assigned).map(a=>
        `<option value="${a.user_id}" ${a===assigned?"selected":""} ${!a.available?"disabled":""}>${esc(a.display_name)}${a.available?"":" · Offline"}</option>`).join("");
      return `<div class="agent-card" data-peer="${t.user_id}" data-version="${t.revision}">
        <button class="conversation glass" data-chat="open"><b>${esc(t.email)}</b>
        <span>${t.closed?"Resolved":t.joined_name?"Active":"Waiting"} · ${esc(assigned?.display_name||t.joined_name||"Unassigned")}${t.pending?" · "+t.pending+" unread":""}</span>
        <small>${date(t.updated_at)}</small></button>
        ${admin&&!t.closed?`<form class="row"><select name="member" aria-label="Assign agent" style="flex:1">
          <option value="">Unassigned</option>${options}</select><button class="pill glass">Assign</button></form>`:""}</div>`;
    }).join("")||"<p>No conversations here yet.</p>";
    $("queue").insertAdjacentHTML("beforeend",`<div class="row">${page?btn("prev","Previous"):""}${data.threads?.length===25?btn("next","Next"):""}</div>`);
    pictures();
  }
  async function refresh(){
    if(stopped||document.hidden)return;
    if(reading||busy){queued=true;return}
    const current=generation,requestedPage=page,requestedFilter=filter;
    reading=true;
    try{
      const data=await call("read",{filter,page});
      if(stopped||current!==generation||requestedPage!==page||requestedFilter!==filter)return;
      if(!busy&&retry.hidden)status.textContent="";
      if(peer&&data.email)customer=data.email;
      if(desk&&!peer)inbox(data);else conversation(data);
    }catch(e){if(current===generation)error(e)}
    finally{
      reading=false;
      if(queued){queued=false;void refresh()}
    }
  }
  function navigate(){
    const next=desk?history.state?.conversation||null:null;
    if(peer===next)return;
    retry.hidden=true;
    generation++;
    peer=next;
    customer=desk&&peer?"Customer":"";
    messages=[];more=false;version=null;draft=null;
    clearImages();
    body.replaceChildren();
    status.textContent="Loading…";
    void refresh();
  }
  async function submit(op,params={},file,form){
    if(busy)return;
    busy=true;
    const current=generation;
    retry.hidden=true;
    const controls=[...body.querySelectorAll("input:not(:disabled),textarea,button:not(:disabled),select")];
    controls.forEach(el=>el.disabled=true);
    try{
      if(file){
        progress.removeAttribute("value");
        progress.hidden=false;
        status.textContent="Preparing photo…";
        params.photo=await compress(file,op==="avatar");
        if(current!==generation||stopped)return;
      }
      status.textContent=file?"Uploading photo…":op==="send"?"Sending…":"Updating…";
      const data=await call(op,params);
      if(current!==generation||stopped)return;
      status.textContent="";
      if(op==="send"){
        form.reset();
        $("photo-name").textContent="";
        draft=null;
        conversation(data);
        $("desk-log").scrollTop=$("desk-log").scrollHeight;
      }else if(op==="older"){
        const previous=data.messages||[];
        more=previous.length===60;
        messages=previous.concat(messages);
        paintLog(true);
      }else{
        if(op==="promote")form.reset();
        queued=true;
      }
    }catch(e){if(current===generation)error(e)}
    finally{
      controls.forEach(el=>el.disabled=false);
      progress.hidden=true;
      busy=false;
      if(queued){queued=false;void refresh()}
    }
  }
  root.onsubmit=e=>{
    e.preventDefault();
    const form=e.target, values=Object.fromEntries(new FormData(form));
    if(form.id==="desk-compose"){
      const content=$("chat-text").value.trim(), file=form.querySelector("input").files[0];
      if(!content&&!file)return error(Error("Write a message or add a photo."));
      if(!draft||draft.content!==content||draft.file!==file)draft={content,file,key:crypto.randomUUID()};
      return submit("send",{content,request:draft.key,revision:version},file,form);
    }
    if(form.id==="promote")return submit("promote",values,null,form);
    if(form.dataset.member)return submit("edit",{member:form.dataset.member,revision:+form.dataset.version,
      label:values.label,available:values.available==="yes"});
    const row=form.closest("[data-peer]");
    if (!Object.hasOwn(values,"member"))
      return error(Error("Choose an available agent or Unassigned."));
    return submit("assign",{peer:row.dataset.peer,member:values.member||null,revision:+row.dataset.version});
  };
  root.onchange=e=>{
    const file=e.target.files?.[0];
    if(!file)return;
    const form=e.target.form;
    if(form.id==="desk-compose")$("photo-name").innerHTML=esc(file.name)+" "+btn("clear","Remove");
    else {
      e.target.value=""; // Allow choosing the same photo after an upload fails.
      void submit("avatar",{member:form.dataset.member,revision:+form.dataset.version},file);
    }
  };
  root.onclick=e=>{
    const button=e.target.closest("[data-chat]");
    if(!button||busy)return;
    const op=button.dataset.chat;
    if(op==="open"){
      history.pushState({gigasub:true,conversation:button.closest("[data-peer]").dataset.peer},"");
      navigate();
      customer=button.querySelector("b").textContent;
      scrollTo(0,0);
      return;
    }
    if(op==="orders"&&admin&&peer){onCustomerOrders?.(customer);return}
    if(op==="quick-ref"||op==="quick-update"){
      const input=$("chat-text");
      if(!desk||!input||$("desk-compose").hidden)return;
      if(!input.value)input.value=op==="quick-ref"?"Please share the GigaSub transaction reference so I can check this for you.":"I’m checking the details and will update you here.";
      input.focus();
      return;
    }
    if(op==="clear"){
      $("desk-compose").querySelector("input").value="";
      $("photo-name").textContent="";
      return;
    }
    if(op==="older")return submit(op,{before:messages[0].id});
    if(op==="remove"){
      const form=button.closest("form");
      if(confirm("Remove this agent and release their conversations?"))
        void submit(op,{member:form.dataset.member,revision:+form.dataset.version});
      return;
    }
    if(op==="close"||op==="reopen")return submit(op,{revision:version});
    if(op==="filter"){filter=button.dataset.value;page=0}
    if(op==="next")page++;
    if(op==="prev")page=Math.max(0,page-1);
    retry.hidden=true;
    void refresh();
  };
  function disconnect(){
    clearInterval(timer);clearTimeout(debounce);
    const old=channel;channel=null;
    if(old)void sb.removeChannel(old);
  }
  function connect(){
    if(stopped||document.hidden)return disconnect();
    if(channel)return;
    const current=sb.channel("support-page-"+crypto.randomUUID());
    channel=current;
    const changed=()=>{
      if(current!==channel)return;
      clearTimeout(debounce);
      debounce=setTimeout(refresh,120);
    };
    current.on("postgres_changes",{event:"INSERT",schema:"public",table:"support_messages"},({new:msg})=>{
      if(current!==channel)return;
      if(desk&&!msg.staff&&msg.user_id!==peer){
        toast("New customer message");
        if(admin&&!V.pushDevice&&window.Notification?.permission==="granted")
          void navigator.serviceWorker?.ready.then(r=>r.showNotification("GIGASUB support",{body:"New customer message",data:"support",tag:"support"})).catch(()=>{});
      }
      changed();
    }).on("postgres_changes",{event:"UPDATE",schema:"public",table:"support_threads"},changed);
    if(desk)current.on("postgres_changes",{event:"*",schema:"public",table:"support_agents"},changed);
    timer=setInterval(refresh,15000);
    current.subscribe(state=>{
      if(channel!==current)return;
      clearInterval(timer);
      if(state==="SUBSCRIBED")changed();
      else timer=setInterval(refresh,15000);
    });
  }
  function resume(){connect();void refresh()}
  document.addEventListener("visibilitychange",resume);
  window.addEventListener("pagehide",disconnect);
  window.addEventListener("pageshow",resume);
  window.addEventListener("online",resume);
  navigate();
  connect();
  return {navigate,refresh,stop(){
    stopped=true;disconnect();clearImages();
    document.removeEventListener("visibilitychange",resume);
    window.removeEventListener("pagehide",disconnect);
    window.removeEventListener("pageshow",resume);
    window.removeEventListener("online",resume);
    root.onclick=root.onsubmit=root.onchange=null;
    root.replaceChildren();
  }};
}
