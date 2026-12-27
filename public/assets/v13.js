/* =====================================================================
   Socio v13 — chat gestures, reels double-tap, notifications centre,
   friend requests, presence dots, signup (birthday/gender/unique username),
   avatar crop, trending strip, keyboard + pointer shortcuts.
   Loaded LAST. Needs supabase-v13.sql to be run once for the cloud parts.
   ===================================================================== */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const me = () => (typeof currentUser !== 'undefined' && currentUser && currentUser.id) || null;
  const myUser = () => String((appData.profile && appData.profile.username) || '').replace(/^@/, '');
  const say = t => { try { toast(t); } catch (e) { } };
  const hasSb = () => { try { return !!sb; } catch (e) { return false; } };
  function V() {
    const v = (appData.v13 = appData.v13 || {});
    v.reactions = v.reactions || {}; v.pins = v.pins || {}; v.fav = v.fav || {}; v.lastRead = v.lastRead || {};
    v.prefs = v.prefs || {}; v.seen = v.seen || {};
    return v;
  }
  const save = () => { try { saveData(); } catch (e) { } };
  const vibrate = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { } };

  /* ============================ CHAT ============================ */
  function msgKey(key, m) { return key + '|' + m.id; }
  function closeSheet() { const s = $('v13-sheet'); if (s) s.remove(); }
  function sheet(title, html) {
    closeSheet();
    const d = document.createElement('div'); d.id = 'v13-sheet'; d.className = 'v13-sheet';
    d.innerHTML = '<div class="v13-sheet-box"><div class="v13-sheet-title">' + esc(title) + '</div>' + html + '</div>';
    d.addEventListener('click', e => { if (e.target === d) closeSheet(); });
    document.body.appendChild(d); return d.querySelector('.v13-sheet-box');
  }
  function textOf(m) { return m.type === 'file' ? ('📎 ' + (m.name || 'attachment') + (m.data ? ' ' + m.data : '')) : (m.text || ''); }

  function toggleReaction(key, m, emoji) {
    const v = V(), k = msgKey(key, m);
    if (v.reactions[k] === emoji) delete v.reactions[k]; else { v.reactions[k] = emoji; vibrate(20); }
    save(); restoreMessages();
  }
  function togglePin(key, m) {
    const v = V(); const l = (v.pins[key] = v.pins[key] || []);
    const i = l.indexOf(String(m.id)); if (i >= 0) l.splice(i, 1); else l.push(String(m.id));
    save(); restoreMessages(); say(i >= 0 ? 'Unpinned' : 'Message pinned');
  }
  function copyMsg(m) {
    const t = m.type === 'file' ? (m.data || m.name || '') : (m.text || '');
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => say('Copied'), () => {
      const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); say('Copied'); } catch (e) { } ta.remove();
    });
  }
  function forwardMsg(m) {
    const keys = new Set(); (appData.groups || []).forEach(g => keys.add('group:' + g.id)); Object.keys(appData.conversations || {}).forEach(k => keys.add(k));
    const box = sheet('Forward to…', '<div class="v13-list">' + [...keys].map(k => { const i = convInfo(k); return '<button class="v13-row" data-k="' + esc(k) + '"><img class="avatar" src="' + esc(i.avatar) + '" alt=""><span>' + esc(i.name) + '</span></button>'; }).join('') + '</div>');
    box.querySelectorAll('.v13-row').forEach(b => b.onclick = () => {
      const k = b.dataset.k, t = textOf(m); closeSheet();
      openConversation(k);
      setTimeout(() => { const inp = $('dm-input'); if (inp) { inp.value = t; sendMessage(); say('Forwarded'); } }, 150);
    });
  }
  function actionSheet(key, m) {
    const v = V(), pinned = (v.pins[key] || []).includes(String(m.id));
    const box = sheet('Message', '<div class="v13-emojis v14-more">' + ['❤️', '👍', '😂', '😮', '😢', '🙏', '🔥', '😍', '🥰', '😘', '🤣', '😭', '😡', '🤯', '🥳', '😎', '🤔', '🙌', '👏', '💯', '🎉', '💔', '😱', '🥺', '😴', '🤝', '👀', '✨', '💪', '🫶', '😅', '🤗', '🤩', '😇', '🤪', '😤', '👑', '💀', '🙈', '🫡'].map(e => '<button data-e="' + e + '">' + e + '</button>').join('') + '</div>' +
      '<button class="v13-act" data-a="reply"><i class="fa-solid fa-reply"></i> Reply</button>' +
      '<button class="v13-act" data-a="forward"><i class="fa-solid fa-share"></i> Forward</button>' +
      '<button class="v13-act" data-a="copy"><i class="fa-regular fa-copy"></i> Copy</button>' +
      (m.from === 'me' && m.type === 'text' && m.dbId && !String(key).startsWith('group:') ? '<button class="v13-act" data-a="edit"><i class="fa-solid fa-pen"></i> Edit</button>' : '') +
      '<button class="v13-act" data-a="pin"><i class="fa-solid fa-thumbtack"></i> ' + (pinned ? 'Unpin' : 'Pin') + '</button>' +
      '<button class="v13-act danger" data-a="delete"><i class="fa-solid fa-trash"></i> Delete</button>');
    box.querySelectorAll('.v13-emojis button').forEach(b => b.onclick = () => { closeSheet(); toggleReaction(key, m, b.dataset.e); });
    box.querySelectorAll('.v13-act').forEach(b => b.onclick = () => {
      const a = b.dataset.a; closeSheet();
      if (a === 'reply') setReply(m.id); else if (a === 'forward') forwardMsg(m); else if (a === 'copy') copyMsg(m); else if (a === 'pin') togglePin(key, m); else if (a === 'edit' && window.Socio15) window.Socio15.editMsg(m); else if (a === 'delete') deleteMessage(m.id);
    });
  }

  function wireBubble(bubble, key, m) {
    bubble.style.touchAction = 'pan-y';
    let sx = 0, sy = 0, dx = 0, lp = null, moved = false, lastTap = 0, pid = null;
    const reset = () => { bubble.style.transition = 'transform .18s'; bubble.style.transform = ''; setTimeout(() => { bubble.style.transition = ''; }, 200); };
    bubble.addEventListener('contextmenu', e => { e.preventDefault(); actionSheet(key, m); });
    bubble.addEventListener('dblclick', e => { if (e.target.closest('a,video,audio,img.msg-avatar')) return; toggleReaction(key, m, '❤️'); });
    bubble.addEventListener('pointerdown', e => {
      if (e.target.closest('audio,video,a,button')) return;
      sx = e.clientX; sy = e.clientY; dx = 0; moved = false; pid = e.pointerId;
      clearTimeout(lp); lp = setTimeout(() => { if (!moved) { vibrate(25); actionSheet(key, m); } }, 480);
    });
    bubble.addEventListener('pointermove', e => {
      if (e.pointerId !== pid) return;
      dx = e.clientX - sx; const dy = e.clientY - sy;
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { clearTimeout(lp); return; }
      if (e.pointerType === 'mouse') { if (Math.abs(dx) > 8) clearTimeout(lp); return; }
      if (Math.abs(dx) > 10) { moved = true; clearTimeout(lp); bubble.style.transform = 'translateX(' + Math.max(-90, Math.min(90, dx)) + 'px)'; }
    });
    const end = e => {
      clearTimeout(lp); if (e.pointerId !== pid) return; pid = null;
      if (moved) { const d = dx; reset(); if (d > 70) { vibrate(15); setReply(m.id); } else if (d < -70) { vibrate(15); forwardMsg(m); } return; }
      if (e.pointerType === 'touch' && e.type === 'pointerup') { const now = Date.now(); if (now - lastTap < 320) { lastTap = 0; toggleReaction(key, m, '❤️'); } else lastTap = now; }
    };
    bubble.addEventListener('pointerup', end); bubble.addEventListener('pointercancel', e => { clearTimeout(lp); reset(); pid = null; });
  }

  function renderPinBar(key, msgs, rows) {
    let bar = $('v13-pinbar'); const box = $('dm-messages-container'); if (!box) return;
    const pins = (V().pins[key] || []).filter(id => msgs.some(m => String(m.id) === id));
    if (!pins.length) { if (bar) bar.remove(); return; }
    if (!bar) { bar = document.createElement('div'); bar.id = 'v13-pinbar'; bar.className = 'v13-pinbar'; box.parentNode.insertBefore(bar, box); }
    const last = msgs.find(m => String(m.id) === pins[pins.length - 1]);
    bar.innerHTML = '<i class="fa-solid fa-thumbtack"></i><span>' + esc((textOf(last) || '').slice(0, 90)) + '</span><b>' + pins.length + '</b>';
    bar.onclick = () => { const i = msgs.indexOf(last); if (rows[i]) { rows[i].scrollIntoView({ block: 'center', behavior: 'smooth' }); flash(rows[i]); } };
  }
  function flash(el) { el.classList.add('v13-flash'); setTimeout(() => el.classList.remove('v13-flash'), 1600); }

  function enhanceChat() {
    const box = $('dm-messages-container'); if (!box) return;
    const key = conversationKey(); if (!key) return;
    const msgs = getConversation(key), rows = [...box.querySelectorAll('.msg-row')], v = V();
    if (rows.length !== msgs.length) { const b = $('v13-pinbar'); if (b) b.remove(); return; }
    const pins = v.pins[key] || [], isGroup = String(key).startsWith('group:');
    msgs.forEach((m, i) => {
      const row = rows[i], bubble = row.querySelector('.msg-bubble'); if (!bubble) return;
      row.dataset.mid = m.id;
      // voice notes / audio attachments get a real player
      if (m.type === 'file' && (m.mime || '').startsWith('audio/') && !bubble.querySelector('audio')) {
        const a = document.createElement('audio'); a.controls = true; a.src = m.data; a.preload = 'metadata'; a.className = 'v13-audio';
        const link = bubble.querySelector('a[download]'); bubble.insertBefore(a, bubble.firstChild); if (link && /voice/i.test(m.name || '')) link.remove();
      }
      const r = v.reactions[msgKey(key, m)];
      if (r) { const s = document.createElement('span'); s.className = 'v13-react'; s.textContent = r; s.title = 'Tap to remove'; s.onclick = () => toggleReaction(key, m, r); bubble.appendChild(s); }
      if (pins.includes(String(m.id))) { const p = document.createElement('i'); p.className = 'fa-solid fa-thumbtack v13-pinned'; bubble.appendChild(p); }
      // avatar -> profile
      const av = row.querySelector('.msg-avatar');
      if (av && !isGroup) { av.style.cursor = 'pointer'; av.onclick = ev => { ev.stopPropagation(); openProfile(m.from === 'me' ? myUser() : key); }; }
      else if (av && m.from === 'me') { av.style.cursor = 'pointer'; av.onclick = ev => { ev.stopPropagation(); openProfile(myUser()); }; }
      wireBubble(bubble, key, m);
    });
    renderPinBar(key, msgs, rows);
    markRead(key);
    paintDots();
    const hAv = $('dm-active-avatar'); if (hAv && !isGroup) { hAv.style.cursor = 'pointer'; hAv.onclick = () => openProfile(key); }
  }
  const _restore = restoreMessages;
  restoreMessages = function () { _restore.apply(this, arguments); try { enhanceChat(); } catch (e) { console.warn('v13 chat', e); } };

  /* ---------- unread + favourites in the chat list ---------- */
  function markRead(key) {
    const v = V(); const msgs = getConversation(key); const last = msgs.length ? (msgs[msgs.length - 1].created || Date.now()) : Date.now();
    const vis = $('view-messages') && $('view-messages').classList.contains('active');
    if (vis && key === conversationKey()) { if ((v.lastRead[key] || 0) < last) { v.lastRead[key] = Math.max(last, Date.now()); save(); } }
  }
  function unreadCount(key) {
    const v = V(), msgs = (appData.conversations || {})[key] || [];
    if (v.lastRead[key] == null) { v.lastRead[key] = msgs.length ? (msgs[msgs.length - 1].created || Date.now()) : Date.now(); }
    const vis = $('view-messages') && $('view-messages').classList.contains('active');
    if (vis && key === conversationKey()) return 0;
    return msgs.filter(m => m.from !== 'me' && (m.created || 0) > v.lastRead[key]).length;
  }
  function totalUnread() { return Object.keys(appData.conversations || {}).reduce((n, k) => n + unreadCount(k), 0); }
  const _list = renderChatList;
  renderChatList = function () {
    _list.apply(this, arguments);
    try {
      const box = $('dm-list'); if (!box) return;
      const keys = new Set(); (appData.groups || []).forEach(g => keys.add('group:' + g.id)); Object.keys(appData.conversations || {}).forEach(k => keys.add(k));
      const byName = {}; keys.forEach(k => { byName[convInfo(k).name] = k; });
      box.querySelectorAll('.dm-item:not(.dm-start)').forEach(row => {
        const name = (row.querySelector('strong') || {}).textContent, k = byName[name]; if (!k) return;
        row.dataset.key = k; row.dataset.dot = '1';
        const n = unreadCount(k);
        if (n) { row.classList.add('v13-unread'); const b = document.createElement('span'); b.className = 'v13-badge'; b.textContent = n > 99 ? '99+' : n; row.appendChild(b); }
        const star = document.createElement('button'); star.className = 'v13-star' + (V().fav[k] ? ' on' : ''); star.title = V().fav[k] ? 'Favourite (protected from delete)' : 'Mark as favourite';
        star.innerHTML = '<i class="fa-' + (V().fav[k] ? 'solid' : 'regular') + ' fa-star"></i>';
        star.onclick = e => { e.stopPropagation(); V().fav[k] = !V().fav[k]; if (!V().fav[k]) delete V().fav[k]; save(); renderChatList($('chat-search') ? $('chat-search').value : ''); };
        row.appendChild(star);
        const img = row.querySelector('img.avatar');
        if (img && !String(k).startsWith('group:')) { img.style.cursor = 'pointer'; img.onclick = e => { e.stopPropagation(); openProfile(k); }; }
      });
      setBadges(); paintDots();
    } catch (e) { console.warn('v13 list', e); }
  };
  function setBadges() {
    const n = totalUnread(); const nav = document.querySelector('.nav-item[onclick*="messages"]') || document.querySelector('[data-view="messages"]');
    if (nav) { let b = nav.querySelector('.v13-navbadge'); if (!n) { if (b) b.remove(); } else { if (!b) { b = document.createElement('span'); b.className = 'v13-navbadge'; nav.appendChild(b); } b.textContent = n > 99 ? '99+' : n; } }
  }
  const _open = openConversation;
  openConversation = function (key) { _open.apply(this, arguments); try { const v = V(); v.lastRead[key] = Date.now(); save(); setBadges(); } catch (e) { } };

  /* ---------- chat settings gear (top of the inbox) ---------- */
  function addGear() {
    const h = document.querySelector('.dm-inbox-header'); if (!h || h.querySelector('.v13-gear')) return;
    const g = document.createElement('button'); g.className = 'v13-gear'; g.title = 'Message settings'; g.innerHTML = '<i class="fa-solid fa-gear"></i>';
    g.onclick = chatSettings; h.appendChild(g);
  }
  function chatSettings() {
    const v = V();
    const box = sheet('Message settings',
      '<button class="v13-act" data-a="search"><i class="fa-solid fa-magnifying-glass"></i> Search messages in this chat</button>');
    box.querySelector('[data-a=search]').onclick = () => { closeSheet(); groupSearch(); };
  }
  function groupSearch() {
    const key = conversationKey();
    if (!key) { say('Open a chat first, then search it.'); return; }
    const msgs = getConversation(key);
    const box = sheet('Search this chat', '<input id="v13-gs" class="form-control" placeholder="Search messages…" autocomplete="off"><div class="v13-list" id="v13-gs-res"></div>');
    const run = () => {
      const q = $('v13-gs').value.trim().toLowerCase(), out = $('v13-gs-res'); out.innerHTML = ''; if (!q) return;
      msgs.forEach((m, i) => { const t = textOf(m); if (t.toLowerCase().includes(q)) { const b = document.createElement('button'); b.className = 'v13-row'; b.innerHTML = '<span><strong>' + esc(m.from === 'me' ? 'You' : (m.senderUsername ? '@' + m.senderUsername : 'Member')) + '</strong> ' + esc(t.slice(0, 100)) + '</span>'; b.onclick = () => { closeSheet(); const row = document.querySelectorAll('#dm-messages-container .msg-row')[i]; if (row) { row.scrollIntoView({ block: 'center', behavior: 'smooth' }); flash(row); } }; out.appendChild(b); } });
      if (!out.children.length) out.innerHTML = '<p class="muted-line">No messages found.</p>';
    };
    $('v13-gs').oninput = run; setTimeout(() => $('v13-gs').focus(), 50);
  }
  function deleteAllChats() {
    const v = V(), convs = appData.conversations || {};
    const keys = Object.keys(convs).filter(k => v.favDelete || !v.fav[k]);
    const kept = Object.keys(convs).length - keys.length;
    confirmBox('Delete all chats?', 'This removes ' + keys.length + ' chat(s) from your account' + (kept ? ' (' + kept + ' favourite chat(s) are protected)' : '') + '. The other person keeps their copy.', 'Delete', async () => {
      keys.forEach(k => { delete convs[k]; delete v.pins[k]; delete v.lastRead[k]; });
      save(); restoreMessages(); renderChatList('');
      if (hasSb() && me()) {
        try {
          const ids = []; for (const k of keys) { if (String(k).startsWith('group:')) continue; const p = await profileByUsername(k); if (p) ids.push(p.id); }
          if (ids.length) {
            await sb.from('messages').update({ hidden_for_sender: true }).eq('sender_id', me()).in('recipient_id', ids);
            await sb.from('messages').update({ hidden_for_recipient: true }).eq('recipient_id', me()).in('sender_id', ids);
          }
        } catch (e) { console.warn('v13 delete chats', e); }
      }
      say('Chats deleted');
    });
  }

  /* ---------- voice notes ---------- */
  function addVoice() {
    const bar = document.querySelector('.dm-input-bar'); if (!bar || $('v13-mic')) return;
    const b = document.createElement('button'); b.id = 'v13-mic'; b.type = 'button'; b.className = 'btn btn-secondary v13-mic'; b.title = 'Hold to record a voice message'; b.innerHTML = '<i class="fa-solid fa-microphone"></i>';
    const inp = $('dm-input'); bar.insertBefore(b, inp ? inp.nextSibling : null);
    let rec = null, chunks = [], stream = null, t0 = 0, timer = null;
    const stop = async send => {
      clearInterval(timer); b.classList.remove('rec'); b.innerHTML = '<i class="fa-solid fa-microphone"></i>';
      if (!rec) return; const r = rec; rec = null;
      r.onstop = () => {
        stream && stream.getTracks().forEach(t => t.stop());
        if (!send || Date.now() - t0 < 700) { if (send) say('Hold longer to record'); return; }
        const type = r.mimeType || 'audio/webm', ext = /mp4/.test(type) ? 'm4a' : 'webm';
        const f = new File(chunks, 'voice-' + Date.now() + '.' + ext, { type });
        sendAttachment({ files: [f], value: '' });
      };
      try { r.stop(); } catch (e) { }
    };
    const start = async e => {
      e.preventDefault(); if (rec) return;
      if (!navigator.mediaDevices || !window.MediaRecorder) { say('Voice messages are not supported in this browser'); return; }
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (x) { say('Allow microphone access to record'); return; }
      chunks = []; rec = new MediaRecorder(stream); rec.ondataavailable = ev => ev.data.size && chunks.push(ev.data); rec.start(); t0 = Date.now(); vibrate(20);
      b.classList.add('rec'); timer = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); b.innerHTML = '<i class="fa-solid fa-circle"></i> ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); if (s >= 120) stop(true); }, 250);
    };
    b.addEventListener('pointerdown', start);
    ['pointerup', 'pointerleave'].forEach(ev => b.addEventListener(ev, () => stop(ev === 'pointerup')));
    b.addEventListener('pointercancel', () => stop(false));
  }

  /* ---------- Enter = send, Shift+Enter = new line ---------- */
  function wireInput() {
    let el = $('dm-input'); if (!el || el.dataset.v13) return;
    if (el.tagName === 'INPUT') {
      const ta = document.createElement('textarea'); ta.id = el.id; ta.className = el.className + ' v13-ta'; ta.rows = 1; ta.placeholder = el.placeholder; ta.setAttribute('aria-label', 'Write a message');
      el.replaceWith(ta); el = ta;
    }
    el.dataset.v13 = '1';
    const grow = () => { el.style.height = 'auto'; el.style.height = Math.min(120, el.scrollHeight) + 'px'; };
    el.addEventListener('input', grow);
    el.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.isComposing) return;
      if (e.shiftKey) return;               // new line
      e.preventDefault(); e.stopImmediatePropagation(); sendMessage(); setTimeout(grow, 0);
    }, true);
  }

  /* ============================ REELS / VIDEO ============================ */
  function heartBurst(host, x, y) {
    const h = document.createElement('div'); h.className = 'v13-burst'; h.textContent = '❤️'; h.style.left = x + 'px'; h.style.top = y + 'px'; host.appendChild(h); setTimeout(() => h.remove(), 800);
  }
  function wireReels() {
    const c = $('reels-container'); if (!c || c.dataset.v13) return; c.dataset.v13 = '1';
    c.addEventListener('dblclick', e => {
      const v = e.target.closest('.reel-video'); if (!v) return; const card = v.closest('.reel-card'); if (!card) return;
      const rc = card.getBoundingClientRect(); heartBurst(card, e.clientX - rc.left, e.clientY - rc.top);
      const key = card.dataset.key; if (!eng(key).liked) { const btn = card.querySelector('.reel-side-actions .reel-action-btn'); if (btn) toggleReelLike(btn); }
      vibrate(15);
    });
    let hold = null, held = false;
    c.addEventListener('pointerdown', e => { const v = e.target.closest('.reel-video'); if (!v) return; held = false; hold = setTimeout(() => { held = true; v.pause(); }, 350); });
    const rel = e => { clearTimeout(hold); const v = e.target.closest && e.target.closest('.reel-video'); if (held) { const card = v && v.closest('.reel-card'); if (v && !(card && card.dataset.userPaused)) v.play().catch(() => { }); } };
    c.addEventListener('pointerup', rel); c.addEventListener('pointerleave', rel, true);
    c.addEventListener('click', e => { if (held) { e.stopPropagation(); e.preventDefault(); held = false; } }, true);
  }
  function wireFeedMedia() {
    const feed = $('feed-posts'); if (!feed || feed.dataset.v13) return; feed.dataset.v13 = '1';
    feed.addEventListener('dblclick', e => {
      const vid = e.target.closest('video');
      if (vid) { const t = vid.closest('.post-media-container') || vid; (t.requestFullscreen || vid.webkitEnterFullscreen || (() => { })).call(t); return; }
      const img = e.target.closest('.post-media-container img, .post-card img.post-media'); const card = e.target.closest('.post-card'); if (!img || !card) return;
      const heart = card.querySelector('.fa-heart'); if (heart && !heart.classList.contains('fa-solid') && !heart.classList.contains('liked')) heart.click();
      const rc = img.getBoundingClientRect(); heartBurst(img.parentElement, e.clientX - rc.left, e.clientY - rc.top);
    });
  }

  /* ============================ TRENDING ============================ */
  function renderTrending() {
    const feed = $('feed-posts'); if (!feed) return;
    let box = $('v13-trending'); let list = [];
    try { list = reelList(); } catch (e) { }
    list = list.filter(r => r && r.src).map(r => ({ r, s: engLikes(r.key) * 3 + engViews(r.key) + (eng(r.key).comments || []).length * 5 })).sort((a, b) => b.s - a.s).slice(0, 8);
    if (!list.length) { if (box) box.remove(); return; }
    if (!box) { box = document.createElement('div'); box.id = 'v13-trending'; box.className = 'card v13-trending'; feed.parentNode.insertBefore(box, feed); }
    box.innerHTML = '<div class="section-heading"><h3><i class="fa-solid fa-fire" style="color:#f97316"></i> Trending videos</h3></div><div class="v13-tr-row"></div>';
    const row = box.querySelector('.v13-tr-row');
    list.forEach(({ r }, i) => {
      const b = document.createElement('button'); b.className = 'v13-tr-card'; b.innerHTML = '<video muted playsinline preload="metadata"></video><span class="v13-tr-rank">' + (i + 1) + '</span><span class="v13-tr-t">' + esc(r.title || '') + '</span><span class="v13-tr-u">@' + esc(r.user || '') + ' · ❤ ' + fmtNum(engLikes(r.key)) + '</span>';
      b.querySelector('video').src = r.src + '#t=0.5';
      b.onclick = () => { try { switchView('watch'); playInWatch(r.src, r.title, '@' + r.user, r.key); } catch (e) { } };
      row.appendChild(b);
    });
  }

  /* ============================ FRIEND REQUESTS ============================ */
  const FR = { map: {}, incoming: [] };   // map[username] = 'sent' | 'friends' | 'incoming'
  async function loadFriendState() {
    if (!hasSb() || !me()) return;
    const { data, error } = await sb.from('friend_requests').select('*').or('from_id.eq.' + me() + ',to_id.eq.' + me());
    if (error) return;
    const ids = [...new Set((data || []).flatMap(r => [r.from_id, r.to_id]))].filter(i => i !== me());
    try { await fetchProfiles(ids); } catch (e) { }
    FR.map = {}; FR.incoming = [];
    (data || []).forEach(r => {
      const other = profById[r.from_id === me() ? r.to_id : r.from_id]; if (!other) return; const u = other.username.toLowerCase();
      if (r.status === 'accepted') { FR.map[u] = 'friends'; }
      else if (r.status === 'pending') { if (r.from_id === me()) FR.map[u] = 'sent'; else { FR.map[u] = 'incoming'; FR.incoming.push({ id: r.id, user: other }); } }
    });
    appData.friends = appData.friends || [];
    Object.keys(FR.map).filter(u => FR.map[u] === 'friends').forEach(u => { if (!appData.friends.some(f => f.username.toLowerCase() === u)) appData.friends.push({ username: u, status: 'accepted', created: Date.now() }); });
    relabelFollow(); renderNotifications();
  }
  async function pushNotif(toId, type, text) { if (!hasSb()) return; try { await sb.from('notifications').insert({ user_id: toId, type, body: text, from_id: me() }); } catch (e) { } }
  window.sendFriendRequest = async function (username, btn) {
    username = String(username || '').replace(/^@/, ''); if (!username) return;
    if (!hasSb() || !me()) { say('Sign in first'); return; }
    if (username.toLowerCase() === myUser().toLowerCase()) return;
    const st = FR.map[username.toLowerCase()];
    if (st === 'friends') { say('You are already friends'); return; }
    if (st === 'sent') { say('Request already sent'); return; }
    if (st === 'incoming') { const r = FR.incoming.find(x => x.user.username.toLowerCase() === username.toLowerCase()); if (r) return respond(r.id, true); }
    const p = await profileByUsername(username); if (!p) { say('User not found'); return; }
    const { error } = await sb.from('friend_requests').insert({ from_id: me(), to_id: p.id, status: 'pending' });
    if (error) { say(/relation|does not exist/i.test(error.message) ? 'Run supabase-v13.sql in Supabase first.' : (/duplicate|unique/i.test(error.message) ? 'Request already sent' : error.message)); return; }
    FR.map[username.toLowerCase()] = 'sent'; relabelFollow(); say('Friend request sent to @' + username);
    pushNotif(p.id, 'follow', '@' + myUser() + ' sent you a friend request');
  };
  async function respond(id, accept) {
    const r = FR.incoming.find(x => x.id === id); if (!r) return;
    const { error } = await sb.from('friend_requests').update({ status: accept ? 'accepted' : 'declined', responded_at: new Date().toISOString() }).eq('id', id).eq('to_id', me());
    if (error) { say(error.message); return; }
    if (accept) pushNotif(r.user.id, 'follow', '@' + myUser() + ' accepted your friend request');
    say(accept ? 'You are now friends with @' + r.user.username : 'Request declined');
    await loadFriendState(); try { renderFriends(); } catch (e) { }
  }
  toggleFollow = async function (username, btn) { return window.sendFriendRequest(username, btn); };
  function relabelFollow() {
    document.querySelectorAll('.follow-toggle').forEach(b => {
      const u = String(b.dataset.user || '').toLowerCase(); const st = FR.map[u];
      const label = st === 'friends' ? 'Friends' : st === 'sent' ? 'Request sent' : st === 'incoming' ? 'Accept request' : 'Add friend';
      if (b.textContent !== label) b.textContent = label;
      b.classList.toggle('btn-secondary', st === 'friends' || st === 'sent');
    });
  }

  /* ============================ NOTIFICATIONS ============================ */
  const CATS = { likes: 'Likes', comments: 'Comments', mentions: 'Mentions', follows: 'Friends & followers', reposts: 'Reposts', birthdays: 'Birthdays', live: 'Live streams', messages: 'Messages' };
  function catOf(n) {
    const t = String(n.type || ''), tx = String(n.text || '');
    if (/mention/i.test(t) || (myUser() && tx.toLowerCase().includes('@' + myUser().toLowerCase()) && /mention|tagged|replied/i.test(tx))) return 'mentions';
    if (/repost|share/i.test(t) || /reposted/i.test(tx)) return 'reposts';
    if (/birthday/i.test(t) || /birthday/i.test(tx)) return 'birthdays';
    if (/live/i.test(t) || /\blive\b/i.test(tx)) return 'live';
    if (t === 'heart' || t === 'like') return 'likes';
    if (t === 'comment') return 'comments';
    if (t === 'follow' || /friend|follow/i.test(tx)) return 'follows';
    if (t === 'message') return 'messages';
    return 'other';
  }
  const prefOn = c => V().prefs[c] !== false;
  const _addN = addNotification;
  addNotification = function (type, text) {
    const c = catOf({ type, text });
    if (c !== 'other' && !prefOn(c)) return;
    const r = _addN.apply(this, arguments);
    if (V().prefs.vibrate !== false) vibrate([120, 60, 120]);
    return r;
  };
  let nFilter = 'all', openGroups = {};
  const FILTERS = [['all', 'All'], ['unread', 'Unread'], ['mentions', 'Mentions'], ['follows', 'Friends'], ['reposts', 'Reposts'], ['live', 'Live'], ['birthdays', 'Birthdays']];
  const ICON = { likes: 'fa-heart', comments: 'fa-comment', mentions: 'fa-at', follows: 'fa-user-plus', reposts: 'fa-retweet', birthdays: 'fa-cake-candles', live: 'fa-tower-broadcast', messages: 'fa-paper-plane', other: 'fa-bell' };
  renderNotifications = function () {
    const all = (appData.notifications || []).filter(n => { const c = catOf(n); return c === 'other' || prefOn(c); });
    const bell = document.querySelector('.icon-btn[title="Notifications"]');
    const unread = all.filter(n => !n.read).length + FR.incoming.length;
    if (bell) bell.dataset.unread = String(Math.min(99, unread));
    const box = $('notifications-list'); if (!box) return;
    let list = all.filter(n => nFilter === 'all' ? true : nFilter === 'unread' ? !n.read : catOf(n) === nFilter);
    let html = '<div class="v13-nf">' + FILTERS.map(f => '<button data-f="' + f[0] + '" class="' + (nFilter === f[0] ? 'on' : '') + '">' + f[1] + '</button>').join('') + '<button data-f="__prefs" title="Notification settings"><i class="fa-solid fa-sliders"></i></button></div>';
    if (FR.incoming.length && (nFilter === 'all' || nFilter === 'follows' || nFilter === 'unread')) {
      html += '<div class="v13-frs"><strong>Friend requests (' + FR.incoming.length + ')</strong>' + FR.incoming.map(r => '<div class="v13-fr"><img class="avatar" src="' + esc(avatarOf(r.user)) + '" alt=""><span>@' + esc(r.user.username) + '</span><button class="btn" data-acc="' + r.id + '">Accept</button><button class="btn btn-secondary" data-dec="' + r.id + '">Decline</button></div>').join('') + '</div>';
    }
    if (!list.length && !FR.incoming.length) html += '<div class="empty-state"><i class="fa-regular fa-bell" style="font-size:2rem;margin-bottom:8px"></i><p>' + (nFilter === 'all' ? 'No notifications yet.' : 'Nothing here.') + '</p></div>';
    // group similar notifications that sit next to each other (3 or more)
    const groups = []; list.forEach(n => { const c = catOf(n), last = groups[groups.length - 1]; if (last && last.c === c && ['likes', 'comments', 'follows', 'reposts', 'messages'].includes(c)) last.items.push(n); else groups.push({ c, items: [n] }); });
    const item = n => '<div class="notification-item' + (n.read ? '' : ' v13-new') + '" data-id="' + esc(n.id) + '"><div class="notification-icon"><i class="fa-solid ' + (ICON[catOf(n)] || 'fa-bell') + '"></i></div><div style="flex:1"><div>' + safeText(n.text) + '</div><span class="notification-time">' + timeAgo(n.created) + '</span></div>' + (n.read ? '' : '<button class="v13-mark" data-read="' + esc(n.id) + '" title="Mark as read"><i class="fa-solid fa-check"></i></button>') + '</div>';
    groups.forEach((g, gi) => {
      if (g.items.length < 3) { html += g.items.map(item).join(''); return; }
      const gid = g.c + '-' + g.items[0].id, open = openGroups[gid], un = g.items.filter(n => !n.read).length;
      html += '<div class="v13-group"><button class="v13-group-h" data-g="' + esc(gid) + '"><div class="notification-icon"><i class="fa-solid ' + (ICON[g.c] || 'fa-bell') + '"></i></div><div style="flex:1;text-align:left"><strong>' + g.items.length + ' ' + (CATS[g.c] || 'notifications').toLowerCase() + '</strong><div class="notification-time">' + safeText(g.items[0].text) + ' and ' + (g.items.length - 1) + ' more · ' + timeAgo(g.items[0].created) + '</div></div>' + (un ? '<span class="v13-badge">' + un + '</span>' : '') + '<i class="fa-solid fa-chevron-' + (open ? 'up' : 'down') + '"></i></button>' + (open ? '<div class="v13-group-b">' + g.items.map(item).join('') + '</div>' : '') + '</div>';
    });
    box.innerHTML = html;
    box.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { if (b.dataset.f === '__prefs') return notifPrefs(); nFilter = b.dataset.f; renderNotifications(); });
    box.querySelectorAll('[data-read]').forEach(b => b.onclick = e => { e.stopPropagation(); const n = (appData.notifications || []).find(x => String(x.id) === b.dataset.read); if (n) { n.read = true; save(); renderNotifications(); } });
    box.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { openGroups[b.dataset.g] = !openGroups[b.dataset.g]; renderNotifications(); });
    box.querySelectorAll('[data-acc]').forEach(b => b.onclick = () => respond(Number(b.dataset.acc) || b.dataset.acc, true));
    box.querySelectorAll('[data-dec]').forEach(b => b.onclick = () => respond(Number(b.dataset.dec) || b.dataset.dec, false));
  };
  function notifPrefs() {
    const v = V();
    const box = sheet('Notification settings', Object.keys(CATS).map(c => '<label class="v13-switch"><input type="checkbox" data-c="' + c + '" ' + (prefOn(c) ? 'checked' : '') + '><span>' + CATS[c] + '</span></label>').join('') + '<label class="v13-switch"><input type="checkbox" data-c="vibrate" ' + (v.prefs.vibrate !== false ? 'checked' : '') + '><span>Vibrate on new notification <small>Phones only — replaces the sound</small></span></label>');
    box.querySelectorAll('input[data-c]').forEach(i => i.onchange = () => { V().prefs[i.dataset.c] = i.checked; save(); renderNotifications(); if (i.dataset.c === 'vibrate' && i.checked) vibrate([120, 60, 120]); });
  }
  function startRemoteNotifs() {
    if (!hasSb() || !me() || startRemoteNotifs.on) return; startRemoteNotifs.on = me();
    const take = r => { const v = V(); if (!r || v.seen[r.id]) return; v.seen[r.id] = 1; const ks = Object.keys(v.seen); if (ks.length > 300) ks.slice(0, 100).forEach(k => delete v.seen[k]); addNotification(r.type || 'bell', r.body || ''); if (/friend request/i.test(r.body || '')) loadFriendState(); };
    try { sb.channel('v13-notif-' + me()).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: 'user_id=eq.' + me() }, p => take(p.new)).subscribe(); } catch (e) { }
    sb.from('notifications').select('*').eq('user_id', me()).order('created_at', { ascending: false }).limit(30).then(({ data }) => (data || []).reverse().forEach(take), () => { });
  }
  async function birthdayCheck() {
    if (!me()) return; const v = V(), now = new Date(), md = (now.getMonth() + 1) * 100 + now.getDate(), yr = now.getFullYear();
    const bd = (currentUser.user_metadata || {}).birth_date;
    const mmdd = s => { const d = String(s || '').split('-'); return d.length >= 3 ? Number(d[1]) * 100 + Number(d[2]) : null; };
    if (bd && mmdd(bd) === md && v.seen['bd-me-' + yr] !== 1) { v.seen['bd-me-' + yr] = 1; addNotification('birthday', '🎂 Happy birthday! Socio wishes you a great day.'); }
    const friends = Object.keys(FR.map).filter(u => FR.map[u] === 'friends'); if (!friends.length) return;
    try {
      const { data } = await sb.from('profiles').select('username,birth_date').in('username', friends.map(u => (profByName[u] || { username: u }).username)).not('birth_date', 'is', null);
      (data || []).forEach(p => { if (mmdd(p.birth_date) === md && v.seen['bd-' + p.username + yr] !== 1) { v.seen['bd-' + p.username + yr] = 1; addNotification('birthday', '🎂 It’s @' + p.username + '’s birthday today!'); } });
      save();
    } catch (e) { }
  }

  /* ============================ PRESENCE DOTS ============================ */
  const PRES = { state: {} };
  function quality() {
    if (!navigator.onLine) return 'off'; const c = navigator.connection;
    if (c && (['slow-2g', '2g'].includes(c.effectiveType) || (c.rtt && c.rtt > 900) || (c.downlink && c.downlink < .4))) return 'poor'; return 'good';
  }
  let presCh = null;
  function startPresence() {
    if (!hasSb() || !me() || presCh) return;
    presCh = sb.channel('socio-v13-presence', { config: { presence: { key: me() } } });
    presCh.on('presence', { event: 'sync' }, () => { PRES.state = presCh.presenceState(); paintDots(); });
    presCh.subscribe(async st => { if (st === 'SUBSCRIBED') { track(); } });
    const track = () => { if (quality() === 'off') return; try { presCh.track({ q: quality(), t: Date.now() }); } catch (e) { } };
    setInterval(track, 20000);
    window.addEventListener('online', track); window.addEventListener('offline', () => { try { presCh.untrack(); } catch (e) { } });
    if (navigator.connection) navigator.connection.addEventListener('change', track);
    document.addEventListener('visibilitychange', () => { if (document.hidden) { try { presCh.untrack(); } catch (e) { } } else track(); });
  }
  function statusOf(username) {
    const p = profByName[String(username || '').toLowerCase()]; if (!p) return 'off';
    const e = PRES.state[p.id]; if (!e || !e.length) return 'off'; return (e[e.length - 1].q === 'poor') ? 'poor' : 'on';
  }
  function dot(el, st) {
    if (!el) return; let w = el.parentElement;
    if (!w || !w.classList.contains('v13-av')) { w = document.createElement('span'); w.className = 'v13-av'; el.replaceWith(w); w.appendChild(el); }
    let d = w.querySelector('.v13-dot'); if (!d) { d = document.createElement('i'); d.className = 'v13-dot'; w.appendChild(d); }
    d.className = 'v13-dot ' + st; d.title = st === 'on' ? 'Online' : st === 'poor' ? 'Poor network' : 'Offline';
  }
  function paintDots() {
    try {
      const key = conversationKey();
      if (key && !String(key).startsWith('group:')) dot($('dm-active-avatar'), statusOf(key));
      document.querySelectorAll('#dm-list .dm-item[data-key]').forEach(r => { const k = r.dataset.key; if (String(k).startsWith('group:')) return; dot(r.querySelector('img.avatar'), statusOf(k)); });
      const up = $('view-userprofile'); const h = up && up.querySelector('.profile-main h2');
      if (h) { const img = up.querySelector('.profile-main img.avatar, .profile-main .v13-av img'); dot(img, statusOf(h.textContent.replace(/^@/, ''))); }
    } catch (e) { }
  }

  /* ============================ PROFILE: hide followers, photo view ============================ */
  function addHideFollowers() {
    const pane = $('view-settings'); if (!pane || $('v13-hidefol')) return;
    const c = document.createElement('div'); c.className = 'card v13-card'; c.id = 'v13-hidefol';
    c.innerHTML = '<h3>Privacy</h3><label class="v13-switch"><input type="checkbox" id="v13-hf" ' + (V().hideFollowers ? 'checked' : '') + '><span>Hide my followers <small>Nobody else can see your followers count</small></span></label>';
    pane.appendChild(c);
    $('v13-hf').onchange = async e => { V().hideFollowers = e.target.checked; save(); if (hasSb() && me()) { const { error } = await sb.from('profiles').update({ hide_followers: e.target.checked }).eq('id', me()); if (error) say('Saved here — run supabase-v13.sql to hide it for everyone'); else say(e.target.checked ? 'Followers hidden' : 'Followers visible'); } };
  }
  const _sup = showUserProfile;
  showUserProfile = async function () {
    const r = await _sup.apply(this, arguments);
    try {
      const pane = $('view-userprofile'), h = pane && pane.querySelector('.profile-main h2'); if (!h) return r;
      const uname = h.textContent.replace(/^@/, ''), p = profByName[uname.toLowerCase()];
      if (p && hasSb()) {
        const { data } = await sb.from('profiles').select('hide_followers').eq('id', p.id).maybeSingle();
        if (data && data.hide_followers) { [...pane.querySelectorAll('.profile-stats span')].filter(s => /followers/i.test(s.textContent)).forEach(s => { s.innerHTML = '<i class="fa-solid fa-lock"></i> followers hidden'; }); }
      }
      relabelFollow(); paintDots();
    } catch (e) { }
    return r;
  };
  document.addEventListener('click', e => {
    const img = e.target.closest('#view-profile .profile-main img.avatar, #view-userprofile .profile-main img.avatar, #view-profile img.avatar[style*="100px"]');
    if (img && img.src) { try { openLightbox(img.src, 'image', 'Profile photo'); } catch (x) { } }
    const tag = e.target.closest('.hashtag,[data-tag]');
    if (tag) { const t = (tag.dataset.tag || tag.textContent).replace(/^#/, ''); e.preventDefault(); try { switchView('explore'); const s = document.querySelector('#view-explore input[type=search],#view-explore input'); if (s) { s.value = '#' + t; s.dispatchEvent(new Event('input', { bubbles: true })); } } catch (x) { } }
    const un = e.target.closest('[data-username]'); if (un && !e.target.closest('button,a')) { try { openProfile(un.dataset.username); } catch (x) { } }
  });

  /* ============================ SIGN-UP: birthday, gender, unique username ============================ */
  const SU = { taken: false, checking: false };
  function addSignupFields() {
    const g = $('auth-username-group'); if (!g || $('auth-dob-group')) return;
    const x = document.createElement('div');
    x.id = 'auth-dob-group'; x.style.display = 'none';
    x.innerHTML = '<div class="form-group"><label for="auth-dob">Date of birth</label><input id="auth-dob" class="form-control" type="date" max="' + new Date().toISOString().slice(0, 10) + '"></div><div class="form-group"><label for="auth-gender">Gender</label><select id="auth-gender" class="form-control"><option value="">Select…</option><option>Male</option><option>Female</option><option>Other</option><option>Prefer not to say</option></select></div>';
    g.after(x);
    const u = $('auth-username'); if (u) { const m = document.createElement('small'); m.id = 'v13-uname-msg'; m.className = 'v13-uname'; u.after(m); let t = null; u.addEventListener('input', () => { clearTimeout(t); SU.taken = false; m.textContent = ''; const val = u.value.trim().replace(/^@/, ''); if (val.length < 3) return; SU.checking = true; t = setTimeout(() => checkUsername(val), 400); }); }
  }
  async function checkUsername(val) {
    const m = $('v13-uname-msg'); let free = true;
    try {
      let r = await sb.rpc('username_available', { u: val });
      if (r.error) { r = await sb.from('profiles').select('id').ilike('username', val).limit(1); free = !(r.data && r.data.length); } else free = !!r.data;
    } catch (e) { free = true; }
    SU.checking = false; SU.taken = !free;
    if (m && $('auth-username').value.trim().replace(/^@/, '') === val) { m.textContent = free ? '✓ Username is available' : '✗ That username is already taken'; m.className = 'v13-uname ' + (free ? 'ok' : 'bad'); }
  }
  const _tab = authTab;
  authTab = function (mode) { _tab.apply(this, arguments); const g = $('auth-dob-group'); if (g) g.style.display = mode === 'signup' ? '' : 'none'; };
  const _sub = authSubmit;
  authSubmit = function (e) {
    const g = $('auth-dob-group');
    if (g && g.style.display !== 'none') {
      const dob = $('auth-dob').value, gen = $('auth-gender').value, bad = m => { e.preventDefault(); setAuthMsg(m, 'error'); };
      if (!dob) return bad('Please add your date of birth.');
      const age = (Date.now() - Date.parse(dob)) / 31557600000; if (!(age >= 13)) return bad('You must be at least 13 years old to join Socio.');
      if (age > 120) return bad('Please enter a valid date of birth.');
      if (!gen) return bad('Please choose your gender.');
      if (SU.taken) return bad('That username is already taken — pick another one.');
    }
    return _sub.apply(this, arguments);
  };
  function patchSignUp() {
    if (!hasSb() || sb.auth.__v13) return; sb.auth.__v13 = 1; const o = sb.auth.signUp.bind(sb.auth);
    sb.auth.signUp = function (args) {
      try { const dob = $('auth-dob') && $('auth-dob').value, gen = $('auth-gender') && $('auth-gender').value; if (dob) { args = Object.assign({}, args); args.options = Object.assign({}, args.options); args.options.data = Object.assign({}, args.options.data, { birth_date: dob, gender: gen }); } } catch (e) { }
      return o(args);
    };
    sb.auth.onAuthStateChange((ev, s) => { if (s && s.user && (s.user.user_metadata || {}).birth_date) { sb.from('profiles').update({ birth_date: s.user.user_metadata.birth_date, gender: s.user.user_metadata.gender || null }).eq('id', s.user.id).then(() => { }, () => { }); } });
  }

  /* ============================ AVATAR CROP / ZOOM ============================ */
  document.addEventListener('change', e => {
    const inp = e.target; if (!inp || inp.type !== 'file' || !['avatar-file', 'profile-photo-input'].includes(inp.id) || inp.__cropped) return;
    const f = inp.files && inp.files[0]; if (!f || !/^image\//.test(f.type)) return;
    e.stopImmediatePropagation(); e.preventDefault(); cropper(f, blob => {
      const nf = new File([blob], (f.name || 'avatar').replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
      try { const dt = new DataTransfer(); dt.items.add(nf); inp.files = dt.files; } catch (x) { return; }
      inp.__cropped = true; inp.dispatchEvent(new Event('change', { bubbles: true })); inp.__cropped = false;
    }, () => { inp.value = ''; });
  }, true);
  function cropper(file, done, cancel) {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const S = 280, box = sheet('Crop your photo', '<div class="v13-crop"><canvas id="v13-cv" width="' + S + '" height="' + S + '"></canvas></div><input type="range" id="v13-zoom" min="1" max="4" step="0.01" value="1" aria-label="Zoom"><p class="muted-line" style="text-align:center">Drag to move · slider to zoom</p><div class="sx-actions" style="display:flex;gap:8px;justify-content:flex-end"><button class="btn btn-secondary" id="v13-cc">Cancel</button><button class="btn" id="v13-ok">Use photo</button></div>');
      const cv = $('v13-cv'), g = cv.getContext('2d'); let z = 1, ox = 0, oy = 0;
      const base = Math.max(S / img.width, S / img.height);
      const clamp = () => { const w = img.width * base * z, h = img.height * base * z; ox = Math.min(0, Math.max(S - w, ox)); oy = Math.min(0, Math.max(S - h, oy)); };
      const draw = () => { clamp(); g.clearRect(0, 0, S, S); g.drawImage(img, ox, oy, img.width * base * z, img.height * base * z); g.save(); g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.rect(0, 0, S, S); g.arc(S / 2, S / 2, S / 2 - 4, 0, 6.283, true); g.fill('evenodd'); g.restore(); };
      ox = (S - img.width * base) / 2; oy = (S - img.height * base) / 2; draw();
      let drag = null; cv.style.touchAction = 'none';
      cv.onpointerdown = e => { drag = [e.clientX - ox, e.clientY - oy]; cv.setPointerCapture(e.pointerId); };
      cv.onpointermove = e => { if (!drag) return; ox = e.clientX - drag[0]; oy = e.clientY - drag[1]; draw(); };
      cv.onpointerup = () => { drag = null; };
      $('v13-zoom').oninput = e => { const nz = Number(e.target.value), cx = (S / 2 - ox) / z, cy = (S / 2 - oy) / z; z = nz; ox = S / 2 - cx * nz; oy = S / 2 - cy * nz; draw(); };
      $('v13-cc').onclick = () => { closeSheet(); URL.revokeObjectURL(url); cancel && cancel(); };
      $('v13-ok').onclick = () => {
        const out = document.createElement('canvas'); out.width = out.height = 512; const og = out.getContext('2d'); const k = 512 / S;
        og.drawImage(img, ox * k, oy * k, img.width * base * z * k, img.height * base * z * k);
        out.toBlob(b => { closeSheet(); URL.revokeObjectURL(url); done(b); }, 'image/jpeg', .9);
      };
    };
    img.onerror = () => { URL.revokeObjectURL(url); say('Could not read that image'); cancel && cancel(); }; img.src = url;
  }

  /* ============================ SHORTCUTS & GESTURES ============================ */
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if ($('v13-sheet')) { closeSheet(); return; }
    document.querySelectorAll('.modal-overlay.active,.sx-back,.lightbox.open,#lb.open').forEach(el => el.classList.remove('active', 'open'));
    const fs = document.fullscreenElement; if (fs) document.exitFullscreen().catch(() => { });
  });
  document.addEventListener('mousedown', e => {   // click outside a popup closes it
    const o = e.target; if (o && o.classList && o.classList.contains('modal-overlay') && o.classList.contains('active')) o.classList.remove('active');
  });
  // drag & drop upload
  ['dragover', 'drop'].forEach(ev => document.addEventListener(ev, e => {
    if (!e.dataTransfer || ![...(e.dataTransfer.types || [])].includes('Files')) return; e.preventDefault();
    if (ev !== 'drop') return;
    const files = [...e.dataTransfer.files]; if (!files.length) return;
    if ($('view-messages') && $('view-messages').classList.contains('active') && conversationKey()) { files.forEach(f => sendAttachment({ files: [f], value: '' })); return; }
    const pf = $('post-file'); if (pf) { try { const dt = new DataTransfer(); dt.items.add(files[0]); pf.files = dt.files; openModal('create-post-modal'); previewPostFile(pf); } catch (x) { } }
  }));
  // pull to refresh + load more
  function refreshFeed() {
    say('Refreshing…');
    const jobs = []; ['loadNetworkFeed', 'loadMyPosts', 'loadMyStories', 'loadFollows'].forEach(n => { try { const f = eval('typeof ' + n + '==="function"?' + n + ':null'); if (f) jobs.push(Promise.resolve(f())); } catch (x) { } });
    Promise.allSettled(jobs).then(() => { try { renderTrending(); } catch (x) { } say('Feed updated'); });
  }
  (function pull() {
    let y0 = null, ind = null;
    const feedActive = () => $('view-feed') && $('view-feed').classList.contains('active');
    document.addEventListener('touchstart', e => { y0 = (feedActive() && (window.scrollY || document.documentElement.scrollTop) <= 0) ? e.touches[0].clientY : null; }, { passive: true });
    document.addEventListener('touchmove', e => { if (y0 == null) return; const d = e.touches[0].clientY - y0; if (d > 10) { if (!ind) { ind = document.createElement('div'); ind.className = 'v13-ptr'; ind.innerHTML = '<i class="fa-solid fa-arrow-down"></i>'; document.body.appendChild(ind); } ind.style.transform = 'translate(-50%,' + Math.min(70, d / 2) + 'px)'; ind.classList.toggle('go', d > 120); } }, { passive: true });
    document.addEventListener('touchend', () => { if (ind) { const go = ind.classList.contains('go'); ind.remove(); ind = null; if (go) refreshFeed(); } y0 = null; });
  })();
  window.addEventListener('scroll', () => {
    const feed = $('view-feed'); if (!feed || !feed.classList.contains('active') || loadMoreBusy) return;
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 300) { loadMoreBusy = true; window.dispatchEvent(new CustomEvent('socio:loadmore')); setTimeout(() => { loadMoreBusy = false; }, 1500); }
  }, { passive: true });
  let loadMoreBusy = false;

  /* ============================ BOOT ============================ */
  const _sv = switchView;
  switchView = function (id) { const r = _sv.apply(this, arguments); setTimeout(() => { try { if (id === 'feed') renderTrending(); if (id === 'notifications') renderNotifications(); if (id === 'settings') addHideFollowers(); if (id === 'messages') { addGear(); addVoice(); wireInput(); renderChatList(''); } } catch (e) { } }, 60); return r; };
  function boot() {
    try { addSignupFields(); patchSignUp(); } catch (e) { console.warn(e); }
    try { addGear(); addVoice(); wireInput(); wireReels(); wireFeedMedia(); addHideFollowers(); } catch (e) { console.warn(e); }
    new MutationObserver(() => { try { relabelFollow(); wireReels(); wireFeedMedia(); } catch (e) { } }).observe(document.body, { childList: true, subtree: true });
  }
  function afterLogin() {
    if (!hasSb() || !me() || afterLogin.done === me()) return; afterLogin.done = me();
    loadFriendState().then(birthdayCheck); startRemoteNotifs(); startPresence(); renderTrending(); renderChatList(''); renderNotifications();
  }
  boot();
  let tries = 0; const iv = setInterval(() => { tries++; try { patchSignUp(); addSignupFields(); } catch (e) { } if (me()) afterLogin(); if (tries > 600) clearInterval(iv); }, 1000);
  window.Socio13 = { refreshFeed, renderTrending, loadFriendState };
})();
