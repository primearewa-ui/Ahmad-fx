/* =====================================================================
   Socio v14 — loaded LAST. Needs supabase-v14.sql (run once) for the cloud parts.
   · no flash before Welcome · trust this device · username generator
   · cancel friend request · remove follower · private-account messaging rule
   · no featured player / reels not in home feed · trending button · menu in profile
   · bots + mini-apps in the left sidebar · glass dropdowns · group limit + working invites
   · stickers · API keys · languages · colour animation · Legendary theme
   · reels: unmuted, red like, viewers, comments off, share, tabs, watermark downloads
   · online emoji · crown after 100 login days · admin unban
   ===================================================================== */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = t => { try { toast(t); } catch (e) { } };
  const hasSb = () => { try { return !!sb; } catch (e) { return false; } };
  const me = () => (typeof currentUser !== 'undefined' && currentUser && currentUser.id) || null;
  const myUser = () => String((appData.profile && appData.profile.username) || '').replace(/^@/, '');
  const V = () => (appData.v14 = appData.v14 || {});
  const save = () => { try { saveData(); } catch (e) { } };
  const LS = { get(k, d) { try { const v = localStorage.getItem('socio.v14.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('socio.v14.' + k, JSON.stringify(v)); } catch (e) { } } };
  const S = window.Socio || {};
  const norm = s => String(s || '').replace(/^@/, '').toLowerCase();
  const rpcMissing = e => e && /could not find the function|does not exist|schema cache|PGRST202/i.test(e.message || '');
  const needSql = () => say('Run supabase-v14.sql in Supabase first (SQL Editor → Run).');
  const onReady = fn => { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn); else fn(); };

  /* ====================== 1. BOOT GATE (no flash) ====================== */
  const bootDone = () => document.documentElement.classList.remove('v14-boot');
  try {
    const _sa = showAuth; showAuth = function () { const r = _sa.apply(this, arguments); setTimeout(bootDone, 30); return r; };
    const _sw = startWelcomeLaunch; startWelcomeLaunch = function () { const r = _sw.apply(this, arguments); setTimeout(bootDone, 30); return r; };
  } catch (e) { bootDone(); }

  /* ====================== 2. TRUST THIS DEVICE + USERNAME GENERATOR ====================== */
  const remember = () => { const c = $('auth-trust'); try { localStorage.setItem('socio.trust', c && !c.checked ? '0' : '1'); } catch (e) { } };
  try { const _as = authSubmit; authSubmit = function (e) { if (typeof authMode !== 'undefined' && (authMode === 'login' || authMode === 'signup')) remember(); return _as.apply(this, arguments); }; } catch (e) { }
  try { const _oa = oauth; oauth = function () { remember(); return _oa.apply(this, arguments); }; } catch (e) { }
  try { const _ml = sendMagicLink; sendMagicLink = function () { remember(); return _ml.apply(this, arguments); }; } catch (e) { }
  const ADJ = ['Swift', 'Bright', 'Cosmic', 'Happy', 'Lucky', 'Brave', 'Cool', 'Royal', 'Neon', 'Golden', 'Sunny', 'Wild', 'Silent', 'Rapid', 'Mighty', 'Chill', 'Magic', 'Smart', 'Epic', 'Fresh'];
  const NOUN = ['Falcon', 'Tiger', 'Panda', 'Comet', 'Wolf', 'Eagle', 'Phoenix', 'Lion', 'Rocket', 'Star', 'Storm', 'Dragon', 'Fox', 'Shark', 'Hawk', 'Moon', 'Spark', 'Ninja', 'Zebra', 'Orbit'];
  const genName = () => ADJ[Math.floor(Math.random() * ADJ.length)] + NOUN[Math.floor(Math.random() * NOUN.length)] + Math.floor(100 + Math.random() * 900);
  function fillUsername(force) {
    const i = $('auth-username'); if (!i) return;
    if (force || !i.value.trim()) { i.value = genName(); i.dispatchEvent(new Event('input', { bubbles: true })); }
  }
  function authExtras() {
    const g = $('auth-gen'); if (g && !g.dataset.v14) { g.dataset.v14 = '1'; g.onclick = () => fillUsername(true); }
    const t = $('auth-trust-row'); const mode = typeof authMode !== 'undefined' ? authMode : 'login';
    if (t) t.style.display = (mode === 'login' || mode === 'signup') ? 'flex' : 'none';
  }
  try { const _tab = authTab; authTab = function (m) { const r = _tab.apply(this, arguments); authExtras(); return r; }; } catch (e) { }
  try { const t = $('auth-trust'); if (t) t.checked = localStorage.getItem('socio.trust') !== '0'; } catch (e) { }
  onReady(authExtras);

  /* ====================== 3. FEED: no featured player, reels not in home feed ====================== */
  try { buildFeaturedPlayer = function () { }; loadFeatured = function () { }; } catch (e) { }
  const dropFeatured = () => { const f = $('featured-player'); if (f) f.remove(); };
  function stripReelsFromFeed() {
    try {
      document.querySelectorAll('#network-feed .post-card[data-pid]').forEach(c => {
        const po = (typeof netPosts !== 'undefined' ? netPosts : []).find(p => String(p.id) === c.dataset.pid);
        if (po && po.kind === 'reel') c.remove();
      });
      document.querySelectorAll('#feed-posts .user-post').forEach(c => {
        const po = (appData.posts || []).find(p => String(p.id) === c.dataset.postId);
        if (po && po.kind === 'reel') c.remove();
      });
    } catch (e) { }
  }
  try { const _lnf = loadNetworkFeed; loadNetworkFeed = async function () { const r = await _lnf.apply(this, arguments); stripReelsFromFeed(); return r; }; } catch (e) { }
  try { const _rup = renderUserPosts; renderUserPosts = function () { const r = _rup.apply(this, arguments); stripReelsFromFeed(); return r; }; } catch (e) { }

  /* trending: hidden until the button is tapped */
  function addTrendBtn() {
    const box = document.querySelector('#view-feed .top-actions'); if (!box || $('v14-trend-btn')) return;
    const b = document.createElement('button'); b.id = 'v14-trend-btn'; b.type = 'button'; b.className = 'btn btn-secondary v14-trend-btn';
    b.innerHTML = '<i class="fa-solid fa-fire" style="color:#f97316"></i><span> Trending</span>';
    b.onclick = () => { const on = document.body.classList.toggle('v14-trend'); b.classList.toggle('on', on); if (on) { try { switchView('feed'); } catch (e) { } const t = $('v13-trending'); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'center' }); } };
    const create = [...box.querySelectorAll('button')].find(x => /Create/.test(x.textContent)); if (create) box.insertBefore(b, create); else box.appendChild(b);
  }

  /* ====================== 4. FRIEND REQUESTS: cancel · REMOVE FOLLOWER ====================== */
  const FR = { out: {}, friends: {} };     // out[username] = request id ; friends[username] = true
  async function loadFR() {
    if (!hasSb() || !me()) return;
    try {
      const { data, error } = await sb.from('friend_requests').select('*').or('from_id.eq.' + me() + ',to_id.eq.' + me());
      if (error) return;
      const ids = [...new Set((data || []).flatMap(r => [r.from_id, r.to_id]))].filter(i => i !== me());
      try { await fetchProfiles(ids); } catch (e) { }
      FR.out = {}; FR.friends = {};
      (data || []).forEach(r => {
        const o = profById[r.from_id === me() ? r.to_id : r.from_id]; if (!o) return; const u = norm(o.username);
        if (r.status === 'pending' && r.from_id === me()) FR.out[u] = { id: r.id, user: o };
        if (r.status === 'accepted') FR.friends[u] = true;
      });
      renderSent();
    } catch (e) { }
  }
  async function cancelRequest(username, after) {
    const p = await profileByUsername(username); if (!p) { say('User not found'); return; }
    let ok = false;
    const r = await sb.rpc('cancel_friend_request', { target: p.id });
    if (!r.error) ok = true;
    else if (rpcMissing(r.error)) {
      const d = await sb.from('friend_requests').delete().eq('from_id', me()).eq('to_id', p.id).eq('status', 'pending');
      if (d.error) { needSql(); return; } ok = true;
    } else { say(r.error.message); return; }
    say(ok ? 'Friend request cancelled' : 'Nothing to cancel');
    await loadFR(); try { document.querySelectorAll('.follow-toggle').forEach(b => { if (norm(b.dataset.user) === norm(username)) b.textContent = 'Add friend'; }); } catch (e) { }
    if (after) after();
  }
  try {
    const _tf = toggleFollow;
    toggleFollow = async function (username, btn) {
      const u = norm(username);
      if (FR.out[u] || (btn && /request sent/i.test(btn.textContent || ''))) {
        confirmBox('Cancel friend request?', 'The request to @' + u + ' will be withdrawn.', 'Cancel request', () => cancelRequest(u));
        return;
      }
      const r = await _tf.apply(this, arguments); setTimeout(loadFR, 600); return r;
    };
  } catch (e) { }
  function renderSent() {
    const pane = $('view-friends'); if (!pane) return;
    let card = $('v14-sent'); const list = Object.keys(FR.out);
    if (!list.length) { if (card) card.remove(); return; }
    if (!card) { card = document.createElement('div'); card.id = 'v14-sent'; card.className = 'card'; const g = pane.querySelector('.grid-two-social'); if (g) g.parentNode.insertBefore(card, g); else pane.appendChild(card); }
    card.innerHTML = '<div class="section-heading"><h3>Friend requests you sent</h3><span class="badge">Pending</span></div>' + list.map(u => {
      const p = FR.out[u].user; return '<div class="person-row"><img class="avatar" alt="" src="' + esc(typeof avatarOf === 'function' ? avatarOf(p) : '/assets/logo.svg') + '"><div class="person-info"><strong>' + esc(p.name || p.username) + '</strong><small>@' + esc(p.username) + '</small></div><div class="person-actions"><button class="btn btn-secondary" data-cancel="' + esc(p.username) + '">Cancel request</button></div></div>';
    }).join('');
    card.querySelectorAll('[data-cancel]').forEach(b => b.onclick = () => cancelRequest(b.dataset.cancel));
  }
  async function removeFollower(username, row) {
    const p = await profileByUsername(username); if (!p) { say('User not found'); return; }
    confirmBox('Remove follower?', '@' + p.username + ' will stop following you. They are not told.', 'Remove', async () => {
      let r = await sb.rpc('remove_follower', { target: p.id });
      if (r.error && rpcMissing(r.error)) { r = await sb.from('follows').delete().eq('follower_id', p.id).eq('following_id', me()); if (r.error) { needSql(); return; } }
      else if (r.error) { say(r.error.message); return; }
      appData.followers = (appData.followers || []).filter(u => norm(u) !== norm(p.username)); save();
      if (row) row.remove(); say('Removed @' + p.username + ' from your followers');
      try { syncFollowButtons(); renderFriends(); } catch (e) { } loadFR();
    });
  }
  function decorateFollowers() {
    const addBtn = (row, uname) => {
      if (row.querySelector('.v14-rmf') || !uname) return;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-secondary v14-rmf'; b.style.marginLeft = '6px'; b.textContent = 'Remove';
      b.onclick = e => { e.stopPropagation(); removeFollower(uname, row); };
      (row.querySelector('.person-actions') || row).appendChild(b);
    };
    document.querySelectorAll('#followers-list .person-row').forEach(r => { const s = r.querySelector('.person-info small'); const st = r.querySelector('.person-info strong'); const u = norm((st && st.textContent) || '') ; addBtn(r, r.dataset.user || (r.querySelector('[data-user]') || {}).dataset?.user || u); });
    const fl = $('fl-modal'); const title = ($('fl-title') || {}).textContent || '';
    if (fl && fl.classList.contains('active') && /^@/.test(title) && /Followers$/.test(title) && norm(title.split(' ')[0]) === norm(myUser())) {
      fl.querySelectorAll('.person-row').forEach(r => { const s = r.querySelector('.person-info small'); addBtn(r, norm(s && s.textContent)); });
    }
  }
  try { const _sfo = showFriendsOf; showFriendsOf = async function () { const r = await _sfo.apply(this, arguments); setTimeout(decorateFollowers, 50); return r; }; } catch (e) { }
  try { const _rf = renderFriends; renderFriends = function () { const r = _rf.apply(this, arguments); setTimeout(() => { decorateFollowers(); renderSent(); }, 30); return r; }; } catch (e) { }

  /* ====================== 5. PRIVATE ACCOUNTS + NOT YOURSELF IN MESSAGES ====================== */
  const privCache = {};
  async function canMessage(username) {
    const u = norm(username); if (!u || String(username).startsWith('group:')) return true;
    if (u === norm(myUser())) return false;
    const c = privCache[u]; if (c && Date.now() - c.t < 45000) return c.ok;
    let ok = true;
    try {
      const p = await profileByUsername(u); if (!p) return true;
      const { data } = await sb.from('profiles').select('is_private,is_bot').eq('id', p.id).maybeSingle();
      if (data && data.is_private && !data.is_bot) {
        const a = await sb.from('follows').select('follower_id').eq('follower_id', p.id).eq('following_id', me()).limit(1);
        ok = !!(a.data && a.data.length);
        if (!ok) { await loadFR(); ok = !!FR.friends[u]; }
      }
    } catch (e) { ok = true; }
    privCache[u] = { ok, t: Date.now() }; return ok;
  }
  const PRIV_MSG = u => '@' + u + ' has a private account. You can message them only after they follow you back.';
  async function guardSend(orig, ctx, args) {
    let key = ''; try { key = conversationKey(); } catch (e) { }
    if (key && !String(key).startsWith('group:') && hasSb() && me()) {
      if (norm(key) === norm(myUser())) { say('You cannot message yourself.'); return; }
      if (!(await canMessage(key))) { say(PRIV_MSG(norm(key))); return; }
    }
    return orig.apply(ctx, args);
  }
  try { const _sm = sendMessage; sendMessage = function () { return guardSend(_sm, this, arguments); }; } catch (e) { }
  try { const _sa2 = sendAttachment; sendAttachment = function () { return guardSend(_sa2, this, arguments); }; } catch (e) { }
  try { const _t = toast; toast = function (m) { if (typeof m === 'string' && /private_account/i.test(m)) { let k = ''; try { k = norm(conversationKey()); } catch (e) { } return _t.call(this, PRIV_MSG(k || 'this person')); } if (typeof m === 'string' && /group_full/i.test(m)) return _t.call(this, 'This group is full — it reached its member limit.'); return _t.apply(this, arguments); }; } catch (e) { }
  function hideSelfChat() {
    const mine = norm(myUser()); if (!mine) return;
    document.querySelectorAll('#dm-list .dm-item').forEach(r => { const k = r.dataset.key || ''; const n = norm((r.querySelector('strong') || {}).textContent); r.dataset.v14Self = (norm(k) === mine || n === mine) ? '1' : '0'; });
    if (appData.conversations && appData.conversations[mine]) { delete appData.conversations[mine]; if (norm(appData.activeConversation) === mine) appData.activeConversation = ''; }
  }
  try { const _rcl = renderChatList; renderChatList = function () { try { hideSelfChat(); } catch (e) { } const r = _rcl.apply(this, arguments); try { hideSelfChat(); } catch (e) { } return r; }; } catch (e) { }

  /* ====================== 6. MENU LIVES IN THE PROFILE ====================== */
  /* (button is in index.html; the old sidebar + settings entries are gone) */

  /* ====================== 7. BOTS + MINI APPS IN THE LEFT SIDEBAR ====================== */
  let botsCache = [];
  async function loadBotsNav() {
    if (!hasSb() || !me()) return;
    try {
      const r = await sb.rpc('list_bots'); const all = r.data || [];
      let mineIds = new Set(); try { const m = await sb.from('bots').select('id,username'); (m.data || []).forEach(b => mineIds.add(b.id)); } catch (e) { }
      const pins = new Set((V().pinnedBots || []).map(norm));
      const talked = new Set(Object.keys(appData.conversations || {}).map(norm));
      botsCache = all.filter(b => mineIds.has(b.id) || pins.has(norm(b.username)) || talked.has(norm(b.username)));
    } catch (e) { botsCache = []; }
    renderBotsNav();
  }
  function renderBotsNav() {
    const box = $('v14-bots-nav'); if (!box) return;
    const item = b => '<button class="v14-bn" data-bot="' + esc(b.username) + '" title="' + esc(b.name) + '">' + (b.avatar_url && /^https?:/.test(b.avatar_url) ? '<img alt="" src="' + esc(b.avatar_url) + '">' : '<span class="v14-bn-ph">🤖</span>') + '<span class="n">' + esc(b.name) + '</span>' + (b.app_slug ? '<span class="v14-app-chip" data-app="' + esc(b.app_slug) + '">APP</span>' : '') + '</button>';
    box.innerHTML = '<div class="v14-bn-head"><span>Bots &amp; Apps</span><button type="button" id="v14-bn-add" title="Connect a bot or app"><i class="fa-solid fa-plus"></i></button></div>' +
      (botsCache.length ? botsCache.map(item).join('') : '<div class="v14-bn empty"><span class="n">No bots connected yet</span></div>');
    wireBots(box);
    $('v14-bn-add').onclick = () => openConnect();
    let mb = $('v14-nav-bots'); const nav = document.querySelector('.nav-links');
    if (nav && !mb) { mb = document.createElement('a'); mb.id = 'v14-nav-bots'; mb.className = 'nav-item v14-nav-bots'; mb.innerHTML = '<i class="fa-solid fa-robot"></i> Bots'; mb.onclick = () => openConnect(); nav.appendChild(mb); }
  }
  function wireBots(root) {
    root.querySelectorAll('[data-bot]').forEach(b => b.onclick = e => {
      const app = e.target.closest('[data-app]');
      if (app) { try { S.openApp(app.dataset.app); } catch (x) { } return; }
      try { messageFriend(b.dataset.bot); } catch (x) { }
    });
  }
  async function openConnect() {
    if (!S.sheet) { try { S.openHub('bots'); } catch (e) { } return; }
    const sh = S.sheet('Bots &amp; mini apps', '<p class="muted-line">Tap a bot to chat with it, or its <strong>APP</strong> button to open its mini app — like Telegram. Use ✚ to connect a bot to your left menu.</p><div id="v14-cn" class="v14-botsheet"><p class="muted-line">Loading…</p></div><div class="sx-actions" style="justify-content:flex-start"><button class="btn btn-secondary" id="v14-cn-hub"><i class="fa-solid fa-robot"></i> Create / manage my bots</button></div>', { cls: 'sx-small' });
    const body = sh.body.querySelector('#v14-cn');
    let list = []; try { const r = await sb.rpc('list_bots'); list = r.data || []; } catch (e) { }
    const pins = new Set((V().pinnedBots || []).map(norm)); const mine = new Set(botsCache.map(b => b.username));
    body.innerHTML = list.length ? list.map(b => '<div class="hub-card dev"><div style="flex:1;min-width:0"><strong>' + esc(b.name) + '</strong><small>@' + esc(b.username) + '</small><small>' + esc(b.description || '') + '</small></div><button class="btn btn-secondary" data-chat="' + esc(b.username) + '">Chat</button>' + (b.app_slug ? '<button class="btn btn-secondary" data-app="' + esc(b.app_slug) + '">App</button>' : '') + '<button class="btn" data-pin="' + esc(b.username) + '">' + (pins.has(norm(b.username)) || mine.has(b.username) ? 'Connected ✓' : 'Connect') + '</button></div>').join('') : '<div class="empty-state">No bots yet.</div>';
    body.querySelectorAll('[data-chat]').forEach(b => b.onclick = () => { sh.close(); messageFriend(b.dataset.chat); });
    body.querySelectorAll('[data-app]').forEach(b => b.onclick = () => { sh.close(); S.openApp(b.dataset.app); });
    body.querySelectorAll('[data-pin]').forEach(b => b.onclick = () => { const u = b.dataset.pin; const a = V().pinnedBots = V().pinnedBots || []; const i = a.findIndex(x => norm(x) === norm(u)); if (i >= 0) a.splice(i, 1); else a.push(u); save(); b.textContent = i >= 0 ? 'Connect' : 'Connected ✓'; loadBotsNav(); });
    const h = sh.body.querySelector('#v14-cn-hub'); if (h) h.onclick = () => { sh.close(); try { S.openHub('bots'); } catch (e) { } };
  }
  /* "Open app" button in a bot's chat header */
  function chatAppButton() {
    const bar = document.querySelector('.dm-header-actions'); if (!bar) return;
    let key = ''; try { key = norm(conversationKey()); } catch (e) { }
    let b = $('v14-openapp'); const bot = botsCache.find(x => norm(x.username) === key && x.app_slug) || null;
    if (!bot) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('button'); b.id = 'v14-openapp'; b.className = 'v14-openapp'; b.type = 'button'; bar.prepend(b); }
    b.textContent = 'Open app'; b.onclick = () => S.openApp(bot.app_slug);
  }
  try { const _oc = openConversation; openConversation = function () { const r = _oc.apply(this, arguments); setTimeout(chatAppButton, 40); return r; }; } catch (e) { }

  /* ====================== 8. GLASS (transparent) DROPDOWNS ====================== */
  let openPop = null;
  function closePop() { if (openPop) { openPop.pop.remove(); openPop.wrap.classList.remove('open'); openPop = null; } }
  document.addEventListener('click', e => { if (openPop && !e.target.closest('.v14-gs-pop') && !e.target.closest('.v14-gs')) closePop(); }, true);
  window.addEventListener('scroll', closePop, true); window.addEventListener('resize', closePop);
  function labelOf(sel) { const o = sel.options[sel.selectedIndex]; return o ? o.textContent : ''; }
  function enhanceSelect(sel) {
    if (sel.dataset.v14 || sel.multiple || sel.size > 1 || sel.id === 'v14-lang') return;
    if (!sel.closest('.sx-overlay,.modal-overlay,#view-settings,.cz-row')) return;
    sel.dataset.v14 = '1';
    const wrap = document.createElement('div'); wrap.className = 'v14-gs' + (sel.classList.contains('form-control') && !sel.style.maxWidth ? ' block' : '');
    if (sel.style.maxWidth) wrap.style.maxWidth = sel.style.maxWidth;
    const btn = document.createElement('button'); btn.type = 'button'; btn.innerHTML = '<span></span><i class="fa-solid fa-chevron-down"></i>';
    sel.parentNode.insertBefore(wrap, sel); wrap.appendChild(btn); wrap.appendChild(sel); sel.style.display = 'none';
    const sync = () => { btn.firstChild.textContent = labelOf(sel); };
    sync(); sel.addEventListener('change', sync); sel._v14sync = sync;
    btn.onclick = () => {
      if (openPop && openPop.wrap === wrap) { closePop(); return; } closePop();
      const pop = document.createElement('div'); pop.className = 'v14-gs-pop';
      [...sel.options].forEach(o => {
        const b = document.createElement('button'); b.type = 'button'; if (o.selected) b.className = 'on';
        const hex = /^#[0-9a-f]{3,8}$/i.test(o.value) ? '<span class="dot" style="background:' + o.value + '"></span>' : '';
        b.innerHTML = hex + '<span>' + esc(o.textContent) + '</span>';
        b.onclick = () => { sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); sync(); closePop(); };
        pop.appendChild(b);
      });
      document.body.appendChild(pop); const r = btn.getBoundingClientRect();
      pop.style.minWidth = r.width + 'px'; pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
      const below = innerHeight - r.bottom; pop.style.top = (below > 220 || below > r.top ? r.bottom + 6 : Math.max(8, r.top - pop.offsetHeight - 6)) + 'px';
      wrap.classList.add('open'); openPop = { pop, wrap };
    };
  }
  setInterval(() => document.querySelectorAll('.v14-gs select').forEach(s => s._v14sync && s._v14sync()), 800);

  /* ====================== 9. GROUPS: member limit + invite links that work ====================== */
  /* route the old invite calls to the new, self-contained SQL functions (falls back to the old ones) */
  if (hasSb() && !sb.__v14rpc) {
    sb.__v14rpc = true; const _rpc = sb.rpc.bind(sb);
    const MAP = { create_group_invite: a => ['v14_create_invite', { gid: String(a.gid), days: a.days, max_uses: a.max_uses == null ? null : a.max_uses }], group_invite_info: a => ['v14_invite_info', { c: a.c }], accept_group_invite: a => ['v14_accept_invite', { c: a.c }], revoke_group_invites: a => ['v14_revoke_invites', { gid: String(a.gid) }] };
    sb.rpc = async function (fn, args, opts) {
      if (MAP[fn]) { const [nf, na] = MAP[fn](args || {}); const r = await _rpc(nf, na, opts); if (!(r && r.error && rpcMissing(r.error))) return r; }
      if (fn === 'my_ban_status') {   // merge the automatic (report) ban into the normal ban screen
        const r = await _rpc(fn, args, opts); if (r && r.data && r.data.banned) return r;
        const a = await _rpc('my_auto_ban_status'); if (a && a.data && a.data.banned) return { data: a.data, error: null };
        return r;
      }
      return _rpc(fn, args, opts);
    };
  }
  try { const _ts = $('group-limit-skip'); if (_ts) _ts.onclick = () => { $('group-limit').value = ''; say('No member limit'); }; } catch (e) { }
  try {
    const _sg = saveGroup;
    saveGroup = async function (e) {
      const lim = parseInt(($('group-limit') || {}).value, 10); const name = (($('group-name') || {}).value || '').trim(); const editing = (typeof editingGroupId !== 'undefined') ? editingGroupId : null;
      const r = await _sg.apply(this, arguments);
      try {
        if (hasSb() && me()) {
          const val = lim >= 2 ? lim : null;
          if (editing) { await sb.from('chat_groups').update({ member_limit: val }).eq('id', editing); }
          else if (val && name) { const { data } = await sb.from('chat_groups').select('id').eq('owner_id', me()).eq('name', name).order('created_at', { ascending: false }).limit(1); if (data && data[0]) await sb.from('chat_groups').update({ member_limit: val }).eq('id', data[0].id); }
        }
      } catch (x) { }
      const gl = $('group-limit'); if (gl) gl.value = '';
      return r;
    };
  } catch (e) { }

  /* ====================== 10. STICKERS ====================== */
  const STK = {
    '😀': '😀😃😄😁😆🥹😅😂🤣🥲😊😇🙂🙃😉😌😍🥰😘😗😙😚😋😛😜🤪😝🤑🤗🤭🤫🤔🫡🤐🤨😐😑😶🫥😏😒🙄😬🤥😌😔😪🤤😴😷🤒🤕🤢🤮🥵🥶🥴😵🤯🤠🥳🥸😎🤓🧐😕🫤😟🙁😮😯😲😳🥺😦😧😨😰😥😢😭😱😖😣😞😓😩😫🥱😤😡😠🤬😈👿💀☠️💩🤡👹👺👻👽👾🤖',
    '❤️': '❤️🧡💛💚💙💜🖤🤍🤎💔❣️💕💞💓💗💖💘💝💟♥️😻💋💌🫶💑👩‍❤️‍👨💏🌹🥀💐🌸🌷🍓🍒🧸🎀',
    '👍': '👍👎👌🤌🤏✌️🤞🫰🤟🤘🤙👈👉👆👇☝️👋🤚🖐️✋🖖👏🙌🫶👐🤲🤝🙏✍️💅💪🦾🦵🦶👀👁️🧠🫀🗣️',
    '🔥': '🔥✨⭐🌟💫⚡💥💢💦💨🎉🎊🎈🎁🏆🥇🥈🥉🏅🎯🎮🎲🎵🎶🎤🎧🎸🥁🎬📸💯✅❌⭕❗❓💤🚀👑💎🔔📣',
    '🐶': '🐶🐱🐭🐹🐰🦊🐻🐼🐨🐯🦁🐮🐷🐸🐵🙈🙉🙊🐔🐧🐦🐤🦆🦅🦉🦇🐺🐗🐴🦄🐝🐛🦋🐌🐞🐢🐍🦖🐙🦑🦀🐠🐬🐳🦈🐘🦒🦓🐪🐑🐐',
    '🍕': '🍕🍔🍟🌭🍿🥓🥚🍳🥞🧇🍞🥐🥨🧀🍗🍖🌮🌯🥙🍜🍝🍣🍱🍤🍙🍚🍰🎂🧁🍩🍪🍫🍬🍭🍦🍨☕🍵🥤🍺🍷🥂🍹🍎🍌🍇🍉🍍🥭🍑🥑🍆🌽',
    '⚽': '⚽🏀🏈⚾🎾🏐🏉🎱🏓🏸🥊🥋⛳🏹🎣🛹⛸️🏂🏄🚴🏊🏋️🤸🧘🏇🎿🚗🚕🚌🏎️🚓🚑🚒🚲🛵✈️🚁🚀🛸⛵🚢🏠🏖️🏔️🌋🗽🗼🎡🎢',
    '🌍': '🌍🌎🌏🌙☀️⛅☁️🌧️⛈️❄️☃️🌈🌊🔥💧🌪️🍀🌴🌵🌻🌺🌼🌳🍁🍄🌾🪐☄️🌠🌌'
  };
  const splitEmoji = s => { try { return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].map(x => x.segment).filter(x => /\p{Extended_Pictographic}/u.test(x)); } catch (e) { return Array.from(s).filter(x => x.trim()); } };
  window.Socio = window.Socio || {}; window.Socio.stickers = STK; window.Socio.splitEmoji = splitEmoji;
  function addStickerTray() {
    const bar = document.querySelector('.dm-input-bar'); if (!bar || $('v14-stk-btn')) return;
    const win = bar.closest('.dm-window'); if (!win) return;
    const btn = document.createElement('button'); btn.type = 'button'; btn.id = 'v14-stk-btn'; btn.className = 'v14-stk-btn'; btn.title = 'Stickers'; btn.innerHTML = '<i class="fa-regular fa-face-smile"></i>';
    const input = $('dm-input'); bar.insertBefore(btn, input);
    const tray = document.createElement('div'); tray.className = 'v14-stk-tray'; tray.id = 'v14-stk-tray'; win.appendChild(tray);
    let cat = Object.keys(STK)[0];
    const draw = () => {
      tray.innerHTML = '<div class="v14-stk-tabs">' + Object.keys(STK).map(c => '<button type="button" data-c="' + c + '" class="' + (c === cat ? 'on' : '') + '">' + c + '</button>').join('') + '</div><div class="v14-stk-grid">' + splitEmoji(STK[cat]).map(e => '<button type="button" data-e="' + e + '">' + e + '</button>').join('') + '</div>';
      tray.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { cat = b.dataset.c; draw(); });
      tray.querySelectorAll('[data-e]').forEach(b => b.onclick = () => { tray.classList.remove('open'); input.value = b.dataset.e; try { sendMessage(); } catch (e) { } });
    };
    btn.onclick = () => { draw(); tray.classList.toggle('open'); };
    document.addEventListener('click', e => { if (!e.target.closest('#v14-stk-tray') && !e.target.closest('#v14-stk-btn')) tray.classList.remove('open'); });
  }
  function bigStickers() {
    document.querySelectorAll('#dm-messages-container .msg-bubble:not([data-v14s])').forEach(b => {
      b.dataset.v14s = '1';
      const t = (b.childNodes[0] && b.childNodes[0].nodeType === 3 ? b.childNodes[0].textContent : (b.querySelector('.msg-text') || b).firstChild && (b.querySelector('.msg-text') || b).firstChild.textContent || '').trim();
      const g = t ? splitEmoji(t) : []; if (t && g.length && g.length <= 3 && g.join('') === t.replace(/\s/g, '')) b.classList.add('v14-sticker');
    });
  }

  /* ====================== 11. API KEYS (Settings → API) ====================== */
  const getKey = () => String(V().apiKey || '').trim();
  const _fetch = window.fetch.bind(window);
  window.fetch = function (url, opts) {
    try {
      if (typeof url === 'string' && /\/api\/ai(\?|$)/.test(url) && opts && typeof opts.body === 'string' && getKey()) { const b = JSON.parse(opts.body); b.apiKey = getKey(); const v = V(); if (v.apiProvider && v.apiProvider !== 'auto') b.provider = v.apiProvider; if (v.apiModel) b.model = v.apiModel; if (v.apiBase) b.baseUrl = v.apiBase; opts = Object.assign({}, opts, { body: JSON.stringify(b) }); }
    } catch (e) { }
    return _fetch(url, opts);
  };
  function wireApi() {
    const inp = $('v14-api-key'); if (!inp || inp.dataset.v14) return; inp.dataset.v14 = '1';
    const st = $('v14-api-status'); const show = t => { if (st) st.textContent = t; };
    const paint = () => { inp.value = getKey(); show(getKey() ? '✅ Your own key is active on this device.' : 'No key saved — Socio uses its shared key (if the owner set one).'); };
    paint(); document.addEventListener('v14:user', paint);
    $('v14-api-eye').onclick = () => { inp.type = inp.type === 'password' ? 'text' : 'password'; };
    $('v14-api-save').onclick = () => { const k = inp.value.trim(); if (k && k.length < 20) { show('That key looks too short.'); return; } V().apiKey = k; save(); show(k ? '✅ Saved on this device.' : 'Key removed.'); };
    $('v14-api-clear').onclick = () => { V().apiKey = ''; inp.value = ''; save(); show('Key removed.'); };
    $('v14-api-get').onclick = e => { e.preventDefault(); window.open('https://aistudio.google.com/apikey', '_blank', 'noopener'); };
    $('v14-api-test').onclick = async () => {
      const k = inp.value.trim(); if (!k) { show('Paste a key first.'); return; } show('Testing…'); const old = V().apiKey; V().apiKey = k;
      try { const { data } = await sb.auth.getSession(); const r = await _fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ((data && data.session && data.session.access_token) || '') }, body: JSON.stringify({ mode: 'autoreply', apiKey: k, messages: [{ role: 'user', text: 'Say hi in 3 words.' }] }) }); const j = await r.json().catch(() => ({})); show(r.ok ? '✅ Key works: ' + String(j.reply || '').slice(0, 60) : '❌ ' + (j.error || 'Key was rejected.')); }
      catch (e) { show('❌ Could not reach the server.'); } V().apiKey = old;
    };
  }

  /* ====================== 12. LANGUAGES (Google Translate does the translating) ====================== */
  const LANGS = [['en', 'English'], ['af', 'Afrikaans'], ['sq', 'Shqip (Albanian)'], ['am', 'አማርኛ (Amharic)'], ['ar', 'العربية (Arabic)'], ['hy', 'Հայերեն (Armenian)'], ['az', 'Azərbaycan'], ['eu', 'Euskara (Basque)'], ['be', 'Беларуская'], ['bn', 'বাংলা (Bengali)'], ['bs', 'Bosanski'], ['bg', 'Български'], ['ca', 'Català'], ['ceb', 'Cebuano'], ['ny', 'Chichewa'], ['zh-CN', '中文 (Simplified Chinese)'], ['zh-TW', '中文 (Traditional Chinese)'], ['co', 'Corsu'], ['hr', 'Hrvatski'], ['cs', 'Čeština'], ['da', 'Dansk'], ['nl', 'Nederlands'], ['eo', 'Esperanto'], ['et', 'Eesti'], ['tl', 'Filipino'], ['fi', 'Suomi'], ['fr', 'Français'], ['fy', 'Frysk'], ['gl', 'Galego'], ['ka', 'ქართული'], ['de', 'Deutsch'], ['el', 'Ελληνικά'], ['gu', 'ગુજરાતી'], ['ht', 'Kreyòl Ayisyen'], ['ha', 'Hausa'], ['haw', 'ʻŌlelo Hawaiʻi'], ['iw', 'עברית (Hebrew)'], ['hi', 'हिन्दी (Hindi)'], ['hmn', 'Hmong'], ['hu', 'Magyar'], ['is', 'Íslenska'], ['ig', 'Igbo'], ['id', 'Bahasa Indonesia'], ['ga', 'Gaeilge'], ['it', 'Italiano'], ['ja', '日本語 (Japanese)'], ['jw', 'Basa Jawa'], ['kn', 'ಕನ್ನಡ'], ['kk', 'Қазақша'], ['km', 'ខ្មែរ'], ['rw', 'Kinyarwanda'], ['ko', '한국어 (Korean)'], ['ku', 'Kurdî'], ['ky', 'Кыргызча'], ['lo', 'ລາວ'], ['la', 'Latina'], ['lv', 'Latviešu'], ['lt', 'Lietuvių'], ['lb', 'Lëtzebuergesch'], ['mk', 'Македонски'], ['mg', 'Malagasy'], ['ms', 'Bahasa Melayu'], ['ml', 'മലയാളം'], ['mt', 'Malti'], ['mi', 'Māori'], ['mr', 'मराठी'], ['mn', 'Монгол'], ['my', 'မြန်မာ'], ['ne', 'नेपाली'], ['no', 'Norsk'], ['or', 'ଓଡ଼ିଆ'], ['ps', 'پښتو'], ['fa', 'فارسی (Persian)'], ['pl', 'Polski'], ['pt', 'Português'], ['pa', 'ਪੰਜਾਬੀ'], ['ro', 'Română'], ['ru', 'Русский'], ['sm', 'Gagana Samoa'], ['gd', 'Gàidhlig'], ['sr', 'Српски'], ['st', 'Sesotho'], ['sn', 'Shona'], ['sd', 'سنڌي'], ['si', 'සිංහල'], ['sk', 'Slovenčina'], ['sl', 'Slovenščina'], ['so', 'Soomaali'], ['es', 'Español'], ['su', 'Basa Sunda'], ['sw', 'Kiswahili'], ['sv', 'Svenska'], ['tg', 'Тоҷикӣ'], ['ta', 'தமிழ்'], ['tt', 'Татар'], ['te', 'తెలుగు'], ['th', 'ไทย'], ['tr', 'Türkçe'], ['tk', 'Türkmen'], ['uk', 'Українська'], ['ur', 'اردو (Urdu)'], ['ug', 'ئۇيغۇرچە'], ['uz', 'Oʻzbek'], ['vi', 'Tiếng Việt'], ['cy', 'Cymraeg'], ['xh', 'isiXhosa'], ['yi', 'ייִדיש'], ['yo', 'Yorùbá'], ['zu', 'isiZulu']];
  const RTL = ['ar', 'iw', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi'];
  const curLang = () => LS.get('lang', 'en');
  function setCookie(v) { const d = location.hostname; ['', ';domain=' + d, ';domain=.' + d].forEach(x => { document.cookie = 'googtrans=' + v + ';path=/' + x + (v ? '' : ';expires=Thu, 01 Jan 1970 00:00:00 GMT'); }); }
  function loadGT() {
    if ($('v14-gt')) return; const h = document.createElement('div'); h.id = 'v14-gt'; document.body.appendChild(h);
    window.googleTranslateElementInit = () => { try { new google.translate.TranslateElement({ pageLanguage: 'en', autoDisplay: false }, 'v14-gt'); } catch (e) { } };
    const s = document.createElement('script'); s.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit'; s.async = true; document.head.appendChild(s);
  }
  function applyLang(code) {
    document.documentElement.setAttribute('dir', RTL.includes(code) ? 'rtl' : 'ltr'); document.documentElement.setAttribute('lang', code === 'iw' ? 'he' : code);
    if (code !== 'en') { document.documentElement.classList.add('v14-translated'); loadGT(); }
  }
  function chooseLang(code) {
    LS.set('lang', code);
    if (code === 'en') setCookie(''); else setCookie('/en/' + code);
    location.reload();
  }
  function wireLang() {
    const card = $('v14-lang-card'); if (!card || card.dataset.v14) return; card.dataset.v14 = '1';
    const sel = $('v14-lang'); const list = document.createElement('div'); list.id = 'v14-lang-list'; sel.replaceWith(list);
    const draw = q => {
      const c = curLang(); q = norm(q || '');
      list.innerHTML = LANGS.filter(l => !q || l[1].toLowerCase().includes(q) || l[0].toLowerCase().includes(q)).map(l => '<button type="button" class="notranslate' + (l[0] === c ? ' on' : '') + '" data-l="' + l[0] + '"><span>' + esc(l[1]) + '</span><small>' + (l[0] === c ? '✓ ' : '') + l[0] + '</small></button>').join('') || '<p class="muted-line" style="padding:12px">No language found.</p>';
      list.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { if (b.dataset.l !== curLang()) chooseLang(b.dataset.l); });
    };
    draw(); $('v14-lang-search').oninput = e => draw(e.target.value);
    const n = $('v14-lang-note'); if (n) n.textContent = LANGS.length + ' languages available. Current: ' + ((LANGS.find(l => l[0] === curLang()) || [0, 'English'])[1]) + '. The page reloads when you pick one.';
  }
  if (curLang() !== 'en') applyLang(curLang());

  /* ====================== 13. COLOUR ANIMATION ====================== */
  const ANIM_COLORS = ['#38bdf8', '#a78bfa', '#f472b6', '#fb7185', '#f97316', '#facc15', '#4ade80', '#2dd4bf', '#ffffff'];
  const hexRgb = h => { h = String(h || '').replace('#', ''); if (h.length === 3) h = h.split('').map(x => x + x).join(''); const n = parseInt(h, 16); return isNaN(n) ? '56,189,248' : [(n >> 16) & 255, (n >> 8) & 255, n & 255].join(','); };
  function applyAnim() {
    const a = Object.assign({ on: false, color: '#38bdf8', style: 'aurora', speed: 3 }, V().anim || {});
    let layer = $('v14-anim-layer'); if (!layer) { layer = document.createElement('div'); layer.id = 'v14-anim-layer'; layer.innerHTML = '<i></i><i></i><i></i>'; document.body.prepend(layer); }
    const b = document.body; b.classList.toggle('v14-anim-on', !!a.on);
    ['aurora', 'pulse', 'shift', 'neon'].forEach(s => b.classList.toggle('v14-anim-' + s, !!a.on && a.style === s));
    b.style.setProperty('--v14-rgb', hexRgb(a.color)); b.style.setProperty('--v14-dur', (30 - a.speed * 5) + 's');
    const set = (id, v, p) => { const e = $(id); if (e) e[p || 'value'] = v; };
    set('v14-anim-on', !!a.on, 'checked'); set('v14-anim-color', a.color); set('v14-anim-speed', a.speed);
    const st = $('v14-anim-style'); if (st) { st.value = a.style; st._v14sync && st._v14sync(); }
    const l = $('v14-anim-speed-l'); if (l) l.textContent = ['', 'Very slow', 'Slow', 'Normal', 'Fast', 'Very fast'][a.speed] || 'Normal';
  }
  function wireAnim() {
    const c = $('v14-anim-card'); if (!c || c.dataset.v14) return; c.dataset.v14 = '1';
    const sw = $('v14-anim-swatches'); sw.innerHTML = ANIM_COLORS.map(x => '<button type="button" style="background:' + x + '" data-c="' + x + '" aria-label="' + x + '"></button>').join('');
    const upd = patch => { V().anim = Object.assign({ on: false, color: '#38bdf8', style: 'aurora', speed: 3 }, V().anim || {}, patch); save(); applyAnim(); };
    sw.querySelectorAll('[data-c]').forEach(b => b.onclick = () => upd({ color: b.dataset.c, on: true }));
    $('v14-anim-on').onchange = e => upd({ on: e.target.checked }); $('v14-anim-color').oninput = e => upd({ color: e.target.value, on: true });
    $('v14-anim-style').onchange = e => upd({ style: e.target.value, on: true }); $('v14-anim-speed').oninput = e => upd({ speed: Number(e.target.value) });
    applyAnim();
  }

  /* ====================== 14. LEGENDARY THEME ====================== */
  function legendFx() {
    let cv = $('v14-legend-fx'); if (!cv) { cv = document.createElement('canvas'); cv.id = 'v14-legend-fx'; document.body.prepend(cv); }
    if (cv._run) return; cv._run = true; const x = cv.getContext('2d'); let P = [], bolt = 0, raf = 0;
    const size = () => { cv.width = innerWidth; cv.height = innerHeight; }; size(); window.addEventListener('resize', size);
    for (let i = 0; i < 70; i++) P.push({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, r: Math.random() * 2 + .4, v: Math.random() * .6 + .15, a: Math.random() * 6.28 });
    const loop = () => {
      if (document.body.getAttribute('data-theme') !== 'legendary') { cv._run = false; x.clearRect(0, 0, cv.width, cv.height); return; }
      x.clearRect(0, 0, cv.width, cv.height);
      P.forEach(p => { p.y -= p.v; p.a += .03; if (p.y < -5) { p.y = cv.height + 5; p.x = Math.random() * cv.width; } const al = .35 + Math.sin(p.a) * .3; x.beginPath(); x.fillStyle = 'rgba(147,197,253,' + al + ')'; x.shadowColor = '#38bdf8'; x.shadowBlur = 10; x.arc(p.x, p.y, p.r, 0, 6.28); x.fill(); });
      x.shadowBlur = 0;
      if (!bolt && Math.random() < .004) bolt = 12;
      if (bolt) { bolt--; let px = Math.random() * cv.width, py = 0; x.strokeStyle = 'rgba(186,230,253,' + (bolt / 14) + ')'; x.lineWidth = 2; x.shadowColor = '#38bdf8'; x.shadowBlur = 18; x.beginPath(); x.moveTo(px, py); while (py < cv.height * .45) { px += (Math.random() - .5) * 60; py += 30 + Math.random() * 30; x.lineTo(px, py); } x.stroke(); x.shadowBlur = 0; }
      requestAnimationFrame(loop);
    };
    loop();
  }
  function legendIntro() {
    if (document.body.classList.contains('reduce-motion')) return;
    const o = document.createElement('div'); o.id = 'v14-legend-intro'; o.innerHTML = '<canvas></canvas><div class="ring"></div><div class="ring r2"></div><div class="ring r3"></div><div class="word">Cobalt Royale</div>'; document.body.appendChild(o);
    const cv = o.querySelector('canvas'); cv.width = innerWidth; cv.height = innerHeight; const x = cv.getContext('2d'); const cx = cv.width / 2, cy = cv.height / 2;
    const S2 = Array.from({ length: 160 }, () => { const a = Math.random() * 6.28, s = Math.random() * 9 + 2; return { x: cx, y: cy, vx: Math.cos(a) * s, vy: Math.sin(a) * s, l: 1, r: Math.random() * 3 + 1 }; });
    let t = 0; const step = () => { t++; x.clearRect(0, 0, cv.width, cv.height); S2.forEach(p => { p.x += p.vx; p.y += p.vy; p.vx *= .985; p.vy *= .985; p.l -= .011; if (p.l > 0) { x.globalAlpha = p.l; x.fillStyle = Math.random() < .5 ? '#7dd3fc' : '#e0f2fe'; x.shadowColor = '#38bdf8'; x.shadowBlur = 12; x.beginPath(); x.arc(p.x, p.y, p.r, 0, 6.28); x.fill(); } }); if (t < 110 && o.isConnected) requestAnimationFrame(step); }; step();
    setTimeout(() => o.remove(), 3100);
  }
  let applyingLegend = false;
  try {
    const _st = setTheme;
    setTheme = function (theme) {
      if (theme === 'legendary') {
        _st.call(this, 'dark'); document.body.setAttribute('data-theme', 'legendary'); LS.set('legend', true);
        document.querySelectorAll('.theme-choice').forEach(b => b.classList.toggle('selected', /legendary/.test(b.getAttribute('onclick') || '')));
        const b = document.querySelector('.v14-legend-choice'); if (b) { b.classList.remove('burst'); void b.offsetWidth; b.classList.add('burst'); }
        if (!applyingLegend) legendIntro(); legendFx(); return;
      }
      LS.set('legend', false); return _st.apply(this, arguments);
    };
  } catch (e) { }
  function restoreLegend() { if (LS.get('legend', false)) { applyingLegend = true; try { setTheme('legendary'); } catch (e) { } applyingLegend = false; } }

  /* ====================== 15. REELS ====================== */
  const keyInfo = key => {
    const k = String(key || ''); const id = k.slice(2);
    if (k.startsWith('n:')) { const po = (typeof netPosts !== 'undefined' ? netPosts : []).find(p => String(p.id) === id); return { mine: false, db: id, po }; }
    const po = (appData.posts || []).find(p => String(p.id) === id); return { mine: true, db: po && (po.dbId || po.db_id), po };
  };
  /* unmuted playback (falls back to muted only if the browser refuses) */
  const _play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    const p = _play.apply(this, arguments);
    if (this.classList && this.classList.contains('reel-video') && p && p.catch) {
      if (this.dataset.v14u !== '1') { this.dataset.v14u = '1'; this.muted = false; }
      return p.catch(err => { if (err && err.name === 'NotAllowedError' && !this.muted) { this.muted = true; syncSpeaker(this); say('Tap the speaker to turn the sound on'); return _play.apply(this, arguments); } throw err; });
    }
    return p;
  };
  function syncSpeaker(v) { const c = v.closest('.reel-card'); const i = c && c.querySelector('.fa-volume-xmark,.fa-volume-high'); if (i) { i.className = v.muted ? 'fa-solid fa-volume-xmark' : 'fa-solid fa-volume-high'; } }
  const seen = new Set();
  function onReelPlaying(e) {
    const v = e.target; if (!v.classList || !v.classList.contains('reel-video')) return; syncSpeaker(v);
    const c = v.closest('.reel-card'); if (!c || seen.has(c.dataset.key)) return; seen.add(c.dataset.key);
    const ki = keyInfo(c.dataset.key); if (!ki.mine && ki.db && hasSb()) sb.rpc('v14_record_view', { pid: String(ki.db) }).then(() => { }, () => { });
  }
  document.addEventListener('playing', onReelPlaying, true);

  let reelTab = 'foryou'; let followerSet = null;
  async function myFollowers() {
    if (followerSet) return followerSet;
    try { const { data } = await sb.from('follows').select('follower_id').eq('following_id', me()); const ids = (data || []).map(r => r.follower_id); await fetchProfiles(ids); followerSet = new Set(ids.map(i => norm((profById[i] || {}).username))); } catch (e) { followerSet = new Set(); }
    return followerSet;
  }
  async function applyReelTab() {
    const c = $('reels-container'); if (!c) return;
    const fing = new Set((appData.following || []).map(norm)); const fers = reelTab === 'followers' ? await myFollowers() : null;
    let shown = 0;
    c.querySelectorAll('.reel-card').forEach(card => {
      const u = norm((card.querySelector('.reel-overlay strong') || {}).textContent); const mine = u === norm(myUser());
      let ok = true; if (reelTab === 'following') ok = !mine && fing.has(u); else if (reelTab === 'followers') ok = !mine && fers.has(u);
      card.style.display = ok ? '' : 'none'; if (ok) shown++;
    });
    let em = $('v14-reel-empty'); if (em) em.remove();
    if (!shown && reelTab !== 'foryou' && c.querySelector('.reel-card')) { em = document.createElement('div'); em.id = 'v14-reel-empty'; em.className = 'v14-reel-empty'; em.textContent = reelTab === 'following' ? 'No reels yet from people you follow.' : 'No reels yet from your followers.'; c.appendChild(em); }
  }
  function reelTabs() {
    const c = $('reels-container'); if (!c || $('v14-reel-tabs')) return;
    const t = document.createElement('div'); t.id = 'v14-reel-tabs'; t.className = 'v14-reel-tabs';
    t.innerHTML = [['foryou', 'For you'], ['following', 'Following'], ['followers', 'Followers']].map(x => '<button type="button" data-t="' + x[0] + '" class="' + (x[0] === reelTab ? 'on' : '') + '">' + x[1] + '</button>').join('');
    t.querySelectorAll('button').forEach(b => b.onclick = () => { reelTab = b.dataset.t; t.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); applyReelTab(); });
    c.parentNode.insertBefore(t, c);
  }
  function decorateReels() {
    reelTabs();
    document.querySelectorAll('#reels-container .reel-card:not([data-v14])').forEach(card => {
      card.dataset.v14 = '1'; const ki = keyInfo(card.dataset.key); const side = card.querySelector('.reel-side-actions'); if (!side) return;
      const v = card.querySelector('video'); if (v) { v.muted = false; v.dataset.v14u = '1'; }
      if (ki.mine && ki.db) {
        const mk = (icon, title, fn, count) => { const d = document.createElement('div'); d.className = 'reel-act'; d.innerHTML = '<div class="reel-action-btn" title="' + title + '"><i class="' + icon + '"></i></div>' + (count ? '<span class="reel-count">' + count + '</span>' : ''); d.firstChild.onclick = fn; return d; };
        const off = ki.po && ki.po.allow_comments === false;
        const eye = mk('fa-regular fa-eye', 'Who watched', () => showViewers(ki.db), ''); const cm = mk(off ? 'fa-solid fa-comment-slash' : 'fa-regular fa-comment-dots', 'Turn comments on/off', async function () {
          const now = !(ki.po && ki.po.allow_comments === false); const { error } = await sb.from('posts').update({ allow_comments: !now }).eq('id', ki.db); if (error) { say(error.message); return; }
          if (ki.po) ki.po.allow_comments = !now; say(now ? 'Comments turned off for this reel' : 'Comments turned on'); cm.querySelector('i').className = now ? 'fa-solid fa-comment-slash' : 'fa-regular fa-comment-dots'; card.classList.toggle('v14-cm-off', now);
        }, '');
        side.prepend(cm); side.prepend(eye); if (off) card.classList.add('v14-cm-off');
      } else if (ki.po && ki.po.allow_comments === false) {
        const cb = [...side.querySelectorAll('.reel-act')].find(a => a.querySelector('.fa-comment')); if (cb) cb.style.display = 'none';
      }
    });
    applyReelTab();
  }
  async function showViewers(dbId) {
    const sh = S.sheet('Who watched this reel', '<div id="v14-vw"><p class="muted-line">Loading…</p></div>', { cls: 'sx-small' }); const box = sh.body.querySelector('#v14-vw');
    const { data, error } = await sb.rpc('v14_post_viewers', { pid: String(dbId) });
    if (error) { box.innerHTML = '<p class="muted-line">' + esc(rpcMissing(error) ? 'Run supabase-v14.sql first.' : error.message) + '</p>'; return; }
    box.innerHTML = '<p class="muted-line"><strong>' + data.length + '</strong> viewer' + (data.length === 1 ? '' : 's') + '</p>' + (data.length ? data.map(v => '<div class="v14-viewers-row"><img alt="" src="' + esc(v.avatar_url || '/assets/logo.svg') + '"><div><strong>' + esc(v.name || v.username || 'User') + '</strong><small>@' + esc(v.username || '') + ' · ' + v.views + ' view' + (v.views === 1 ? '' : 's') + '</small></div></div>').join('') : '<div class="empty-state">No views yet.</div>');
  }
  /* share a reel with friends */
  shareReel = async function (btn) {
    const card = btn.closest('.reel-card'); const ki = keyInfo(card && card.dataset.key); const po = ki.po || {};
    const code = po.video_code || po.videoCode; const link = code ? location.origin + '/video/' + code : location.origin + '/reels';
    const people = new Map(); (appData.following || []).forEach(u => people.set(norm(u), 1)); Object.keys(FR.friends).forEach(u => people.set(u, 1)); (appData.followers || []).forEach(u => people.set(norm(u), 1));
    people.delete(norm(myUser()));
    const names = [...people.keys()]; const profs = []; for (const n of names) { try { const p = await profileByUsername(n); if (p) profs.push(p); } catch (e) { } }
    const sh = S.sheet('Share reel with friends', '<div id="v14-sh">' + (profs.length ? profs.map(p => '<label class="v14-pick-row"><input type="checkbox" value="' + p.id + '" data-u="' + esc(p.username) + '"><img alt="" src="' + esc(typeof avatarOf === 'function' ? avatarOf(p) : '/assets/logo.svg') + '"><span><strong>' + esc(p.name || p.username) + '</strong><br><small class="muted-line">@' + esc(p.username) + '</small></span></label>').join('') : '<div class="empty-state">Follow or befriend someone first.</div>') + '</div><div class="sx-actions"><button class="btn btn-secondary" id="v14-sh-copy"><i class="fa-solid fa-link"></i> Copy link</button><button class="btn" id="v14-sh-send">Send</button></div>', { cls: 'sx-small' });
    sh.body.querySelector('#v14-sh-copy').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(link); say('Link copied'); };
    sh.body.querySelector('#v14-sh-send').onclick = async () => {
      const picked = [...sh.body.querySelectorAll('input:checked')]; if (!picked.length) { say('Pick at least one friend'); return; }
      let ok = 0, fail = 0; const who = (card.querySelector('.reel-overlay strong') || {}).textContent || '';
      for (const c of picked) { const r = await sb.from('messages').insert({ sender_id: me(), recipient_id: c.value, kind: 'text', body: '🎬 Reel ' + who + '\n' + link }); if (r.error) { fail++; if (/private_account/.test(r.error.message || '')) say(PRIV_MSG(c.dataset.u)); } else ok++; }
      sh.close(); say(ok ? 'Reel sent to ' + ok + ' friend' + (ok === 1 ? '' : 's') + (fail ? ' (' + fail + ' could not receive it)' : '') : 'Could not send the reel');
    };
  };
  try { const _rr = renderReels; renderReels = function () { const r = _rr.apply(this, arguments); setTimeout(decorateReels, 0); return r; }; } catch (e) { }

  /* ====================== 16. WATERMARK ON DOWNLOADS ====================== */
  const WM_TEXT = () => 'Socio · @' + (myUser() || 'socio');
  let wmLogo = null; const logoImg = () => new Promise(res => { if (wmLogo) return res(wmLogo); const i = new Image(); i.onload = () => res(wmLogo = i); i.onerror = () => res(null); i.src = '/assets/ama-logo.png'; });
  async function stamp(ctx, w, h) {
    const s = Math.max(14, Math.round(Math.min(w, h) * 0.04)); const l = await logoImg(); ctx.save(); ctx.globalAlpha = .85; ctx.font = '700 ' + s + 'px system-ui,Arial'; ctx.textBaseline = 'middle';
    const t = WM_TEXT(); const tw = ctx.measureText(t).width; const pad = s * .6; const bw = tw + pad * 2 + (l ? s * 1.5 : 0); const bh = s * 1.9; const x = w - bw - pad, y = h - bh - pad;
    ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, bw, bh, bh / 2) : ctx.rect(x, y, bw, bh); ctx.fill();
    let tx = x + pad; if (l) { const lh = s * 1.3; ctx.drawImage(l, tx, y + (bh - lh) / 2, lh * l.width / l.height, lh); tx += s * 1.5; }
    ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 4; ctx.fillText(t, tx, y + bh / 2 + 1); ctx.restore();
  }
  const saveBlob = (blob, name) => { const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = name; a.dataset.v14 = '1'; document.body.appendChild(a); _aclick.call(a); setTimeout(() => { a.remove(); URL.revokeObjectURL(u); }, 4000); };
  async function wmImage(blob, name) {
    const u = URL.createObjectURL(blob); const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
    const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight; const x = cv.getContext('2d'); x.drawImage(img, 0, 0); await stamp(x, cv.width, cv.height); URL.revokeObjectURL(u);
    const out = await new Promise(r => cv.toBlob(r, 'image/jpeg', .93)); saveBlob(out, name.replace(/\.\w+$/, '') + '-socio.jpg');
  }
  async function wmVideo(blob, name) {
    if (!window.MediaRecorder) { say('This browser cannot add the watermark to videos — please use Chrome, Edge, Firefox or Safari 14.1+.'); return; }
    const u = URL.createObjectURL(blob); const v = document.createElement('video'); v.src = u; v.muted = false; v.playsInline = true; v.crossOrigin = 'anonymous'; v.volume = 1;
    await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = rej; });
    const cv = document.createElement('canvas'); cv.width = v.videoWidth || 720; cv.height = v.videoHeight || 1280; const x = cv.getContext('2d');
    const stream = cv.captureStream(30); try { const cap = v.captureStream ? v.captureStream() : v.mozCaptureStream(); cap.getAudioTracks().forEach(t => stream.addTrack(t)); } catch (e) { }
    const mt = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find(t => MediaRecorder.isTypeSupported(t)) || ''; const rec = new MediaRecorder(stream, mt ? { mimeType: mt } : undefined); const chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    const done = new Promise(r => rec.onstop = r); rec.start(500); await v.play(); let stop = false;
    const frame = async () => { if (stop) return; x.drawImage(v, 0, 0, cv.width, cv.height); await stamp(x, cv.width, cv.height); if (v.duration) { const p = Math.round(v.currentTime / v.duration * 100); if (p % 10 === 0 && p !== frame.p) { frame.p = p; say('Adding watermark… ' + p + '%'); } } v.requestVideoFrameCallback ? v.requestVideoFrameCallback(frame) : requestAnimationFrame(frame); };
    frame(); await new Promise(r => v.onended = r); stop = true; rec.stop(); await done; URL.revokeObjectURL(u);
    const ext = /mp4/.test(mt) ? 'mp4' : 'webm'; saveBlob(new Blob(chunks, { type: mt || 'video/webm' }), name.replace(/\.\w+$/, '') + '-socio.' + ext); say('Saved with the Socio watermark');
  }
  const _aclick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    const a = this;
    if (a.dataset.v14 === '1' || !a.hasAttribute('download') || !a.href || /^(data:|javascript:)/.test(a.href) || a.hasAttribute('data-nowm')) return _aclick.apply(a, arguments);
    const href = a.href, name = a.getAttribute('download') || 'socio-download';
    (async () => {
      let blob; try { const r = await fetch(href); blob = await r.blob(); } catch (e) { return _aclick.call(a); }
      try { if (/^image\//.test(blob.type) && !/svg/.test(blob.type)) { await wmImage(blob, name); } else if (/^video\//.test(blob.type)) { say('Preparing your video with the watermark…'); await wmVideo(blob, name); } else { saveBlob(blob, name); } }
      catch (e) { say('Could not add the watermark — download cancelled.'); }
    })();
  };

  /* ====================== 17. ONLINE EMOJI ====================== */
  const EMOJIS = ['🟢', '😁', '🫣', '😎', '🔥', '💚', '⭐', '🌈', '🚀', '👑', '🎧', '✨'];
  let presCh = null, lastTrack = null;
  if (hasSb() && !sb.__v14ch) {
    sb.__v14ch = true; const _ch = sb.channel.bind(sb);
    sb.channel = function (name) {
      const ch = _ch.apply(sb, arguments);
      if (/presence/i.test(String(name))) { presCh = ch; const _tr = ch.track.bind(ch); ch.track = function (p) { lastTrack = p; return _tr(Object.assign({}, p, { e: V().onlineEmoji || '' })); }; }
      return ch;
    };
  }
  function paintEmoji() {
    if (!presCh) return; let st = {}; try { st = presCh.presenceState(); } catch (e) { return; }
    const emo = {}; Object.keys(st).forEach(id => { const arr = st[id] || []; const last = arr[arr.length - 1]; if (last && last.e) { const p = profById[id]; if (p) emo[norm(p.username)] = last.e; } });
    const hk = (() => { try { return norm(conversationKey()); } catch (e) { return ''; } })();
    document.querySelectorAll('.v13-dot').forEach(d => {
      if (hk && d.closest('.dm-window-header')) { const e = hk === norm(myUser()) ? V().onlineEmoji : emo[hk]; if (e && e !== '🟢' && d.classList.contains('on')) d.dataset.emoji = e; else delete d.dataset.emoji; return; }
      const row = d.closest('[data-key],[data-user]'); let u = row && norm(row.dataset.key || row.dataset.user);
      if (!u) { const w = d.closest('#dm-active-header,.dm-header,#view-userprofile'); u = norm(w && ((w.querySelector('#dm-active-name,[data-user]') || {}).textContent || '')); }
      const mine = u && u === norm(myUser()); const e = mine ? V().onlineEmoji : emo[u];
      if (e && e !== '🟢' && d.classList.contains('on')) d.dataset.emoji = e; else delete d.dataset.emoji;
    });
  }
  setInterval(paintEmoji, 1200);
  new MutationObserver(() => { clearTimeout(paintEmoji.t); paintEmoji.t = setTimeout(paintEmoji, 80); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  function wireOnline() {
    const box = $('v14-online-emojis'); if (!box || box.dataset.v14) return; box.dataset.v14 = '1';
    const draw = () => { const cur = V().onlineEmoji || '🟢'; box.innerHTML = EMOJIS.map(e => '<button type="button" data-e="' + e + '" class="' + (e === cur ? 'on' : '') + '">' + e + '</button>').join(''); box.querySelectorAll('button').forEach(b => b.onclick = () => set(b.dataset.e === '🟢' ? '' : b.dataset.e)); };
    const set = e => { V().onlineEmoji = e; save(); draw(); try { if (presCh && lastTrack) presCh.track(lastTrack); } catch (x) { } paintEmoji(); say(e ? 'Online emoji: ' + e : 'Back to the green dot'); };
    draw(); $('v14-online-custom').onchange = e => { const g = splitEmoji(e.target.value)[0]; if (g) set(g); e.target.value = ''; }; $('v14-online-reset').onclick = () => set('');
    document.addEventListener('v14:user', draw);
  }

  /* ====================== 18. CROWN AFTER 100 LOGIN DAYS ====================== */
  const crownCache = {};
  async function touchLogin() {
    if (!hasSb() || !me()) return; try { const { data, error } = await sb.rpc('v14_touch_login'); if (!error && data) { crownCache[me()] = data; decorateCrown(); } } catch (e) { }
  }
  async function crownFor(id) {
    if (crownCache[id]) return crownCache[id]; try { const { data } = await sb.from('profiles').select('crown,login_days').eq('id', id).maybeSingle(); crownCache[id] = { crown: !!(data && data.crown), days: (data && data.login_days) || 0 }; } catch (e) { crownCache[id] = { crown: false, days: 0 }; }
    return crownCache[id];
  }
  async function decorateCrown() {
    for (const [paneId, own] of [['view-profile', true], ['view-userprofile', false]]) {
      const pane = $(paneId); if (!pane || !pane.offsetParent) continue;
      const av = pane.querySelector('.profile-main img.avatar, .profile-header img.avatar, .card > img.avatar, img.avatar'); if (!av) continue;
      let id = own ? me() : null; if (!own) { const u = norm((pane.querySelector('h2') || {}).textContent) ; const un = norm((pane.querySelector('.profile-username,.pf-user,small') || {}).textContent) ; const p = (typeof profByName !== 'undefined' && (profByName[un] || profByName[u])) || null; id = p && p.id; if (!id) continue; }
      const info = await crownFor(id); const key = id + ':' + (info.crown ? 1 : 0) + ':' + info.days;
      if (pane.dataset.v14c === key && pane.querySelector('.v14-days-chip,.v14-crown')) continue; pane.dataset.v14c = key;
      pane.querySelectorAll('.v14-crown,.v14-crown-chip,.v14-days-chip').forEach(n => n.remove());
      if (info.crown) {
        if (!av.parentElement.classList.contains('v14-crown-wrap')) { const w = document.createElement('span'); w.className = 'v14-crown-wrap'; av.parentNode.insertBefore(w, av); w.appendChild(av); }
        const c = document.createElement('i'); c.className = 'fa-solid fa-crown v14-crown'; av.parentElement.appendChild(c);
        const h = pane.querySelector('h2'); if (h) { const ch = document.createElement('span'); ch.className = 'v14-crown-chip'; ch.innerHTML = '<i class="fa-solid fa-crown"></i> King'; h.appendChild(ch); }
      } else if (own && info.days) { const h = pane.querySelector('h2'); if (h) { const d = document.createElement('span'); d.className = 'v14-days-chip'; d.innerHTML = '<i class="fa-solid fa-calendar-check"></i> ' + info.days + '/100 days'; h.appendChild(d); } }
    }
  }

  /* ====================== 19. ADMIN: automatic bans ====================== */
  async function wireAdmin() {
    const card = $('v14-admin-card'); if (!card || !hasSb() || !me()) return;
    let admin = false; try { const r = await sb.rpc('is_admin'); admin = !!r.data; } catch (e) { }
    card.style.display = admin ? '' : 'none'; if (!admin) return;
    const list = $('v14-admin-list'); const draw = async () => {
      const { data, error } = await sb.rpc('admin_list_auto_bans'); if (error) { list.innerHTML = '<p class="muted-line">' + esc(rpcMissing(error) ? 'Run supabase-v14.sql first.' : error.message) + '</p>'; return; }
      list.innerHTML = (data || []).length ? data.map(b => '<div class="v14-admin-row"><span><strong>@' + esc(b.username || b.user_id) + '</strong><br><small class="muted-line">' + (b.until ? 'until ' + new Date(b.until).toLocaleDateString() : 'permanent') + '</small></span><button class="btn btn-secondary" data-un="' + b.user_id + '">Unban</button></div>').join('') : '<p class="muted-line">No automatic bans right now.</p>';
      list.querySelectorAll('[data-un]').forEach(x => x.onclick = () => unban(x.dataset.un));
    };
    const unban = async id => { const { error } = await sb.rpc('admin_unban_user', { uid: id }); if (error) { say(error.message); return; } say('Account unbanned'); draw(); };
    if (!card.dataset.v14) { card.dataset.v14 = '1'; $('v14-admin-unban').onclick = async () => { const u = norm($('v14-admin-user').value); if (!u) return; const p = await profileByUsername(u); if (!p) { say('User not found'); return; } $('v14-admin-user').value = ''; unban(p.id); }; }
    draw();
  }

  /* ====================== 20. VERIFICATION IS GONE ====================== */
  const killVerify = () => document.querySelectorAll('[onclick*="verify"],[onclick*="Verification"],#verify-btn,.verify-request').forEach(e => e.remove());

  /* ====================== INIT ====================== */
  function perUser() { try { applyAnim(); wireApi(); wireLang(); wireAnim(); wireOnline(); document.dispatchEvent(new Event('v14:user')); } catch (e) { } }
  function tick() {
    try { dropFeatured(); addTrendBtn(); decorateFollowers(); addStickerTray(); bigStickers(); hideSelfChat(); killVerify(); decorateCrown(); chatAppButton();
      document.querySelectorAll('.sx-overlay select.form-control,.modal-overlay select.form-control,#view-settings select.form-control,.cz-row select').forEach(enhanceSelect); } catch (e) { }
  }
  new MutationObserver(() => { clearTimeout(tick.t); tick.t = setTimeout(tick, 120); }).observe(document.body, { childList: true, subtree: true });
  try { const _ab = S.afterBoot; } catch (e) { }
  function afterLogin() { perUser(); restoreLegend(); loadFR(); loadBotsNav(); touchLogin(); wireAdmin(); tick(); }
  try { const _be = bootApp; bootApp = async function () { const r = await _be.apply(this, arguments); setTimeout(afterLogin, 400); return r; }; } catch (e) { }
  try { const _sv = switchView; switchView = function (v) { const r = _sv.apply(this, arguments); setTimeout(() => { if (v === 'friends') { loadFR(); decorateFollowers(); } if (v === 'reels') decorateReels(); if (v === 'settings') { perUser(); wireAdmin(); } tick(); }, 60); return r; }; } catch (e) { }
  onReady(() => { restoreLegend(); applyAnim(); tick(); });
})();
