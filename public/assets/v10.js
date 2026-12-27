/* =====================================================================
   Socio v10
   - group admin can delete a group (members can leave)
   - deleted messages ("🚫 This message was deleted") are locked + WhatsApp-style bubbles
   - Reels only accept vertical 9:16 videos (max 90 s)
   - Socio watermark on every uploaded image (burned in) and every video (overlay)
   - default profile picture = Socio logo
   - every user gets their own streak emoji
   - likes / comments from other users update live (+1) and notify the owner
   Loaded after v9.js. Run supabase-complete.sql once.
   ===================================================================== */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const LOGO = '/assets/logo.svg';
  const SYS_DEL = '🚫 This message was deleted';
  const meId = () => { try { return myId(); } catch (e) { return currentUser && currentUser.id; } };

  /* ---------- default profile picture = Socio logo ---------- */
  makeAvatar = function () { return LOGO; };
  function isGeneratedAvatar(a) { return typeof a === 'string' && a.startsWith('data:image/svg+xml') && a.includes('hsl('); }
  function cleanLegacyAvatar() {
    try { if (appData.profile && isGeneratedAvatar(appData.profile.avatar)) { appData.profile.avatar = ''; saveData(); } } catch (e) { }
    const img = $('prof-display-img'); if (img && (!appData.profile || !appData.profile.avatar)) img.src = LOGO;
  }

  /* ---------- a different streak emoji for every user ---------- */
  const EMOJIS = ['🦊', '🐼', '🐯', '🦁', '🐸', '🐙', '🦄', '🐳', '🦋', '🐝', '🐢', '🦉', '🐧', '🐨', '🦖', '🐬', '🦈', '🐺', '🦜', '🐞',
    '🌵', '🍀', '🌸', '🌻', '🍉', '🍓', '🍒', '🥑', '🍕', '🍩', '🎧', '🎮', '🚀', '🛸', '🌈', '⭐', '🌙', '⚡', '💎', '🎨',
    '🎸', '🏀', '⚽', '🎯', '🧩', '🔮', '🪐', '🌊', '🍄', '🦩', '🦚', '🐲', '🧸', '🎈', '🪁', '🛼', '🥁', '🎺', '🍭', '🧁'];
  window.userEmoji = function () {
    const k = String(meId() || (appData.profile && appData.profile.username) || 'nova');
    let h = 7; for (const c of k) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return EMOJIS[h % EMOJIS.length];
  };

  /* ---------- group admin: delete group / members: leave ---------- */
  const activeGroup = () => (appData.groups || []).find(g => 'group:' + g.id === conversationKey());
  const isAdmin = g => !!(g && g.ownerId && g.ownerId === meId());

  function ensureGroupButtons() {
    const bar = document.querySelector('.dm-header-actions'); if (!bar) return;
    const mk = (id, title, icon, fn) => {
      let b = $(id);
      if (!b) { b = document.createElement('button'); b.id = id; b.title = title; b.innerHTML = '<i class="fa-solid ' + icon + '"></i>'; b.style.display = 'none'; b.onclick = fn; bar.insertBefore(b, bar.querySelector('[onclick^="startCall"]')); }
      return b;
    };
    const del = mk('group-delete-button', 'Delete group (admin only)', 'fa-trash', deleteActiveGroup);
    const leave = mk('group-leave-button', 'Leave group', 'fa-right-from-bracket', leaveActiveGroup);
    const g = activeGroup(), admin = isAdmin(g);
    del.style.display = admin ? 'inline-flex' : 'none';
    leave.style.display = g && !admin ? 'inline-flex' : 'none';
    const edit = $('group-edit-button'); if (edit) edit.style.display = admin ? 'inline-flex' : 'none';
  }
  const _updateChatTools = updateChatTools;
  updateChatTools = function () { _updateChatTools(); try { ensureGroupButtons(); } catch (e) { console.warn(e); } };

  function dropGroupLocal(id) {
    const key = 'group:' + id;
    appData.groups = (appData.groups || []).filter(x => x.id !== id);
    if (appData.conversations) delete appData.conversations[key];
    const wasActive = conversationKey() === key;
    if (wasActive) appData.activeConversation = '';
    saveData();
    renderChatList(($('chat-search') || {}).value || '');
    if (wasActive) {
      const box = $('dm-messages-container'); if (box) box.innerHTML = '<div class="empty-state" style="margin:auto">Select a conversation</div>';
      const t = $('dm-active-title'); if (t) t.textContent = 'Select a conversation';
      ['group-delete-button', 'group-leave-button', 'group-edit-button'].forEach(i => { const b = $(i); if (b) b.style.display = 'none'; });
    }
    if ($('view-friends') && $('view-friends').classList.contains('active')) renderFriends();
  }
  function deleteActiveGroup() {
    const g = activeGroup(); if (!g) return;
    if (!isAdmin(g)) { toast('Only the group admin can delete this group.'); return; }
    confirmBox('Delete "' + g.name + '"?', 'The group and all of its messages will be deleted for every member. This cannot be undone.', 'Delete group', async () => {
      try { const { error } = await sb.rpc('delete_group', { gid: g.id }); if (error) throw error; dropGroupLocal(g.id); toast('Group deleted'); }
      catch (e) { toast(dbErr(e)); }
    });
  }
  function leaveActiveGroup() {
    const g = activeGroup(); if (!g) return;
    confirmBox('Leave "' + g.name + '"?', 'You will stop receiving messages from this group.', 'Leave', async () => {
      try { const { error } = await sb.rpc('leave_group', { gid: g.id }); if (error) throw error; dropGroupLocal(g.id); toast('You left the group'); }
      catch (e) { toast(dbErr(e)); }
    });
  }
  window.deleteActiveGroup = deleteActiveGroup; window.leaveActiveGroup = leaveActiveGroup;

  /* ---------- chat: deleted messages are locked, WhatsApp-style bubbles ---------- */
  function decorateChat() {
    const box = $('dm-messages-container'); if (!box) return;
    const key = conversationKey();
    box.classList.toggle('is-group', String(key).startsWith('group:'));
    const msgs = getConversation(key), rows = box.querySelectorAll('.msg-row');
    if (rows.length !== msgs.length) return;
    msgs.forEach((m, i) => {
      if (!m.deletedAll && m.text !== SYS_DEL) return;
      const row = rows[i]; row.classList.add('is-deleted');
      const b = row.querySelector('.msg-bubble');
      if (b) { b.classList.add('deleted'); b.onclick = null; b.querySelectorAll('img,video,a,.msg-quote,.chat-vid').forEach(n => n.remove()); }
      const act = row.querySelector('.msg-actions'); if (act) act.remove();
    });
  }
  const _restoreMessages = restoreMessages;
  restoreMessages = function () { _restoreMessages(); try { decorateChat(); } catch (e) { console.warn(e); } };

  /* ---------- Reels: only vertical 9:16, max 90 seconds ---------- */
  const REEL = { min: 0.5, max: 0.625, maxSec: 90 };
  function probeVideo(src) {
    return new Promise(res => {
      const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true; let done = false;
      const fin = r => { if (done) return; done = true; v.removeAttribute('src'); try { v.load(); } catch (e) { } res(r); };
      v.onloadedmetadata = () => fin({ w: v.videoWidth, h: v.videoHeight, d: v.duration });
      v.onerror = () => fin(null); setTimeout(() => fin(null), 12000); v.src = src;
    });
  }
  async function checkReel(src) {
    const m = await probeVideo(src);
    if (!m || !m.w || !m.h) return { ok: false, msg: 'Could not read that video. Please use an MP4 file.' };
    const r = m.w / m.h;
    if (r < REEL.min || r > REEL.max) return { ok: false, msg: 'Reels must be vertical 9:16 (for example 1080×1920). Your video is ' + m.w + '×' + m.h + '.' };
    if (isFinite(m.d) && m.d > REEL.maxSec) return { ok: false, msg: 'Reels can be up to ' + REEL.maxSec + ' seconds. Your video is ' + Math.round(m.d) + ' s.' };
    return { ok: true };
  }
  const _previewPostFile = previewPostFile;
  previewPostFile = async function (input) {
    const f = input.files && input.files[0];
    _previewPostFile(input);
    if (postMode === 'reel' && f && f.type.startsWith('video/') && pendingPostFile === f) {
      const u = URL.createObjectURL(f); const r = await checkReel(u); URL.revokeObjectURL(u);
      if (!r.ok) { toast(r.msg); clearPostPreview(); input.value = ''; }
    }
  };
  const _setPostMode = setPostMode;
  setPostMode = function (m) {
    _setPostMode(m);
    const l = $('post-file-label'); if (l) l.textContent = m === 'reel' ? 'Choose a vertical video (9:16, up to 90 s, 50 MB max)' : 'Choose a photo or video';
    if (m === 'reel' && pendingPostFile && pendingPostType === 'video') {
      const u = URL.createObjectURL(pendingPostFile);
      checkReel(u).then(r => { URL.revokeObjectURL(u); if (!r.ok) { toast(r.msg); clearPostPreview(); const fi = $('post-file'); if (fi) fi.value = ''; } });
    }
  };
  const _publishPost = publishPost;
  publishPost = async function (e) {
    if (e && e.preventDefault) e.preventDefault();
    if (postMode === 'reel') {
      const url = ($('post-url') || {}).value ? $('post-url').value.trim() : '';
      if (!pendingPostFile && url) { toast('Checking video size…'); const r = await checkReel(url); if (!r.ok) { toast(r.msg); return; } }
    }
    return _publishPost(e);
  };

  /* ---------- Socio watermark ---------- */
  const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  async function watermarkImage(file) {
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
    const url = URL.createObjectURL(file);
    try {
      const [img, logo] = await Promise.all([loadImg(url), loadImg(LOGO).catch(() => null)]);
      const s = Math.min(1, 2560 / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0, w, h);
      const fs = Math.max(14, Math.round(Math.min(w, h) * 0.045)), pad = Math.round(fs * 0.8), ic = fs * 1.3;
      x.font = '700 ' + fs + 'px "Plus Jakarta Sans",Arial,sans-serif'; x.textBaseline = 'middle';
      const label = 'Socio', tw = x.measureText(label).width, gap = fs * 0.4;
      const total = (logo ? ic + gap : 0) + tw, left = w - pad - total, cy = h - pad - ic / 2;
      x.save(); x.globalAlpha = 0.88; x.shadowColor = 'rgba(0,0,0,.65)'; x.shadowBlur = fs * 0.35;
      if (logo) x.drawImage(logo, left, cy - ic / 2, ic, ic);
      x.fillStyle = '#fff'; x.fillText(label, left + (logo ? ic + gap : 0), cy); x.restore();
      const type = file.type === 'image/png' ? 'image/png' : file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
      const blob = await new Promise(r => c.toBlob(r, type, 0.92)); if (!blob) return file;
      const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
      return new File([blob], (file.name || 'image').replace(/\.[^.]+$/, '') + '.' + ext, { type });
    } finally { URL.revokeObjectURL(url); }
  }
  window.novaWatermarkImage = watermarkImage;
  const _uploadMedia = uploadMedia;
  uploadMedia = async function (file, folder) {
    if (folder !== 'avatar' && file && file.type && file.type.startsWith('image/')) { try { file = await watermarkImage(file); } catch (e) { console.warn('watermark skipped', e); } }
    return _uploadMedia(file, folder);
  };

  /* videos: Socio badge laid over every video player / thumbnail */
  function addVideoWM(v) {
    if (!v || v.dataset.wm || (v.closest && v.closest('#call-modal,.sc,.call2,.studio,.live-screen,.sx-overlay'))) return;
    const p = v.parentElement; if (!p) return;
    v.dataset.wm = '1'; p.classList.add('has-wm');
    if (!p.querySelector(':scope > .nova-wm')) {
      const s = document.createElement('span'); s.className = 'nova-wm'; s.setAttribute('aria-hidden', 'true');
      s.innerHTML = '<img src="' + LOGO + '" alt=""><b>Socio</b>'; p.appendChild(s);
    }
  }
  function scanWM(root) { if (!root || root.nodeType !== 1) return; if (root.tagName === 'VIDEO') addVideoWM(root); root.querySelectorAll && root.querySelectorAll('video').forEach(addVideoWM); }
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(scanWM))).observe(document.body, { childList: true, subtree: true });
  scanWM(document.body);

  /* ---------- live likes (+1) / comments between users ---------- */
  let live = null;
  const cardOf = pid => document.querySelector('[data-pid="' + pid + '"]');
  const myPost = pid => (appData.posts || []).find(p => p.dbId === pid);
  async function nameOf(uid) {
    try { await fetchProfiles([uid]); } catch (e) { }
    const p = profById[uid]; return p ? p.username : 'someone';
  }
  async function onLike(p) {
    const r = p.eventType === 'DELETE' ? p.old : p.new;
    if (!r || !r.post_id || r.user_id === meId()) return;
    const inc = p.eventType === 'INSERT' ? 1 : p.eventType === 'DELETE' ? -1 : 0; if (!inc) return;
    const c = cardOf(r.post_id); if (c && c._bump) c._bump(inc, 0);
    if (inc > 0) {
      const mine = myPost(r.post_id);
      if (mine) { const u = await nameOf(r.user_id), what = mine.type === 'video' ? 'video' : 'post'; addNotification('heart', '@' + u + ' liked your ' + what); toast('❤️ @' + u + ' liked your ' + what + ' (+1)'); }
    }
  }
  async function onComment(p) {
    const r = p.eventType === 'DELETE' ? p.old : p.new;
    if (!r || !r.post_id || r.user_id === meId()) return;
    const inc = p.eventType === 'INSERT' ? 1 : p.eventType === 'DELETE' ? -1 : 0; if (!inc) return;
    const c = cardOf(r.post_id);
    if (c) { if (c._bump) c._bump(0, inc); const cb = c.querySelector('.net-comments'); if (cb && cb.style.display !== 'none' && c._reload) c._reload(); }
    if (inc > 0) {
      const mine = myPost(r.post_id);
      if (mine) { const u = await nameOf(r.user_id); addNotification('comment', '@' + u + ' commented: ' + String(r.body || '').slice(0, 60)); toast('💬 @' + u + ' commented on your ' + (mine.type === 'video' ? 'video' : 'post')); }
    }
  }
  function startLive() {
    if (!sb || !meId()) return;
    if (live) { try { sb.removeChannel(live); } catch (e) { } live = null; }
    live = sb.channel('nova-v10-' + meId())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'post_likes' }, p => onLike(p).catch(() => { }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'post_comments' }, p => onComment(p).catch(() => { }))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'chat_groups' }, p => {
        const id = p.old && p.old.id;
        if (id && (appData.groups || []).some(g => g.id === id)) { dropGroupLocal(id); toast('A group you were in was deleted by its admin'); }
      })
      .subscribe();
  }

  /* ---------- boot ---------- */
  const _bootApp = bootApp;
  bootApp = function (user) {
    _bootApp(user);
    if (user) { cleanLegacyAvatar(); setTimeout(startLive, 900); }
    const fp = $('featured-player'); if (fp) fp.remove();
  };
  document.addEventListener('DOMContentLoaded', cleanLegacyAvatar);
})();
