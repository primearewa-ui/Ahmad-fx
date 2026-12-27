/* =====================================================================
   Socio v11 — SAFETY + ACCOUNT HUB
   - ⋯ menu on posts, reels, profiles and chats (Report, Block, Mute, Restrict, Download, Pin …)
   - Report dialog (fake accounts, harassment, spam …) → visible in /admin
   - Help & Support tickets → visible in /admin
   - Account hub: Account · Security · Privacy · Your content · Activity · Notifications ·
     Creator · Support · Legal · Account control
   - extra post details on cards (links, location, hashtags, tags, polls, products)
   - Recently deleted (30 days) with restore
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Socio, $ = S.$, esc = S.esc, say = S.say;
  const REASONS = ['Fake accounts and impersonation', 'Harassment and bullying', 'Inappropriate photos and videos', 'Spam and scams',
    'Copyright infringement', 'Fake advertisements', 'Threats and violence', 'Suspicious links', 'Private information shared without permission'];
  S.REASONS = REASONS;
  const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };
  const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch (e) { return ''; } };
  S.safeUrl = safeUrl;

  /* =====================================================================
     RELATIONS: block / restrict / mute
     ===================================================================== */
  S.blocks = { block: new Set(), restrict: new Set(), mute: new Set() }; S.blockRows = [];
  S.loadBlocks = async function () {
    if (!S.ok()) return;
    try {
      const { data } = await sb.from('user_blocks').select('*').eq('blocker_id', S.uid());
      S.blockRows = data || []; S.blocks = { block: new Set(), restrict: new Set(), mute: new Set() };
      S.blockRows.forEach(r => { if (S.blocks[r.kind]) S.blocks[r.kind].add(r.blocked_id); });
      filterFeed();
    } catch (e) { }
  };
  S.isBlocked = id => S.blocks.block.has(id);
  S.setRelation = async function (targetId, kind, on) {
    if (!S.ok()) return false;
    const q = on ? await sb.from('user_blocks').upsert({ blocker_id: S.uid(), blocked_id: targetId, kind }) : await sb.from('user_blocks').delete().eq('blocker_id', S.uid()).eq('blocked_id', targetId).eq('kind', kind);
    if (q.error) { say(S.err(q.error)); return false; }
    await S.loadBlocks(); return true;
  };
  function filterFeed() {
    try {
      document.querySelectorAll('#network-feed .post-card[data-pid]').forEach(c => {
        const po = (netPosts || []).find(p => String(p.id) === c.dataset.pid);
        if (po && (S.blocks.mute.has(po.user_id) || S.blocks.block.has(po.user_id))) c.remove();
      });
    } catch (e) { }
  }
  const _lnf = loadNetworkFeed;
  loadNetworkFeed = async function () { const r = await _lnf.apply(this, arguments); filterFeed(); return r; };

  /* =====================================================================
     POST FIELDS (draft / scheduled / pinned / extras) on my own posts
     ===================================================================== */
  const _rtp = rowToPost;
  rowToPost = function (r) {
    const p = _rtp(r);
    p.status = r.status || 'published'; p.scheduledAt = r.scheduled_at ? Date.parse(r.scheduled_at) : 0; p.audience = r.audience || 'public';
    p.allowComments = r.allow_comments !== false; p.allowSharing = r.allow_sharing !== false; p.allowDownload = r.allow_download !== false;
    p.pinned = !!r.pinned; p.cover = r.cover_url || ''; p.tags = r.tags || []; p.link = r.link_url || ''; p.product = r.product_url || '';
    p.location = r.location || ''; p.mentions = r.mentions || []; p.poll = r.poll || null; p.extra = r.extra_media || null;
    return p;
  };
  const visible = p => { const st = p.status || 'published'; return st === 'published' || (st === 'scheduled' && (p.scheduledAt || 0) <= Date.now()); };
  S.postVisible = visible;
  const _rup = renderUserPosts;
  renderUserPosts = function () {
    const all = appData.posts;
    try { appData.posts = all.filter(visible).slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)); _rup.apply(this, arguments); }
    finally { appData.posts = all; }
    try { decorateOwnPosts(); } catch (e) { console.warn(e); }
  };
  const _rl = reelList;
  reelList = function () {
    return _rl.apply(this, arguments).filter(r => {
      if (r.key && r.key.startsWith('p:')) { const po = (appData.posts || []).find(p => 'p:' + p.id === r.key); if (po && !visible(po)) return false; }
      if (r.key && r.key.startsWith('n:')) { const po = (netPosts || []).find(p => 'n:' + p.id === r.key); if (po && (S.blocks.mute.has(po.user_id) || S.blocks.block.has(po.user_id))) return false; }
      return true;
    });
  };
  // soft delete: the post goes to "Recently deleted" for 30 days
  deletePost = function (id) {
    confirmBox('Delete this post?', 'It moves to Recently deleted and is removed for good after 30 days.', 'Delete', async () => {
      const po = appData.posts.find(p => p.id === id);
      if (po && po.remote) {
        const { error } = await sb.rpc('soft_delete_post', { pid: po.dbId });
        if (error) { say(S.err(error)); return; }
      } else if (po && po.mediaId) { mediaDel(po.mediaId).catch(() => { }); delete mediaURLs[po.mediaId]; }
      appData.posts = appData.posts.filter(p => p.id !== id); appData.savedIds = (appData.savedIds || []).filter(x => x !== id);
      saveData(); reelSignature = ''; renderUserPosts(); renderSavedPosts(); try { loadFeatured(0, false); } catch (e) { } say('Post deleted · find it in Recently deleted');
    });
  };

  /* =====================================================================
     ⋯ MENU
     ===================================================================== */
  S.openMenu = function (ctx) {
    ctx = ctx || {}; const items = [];
    const add = (icon, label, fn, cls) => items.push({ icon, label, fn, cls });
    if (ctx.userId && ctx.userId !== S.uid()) {
      add('fa-flag', ctx.type === 'account' ? 'Report account' : 'Report ' + (ctx.type === 'reel' ? 'reel' : ctx.type === 'video' ? 'video' : 'post'), () => S.report(ctx), 'danger');
    }
    if (ctx.copy) add('fa-link', 'Copy link', () => copyTextFallback(ctx.copy));
    if (ctx.media && ctx.allowDownload !== false) add('fa-download', 'Download', () => downloadMedia(ctx.media, ctx.type));
    if (ctx.media && ctx.allowDownload === false && ctx.userId !== S.uid()) add('fa-ban', 'Downloads turned off by the creator', () => { }, 'off');
    if (ctx.mine && ctx.postDbId) {
      add(ctx.pinned ? 'fa-thumbtack' : 'fa-thumbtack', ctx.pinned ? 'Unpin from profile' : 'Pin to profile', () => pinPost(ctx.postDbId, !ctx.pinned));
      add('fa-sliders', 'Post settings', () => S.postSettings(ctx.postDbId));
      if (ctx.localId != null) add('fa-trash', 'Delete post', () => deletePost(ctx.localId), 'danger');
    }
    if (ctx.userId && ctx.userId !== S.uid() && ctx.username) {
      const u = ctx.username, id = ctx.userId;
      add('fa-volume-xmark', S.blocks.mute.has(id) ? 'Unmute @' + u : 'Mute @' + u, async () => { if (await S.setRelation(id, 'mute', !S.blocks.mute.has(id))) say(S.blocks.mute.has(id) ? '@' + u + ' muted' : '@' + u + ' unmuted'); });
      add('fa-user-lock', S.blocks.restrict.has(id) ? 'Remove restriction on @' + u : 'Restrict @' + u, async () => { if (await S.setRelation(id, 'restrict', !S.blocks.restrict.has(id))) say(S.blocks.restrict.has(id) ? '@' + u + ' restricted — they can no longer comment or message you' : 'Restriction removed'); });
      add('fa-user-slash', S.blocks.block.has(id) ? 'Unblock @' + u : 'Block @' + u, () => {
        if (S.blocks.block.has(id)) { S.setRelation(id, 'block', false).then(r => r && say('@' + u + ' unblocked')); return; }
        confirmBox('Block @' + u + '?', 'They won’t be able to see your posts, message or call you, and you won’t see theirs.', 'Block', async () => { if (await S.setRelation(id, 'block', true)) { say('@' + u + ' blocked'); filterFeed(); try { if (document.getElementById('view-userprofile').classList.contains('active')) switchView('feed'); } catch (e) { } } });
      }, 'danger');
    }
    const acct = [
      ['fa-shield-halved', 'Account Security', 'security'], ['fa-lock', 'Privacy Settings', 'privacy'], ['fa-user-slash', 'Blocked Accounts', 'blocked'],
      ['fa-clock-rotate-left', 'Login Activity', 'login'], ['fa-flag', 'Report Center', 'reports'], ['fa-life-ring', 'Help & Support', 'support'],
      ['fa-file-contract', 'Terms & Conditions', 'terms'], ['fa-user-shield', 'Privacy Policy', 'privacy-policy'], ['fa-people-group', 'Community Guidelines', 'guidelines'],
      ['fa-user-xmark', 'Deactivate or Delete Account', 'control']];
    const sh = S.sheet(ctx.title || 'More', '', { cls: 'sx-small sx-menu' });
    const list = document.createElement('div'); list.className = 'sx-list';
    const mk = (it, closeAfter) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'sx-item' + (it.cls ? ' ' + it.cls : '');
      b.innerHTML = '<i class="fa-solid ' + it.icon + '"></i><span>' + esc(it.label) + '</span>';
      b.onclick = () => { if (it.cls === 'off') return; sh.close(); it.fn(); }; return b;
    };
    items.forEach(i => list.appendChild(mk(i)));
    if (items.length) { const hr = document.createElement('div'); hr.className = 'sx-sep'; list.appendChild(hr); }
    acct.forEach(a => list.appendChild(mk({ icon: a[0], label: a[1], fn: () => S.openHub(a[2]) })));
    sh.body.appendChild(list);
  };
  async function downloadMedia(url, type) {
    try {
      say('Preparing download…'); const r = await fetch(url); const b = await r.blob();
      const a = document.createElement('a'); a.href = URL.createObjectURL(b);
      a.download = 'socio-' + Date.now() + (b.type.split('/')[1] ? '.' + b.type.split('/')[1].split(';')[0] : ''); document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    } catch (e) { window.open(url, '_blank', 'noopener'); }
  }
  async function pinPost(dbId, pin) {
    if (pin) await sb.from('posts').update({ pinned: false }).eq('user_id', S.uid()).eq('pinned', true);
    const { error } = await sb.from('posts').update({ pinned: pin }).eq('id', dbId);
    if (error) { say(S.err(error)); return; }
    (appData.posts || []).forEach(p => { if (p.remote) p.pinned = (p.dbId === dbId) ? pin : (pin ? false : p.pinned); });
    renderUserPosts(); say(pin ? 'Pinned to the top of your profile' : 'Unpinned');
  }
  S.postSettings = async function (dbId) {
    const { data: r, error } = await sb.from('posts').select('*').eq('id', dbId).maybeSingle(); if (error || !r) { say('Could not load the post.'); return; }
    const tg = (id, label, on) => '<label class="setting-row"><span><strong>' + label + '</strong></span><input type="checkbox" id="ps-' + id + '"' + (on ? ' checked' : '') + '></label>';
    const sh = S.sheet('Post settings', '<div class="form-group"><label>Audience</label><select id="ps-aud" class="form-control"><option value="public">Public</option><option value="friends">Friends</option><option value="private">Only me</option></select></div>' +
      tg('com', 'Allow comments', r.allow_comments) + tg('shr', 'Allow sharing / reposting', r.allow_sharing) + tg('dl', 'Allow downloads', r.allow_download) +
      '<div class="sx-actions"><button class="btn" id="ps-save">Save</button></div>', { cls: 'sx-small' });
    $('ps-aud').value = r.audience || 'public';
    $('ps-save').onclick = async () => {
      const { error: e2 } = await sb.from('posts').update({ audience: $('ps-aud').value, allow_comments: $('ps-com').checked, allow_sharing: $('ps-shr').checked, allow_download: $('ps-dl').checked }).eq('id', dbId);
      if (e2) { say(S.err(e2)); return; } sh.close(); say('Post updated');
      const p = (appData.posts || []).find(x => x.dbId === dbId); if (p) { p.audience = $('ps-aud') ? p.audience : p.audience; }
    };
  };

  /* =====================================================================
     REPORT
     ===================================================================== */
  S.report = async function (ctx) {
    if (!S.ok()) return; if (!S.requireNotBanned()) return;
    const who = ctx.username ? ' @' + ctx.username : '';
    const sh = S.sheet('Report' + who, '<p class="muted-line" style="margin-bottom:10px">Why are you reporting this? Your report is private and goes to the Socio team.</p>' +
      '<div class="sx-radio">' + REASONS.map((r, i) => '<label class="sx-opt"><input type="radio" name="rp-reason" value="' + esc(r) + '"' + (i === 0 && ctx.type === 'account' ? ' checked' : '') + '><span>' + esc(r) + '</span></label>').join('') + '</div>' +
      '<div class="form-group" style="margin-top:12px"><label>More details (optional)</label><textarea id="rp-details" class="form-control" rows="3" maxlength="1000" placeholder="Tell us what happened…"></textarea></div>' +
      '<div class="sx-actions"><button class="btn btn-secondary" id="rp-cancel" type="button">Cancel</button><button class="btn danger-btn" id="rp-send" type="button">Submit report</button></div>', { cls: 'sx-small' });
    $('rp-cancel').onclick = sh.close;
    $('rp-send').onclick = async () => {
      const r = sh.body.querySelector('input[name=rp-reason]:checked'); if (!r) { say('Choose a reason first.'); return; }
      $('rp-send').disabled = true;
      const { error } = await sb.from('reports').insert({ reporter_id: S.uid(), target_type: ctx.type || 'account', target_id: ctx.postId ? String(ctx.postId) : (ctx.userId ? String(ctx.userId) : null), target_user_id: ctx.userId || null, reason: r.value, details: $('rp-details').value.trim() });
      if (error) { say(S.err(error)); $('rp-send').disabled = false; return; }
      sh.close();
      const done = S.sheet('Thanks for reporting', '<p>We’ll review it and take action if it breaks our rules. You can follow the status in <strong>Report Center</strong>.</p>' + (ctx.userId ? '<div class="sx-actions"><button class="btn btn-secondary" id="rp-block">Block @' + esc(ctx.username || 'user') + '</button><button class="btn" id="rp-ok">Done</button></div>' : '<div class="sx-actions"><button class="btn" id="rp-ok">Done</button></div>'), { cls: 'sx-small' });
      $('rp-ok').onclick = done.close; const bb = $('rp-block'); if (bb) bb.onclick = async () => { await S.setRelation(ctx.userId, 'block', true); say('Blocked'); done.close(); filterFeed(); };
    };
  };

  /* =====================================================================
     DECORATE: cards + profiles get a ⋯ button and extra post details
     ===================================================================== */
  const dots = fn => { const b = document.createElement('button'); b.type = 'button'; b.className = 'sx-dots'; b.title = 'More options'; b.setAttribute('aria-label', 'More options'); b.innerHTML = '<i class="fa-solid fa-ellipsis"></i>'; b.onclick = e => { e.stopPropagation(); fn(); }; return b; };
  const typeOf = po => po.kind === 'reel' ? 'reel' : (po.media_type === 'video' || po.type === 'video' ? 'video' : 'post');
  function decorateNetCard(c) {
    const po = (netPosts || []).find(p => String(p.id) === c.dataset.pid); if (!po || c.querySelector('.sx-dots')) return;
    const pr = (profById || {})[po.user_id]; const un = pr ? pr.username : '';
    const hd = c.querySelector('.post-header'); if (!hd) return;
    hd.appendChild(dots(() => S.openMenu({ title: 'Post options', type: typeOf(po), postId: po.id, userId: po.user_id, username: un, media: po.media_url, allowDownload: po.allow_download !== false, copy: po.video_code ? location.origin + '/video/' + po.video_code : location.origin + '/' + un })));
    if (po.allow_comments === false) { const ic = c.querySelector('.fa-comment'); if (ic) ic.style.display = 'none'; const cm = c.querySelector('.cm-n'); if (cm) cm.style.display = 'none'; const nb = c.querySelector('.net-comments'); if (nb) nb.remove(); const n = document.createElement('p'); n.className = 'muted-line'; n.style.marginTop = '4px'; n.textContent = 'Comments are turned off for this post.'; c.appendChild(n); }
    if (po.cover_url) { const v = c.querySelector('video'); if (v && !v.poster) v.poster = po.cover_url; }
    renderExtras(c, { postId: po.id, link: po.link_url, product: po.product_url, location: po.location, tags: po.tags, mentions: po.mentions, poll: po.poll, extra: po.extra_media, mine: false });
  }
  function decorateOwnPosts() {
    document.querySelectorAll('#feed-posts .user-post').forEach(c => {
      if (c.querySelector('.sx-dots')) return;
      const po = (appData.posts || []).find(p => String(p.id) === c.dataset.postId); if (!po) return;
      const hd = c.querySelector('.post-header'); if (!hd) return;
      hd.appendChild(dots(() => S.openMenu({ title: 'Your post', type: typeOf(po), mine: true, postDbId: po.remote ? po.dbId : null, localId: po.id, pinned: po.pinned, userId: S.uid(), username: '', media: po.media, allowDownload: true, copy: po.videoCode ? location.origin + '/video/' + po.videoCode : '' })));
      if (po.pinned) { const t = c.querySelector('.post-user div > div'); if (t) t.insertAdjacentHTML('beforeend', ' · <i class="fa-solid fa-thumbtack" title="Pinned"></i>'); }
      if (po.audience && po.audience !== 'public') { const t = c.querySelector('.post-user div > div'); if (t) t.insertAdjacentHTML('beforeend', ' · <i class="fa-solid ' + (po.audience === 'private' ? 'fa-lock' : 'fa-user-group') + '" title="' + (po.audience === 'private' ? 'Only me' : 'Friends') + '"></i>'); }
      if (po.cover) { const v = c.querySelector('video'); if (v && !v.poster) v.poster = po.cover; }
      renderExtras(c, { postId: po.dbId, link: po.link, product: po.product, location: po.location, tags: po.tags, mentions: po.mentions, poll: po.poll, extra: po.extra, mine: true });
    });
  }
  function decorateReel(c) {
    const key = c.dataset.key || ''; const side = c.querySelector('.reel-side-actions'); if (!side || side.querySelector('.sx-dots-reel')) return;
    let ctx = null;
    if (key.startsWith('n:')) { const po = (netPosts || []).find(p => 'n:' + p.id === key); if (po) { const pr = (profById || {})[po.user_id]; ctx = { title: 'Reel options', type: typeOf(po), postId: po.id, userId: po.user_id, username: pr ? pr.username : '', media: po.media_url, allowDownload: po.allow_download !== false, copy: po.video_code ? location.origin + '/video/' + po.video_code : '' }; } }
    else if (key.startsWith('p:')) { const po = (appData.posts || []).find(p => 'p:' + p.id === key); if (po) ctx = { title: 'Your reel', type: typeOf(po), mine: true, postDbId: po.remote ? po.dbId : null, localId: po.id, pinned: po.pinned, userId: S.uid(), media: po.media, allowDownload: true, copy: po.videoCode ? location.origin + '/video/' + po.videoCode : '' }; }
    if (!ctx) ctx = { title: 'More' };
    const w = document.createElement('div'); w.className = 'reel-act'; const b = dots(() => S.openMenu(ctx)); b.className = 'reel-action-btn sx-dots-reel'; w.appendChild(b); side.appendChild(w);
  }
  function decorateProfiles() {
    const up = document.querySelector('#view-userprofile .profile-main');
    if (up && !up.querySelector('.sx-dots')) {
      const h = up.querySelector('h2'); const un = h ? h.textContent.replace(/^@/, '') : '';
      const btn = dots(() => { const p = Object.values(profById || {}).find(x => x && x.username === un); S.openMenu({ title: '@' + un, type: 'account', userId: p ? p.id : null, username: un, copy: location.origin + '/' + un }); });
      btn.classList.add('sx-dots-profile'); const row = h && h.parentElement; if (row) row.appendChild(btn);
      const pp = Object.values(profById || {}).find(x => x && x.username === un);
      if (pp && !up.dataset.hf) { up.dataset.hf = '1'; sb.from('user_settings').select('hide_followers').eq('user_id', pp.id).maybeSingle().then(({ data }) => { if (data && data.hide_followers) { const st = up.querySelector('.profile-stats'); if (st) st.innerHTML = st.innerHTML.replace(/<span><strong>[^<]*<\/strong> followers<\/span>/, '<span><strong>—</strong> followers (hidden)</span>').replace(/<span><strong>[^<]*<\/strong> following<\/span>/, '<span><strong>—</strong> following (hidden)</span>'); } }); }
    }
    const mine = document.querySelector('#view-profile .profile-main');
    if (mine && !mine.querySelector('.sx-dots')) { const row = mine.querySelector('h2') && mine.querySelector('h2').parentElement; if (row) { const b = dots(() => S.openMenu({ title: 'Menu' })); b.classList.add('sx-dots-profile'); row.appendChild(b); } }
    // chat header
    const bar = document.querySelector('.dm-header-actions');
    if (bar && !bar.querySelector('.sx-dots')) {
      const b = dots(async () => { const k = conversationKey(); if (!k || String(k).startsWith('group:')) { S.openMenu({ title: 'More' }); return; } let p = null; try { p = await profileByUsername(k); } catch (e) { } S.openMenu({ title: '@' + k, type: 'account', userId: p ? p.id : null, username: k }); });
      bar.appendChild(b);
    }
    // top bar
    const ta = document.querySelector('#view-feed .top-actions');
    if (ta && !ta.querySelector('.sx-dots')) { const b = dots(() => S.openMenu({ title: 'Menu' })); b.className = 'icon-btn sx-dots'; ta.appendChild(b); }
  }
  let scanQueued = false;
  function queueScan() { if (scanQueued) return; scanQueued = true; requestAnimationFrame(() => { scanQueued = false; scanAll(); }); }
  /* ---------- verified badge ---------- */
  S.verified = new Set();
  S.loadVerified = async function () { try { const { data } = await sb.from('profiles').select('username').eq('verified', true).limit(2000); S.verified = new Set((data || []).map(x => String(x.username).toLowerCase())); badgeScan(); } catch (e) { } };
  function badgeScan() {
    if (!S.verified.size) return;
    const add = (el, name) => { if (!el || !name) return; const n = String(name).replace(/^@/, '').trim().toLowerCase(); if (!S.verified.has(n)) return; if (el.parentElement && el.parentElement.querySelector(':scope > .vf-badge, :scope > * > .vf-badge') && el.nextElementSibling && el.nextElementSibling.classList.contains('vf-badge')) return; if (el.nextElementSibling && el.nextElementSibling.classList.contains('vf-badge')) return; const b = document.createElement('i'); b.className = 'fa-solid fa-circle-check vf-badge'; b.title = 'Verified'; el.after(b); };
    document.querySelectorAll('.post-card .post-user strong, .reel-overlay strong, #view-userprofile .profile-main h2, #view-profile .profile-main h2, #dm-active-title, .up-name').forEach(el => add(el, el.textContent));
  }
  function scanAll() {
    document.querySelectorAll('#network-feed .post-card[data-pid]').forEach(decorateNetCard);
    document.querySelectorAll('#reels-container .reel-card').forEach(decorateReel);
    decorateOwnPosts(); decorateProfiles(); badgeScan();
  }
  new MutationObserver(queueScan).observe(document.body, { childList: true, subtree: true });
  S.rescan = scanAll;

  /* ---------- post extras: tags, link preview, product, location, poll ---------- */
  function renderExtras(card, d) {
    if (card.querySelector('.post-extras')) return;
    const has = d.link || d.product || d.location || (d.tags && d.tags.length) || (d.mentions && d.mentions.length) || (d.poll && d.poll.options) || (d.extra && d.extra.length);
    if (!has) return;
    const ex = document.createElement('div'); ex.className = 'post-extras';
    if (d.tags && d.tags.length) { const t = document.createElement('div'); t.className = 'px-tags'; t.innerHTML = d.tags.map(x => '<a href="#" data-tag="' + esc(x) + '">#' + esc(x) + '</a>').join(' '); t.addEventListener('click', e => { const a = e.target.closest('a[data-tag]'); if (!a) return; e.preventDefault(); const s = $('global-search'); switchView('feed'); if (s) { s.value = '#' + a.dataset.tag; s.dispatchEvent(new Event('input')); } }); ex.appendChild(t); }
    if (d.mentions && d.mentions.length) { const m = document.createElement('div'); m.className = 'px-meta'; m.innerHTML = '<i class="fa-solid fa-user-tag"></i> ' + d.mentions.map(u => '<a href="#" data-user="' + esc(u) + '">@' + esc(u) + '</a>').join(' '); m.addEventListener('click', e => { const a = e.target.closest('a[data-user]'); if (!a) return; e.preventDefault(); openProfile(a.dataset.user); }); ex.appendChild(m); }
    if (d.location) { const l = document.createElement('div'); l.className = 'px-meta'; l.innerHTML = '<i class="fa-solid fa-location-dot"></i> ' + esc(d.location); ex.appendChild(l); }
    if (d.extra && d.extra.length) { const g = document.createElement('div'); g.className = 'px-gal'; d.extra.forEach(m => { const u = safeUrl(m.url); if (!u) return; const e = document.createElement(m.type === 'video' ? 'video' : 'img'); e.src = u; if (m.type === 'video') { e.controls = true; e.playsInline = true; e.preload = 'metadata'; } else { e.alt = ''; e.loading = 'lazy'; e.onclick = () => { try { openLightbox(u, 'image'); } catch (x) { } }; } g.appendChild(e); }); ex.appendChild(g); }
    const linkCard = (url, icon, label) => {
      const u = safeUrl(url); if (!u) return; const a = document.createElement('a'); a.className = 'px-link'; a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer nofollow ugc';
      a.innerHTML = '<span class="px-ico"><i class="fa-solid ' + icon + '"></i></span><span class="px-txt"><strong>' + esc(label) + '</strong><small>' + esc(hostOf(u)) + '</small></span><i class="fa-solid fa-arrow-up-right-from-square"></i>';
      a.onclick = e => { if (!confirm('This link leads outside Socio:\n' + u + '\n\nOnly continue if you trust it.')) e.preventDefault(); }; ex.appendChild(a);
    };
    if (d.link) linkCard(d.link, 'fa-link', hostOf(safeUrl(d.link) || d.link));
    if (d.product) linkCard(d.product, 'fa-bag-shopping', 'View product');
    if (d.poll && d.poll.options && d.postId) { const pe = document.createElement('div'); pe.className = 'px-poll'; ex.appendChild(pe); renderPoll(pe, d); }
    const cap = card.querySelector('.post-caption'); if (cap) cap.after(ex); else card.appendChild(ex);
  }
  async function renderPoll(el, d) {
    const opts = d.poll.options || [];
    const paint = (rows) => {
      const total = rows.length, mine = rows.find(r => r.user_id === S.uid());
      el.innerHTML = '<strong class="px-q">' + esc(d.poll.question || 'Poll') + '</strong>' + opts.map((o, i) => {
        const n = rows.filter(r => r.choice === i).length, pct = total ? Math.round(n / total * 100) : 0;
        return '<button type="button" class="px-opt' + (mine && mine.choice === i ? ' mine' : '') + '" data-i="' + i + '"' + (mine ? ' disabled' : '') + '><span class="px-bar" style="width:' + (mine || d.mine ? pct : 0) + '%"></span><span class="px-o">' + esc(o) + '</span>' + (mine || d.mine ? '<span class="px-n">' + pct + '%</span>' : '') + '</button>';
      }).join('') + '<small class="muted-line">' + total + ' vote' + (total === 1 ? '' : 's') + (mine ? ' · you voted' : (d.mine ? '' : ' · tap to vote')) + '</small>';
      el.querySelectorAll('.px-opt').forEach(b => b.onclick = async () => {
        if (!S.requireNotBanned()) return;
        const { error } = await sb.from('poll_votes').insert({ post_id: d.postId, user_id: S.uid(), choice: Number(b.dataset.i) }); if (error) { say(S.err(error)); return; } load();
      });
    };
    const load = async () => { const { data } = await sb.from('poll_votes').select('user_id,choice').eq('post_id', d.postId); paint(data || []); };
    paint([]); load();
  }

  /* =====================================================================
     SUPPORT
     ===================================================================== */
  const FAQ = [
    ['How do I verify my email?', 'We send a 6-digit code to your email. Type it into the box on the sign-up page. Check spam if you can’t see it, then tap “Resend code”.'],
    ['How do I make my account private?', 'Open ⋯ → Privacy Settings → Private account. Only your friends will see your posts and stories.'],
    ['How do I become eligible for payouts?', 'Open Settings → Creator dashboard to see the targets (posts, stories, reels and followers). When you qualify, a form appears for your bank details.'],
    ['Why can’t I call someone?', 'Calls need HTTPS, microphone/camera permission, and the other person must be online. Check you haven’t blocked them.'],
    ['How do I report something?', 'Tap ⋯ on a post, reel or profile and choose Report. Follow progress in Report Center.'],
    ['How do I delete my account?', 'Open ⋯ → Deactivate or Delete Account. Deactivating hides you until you log back in; deleting is permanent.']];
  S.openSupport = function (cat) {
    const sh = S.sheet('Help & Support', '', { cls: 'sx-wide' });
    const b = sh.body;
    b.innerHTML = '<div class="sx-tabs"><button data-t="new" class="on">Contact support</button><button data-t="mine">My tickets</button><button data-t="faq">FAQ</button></div><div id="sp-pane"></div>';
    const pane = b.querySelector('#sp-pane');
    const tab = t => { b.querySelectorAll('.sx-tabs button').forEach(x => x.classList.toggle('on', x.dataset.t === t)); ({ new: newTicket, mine: myTickets, faq: faq })[t](); };
    b.querySelectorAll('.sx-tabs button').forEach(x => x.onclick = () => tab(x.dataset.t));
    function faq() { pane.innerHTML = FAQ.map(f => '<details class="faq"><summary>' + esc(f[0]) + '</summary><p>' + esc(f[1]) + '</p></details>').join(''); }
    function newTicket() {
      const tech = cat === 'technical', appeal = cat === 'appeal';
      pane.innerHTML = '<div class="form-group"><label>What do you need help with?</label><select id="sp-cat" class="form-control"><option value="question">General question</option><option value="technical">Report a technical problem</option><option value="account">Account or login</option><option value="payout">Payouts</option><option value="appeal">Appeal a suspension / report decision</option><option value="abuse">Safety concern</option></select></div>' +
        '<div class="form-group"><label>Subject</label><input id="sp-sub" class="form-control" maxlength="120" placeholder="Short summary"></div>' +
        '<div class="form-group"><label>Message</label><textarea id="sp-msg" class="form-control" rows="5" maxlength="2000" placeholder="Tell us what’s going on…"></textarea></div>' +
        '<label class="setting-row" id="sp-diag-row"><span><strong>Attach technical details</strong><small>Browser, device and app version help us fix problems faster.</small></span><input id="sp-diag" type="checkbox" checked></label>' +
        '<div class="sx-actions"><button class="btn" id="sp-send">Send to support</button></div>';
      $('sp-cat').value = tech ? 'technical' : appeal ? 'appeal' : 'question';
      $('sp-send').onclick = async () => {
        const subject = $('sp-sub').value.trim(), msg = $('sp-msg').value.trim(); if (!subject || !msg) { say('Add a subject and a message.'); return; }
        $('sp-send').disabled = true;
        const diag = $('sp-diag').checked ? '\n\n— Details —\n' + S.deviceName() + ' · ' + navigator.userAgent + '\nScreen ' + screen.width + '×' + screen.height + ' · ' + (Intl.DateTimeFormat().resolvedOptions().timeZone || '') + ' · Socio v11' : '';
        const { data: t, error } = await sb.from('support_tickets').insert({ user_id: S.uid(), category: $('sp-cat').value, subject }).select().single();
        if (error) { say(S.err(error)); $('sp-send').disabled = false; return; }
        const r2 = await sb.from('support_messages').insert({ ticket_id: t.id, sender_id: S.uid(), is_admin: false, body: msg + diag });
        if (r2.error) { say(S.err(r2.error)); $('sp-send').disabled = false; return; }
        say('Sent — we’ll reply here and in your notifications.'); tab('mine');
      };
    }
    async function myTickets() {
      pane.innerHTML = '<p class="muted-line">Loading…</p>';
      const { data, error } = await sb.from('support_tickets').select('*').order('updated_at', { ascending: false });
      if (error) { pane.innerHTML = '<p class="muted-line">' + esc(S.err(error)) + '</p>'; return; }
      if (!(data || []).length) { pane.innerHTML = '<div class="empty-state">No tickets yet.</div>'; return; }
      pane.innerHTML = data.map(t => '<button class="sx-ticket" data-id="' + t.id + '"><strong>' + esc(t.subject) + '</strong><span class="sx-badge ' + t.status + '">' + t.status + '</span><small>' + esc(t.category) + ' · ' + S.ago(t.updated_at) + '</small></button>').join('');
      pane.querySelectorAll('.sx-ticket').forEach(x => x.onclick = () => openTicket(Number(x.dataset.id), data.find(t => t.id === Number(x.dataset.id))));
    }
    async function openTicket(id, t) {
      pane.innerHTML = '<p class="muted-line">Loading…</p>';
      const { data } = await sb.from('support_messages').select('*').eq('ticket_id', id).order('created_at', { ascending: true });
      pane.innerHTML = '<button class="btn btn-secondary" id="tk-back" style="margin-bottom:10px"><i class="fa-solid fa-arrow-left"></i> Tickets</button><h4>' + esc(t.subject) + ' <span class="sx-badge ' + t.status + '">' + t.status + '</span></h4>' +
        '<div class="tk-thread">' + (data || []).map(m => '<div class="tk-msg ' + (m.is_admin ? 'staff' : 'me') + '"><small>' + (m.is_admin ? 'Socio support' : 'You') + ' · ' + S.ago(m.created_at) + '</small><p>' + esc(m.body).replace(/\n/g, '<br>') + '</p></div>').join('') + '</div>' +
        (t.status === 'closed' ? '<p class="muted-line">This ticket is closed. Open a new one if you still need help.</p>' : '<form id="tk-form" class="cmt-form"><input class="form-control" id="tk-in" maxlength="1500" placeholder="Write a reply…"><button class="btn" type="submit">Send</button></form>');
      $('tk-back').onclick = myTickets;
      const f = $('tk-form'); if (f) f.onsubmit = async e => { e.preventDefault(); const v = $('tk-in').value.trim(); if (!v) return; const r = await sb.from('support_messages').insert({ ticket_id: id, sender_id: S.uid(), is_admin: false, body: v }); if (r.error) { say(S.err(r.error)); return; } await sb.from('support_tickets').update({ status: 'open', updated_at: new Date().toISOString() }).eq('id', id); openTicket(id, Object.assign({}, t, { status: 'open' })); };
    }
    tab(cat === 'tickets' ? 'mine' : 'new');
  };
  function watchSupport() {
    try {
      sb.channel('socio-support-' + S.uid()).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'support_messages' }, pl => {
        if (pl.new && pl.new.is_admin) { say('💬 Socio support replied to your ticket'); try { addNotification('support', 'Socio support replied to your ticket'); } catch (e) { } }
      }).subscribe();
    } catch (e) { }
  }

  /* =====================================================================
     ACCOUNT HUB
     ===================================================================== */
  const SECTIONS = [
    ['account', 'fa-user', 'Account'], ['security', 'fa-shield-halved', 'Security'], ['privacy', 'fa-lock', 'Privacy'], ['content', 'fa-photo-film', 'Your Content'],
    ['activity', 'fa-chart-simple', 'Activity'], ['notifications', 'fa-bell', 'Notifications'], ['creator', 'fa-wand-magic-sparkles', 'Creator'], ['bots', 'fa-robot', 'Bots & Apps'], ['prefs', 'fa-sliders', 'Preferences'], ['support', 'fa-life-ring', 'Support'],
    ['legal', 'fa-scale-balanced', 'Legal'], ['control', 'fa-user-gear', 'Account Control']];
  const ALIAS = { blocked: ['privacy', 'blocked'], login: ['security', 'login'], reports: ['support', 'reports'], terms: ['legal', 'terms'], 'privacy-policy': ['legal', 'privacy'], guidelines: ['legal', 'guidelines'] };
  const row = (label, sub, ctl) => '<div class="setting-row"><span><strong>' + label + '</strong>' + (sub ? '<small>' + sub + '</small>' : '') + '</span>' + (ctl || '') + '</div>';
  const sw = (id, on) => '<input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '>';
  const link = (id, icon, label, sub) => '<button type="button" class="hub-link" data-go="' + id + '"><i class="fa-solid ' + icon + '"></i><span><strong>' + label + '</strong>' + (sub ? '<small>' + sub + '</small>' : '') + '</span><i class="fa-solid fa-chevron-right"></i></button>';
  const link2 = link;
  let hub = null;
  // v12: lets extra modules add hub sections / wrap pages (resolved lazily because PAGES/ACTIONS are defined further down)
  Object.defineProperty(S, 'hubPages', { get: () => PAGES });
  Object.defineProperty(S, 'hubActions', { get: () => ACTIONS });
  S.hubSections = SECTIONS;
  S.registerHub = (id, icon, label, fn, beforeId) => { if (SECTIONS.some(s => s[0] === id)) return; const at = SECTIONS.findIndex(s => s[0] === beforeId); const row = [id, icon, label]; if (at < 0) SECTIONS.push(row); else SECTIONS.splice(at, 0, row); PAGES[id] = fn; };

  S.openHub = function (where) {
    let sec = 'account', sub = null;
    if (ALIAS[where]) { sec = ALIAS[where][0]; sub = ALIAS[where][1]; } else if (SECTIONS.some(s => s[0] === where)) sec = where;
    if (hub && hub.el.isConnected) hub.close();
    hub = S.sheet('Menu', '<div class="hub"><nav class="hub-nav"></nav><section class="hub-main"></section></div>', { full: true, cls: 'sx-hubsheet', onClose: () => { hub = null; } });
    const nav = hub.body.querySelector('.hub-nav'), main = hub.body.querySelector('.hub-main'), root = hub.body.querySelector('.hub');
    nav.innerHTML = SECTIONS.map(s => '<button type="button" data-s="' + s[0] + '"><i class="fa-solid ' + s[1] + '"></i><span>' + s[2] + '</span></button>').join('');
    const show = async (s, subpage) => {
      root.classList.add('is-open'); nav.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.s === s));
      main.innerHTML = '<button type="button" class="hub-back"><i class="fa-solid fa-arrow-left"></i> Menu</button><div class="hub-page"></div>';
      main.querySelector('.hub-back').onclick = () => root.classList.remove('is-open');
      const pg = main.querySelector('.hub-page'); pg.innerHTML = '<p class="muted-line">Loading…</p>';
      try { await PAGES[s](pg, subpage, show); } catch (e) { console.warn(e); pg.innerHTML = '<div class="empty-state">' + esc(S.err(e)) + '</div>'; }
      pg.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { const g = b.dataset.go; if (ACTIONS[g]) ACTIONS[g](show); else show(s, g); });
      main.scrollTop = 0;
    };
    nav.querySelectorAll('button').forEach(b => b.onclick = () => show(b.dataset.s));
    if (where && (ALIAS[where] || SECTIONS.some(s => s[0] === where))) show(sec, sub); else if (window.innerWidth > 800) show('account');
  };
  const ACTIONS = {
    editprofile: () => { if (hub) hub.close(); openModal('edit-profile-modal'); },
    changepw: () => changePasswordEmail(),
    analytics: () => { if (hub) hub.close(); switchView('dashboard'); },
    support: () => { if (hub) hub.close(); S.openSupport(); }, tickets: () => { S.openSupport('tickets'); }, tech: () => { S.openSupport('technical'); },
    studio: () => { if (hub) hub.close(); if (S.openStudio) S.openStudio(); },
    drafts: () => { if (hub) hub.close(); if (S.openStudio) S.openStudio('drafts'); },
  };

  const un0 = () => String((appData.profile && appData.profile.username) || '').replace(/^@/, '').toLowerCase();
  const PAGES = {
    /* ---------- Account ---------- */
    async account(pg) {
      const u = currentUser || {}, m = u.user_metadata || {};
      pg.innerHTML = '<h2>Account</h2>' + link('editprofile', 'fa-user-pen', 'Edit profile', 'Name, bio, photo, location') +
        '<h3 class="hub-h">Account information</h3><div class="hub-card">' +
        '<p><span>Email</span><strong>' + esc(u.email || '—') + '</strong></p><p><span>Username</span><strong>@' + esc(typeof usernameOf === 'function' ? usernameOf(u) : '') + '</strong></p>' +
        '<p><span>Joined</span><strong>' + esc(u.created_at ? new Date(u.created_at).toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' }) : '—') + '</strong></p>' +
        '<p><span>Accepted Terms</span><strong>' + esc(m.terms_accepted_at ? new Date(m.terms_accepted_at).toLocaleDateString() : 'Not recorded') + '</strong></p></div>' +
        '';
    },
    /* ---------- Security ---------- */
    async security(pg, sub, show) {
      if (sub === 'login') return PAGES.login(pg, show);
      if (sub === '2fa') return PAGES.twofa(pg, show);
      pg.innerHTML = '<h2>Security</h2>' + link('changepw', 'fa-key', 'Password', 'Change your password') + link('login', 'fa-clock-rotate-left', 'Login Activity', 'Devices, last login, log out other devices') + link('2fa', 'fa-mobile-screen', 'Two-factor authentication', 'Authenticator app code at login');
    },
    async login(pg, show) {
      pg.innerHTML = '<h2>Login Activity</h2><p class="muted-line">Devices that logged in to your account. If you don’t recognise one, log out other devices and change your password.</p><div id="la"></div>';
      const { data, error } = await sb.from('login_activity').select('*').eq('user_id', S.uid()).order('last_seen_at', { ascending: false }).limit(30);
      if (error) { $('la').innerHTML = '<div class="empty-state">' + esc(S.err(error)) + '</div>'; return; }
      const me = S.deviceId(); const last = (data || []).slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
      $('la').innerHTML = (data || []).map(d => '<div class="hub-card dev"><div><strong>' + esc(d.device_name || 'Unknown device') + (d.device_id === me ? ' <span class="sx-badge answered">This device</span>' : '') + (d.signed_out ? ' <span class="sx-badge closed">Logged out</span>' : '') + '</strong>' +
        '<small>' + esc([d.country, d.tz].filter(Boolean).join(' · ') || 'Location unknown') + (d.ip ? ' · IP ' + esc(maskIp(d.ip)) : '') + '</small><small>Last active ' + esc(S.ago(d.last_seen_at)) + ' · first seen ' + esc(S.fmtDateTime(d.created_at)) + '</small></div></div>').join('') || '<div class="empty-state">No activity recorded yet.</div>';
      if (last) $('la').insertAdjacentHTML('afterbegin', '<div class="hub-card"><p><span>Last login</span><strong>' + esc(S.fmtDateTime(last.created_at)) + '</strong></p><p><span>Location</span><strong>' + esc([last.country, last.tz].filter(Boolean).join(' · ') || 'Unknown') + '</strong></p></div>');
      $('la').insertAdjacentHTML('beforeend', '<div class="sx-actions"><button class="btn danger-btn" id="la-out">Log out from other devices</button></div>');
      $('la-out').onclick = () => confirmBox('Log out other devices?', 'Every device except this one will be signed out.', 'Log out others', async () => {
        try { await sb.auth.signOut({ scope: 'others' }); } catch (e) { }
        await sb.rpc('sign_out_other_devices', { keep: me }); say('Other devices logged out'); PAGES.login(pg, show);
      });
    },
    async twofa(pg, show) {
      pg.innerHTML = '<h2>Two-factor authentication</h2><p class="muted-line">Use an authenticator app (Google Authenticator, Authy, 1Password…) to generate a code each time you log in.</p><div id="tf"></div>';
      const tf = $('tf'); let factors = [];
      try { const { data, error } = await sb.auth.mfa.listFactors(); if (error) throw error; factors = (data.totp || []).filter(f => f.status === 'verified'); } catch (e) { tf.innerHTML = '<div class="empty-state">Two-factor isn’t available yet. In Supabase open Authentication → Sign In / Providers (or Multi-Factor) and enable TOTP.</div>'; return; }
      if (factors.length) {
        tf.innerHTML = '<div class="hub-card"><p><span>Status</span><strong style="color:#22c55e">On</strong></p></div><div class="sx-actions"><button class="btn danger-btn" id="tf-off">Turn off</button></div>';
        $('tf-off').onclick = () => confirmBox('Turn off two-factor?', 'Your account will be less protected.', 'Turn off', async () => { const { error } = await sb.auth.mfa.unenroll({ factorId: factors[0].id }); if (error) say(S.err(error)); else { say('Two-factor turned off'); PAGES.twofa(pg, show); } });
        return;
      }
      tf.innerHTML = '<div class="sx-actions" style="justify-content:flex-start"><button class="btn" id="tf-on">Set up authenticator</button></div>';
      $('tf-on').onclick = async () => {
        try {
          const old = await sb.auth.mfa.listFactors(); for (const f of (old.data && old.data.all) || []) if (f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: f.id });
          const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Socio ' + Date.now().toString(36) }); if (error) throw error;
          tf.innerHTML = '<div class="hub-card" style="text-align:center"><p>1. Scan this QR code with your authenticator app</p><img alt="QR code" style="width:200px;height:200px;background:#fff;padding:8px;border-radius:12px" src="' + esc(data.totp.qr_code) + '"><p class="muted-line">or enter this key: <code>' + esc(data.totp.secret) + '</code></p><p>2. Enter the 6-digit code</p>' +
            '<input id="tf-code" class="form-control code-input" inputmode="numeric" maxlength="6" placeholder="000000"><div class="sx-actions" style="justify-content:center"><button class="btn" id="tf-ok">Turn on</button></div></div>';
          $('tf-ok').onclick = async () => { const code = $('tf-code').value.replace(/\D/g, ''); const r = await sb.auth.mfa.challengeAndVerify({ factorId: data.id, code }); if (r.error) { say('Wrong code. Try the newest one.'); return; } say('Two-factor is on'); PAGES.twofa(pg, show); };
        } catch (e) { say(S.err(e)); }
      };
    },
    /* ---------- Privacy ---------- */
    async privacy(pg, sub, show) {
      if (sub === 'blocked') return PAGES.blocked(pg, show);
      await S.loadUS(); const us = S.us; const priv = !!(appData.settings || {}).privateProfile;
      const sel = (id, v) => '<select id="' + id + '" class="form-control" style="max-width:170px"><option value="everyone">Everyone</option><option value="friends">Friends only</option><option value="nobody">Nobody</option></select>';
      pg.innerHTML = '<h2>Privacy</h2>' + row('Private account', 'Only your friends can see your posts and stories.', sw('pv-priv', priv)) +
        row('Hide online status', 'Others won’t see when you’re online.', sw('pv-online', us.hide_online)) +
        row('Who can message you', '', sel('pv-msg')) + row('Who can comment', 'On your posts.', sel('pv-com')) +
        row('Hide follower list', 'Others can’t open your followers list.', sw('pv-fol', us.hide_followers)) +
        link('blocked', 'fa-user-slash', 'Blocked & restricted accounts', 'Block, restrict or mute people');
      $('pv-msg').value = us.who_can_message; $('pv-com').value = us.who_can_comment;
      $('pv-priv').onchange = e => { const c = $('setting-private'); if (c) { c.checked = e.target.checked; saveSettings(); } };
      $('pv-online').onchange = async e => { await S.saveUS({ hide_online: e.target.checked }); S.refreshPresence(); };
      $('pv-msg').onchange = e => S.saveUS({ who_can_message: e.target.value });
      $('pv-com').onchange = e => S.saveUS({ who_can_comment: e.target.value });
      $('pv-fol').onchange = e => S.saveUS({ hide_followers: e.target.checked });
    },
    async blocked(pg, show) {
      await S.loadBlocks(); const rows = S.blockRows || [];
      const ids = rows.map(r => r.blocked_id); try { await fetchProfiles(ids); } catch (e) { }
      const nm = id => ((profById || {})[id] || {}).username || 'user';
      const label = { block: 'Blocked', restrict: 'Restricted', mute: 'Muted' };
      pg.innerHTML = '<h2>Blocked &amp; restricted</h2><p class="muted-line"><strong>Block</strong>: they can’t see you, message or call you. <strong>Restrict</strong>: they can’t comment on your posts or message you. <strong>Mute</strong>: you stop seeing their posts.</p>' +
        '<form id="bl-form" class="cmt-form"><input id="bl-user" class="form-control" placeholder="@username"><select id="bl-kind" class="form-control" style="max-width:130px"><option value="block">Block</option><option value="restrict">Restrict</option><option value="mute">Mute</option></select><button class="btn" type="submit">Add</button></form>' +
        '<div id="bl-list">' + (rows.map(r => '<div class="hub-card dev"><div><strong>@' + esc(nm(r.blocked_id)) + '</strong> <span class="sx-badge ' + (r.kind === 'block' ? 'closed' : 'open') + '">' + label[r.kind] + '</span></div><button class="btn btn-secondary" data-un="' + r.blocked_id + '" data-k="' + r.kind + '">Remove</button></div>').join('') || '<div class="empty-state">Nobody here.</div>') + '</div>';
      pg.querySelectorAll('[data-un]').forEach(b => b.onclick = async () => { await S.setRelation(b.dataset.un, b.dataset.k, false); PAGES.blocked(pg, show); });
      $('bl-form').onsubmit = async e => {
        e.preventDefault(); const u = $('bl-user').value.trim().replace(/^@/, ''); if (!u) return; const p = await profileByUsername(u); if (!p) { say('No user called @' + u); return; } if (p.id === S.uid()) { say('That’s you.'); return; }
        if (await S.setRelation(p.id, $('bl-kind').value, true)) PAGES.blocked(pg, show);
      };
    },
    /* ---------- Your content ---------- */
    async content(pg, sub, show) {
      if (sub === 'manage') return PAGES.manage(pg, 'all', show);
      if (sub === 'saved') return PAGES.saved(pg, 'posts', show);
      pg.innerHTML = '<h2>Your Content</h2>' + link('studio', 'fa-plus', 'Create', 'Open Socio Studio') + link('manage', 'fa-table-list', 'Posts &amp; Reels', 'Manage, pin, change audience, scheduled posts') + link('drafts', 'fa-file-pen', 'Drafts', 'Unfinished edits saved on this device') + link('saved', 'fa-bookmark', 'Saved Items', 'Saved posts, reels, videos, collections, recently viewed');
    },
    async manage(pg, filter, show) {
      const { data, error } = await sb.from('posts').select('*').eq('user_id', S.uid()).order('created_at', { ascending: false }).limit(200);
      if (error) { pg.innerHTML = '<div class="empty-state">' + esc(S.err(error)) + '</div>'; return; }
      const now = Date.now(); const all = data || [];
      const f = { all: () => true, posts: p => p.kind !== 'reel', reels: p => p.kind === 'reel', scheduled: p => p.status === 'scheduled' && Date.parse(p.scheduled_at) > now };
      const tabs = [['all', 'All'], ['posts', 'Posts'], ['reels', 'Reels'], ['scheduled', 'Scheduled']];
      pg.innerHTML = '<h2>Posts &amp; Reels</h2><div class="sx-tabs">' + tabs.map(t => '<button data-f="' + t[0] + '" class="' + (t[0] === filter ? 'on' : '') + '">' + t[1] + '</button>').join('') + '</div><div id="mg"></div>';
      pg.querySelectorAll('.sx-tabs button').forEach(b => b.onclick = () => PAGES.manage(pg, b.dataset.f, show));
      const list = all.filter(f[filter]);
      $('mg').innerHTML = list.map(p => '<div class="hub-card dev mg-row" data-id="' + p.id + '"><div class="mg-thumb">' + (p.media_type === 'video' ? '<video src="' + esc(p.media_url) + '" muted playsinline preload="metadata"></video>' : '<img src="' + esc(p.media_url) + '" alt="">') + '</div><div style="flex:1;min-width:0"><strong>' + esc((p.caption || (p.kind === 'reel' ? 'Reel' : 'Post')).slice(0, 70)) + '</strong>' +
        '<small>' + (p.kind === 'reel' ? 'Reel' : p.media_type === 'video' ? 'Video' : 'Photo') + ' · ' + esc(p.audience) + ' · ' + esc(S.ago(p.created_at)) + (p.pinned ? ' · 📌 pinned' : '') + (p.status === 'scheduled' && Date.parse(p.scheduled_at) > now ? ' · ⏰ ' + esc(S.fmtDateTime(p.scheduled_at)) : '') + '</small></div>' +
        '<button class="btn btn-secondary" data-a="pin">' + (p.pinned ? 'Unpin' : 'Pin') + '</button><button class="btn btn-secondary" data-a="set">Settings</button><button class="btn danger-btn" data-a="del">Delete</button></div>').join('') || '<div class="empty-state">Nothing here yet.</div>';
      $('mg').querySelectorAll('.mg-row').forEach(r => {
        const id = r.dataset.id;
        r.querySelector('[data-a=pin]').onclick = async () => { const p = all.find(x => x.id === id); await pinPost(id, !p.pinned); PAGES.manage(pg, filter, show); };
        r.querySelector('[data-a=set]').onclick = () => S.postSettings(id);
        r.querySelector('[data-a=del]').onclick = () => confirmBox('Delete this post?', 'It moves to Recently deleted for 30 days.', 'Delete', async () => {
          const { error: e2 } = await sb.rpc('soft_delete_post', { pid: id }); if (e2) { say(S.err(e2)); return; }
          appData.posts = (appData.posts || []).filter(p => p.dbId !== id); saveData(); renderUserPosts(); PAGES.manage(pg, filter, show);
        });
      });
    },
    /* ---------- Saved items (stored on this device) ---------- */
    async saved(pg, tab, show) {
      const recent = S.pref('recent', []), cols = S.pref('collections', {});
      const tabs = [['posts', 'Posts'], ['reels', 'Reels'], ['videos', 'Videos'], ['collections', 'Collections'], ['recent', 'Recently viewed']];
      const savedPosts = (appData.posts || []).filter(p => (appData.savedIds || []).includes(p.id));
      const thumbs = list => list.map(p => '<a class="sv-thumb" href="' + esc(p.media) + '" target="_blank" rel="noopener">' + (p.type === 'video' ? '<video src="' + esc(p.media) + '" muted playsinline preload="metadata"></video>' : '<img src="' + esc(p.media) + '" alt="">') + '</a>').join('') || '<div class="empty-state">Nothing saved here yet. Tap the bookmark on a post to save it.</div>';
      pg.innerHTML = '<h2>Saved Items</h2><p class="muted-line">Saved items live on this device.</p><div class="sx-tabs">' + tabs.map(t => '<button data-f="' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + t[1] + '</button>').join('') + '</div><div id="svb" class="sv-grid"></div>';
      pg.querySelectorAll('.sx-tabs button').forEach(b => b.onclick = () => PAGES.saved(pg, b.dataset.f, show));
      const box = $('svb');
      if (tab === 'posts') box.innerHTML = thumbs(savedPosts.filter(p => p.kind !== 'reel' && p.type !== 'video'));
      else if (tab === 'reels') box.innerHTML = thumbs(savedPosts.filter(p => p.kind === 'reel'));
      else if (tab === 'videos') box.innerHTML = thumbs(savedPosts.filter(p => p.type === 'video' && p.kind !== 'reel'));
      else if (tab === 'recent') { box.className = ''; box.innerHTML = recent.length ? recent.map(r => '<div class="hub-card dev"><div><strong>' + esc(r.title || 'Video') + '</strong><small>' + esc(S.ago(r.t)) + '</small></div></div>').join('') + '<div class="sx-actions"><button class="btn btn-secondary" id="rc-clear">Clear history</button></div>' : '<div class="empty-state">Videos you watch appear here.</div>'; const c = $('rc-clear'); if (c) c.onclick = () => { S.setPref('recent', []); PAGES.saved(pg, 'recent', show); }; }
      else { box.className = ''; const names = Object.keys(cols);
        box.innerHTML = '<form id="co-form" class="cmt-form"><input id="co-name" class="form-control" placeholder="New collection name" maxlength="40"><button class="btn" type="submit">Create</button></form>' + (names.map(n => '<div class="hub-card dev"><div><strong>' + esc(n) + '</strong><small>' + cols[n].length + ' item(s)</small></div><button class="btn btn-secondary" data-n="' + esc(n) + '">Delete</button></div>').join('') || '<div class="empty-state">No collections yet.</div>');
        $('co-form').onsubmit = e => { e.preventDefault(); const n = $('co-name').value.trim(); if (!n) return; cols[n] = cols[n] || []; S.setPref('collections', cols); PAGES.saved(pg, 'collections', show); };
        box.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { delete cols[b.dataset.n]; S.setPref('collections', cols); PAGES.saved(pg, 'collections', show); }); }
    },
    /* ---------- Activity ---------- */
    async activity(pg, sub, show) {
      if (sub === 'likes' || sub === 'comments' || sub === 'search' || sub === 'deleted') return PAGES['act_' + sub](pg, show);
      if (sub === 'export') { exportData(); }
      pg.innerHTML = '<h2>Activity</h2>' + link('likes', 'fa-heart', 'Likes', 'Posts you liked') + link('comments', 'fa-comment', 'Comments &amp; post history', 'Comments you wrote') + link('search', 'fa-magnifying-glass', 'Search history', 'On this device') + link('deleted', 'fa-trash-can-arrow-up', 'Recently deleted posts', 'Restore within 30 days') + link('export', 'fa-file-arrow-down', 'Download your information', 'Everything we store about you (JSON)');
    },
    async act_likes(pg) {
      const { data } = await sb.from('post_likes').select('post_id,created_at').eq('user_id', S.uid()).order('created_at', { ascending: false }).limit(60);
      const ids = (data || []).map(x => x.post_id); let posts = []; if (ids.length) { const r = await sb.from('posts').select('id,caption,media_url,media_type,user_id').in('id', ids); posts = r.data || []; }
      try { await fetchProfiles(posts.map(p => p.user_id)); } catch (e) { }
      pg.innerHTML = '<h2>Likes</h2>' + ((data || []).map(l => { const p = posts.find(x => x.id === l.post_id); return '<div class="hub-card dev"><div><strong>' + esc(p ? ((profById[p.user_id] || {}).username ? '@' + profById[p.user_id].username + ': ' : '') + (p.caption || 'Post').slice(0, 60) : 'Post no longer available') + '</strong><small>' + esc(S.ago(l.created_at)) + '</small></div></div>'; }).join('') || '<div class="empty-state">No likes yet.</div>');
    },
    async act_comments(pg) {
      const { data } = await sb.from('post_comments').select('id,body,created_at,post_id').eq('user_id', S.uid()).order('created_at', { ascending: false }).limit(60);
      pg.innerHTML = '<h2>Comments</h2>' + ((data || []).map(c => '<div class="hub-card dev"><div><strong>' + esc(c.body) + '</strong><small>' + esc(S.ago(c.created_at)) + '</small></div><button class="btn btn-secondary" data-c="' + c.id + '">Delete</button></div>').join('') || '<div class="empty-state">No comments yet.</div>');
      pg.querySelectorAll('[data-c]').forEach(b => b.onclick = async () => { await sb.from('post_comments').delete().eq('id', Number(b.dataset.c)); PAGES.act_comments(pg); });
    },
    async act_search(pg) {
      const h = S.pref('search', []);
      pg.innerHTML = '<h2>Search history</h2>' + (h.map(q => '<div class="hub-card dev"><div><strong>' + esc(q.q) + '</strong><small>' + esc(S.ago(q.t)) + '</small></div></div>').join('') || '<div class="empty-state">No searches yet.</div>') + (h.length ? '<div class="sx-actions"><button class="btn btn-secondary" id="sh-clear">Clear search history</button></div>' : '');
      const c = $('sh-clear'); if (c) c.onclick = () => { S.setPref('search', []); PAGES.act_search(pg); };
    },
    async act_deleted(pg) {
      try { const pr = await sb.rpc('purge_deleted_posts'); (pr.data || []).forEach(path => { if (path) sb.storage.from(SB_BUCKET).remove([path]); }); } catch (e) { }
      const { data, error } = await sb.rpc('my_deleted_posts');
      if (error) { pg.innerHTML = '<h2>Recently deleted</h2><div class="empty-state">' + esc(S.err(error)) + '</div>'; return; }
      const now = Date.now(), DAY = 86400000, live = data || [];
      pg.innerHTML = '<h2>Recently deleted</h2><p class="muted-line">Posts are removed for good 30 days after deletion.</p>' + (live.map(p => '<div class="hub-card dev mg-row" data-id="' + p.id + '"><div class="mg-thumb">' + (p.media_type === 'video' ? '<video src="' + esc(p.media_url) + '" muted playsinline preload="metadata"></video>' : '<img src="' + esc(p.media_url) + '" alt="">') + '</div><div style="flex:1;min-width:0"><strong>' + esc((p.caption || 'Post').slice(0, 60)) + '</strong><small>Deleted ' + esc(S.ago(p.deleted_at)) + ' · ' + Math.max(0, 30 - Math.floor((now - Date.parse(p.deleted_at)) / DAY)) + ' days left</small></div><button class="btn" data-a="res">Restore</button><button class="btn danger-btn" data-a="rm">Delete forever</button></div>').join('') || '<div class="empty-state">Nothing deleted recently.</div>');
      pg.querySelectorAll('.mg-row').forEach(r => {
        const id = r.dataset.id, p = live.find(x => x.id === id);
        r.querySelector('[data-a=res]').onclick = async () => { const { error: e2 } = await sb.rpc('restore_post', { pid: id }); if (e2) { say(S.err(e2)); return; } try { await loadMyPosts(); } catch (e) { } say('Post restored'); PAGES.act_deleted(pg); };
        r.querySelector('[data-a=rm]').onclick = () => confirmBox('Delete forever?', 'This can’t be undone.', 'Delete forever', async () => { await sb.rpc('delete_post_forever', { pid: id }); if (p && p.media_path) sb.storage.from(SB_BUCKET).remove([p.media_path]); PAGES.act_deleted(pg); });
      });
    },
    /* ---------- Notifications ---------- */
    async notifications(pg) {
      await S.loadUS(); const n = S.us.notif;
      pg.innerHTML = '<h2>Notification preferences</h2>' + row('Message notifications', '', sw('nf-messages', n.messages)) + row('Like &amp; comment notifications', '', sw('nf-likes', n.likes)) + row('Follow notifications', '', sw('nf-follows', n.follows)) + row('Live notifications', 'When people you follow go live.', sw('nf-live', n.live)) +
        row('Quiet mode', 'Pause in-app alerts during these hours. Calls still ring.', sw('nf-quiet', n.quiet)) +
        '<div class="setting-row"><span><strong>Quiet hours</strong></span><span style="display:flex;gap:8px;align-items:center"><input type="time" id="nf-from" class="form-control" value="' + esc(n.quiet_from) + '"> to <input type="time" id="nf-to" class="form-control" value="' + esc(n.quiet_to) + '"></span></div>';
      const save = () => S.saveUS({ notif: { messages: $('nf-messages').checked, likes: $('nf-likes').checked, follows: $('nf-follows').checked, live: $('nf-live').checked, quiet: $('nf-quiet').checked, quiet_from: $('nf-from').value || '22:00', quiet_to: $('nf-to').value || '07:00' } });
      ['nf-messages', 'nf-likes', 'nf-follows', 'nf-live', 'nf-quiet', 'nf-from', 'nf-to'].forEach(i => $(i).onchange = save);
    },
    async bots(pg, sub, show) { if (S.botsPage) return S.botsPage(pg, sub, show); pg.innerHTML = '<div class="empty-state">Bots are not available.</div>'; },
    /* ---------- Preferences ---------- */
    async prefs(pg) {
      const un = String((appData.profile && appData.profile.username) || '').replace(/^@/, ''), link = location.origin + '/' + un;
      pg.innerHTML = '<h2>Preferences</h2>' + row('Data saver', 'Videos load only when you tap them — uses less mobile data.', sw('pf-ds', S.pref('datasaver', false))) +
        row('Solid panels', 'Turn off transparency everywhere.', sw('pf-solid', document.body.classList.contains('solid'))) +
        '<div class="hub-card"><h4>Share your profile</h4><p class="muted-line" style="display:block">' + esc(link) + '</p><div class="sx-actions" style="justify-content:flex-start"><button class="btn" id="pf-copy">Copy link</button><button class="btn btn-secondary" id="pf-share">Share…</button></div></div>' +
        link2('themes', 'fa-palette', 'Themes', 'Black, White and colour themes live in Settings');
      $('pf-ds').onchange = e => { S.setPref('datasaver', e.target.checked); applyDataSaver(); say(e.target.checked ? 'Data saver on' : 'Data saver off'); };
      $('pf-solid').onchange = e => S.setSolid(e.target.checked);
      $('pf-copy').onclick = () => copyTextFallback(link); $('pf-share').onclick = () => { if (navigator.share) navigator.share({ title: 'Socio', url: link }).catch(() => { }); else copyTextFallback(link); };
      const t = pg.querySelector('[data-go=themes]'); if (t) t.onclick = () => { if (hub) hub.close(); switchView('settings'); };
    },
    /* ---------- Creator ---------- */
    async creator(pg) { pg.innerHTML = '<h2>Creator</h2>' + link('analytics', 'fa-chart-line', 'Analytics', 'Profile viewers, video watchers, post counts') + link('analytics', 'fa-sack-dollar', 'Monetization', 'Payout eligibility and bank details'); },
    /* ---------- Support ---------- */
    async support(pg, sub, show) {
      if (sub === 'reports') return PAGES.reports(pg, show);
      pg.innerHTML = '<h2>Support</h2>' + link('reports', 'fa-flag', 'Report Center', 'Reports you sent and their status') + link('support', 'fa-life-ring', 'Help Center', 'Contact support, FAQ') + link('tickets', 'fa-ticket', 'Track complaints', 'Your support tickets') + link('tech', 'fa-bug', 'Report a technical problem', '');
    },
    async reports(pg) {
      const { data, error } = await sb.from('reports').select('*').eq('reporter_id', S.uid()).order('created_at', { ascending: false }).limit(60);
      if (error) { pg.innerHTML = '<h2>Report Center</h2><div class="empty-state">' + esc(S.err(error)) + '</div>'; return; }
      pg.innerHTML = '<h2>Report Center</h2><p class="muted-line">Reports you have sent.</p>' + ((data || []).map(r => '<div class="hub-card dev"><div><strong>' + esc(r.reason) + '</strong><small>' + esc(r.target_type) + ' · ' + esc(S.ago(r.created_at)) + '</small>' + (r.admin_note ? '<small>Team note: ' + esc(r.admin_note) + '</small>' : '') + '</div><span class="sx-badge ' + (r.status === 'open' ? 'open' : r.status === 'reviewing' ? 'answered' : 'closed') + '">' + esc(r.status) + '</span></div>').join('') || '<div class="empty-state">You haven’t reported anything.</div>');
    },
    /* ---------- Legal ---------- */
    async legal(pg, sub) {
      if (sub === 'terms' || sub === 'privacy' || sub === 'guidelines') { const d = S.LEGAL[sub]; pg.innerHTML = '<h2>' + esc(d.title) + '</h2><div class="legal-doc">' + d.html + '</div>'; return; }
      pg.innerHTML = '<h2>Legal</h2>' + link('terms', 'fa-file-contract', 'Terms &amp; Conditions', '') + link('privacy', 'fa-user-shield', 'Privacy Policy', '') + link('guidelines', 'fa-people-group', 'Community Guidelines', '');
    },
    /* ---------- Account control ---------- */
    async control(pg) {
      pg.innerHTML = '<h2>Account Control</h2><div class="hub-card"><h4>Deactivate account</h4><p class="muted-line">Hide your profile, posts and stories until you log in again. Nothing is deleted.</p><div class="sx-actions"><button class="btn btn-secondary" id="ac-deact">Deactivate</button></div></div>' +
        '<div class="hub-card danger"><h4>Delete account</h4><p class="muted-line">Permanently deletes your profile, posts, stories, messages and settings. This can’t be undone.</p><div class="sx-actions"><button class="btn danger-btn" id="ac-del">Delete account</button></div></div>';
      $('ac-deact').onclick = () => confirmBox('Deactivate your account?', 'You’ll be logged out. Log in again any time to reactivate.', 'Deactivate', async () => { const { error } = await sb.rpc('deactivate_my_account'); if (error) { say(S.err(error)); return; } try { await sb.auth.signOut(); } catch (e) { } location.href = '/'; });
      $('ac-del').onclick = async () => {
        const v = await S.ask({ title: 'Delete account permanently', text: 'Type <strong>DELETE</strong> to confirm. Everything you own on Socio will be erased.', fields: [{ id: 'c', label: 'Confirmation', required: true }], ok: 'Delete forever', danger: true });
        if (!v || v.c !== 'DELETE') { if (v) say('Confirmation didn’t match.'); return; }
        try {
          const paths = []; const a = await sb.from('posts').select('media_path,cover_url').eq('user_id', S.uid()); (a.data || []).forEach(p => { if (p.media_path) paths.push(p.media_path); });
          const b = await sb.from('stories').select('media_path').eq('user_id', S.uid()); (b.data || []).forEach(p => { if (p.media_path) paths.push(p.media_path); });
          if (paths.length) await sb.storage.from(SB_BUCKET).remove(paths);
        } catch (e) { }
        const { error } = await sb.rpc('delete_my_account'); if (error) { say(S.err(error)); return; }
        try { await sb.auth.signOut(); } catch (e) { } try { localStorage.clear(); } catch (e) { } location.href = '/';
      };
    },
  };

  async function exportData() {
    say('Preparing your data…');
    const me = S.uid(), out = { exported_at: new Date().toISOString(), account: { id: me, email: currentUser.email, created_at: currentUser.created_at, metadata: currentUser.user_metadata } };
    const get = async (name, q) => { try { const { data } = await q; out[name] = data || []; } catch (e) { out[name] = []; } };
    await Promise.all([
      get('profile', sb.from('profiles').select('*').eq('id', me)), get('posts', sb.from('posts').select('*').eq('user_id', me)), get('stories', sb.from('stories').select('*').eq('user_id', me)),
      get('comments', sb.from('post_comments').select('*').eq('user_id', me)), get('likes', sb.from('post_likes').select('*').eq('user_id', me)),
      get('following', sb.from('follows').select('*').eq('follower_id', me)), get('followers', sb.from('follows').select('*').eq('following_id', me)),
      get('messages', sb.from('messages').select('*').or('sender_id.eq.' + me + ',recipient_id.eq.' + me)), get('reports_sent', sb.from('reports').select('*').eq('reporter_id', me)),
      get('support_tickets', sb.from('support_tickets').select('*').eq('user_id', me)), get('settings', sb.from('user_settings').select('*').eq('user_id', me)),
      get('blocks', sb.from('user_blocks').select('*').eq('blocker_id', me)), get('login_activity', sb.from('login_activity').select('*').eq('user_id', me))]);
    out.search_history = S.pref('search', []); out.recently_viewed = S.pref('recent', []);
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'socio-data-' + new Date().toISOString().slice(0, 10) + '.json'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    say('Your data was downloaded');
  }
  function maskIp(ip) { const p = String(ip).split('.'); return p.length === 4 ? p[0] + '.' + p[1] + '.•.•' : String(ip).slice(0, 9) + '…'; }
  ACTIONS.export = exportData;

  /* ---------- local history: searches + recently viewed videos ---------- */
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target || e.target.id !== 'global-search') return; const q = e.target.value.trim(); if (!q) return;
    const h = S.pref('search', []).filter(x => x.q !== q); h.unshift({ q, t: Date.now() }); S.setPref('search', h.slice(0, 40));
  });
  document.addEventListener('play', ev => {
    const v = ev.target; if (!v || v.tagName !== 'VIDEO' || v.closest('.studio,.sc,.live-screen')) return;
    const card = v.closest('.post-card,.reel-card'); if (!card) return;
    const title = (card.querySelector('.post-caption') || card.querySelector('.reel-overlay p') || {}).textContent || 'Video';
    const key = v.currentSrc || v.src; const h = S.pref('recent', []).filter(x => x.k !== key); h.unshift({ k: key, title: title.trim().slice(0, 80), t: Date.now() }); S.setPref('recent', h.slice(0, 30));
  }, true);


  /* ---------- data saver ---------- */
  function applyDataSaver() { document.body.classList.toggle('data-saver', !!S.pref('datasaver', false)); if (S.pref('datasaver', false)) document.querySelectorAll('.post-card video, .ex-tile video').forEach(v => { if (!v.paused) return; v.preload = 'none'; }); }
  S.applyDataSaver = applyDataSaver;
  new MutationObserver(() => { if (document.body.classList.contains('data-saver')) document.querySelectorAll('video:not([data-ds])').forEach(v => { v.dataset.ds = '1'; if (!v.closest('.reel-card, .studio, .sc, .live-screen')) v.preload = 'none'; }); }).observe(document.body, { childList: true, subtree: true });

  /* ---------- boot hook ---------- */
  const _after = S.afterBoot;
  S.afterBoot = function () {
    if (_after) _after();
    S.loadBlocks(); S.loadVerified(); setInterval(S.loadVerified, 300000); watchSupport(); scanAll(); applyDataSaver();
  };
  S.openHubSupport = () => S.openHub('support');
})();
