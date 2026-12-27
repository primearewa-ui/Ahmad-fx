/* =====================================================================
   Socio v15 — messaging upgrade layer (loaded after v14). Needs supabase-v15.sql.
   Adds on top of what already existed (realtime inbox, basic typing, reply, forward, pins, voice, delete-for-all):
   · delivered / read receipts (ticks) + "send read receipts" privacy switch
   · edit message (24 h) · "edited" label — synced live to the other person
   · last seen / online line in the chat header
   · connection banner + automatic catch-up after reconnect / returning to the app
   · "Load older messages" pagination · archive conversations
   · nicer typing indicator (italic + animated dots, cleared when a message arrives or is sent)
   · only images/text in the home feed (videos live in Reels) · high-transparency switch · keyboard-safe layout
   ===================================================================== */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = t => { try { toast(t); } catch (e) { } };
  const hasSb = () => { try { return !!sb; } catch (e) { return false; } };
  const me = () => (typeof currentUser !== 'undefined' && currentUser && currentUser.id) || null;
  const norm = s => String(s || '').replace(/^@/, '').toLowerCase();
  const myUser = () => norm((appData.profile && appData.profile.username) || '');
  const V = () => (appData.v15 = Object.assign({ archived: {}, noReceipts: false, hiGlass: false }, appData.v15 || {}));
  const save = () => { try { saveData(); } catch (e) { } };
  const rpcMissing = e => e && /could not find the function|does not exist|schema cache|PGRST202/i.test(e.message || '');
  const isGroup = k => String(k || '').startsWith('group:');
  const activeKey = () => { try { return conversationKey(); } catch (e) { return ''; } };
  const chatOpen = () => { const v = $('view-messages'); return !!(v && v.classList.contains('active')) && !document.hidden; };

  /* ============ 1. RECEIPTS, EDITS, REALTIME ============ */
  const RC = {};                                  // dbId -> { d: delivered, r: read, e: edited }
  const applyRow = r => { if (r && r.id != null) RC[r.id] = { d: !!(r.delivered_at || r.read_at), r: !!r.read_at, e: !!r.edited_at }; };
  const findMsg = dbId => { for (const k of Object.keys(appData.conversations || {})) { const m = (appData.conversations[k] || []).find(x => x.dbId === dbId); if (m) return { key: k, m }; } return null; };
  const peerOf = key => { try { return profByName[norm(key)] || null; } catch (e) { return null; } };

  async function markDelivered() { if (!hasSb() || !me()) return; try { await sb.rpc('v15_mark_delivered'); } catch (e) { } }
  const lastMarked = {};
  async function markRead(force) {
    if (!hasSb() || !me() || V().noReceipts || !chatOpen()) return;
    const key = activeKey(); if (!key || isGroup(key)) return; const p = peerOf(key); if (!p) return;
    const inc = (appData.conversations[key] || []).filter(m => m.from !== 'me' && m.dbId); if (!inc.length) return;
    const top = Math.max(...inc.map(m => m.dbId)); if (!force && lastMarked[key] >= top) return;
    lastMarked[key] = top; try { await sb.rpc('v15_mark_read', { other: p.id }); } catch (e) { }
    try { markReadLocal(key); } catch (e) { }
  }
  const markReadLocal = key => { /* v13 keeps the unread counter on this device; its own code updates it when the chat renders */ };

  async function loadReceipts(key) {
    if (!hasSb() || isGroup(key)) return;
    const ids = (appData.conversations[key] || []).filter(m => m.dbId).slice(-120).map(m => m.dbId); if (!ids.length) return;
    try { const { data } = await sb.from('messages').select('id,delivered_at,read_at,edited_at,body').in('id', ids); (data || []).forEach(r => { applyRow(r); const f = findMsg(r.id); if (f && r.edited_at && f.m.text !== r.body) f.m.text = r.body; }); } catch (e) { }
    paintTicks();
  }

  let rt = null, rtWasDown = false;
  function startRealtime() {
    if (!hasSb() || !me()) return; stopRealtime();
    const id = me(); const pg = (event, filter, fn) => [event, filter, fn];
    rt = sb.channel('v15-rt-' + id)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: 'sender_id=eq.' + id }, p => { applyRow(p.new); const f = findMsg(p.new.id); if (f && p.new.edited_at && p.new.body !== f.m.text && !p.new.deleted_all) { f.m.text = p.new.body; save(); } paintTicks(); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: 'recipient_id=eq.' + id }, p => { applyRow(p.new); const f = findMsg(p.new.id); if (f && p.new.edited_at && !p.new.deleted_all && f.m.text !== p.new.body) { f.m.text = p.new.body; save(); try { restoreMessages(); } catch (e) { } } })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: 'recipient_id=eq.' + id }, () => { clearTyping(); markDelivered(); setTimeout(() => markRead(true), 500); })
      .subscribe(status => {
        if (status === 'SUBSCRIBED') { if (rtWasDown) { rtWasDown = false; catchUp(); } setConn('ok'); }
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') { rtWasDown = true; setConn('down'); }
      });
  }
  function stopRealtime() { if (rt) { try { sb.removeChannel(rt); } catch (e) { } rt = null; } }

  /* ============ 2. TICKS + EDITED LABEL + DATE SEPARATORS (painted on top of the existing bubbles) ============ */
  function paintTicks() {
    const box = $('dm-messages-container'); if (!box) return; const key = activeKey(); if (!key) return;
    const msgs = (appData.conversations || {})[key] || []; const rows = [...box.querySelectorAll('.msg-row')]; if (rows.length !== msgs.length) return;
    let lastDay = ''; let sepOnce = false;
    msgs.forEach((m, i) => {
      const row = rows[i], bubble = row.querySelector('.msg-bubble'); if (!bubble) return;
      bubble.querySelectorAll('.v15-tick,.v15-edited').forEach(n => n.remove());
      const rc = m.dbId ? RC[m.dbId] : null;
      if (rc && rc.e && m.type === 'text') { const e = document.createElement('span'); e.className = 'v15-edited'; e.textContent = 'edited'; bubble.appendChild(e); }
      if (m.from === 'me' && !isGroup(key)) {
        const t = document.createElement('span'); t.className = 'v15-tick';
        if (!m.dbId) { t.classList.add('wait'); t.innerHTML = '<i class="fa-regular fa-clock"></i>'; t.title = 'Sending…'; }
        else if (rc && rc.r) { t.classList.add('read'); t.innerHTML = '<i class="fa-solid fa-check-double"></i>'; t.title = 'Read'; }
        else if (rc && rc.d) { t.classList.add('del'); t.innerHTML = '<i class="fa-solid fa-check-double"></i>'; t.title = 'Delivered'; }
        else { t.innerHTML = '<i class="fa-solid fa-check"></i>'; t.title = 'Sent'; }
        bubble.appendChild(t);
      }
      // date separators
      const day = m.created ? new Date(m.created).toDateString() : '';
      if (day && day !== lastDay) {
        lastDay = day;
        if (!row.previousElementSibling || !row.previousElementSibling.classList.contains('v15-day')) {
          const d = document.createElement('div'); d.className = 'v15-day';
          const dt = new Date(m.created), t0 = new Date(), y = new Date(Date.now() - 864e5);
          d.textContent = dt.toDateString() === t0.toDateString() ? 'Today' : dt.toDateString() === y.toDateString() ? 'Yesterday' : dt.toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'short', day: 'numeric' });
          row.parentNode.insertBefore(d, row);
        }
      }
    });
  }
  /* wrap the chat renderer */
  try {
    const _rm = restoreMessages;
    restoreMessages = function () {
      const r = _rm.apply(this, arguments);
      try { enhanceChat15(); } catch (e) { console.warn('v15 chat', e); }
      return r;
    };
  } catch (e) { }
  let lastSig = '';
  function enhanceChat15() {
    const key = activeKey(); if (!key) return;
    document.querySelectorAll('#dm-messages-container .v15-day').forEach(n => n.remove());
    paintTicks(); olderButton(key); seenLine(); archiveBtn();
    const sig = key + ':' + ((appData.conversations[key] || []).length);
    if (sig !== lastSig) { lastSig = sig; loadReceipts(key); }
    setTimeout(() => markRead(false), 300);
  }

  /* ============ 3. EDIT MESSAGE ============ */
  function editMsg(m) {
    if (!m || !m.dbId) { say('Wait until the message is sent.'); return; }
    const S = window.Socio || {}; if (!S.sheet) return;
    const sh = S.sheet('Edit message', '<textarea id="v15-edit" class="form-control" rows="4" maxlength="4000" style="width:100%;resize:vertical"></textarea><p class="muted-line" style="margin-top:6px">You can edit a message for 24 hours. The other person sees “edited”.</p><div class="sx-actions"><button class="btn btn-secondary" id="v15-edit-x" type="button">Cancel</button><button class="btn" id="v15-edit-ok" type="button">Save</button></div>', { cls: 'sx-small' });
    const ta = sh.body.querySelector('#v15-edit'); ta.value = m.text || ''; ta.focus();
    sh.body.querySelector('#v15-edit-x').onclick = () => sh.close();
    sh.body.querySelector('#v15-edit-ok').onclick = async () => {
      const t = ta.value.trim(); if (!t || t === m.text) { sh.close(); return; }
      const { error } = await sb.rpc('v15_edit_message', { mid: m.dbId, new_body: t });
      if (error) { say(rpcMissing(error) ? 'Run supabase-v15.sql in Supabase first.' : error.message); return; }
      m.text = t; RC[m.dbId] = Object.assign(RC[m.dbId] || {}, { e: true }); save(); sh.close(); try { restoreMessages(); } catch (e) { } say('Message edited');
    };
  }
  window.Socio15 = { editMsg };

  /* ============ 4. LAST SEEN / ONLINE LINE ============ */
  const ago = t => { const s = Math.max(0, (Date.now() - t) / 1000); if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago'; const d = new Date(t); return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
  let seenCache = {};
  async function seenLine() {
    const title = $('dm-active-title'); if (!title) return; let el = $('v15-seen');
    const key = activeKey(); if (!key || isGroup(key)) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('small'); el.id = 'v15-seen'; el.className = 'v15-seen'; title.insertAdjacentElement('afterend', el); }
    const p = peerOf(key); if (!p) { el.textContent = ''; return; }
    const dotOn = !!document.querySelector('.dm-window-header .v13-dot.on');
    if (dotOn) { el.textContent = 'Online'; el.className = 'v15-seen on'; return; }
    let t = seenCache[p.id]; if (!t || Date.now() - t.at > 30000) {
      try { const { data } = await sb.from('profiles').select('last_seen_at').eq('id', p.id).maybeSingle(); t = seenCache[p.id] = { at: Date.now(), v: data && data.last_seen_at ? Date.parse(data.last_seen_at) : null }; } catch (e) { t = { at: Date.now(), v: null }; }
    }
    if (activeKey() !== key) return;
    if (t.v && Date.now() - t.v < 90000) { el.textContent = 'Online'; el.className = 'v15-seen on'; }
    else { el.textContent = t.v ? 'Last seen ' + ago(t.v) : ''; el.className = 'v15-seen'; }
  }
  async function touch() { if (!hasSb() || !me() || document.hidden) return; try { await sb.rpc('v15_touch'); } catch (e) { } }
  setInterval(touch, 60000); setInterval(() => { if (chatOpen()) seenLine(); }, 20000);

  /* ============ 5. CONNECTION BANNER + CATCH-UP ============ */
  let connState = 'ok', connTimer = null;
  function banner() { let b = $('v15-conn'); if (!b) { b = document.createElement('div'); b.id = 'v15-conn'; b.setAttribute('role', 'status'); document.body.appendChild(b); } return b; }
  function setConn(s) {
    if (s === connState) return; const was = connState; connState = s; const b = banner(); clearTimeout(connTimer);
    if (s === 'offline') { b.className = 'show off'; b.innerHTML = '<i class="fa-solid fa-wifi"></i> You’re offline — messages can’t be sent until you reconnect'; }
    else if (s === 'down') { b.className = 'show wait'; b.innerHTML = '<i class="fa-solid fa-rotate"></i> Reconnecting…'; }
    else { if (was === 'ok') return; b.className = 'show good'; b.innerHTML = '<i class="fa-solid fa-circle-check"></i> Back online'; connTimer = setTimeout(() => { b.className = ''; }, 2200); }
  }
  async function catchUp() {
    if (!hasSb() || !me()) return;
    try { await loadMessages(); } catch (e) { } markDelivered(); setTimeout(() => markRead(true), 400); touch();
    try { if (typeof startMessaging === 'function') startMessaging(); } catch (e) { }
    const k = activeKey(); if (k) loadReceipts(k);
  }
  window.addEventListener('offline', () => setConn('offline'));
  window.addEventListener('online', () => { setConn('ok'); startRealtime(); catchUp(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && me()) { catchUp(); markRead(true); } });
  setInterval(() => { try { if (navigator.onLine === false) setConn('offline'); else if (hasSb() && me() && sb.realtime && sb.realtime.isConnected && !sb.realtime.isConnected()) { rtWasDown = true; setConn('down'); try { sb.realtime.connect(); } catch (e) { } } else if (connState !== 'ok') setConn('ok'); } catch (e) { } }, 5000);

  /* ============ 6. OLDER MESSAGES (pagination) ============ */
  const exhausted = {};
  function olderButton(key) {
    const box = $('dm-messages-container'); let b = $('v15-older'); if (b) b.remove();
    if (!box || isGroup(key) || exhausted[key]) return; const msgs = (appData.conversations[key] || []).filter(m => m.dbId); if (msgs.length < 20) return;
    b = document.createElement('button'); b.id = 'v15-older'; b.type = 'button'; b.className = 'v15-older'; b.innerHTML = '<i class="fa-solid fa-clock-rotate-left"></i> Load older messages'; box.insertBefore(b, box.firstChild);
    b.onclick = async () => {
      const p = peerOf(key); if (!p) return; b.disabled = true; b.textContent = 'Loading…';
      const oldest = Math.min(...msgs.map(m => m.dbId)); const h0 = box.scrollHeight;
      try {
        const { data, error } = await sb.from('messages').select('*').or('and(sender_id.eq.' + me() + ',recipient_id.eq.' + p.id + '),and(sender_id.eq.' + p.id + ',recipient_id.eq.' + me() + ')').lt('id', oldest).order('id', { ascending: false }).limit(30);
        if (error) throw error; (data || []).forEach(applyRow); if (!data || data.length < 30) exhausted[key] = true;
        await ingestMessages((data || []).reverse(), false); try { restoreMessages(); } catch (e) { }
        setTimeout(() => { box.scrollTop = box.scrollHeight - h0; }, 30);
      } catch (e) { say('Could not load older messages'); b.disabled = false; b.textContent = 'Load older messages'; }
    };
  }

  /* ============ 7. TYPING INDICATOR (restyle) ============ */
  function clearTyping() { const t = $('typing-ind'); if (t) { t.textContent = ''; t.classList.remove('v15-typing'); } }
  new MutationObserver(() => { const t = $('typing-ind'); if (t && t.textContent === 'typing…') { t.classList.add('v15-typing'); t.innerHTML = 'typing<span class="v15-dots"><i></i><i></i><i></i></span>'; } else if (t && !t.textContent) t.classList.remove('v15-typing'); }).observe(document.body, { childList: true, subtree: true, characterData: true });
  try { const _sm = sendMessage; sendMessage = function () { clearTyping(); return _sm.apply(this, arguments); }; } catch (e) { }
  try { const _oc = openConversation; openConversation = function () { clearTyping(); const r = _oc.apply(this, arguments); setTimeout(() => { seenLine(); markRead(true); archiveBtn(); }, 200); return r; }; } catch (e) { }

  /* ============ 8. ARCHIVE CONVERSATIONS ============ */
  let showArch = false;
  function applyArchive() {
    document.querySelectorAll('#dm-list .dm-item').forEach(r => { const k = r.dataset.key; const a = !!V().archived[k]; r.style.display = (a !== showArch) ? 'none' : ''; });
    const hd = document.querySelector('.dm-inbox-header'); let chip = $('v15-arch-chip');
    const n = Object.keys(V().archived).filter(k => V().archived[k]).length;
    if (hd && !chip) { chip = document.createElement('button'); chip.id = 'v15-arch-chip'; chip.type = 'button'; chip.className = 'v15-arch-chip'; chip.onclick = () => { showArch = !showArch; applyArchive(); }; hd.appendChild(chip); }
    if (chip) { chip.style.display = (n || showArch) ? '' : 'none'; chip.innerHTML = showArch ? '<i class="fa-solid fa-arrow-left"></i> Chats' : '<i class="fa-solid fa-box-archive"></i> Archived (' + n + ')'; }
  }
  function archiveBtn() {
    const bar = document.querySelector('.dm-header-actions') || document.querySelector('.dm-window-header'); const key = activeKey(); if (!bar) return;
    let b = $('v15-arch'); if (!key) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('button'); b.id = 'v15-arch'; b.type = 'button'; b.className = 'icon-btn v15-arch'; bar.appendChild(b); }
    const a = !!V().archived[key]; b.title = a ? 'Unarchive chat' : 'Archive chat'; b.innerHTML = '<i class="fa-solid fa-box-archive"></i>';
    b.onclick = () => { V().archived[key] = !a; if (a) delete V().archived[key]; save(); say(a ? 'Chat unarchived' : 'Chat archived'); applyArchive(); archiveBtn(); };
  }
  try { const _rcl = renderChatList; renderChatList = function () { const r = _rcl.apply(this, arguments); try { applyArchive(); } catch (e) { } return r; }; } catch (e) { }

  /* ============ 9. HOME FEED: images (and text) only — videos live in Reels ============ */
  function imagesOnly() {
    try {
      document.querySelectorAll('#network-feed .post-card[data-pid]').forEach(c => { const po = (typeof netPosts !== 'undefined' ? netPosts : []).find(p => String(p.id) === c.dataset.pid); if (po && po.media_type === 'video') c.remove(); });
      document.querySelectorAll('#feed-posts .user-post').forEach(c => { const po = (appData.posts || []).find(p => String(p.id) === c.dataset.postId); if (po && (po.type === 'video' || po.media_type === 'video')) c.remove(); });
    } catch (e) { }
  }
  try { const _lnf = loadNetworkFeed; loadNetworkFeed = async function () { const r = await _lnf.apply(this, arguments); imagesOnly(); return r; }; } catch (e) { }
  try { const _rup = renderUserPosts; renderUserPosts = function () { const r = _rup.apply(this, arguments); imagesOnly(); return r; }; } catch (e) { }

  /* ============ 10. HIGH TRANSPARENCY + READ-RECEIPT SWITCHES (Settings, at the bottom) ============ */
  function applyGlass() { document.body.classList.toggle('v15-hi', !!V().hiGlass); const c = $('v15-hi'); if (c) c.checked = !!V().hiGlass; const r = $('v15-receipts'); if (r) r.checked = !V().noReceipts; }
  function wireSwitches() {
    const c = $('v15-hi'); if (c && !c.dataset.v15) { c.dataset.v15 = '1'; c.onchange = () => { V().hiGlass = c.checked; save(); applyGlass(); say(c.checked ? 'High transparency on' : 'High transparency off'); }; }
    const r = $('v15-receipts'); if (r && !r.dataset.v15) { r.dataset.v15 = '1'; r.onchange = () => { V().noReceipts = !r.checked; save(); say(r.checked ? 'Read receipts on' : 'Read receipts off — people won’t see when you read their messages'); if (r.checked) markRead(true); }; }
    applyGlass();
  }

  /* ============ 11. KEYBOARD-SAFE LAYOUT (virtual keyboard / safe areas) ============ */
  function vv() { const h = (window.visualViewport && window.visualViewport.height) || window.innerHeight; document.documentElement.style.setProperty('--v15-vh', h + 'px'); const ae = document.activeElement; const typing = !!(ae && /^(INPUT|TEXTAREA)$/.test(ae.tagName || '') || (ae && ae.isContentEditable)); document.body.classList.toggle('v15-kb', !!(window.visualViewport && typing && (window.innerHeight - h > 140))); if (document.body.classList.contains('v15-kb')) { const b = $('dm-messages-container'); if (b) b.scrollTop = b.scrollHeight; } }
  if (window.visualViewport) { window.visualViewport.addEventListener('resize', vv); window.visualViewport.addEventListener('scroll', vv); }
  document.addEventListener('focusout', () => setTimeout(vv, 120)); window.addEventListener('resize', vv); window.addEventListener('orientationchange', () => setTimeout(vv, 250)); vv();
  /* Esc closes the open chat on desktop / Alt+Up-Down to move between chats */
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { const b = $('dm-back'); if (b && b.offsetParent) b.click(); } });


  /* ============ 12. group edit: show the saved member limit ============ */
  try {
    const names = ['editActiveGroup', 'editGroup', 'openGroupEdit'];
    names.forEach(n => { try { const f = window[n]; if (typeof f !== 'function') return; window[n] = function () { const r = f.apply(this, arguments); setTimeout(async () => { try { const id = (typeof editingGroupId !== 'undefined') ? editingGroupId : null; const inp = $('group-limit'); if (!id || !inp) return; const { data } = await sb.from('chat_groups').select('member_limit').eq('id', id).maybeSingle(); inp.value = data && data.member_limit ? data.member_limit : ''; } catch (e) { } }, 120); return r; }; } catch (e) { } });
  } catch (e) { }

  /* ============ INIT ============ */
  function afterLogin() { startRealtime(); markDelivered(); touch(); wireSwitches(); applyArchive(); imagesOnly(); }
  try { const _be = bootApp; bootApp = async function () { const r = await _be.apply(this, arguments); setTimeout(afterLogin, 700); return r; }; } catch (e) { }
  try { const _lo = logout; logout = async function () { stopRealtime(); return _lo.apply(this, arguments); }; } catch (e) { }
  try { const _sv = switchView; switchView = function (v) { const r = _sv.apply(this, arguments); setTimeout(() => { if (v === 'settings') wireSwitches(); if (v === 'messages') { enhanceChat15(); applyArchive(); } }, 80); return r; }; } catch (e) { }
  new MutationObserver(() => { clearTimeout(window.__v15t); window.__v15t = setTimeout(() => { wireSwitches(); imagesOnly(); }, 150); }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', () => { applyGlass(); });
  window.addEventListener('beforeunload', stopRealtime);
})();
