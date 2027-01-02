// Connects the storefront (index.html) to the real backend. Runs after the page script.
try { const q = new URLSearchParams(location.search).get("ref"); if (q) localStorage.setItem("gigaly-ref", q.slice(0, 12)); } catch (e) {}
(async () => {
  let cfg, sb, callbackSession = null;
  const accountMessage = document.getElementById("account-wait-message");
  const accountRetry = document.getElementById("account-wait-retry");
  const accountSignout = document.getElementById("account-wait-signout");
  function pendingAccount(message, retry, signout) {
    document.body.classList.remove("auth-loading");
    document.body.classList.add("account-pending");
    accountMessage.textContent = message;
    accountRetry.hidden = !retry;
    accountRetry.onclick = retry || null;
    accountSignout.hidden = !signout;
    accountSignout.onclick = signout || null;
  }
  const pendingError = (retry, signout) => pendingAccount("We couldn't load your account. Check your connection and try again.", retry, signout);
  const signOutFromPending = async () => {
    accountSignout.disabled = true;
    try {
      const {error} = await sb.auth.signOut({scope:"local"});
      if (error) throw error;
    } catch {
      accountMessage.textContent = "Could not sign out. Check your connection and try again.";
    } finally { accountSignout.disabled = false; }
  };
  const query=new URLSearchParams(location.search);
  const google=query.get("google");
  const fragment=new URLSearchParams(location.hash.slice(1));
  const oauthError=query.get("error") || fragment.get("error");
  const site="https://ahmad-fx-seven.vercel.app";
  // Use the same Supabase storage key, with PKCE only on the Google round trip.
  // Keep email verification and recovery links on their original flow.
  async function googleFlow(){
    const origin=location.origin;
    const fail=reason=>location.replace("/?signin="+reason+"#login");
    try {
      if(oauthError)return fail(oauthError==="access_denied"?"cancelled":"failed");
      if(google==="start"){
        const settings=await fetch(cfg.url+"/auth/v1/settings",{headers:{apikey:cfg.anon}});
        if(!settings.ok) return fail("failed");
        if(!(await settings.json()).external?.google)return fail("disabled");
        if(origin!==site)return fail("domain");
        const {data,error}=await sb.auth.signInWithOAuth({
          provider:"google",options:{redirectTo:site+"/?google=return",skipBrowserRedirect:true}
        });
        if(error||!data.url||new URL(data.url).origin!==new URL(cfg.url).origin)return fail("failed");
        location.replace(data.url);
        return;
      }
      const code=query.get("code");
      if(origin!==site||google!=="return"||!code)return fail("redirect");
      const {data,error}=await sb.auth.exchangeCodeForSession(code);
      if(error||!data.session)return fail("redirect");
      callbackSession = data.session;
      try { sessionStorage.removeItem("google-started"); } catch {}
      history.replaceState({gigasub:true},"","/#buy");
    }catch{return fail("failed")}
  }
  try {
    const configController = new AbortController();
    const configTimeout = setTimeout(() => configController.abort(), 15000);
    try {
      const r = await fetch("/api/config", {signal:configController.signal});
      if (!r.ok) throw new Error("Could not load site settings.");
      cfg = await r.json();
    } finally { clearTimeout(configTimeout); }
    if(google||oauthError||query.has("code")){
      history.replaceState(null,"","/");
      sb=supabase.createClient(cfg.url,cfg.anon,{auth:{flowType:"pkce",detectSessionInUrl:false}});
      if (google === "start" || oauthError || google !== "return" || !query.has("code")) {
        await googleFlow();
        return;
      }
      const wait = setTimeout(() => pendingAccount(
        "Sign-in is taking longer than expected. You can try again.",
        () => location.replace("/?signin=redirect#login")), 15000);
      await googleFlow();
      clearTimeout(wait);
      if (!callbackSession) return;
      pendingAccount("Loading your account…");
    } else {
      sb = supabase.createClient(cfg.url, cfg.anon);
    }
    // A browser Back from Google's consent page may restore this page from cache.
    const interrupted=()=>{
      try{
        if(google || !sessionStorage.getItem("google-started"))return;
        sessionStorage.removeItem("google-started");
      }catch{return}
      if(!query.has("signin") && location.hash!=="#buy" && !S.user){
        say("Google sign-in was interrupted. Try again or use email.");
        render();
      }
    };
    window.addEventListener("pageshow",interrupted);
    interrupted();
    if(query.has("signin")){
      const reasons={
        cancelled:"Google sign-in was cancelled. Try again or use email.",
        disabled:"Google sign-in is not enabled yet. Please use email.",
        domain:"Open GIGASUB on its production website to continue with Google.",
        redirect:"Google sign-in could not finish. Try again in the same browser.",
        failed:"Google sign-in failed. Please try again or use email."
      };
      const key=query.get("signin");
      say(Object.hasOwn(reasons,key)?reasons[key]:reasons.failed);
      history.replaceState(null,"","/#login");
    }
  } catch (e) {
    pendingError(() => location.reload());
    // Do not fall through to the static storefront's demo sign-in or payments.
    document.addEventListener("click",event=>{
      if(!event.target.closest("[data-act]"))return;
      event.stopImmediatePropagation();
      event.preventDefault();
      toast("Reconnect and refresh to continue.");
    },true);
    toast("Could not connect to GIGASUB. Check your connection and refresh.");
    return;
  }
  const registration = "serviceWorker" in navigator
    ? navigator.serviceWorker.register("/service-worker.js").catch(() => { console.warn("App install support unavailable."); return null; })
    : Promise.resolve(null);
  V.pushKey = cfg.pushPublicKey;
  V.pushInstalled = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  V.pushSupported = "PushManager" in window && "Notification" in window && "serviceWorker" in navigator;
  const pushRegistration = async () => {
    const registered = await registration;
    if (!registered?.pushManager) throw new Error("This device cannot use phone notifications here.");
    if (!registered.active) throw new Error("GIGASUB is finishing setup. Reopen the app and try again.");
    return registered;
  };
  if (V.pushSupported) void pushRegistration().then(async r => {
    V.pushDevice = Boolean(await r.pushManager.getSubscription());
    if (V.r === "settings" || V.r==="admin" || V.ph === "set") render();
  }).catch(() => {});
  const notificationId = new URLSearchParams(location.search).get("notification");
  if (notificationId && location.hash === "#notification") {
    fetch("/api/config?notification=" + encodeURIComponent(notificationId)).then(async r => {
      if (!r.ok) throw new Error();
      V.pushDetail = await r.json();
    }).catch(() => { V.pushDetailStatus = "Could not open this notification."; }).finally(render);
  }
  let installPrompt = null;
  window.addEventListener("beforeinstallprompt", e => {
    e.preventDefault();
    installPrompt = e;
  });
  window.addEventListener("appinstalled", () => { installPrompt = null; toast("GIGASUB was installed."); });
  let token = null, busy = false;
  const api = async (p, b, signal) => {
    const r = await fetch("/api/" + p, { method: b ? "POST" : "GET", signal,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: b ? JSON.stringify(b) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || "Something went wrong. Please try again."); e.status = r.status; e.code = j.code; throw e; }
    return j;
  };
  const load = async () => {
    const requestToken = token;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try { const j = await api("state", undefined, controller.signal); if (requestToken !== token) return;
      if (requestToken && !j.user) throw new Error("Account profile unavailable");
      presence(j.chat); S.koraWebhook = j.koraWebhook; S.koraIssue = j.koraIssue; S.user = j.user; if(S.user)S.user.agent=!!j.chat?.agent; S.ahmad = j.ahmad; S.ahmadProvider = j.ahmadProvider; S.orders = j.orders; S.users = j.users; S.funds = j.funds; S.sched = j.sched || []; S.opay = j.opay || null; S.vtuAdmin = j.vtuAdmin || null; S.korapay = j.korapay || null; S.rm = j.rm !== false;
      const selected = S.plans[V.net]?.[V.pi]?.[0], selectedCode = S.plans[V.net]?.[V.pi]?.[5];
      S.plans = Object.assign({}, S.plans, j.plans);
      if (j.cfg?.vtuCatalogue && V.svc === "data") V.pi = Math.max(0,S.plans[V.net].findIndex(p=>selectedCode ? p[5]===selectedCode : p[0]===selected)); S.notices = j.notices; S.cfg = Object.assign({}, S.cfg, j.cfg); }
    catch (e) { if (requestToken === token) {
      if (requestToken && document.body.classList.contains("account-pending")) pendingError(() => { pendingAccount("Loading your account…"); void load(); }, signOutFromPending);
      else {
        say("Could not refresh your account. Check your connection and try again.");
        toast("Could not refresh your account. Check your connection and try again.");
        render();
        watchInbox();
      }
    }
      return;
    } finally { clearTimeout(timeout); }
    if (requestToken !== token) return;
    document.body.classList.remove("auth-loading", "account-pending");
    render();
    watchInbox();
  };
  const fail = e => { say(e.message); render(); };
  const g = i => ($(i) ? $(i).value.trim() : "");
  const fx = c => { V.fx = Date.now(); V.cl = c || 0; setTimeout(() => { V.fx = 0; V.cl = 0; render(); }, 1100); buzz(); };
  const cfgIn = () => ({ wa: g("cwa").replace(/\D/g, "") || S.cfg.wa, dev: g("cdev").replace(/\D/g, "") || S.cfg.dev,
    bonus: g("cbonus").replace(/\D/g, "") || S.cfg.bonus, ptv: g("cptv").replace(/\D/g, "") || S.cfg.ptv, rdisc: g("crd").replace(/\D/g, "") || S.cfg.rdisc, rfee: g("crf").replace(/\D/g, "") || S.cfg.rfee, off: JSON.stringify(S.cfg.off) });

  // ---- Buying with a PIN (checked on the server) ----
  const doBuy = async pin => {
    const pg = { data: V.net, exam: "Exam pins", tv: "Cable TV" }[V.svc], o = { svc: V.svc, net: V.net, pi: V.pi, plan: pg ? S.plans[pg][V.pi]?.[0] : undefined, phone: V.phone, tgt: V.tgt, amt: V.amt, disco: V.disco, kind: V.kind };
    if (pg && !o.plan) throw new Error("Choose an available bundle.");
    if (V.svc === "data") { o.quote = S.plans[pg][V.pi][1]; o.variation_code = S.plans[pg][V.pi][5]; }
    const j = await api("purchase", { ...o, pin });
    if (j.status && j.status !== "delivered") {
      V.pn = null; V.done = null; say(j.out, j.status === "pending"); toast(j.out); await load(); return;
    }
    V.last = { ...o, label: j.out.split(". Order")[0] }; V.pn = null; V.done = j.out; say(""); fx(0);
    if (j.points > 0) toast("+" + j.points + " points earned");
    await load();
  };
  const doBulk = async pin => {
    const { L } = bkTotal(), pl = bkPlan();
    if (!pl.g && !pl.plan) throw new Error("Choose an available bundle.");
    const j = await api("me", { action: "bulk", pin, svc: pl.g ? "airtime" : "data", net: V.net, pi: V.pi, plan: pl.g ? undefined : pl.plan, variation_code: pl.g ? undefined : S.plans[V.net][V.pi]?.[5], amt: V.ba, numbers: L });
    V.pn = null; V.bkres = j.results.map(r => [r.phone, r.status === "pending" ? "Processing" : r.ok ? "Sent" : r.msg]); fx(0); await load();
  };
  const doRcard = async pin => { const j = await api("purchase", { svc: "rcard", net: V.net, den: V.rcd || 100, qty: V.rcq || 5, pin }); V.pn = null; V.rcres = j.ref; fx(0); await load(); };
  window.pkey = d => { const p = V.pn; if (!p || p.busy || p.buf.length >= 4) return; p.buf += d;
    if (p.buf.length === 4) setTimeout(() => { if (V.pn === p) { window.pinDone(); render(); } }, 170); };
  window.pinDone = async () => {
    const p = V.pn, b = p.buf; p.buf = ""; p.busy = true;
    const showProcessing = p.flow === "pay" && (p.step === "enter" || (p.step === "confirm" && b === p.first));
    if (showProcessing) { V.processing = true; render(); }
    try {
      if (p.step === "enter") {
        if (p.flow === "pay") await (p.act === "bulk" ? doBulk(b) : p.act === "rcard" ? doRcard(b) : doBuy(b));
        else if (p.flow === "sched") { await api("me", { action: "schedAdd", pin: b, days: V.sd, order: V.last }); V.pn = null; toast("Auto-buy is on"); await load(); }
        else { p.pin = b; p.step = "new"; p.msg = ""; }
      } else if (p.step === "new") { p.first = b; p.step = "confirm"; p.msg = ""; }
      else if (b !== p.first) { p.step = "new"; p.msg = "PINs did not match. Try again."; }
      else { await api("me", { action: "pinSet", pin: b, current: p.pin || "" }); await load();
        if (p.flow === "pay") await (p.act === "bulk" ? doBulk(b) : p.act === "rcard" ? doRcard(b) : doBuy(b)); else { V.pn = null; toast("PIN saved"); } }
    } catch (e) {
      if (e.code === "pin") { p.msg = e.message; p.step = me() && me().pin ? "enter" : "new"; p.pin = ""; }
      else { V.pn = null; say(e.message); toast(e.message); }
    }
    V.processing = false; p.busy = false; render();
  };

  // ---- Rewards (the server decides everything) ----
  window.claim = async () => { try { const j = await api("me", { action: "claim" }); await load(); fx(j.reward); } catch (e) { toast(e.message); } };
  window.redeem = async () => { try { const j = await api("me", { action: "redeem" }); await load(); fx(0); toast("₦" + j.naira + " added to your wallet"); } catch (e) { toast(e.message); } };
  window.mission = async id => { try { const j = await api("me", { action: "mission", id }); await load(); fx(j.reward); } catch (e) { toast(e.message); } };

  SCR.auto = () => { if (!S.user) return needLogin("Auto-buy"); const l = S.sched || [];
    return `<h3>Auto-buy</h3><p class="sub">Orders that repeat by themselves. Keep enough money in your wallet. After any purchase, tap Repeat weekly or monthly.</p>${l.length ? l.map(s =>
      `<div class="note"><b>${esc(s.label)}</b><br><small>Every ${s.days} days · next ${esc(s.next)}${s.last ? " · last: " + esc(s.last) : ""}</small><div class="row" style="margin:6px 0 0"><button class="pill glass" data-act="scdel" data-v="${s.id}">Stop</button></div></div>`).join("") : "<p class='sub'>No auto-buys yet.</p>"}`; };

  const pushKeyBytes = key => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  const readPushPhoto = file => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read the photo."));
    reader.readAsDataURL(file);
  });
  let pushSending = false;
  const sendNotification = async test => {
    if (pushSending) return;
    const status = $("push-progress"), title = g("push-title"), body = g("push-body"), file = $("push-photo")?.files[0];
    if (!status) return;
    if (!title || !body) { status.textContent = "Enter a title and a message."; return; }
    if (file && (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 1048576)) {
      status.textContent = "Choose a JPG, PNG or WebP photo up to 1 MB."; return;
    }
    if (!test && !window.confirm("Send this phone notification to all subscribers?")) return;
    pushSending = true;
    const totals = { accepted: 0, expired: 0, failed: 0 };
    const summary = () => `${totals.accepted} accepted by push services · ${totals.expired} expired · ${totals.failed} failed`;
    const show = message => {
      V.pushProgress = message;
      const el = $("push-progress"); if (el) el.textContent = message;
    };
    let attempted = false;
    try {
      const endpoint = test ? (await (await pushRegistration()).pushManager.getSubscription())?.endpoint : undefined;
      if (test && !endpoint) throw new Error("Turn on notifications for this device in Settings first.");
      const photo = file ? await readPushPhoto(file) : undefined;
      show("Sending… Keep this page open.");
      attempted = true;
      let result = await api("admin", { action: "pushStart", title, body, photo, test, endpoint });
      for (;;) {
        for (const k of Object.keys(totals)) totals[k] += result[k];
        if (!result.next) break;
        show(summary() + " · Sending…");
        result = await api("admin", { action: "pushContinue", ...result.next });
      }
      show(summary());
      if (!test && totals.accepted > 0 && $("push-progress") === status) {
        $("push-title").value = ""; $("push-body").value = ""; $("push-photo").value = "";
      }
    } catch (e) {
      show((attempted ? "Send stopped. " : "") + e.message + (attempted ? " Confirmed so far: " + summary() + "." : ""));
    } finally { pushSending = false; }
  };
  const checkKoraPay = async reference => {
    try {
      const result = await api("topup", { provider: "korapay", action: "check", reference });
      await load();
      toast(result.state === "SUCCESSFUL" ? "Payment confirmed. See your receipt in Wallet."
        : result.state === "PENDING" ? "Payment pending. Check again later without paying again." : "Payment status: " + result.state);
    } catch (e) { toast(e.message); }
  };
  const chat = {turns:[], draft:"", busy:false, status:""};
  const ahmadLinks = new Map([["data","Buy data"],["airtime","Buy airtime"],["wallet","Open Wallet"],["activity","View Activity"]]);
  const chatLinks = links => Array.isArray(links) ? links.filter(id=>ahmadLinks.has(id)) : [];
  PAGES.ask = gated(() => {
    if (!S.ahmad?.chat) return MT("Ask Ahmad", '<p>Chat is currently unavailable.</p>');
    return MT("Ask Ahmad", `<p>Ask a general question or get help finding something in GIGASUB.
      ${S.ahmad.buy ? '<a href="#ahmad">Buy with Agent</a>' : ""}</p>
      <p class="sub">${S.ahmadProvider === "gemini" ? "Google may use free-tier content to improve its products. " : ""}Leave out PINs, passwords and personal details. Check important answers.</p>
      <div class="ahmad-thread" aria-label="Conversation">${chat.turns.map(turn=>`<div class="note ahmad-turn"><b>${turn.role==="user"?"You":"Ahmad"}</b><p>${esc(turn.content)}</p>${turn.links?.length ? `<div class="row">${turn.links.map(id=>`<a class="pill acc" href="#${id}">${ahmadLinks.get(id)}</a>`).join("")}</div>` : ""}</div>`).join("")}</div>
      <label for="ask-ahmad">Your question</label>
      <textarea id="ask-ahmad" maxlength="1000" rows="3" ${chat.busy?"readonly":""} placeholder="What would you like to know?">${esc(chat.draft)}</textarea>
      <div class="row"><button class="pill acc" data-act="askAhmad" ${chat.busy?"disabled":""}>Send</button>
      ${chat.turns.length ? `<button class="pill glass" data-act="clearAhmad" ${chat.busy?"disabled":""}>New chat</button>` : ""}</div>
      <p class="sub" role="status">${esc(chat.status)}</p>`);
  });
  const ahmadPlans = r => r.bundleType ? [] : (S.plans[r.network] || []).map((plan, i) => ({plan, i})).filter(({plan}) => {
    if (!r.size) return true;
    const m = String(plan[0]).match(/(\d+(?:\.\d+)?)\s*(gb|mb)\b/i);
    if (!m) return false;
    const mb = Number(m[1]) * (m[2].toUpperCase() === "GB" ? 1024 : 1);
    return Math.abs(mb - r.size.value * (r.size.unit === "GB" ? 1024 : 1)) < 0.01;
  });
  const openAhmadData = (r, index) => {
    V.svc = "data"; V.net = r.network; V.pi = index; V.dataType = "standard"; V.phone = r.phone; V.done = null;
    go("data");
  };
  PAGES.ahmad = gated(() => {
    if (!S.ahmad?.buy) return MT("Buy with Agent · Ahmad", '<p>This purchase pilot is available in the admin sandbox. You can still use Buy data or Buy airtime.</p>');
    const r = V.ahmadResult;
    const choices = r?.service === "data" ? ahmadPlans(r) : [];
    return MT("Buy with Agent · Ahmad", `<p>Tell Ahmad what you want to buy. For example: “Buy 2GB MTN for 08012345678”.
      <a href="#ask">Ask a general question</a></p>
      <p class="sub">Sandbox test for the admin. Never type your PIN or password here.</p>
      <label for="ahmad-message">Your request</label><textarea id="ahmad-message" maxlength="300" rows="3" placeholder="Buy 2GB MTN for 080...">${esc(V.ahmadMessage || "")}</textarea>
      <div class="row"><button class="pill acc" data-act="ahmadAsk" ${V.ahmadBusy ? "disabled" : ""}>Ask Ahmad</button></div>
      <p role="status" class="sub">${esc(V.ahmadStatus || "")}</p>
      ${r ? `<div class="note"><b>${esc(r.network)} · ${r.service === "data" ? "Data" : "Airtime"}</b><br>
        <small>Recipient: ${esc(r.phone || "Enter on the next screen")}</small>
        ${r.service === "airtime" ? `<p>Amount: ${N(r.amount)}</p><button class="pill acc" data-act="ahmadAirtime">Review airtime</button>` :
        choices.length ? `<p>Choose a current bundle to review its price.</p>${choices.map(({plan,i})=>`<button class="pill glass" data-act="ahmadPlan" data-v="${i}">${esc(plan[0])} · ${N(plan[1])} · ${esc(plan[2]||"")}</button> `).join("")}` :
        `<p>${r.bundleType ? `${esc(r.bundleType)} bundles aren’t configured in GIGASUB yet.`
          : (S.plans[r.network] || []).length && r.size ? `No ${esc(r.size.value)} ${esc(r.size.unit)} bundle is listed for ${esc(r.network)} right now.`
          : `No ${esc(r.network)} bundles are currently listed.`}</p>
        <button class="pill glass" data-act="ahmadBrowseData">Browse standard ${esc(r.network)} plans</button>`}</div>` : ""}`);
  });
  const ahmadHome = PAGES.buy;
  PAGES.buy = () => ahmadHome().replace('<h3 class="sech">Services</h3>', `${S.ahmad?.chat || S.ahmad?.buy ? `<div class="row">${S.ahmad.chat?'<a class="pill acc" href="#ask">Ask Ahmad</a>':""}${S.ahmad.buy?'<a class="pill glass" href="#ahmad">Buy with Agent</a>':""}</div>` : ""}<h3 class="sech">Services</h3>`);
  const H = {
    async askAhmad() {
      if (!S.ahmad?.chat) return;
      chat.draft = $("ask-ahmad")?.value.trim() || "";
      if (!chat.draft) { chat.status = "Enter a question first."; render(); return; }
      const requestToken = token, question = {role:"user", content:chat.draft};
      chat.busy = true; chat.status = "Ahmad is preparing an answer…"; render();
      try {
        const messages = [...chat.turns.slice(-4),question].map(({role,content})=>({role,content}));
        const {answer,links} = await api("me", {action:"ahmadChat", messages});
        if (requestToken !== token) return;
        chat.turns = [...chat.turns,question,{role:"assistant",content:answer,links:chatLinks(links)}].slice(-10);
        chat.draft = ""; chat.status = "Answer ready.";
      } catch (e) { if (requestToken === token) chat.status = e.message; }
      finally { if (requestToken === token) { chat.busy = false; render(); } }
    },
    clearAhmad() { Object.assign(chat,{turns:[],draft:"",status:""}); render(); },
    async ahmadAsk() {
      V.ahmadMessage = $("ahmad-message")?.value.trim() || "";
      V.ahmadResult = null; V.ahmadBusy = true; V.ahmadStatus = "Ahmad is checking your request…"; render();
      const requestToken = token;
      try {
        const result = await api("me", { action:"ahmad", message:V.ahmadMessage });
        if (requestToken !== token) return;
        V.ahmadResult = result;
        V.ahmadStatus = result.service === "data" && !ahmadPlans(result).length ? "" : "Request understood. Review the details before paying.";
      } catch (e) { if (requestToken === token) V.ahmadStatus = e.message; }
      finally { if (requestToken === token) { V.ahmadBusy = false; render(); } }
    },
    ahmadPlan(v) {
      const r = V.ahmadResult, index = Number(v);
      if (!r || r.service !== "data" || !ahmadPlans(r).some(x=>x.i===index)) return;
      openAhmadData(r, index);
    },
    ahmadBrowseData() {
      const r = V.ahmadResult;
      if (r?.service === "data") openAhmadData(r, 0);
    },
    ahmadAirtime() {
      const r = V.ahmadResult;
      if (!r || r.service !== "airtime") return;
      V.svc = "airtime"; V.net = r.network; V.amt = r.amount; V.phone = r.phone; V.done = null;
      go("airtime");
    },
    korapayTestReview(_, button) {
      const card = button.closest("[data-korapay]");
      const amount = card.querySelector("input").value.trim();
      if (!/^\d{1,6}(\.\d{1,2})?$/.test(amount) || Number(amount) < 100 || Number(amount) > 500000)
        return toast("Enter ₦100 to ₦500,000 with up to two decimal places.");
      const summary = card.querySelector("[data-korapay-summary]");
      summary.querySelector("strong").textContent = depositMoney(amount);
      const confirm = summary.querySelector("button");
      confirm.dataset.v = amount;
      summary.hidden = false;
      confirm.focus();
    },
    async korapayStart(reviewed, button) {
      const amount = button.closest("[data-korapay]").querySelector("input").value.trim();
      const summary = button.closest("[data-korapay-summary]");
      if (summary && amount !== reviewed) {
        summary.hidden = true;
        return toast("Review your test amount again.");
      }
      button.disabled = true;
      try {
        const result = await api("topup", { provider: "korapay", action: summary ? "test" : "start", amount });
        location.assign(result.url);
      } catch (e) { await load(); toast(e.message); }
      finally { button.disabled = false; }
    },
    korapayCheck: checkKoraPay,
    async profileSave() {
      const name = g("profile-name");
      if (name.length < 2 || name.length > 60) return toast("Enter a name between 2 and 60 characters.");
      await api("me", { action: "profileUpdate", name });
      toast("Your name was updated.");
      await load();
    },
    async install() {
      V.open = "";
      render();
      if (installPrompt) {
        await installPrompt.prompt();
        const { outcome } = await installPrompt.userChoice;
        installPrompt = null;
        if (outcome === "accepted") toast("GIGASUB is installing.");
        else toast("You can install GIGASUB later from your browser menu.");
      } else if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
        toast("Tap Share, then choose Add to Home Screen.");
      } else {
        toast("Open your browser menu and choose Install app or Add to Home screen.");
      }
    },
    opayAmount(v, button) {
      if (V.opayStep === "transfer") { V.opayStep = ""; render(); return; }
      const raw = button.closest("[data-opay-form]").querySelector("[name=amount]").value.trim();
      const amount = Number(raw);
      if (!/^\d{1,6}(\.\d{1,2})?$/.test(raw) || amount < 100 || amount > 500000) return toast("Enter an amount from ₦100 to ₦500,000.");
      V.opayAmount = raw;
      V.opayStep = "transfer";
      render();
    },
    async opaySubmit(v, button) {
      const form = button.closest("[data-opay-form]");
      try {
        await api("opay", { action: "submit", amount: V.opayAmount, reference: form.querySelector("[name=reference]").value });
        V.opayStep = "";
        V.opayAmount = "";
        toast("Deposit submitted for review.");
        await load();
      } catch (e) { toast(e.message); }
    },
    async opayReview(v, button) {
      const [id, decision] = v.split("|");
      const ref = button.closest("tr").querySelector("[name=verifiedRef]").value;
      if (decision === "approved" && !ref.trim()) return toast("Enter the reference from your OPay records.");
      const text = decision === "approved" ? "Have you confirmed the exact amount and transaction reference in your OPay account? This credits the customer’s wallet." : "Reject this deposit request?";
      if (!window.confirm(text)) return;
      try {
        await api("opay", { action: "review", id, decision, reference: ref });
        toast(decision === "approved" ? "Deposit approved and wallet credited." : "Deposit rejected.");
        await load();
      } catch (e) { toast(e.message); }
    },
    async opayRefresh() { await load(); },
    google() {
      try{sessionStorage.setItem("google-started","1")}catch{return fail({message:"Allow browser storage to continue with Google."})}
      location.assign("/?google=start");
    },
    async auth() {
      const em = g("em").toLowerCase(), pw = $("pw").value, nm = g("nm");
      if (!/^\S+@\S+\.\S+$/.test(em)) return fail({ message: "Enter a valid email address." });
      if (pw.length < 6) return fail({ message: "Use a password with at least 6 characters." });
      if (V.mode === "signup") {
        if (!nm) return fail({ message: "Enter your name." });
        const { data, error } = await sb.auth.signUp({ email: em, password: pw, options: { data: { name: nm, ref: localStorage.getItem("gigaly-ref") || "" } } });
        if (error) return fail(error);
        if (!data.session) { say("Check your email to confirm your account, then log in.", 1); return render(); }
      } else {
        const { error } = await sb.auth.signInWithPassword({ email: em, password: pw });
        if (error) return fail({ message: "Wrong email or password." });
      }
      say(""); // The session callback opens the dashboard after loading the profile.
    },
    async forgot() {
      const em = g("em").toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(em)) return fail({ message: "Type your email above first, then tap Forgot password." });
      const { error } = await sb.auth.resetPasswordForEmail(em, { redirectTo: location.origin });
      if (error) return fail(error); say("If that email has an account, a reset link is on its way.", 1); render();
    },
    async logout() { const {error}=await sb.auth.signOut(); if(error)throw error; },
    async pay() { const r = pay(true); if (r === 2) pinOpen("pay"); render(); },
    async fund(v) { V.ta = v; V.ts = ""; V.ph = "wal"; render(); },
    async tpay(v) {
      V.ts = "proc"; V.tm = v; render();
      try { const j = await api("topup", { amount: +V.ta, method: v }); location.href = j.url; }
      catch (e) { V.ts = "pick"; V.pm = e.message; render(); }
    },
    async genkey() { const j = await api("key", {}); me().key = j.key; V.show = true; render(); },
    async post() { const t = g("nt"), m = g("nm2"); if (!t || !m) return fail({ message: "Add a title and a message." });
      await api("admin", { action: "post", t, m }); say("Announcement posted. Users see it in their phone.", 1); await load(); },
    async delnote(v) { await api("admin", { action: "delnote", id: +v }); say(""); await load(); },
    async availability(){
      if(!availability||S.user?.role!=="admin"||saving)return;
      saving=true;
      displayAvailability();
      try {
        const result=await api("me",{action:"support",op:"availability",online:!availability.online,revision:availability.revision});
        presence(result);
        toast("Support is "+statusText());
      } catch(error){
        toast(error.message);
        presence(await api("me",{action:"support",op:"summary"}));
      } finally { saving=false;displayAvailability(); }
    },
    async deskNotify() {
      if(S.user?.role!=="admin")return;
      await Notification.requestPermission();
      render();
    },
    async pushOn() {
      if ((!V.pushInstalled && S.user?.role!=="admin") || !V.pushSupported || !V.pushKey || !S.user) return;
      if (await Notification.requestPermission() !== "granted") { render(); return; }
      const r = await pushRegistration(), applicationServerKey = pushKeyBytes(V.pushKey);
      let existing = await r.pushManager.getSubscription();
      const savedKey = existing?.options.applicationServerKey;
      if (existing && savedKey && new Uint8Array(savedKey).join() !== applicationServerKey.join()) {
        await existing.unsubscribe(); existing = null;
      }
      const sub = existing || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      try { await api("me", { action: "pushOn", subscription: sub.toJSON() }); }
      catch (e) { if (!existing) await sub.unsubscribe(); throw e; }
      V.pushDevice = true; render(); toast("Phone notifications are on.");
    },
    async pushOff() {
      const sub = await (await pushRegistration()).pushManager.getSubscription();
      if (sub && !await sub.unsubscribe()) throw new Error("Could not turn off phone notifications. Try again.");
      if (sub && S.user) await api("me", { action: "pushOff", endpoint: sub.endpoint }).catch(() => {});
      V.pushDevice = false; render(); toast("Phone notifications are off.");
    },
    pushTest() { void sendNotification(true); },
    pushBroadcast() { void sendNotification(false); },
    async savecfg() { await api("admin", { action: "cfg", cfg: cfgIn() }); say("Settings saved.", 1); await load(); },
    async pause(v) { const c = cfgIn(); c.off = JSON.stringify(Object.assign({}, S.cfg.off, { [v]: !S.cfg.off[v] })); await api("admin", { action: "cfg", cfg: c }); say(""); await load(); },
    async aladd() { const pl = S.plans[V.net][V.pi], pr = +V.alp || 0; if (!pl) return toast("Choose an available bundle.");
      if (!(pr > 0 && pr < pl[1])) { say("Enter a price lower than today\u2019s \u20a6" + pl[1].toLocaleString("en-NG") + "."); return render(); }
      await api("me", { action: "alertAdd", grp: V.net, plan: pl[0], price: pr }); V.alp = ""; say("Alert set.", 1); await load(); },
    async aldel(v) { await api("me", { action: "alertDel", id: me().al[+v].id }); await load(); },
    async rmail() { const on = S.rm === false; await api("me", { action: "prefs", email_receipts: on }); toast(on ? "Email receipts on" : "Email receipts off"); await load(); },
    async addplan() { const grp = $("npg").value, name = g("npn"), price = Math.round(+g("npp")), validity = g("npv") || "30 days", code = g("npc");
      if (!name || !(price > 0)) { V.cm = "Enter a plan name and a price."; return render(); }
      await api("admin", { action: "addplan", grp, name, price, validity, code }); V.cm = "Plan added."; await load(); },
    async upgrade() { await api("me", { action: "upgrade" }); fx(0); toast("Welcome, reseller. Your prices are lower now"); await load(); },
    async dva() { await api("me", { action: "dva" }); await load(); },
    async copy(v) { try { await navigator.clipboard.writeText(v); toast("Copied"); } catch (e) { toast(v); } },
    async vtuSync() {
      const result = await api("admin",{action:"vtuSync"});
      V.vtuSyncResult = Object.entries(result.groups).map(([n,r]) => n + ": " + (r.ok ? r.count + " plans, " + r.added + " new, " + r.changed + " changed, " + r.unavailable + " unavailable" : "sync failed")).join(" · ");
      await load();
    },
    async vtuSave(v) {
      const i = Number(v), p = S.vtuAdmin?.plans[i]; if (!p) throw new Error("Plan is unavailable.");
      const checked = k => Boolean($("vtu-"+k+i)?.checked);
      await api("admin",{action:"vtuPlan",network:p.network,code:p.variation_code,markupType:g("vtu-type"+i),markup:g("vtu-mark"+i),manual:g("vtu-manual"+i),
        feePercentage:g("vtu-feep"+i),feeFixed:g("vtu-feef"+i),otherExpense:g("vtu-other"+i),active:checked("active"),bestValue:checked("best"),
        popular:checked("popular"),recommended:checked("recommended"),featured:checked("featured")});
      V.vtuSyncResult = "Plan settings saved."; await load();
    },
    async benadd() { const n = g("bn"), p = g("bp").replace(/\D/g, "");
      if (!n || !/^0[789][01]\d{8}$/.test(p)) { V.bm = "Enter a name and a valid 11-digit number."; return render(); }
      V.bm = ""; await api("me", { action: "contactAdd", name: n, phone: p }); toast("Contact saved"); await load(); },
    async bendel(v) { await api("me", { action: "contactDel", id: me().ben[+v].id }); await load(); },
    async sched(v) { if (!V.last) return toast("Buy something first, then repeat it."); V.sd = +v; pinOpen("sched"); render(); },
    async scdel(v) { await api("me", { action: "schedDel", id: +v }); await load(); }
  };
  // Capture phase: these actions go to the server instead of the demo handlers.
  document.addEventListener("click", async e => {
    const b = e.target.closest("[data-act]"); if (!b || !H[b.dataset.act]) return;
    e.stopImmediatePropagation(); e.preventDefault(); if (busy) return; busy = true;
    try { await H[b.dataset.act](b.dataset.v, b); } catch (er) {
      if (["pushOn", "pushOff"].includes(b.dataset.act)) toast(er.message);
      else fail(er);
    } finally { busy = false; }
  }, true);
  document.addEventListener("change", async e => {
    const d = e.target.dataset && e.target.dataset.price; if (!d) return; e.stopImmediatePropagation();
    const [grp, i] = d.split("|");
    try { await api("admin", { action: "price", grp, plan: S.plans[grp][+i][0], price: +e.target.value }); await load(); } catch (er) { fail(er); }
  }, true);

  document.addEventListener("change", async e => {
    const d = e.target.dataset && e.target.dataset.code; if (!d) return; e.stopImmediatePropagation();
    const [grp, i] = d.split("|");
    try { await api("admin", { action: "code", grp, plan: S.plans[grp][+i][0], code: e.target.value.trim() }); toast("Code saved"); } catch (er) { fail(er); }
  }, true);
  window.syncPlans = () => {}; // the server already sends the right prices for each customer
  const korapayCard = prefix => {
    if (!S.korapay) return S.user?.role==="admin" && S.koraIssue
      ? `<div class="note" style="overflow-wrap:anywhere"><b>KoraPay · Admin only</b><p>${esc(S.koraIssue)}</p></div>` : "";
    const { temporaryTest, unavailable, history } = S.korapay;
    return `<section class="note deposit-method" data-korapay>
      <h3><i>${ico("wallet",18)}</i> ${temporaryTest ? "KoraPay · TEMPORARY TEST CHECKOUT" : "KoraPay"}</h3>
      ${temporaryTest ? '<p>For testing only. Your wallet will not be credited. Enter your amount again on KoraPay’s page.</p>' :
        '<p>Use secure checkout. Your balance updates after verification.</p>'}
      ${temporaryTest || !unavailable ? `<label for="${prefix}korapay">${temporaryTest?"Test amount":"Amount"} (₦100 to ₦500,000)</label>
      <input id="${prefix}korapay" inputmode="decimal" maxlength="9" autocomplete="off" placeholder="2000">
      <div class="row"><button class="pill acc" data-act="${temporaryTest?"korapayTestReview":"korapayStart"}">${temporaryTest?"Review test amount":"Open KoraPay checkout"}</button></div>` : ""}
      ${temporaryTest ? `<div class="note" data-korapay-summary hidden>
        <p>Test amount entered: <strong></strong></p>
        <p>This amount is not sent to KoraPay. Enter it again on the test checkout. No GigaSub deposit will be created.</p>
        <button class="pill acc" data-act="korapayStart">Continue to KoraPay test checkout</button>
      </div>` : ""}
      ${unavailable ? '<p class="sub">KoraPay payment history is unavailable.</p>' : ""}
      ${history.map(p => `<div class="note" style="overflow-wrap:anywhere">
        <b>${esc(depositMoney(p.amount))} · ${esc(p.status)}</b><br>
        <small>${esc(new Date(p.created_at).toLocaleString())} · ${esc(p.payment_ref)}</small>
        ${["PENDING","FAILED"].includes(p.status) ? `<p>Already paid? Check here before starting another payment.</p>
        <button class="pill glass" data-act="korapayCheck" data-v="${esc(p.payment_ref)}">Check payment status</button>` : ""}
        ${p.credited_at && ["SUCCESSFUL", "REVERSED"].includes(p.status) ? `<button class="pill glass" data-act="receipt" data-v="${esc(p.payment_ref)}">Wallet credit receipt</button>` : ""}
        ${p.status === "REVERSED" && p.credited_at ? '<p>Payment reversed after credit. Contact support for review.</p>' : ""}
      </div>`).join("")}</section>`;
  };
  const dvaCard = () => { if (!S.user || !me() || !S.cfg.paystack) return ""; const d = me().dva;
    return `<div class="note deposit-method"><h3><i>${ico("wallet",18)}</i> Bank transfer</h3>
      ${d ? `<p>Transfer to your dedicated account. Your wallet is credited automatically after the transfer is received.</p><p style="margin:10px 0 0"><b>${esc(d.bank)}</b><br><code>${esc(d.number)}</code><br><small>${esc(d.name)}</small></p><div class="row" style="margin:8px 0 0"><button class="pill glass" data-act="copy" data-v="${esc(d.number)}">Copy account number</button></div>` : `<p>Get a personal account number for automatic wallet funding.</p><div class="row" style="margin:8px 0 0"><button class="pill acc" data-act="dva">Get my account number</button></div>`}</div>`; };
  const depositDate = d => new Date(d).toLocaleString("en-NG", { timeZone: "Africa/Lagos" });
  const depositMoney = n => Number(n).toLocaleString("en-NG", { style: "currency", currency: "NGN" });
  const opayCard = prefix => {
    const { account, history = [] } = S.opay || {};
    if (!account && !history.length) return S.cfg.paystack || S.korapay ? "" : '<p class="sub">Wallet funding is currently unavailable.</p>';
    return `<div class="note deposit-method" data-opay-form><h3><i>${ico("phone",18)}</i> OPay transfer</h3>
      ${account ? V.opayStep === "transfer" ? `<p>Send <b>${esc(depositMoney(V.opayAmount))}</b> to this OPay account. Your wallet is credited after we verify the transfer.</p><p style="margin:10px 0 0"><b>${esc(account.name)}</b><br><code>${esc(account.number)}</code></p><div class="row"><button class="pill glass" data-act="copy" data-v="${esc(account.number)}">Copy account number</button><button class="pill glass" data-act="opayAmount">Change amount</button></div>
      <label for="${prefix}opay-ref">Your OPay transaction reference</label><input id="${prefix}opay-ref" name="reference" autocomplete="off" maxlength="100">
      <p class="sub">After sending the transfer, enter its reference and submit it for admin verification.</p><div class="row"><button class="pill acc" data-act="opaySubmit">Payment sent — submit for review</button></div>` : `<p>Enter the amount you want to send. We’ll show the OPay account before you transfer.</p><label for="${prefix}opay-amount">Amount to send (₦100 to ₦500,000)</label><input id="${prefix}opay-amount" name="amount" inputmode="decimal" autocomplete="off" maxlength="9" value="${esc(V.opayAmount || "")}"><div class="row"><button class="pill acc" data-act="opayAmount">Continue to account details</button></div>` : ""}
      ${history.length ? `<h3>Recent OPay deposits</h3>${history.map(d => `<p><b>${depositMoney(d.amount)}</b> · ${esc({pending:"Pending review",approved:"Approved",rejected:"Rejected"}[d.status])}<br><small>${esc(d.transfer_ref)} · ${esc(depositDate(d.created_at))}</small></p>`).join("")}<button class="pill glass" data-act="opayRefresh">Refresh status</button>` : ""}</div>`;
  };
  const adminPage = PAGES.admin;
  PAGES.admin = () => {
    const h = adminPage();
    const { queue = [], queueError } = S.opay || {};
    const slot = (content) => h.replace("<!--control-tail-->", () => content + "<!--control-tail-->");
    if (S.user?.role === "admin" && !S.user.suspended && ["pr","supplier","reports"].includes(V.at)) {
      const info = S.vtuAdmin, report = info?.report;
      const val = x => x == null ? "" : esc(String(x));
      const metric = (title,r) => `<div class="note"><b>${title}</b><br><small>Completed ${r.completed} · Processing ${r.pending} · Failed/refunded ${r.failed}</small><br>
        Revenue ${N(r.revenue)} · Supplier cost ${N(r.supplier_cost)} · Gross ${N(r.gross_profit_known)} · Estimated net ${N(r.net_profit_known)}<br>
        <small>Missing actual costs: ${r.unknown_cost}; missing fee estimates: ${r.unknown_expense}</small></div>`;
      const sync = (info?.sync || []).map(x => `${esc(x.network)}: ${esc(new Date(x.completed_at).toLocaleString())} (${x.plan_count} plans; ${x.added_count} new, ${x.changed_count} changed, ${x.unavailable_count} unavailable)`).join(" · ");
      const plans = (V.at==="pr"?info?.plans||[]:[]).map((p,i) => `<details class="note"><summary><b>${esc(p.network)} ${esc(p.name)}</b> · ${N(p.price)} ${p.available ? "" : " · unavailable from supplier"}${p.active ? "" : " · disabled"}</summary>
        <p class="sub">Supplier code: ${esc(p.variation_code)} · Cost: ${N(p.supplier_cost)} · Validity: ${esc(p.validity || "not supplied")}</p>
        <label for="vtu-type${i}">Markup method</label><select id="vtu-type${i}"><option value="fixed" ${p.markup_type === "fixed" ? "selected" : ""}>Fixed amount (₦)</option><option value="percentage" ${p.markup_type === "percentage" ? "selected" : ""}>Percentage</option></select>
        <label for="vtu-mark${i}">Markup</label><input id="vtu-mark${i}" type="number" min="0" step="0.01" value="${val(p.markup_value)}">
        <label for="vtu-manual${i}">Manual selling price (leave blank for markup)</label><input id="vtu-manual${i}" type="number" min="0.01" step="0.01" value="${val(p.manual_price)}">
        <label for="vtu-feep${i}">Estimated fee percentage</label><input id="vtu-feep${i}" type="number" min="0" max="100" step="0.01" value="${val(p.fee_percentage)}">
        <label for="vtu-feef${i}">Estimated fixed fee (₦)</label><input id="vtu-feef${i}" type="number" min="0" step="0.01" value="${val(p.fee_fixed)}">
        <label for="vtu-other${i}">Other estimated expense (₦)</label><input id="vtu-other${i}" type="number" min="0" step="0.01" value="${val(p.other_expense)}">
        ${[["active","Enabled",p.active],["best","Best value",p.best_value],["popular","Popular",p.popular],["recommended","Recommended",p.recommended],["featured","Featured",p.featured]].map(([k,label,on])=>`<label><input id="vtu-${k}${i}" type="checkbox" ${on ? "checked" : ""}> ${label}</label>`).join("")}
        <button class="pill acc" data-act="vtuSave" data-v="${i}">Save plan</button></details>`).join("");
      const networkTotals = (report?.networks || []).map(n => `<tr><td>${esc(n.network)}</td><td>${n.completed}</td><td>${N(n.revenue)}</td><td>${N(n.supplier_cost)}</td><td>${N(n.gross_profit_known)}</td><td>${N(n.net_profit_known)}</td><td>${n.unknown_cost} / ${n.unknown_expense}</td></tr>`).join("");
      const bundles = (report?.bundles || []).map(b => `<tr><td>${esc(b.network)} ${esc(b.plan)}</td><td>${b.completed}</td><td>${N(b.revenue)}</td><td>${N(b.supplier_cost)}</td><td>${N(b.gross_profit_known)}</td><td>${N(b.net_profit_known)}</td><td>${b.unknown_cost} / ${b.unknown_expense}</td></tr>`).join("");
      if (V.at==="supplier") return slot(`<h3>Catalogue connection</h3>${info?.syncError ? "<p>Catalogue unavailable. Check that the VTU.ng catalogue migration has been applied.</p>" : ""}<p class="sub">Last successful sync: ${sync || "none yet"}. Supplier errors keep the previous catalogue. Set fees to estimate net profit.</p>
        <button class="pill acc" data-act="vtuSync">Sync Supplier Plans</button><p>${esc(V.vtuSyncResult || "")}</p><p class="sub">Check the supplier connection and balance on demand below.</p>`);
      if (V.at==="pr") return slot(`<h3>VTU.ng plan prices</h3>${plans || "<p>No saved supplier plans.</p>"}`);
      return slot(`
        <h3>Data profit</h3><p class="sub">Profit totals include completed orders with known supplier costs. Net profit also requires fee estimates. Pending and failed orders are separate.</p>
        ${report ? metric("Since catalogue update",report.all)+metric("Today",report.day)+metric("This week",report.week)+metric("This month",report.month) : "<p>Profit report unavailable.</p>"}
        ${networkTotals ? `<h4>By network</h4><div class="scroll glass"><table><tr><th>Network</th><th>Completed</th><th>Revenue</th><th>Supplier cost</th><th>Gross</th><th>Estimated net</th><th>Missing cost / fees</th></tr>${networkTotals}</table></div>` : ""}
        ${bundles ? `<h4>By bundle</h4><div class="scroll glass"><table><tr><th>Network and bundle</th><th>Completed</th><th>Revenue</th><th>Supplier cost</th><th>Gross</th><th>Estimated net</th><th>Missing cost / fees</th></tr>${bundles}</table></div>` : ""}`);
    }
    if (S.user?.role !== "admin" || S.user.suspended || V.at !== "opay") return h;
    const rows = queue.map(d => `<tr><td>${esc(d.profiles?.email || "")}</td><td>${depositMoney(d.amount)}</td><td><code>${esc(d.transfer_ref)}</code><br><small>${esc(depositDate(d.created_at))}</small></td><td>
      <input name="verifiedRef" aria-label="Reference verified in OPay" placeholder="Reference verified in OPay" maxlength="100">
      <button class="pill acc" data-act="opayReview" data-v="${esc(d.id)}|approved">Approve</button>
      <button class="pill glass" data-act="opayReview" data-v="${esc(d.id)}|rejected">Reject</button></td></tr>`).join("");
    return slot(`<h3>OPay deposits (${queue.length} awaiting review)</h3><p class="sub">Open OPay and match the exact amount and transaction reference to a completed incoming transfer before approving.</p>
      <div class="row"><button class="pill glass" data-act="opayRefresh">Refresh deposits</button></div>
      ${queueError ? '<p>Could not load OPay deposits. Check that the deposit migration has been applied.</p>' : rows ? '<div class="scroll glass"><table><tr><th>Customer</th><th>Amount</th><th>Claimed transaction</th><th>Review</th></tr>' + rows + '</table></div>' : '<p>No pending deposits.</p>'}`);
  };
  const w1 = PAGES.wallet; PAGES.wallet = () => { const h = w1(); if (!S.user) return h;
    const methods = korapayCard("wallet-") + opayCard("wallet-") + dvaCard();
    return h.replace("Add money, then buy data from your balance.</p>", 'Add money, then buy data from your balance.</p><section class="card glass scrp" style="margin:12px 0"><h3 class="sech">More ways to add money</h3><p class="sub" style="font-size:13px">Choose the transfer option that works for you.</p><div class="deposit-methods">' + methods + '</div><div class="deposit-secure">' + ico("lock",16) + '<span>Never share your payment PIN or password. OPay deposits are credited after manual confirmation.</span></div></section>'); };
  const s1 = SCR.wal; SCR.wal = c => !S.user ? s1(c) : S.cfg.paystack ? s1(c) + (V.ts ? "" : korapayCard("phone-") + opayCard("phone-") + dvaCard()) :
    `<h3>Wallet</h3><p>Balance: ${balanceText(me().balance)}</p>` + korapayCard("phone-") + opayCard("phone-");
  const desk = $("desk");
  let controller, opening = 0;
  let unreadCount=0, staffChannel, fallback;
  function stopInbox() {
    clearInterval(fallback);
    const old=staffChannel;
    staffChannel=null;
    if(old)void sb.removeChannel(old);
  }
  function watchInbox() {
    const viewing=V.r==="admin";
    if(!viewing || document.hidden || !token || S.user?.role!=="admin")return stopInbox();
    if(staffChannel)return;
    const channel=sb.channel("staff-inbox");
    staffChannel=channel;
    const sync=async()=>{
      if(channel!==staffChannel)return;
      try {
        const result=await api("me",{action:"support",op:"summary"});
        if(channel===staffChannel)presence(result);
      }catch{ /* Retry on the next event. */ }
    };
    channel.on("postgres_changes",{event:"INSERT",schema:"public",table:"support_messages"},({new:msg})=>{
      if(channel!==staffChannel||msg.staff)return;
      const text="New customer message";
      if(desk.open)$("desk-alert").textContent=text+" · "+new Date().toLocaleTimeString();
      else toast(text);
      if(!V.pushDevice && window.Notification?.permission==="granted"){
        void registration.then(r=>r?.showNotification("GIGASUB support",{body:text,data:"support",tag:"support"})).catch(()=>{});
      }
      void sync();
    }).subscribe(state=>{
      if(channel!==staffChannel)return;
      clearInterval(fallback);
      if(state==="SUBSCRIBED")void sync();
      else fallback=setInterval(sync,15000);
    });
  }
  window.addEventListener("hashchange",watchInbox);
  document.addEventListener("visibilitychange",watchInbox);
  window.addEventListener("pagehide",stopInbox);
  window.addEventListener("pageshow",watchInbox);
  let availability, statusChannel, retryStatus, saving=false;
  const statusText=()=>availability?(availability.online?"Online":"Offline"):"Status unavailable";
  const availabilityButton=()=>`<button class="pill glass" role="switch" aria-label="Team support availability"
        aria-checked="${!!availability?.online}" data-act="availability" ${!availability||saving?"disabled":""}>Support · ${statusText()}</button>`;
  function displayAvailability(data){
    if(Number.isSafeInteger(data?.revision) && data.revision>=(availability?.revision||0)){
      availability={online:data.online,revision:data.revision};
    }
    if($("availability"))$("availability").textContent=statusText();
    for(const button of document.querySelectorAll('[data-act="availability"]')){
      button.disabled=saving||!availability;
      button.setAttribute("aria-checked",String(!!availability?.online));
      button.textContent="Support · "+statusText();
    }
    const live=document.querySelector(".live");
    live.classList.toggle("online",!!availability?.online);
    live.title="LIVE CHAT · "+statusText()+(unreadCount?" · New messages":"");
    live.setAttribute("aria-label",live.title);
  }
  function stopStatus(){
    clearInterval(retryStatus);
    const old=statusChannel;
    statusChannel=null;
    if(old)void sb.removeChannel(old);
  }
  function watchStatus(){
    if(document.hidden)return stopStatus();
    if(statusChannel)return;
    // The floating support indicator is visible even with the chat closed.
    const channel=sb.channel("support-availability");
    statusChannel=channel;
    const sync=async()=>{
      const {data}=await sb.from("support_availability").select("online,revision").single();
      if(channel===statusChannel)displayAvailability(data);
    };
    channel.on("postgres_changes",{event:"UPDATE",schema:"public",table:"support_availability"},
      event=>{displayAvailability(event.new);void supportPage?.refresh()}).subscribe(state=>{
        if(channel!==statusChannel)return;
        clearInterval(retryStatus);
        if(state==="SUBSCRIBED")void sync();
        else retryStatus=setInterval(sync,30000);
      });
  }
  document.addEventListener("visibilitychange",watchStatus);
  window.addEventListener("pagehide",stopStatus);
  window.addEventListener("pageshow",watchStatus);
  watchStatus();
  const presence = summary => {
    unreadCount=summary?.count??(summary?.unread?1:0);
    if($("support-count"))$("support-count").textContent=unreadCount;
    displayAvailability(summary);
    $("unread").hidden = !summary?.unread;
  };
  function upload(payload,progress){
    return new Promise((resolve,reject)=>{
      const xhr=new XMLHttpRequest();
      xhr.open("POST","/api/me");
      xhr.setRequestHeader("Authorization","Bearer "+token);
      xhr.setRequestHeader("Content-Type","application/json");
      xhr.responseType="json";
      xhr.timeout=30000;
      xhr.upload.onprogress=e=>{if(e.lengthComputable)progress.value=e.loaded/e.total};
      xhr.onerror=xhr.ontimeout=()=>reject(Error("Upload interrupted. Check your conversation before retrying."));
      xhr.onload=()=>{
        if(xhr.status===200&&xhr.response)return resolve(xhr.response);
        reject(Object.assign(Error(xhr.response?.error||"Upload failed. Please retry."),{status:xhr.status}));
      };
      xhr.send(JSON.stringify(payload));
    });
  }
  let supportPage, mounted, mountedUser, mountedRoute;
  function stopSupport(){
    supportPage?.stop();
    supportPage=null;
    mounted=null;
  }
  window.syncSupport=async()=>{
    const root=$("support-page");
    if(!root || !token || !S.user) return stopSupport();
    if(root===mounted && mountedUser===S.user.email && mountedRoute===V.r){
      supportPage?.navigate();
      return;
    }
    stopSupport();
    mounted=root;
    mountedUser=S.user.email;
    mountedRoute=V.r;
    const route=V.r;
    try {
      const {openSupport}=await import("/support.js");
      if(root!==mounted || route!==V.r || !token)return;
      supportPage=openSupport({root,api,sb,presence,availabilityButton,route,upload,onCustomerOrders(email){
        V.at="od"; customerOrderFilter=email; go("admin");
      }});
    }catch{
      if(root===mounted){
        root.innerHTML='<button class="pill glass">Retry loading support</button>';
        root.firstChild.onclick=()=>{stopSupport();window.syncSupport()};
      }
    }
  };
  const stopDesk = () => {
    opening++;
    controller?.stop();
    $("desk-alert").textContent="";
    $("refund-contact").replaceChildren();
    controller = null;
    $("desk-body").replaceChildren();
  };
  desk.addEventListener("close",()=>{stopDesk();watchInbox()});
  document.addEventListener("click",async e=>{
    const mode = e.target.closest("[data-desk]")?.dataset.desk;
    if (!mode) return;
    if (mode==="chat") {
      location.hash=S.user?.role==="admin"?"inbox":"support";
      return;
    }
    stopDesk();
    const current = opening;
    desk.dataset.mode=mode;
    $("desk-title").textContent = "Refund Centre";
    $("refund-contact").innerHTML=mode==="refund"
      ? `<a class="pill glass" href="${SUPPORT_URL}">WhatsApp support</a>` : "";
    if (!desk.open) desk.showModal();
    $("desk-status").textContent = "Loading…";
    if (!S.user || !token) {
      $("desk-status").innerHTML='<a class="pill acc" href="#login" onclick="this.closest(\'dialog\').close()">Sign in to continue</a>';
      return;
    }
    try {
      watchInbox();
      const {openDesk} = await import("/care.js");
      if (current===opening && desk.open) controller = openDesk({api,load});
    } catch { $("desk-status").textContent = "Support could not load. Please reopen and retry."; }
  });
  const adminWithPayments = PAGES.admin;
  let control, controlLoading, customerOrderFilter, controlError=false;
  const loadControl = () => controlLoading ??= import("/control-centre.js").then(({createControl}) => {
    control=createControl({api,render,load,active:()=>S.user?.role==="admin"&&!S.user.suspended&&V.r==="admin",tab:()=>V.at||"ov",openSupportCustomer(id){
      history.pushState({gigasub:true,previous:true,conversation:id},"","#inbox");render();
    }});
    if(V.r==="admin")render();
  }).catch(()=>{controlError=true;if(V.r==="admin")render();});
  PAGES.admin = () => {
    const html = adminWithPayments();
    if (S.user?.role !== "admin" || S.user.suspended) return html;
    const section=V.at||"ov";
    const supportActions = `<div class="row">${availabilityButton()}
      <a class="pill acc" href="#inbox">Support inbox · <span id="support-count" aria-live="polite">${unreadCount}</span> unread</a>
      ${V.pushKey&&V.pushSupported&&!V.pushDevice?'<button class="pill glass" data-act="pushOn">Enable notifications</button>':
        !V.pushKey&&window.Notification?.permission==="default"?'<button class="pill glass" data-act="deskNotify">Enable browser alerts</button>':""}</div>`;
    const local = ["ov","us","od","opay","logs","docs","roles","health","supplier"].includes(section);
    if(local&&!control&&!controlError)void loadControl();
    if (section==="od" && control && customerOrderFilter) {
      control.filterOrders(customerOrderFilter);customerOrderFilter=null;
    }
    const controls=local?(control?control.html(section):controlError?'<p>Could not load the controls. Reload this page to try again.</p>':'<p role="status">Loading controls…</p>'):"";
    const extra = section==="support-ops"?supportActions:
      section==="st"?`<div class="note">KoraPay webhook: ${esc(S.koraWebhook||S.koraIssue||"Configure KoraPay in Vercel first")}</div>`:
      ["od","opay"].includes(section)?'<div class="row"><button class="pill glass" data-desk="refund">Manage refunds</button></div>':"";
    return html.replace("<!--control-tail-->",()=>extra+controls);
  };
  const newPw = () => { const d = document.createElement("div"); d.className = "rcw";
    d.innerHTML = '<div class="rcp"><h3>Choose a new password</h3><label for="np">New password</label><input id="np" type="password" autocomplete="new-password"><div class="msg" id="npm"></div><div class="row"><button class="pill acc" id="nps">Save password</button></div></div>';
    document.body.appendChild(d);
    d.querySelector("#nps").onclick = async () => { const v = d.querySelector("#np").value;
      if (v.length < 6) { d.querySelector("#npm").textContent = "Use at least 6 characters."; return; }
      const { error } = await sb.auth.updateUser({ password: v });
      if (error) { d.querySelector("#npm").textContent = error.message; return; } d.remove(); toast("Password updated."); }; };

  S.user = null; S.orders = []; S.users = []; S.funds = [];
  setInterval(() => {
    if (!document.hidden && !busy && !V.pn &&
        (!document.activeElement || !["INPUT","TEXTAREA","SELECT"].includes(document.activeElement.tagName)) &&
        (S.cfg.vtuCatalogue && ["buy","data","wallet","activity"].includes(V.r))) void load();
  }, 60000);
  let pendingToken = null, sessionEvents = 0;
  const handleSession = (ev, s) => { const nextToken = s ? s.access_token : null;
    sessionEvents++;
    if (ev === "INITIAL_SESSION" && !s && callbackSession) return;
    if (["SIGNED_IN", "INITIAL_SESSION"].includes(ev) && nextToken && token === nextToken && (S.user || pendingToken === nextToken)) return;
    if (token !== nextToken && ev!=="TOKEN_REFRESHED") {
      stopInbox(); stopSupport(); control?.reset(); customerOrderFilter=null;
      S.user=null;S.users=[];S.funds=[];S.orders=[];S.sched=[];S.vtuAdmin=null;
      V.pn=null;V.ph="";V.open="";V.cf=null;V.done=null;
      if(ev==="SIGNED_OUT"){
        history.replaceState({gigasub:true},"","#login");
        S.notices=[];V.rc="";V.sheet="";V.phone="";V.tgt="";V.last=null;
      }
      if (desk.open) desk.close();
      stopDesk(); presence(null); S.opay = null; S.korapay = null; S.ahmad = null; S.ahmadProvider = null; Object.assign(chat,{turns:[],draft:"",busy:false,status:""}); V.ahmadResult = null; V.ahmadMessage = ""; V.ahmadStatus = ""; V.ahmadBusy = false;
      if(ev==="SIGNED_OUT")render();
    }
    token = nextToken; if (ev === "PASSWORD_RECOVERY") newPw();
    if (nextToken && !S.user) {
      pendingToken = nextToken;
      pendingAccount("Loading your account…");
    } else if (!nextToken) {
      document.body.classList.remove("auth-loading", "account-pending");
      render();
    }
    setTimeout(async () => {
      if(nextToken!==token)return;
      await load();
      if (pendingToken === nextToken) pendingToken = null;
      if(nextToken!==token)return;
      const params = new URLSearchParams(location.search);
      if (s && (params.has("korapay") || /^GK[a-f0-9]{32}$/.test(params.get("reference")))) {
        history.replaceState(null, "", location.pathname);
        go("wallet");
        await checkKoraPay(params.get("korapay") || params.get("reference"));
        return;
      }
      const ref = params.get("reference");
      if (s && ref) {
        try { const r = await api("topup", { reference: ref }); toast(r.ok ? "Payment received. Your wallet has been updated." : "We could not confirm that payment yet. If you were charged, contact support."); } catch (e) {}
        history.replaceState(null, "", location.pathname); await load(); go("wallet");
      }
    }, 0);
  };
  const observed = sessionEvents;
  sb.auth.onAuthStateChange(handleSession);
  if (callbackSession) handleSession("SIGNED_IN", callbackSession);
  else {
    const timer = setTimeout(() => {
      if (sessionEvents === observed) pendingAccount("Session restore is taking longer than expected.", () => location.reload());
    }, 15000);
    sb.auth.getSession().then(({data, error}) => {
      clearTimeout(timer);
      if (sessionEvents !== observed) return;
      if (error) return pendingError(() => location.reload());
      handleSession("INITIAL_SESSION", data.session);
    }).catch(() => {
      clearTimeout(timer);
      if (sessionEvents === observed) pendingError(() => location.reload());
    });
  }
})();
