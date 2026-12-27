/* =====================================================================
   Socio v12
   · group invite links (nobody can be added directly any more) + invite banner
   · password change needs the old password · authentication email · reset link
   · advanced profiles: cover, background, themes, links, pinned/featured posts,
     visitors, achievements, rank, verification badges
   · verification centre (+ admin review) · public music library
   · bot owner's private AI key + chat viewer · scheduled live events · app share links
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Socio; if (!S) { console.warn('v12: Socio core missing'); return; }
  const $ = S.$, esc = S.esc, say = S.say;
  const uid = () => S.uid();
  const okUrl = u => /^https:\/\/[^\s"'()<>]+$/.test(String(u || ''));
  const hex = c => /^#[0-9a-f]{6}$/i.test(String(c || ''));
  const safeLink = u => { try { const x = new URL(/^[a-z][a-z0-9+.-]*:/i.test(u) ? u : 'https://' + u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch (e) { return null; } };
  const copy = async t => { try { await navigator.clipboard.writeText(t); say('Copied'); } catch (e) { window.prompt('Copy this link:', t); } };
  const share = async (title, text, url) => { if (navigator.share) { try { await navigator.share({ title, text, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } } copy(url); };
  const hubLink = (id, icon, label, sub) => '<button type="button" class="hub-link" data-go="' + id + '"><i class="fa-solid ' + icon + '"></i><span><strong>' + label + '</strong>' + (sub ? '<small>' + sub + '</small>' : '') + '</span><i class="fa-solid fa-chevron-right"></i></button>';
  const tempClient = () => { const e = window.__ENV || {}; return window.supabase.createClient(e.SUPABASE_URL, e.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'socio-pwcheck' } }); };
  async function checkPassword(pw) {            // verifies a password WITHOUT touching the real session
    const email = currentUser && currentUser.email; if (!email) return false;
    try { const { error } = await tempClient().auth.signInWithPassword({ email, password: pw }); return !error; } catch (e) { return false; }
  }
  const dt = d => new Date(d).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

  /* =================================================================
     1. GROUPS — invite links only
     ================================================================= */
  const joinLink = c => { const u = new URL('/', location.origin); u.searchParams.set('join', c); return u.href; };
  async function inviteSheet(gid, name) {
    const sh = S.sheet('Invite to ' + name, '<p class="muted-line">People can’t be added directly any more. Share a link — they open it, see this group’s name and tap <strong>Accept</strong>.</p><div id="gi-body"></div>', { cls: 'sx-small' });
    const b = sh.body.querySelector('#gi-body');
    b.innerHTML = '<div class="cz-row"><select id="gi-days" class="form-control"><option value="1">Expires in 1 day</option><option value="7" selected>Expires in 7 days</option><option value="30">Expires in 30 days</option><option value="0">Never expires</option></select>' +
      '<select id="gi-max" class="form-control"><option value="">Unlimited uses</option><option value="1">1 person</option><option value="10">10 people</option><option value="50">50 people</option></select></div>' +
      '<div class="sx-actions" style="justify-content:flex-start;flex-wrap:wrap"><button class="btn" id="gi-new">Create invite link</button><button class="btn danger-btn" id="gi-off">Cancel all links</button></div><div id="gi-out"></div>';
    $('gi-new').onclick = async () => {
      const btn = $('gi-new'); if (btn) btn.disabled = true;
      try {
        const { data, error } = await sb.rpc('create_group_invite', { gid, days: Number($('gi-days').value), max_uses: $('gi-max').value ? Number($('gi-max').value) : null });
        if (error) throw error;
        const code = typeof data === 'string' ? data : (data && (data.code || data.create_group_invite));
        if (!code || !/^[A-Za-z0-9]{6,32}$/.test(code)) throw new Error('Supabase returned an invalid invite code. Run the Socio v13 SQL update.');
        const link = joinLink(code);
      $('gi-out').innerHTML = '<div class="gi-link"><input class="form-control" readonly value="' + esc(link) + '" id="gi-url"><button class="btn" id="gi-copy">Copy</button></div><div class="sx-actions" style="justify-content:flex-start"><button class="btn btn-secondary" id="gi-share"><i class="fa-solid fa-share-nodes"></i> Share…</button></div>';
      $('gi-copy').onclick = () => copy(link);
      $('gi-share').onclick = () => share('Join ' + name + ' on Socio', 'You are invited to the group “' + name + '” on Socio.', link);
        $('gi-url').onfocus = e => e.target.select();
      } catch (err) { console.error('Socio group invite:', err); say(S.err(err)); }
      finally { if (btn) btn.disabled = false; }
    };
    $('gi-off').onclick = () => confirmBox('Cancel all invite links?', 'Links you already shared will stop working.', 'Cancel links', async () => { const { error } = await sb.rpc('revoke_group_invites', { gid }); say(error ? S.err(error) : 'All invite links cancelled'); });
  }
  const myGroup = key => (appData.groups || []).find(x => 'group:' + x.id === key);
  const isOwner = g => g && (g.owner === uid() || g.ownerId === uid());

  window.openAddGroupMembers = function () {
    const g = myGroup(conversationKey()); if (!g) return;
    if (!isOwner(g)) { say('Only the group owner can create invite links.'); return; }
    inviteSheet(g.id, g.name || 'group');
  };
  window.addGroupMembers = function () { window.openAddGroupMembers(); };

  let savingGroup = false;
  window.saveGroup = async function (e) {
    if (e && e.preventDefault) e.preventDefault();
    if (!S.ok() || !S.requireNotBanned() || savingGroup) return;
    const name = $('group-name').value.trim(); if (!name) return;
    savingGroup = true;
    try {
      const f = $('group-photo').files && $('group-photo').files[0]; let avatar = null;
      if (f) { if (f.size > 5 * 1024 * 1024) { say('Choose a group photo under 5 MB'); return; } avatar = (await uploadMedia(f, 'groups')).url; }
      const editing = (typeof editingGroupId !== 'undefined') && editingGroupId;
      if (editing) {
        const g = (appData.groups || []).find(x => x.id === editing);
        if (!g || !isOwner(g)) { say('Only the group owner can edit this group.'); return; }
        const patch = { name }; if (avatar) patch.avatar_url = avatar;
        const { error } = await sb.from('chat_groups').update(patch).eq('id', editing); if (error) throw error;
        editingGroupId = null; await loadGroups(false); closeModal('group-modal'); say('Group updated'); return;
      }
      const { data, error } = await sb.from('chat_groups').insert({ name, avatar_url: avatar, owner_id: uid() }).select().single(); if (error) throw error;
      const r = await sb.from('group_members').upsert({ group_id: data.id, user_id: uid() }, { onConflict: 'group_id,user_id', ignoreDuplicates: true });
      if (r.error && !/duplicate|conflict/i.test(r.error.message)) throw r.error;
      await loadGroups(false);
      $('group-name').value = ''; $('group-photo').value = ''; closeModal('group-modal');
      appData.activeConversation = 'group:' + data.id; try { saveData(); openConversation('group:' + data.id); } catch (x) { }
      say('Group created — now share its invite link'); inviteSheet(data.id, name);
    } catch (err) { say(S.err(err)); } finally { savingGroup = false; }
  };

  function patchGroupModal() {
    const inp = $('group-members'); if (!inp) return;
    const grp = inp.closest('.form-group') || inp.parentElement;
    if (grp && !grp.dataset.v12) {
      grp.dataset.v12 = '1'; [...grp.children].forEach(c => { c.style.display = 'none'; });
      grp.insertAdjacentHTML('beforeend', '<p class="muted-line"><i class="fa-solid fa-link"></i> You can’t add people directly. After you create the group you’ll get an <strong>invite link</strong> to share.</p>');
    }
    const pk = $('group-member-picker'); if (pk) pk.style.display = 'none';
  }
  function relabelGroupButtons() {
    document.querySelectorAll('[onclick*="openAddGroupMembers"]').forEach(b => { if (!b.dataset.v12) { b.dataset.v12 = '1'; b.innerHTML = '<i class="fa-solid fa-link"></i> Invite link'; } });
  }
  const _uct = window.updateChatTools; if (typeof _uct === 'function') window.updateChatTools = function () { const r = _uct.apply(this, arguments); try { relabelGroupButtons(); } catch (e) { } return r; };

  /* ----- opening an invite link ----- */
  const readJoin = () => { const u = new URL(location.href); let c = u.searchParams.get('join'); if (!c && u.hash.includes('join=')) c = new URLSearchParams(u.hash.replace(/^#/, '')).get('join'); const m = u.pathname.match(/\/join\/([A-Za-z0-9]{6,32})\/?$/); if (!c && m) c = m[1]; return c && /^[A-Za-z0-9]{6,32}$/.test(c) ? c : null; };
  const readApp = () => { const c = new URL(location.href).searchParams.get('app'); return c && /^[a-z0-9-]{2,60}$/i.test(c) ? c : null; };
  (function captureLinks() {
    const c = readJoin(); if (c) { try { localStorage.setItem('socio_join', c); } catch (e) { } }
    const a = readApp(); if (a) { try { localStorage.setItem('socio_app', a); } catch (e) { } }
    if (c || a) { try { const clean = new URL(location.href); clean.searchParams.delete('join'); clean.searchParams.delete('app'); history.replaceState({}, '', clean.pathname + clean.search + clean.hash); } catch (e) { } }
  })();
  async function showJoinBanner() {
    let code; try { code = localStorage.getItem('socio_join'); } catch (e) { } if (!code || !S.ok() || !sb) return;
    const old = $('join-banner'); if (old) old.remove();
    const { data: info, error } = await sb.rpc('group_invite_info', { c: code });
    const done = () => { try { localStorage.removeItem('socio_join'); } catch (e) { } const b = $('join-banner'); if (b) b.remove(); };
    if (error || !info) { done(); say('Could not open that invite.'); return; }
    const el = document.createElement('div'); el.id = 'join-banner'; el.className = 'join-banner';
    const pic = info.avatar_url && okUrl(info.avatar_url) ? '<img alt="" src="' + esc(info.avatar_url) + '">' : '<div class="jb-ph"><i class="fa-solid fa-people-group"></i></div>';
    if (!info.valid) {
      el.innerHTML = pic + '<div class="jb-t"><strong>' + esc(info.name || 'Group invite') + '</strong><small>' + esc(info.reason || 'This invite is not valid.') + '</small></div><div class="jb-b"><button class="btn btn-secondary" id="jb-no">Close</button></div>';
      document.body.appendChild(el); $('jb-no').onclick = done; return;
    }
    el.innerHTML = pic + '<div class="jb-t"><strong>' + esc(info.name) + '</strong><small>Group invite · by @' + esc(info.owner || 'someone') + ' · ' + info.members + ' member' + (info.members === 1 ? '' : 's') + '</small></div>' +
      '<div class="jb-b">' + (info.already_member ? '<button class="btn" id="jb-open">Open group</button>' : '<button class="btn" id="jb-yes">Accept</button><button class="btn btn-secondary" id="jb-no">Decline</button>') + '</div>';
    document.body.appendChild(el);
    const open = async gid => { done(); await loadGroups(false); switchView('messages'); appData.activeConversation = 'group:' + gid; try { openConversation('group:' + gid); } catch (e) { } };
    if ($('jb-no')) $('jb-no').onclick = done;
    if ($('jb-open')) $('jb-open').onclick = () => open(info.group_id);
    if ($('jb-yes')) $('jb-yes').onclick = async () => {
      $('jb-yes').disabled = true;
      const { data: gid, error: e2 } = await sb.rpc('accept_group_invite', { c: code });
      if (e2) { say(S.err(e2)); done(); return; }
      say('You joined “' + info.name + '”'); open(gid);
    };
  }

  /* =================================================================
     2. SECURITY — password, authentication e-mail, reset link
     ================================================================= */
  let pwFails = [];
  S.sendResetLink = async function () {
    const email = currentUser && currentUser.email; if (!email) { say('Log in first'); return; }
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin });
    say(error ? S.err(error) : 'Reset link sent to ' + email + '. Open it to choose a new password.');
  };
  window.changePasswordEmail = async function () {
    if (!sb || !(currentUser && currentUser.email)) { say('Log in first'); return; }
    const prov = currentUser.app_metadata && currentUser.app_metadata.provider;
    if (prov && prov !== 'email') { say('This account signs in with ' + prov + ' and has no password. Use “Email me a reset link” to create one.'); return; }
    const now = Date.now(); pwFails = pwFails.filter(t => now - t < 10 * 60000);
    if (pwFails.length >= 5) { say('Too many wrong passwords. Wait a few minutes or use “Forgot password”.'); return; }
    const v = await S.ask({ title: 'Change password', text: 'Enter your <strong>current password</strong> first. <a href="#" onclick="Socio.sendResetLink();return false">Forgot it? Email me a reset link.</a>',
      fields: [{ id: 'old', label: 'Current password', type: 'password', required: true, autocomplete: 'current-password' }, { id: 'p1', label: 'New password (8+ characters)', type: 'password', required: true, autocomplete: 'new-password' }, { id: 'p2', label: 'Confirm new password', type: 'password', required: true, autocomplete: 'new-password' }], ok: 'Update password' });
    if (!v) return;
    if (v.p1.length < 8) { say('The new password must be at least 8 characters.'); return; }
    if (v.p1 !== v.p2) { say('The new passwords do not match.'); return; }
    if (v.p1 === v.old) { say('Choose a password different from the current one.'); return; }
    if (!(await checkPassword(v.old))) { pwFails.push(Date.now()); say('Your current password is wrong.'); return; }
    const { error } = await sb.auth.updateUser({ password: v.p1 });
    if (error) { say(S.err(error)); return; }
    try { await sb.auth.signOut({ scope: 'others' }); } catch (e) { }
    say('Password updated. Other devices were logged out.');
  };
  async function authEmailPage(pg, show) {
    const u = currentUser || {};
    pg.innerHTML = '<button class="btn btn-secondary" id="ae-back"><i class="fa-solid fa-arrow-left"></i> Security</button><h2 style="margin-top:12px">Authentication email</h2><p class="muted-line">This is the address used to log in and to receive password-reset links and security alerts.</p>' +
      '<div class="hub-card"><p><span>Email</span><strong>' + esc(u.email || '—') + '</strong></p><p><span>Status</span><strong style="color:' + (u.email_confirmed_at ? '#22c55e' : '#f59e0b') + '">' + (u.email_confirmed_at ? 'Confirmed' : 'Not confirmed') + '</strong></p>' + (u.new_email ? '<p><span>Waiting for confirmation</span><strong>' + esc(u.new_email) + '</strong></p>' : '') + '</div>' +
      '<h3 class="hub-h">Change email</h3><div class="form-group"><label>New email</label><input id="ae-new" class="form-control" type="email" autocomplete="email"></div><div class="form-group"><label>Current password</label><input id="ae-pw" class="form-control" type="password" autocomplete="current-password"></div>' +
      '<div class="sx-actions" style="justify-content:flex-start;flex-wrap:wrap"><button class="btn" id="ae-go">Send confirmation link</button><button class="btn btn-secondary" id="ae-reset">Email me a password reset link</button></div>';
    $('ae-back').onclick = () => S.hubPages.security(pg, null, show);
    $('ae-reset').onclick = () => S.sendResetLink();
    $('ae-go').onclick = async () => {
      const email = $('ae-new').value.trim(), pw = $('ae-pw').value;
      if (!/^\S+@\S+\.\S+$/.test(email)) { say('Enter a valid email address.'); return; }
      if (email.toLowerCase() === String(u.email).toLowerCase()) { say('That is already your email.'); return; }
      if (!pw) { say('Enter your current password.'); return; }
      if (!(await checkPassword(pw))) { say('Your current password is wrong.'); return; }
      const { error } = await sb.auth.updateUser({ email }, { emailRedirectTo: location.origin });
      say(error ? S.err(error) : 'Confirmation link sent. Your login email changes after you open it.');
    };
  }
  function hookSecurity() {
    const P = S.hubPages; if (!P || !P.security || P.security._v12) return;
    const orig = P.security;
    P.security = async function (pg, sub, show) {
      if (sub === 'authemail') return authEmailPage(pg, show);
      await orig.apply(this, arguments);
      if (!sub) { pg.insertAdjacentHTML('beforeend', hubLink('authemail', 'fa-envelope-circle-check', 'Authentication email', 'Login email and confirmation') + hubLink('resetlink', 'fa-paper-plane', 'Email me a password reset link', 'Sent to your login email')); }
    };
    P.security._v12 = true; S.hubActions.resetlink = () => S.sendResetLink();
  }

  /* =================================================================
     3. PROFILES
     ================================================================= */
  const THEMES = { default: { n: 'Default', sw: 'linear-gradient(135deg,#6d28d9,#db2777)' }, rainbow: { n: 'Rainbow Energy', sw: 'linear-gradient(90deg,#ef4444,#f59e0b,#22c55e,#06b6d4,#8b5cf6)' },
    gold: { n: 'Luxury Gold', sw: 'linear-gradient(135deg,#000,#d4af37)' }, neon: { n: 'Neon Galaxy', sw: 'linear-gradient(135deg,#3b0764,#2563eb)' },
    soft: { n: 'Soft Aesthetic', sw: 'linear-gradient(135deg,#fbcfe8,#ddd6fe)' }, glass: { n: 'Glass Crystal', sw: 'linear-gradient(135deg,#e2e8f0,#64748b)' }, custom: { n: 'My custom theme', sw: 'linear-gradient(135deg,#14b8a6,#6366f1)' } };
  const FONTS = { '': 'Default', serif: 'Elegant serif', mono: 'Typewriter', round: 'Rounded', hand: 'Handwritten' };
  const FONT_STACK = { serif: 'Georgia,"Times New Roman",serif', mono: '"Courier New",monospace', round: '"Trebuchet MS","Segoe UI",sans-serif', hand: '"Comic Sans MS","Bradley Hand",cursive' };
  const BADGES = {
    verified: { n: 'Socio Verified', c: '#38bdf8', i: 'fa-circle-check', how: 'Your identity was checked by an admin.', apply: true, doc: true },
    gold: { n: 'Socio Gold', c: '#f5c542', i: 'fa-crown', how: 'Recognised creators with an established account. Based on activity and quality — not payment.', apply: true },
    diamond: { n: 'Socio Diamond', c: '#7dd3fc', i: 'fa-gem', how: 'Exceptional community contributors, earned through achievements.', apply: true },
    trusted: { n: 'Socio Trusted', c: '#34d399', i: 'fa-shield-heart', how: 'A strong trust record: no serious violations and consistently authentic activity.', apply: true },
    creator: { n: 'Socio Creator', c: '#fb7185', i: 'fa-clapperboard', how: 'Active creators with original content and steady engagement.', apply: true },
    royal: { n: 'Socio Royal', c: '#c084fc', i: 'fa-chess-queen', how: 'Community leaders, group owners and ambassadors. Awarded by Socio admins.', apply: false },
    pioneer: { n: 'Socio Pioneer', c: '#fbbf24', i: 'fa-rocket', how: 'Early Socio members. Limited edition — can’t be requested or bought.', apply: false },
    hero: { n: 'Community Hero', c: '#f472b6', i: 'fa-hand-holding-heart', how: 'Members who help others. Admins award it after community nominations.', apply: false } };
  S.badges = BADGES;
  const badgeHTML = p => { const k = p && (p.badge_type || (p.verified ? 'verified' : null)); const b = k && BADGES[k]; return b ? '<span class="pf-badge" title="' + esc(b.n) + '" style="color:' + b.c + '"><i class="fa-solid ' + b.i + '"></i></span>' : ''; };
  S.badgeHTML = badgeHTML;

  let myP = null;
  async function myProf(force) { if (myP && !force) return myP; const { data } = await sb.from('profiles').select('*').eq('id', uid()).maybeSingle(); myP = data || {}; return myP; }
  async function profByName(u) {
    const clean = String(u || '').replace(/^@/, '');
    let { data } = await sb.from('profiles').select('*').ilike('username', clean.replace(/[%_\\]/g, m => '\\' + m)).maybeSingle();
    return data || null;
  }

  function applySkin(card, p) {
    if (!card) return;
    card.classList.add('pf-skin');
    [...card.classList].filter(c => /^(pft|pfr|pfb)-/.test(c)).forEach(c => card.classList.remove(c));
    const th = p.profile_theme && THEMES[p.profile_theme] && p.profile_theme !== 'default' ? p.profile_theme : null; if (th) card.classList.add('pft-' + th);
    const ct = p.custom_theme || {}; if (ct.radius === 'sharp') card.classList.add('pfr-sharp'); if (ct.radius === 'pill') card.classList.add('pfr-pill'); if (ct.border === 'glow') card.classList.add('pfb-glow'); if (ct.border === 'thin') card.classList.add('pfb-thin');
    card.classList.toggle('pf-noanim', p.anim === false);
    ['pfg-clear','pfg-frost','pfg-solid'].forEach(c => card.classList.remove(c)); if (ct.glass === 'clear') card.classList.add('pfg-clear'); else if (ct.glass === 'frost') card.classList.add('pfg-frost'); else if (ct.glass === 'solid') card.classList.add('pfg-solid');
    if (hex(p.accent)) card.style.setProperty('--pf-accent', p.accent); else card.style.removeProperty('--pf-accent');
    card.style.fontFamily = FONT_STACK[p.profile_font] || '';
    card.style.backgroundImage = ''; card.classList.remove('pf-hasbg');
    if (okUrl(p.bg_url)) { card.style.backgroundImage = 'url("' + p.bg_url + '")'; card.classList.add('pf-hasbg'); }
    else if (hex(p.bg_color) && !th) { const al = (ct.alpha == null ? 100 : Math.max(5, Math.min(100, Number(ct.alpha)))) / 100; const h6 = p.bg_color.replace('#','').length === 3 ? p.bg_color.replace('#','').split('').map(x=>x+x).join('') : p.bg_color.replace('#',''); const n6 = parseInt(h6.slice(0,6),16); card.style.background = al >= 1 ? p.bg_color : 'rgba(' + [(n6>>16)&255,(n6>>8)&255,n6&255].join(',') + ',' + al + ')'; } else if (!th) card.style.background = '';
    const cv = card.querySelector('.profile-cover'); if (cv) { cv.style.backgroundImage = okUrl(p.cover_url) ? 'url("' + p.cover_url + '")' : ''; }
  }

  const ACH = [['First post', 'fa-feather', c => c.posts >= 1], ['10 posts', 'fa-images', c => c.posts >= 10], ['50 posts', 'fa-layer-group', c => c.posts >= 50], ['Reel maker', 'fa-clapperboard', c => c.reels >= 1],
    ['10 followers', 'fa-user-group', c => c.followers >= 10], ['100 followers', 'fa-users', c => c.followers >= 100], ['1K followers', 'fa-star', c => c.followers >= 1000], ['Popular profile', 'fa-eye', c => c.visits >= 100],
    ['1-year member', 'fa-cake-candles', c => c.days >= 365], ['Badge holder', 'fa-circle-check', c => c.badge], ['Music maker', 'fa-music', c => c.tracks >= 1]];
  const LEVELS = ['Newcomer', 'Active', 'Recognized', 'Trusted', 'Elite'];
  function rankOf(c) { const pts = Math.floor(c.days / 10) + c.posts * 2 + c.reels * 4 + c.followers + Math.floor(c.visits / 5) + (c.badge ? 60 : 0) + c.tracks * 5; const th = [0, 30, 120, 350, 900]; let lv = 0; th.forEach((t, i) => { if (pts >= t) lv = i; }); return { lv: lv + 1, name: LEVELS[lv], pts, next: th[lv + 1] || null }; }
  async function stats(p, isMe) {
    const [{ data: cn }, tr] = await Promise.all([sb.rpc('profile_counts', { p: p.id }), sb.from('music_tracks').select('id', { count: 'exact', head: true }).eq('owner_id', p.id)]);
    let visits = 0; if (isMe) { const { data: vs } = await sb.rpc('my_visit_stats'); visits = (vs && vs.total) || 0; }
    return { posts: (cn && cn.posts) || 0, reels: (cn && cn.reels) || 0, followers: (cn && cn.followers) || 0, visits, tracks: tr.count || 0, days: p.created_at ? (Date.now() - Date.parse(p.created_at)) / 864e5 : 0, badge: !!(p.badge_type || p.verified) };
  }
  const achHTML = c => '<div class="pf-ach">' + ACH.map(a => '<div class="a ' + (a[2](c) ? '' : 'lock') + '"><i class="fa-solid ' + a[1] + '"></i>' + a[0] + '</div>').join('') + '</div>';

  async function featuredHTML(p, owner) {
    const ids = (p.featured_posts || []).slice(0, 3);
    const [f, pn] = await Promise.all([ids.length ? sb.from('posts').select('id,media_type,media_url,cover_url,caption,user_id').in('id', ids) : { data: [] }, sb.from('posts').select('id,media_type,media_url,cover_url,caption,user_id').eq('user_id', p.id).eq('pinned', true).is('deleted_at', null).limit(6)]);
    const items = []; const seen = new Set();
    (f.data || []).forEach(x => { seen.add(x.id); items.push(['Featured', x]); }); (pn.data || []).forEach(x => { if (!seen.has(x.id)) items.push(['Pinned', x]); });
    if (!items.length) return { html: '', items: [] };
    const tile = (lab, x, i) => '<div class="t" data-i="' + i + '">' + (x.media_type === 'video' ? '<video muted playsinline preload="metadata" src="' + esc(x.media_url) + '#t=0.5"></video>' : '<img loading="lazy" alt="" src="' + esc(x.media_url) + '">') + '<span><i class="fa-solid ' + (lab === 'Pinned' ? 'fa-thumbtack' : 'fa-star') + '"></i> ' + lab + '</span></div>';
    return { html: '<h4><i class="fa-solid fa-star"></i> Featured &amp; pinned</h4><div class="pf-feat">' + items.map((it, i) => tile(it[0], it[1], i)).join('') + '</div>', items: items.map(i => i[1]) };
  }
  async function replaysHTML(p) {
    const { data } = await sb.from('live_streams').select('id,title,started_at,recording_url').eq('host_id', p.id).not('recording_url', 'is', null).order('started_at', { ascending: false }).limit(3);
    const rows = (data || []).filter(r => okUrl(r.recording_url)); if (!rows.length) return '';
    return '<h4><i class="fa-solid fa-circle-play"></i> Live replays</h4><div class="pf-replays">' + rows.map(r => '<p class="muted-line">' + esc(r.title || 'Live') + ' · ' + esc(dt(r.started_at)) + '</p><video controls preload="none" playsinline src="' + esc(r.recording_url) + '"></video>').join('') + '</div>';
  }
  async function visitorsCard() {
    const { data: s } = await sb.rpc('my_visit_stats'); s0 = s || {};
    const daily = s0.daily || []; const mx = Math.max(1, ...daily.map(d => d.n));
    return '<h4><i class="fa-solid fa-eye"></i> Profile visitors</h4><div class="pf-stats"><div><strong>' + (s0.total || 0) + '</strong><small>total visits</small></div><div><strong>' + (s0.week || 0) + '</strong><small>last 7 days</small></div><div><strong>' + (s0.unique || 0) + '</strong><small>unique people</small></div></div>' +
      '<div class="pf-bars">' + daily.map(d => '<i title="' + esc(d.d) + ': ' + d.n + '" style="height:' + Math.max(4, Math.round(d.n / mx * 100)) + '%"></i>').join('') + '</div><button class="btn btn-secondary" id="pf-vis">See who visited</button>';
  }
  let s0 = {};
  async function visitorsSheet() {
    const p = await myProf(); const sh = S.sheet('Profile visitors', '<p class="muted-line">' + (p.hide_visits ? 'Visitor tracking is OFF for you, so you also can’t see visitors. Turn it on in Profile &amp; Look.' : 'People who opened your profile in the last 30 days. Anyone using “private visits” isn’t listed.') + '</p><div id="vs-b">Loading…</div>', { cls: 'sx-small' });
    const { data } = await sb.rpc('my_visitors', { days: 30 }); const b = sh.body.querySelector('#vs-b');
    b.innerHTML = (data || []).map(v => '<div class="vf-card"><img class="avatar" style="width:42px;height:42px" alt="" src="' + esc(okUrl(v.avatar_url) ? v.avatar_url : '/assets/logo.svg') + '"><div><strong>@' + esc(v.username) + badgeHTML(v) + '</strong><small>' + esc(S.ago(v.visited_at)) + '</small></div><button class="btn btn-secondary" data-u="' + esc(v.username) + '">View</button></div>').join('') || '<div class="empty-state">No visitors yet.</div>';
    b.querySelectorAll('[data-u]').forEach(x => x.onclick = () => { sh.close(); openProfile(x.dataset.u); });
  }

  async function decorate(pane, p, isMe) {
    if (!pane || !p) return;
    const card = pane.querySelector('.card'); if (!card) return;
    applySkin(card, p);
    card.querySelectorAll('.pf-badge,.pf-pron,.pf-extra,.pf-linkrow').forEach(n => n.remove());
    const h2 = card.querySelector('h2'); if (h2) h2.insertAdjacentHTML('beforeend', badgeHTML(p));
    const nameEl = card.querySelector('#prof-display-name') || card.querySelector('.profile-main p'); if (nameEl && p.pronouns) nameEl.insertAdjacentHTML('beforeend', '<span class="pf-pron">' + esc(p.pronouns) + '</span>');
    const wrap = document.createElement('div'); wrap.className = 'pf-extra';
    const links = (Array.isArray(p.links) ? p.links : []).map(l => ({ label: String(l.label || '').slice(0, 30), url: safeLink(String(l.url || '')) })).filter(l => l.url).slice(0, 6);
    const [st, feat, rep] = await Promise.all([stats(p, isMe), featuredHTML(p), replaysHTML(p)]);
    const rk = rankOf(st);
    wrap.innerHTML = '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">' + (isMe ? '<button class="btn btn-secondary" id="pf-cz"><i class="fa-solid fa-palette"></i> Customize profile</button>' : '') + '</div>' +
      (links.length ? '<div class="pf-links">' + links.map(l => '<a href="' + esc(l.url) + '" target="_blank" rel="noopener nofollow ugc"><i class="fa-solid fa-link"></i> ' + esc(l.label || new URL(l.url).hostname) + '</a>').join('') + '</div>' : '') +
      feat.html + rep + (isMe ? await visitorsCard() : '');
    const grid = card.querySelector('#profile-grid,.profile-grid'); const anchor = grid ? grid.previousElementSibling : null;
    if (anchor) anchor.before(wrap); else card.appendChild(wrap);
    const czb = wrap.querySelector('#pf-cz'); if (czb) czb.onclick = () => customizeSheet();
    const vb = wrap.querySelector('#pf-vis'); if (vb) vb.onclick = visitorsSheet;
    wrap.querySelectorAll('.pf-feat .t').forEach(t => t.onclick = () => { const po = feat.items[Number(t.dataset.i)]; if (po && typeof openPostModal === 'function') openPostModal(po, { id: p.id, username: p.username }); });
  }
  S.decorateProfile = decorate;

  const _sup = window.showUserProfile;
  if (typeof _sup === 'function') window.showUserProfile = async function (u, push) {
    const r = await _sup.apply(this, arguments);
    try {
      const name = String(u || '').replace(/^@/, '');
      const me = String((appData.profile && appData.profile.username) || '').replace(/^@/, '').toLowerCase();
      if (name.toLowerCase() === me) return r;                       // own profile is decorated by switchView below
      const p = await profByName(name); if (!p) return r;
      sb.rpc('visit_profile', { p: p.id }).then(() => { }, () => { });
      await decorate($('view-userprofile'), p, false);
    } catch (e) { console.warn('v12 profile', e); }
    return r;
  };
  async function decorateMine() { try { const p = await myProf(true); await decorate($('view-profile'), p, true); } catch (e) { console.warn('v12 my profile', e); } }
  const _sw = window.switchView; if (typeof _sw === 'function') window.switchView = function (v) { const r = _sw.apply(this, arguments); if (v === 'profile' && S.ok()) setTimeout(decorateMine, 120); return r; };
  const _rp = window.renderProfile; if (typeof _rp === 'function') window.renderProfile = function () { const r = _rp.apply(this, arguments); if (S.ok() && $('view-profile') && $('view-profile').classList.contains('active')) setTimeout(decorateMine, 120); return r; };

  /* ----- customise sheet ----- */
  async function customizeSheet() {
    const p = Object.assign({}, await myProf(true)); const draft = { cover_url: p.cover_url || null, bg_url: p.bg_url || null, bg_color: p.bg_color || '', profile_theme: p.profile_theme || 'default', accent: p.accent || '', profile_font: p.profile_font || '', anim: p.anim !== false, custom_theme: Object.assign({ radius: 'round', border: 'none' }, p.custom_theme || {}), pronouns: p.pronouns || '', hide_visits: !!p.hide_visits, links: (Array.isArray(p.links) ? p.links : []).slice(0, 6) };
    let coverFile = null, bgFile = null, showAll = !['default', 'rainbow'].includes(draft.profile_theme);
    const sh = S.sheet('Customize profile', '<div id="cz"></div>', { cls: 'sx-wide' }); const root = sh.body.querySelector('#cz');
    const prevData = () => Object.assign({}, p, draft, { cover_url: coverFile ? URL.createObjectURL(coverFile) : draft.cover_url, bg_url: bgFile ? URL.createObjectURL(bgFile) : draft.bg_url });
    const render = () => {
      const ids = showAll ? Object.keys(THEMES) : ['default', 'rainbow'];
      root.innerHTML = '<div class="pf-prev" id="cz-prev"><div class="profile-cover"></div><div class="pf-prev-body"><img alt="" src="' + esc(okUrl(p.avatar_url) ? p.avatar_url : '/assets/logo.svg') + '"><div><strong>' + esc(p.name || p.username || 'You') + '</strong><small style="display:block;opacity:.7">@' + esc(p.username || '') + '</small></div><button class="btn" type="button">Follow</button></div></div>' +
        '<div class="cz-sec">Theme <small class="muted-line">(preview updates live)</small></div><div class="cz-themes">' + ids.map(k => '<button type="button" data-t="' + k + '" class="' + (draft.profile_theme === k ? 'on' : '') + '"><span class="cz-sw" style="background:' + THEMES[k].sw + '"></span>' + THEMES[k].n + '</button>').join('') + '</div>' +
        (showAll ? '' : '<button class="btn btn-secondary" type="button" id="cz-more">See others</button>') +
        '<div class="cz-sec">Cover &amp; background</div><div class="cz-row"><label class="btn btn-secondary">Cover photo<input type="file" id="cz-cover" accept="image/*" hidden></label><label class="btn btn-secondary">Background image<input type="file" id="cz-bg" accept="image/*" hidden></label><label>Background colour <input type="color" id="cz-bgc" value="' + (hex(draft.bg_color) ? draft.bg_color : '#0f0f1a') + '"></label></div><div class="cz-row"><button class="btn btn-secondary" type="button" id="cz-nocover">Remove cover</button><button class="btn btn-secondary" type="button" id="cz-nobg">Remove background</button></div>' +
        '<div class="cz-sec">Style</div><div class="cz-row"><label>Accent colour <input type="color" id="cz-acc" value="' + (hex(draft.accent) ? draft.accent : '#8b5cf6') + '"></label><select id="cz-font" class="form-control">' + Object.keys(FONTS).map(k => '<option value="' + k + '"' + (draft.profile_font === k ? ' selected' : '') + '>' + FONTS[k] + '</option>').join('') + '</select>' +
        '<select id="cz-rad" class="form-control"><option value="round">Rounded corners</option><option value="sharp">Sharp corners</option><option value="pill">Pill buttons</option></select><select id="cz-bor" class="form-control"><option value="none">No border</option><option value="thin">Thin border</option><option value="glow">Glowing border</option></select><select id="cz-glass" class="form-control"><option value="">Transparent glass (default)</option><option value="clear">Fully clear</option><option value="frost">Frosted</option><option value="solid">Solid</option></select></div>' +
        '<label class="setting-row" style="border:0"><span><strong>Colour transparency</strong><small>Make your background colour see-through</small></span><input type="range" id="cz-alpha" min="5" max="100" style="min-width:120px"></label>' +
        '<label class="setting-row" style="border:0"><span><strong>Animations</strong><small>Animated stars, rainbow borders…</small></span><input type="checkbox" id="cz-anim"' + (draft.anim ? ' checked' : '') + '></label>' +
        '<div class="cz-sec">About</div><div class="cz-row"><input id="cz-pron" class="form-control" maxlength="20" placeholder="Pronouns (optional)" value="' + esc(draft.pronouns) + '"></div>' +
        '<div class="cz-sec">Personal links (up to 6)</div><div id="cz-links"></div><button class="btn btn-secondary" type="button" id="cz-addl">Add link</button>' +
        '<div class="cz-sec">Privacy</div><label class="setting-row" style="border:0"><span><strong>Private visits</strong><small>Don’t record my visits to other profiles — and I can’t see my own visitors.</small></span><input type="checkbox" id="cz-hv"' + (draft.hide_visits ? ' checked' : '') + '></label>' +
        '<div class="cz-sec">Featured &amp; pinned posts</div><button class="btn btn-secondary" type="button" id="cz-feat"><i class="fa-solid fa-thumbtack"></i> Choose featured &amp; pinned posts</button>' +
        '<div class="sx-actions" style="margin-top:18px"><button class="btn btn-secondary" type="button" id="cz-x">Cancel</button><button class="btn" type="button" id="cz-save">Save profile</button></div>';
      $('cz-glass').value = draft.custom_theme.glass || ''; $('cz-alpha').value = draft.custom_theme.alpha == null ? 100 : draft.custom_theme.alpha; $('cz-rad').value = draft.custom_theme.radius || 'round'; $('cz-bor').value = draft.custom_theme.border || 'none';
      renderLinks(); preview(); bind();
    };
    const preview = () => { applySkin($('cz-prev'), prevData()); };
    const renderLinks = () => { const box = $('cz-links'); box.innerHTML = draft.links.map((l, i) => '<div class="cz-row"><input class="form-control" data-l="label" data-i="' + i + '" maxlength="30" placeholder="Label" value="' + esc(l.label || '') + '"><input class="form-control" data-l="url" data-i="' + i + '" maxlength="200" placeholder="https://…" value="' + esc(l.url || '') + '"><button class="btn btn-secondary" type="button" data-rm="' + i + '" style="flex:none;min-width:0">✕</button></div>').join('');
      box.querySelectorAll('input').forEach(inp => inp.oninput = () => { draft.links[Number(inp.dataset.i)][inp.dataset.l] = inp.value; });
      box.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { draft.links.splice(Number(b.dataset.rm), 1); renderLinks(); }); $('cz-addl').style.display = draft.links.length >= 6 ? 'none' : ''; };
    const bind = () => {
      root.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { draft.profile_theme = b.dataset.t; render(); });
      if ($('cz-more')) $('cz-more').onclick = () => { showAll = true; render(); };
      $('cz-cover').onchange = e => { const f = e.target.files[0]; if (f && f.size < 5 * 1024 * 1024) { coverFile = f; preview(); } else if (f) say('Choose an image under 5 MB'); };
      $('cz-bg').onchange = e => { const f = e.target.files[0]; if (f && f.size < 5 * 1024 * 1024) { bgFile = f; preview(); } else if (f) say('Choose an image under 5 MB'); };
      $('cz-bgc').oninput = e => { draft.bg_color = e.target.value; preview(); };
      $('cz-nocover').onclick = () => { coverFile = null; draft.cover_url = null; preview(); }; $('cz-nobg').onclick = () => { bgFile = null; draft.bg_url = null; draft.bg_color = ''; preview(); };
      $('cz-acc').oninput = e => { draft.accent = e.target.value; preview(); }; $('cz-font').onchange = e => { draft.profile_font = e.target.value; preview(); };
      $('cz-glass').onchange = e => { draft.custom_theme.glass = e.target.value; preview(); }; $('cz-alpha').oninput = e => { draft.custom_theme.alpha = Number(e.target.value); preview(); }; $('cz-rad').onchange = e => { draft.custom_theme.radius = e.target.value; preview(); }; $('cz-bor').onchange = e => { draft.custom_theme.border = e.target.value; preview(); };
      $('cz-anim').onchange = e => { draft.anim = e.target.checked; preview(); };
      $('cz-pron').oninput = e => { draft.pronouns = e.target.value; }; $('cz-hv').onchange = e => { draft.hide_visits = e.target.checked; };
      $('cz-addl').onclick = () => { draft.links.push({ label: '', url: '' }); renderLinks(); };
      $('cz-feat').onclick = () => featuredSheet();
      $('cz-x').onclick = () => sh.close();
      $('cz-save').onclick = async () => {
        $('cz-save').disabled = true;
        try {
          if (coverFile) draft.cover_url = (await uploadMedia(coverFile, 'profile')).url;
          if (bgFile) draft.bg_url = (await uploadMedia(bgFile, 'profile')).url;
          const links = draft.links.map(l => ({ label: String(l.label || '').trim().slice(0, 30), url: safeLink(String(l.url || '').trim()) })).filter(l => l.url);
          const patch = { cover_url: draft.cover_url, bg_url: draft.bg_url, bg_color: hex(draft.bg_color) ? draft.bg_color : null, profile_theme: draft.profile_theme, accent: hex(draft.accent) ? draft.accent : null, profile_font: draft.profile_font || null, anim: draft.anim, custom_theme: draft.custom_theme, pronouns: draft.pronouns.trim().slice(0, 20) || null, hide_visits: draft.hide_visits, links };
          const { error } = await sb.from('profiles').update(patch).eq('id', uid()); if (error) throw error;
          myP = null; sh.close(); say('Profile saved'); decorateMine();
        } catch (e) { say(S.err(e)); $('cz-save').disabled = false; }
      };
    };
    render();
  }
  async function featuredSheet() {
    const p = await myProf(); const { data } = await sb.from('posts').select('id,media_type,media_url,caption,pinned').eq('user_id', uid()).is('deleted_at', null).order('created_at', { ascending: false }).limit(24);
    const posts = data || []; const feat = new Set(p.featured_posts || []); const pin = new Set(posts.filter(x => x.pinned).map(x => x.id));
    const sh = S.sheet('Featured & pinned posts', '<p class="muted-line">Pick up to <strong>3 featured</strong> and <strong>3 pinned</strong> posts. They appear above your posts.</p><div id="fp" class="pf-feat"></div><div class="sx-actions"><button class="btn" id="fp-save">Save</button></div>', { cls: 'sx-wide' });
    const box = sh.body.querySelector('#fp');
    box.innerHTML = posts.map(x => '<div><div class="t">' + (x.media_type === 'video' ? '<video muted playsinline preload="metadata" src="' + esc(x.media_url) + '#t=0.5"></video>' : '<img alt="" loading="lazy" src="' + esc(x.media_url) + '">') + '</div><label class="muted-line" style="display:block"><input type="checkbox" data-f="' + x.id + '"' + (feat.has(x.id) ? ' checked' : '') + '> Featured</label><label class="muted-line" style="display:block"><input type="checkbox" data-p="' + x.id + '"' + (pin.has(x.id) ? ' checked' : '') + '> Pinned</label></div>').join('') || '<div class="empty-state">You have no posts yet.</div>';
    const limit = (sel, n, what) => box.querySelectorAll(sel).forEach(c => c.onchange = () => { if (box.querySelectorAll(sel + ':checked').length > n) { c.checked = false; say('You can choose up to ' + n + ' ' + what + ' posts.'); } });
    limit('[data-f]', 3, 'featured'); limit('[data-p]', 3, 'pinned');
    $('fp-save').onclick = async () => {
      const f = [...box.querySelectorAll('[data-f]:checked')].map(c => c.dataset.f), pn = new Set([...box.querySelectorAll('[data-p]:checked')].map(c => c.dataset.p));
      try {
        const e1 = await sb.from('profiles').update({ featured_posts: f }).eq('id', uid()); if (e1.error) throw e1.error;
        for (const x of posts) { const want = pn.has(x.id); if (want !== !!x.pinned) { const r = await sb.from('posts').update({ pinned: want }).eq('id', x.id).eq('user_id', uid()); if (r.error) throw r.error; } }
        myP = null; sh.close(); say('Saved'); decorateMine();
      } catch (e) { say(S.err(e)); }
    };
  }

  async function lookPage(pg) {
    const p = await myProf(true); const st = await stats(p, true); const rk = rankOf(st);
    pg.innerHTML = '<h2>Profile &amp; Look</h2><div class="hub-card"><p><span>Socio Rank</span><strong>Level ' + rk.lv + ' · ' + rk.name + '</strong></p><p><span>Rank points</span><strong>' + rk.pts + (rk.next ? ' / ' + rk.next : '') + '</strong></p></div>' +
      '<div class="sx-actions" style="justify-content:flex-start;flex-wrap:wrap"><button class="btn" id="lk-cz"><i class="fa-solid fa-palette"></i> Customize profile</button><button class="btn btn-secondary" id="lk-vis"><i class="fa-solid fa-eye"></i> Profile visitors</button><button class="btn btn-secondary" id="lk-feat"><i class="fa-solid fa-thumbtack"></i> Featured &amp; pinned</button></div>' +
      '<p class="muted-line" style="margin-top:14px">Rank grows with your account age, posts, reels, followers, profile visits, badges and music. Admins can lower trust-based badges after serious violations.</p>';
    $('lk-cz').onclick = customizeSheet; $('lk-vis').onclick = visitorsSheet; $('lk-feat').onclick = featuredSheet;
  }

  /* =================================================================
     4. VERIFICATION CENTRE (+ admin review)
     ================================================================= */
  async function verifyPage(pg) {
    const p = await myProf(true);
    const { data: mine } = await sb.from('verification_requests').select('*').eq('user_id', uid()).order('created_at', { ascending: false });
    const cur = p.badge_type || (p.verified ? 'verified' : null);
    pg.innerHTML = '<h2>Verification Center</h2><div class="hub-card"><p><span>Your badge</span><strong>' + (cur && BADGES[cur] ? badgeHTML(p) + ' ' + esc(BADGES[cur].n) : 'None yet') + '</strong></p></div>' +
      '<p class="muted-line">A confirmed phone number or email does <strong>not</strong> prove who you are. Badges are reviewed by people, based on real activity.</p><h3 class="hub-h">Apply for a badge</h3>' +
      Object.keys(BADGES).map(k => { const b = BADGES[k]; const pend = (mine || []).some(r => r.badge === k && ['pending', 'appealed'].includes(r.status)); return '<div class="vf-card"><i class="fa-solid ' + b.i + '" style="color:' + b.c + '"></i><div><strong>' + esc(b.n) + '</strong><small>' + esc(b.how) + '</small></div>' + (cur === k ? '<span class="vf-chip approved">You have it</span>' : pend ? '<span class="vf-chip pending">In review</span>' : b.apply ? '<button class="btn" data-ap="' + k + '">Apply</button>' : '<span class="vf-chip pending">Awarded by Socio</span>') + '</div>'; }).join('') +
      '<h3 class="hub-h">My applications</h3>' + ((mine || []).map(r => '<div class="vf-card"><div><strong>' + esc((BADGES[r.badge] || {}).n || r.badge) + '</strong><small>' + esc(dt(r.created_at)) + '</small>' + (r.reason ? '<small>Reason: ' + esc(r.reason) + '</small>' : '') + '</div><span class="vf-chip ' + r.status + '">' + r.status + '</span>' + (r.status === 'rejected' ? '<button class="btn btn-secondary" data-appeal="' + r.id + '">Appeal</button>' : '') + '</div>').join('') || '<div class="empty-state">No applications yet.</div>') + '<div id="vf-admin"></div>';
    pg.querySelectorAll('[data-ap]').forEach(b => b.onclick = () => applySheet(b.dataset.ap, () => verifyPage(pg)));
    pg.querySelectorAll('[data-appeal]').forEach(b => b.onclick = async () => { const v = await S.ask({ title: 'Appeal', fields: [{ id: 'm', label: 'Why should we look again?', type: 'textarea', required: true, max: 1000 }], ok: 'Send appeal' }); if (!v) return; const { error } = await sb.rpc('appeal_verification', { rid: Number(b.dataset.appeal), msg: v.m }); say(error ? S.err(error) : 'Appeal sent'); verifyPage(pg); });
    const { data: isAdm } = await sb.rpc('is_admin'); if (isAdm) adminPanel($('vf-admin'));
  }
  function applySheet(kind, done) {
    const b = BADGES[kind];
    const sh = S.sheet('Apply: ' + b.n, '<p class="muted-line">' + esc(b.how) + '</p><div class="form-group"><label>Tell us why you qualify (links to your work, your role, etc.)</label><textarea id="ap-d" class="form-control" rows="4" maxlength="1500"></textarea></div>' +
      (b.doc ? '<div class="form-group"><label>Photo or PDF of an ID document</label><input id="ap-f" type="file" accept="image/*,application/pdf" class="form-control"><small class="muted-line">Stored in a private area that only Socio admins can open, and deleted after your application is approved.</small></div><label class="setting-row" style="border:0"><span><small>I agree that Socio admins may view this document to check my identity.</small></span><input type="checkbox" id="ap-c"></label>' : '') +
      '<div class="sx-actions"><button class="btn btn-secondary" id="ap-x">Cancel</button><button class="btn" id="ap-go">Submit</button></div>', { cls: 'sx-small' });
    $('ap-x').onclick = () => sh.close();
    $('ap-go').onclick = async () => {
      const d = $('ap-d').value.trim(); if (d.length < 10) { say('Please explain a little more.'); return; }
      let path = null;
      try {
        $('ap-go').disabled = true;
        if (b.doc) {
          const f = $('ap-f').files[0]; if (!f) { say('Add a photo or PDF of your ID.'); $('ap-go').disabled = false; return; }
          if (!$('ap-c').checked) { say('Please tick the consent box.'); $('ap-go').disabled = false; return; }
          if (f.size > 8 * 1024 * 1024) { say('The file must be under 8 MB.'); $('ap-go').disabled = false; return; }
          path = uid() + '/' + Date.now() + '-id.' + (f.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);
          const up = await sb.storage.from('verification-docs').upload(path, f, { contentType: f.type || undefined }); if (up.error) throw up.error;
        }
        const { error } = await sb.from('verification_requests').insert({ user_id: uid(), badge: kind, details: d, doc_path: path }); if (error) throw error;
        sh.close(); say('Application sent. We will review it.'); done && done();
      } catch (e) { say(S.err(e)); $('ap-go').disabled = false; }
    };
  }
  async function adminPanel(box) {
    if (!box) return; let tab = 'pending';
    const draw = async () => {
      box.innerHTML = '<h3 class="hub-h">Admin · verification</h3><div class="sx-tabs">' + ['pending', 'approved', 'rejected'].map(t => '<button data-t="' + t + '" class="' + (t === tab ? 'on' : '') + '">' + t + '</button>').join('') + '</div><div id="va-list">Loading…</div>' +
        '<h4 class="st-h" style="color:inherit">Grant / revoke a badge</h4><div class="cz-row"><input id="va-u" class="form-control" placeholder="username"><select id="va-b" class="form-control">' + Object.keys(BADGES).map(k => '<option value="' + k + '">' + BADGES[k].n + '</option>').join('') + '</select></div><div class="sx-actions" style="justify-content:flex-start;flex-wrap:wrap"><button class="btn" id="va-g">Grant</button><button class="btn btn-secondary" id="va-r">Revoke</button><button class="btn danger-btn" id="va-s">Revoke + suspend 30 days</button></div>';
      box.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; draw(); });
      const { data, error } = await sb.rpc('admin_verification_list', { st: tab }); const L = $('va-list');
      if (error) { L.textContent = S.err(error); return; }
      L.innerHTML = (data || []).map(r => '<div class="vf-card"><div><strong>@' + esc(r.username) + ' → ' + esc((BADGES[r.badge] || {}).n || r.badge) + '</strong><small>' + esc(dt(r.created_at)) + ' · joined ' + esc(new Date(r.joined).toLocaleDateString()) + (r.status === 'appealed' ? ' · APPEAL' : '') + '</small><small style="white-space:pre-wrap">' + esc(r.details) + '</small>' + (r.reason ? '<small>Decision note: ' + esc(r.reason) + '</small>' : '') + '</div>' +
        '<div style="display:flex;flex-direction:column;gap:6px">' + (r.doc_path ? '<button class="btn btn-secondary" data-doc="' + esc(r.doc_path) + '">View ID</button>' : '') + (['pending', 'appealed'].includes(r.status) ? '<button class="btn" data-ok="' + r.id + '" data-doc2="' + esc(r.doc_path || '') + '">Approve</button><button class="btn danger-btn" data-no="' + r.id + '">Reject</button>' : '') + (r.status === 'rejected' && r.doc_path ? '<button class="btn btn-secondary" data-del="' + esc(r.doc_path) + '">Delete ID file</button>' : '') + '</div></div>').join('') || '<div class="empty-state">Nothing here.</div>';
      L.querySelectorAll('[data-doc]').forEach(b => b.onclick = async () => { const { data: s, error: e } = await sb.storage.from('verification-docs').createSignedUrl(b.dataset.doc, 300); if (e) say(S.err(e)); else window.open(s.signedUrl, '_blank', 'noopener'); });
      L.querySelectorAll('[data-ok]').forEach(b => b.onclick = async () => { const { error: e } = await sb.rpc('admin_review_verification', { rid: Number(b.dataset.ok), approve: true, why: '' }); if (e) { say(S.err(e)); return; } if (b.dataset.doc2) await sb.storage.from('verification-docs').remove([b.dataset.doc2]); say('Approved'); draw(); });
      L.querySelectorAll('[data-no]').forEach(b => b.onclick = async () => { const v = await S.ask({ title: 'Reject application', fields: [{ id: 'w', label: 'Reason (shown to the user)', required: true, max: 400 }], ok: 'Reject', danger: true }); if (!v) return; const { error: e } = await sb.rpc('admin_review_verification', { rid: Number(b.dataset.no), approve: false, why: v.w }); say(e ? S.err(e) : 'Rejected'); draw(); });
      L.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { await sb.storage.from('verification-docs').remove([b.dataset.del]); say('File deleted'); draw(); });
      const target = async () => { const n = $('va-u').value.trim().replace(/^@/, ''); const p = n && await profByName(n); if (!p) say('No user with that name.'); return p; };
      $('va-g').onclick = async () => { const p = await target(); if (!p) return; const { error: e } = await sb.rpc('admin_set_badge', { uid: p.id, b: $('va-b').value }); say(e ? S.err(e) : 'Badge granted'); };
      $('va-r').onclick = async () => { const p = await target(); if (!p) return; const { error: e } = await sb.rpc('admin_set_badge', { uid: p.id, b: null }); say(e ? S.err(e) : 'Badge revoked'); };
      $('va-s').onclick = async () => { const p = await target(); if (!p) return; confirmBox('Revoke and suspend @' + p.username + '?', 'Removes the badge and suspends the account for 30 days.', 'Do it', async () => { await sb.rpc('admin_set_badge', { uid: p.id, b: null }); const { error: e } = await sb.rpc('admin_ban_user', { uid: p.id, why: 'Fraudulent verification', days: 30 }); say(e ? S.err(e) : 'Done'); }); };
    };
    draw();
  }

  /* =================================================================
     5. MUSIC LIBRARY (public, searchable)
     ================================================================= */
  async function loadTracks(q) {
    let r = sb.from('music_tracks').select('id,owner_id,title,artist,genre,url,plays,created_at,owner:profiles!owner_id(username)').order('created_at', { ascending: false }).limit(40);
    q = String(q || '').trim().replace(/[%,()*]/g, ' ').slice(0, 40);
    if (q) r = r.or('title.ilike.%' + q + '%,artist.ilike.%' + q + '%,genre.ilike.%' + q + '%');
    const { data, error } = await r; if (error) throw error; return data || [];
  }
  const trackRow = (t, pick) => '<div class="vf-card" style="flex-wrap:wrap"><i class="fa-solid fa-music" style="color:#a78bfa"></i><div><strong>' + esc(t.title) + '</strong><small>' + esc([t.artist, t.genre].filter(Boolean).join(' · ') || 'Unknown artist') + ' · by @' + esc((t.owner && t.owner.username) || 'user') + ' · ' + t.plays + ' plays</small></div>' +
    (pick ? '<button class="btn" data-use="' + t.id + '">Use</button>' : (t.owner_id === uid() ? '<button class="btn danger-btn" data-del="' + t.id + '">Delete</button>' : '')) + '<audio controls preload="none" style="width:100%" data-t="' + t.id + '" src="' + esc(okUrl(t.url) ? t.url : '') + '"></audio></div>';
  function wireAudio(root) { root.querySelectorAll('audio[data-t]').forEach(a => { let c = false; a.addEventListener('play', () => { if (!c) { c = true; sb.rpc('play_track', { tid: a.dataset.t }).then(() => { }, () => { }); } root.querySelectorAll('audio').forEach(o => { if (o !== a) o.pause(); }); }); }); }
  async function musicPage(pg) {
    pg.innerHTML = '<h2>Music</h2><p class="muted-line">Upload your own original music. Everything you upload here is <strong>public</strong> — anyone on Socio can search and play it, and use it in the video editor. Only upload music you own or have permission to share.</p>' +
      '<div class="hub-card"><div class="form-group"><label>Audio file (mp3, m4a, wav… max 15 MB)</label><input type="file" id="mu-f" accept="audio/*" class="form-control"></div><div class="cz-row"><input id="mu-t" class="form-control" maxlength="80" placeholder="Title"><input id="mu-a" class="form-control" maxlength="60" placeholder="Artist"><input id="mu-g" class="form-control" maxlength="30" placeholder="Genre"></div>' +
      '<label class="setting-row" style="border:0"><span><small>I own the rights to this music and I’m happy for it to be public.</small></span><input type="checkbox" id="mu-ok"></label><div class="sx-actions" style="justify-content:flex-start"><button class="btn" id="mu-up">Upload to Socio</button></div></div>' +
      '<h3 class="hub-h">Search the library</h3><input id="mu-q" class="form-control" type="search" placeholder="Search title, artist or genre"><div id="mu-list" style="margin-top:10px">Loading…</div>';
    const draw = async () => { const L = $('mu-list'); try { const rows = await loadTracks($('mu-q').value); L.innerHTML = rows.map(t => trackRow(t, false)).join('') || '<div class="empty-state">No tracks found.</div>'; wireAudio(L); L.querySelectorAll('[data-del]').forEach(b => b.onclick = () => confirmBox('Delete this track?', 'It will disappear from the library.', 'Delete', async () => { const row = rows.find(x => x.id === b.dataset.del); await sb.from('music_tracks').delete().eq('id', b.dataset.del); try { const pth = row && row.url && decodeURIComponent(row.url.split('/object/public/')[1] || '').split('/').slice(1).join('/'); if (pth && typeof SB_BUCKET !== 'undefined') await sb.storage.from(SB_BUCKET).remove([pth]); } catch (e) { } draw(); })); } catch (e) { L.textContent = S.err(e); } };
    let tm; $('mu-q').oninput = () => { clearTimeout(tm); tm = setTimeout(draw, 300); };
    $('mu-up').onclick = async () => {
      const f = $('mu-f').files[0], t = $('mu-t').value.trim();
      if (!f || !/^audio\//.test(f.type)) { say('Choose an audio file.'); return; } if (f.size > 15 * 1024 * 1024) { say('The file must be under 15 MB.'); return; }
      if (!t) { say('Add a title.'); return; } if (!$('mu-ok').checked) { say('Please confirm you own the rights.'); return; }
      $('mu-up').disabled = true;
      try { const up = await uploadMedia(f, 'music'); const { error } = await sb.from('music_tracks').insert({ owner_id: uid(), title: t, artist: $('mu-a').value.trim(), genre: $('mu-g').value.trim(), url: up.url, path: up.path }); if (error) throw error; say('Uploaded — it’s now public'); $('mu-f').value = ''; $('mu-t').value = ''; draw(); } catch (e) { say(S.err(e)); }
      $('mu-up').disabled = false;
    };
    draw();
  }
  S.pickMusic = function () {
    return new Promise(res => {
      let done = false; const sh = S.sheet('Socio music library', '<input id="pk-q" class="form-control" type="search" placeholder="Search title, artist or genre"><div id="pk-l" style="margin-top:10px">Loading…</div>', { cls: 'sx-small', onClose: () => { if (!done) { done = true; res(null); } } });
      const draw = async () => { const L = sh.body.querySelector('#pk-l'); try { const rows = await loadTracks(sh.body.querySelector('#pk-q').value); L.innerHTML = rows.map(t => trackRow(t, true)).join('') || '<div class="empty-state">No tracks found.</div>'; wireAudio(L);
        L.querySelectorAll('[data-use]').forEach(b => b.onclick = async () => { const t = rows.find(x => x.id === b.dataset.use); try { b.disabled = true; const blob = await (await fetch(t.url)).blob(); done = true; sh.close(); res({ url: URL.createObjectURL(blob), blob, name: (t.title + (t.artist ? ' – ' + t.artist : '')).slice(0, 40) }); } catch (e) { say('Could not load that track.'); b.disabled = false; } }); } catch (e) { L.textContent = S.err(e); } };
      let tm; sh.body.querySelector('#pk-q').oninput = () => { clearTimeout(tm); tm = setTimeout(draw, 300); }; draw();
    });
  };

  /* =================================================================
     6. BOT OWNER EXTRAS: private AI key + chat viewer
     ================================================================= */
  S.botDashExtras = async function (body, id, b, d, api) {
    const box = document.createElement('div'); box.className = 'pf-extra';
    box.innerHTML = '<h4>🔑 Your AI key</h4><p class="muted-line">Add your own AI API key so this bot answers with it. It is encrypted on the server and <strong>can never be read back</strong> — not by users, not by other bot owners, not even by you after saving. You can only replace or remove it.</p><div id="bk-s" class="muted-line">Checking…</div>' +
      '<div class="cz-row"><input id="bk-k" class="form-control" type="password" autocomplete="off" placeholder="Paste AI API key"><button class="btn" id="bk-save" style="flex:none">Save key</button><button class="btn btn-secondary" id="bk-rm" style="flex:none">Remove</button></div>' +
      '<h4 style="margin-top:18px">💬 Messages from users</h4><p class="muted-line">You can open any user’s conversation with this bot below. Tell your users that bot owners can see their messages.</p>';
    body.appendChild(box);
    const stat = async () => { try { const r = await api('haskey', { botId: id }); $('bk-s').innerHTML = r.hasKey ? '<span class="vf-chip approved">Your key is active</span>' : '<span class="vf-chip pending">No key — using the Socio server key if one exists</span>'; } catch (e) { $('bk-s').textContent = e.message; } };
    stat();
    $('bk-save').onclick = async () => { const k = $('bk-k').value.trim(); if (!k) return; try { await api('setkey', { botId: id, key: k }); $('bk-k').value = ''; say('Key saved securely'); stat(); } catch (e) { say(e.message); } };
    $('bk-rm').onclick = () => confirmBox('Remove your AI key?', 'The bot will stop answering with AI until you add a key.', 'Remove', async () => { try { await api('clearkey', { botId: id }); say('Key removed'); stat(); } catch (e) { say(e.message); } });
    body.querySelectorAll('[data-ban]').forEach(bt => { const card = bt.closest('.hub-card'); if (!card || card.querySelector('[data-chat]')) return; const v = document.createElement('button'); v.className = 'btn btn-secondary'; v.dataset.chat = bt.dataset.ban; v.textContent = 'View chat'; v.style.marginRight = '6px'; bt.before(v);
      v.onclick = async () => { try { const r = await api('chatlog', { botId: id, userId: v.dataset.chat }); const sh = S.sheet('Chat with @' + (card.querySelector('strong') ? card.querySelector('strong').textContent.replace('@', '') : 'user'), '<div id="bc-l"></div>', { cls: 'sx-small' }); sh.body.querySelector('#bc-l').innerHTML = (r.messages || []).map(m => '<div class="bubble12 ' + (m.from === 'bot' ? 'bot' : '') + '">' + esc(m.text) + '<br><small style="opacity:.6">' + esc(S.ago(m.at)) + '</small></div>').join('') || '<div class="empty-state">No text messages.</div>'; } catch (e) { say(e.message); } }; });
  };

  /* =================================================================
     7. SCHEDULED LIVE EVENTS
     ================================================================= */
  async function eventsPage(pg) {
    const since = new Date(Date.now() - 3600e3).toISOString();
    const [{ data: evs, error }, { data: mine }] = await Promise.all([sb.from('live_events').select('*, host:profiles!host_id(username,name)').gte('starts_at', since).order('starts_at').limit(60), sb.from('live_event_rsvps').select('event_id').eq('user_id', uid())]);
    if (error) { pg.innerHTML = '<div class="empty-state">' + esc(S.err(error)) + '</div>'; return; }
    const rs = new Set((mine || []).map(r => r.event_id)); const ids = (evs || []).map(e => e.id); const cnt = {};
    if (ids.length) { const { data: all } = await sb.from('live_event_rsvps').select('event_id').in('event_id', ids); (all || []).forEach(r => { cnt[r.event_id] = (cnt[r.event_id] || 0) + 1; }); }
    pg.innerHTML = '<h2>Live events</h2><p class="muted-line">Schedule a live broadcast so people can set a reminder.</p><div class="sx-actions" style="justify-content:flex-start"><button class="btn" id="ev-new"><i class="fa-solid fa-calendar-plus"></i> Schedule a live</button><button class="btn btn-secondary" id="ev-go"><i class="fa-solid fa-tower-broadcast"></i> Go live now</button></div>' +
      ((evs || []).map(e => '<div class="vf-card"><i class="fa-solid fa-calendar-day" style="color:#f472b6"></i><div><strong>' + esc(e.title) + '</strong><small>@' + esc((e.host && e.host.username) || 'user') + ' · ' + esc(dt(e.starts_at)) + ' · ' + (cnt[e.id] || 0) + ' reminder' + ((cnt[e.id] || 0) === 1 ? '' : 's') + '</small>' + (e.about ? '<small>' + esc(e.about) + '</small>' : '') + '</div>' +
        (e.host_id === uid() ? '<button class="btn danger-btn" data-del="' + e.id + '">Cancel</button>' : '<button class="btn ' + (rs.has(e.id) ? 'btn-secondary' : '') + '" data-rs="' + e.id + '">' + (rs.has(e.id) ? 'Reminder on' : 'Remind me') + '</button>') + '</div>').join('') || '<div class="empty-state">No upcoming lives.</div>');
    $('ev-go').onclick = () => { if (S.closeHub) S.closeHub(); S.goLive && S.goLive(); };
    $('ev-new').onclick = async () => {
      const v = await S.ask({ title: 'Schedule a live', fields: [{ id: 't', label: 'Title', required: true, max: 100 }, { id: 'w', label: 'Date & time', type: 'datetime-local', required: true }, { id: 'a', label: 'What is it about? (optional)', type: 'textarea', max: 400 }], ok: 'Schedule' }); if (!v) return;
      const when = new Date(v.w); if (isNaN(when) || when < new Date(Date.now() - 60000)) { say('Choose a time in the future.'); return; }
      const { error: e } = await sb.from('live_events').insert({ host_id: uid(), title: v.t, about: v.a || '', starts_at: when.toISOString() }); say(e ? S.err(e) : 'Live scheduled'); eventsPage(pg);
    };
    pg.querySelectorAll('[data-rs]').forEach(b => b.onclick = async () => { const on = rs.has(b.dataset.rs); const { error: e } = on ? await sb.from('live_event_rsvps').delete().eq('event_id', b.dataset.rs).eq('user_id', uid()) : await sb.from('live_event_rsvps').insert({ event_id: b.dataset.rs, user_id: uid() }); if (e) say(S.err(e)); eventsPage(pg); });
    pg.querySelectorAll('[data-del]').forEach(b => b.onclick = () => confirmBox('Cancel this live?', 'People who set a reminder will no longer see it.', 'Cancel live', async () => { await sb.from('live_events').delete().eq('id', b.dataset.del); eventsPage(pg); }));
  }
  async function eventReminders() {
    if (!S.ok()) return;
    try {
      const soon = new Date(Date.now() + 10 * 60e3).toISOString(), from = new Date(Date.now() - 5 * 60e3).toISOString();
      const [{ data: mine }, { data: rs }] = await Promise.all([sb.from('live_events').select('id,title,starts_at').eq('host_id', uid()).gte('starts_at', from).lte('starts_at', soon), sb.from('live_event_rsvps').select('live_events(id,title,starts_at,host_id)').eq('user_id', uid())]);
      const list = [...(mine || []).map(e => Object.assign({ mine: true }, e)), ...(rs || []).map(r => r.live_events).filter(e => e && e.starts_at >= from && e.starts_at <= soon)];
      list.forEach(e => { const k = 'socio_ev_' + e.id; if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); say((e.mine ? 'Your live “' : 'Live starting soon: “') + e.title + '” ' + (new Date(e.starts_at) <= new Date() ? 'is starting now' : 'starts at ' + new Date(e.starts_at).toLocaleTimeString([], { timeStyle: 'short' }))); });
    } catch (e) { /* table not created yet */ }
  }

  /* =================================================================
     8. SHARE A MINI APP (.socioapp) BY LINK
     ================================================================= */
  S.shareApp = (slug, name) => share(name || 'Socio app', 'Open my Socio app “' + (name || slug) + '” (.socioapp)', location.origin + '/?app=' + encodeURIComponent(slug));
  if (typeof S.openApp === 'function') { const _oa = S.openApp; S.openApp = async function (slug) { const r = await _oa.apply(this, arguments); try { const ov = [...document.querySelectorAll('.sx-overlay')].pop(); const x = ov && ov.querySelector('.sx-close'); if (x && !ov.querySelector('.pf-share-app')) { x.insertAdjacentHTML('beforebegin', '<button class="icon-btn pf-share-app" title="Invite someone to this app" type="button"><i class="fa-solid fa-share-nodes"></i></button>'); ov.querySelector('.pf-share-app').onclick = () => S.shareApp(slug, (ov.querySelector('h3') || {}).textContent); } } catch (e) { } return r; }; }

  /* =================================================================
     BOOT
     ================================================================= */
  function init() {
    try { patchGroupModal(); relabelGroupButtons(); } catch (e) { }
    hookSecurity();
    if (S.registerHub) {
      S.registerHub('look', 'fa-palette', 'Profile & Look', lookPage, 'prefs');
      S.registerHub('music', 'fa-music', 'Music', musicPage, 'prefs');
      S.registerHub('liveev', 'fa-calendar-days', 'Live events', eventsPage, 'prefs');
    }
    showJoinBanner();
    if (!init._authSub && sb && sb.auth) { init._authSub = sb.auth.onAuthStateChange((event, session) => { if (session && session.user) setTimeout(showJoinBanner, 250); }); }
    let a; try { a = localStorage.getItem('socio_app'); } catch (e) { }
    if (a && S.openApp) { try { localStorage.removeItem('socio_app'); } catch (e) { } setTimeout(() => S.openApp(a), 800); }
    eventReminders(); if (!init._t) init._t = setInterval(eventReminders, 60000);
  }
  const _ab = S.afterBoot; S.afterBoot = function () { if (_ab) _ab.apply(this, arguments); try { init(); } catch (e) { console.warn('v12 init', e); } };
  if (S.registerHub) { try { hookSecurity(); } catch (e) { } }
  // If the invite URL was opened while already signed in, don't depend solely on afterBoot timing.
  setTimeout(() => { try { showJoinBanner(); } catch (e) { } }, 1800);
  document.addEventListener('DOMContentLoaded', () => { try { patchGroupModal(); } catch (e) { } });
})();
