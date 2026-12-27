/* =====================================================================
   Socio v16 — loaded after v15. Needs supabase-v16.sql.
   Themes (5 at start, +2 a week, gift keys, new premium themes) · menus · username check · pull-to-refresh
   · links · chat avatar preview · AI suggestions · API providers · contact info · Cast · delayed account deletion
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
  const V = () => (appData.v16 = Object.assign({ notInt: {} }, appData.v16 || {}));
  const V14 = () => (appData.v14 = appData.v14 || {});
  const save = () => { try { saveData(); } catch (e) { } };
  const S = window.Socio || {};
  const LS = { get(k, d) { try { const v = localStorage.getItem('socio.v16.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('socio.v16.' + k, JSON.stringify(v)); } catch (e) { } } };
  const rpcMissing = e => e && /could not find the function|does not exist|schema cache|PGRST202/i.test(e.message || '');
  const needSql = () => say('Run supabase-v16.sql in Supabase first (SQL Editor → Run).');
  const onReady = fn => { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn); else fn(); };
  const activeKey = () => { try { return conversationKey(); } catch (e) { return ''; } };
  const ADMIN_EMAIL = 'mansurnasirhabeeb@gmail.com';
  const avatar = p => { try { return avatarOf(p); } catch (e) { return (p && p.avatar_url) || '/assets/logo.svg'; } };
  const getToken = async () => { try { const { data } = await sb.auth.getSession(); return (data && data.session && data.session.access_token) || ''; } catch (e) { return ''; } };

  /* ====================== 0. DELETE POST that always works + welcome only once per visit ====================== */
  if (hasSb() && !sb.__v16rpc) {
    sb.__v16rpc = true; const _rpc = sb.rpc.bind(sb);
    sb.rpc = async function (fn, args, opts) {
      if (fn === 'soft_delete_post') {
        const r = await _rpc(fn, args, opts); if (!r.error) return r;
        const id = String(args && args.pid);
        const r2 = await _rpc('v16_delete_post', { pid: id }); if (!r2.error && r2.data) return { data: true, error: null };
        const u = await sb.from('posts').update({ deleted_at: new Date().toISOString() }).eq('id', id).eq('user_id', me()).select('id');
        if (!u.error && u.data && u.data.length) return { data: true, error: null };
        return r;
      }
      return _rpc(fn, args, opts);
    };
  }
  try {
    const _sw = startWelcomeLaunch;
    startWelcomeLaunch = function () {
      let seen = false; try { seen = sessionStorage.getItem('socio.welcomed') === '1'; } catch (e) { }
      if (seen) { try { const w = $('welcome-screen'); if (w) w.style.display = 'none'; enterApp(); } catch (e) { } document.documentElement.classList.remove('v14-boot'); return; }
      try { sessionStorage.setItem('socio.welcomed', '1'); } catch (e) { }
      return _sw.apply(this, arguments);
    };
  } catch (e) { }

  /* ====================== 1. PASSWORD CHECK HELPER ====================== */
  const hasPassword = () => { try { const m = currentUser.app_metadata || {}; const list = m.providers || [m.provider]; return list.includes('email'); } catch (e) { return true; } };
  async function verifyPw(pw) {
    try { const r = await sb.rpc('verify_my_password', { pw }); if (!r.error) return r.data; if (!rpcMissing(r.error)) { say(r.error.message); return false; } } catch (e) { }
    try { const { error } = await sb.auth.signInWithPassword({ email: currentUser.email, password: pw }); return !error; } catch (e) { return false; }
  }
  function askPassword(title, note) {
    return new Promise(res => {
      if (!hasPassword()) { res(''); return; }
      const sh = S.sheet(title, '<p class="muted-line">' + esc(note || 'Enter your password to continue.') + '</p><input id="v16-pw" type="password" class="form-control" autocomplete="current-password" placeholder="Your password"><div class="sx-actions"><button class="btn btn-secondary" id="v16-pw-x" type="button">Cancel</button><button class="btn" id="v16-pw-ok" type="button">Continue</button></div>', { cls: 'sx-small' });
      const inp = sh.body.querySelector('#v16-pw'), ok = sh.body.querySelector('#v16-pw-ok'); setTimeout(() => inp.focus(), 60);
      const go = async () => { const pw = inp.value; if (!pw) return; ok.disabled = true; const v = await verifyPw(pw); if (v === true || v === null) { sh.close(); res(pw); } else { say('Wrong password'); ok.disabled = false; inp.select(); } };
      ok.onclick = go; inp.onkeydown = e => { if (e.key === 'Enter') go(); }; sh.body.querySelector('#v16-pw-x').onclick = () => { sh.close(); res(null); };
    });
  }

  /* ====================== 2. SIGN-UP: choose a username, see if it is free ====================== */
  let unameOk = false, unameT = null;
  function unameUI() {
    const inp = $('auth-username'); if (!inp || inp.dataset.v16) return; inp.dataset.v16 = '1';
    const st = document.createElement('small'); st.id = 'v16-uname-state'; (inp.closest('.form-group') || inp.parentNode).appendChild(st);
    const check = async () => {
      const u = inp.value.trim(); unameOk = false;
      if (!u) { st.className = ''; st.textContent = ''; return; }
      if (!/^[a-z0-9_.]{3,30}$/i.test(u)) { st.className = 'bad'; st.textContent = 'Use 3–30 letters, numbers, _ or .'; return; }
      st.className = 'wait'; st.textContent = 'Checking…';
      let free = null;
      try { const r = await sb.rpc('v16_username_available', { u }); if (!r.error) free = !!r.data; } catch (e) { }
      if (free === null) { try { const r = await sb.from('profiles').select('id').ilike('username', u).limit(1); if (!r.error) free = !(r.data && r.data.length); } catch (e) { } }
      if (inp.value.trim() !== u) return;
      if (free === null) { st.className = 'wait'; st.textContent = ''; unameOk = true; }
      else if (free) { st.className = 'ok'; st.textContent = '✓ @' + u + ' is available'; unameOk = true; }
      else { st.className = 'bad'; st.textContent = '✗ @' + u + ' is already taken'; }
    };
    inp.addEventListener('input', () => { unameOk = false; clearTimeout(unameT); unameT = setTimeout(check, 350); });
    const dice = $('auth-gen'); if (dice) dice.addEventListener('click', () => setTimeout(check, 120));
  }
  try {
    const _as = authSubmit;
    authSubmit = function (e) {
      if (typeof authMode !== 'undefined' && authMode === 'signup') {
        const inp = $('auth-username'); const st = $('v16-uname-state');
        if (inp && inp.value.trim() && st && st.classList.contains('bad')) { if (e && e.preventDefault) e.preventDefault(); say('Choose a username that is available.'); return; }
        if (inp && !inp.value.trim()) { if (e && e.preventDefault) e.preventDefault(); say('Choose a username first.'); inp.focus(); return; }
      }
      return _as.apply(this, arguments);
    };
  } catch (e) { }

  /* ====================== 3. MENUS: reels, videos, chat ====================== */
  function listSheet(title, items) {
    const sh = S.sheet(title, '', { cls: 'sx-small sx-menu' }); const list = document.createElement('div'); list.className = 'sx-list';
    items.forEach(it => { const b = document.createElement('button'); b.type = 'button'; b.className = 'sx-item' + (it.cls ? ' ' + it.cls : ''); b.innerHTML = '<i class="fa-solid ' + it.icon + '"></i><span>' + esc(it.label) + '</span>'; b.onclick = () => { sh.close(); it.fn(); }; list.appendChild(b); });
    sh.body.appendChild(list); return sh;
  }
  function hideReel(key) { document.querySelectorAll('.reel-card[data-key="' + key + '"]').forEach(c => c.style.display = 'none'); }
  if (S.openMenu && !S.__v16menu) {
    S.__v16menu = true; const _om = S.openMenu;
    S.openMenu = function (ctx) {
      ctx = ctx || {};
      const other = ctx.userId && ctx.userId !== S.uid();
      if (other && ctx.type === 'reel') {
        const items = [{ icon: 'fa-flag', label: 'Report reel', cls: 'danger', fn: () => S.report(ctx) }, { icon: 'fa-eye-slash', label: 'Not interested', fn: () => { const k = 'n:' + ctx.postId; V().notInt[k] = 1; save(); hideReel(k); say('Got it — you will see fewer reels like this'); } }];
        if (ctx.media && ctx.allowDownload !== false) items.push({ icon: 'fa-download', label: 'Download', fn: () => { const a = document.createElement('a'); a.href = ctx.media; a.download = 'socio-reel'; document.body.appendChild(a); a.click(); a.remove(); } });
        if (ctx.username) items.push({ icon: 'fa-paper-plane', label: 'Message @' + ctx.username, fn: () => { try { messageFriend(ctx.username); } catch (e) { } } });
        return listSheet(ctx.title || 'Reel options', items);
      }
      if (other && ctx.type === 'video') {
        const items = []; if (ctx.media && ctx.allowDownload !== false) items.push({ icon: 'fa-download', label: 'Download', fn: () => { const a = document.createElement('a'); a.href = ctx.media; a.download = 'socio-video'; document.body.appendChild(a); a.click(); a.remove(); } });
        items.push({ icon: 'fa-flag', label: 'Report video', cls: 'danger', fn: () => S.report(ctx) });
        return listSheet(ctx.title || 'Video options', items);
      }
      if (other && ctx.type === 'account' && ctx.username && /^@/.test(ctx.title || '')) {
        const u = ctx.username, id = ctx.userId, B = S.blocks || { block: new Set(), restrict: new Set(), mute: new Set() };
        return listSheet(ctx.title, [
          { icon: 'fa-user-slash', label: B.block.has(id) ? 'Unblock @' + u : 'Block @' + u, fn: () => { if (B.block.has(id)) { S.setRelation(id, 'block', false).then(r => r && say('@' + u + ' unblocked')); return; } confirmBox('Block @' + u + '?', 'They won’t be able to message or call you, and you won’t see their posts.', 'Block', async () => { if (await S.setRelation(id, 'block', true)) say('@' + u + ' blocked'); }); } },
          { icon: 'fa-user-lock', label: B.restrict.has(id) ? 'Remove restriction' : 'Restrict account', fn: async () => { if (await S.setRelation(id, 'restrict', !B.restrict.has(id))) say(B.restrict.has(id) ? '@' + u + ' restricted' : 'Restriction removed'); } },
          { icon: 'fa-volume-xmark', label: B.mute.has(id) ? 'Unmute @' + u : 'Mute @' + u, fn: async () => { if (await S.setRelation(id, 'mute', !B.mute.has(id))) say(B.mute.has(id) ? '@' + u + ' muted' : '@' + u + ' unmuted'); } },
          { icon: 'fa-flag', label: 'Report', cls: 'danger', fn: () => S.report(ctx) },
          { icon: 'fa-ban', label: 'Blocked accounts', fn: () => S.openHub('blocked') }]);
      }
      return _om.apply(this, arguments);
    };
  }
  function applyNotInterested() { Object.keys(V().notInt || {}).forEach(hideReel); }

  /* ====================== 4. THEMES: 5 at the start, +2 every week, gift keys, new premium themes ====================== */
  const TX = window.SOCIO_THEMES || { normal: [], legendary: [] };
  const BASE9 = ['glass', 'dark', 'mono', 'paper', 'ocean', 'forest', 'rainbow', 'aurora', 'sakura'];
  const OLD_ALL = ['glass', 'dark', 'mono', 'paper', 'ocean', 'forest', 'rainbow', 'aurora', 'sakura', 'sunshine', 'pastel', 'gold', 'cyberpunk', 'liquid', 'silver', 'crimson', 'emerald', 'legendary'];
  const NORM_REST = ['sunshine', 'pastel', 'gold', 'cyberpunk', 'liquid', 'silver', 'crimson', 'emerald'].concat(TX.normal.map(t => t.slug));
  const LEG_REST = ['legendary'].concat(TX.legendary.map(t => t.slug));
  const T_ORDER = BASE9.slice(); (function () { let i = 0, j = 0; while (i < NORM_REST.length || j < LEG_REST.length) { const takeLeg = j < LEG_REST.length && (i >= NORM_REST.length || (j + 1) / LEG_REST.length <= (i + 1) / NORM_REST.length); if (takeLeg) T_ORDER.push(LEG_REST[j++]); else T_ORDER.push(NORM_REST[i++]); } })();
  const T_NAME = { glass: 'Glass', dark: 'Dark', mono: 'Black', paper: 'White', ocean: 'Ocean', forest: 'Forest', rainbow: 'Rainbow', aurora: 'Aurora', sakura: 'Sakura', sunshine: 'Sunshine', pastel: 'Pastel', gold: 'Gold', cyberpunk: 'Cyberpunk', liquid: 'Liquid Glass', silver: 'Silver', crimson: 'Crimson Blaze', emerald: 'Emerald Royale', legendary: 'Cobalt Royale' };
  const T_SW = { cyberpunk: 'sw-cyber' };
  const NEWP = { silver: { pa: '#cbd5e1', pb: '#94a3b8', pbg: '#0d1016', ptext: '#0b1220' }, crimson: { pa: '#ef4444', pb: '#fb923c', pbg: '#0c0305' }, emerald: { pa: '#10b981', pb: '#facc15', pbg: '#03100b', ptext: '#022c1d' } };
  const T_LEG = new Set(['legendary']);
  TX.normal.concat(TX.legendary).forEach(t => { T_NAME[t.slug] = t.name; NEWP[t.slug] = { pa: t.pa, pb: t.pb, pbg: t.pbg, ptext: t.ptext, leg: t.leg }; if (t.leg) T_LEG.add(t.slug); });
  const swStyle = s => NEWP[s] ? ' style="background:linear-gradient(135deg,' + NEWP[s].pa + ',' + NEWP[s].pb + ')"' : '';
  const WEEK = 7 * 864e5;
  const TH = { admin: false, created: null, keyed: [] };
  const isAdmin = () => { try { return String(currentUser.email || '').toLowerCase() === ADMIN_EMAIL; } catch (e) { return false; } };
  const unlockedCount = () => { const c = TH.created || (currentUser && Date.parse(currentUser.created_at)) || Date.now(); return Math.min(T_ORDER.length, 9 + 3 * Math.floor(Math.max(0, Date.now() - c) / WEEK)); };
  const owned = slug => { if (TH.admin || isAdmin()) return true; const i = T_ORDER.indexOf(slug); if (i < 0) return false; return i < unlockedCount() || TH.keyed.includes(slug); };
  async function loadThemes() {
    TH.admin = isAdmin(); if (currentUser && currentUser.created_at) TH.created = Date.parse(currentUser.created_at);
    try { const r = await sb.rpc('v16_my_themes'); if (!r.error && r.data) { TH.admin = TH.admin || !!r.data.admin; TH.keyed = r.data.keyed || []; if (r.data.created_at) TH.created = Date.parse(r.data.created_at); } } catch (e) { }
    try { const r17 = await sb.rpc('v17_my_themes'); if (!r17.error && r17.data && Array.isArray(r17.data.keyed)) r17.data.keyed.forEach(k => { if (!TH.keyed.includes(k)) TH.keyed.push(k); }); } catch (e) { }
    renderThemes(); const cur = LS.get('theme', 'glass'); if (!owned(cur)) { applyTheme('glass', true); } else if (T_ORDER.includes(cur)) { applyTheme(cur, true); }
  }
  /* intro + particles for the new premium themes */
  function intro(slug) {
    if (document.body.classList.contains('reduce-motion')) return;
    const c = NEWP[slug] || { pa: '#7dd3fc', pb: '#3b82f6' }; const o = document.createElement('div'); o.id = 'v16-intro'; o.style.setProperty('--pa', c.pa); o.style.setProperty('--pb', c.pb);
    o.innerHTML = '<canvas></canvas><div class="ring"></div><div class="ring r2"></div><div class="ring r3"></div><div class="word">' + esc(T_NAME[slug]) + '</div>'; document.body.appendChild(o);
    const cv = o.querySelector('canvas'); cv.width = innerWidth; cv.height = innerHeight; const x = cv.getContext('2d'); const cx = cv.width / 2, cy = cv.height / 2;
    const P = Array.from({ length: (c.leg ? 320 : 150) }, () => { const a = Math.random() * 6.28, s = Math.random() * 9 + 2; return { x: cx, y: cy, vx: Math.cos(a) * s, vy: Math.sin(a) * s, l: 1, r: Math.random() * 3 + 1, c: Math.random() < .5 ? c.pa : c.pb }; });
    let t = 0; const step = () => { t++; x.clearRect(0, 0, cv.width, cv.height); P.forEach(p => { p.x += p.vx; p.y += p.vy; p.vx *= .985; p.vy *= .985; p.l -= .011; if (p.l > 0) { x.globalAlpha = p.l; x.fillStyle = p.c; x.shadowColor = p.c; x.shadowBlur = 12; x.beginPath(); x.arc(p.x, p.y, p.r, 0, 6.28); x.fill(); } }); if (t < (c.leg ? 160 : 110) && o.isConnected) requestAnimationFrame(step); }; step(); setTimeout(() => o.remove(), c.leg ? 4200 : 3100);
  }
  function premFx(on, c) {
    let cv = $('v16-fx'); if (!cv) { cv = document.createElement('canvas'); cv.id = 'v16-fx'; document.body.prepend(cv); }
    cv._on = on; cv._leg = !!(c && c.leg); if (!on) return; cv._P = null; if (cv._run) return; cv._run = true; const x = cv.getContext('2d'); const size = () => { cv.width = innerWidth; cv.height = innerHeight; }; size(); window.addEventListener('resize', size);
    const mk = () => Array.from({ length: cv._leg ? 130 : 55 }, () => ({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, r: Math.random() * (cv._leg ? 3 : 2) + .4, v: Math.random() * (cv._leg ? .9 : .5) + .12, a: Math.random() * 6.28 }));
    const loop = () => { if (!cv._on) { cv._run = false; x.clearRect(0, 0, cv.width, cv.height); return; } if (!cv._P) cv._P = mk(); const P = cv._P; x.clearRect(0, 0, cv.width, cv.height); const col = getComputedStyle(document.body).getPropertyValue('--pa').trim() || '#fff'; P.forEach(p => { p.y -= p.v; p.a += .03; if (p.y < -5) { p.y = cv.height + 5; p.x = Math.random() * cv.width; } x.globalAlpha = .3 + Math.sin(p.a) * .3; x.fillStyle = col; x.shadowColor = col; x.shadowBlur = 10; x.beginPath(); x.arc(p.x, p.y, p.r, 0, 6.28); x.fill(); }); requestAnimationFrame(loop); }; loop();
  }
  let _stBase = null;
  function applyTheme(slug, silent) {
    const b = document.body; b.classList.remove('v16-prem', 'v17-leg'); document.documentElement.classList.remove('v16-liquid'); ['--pa', '--pb', '--pbg', '--ptext'].forEach(v => b.style.removeProperty(v)); premFx(false);
    LS.set('theme', slug);
    if (slug === 'liquid') { _stBase.call(window, 'dark'); b.setAttribute('data-theme', 'liquid'); document.documentElement.classList.add('v16-liquid'); if (!silent) intro('liquid'); }
    else if (NEWP[slug]) { const c = NEWP[slug]; _stBase.call(window, 'dark'); b.setAttribute('data-theme', slug); b.classList.add('v16-prem'); if (c.leg) b.classList.add('v17-leg'); b.style.setProperty('--pa', c.pa); b.style.setProperty('--pb', c.pb); b.style.setProperty('--pbg', c.pbg); if (c.ptext) b.style.setProperty('--ptext', c.ptext); premFx(true, c); if (!silent) intro(slug); }
    else if (slug === 'legendary') { _stBase.call(window, 'legendary'); }
    else { _stBase.call(window, slug); }
    markTheme(slug);
  }
  function markTheme(slug) { document.querySelectorAll('.theme-choice[data-slug]').forEach(b => b.classList.toggle('selected', b.dataset.slug === slug)); }
  try {
    _stBase = setTheme;
    setTheme = function (slug) { if (!T_ORDER.includes(slug)) return _stBase.apply(this, arguments); if (!owned(slug)) { say('🔒 This theme is locked. It unlocks over time — or add a gift key.'); return; } applyTheme(slug, false); };
  } catch (e) { }
  function daysToNext() { const c = TH.created || Date.now(); const n = Math.ceil((WEEK - ((Date.now() - c) % WEEK)) / 864e5); return Math.max(1, n); }
  function renderThemes() {
    const grid = document.querySelector('.theme-grid'); if (!grid) return;
    const cur = LS.get('theme', 'glass');
    const ownedList = T_ORDER.filter(owned); const showAll = !!window.__v17ThemesAll;
    let shown = ownedList; if (!showAll && ownedList.length > 9) { shown = ownedList.slice().reverse().slice(0, 9); if (!shown.includes(cur) && ownedList.includes(cur)) shown[8] = cur; }
    grid.innerHTML = shown.map(s => '<button class="theme-choice' + (s === cur ? ' selected' : '') + (T_LEG.has(s) ? ' v17-legchoice' : '') + '" data-slug="' + s + '" onclick="setTheme(\'' + s + '\')"><span class="theme-swatch ' + (NEWP[s] ? '' : (T_SW[s] || 'sw-' + s)) + '"' + swStyle(s) + '></span>' + (T_LEG.has(s) ? '✦ ' : '') + esc(T_NAME[s]) + '</button>').join('');
    let tools = $('v16-theme-tools'); if (!tools) { tools = document.createElement('div'); tools.id = 'v16-theme-tools'; grid.parentNode.insertBefore(tools, grid.nextSibling); }
    const full = TH.admin || isAdmin(); const n = ownedList.length;
    tools.innerHTML = '<p class="v16-theme-info">' + (full ? '👑 Admin: all ' + T_ORDER.length + ' themes unlocked.' : n + ' of ' + T_ORDER.length + ' themes unlocked. 3 more unlock in ' + daysToNext() + ' day' + (daysToNext() === 1 ? '' : 's') + '.') + '</p>' + (ownedList.length > 9 ? '<button class="btn btn-secondary" id="v17-all" type="button" style="width:100%;margin:6px 0">' + (showAll ? 'Show fewer' : 'Show all ' + ownedList.length + ' themes') + '</button>' : '') +
      '<div class="v16-redeem"><input id="v16-redeem-in" class="form-control" placeholder="Add a theme gift key (novagift-…)" autocomplete="off"><button class="btn" id="v16-redeem-go" type="button">Add</button></div>' +
      '<details style="margin-top:12px"><summary class="muted-line" style="cursor:pointer">Share or remove my themes</summary><div id="v16-trows"></div></details>';
    const ab = $('v17-all'); if (ab) ab.onclick = () => { window.__v17ThemesAll = !window.__v17ThemesAll; renderThemes(); }; $('v16-redeem-go').onclick = redeem; $('v16-redeem-in').onkeydown = e => { if (e.key === 'Enter') redeem(); };
    $('v16-trows').innerHTML = T_ORDER.filter(owned).map(s => '<div class="v16-trow" data-s="' + s + '"><span class="theme-swatch ' + (NEWP[s] ? '' : (T_SW[s] || 'sw-' + s)) + '"' + swStyle(s) + '></span><strong>' + esc(T_NAME[s]) + '</strong><code class="kbox"></code><button class="btn btn-secondary" data-a="key" type="button">Key</button>' + (TH.keyed.includes(s) ? '<button class="btn danger-btn" data-a="del" type="button">Delete</button>' : '') + '</div>').join('');
    $('v16-trows').querySelectorAll('.v16-trow').forEach(r => {
      const s = r.dataset.s;
      r.querySelector('[data-a=key]').onclick = async () => { const k = await giftKey(s); if (!k) return; r.querySelector('.kbox').textContent = maskKey(k); const b = r.querySelector('[data-a=key]'); b.textContent = 'Share'; b.onclick = () => shareTheme(s, k); };
      const d = r.querySelector('[data-a=del]'); if (d) d.onclick = () => confirmBox('Delete ' + T_NAME[s] + '?', 'The theme is removed from your account. You can add it again with a key.', 'Delete', async () => { const r2 = await sb.rpc(OLD_ALL.includes(s) ? 'v16_theme_remove' : 'v17_theme_remove', { slug: s }); if (r2.error) { say(r2.error.message); return; } TH.keyed = TH.keyed.filter(x => x !== s); if (LS.get('theme', 'glass') === s && !owned(s)) applyTheme('glass', true); renderThemes(); say('Theme deleted'); });
    });
  }
  const maskKey = k => '🔒 ••••••••••';
  async function giftKey(slug) { const r = await sb.rpc(OLD_ALL.includes(slug) ? 'v16_theme_gift_create' : 'v17_theme_gift_create', { slug }); if (r.error) { say(rpcMissing(r.error) ? 'Run supabase-v17.sql first.' : r.error.message); return null; } return r.data; }
  async function redeem() {
    const inp = $('v16-redeem-in'); const k = (inp.value || '').trim(); if (!k) return;
    let r = await sb.rpc('v17_theme_redeem', { k }); if (r.error) { const r16 = await sb.rpc('v16_theme_redeem', { k }); if (!r16.error) r = r16; } if (r.error) { say(rpcMissing(r.error) ? 'Run supabase-v17.sql first.' : r.error.message); return; }
    inp.value = ''; if (!TH.keyed.includes(r.data)) TH.keyed.push(r.data); renderThemes(); say('🎉 ' + (T_NAME[r.data] || r.data) + ' unlocked!');
  }
  async function friendPicker(title, onSend) {
    const names = new Set(); (appData.following || []).forEach(u => names.add(norm(u))); (appData.followers || []).forEach(u => names.add(norm(u))); Object.keys(appData.conversations || {}).forEach(k => { if (!String(k).startsWith('group:')) names.add(norm(k)); }); names.delete(myUser());
    const profs = []; for (const n of names) { try { const p = await profileByUsername(n); if (p && !p.is_bot) profs.push(p); } catch (e) { } }
    const sh = S.sheet(title, '<div id="v16-fp">' + (profs.length ? profs.map(p => '<label class="v14-pick-row"><input type="checkbox" value="' + p.id + '" data-u="' + esc(p.username) + '"><img alt="" src="' + esc(avatar(p)) + '"><span><strong>' + esc(p.name || p.username) + '</strong><br><small class="muted-line">@' + esc(p.username) + '</small></span></label>').join('') : '<div class="empty-state">Follow or befriend someone first.</div>') + '</div><div class="sx-actions"><button class="btn" id="v16-fp-ok" type="button">Send</button></div>', { cls: 'sx-small' });
    sh.body.querySelector('#v16-fp-ok').onclick = async () => { const picked = [...sh.body.querySelectorAll('input:checked')]; if (!picked.length) { say('Pick at least one friend'); return; } sh.close(); await onSend(picked.map(c => ({ id: c.value, username: c.dataset.u }))); };
  }
  async function sendDM(id, body, uname) { const r = await sb.from('messages').insert({ sender_id: me(), recipient_id: id, kind: 'text', body }); if (r.error) { say(/private_account/.test(r.error.message || '') ? '@' + uname + ' has a private account.' : r.error.message); return false; } return true; }
  function shareTheme(slug, key) {
    friendPicker('Send ' + T_NAME[slug] + ' to…', async list => { let ok = 0; for (const p of list) { if (await sendDM(p.id, '🎁 NOVAGIFT|' + slug + '|' + key, p.username)) ok++; } say(ok ? 'Gift sent to ' + ok + ' friend' + (ok === 1 ? '' : 's') : 'Could not send'); });
  }
  /* gift cards inside chat */
  const GIFT = /🎁 NOVAGIFT\|([a-z0-9]+)\|(novagift-[a-z0-9]+)/;
  function paintGifts() {
    document.querySelectorAll('#dm-messages-container .msg-bubble:not([data-v16g])').forEach(b => {
      const m = GIFT.exec(b.textContent || ''); if (!m) return; b.dataset.v16g = '1'; const slug = m[1], key = m[2], mine = b.classList.contains('sent') || !!b.closest('.msg-row.sent,.msg-row.me');
      b.innerHTML = '<div class="v16-gift"><b>🎁 Theme gift — ' + esc(T_NAME[slug] || slug) + '</b><code class="v17-hidekey">🔒 ••••••••••</code>' + (mine ? '<small>You sent this theme</small>' : '<button type="button">Add theme</button>') + '</div>';
      const btn = b.querySelector('button'); if (btn) btn.onclick = async () => { btn.disabled = true; let r = await sb.rpc('v17_theme_redeem', { k: key }); if (r.error) { const r16 = await sb.rpc('v16_theme_redeem', { k: key }); if (!r16.error) r = r16; } if (r.error) { say(r.error.message); btn.disabled = false; return; } if (!TH.keyed.includes(r.data)) TH.keyed.push(r.data); renderThemes(); btn.textContent = 'Added ✓'; say('🎉 ' + (T_NAME[r.data] || r.data) + ' unlocked!'); };
    });
    const w = document.createTreeWalker($('dm-list') || document.body, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { if (n.nodeValue && n.nodeValue.includes('NOVAGIFT|')) n.nodeValue = '🎁 Theme gift'; }
  }

  /* ====================== 5. STORY: profile preview + tap to open the profile ====================== */
  try {
    const _os = openStories;
    openStories = function (list, idx, owner) {
      const r = _os.apply(this, arguments);
      try {
        const v = $('story-viewer'), inner = v && v.querySelector('.story-viewer-inner'); if (!inner) return r;
        const old = $('v16-story-head'); if (old) old.remove();
        const o = owner || {}; const un = norm(o.username || (o.mine ? myUser() : '')) || myUser(); const av = o.avatar || (appData.profile && appData.profile.avatar) || '/assets/logo.svg';
        const h = document.createElement('button'); h.id = 'v16-story-head'; h.type = 'button';
        h.innerHTML = '<img alt="" src="' + esc(av) + '"><span><strong>@' + esc(un) + '</strong><small>' + (o.mine || un === myUser() ? 'Your story · seen by followers &amp; friends' : 'Tap to open profile') + '</small></span>';
        h.onclick = e => { e.stopPropagation(); try { closeStory(); } catch (x) { } try { openProfile(un); } catch (x) { } };
        inner.appendChild(h);
      } catch (e) { }
      return r;
    };
  } catch (e) { }

  /* ====================== 6. LINKS IN MESSAGES ask first ====================== */
  const URL_RE = /(https?:\/\/[^\s<>"']+)/g;
  function linkify() {
    document.querySelectorAll('#dm-messages-container .msg-bubble:not([data-v16l])').forEach(b => {
      b.dataset.v16l = '1'; const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT, { acceptNode: n => (n.parentElement && n.parentElement.closest('a,button,audio,video,code')) ? NodeFilter.FILTER_REJECT : (URL_RE.test(n.nodeValue) ? (URL_RE.lastIndex = 0, NodeFilter.FILTER_ACCEPT) : NodeFilter.FILTER_REJECT) }); const nodes = []; let n; while ((n = w.nextNode())) nodes.push(n);
      nodes.forEach(t => { const frag = document.createDocumentFragment(); let last = 0; t.nodeValue.replace(URL_RE, (m, u, i) => { frag.appendChild(document.createTextNode(t.nodeValue.slice(last, i))); const a = document.createElement('a'); a.className = 'v16-link'; a.href = u; a.textContent = u; frag.appendChild(a); last = i + m.length; return m; }); frag.appendChild(document.createTextNode(t.nodeValue.slice(last))); t.replaceWith(frag); });
    });
  }
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('#dm-messages-container a.v16-link'); if (!a) return; e.preventDefault(); e.stopPropagation();
    const url = a.href; const sh = S.sheet('Open this link?', '<p class="muted-line" style="word-break:break-all">' + esc(url) + '</p><div class="sx-actions"><button class="btn btn-secondary" id="v16-lk-x" type="button">Cancel</button><button class="btn" id="v16-lk-ok" type="button">Open</button></div>', { cls: 'sx-small' });
    sh.body.querySelector('#v16-lk-x').onclick = () => sh.close(); sh.body.querySelector('#v16-lk-ok').onclick = () => { sh.close(); window.open(url, '_blank', 'noopener,noreferrer'); };
  }, true);

  /* ====================== 7. CHAT AVATAR → small preview, not the full profile ====================== */
  document.addEventListener('click', async e => {
    const t = e.target.closest && e.target.closest('#dm-messages-container .msg-avatar, #dm-active-avatar'); if (!t) return;
    e.stopPropagation(); e.preventDefault();
    const key = norm(activeKey()); if (!key || key.startsWith('group:')) return; let p = null; try { p = await profileByUsername(key); } catch (x) { }
    const name = (p && (p.name || p.username)) || key;
    const sh = S.sheet('', '<div class="v16-mini"><img alt="" src="' + esc(p ? avatar(p) : '/assets/logo.svg') + '"><h3>' + esc(name) + '</h3><small>@' + esc(key) + '</small>' + (p && p.bio ? '<p>' + esc(p.bio) + '</p>' : '') + '</div><div class="sx-actions"><button class="btn btn-secondary" id="v16-mp-x" type="button">Close</button><button class="btn" id="v16-mp-go" type="button">View profile</button></div>', { cls: 'sx-small' });
    sh.body.querySelector('#v16-mp-x').onclick = () => sh.close(); sh.body.querySelector('#v16-mp-go').onclick = () => { sh.close(); try { openProfile(key); } catch (x) { } };
  }, true);

  /* ====================== 8. AI SUGGESTIONS (uses your API key) ====================== */
  let sugFor = '';
  async function suggest(force) {
    const key = activeKey(); let box = $('v16-suggest');
    const bar = document.querySelector('.dm-input-bar'); if (!bar) return;
    if (!box) { box = document.createElement('div'); box.id = 'v16-suggest'; bar.parentNode.insertBefore(box, bar); }
    if (!key || !(appData.chatAI && appData.chatAI[key])) { box.innerHTML = ''; sugFor = ''; return; }
    const msgs = ((appData.conversations || {})[key] || []).filter(m => m.type === 'text' && m.text); const last = msgs[msgs.length - 1];
    if (!last || last.from === 'me') { box.innerHTML = ''; return; }
    const sig = key + ':' + last.id; if (!force && sig === sugFor) return; sugFor = sig;
    box.innerHTML = '<span class="note">AI is thinking…</span>';
    try {
      const r = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await getToken() }, body: JSON.stringify({ mode: 'suggest', messages: msgs.slice(-6).map(m => ({ role: m.from === 'me' ? 'model' : 'user', text: String(m.text).slice(0, 600) })) }) });
      const j = await r.json().catch(() => ({})); if (activeKey() !== key) return;
      if (!r.ok) { box.innerHTML = '<span class="note">AI error: ' + esc((j.error || 'failed').slice(0, 110)) + ' — check Settings → API.</span>'; return; }
      const opts = String(j.reply || '').split('\n').map(s => s.replace(/^[\s\-•*\d.)]+/, '').replace(/^["“]|["”]$/g, '').trim()).filter(Boolean).slice(0, 3);
      box.innerHTML = ''; opts.forEach(t => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => { const i = $('dm-input'); if (i) { i.value = t; i.focus(); i.dispatchEvent(new Event('input', { bubbles: true })); } box.innerHTML = ''; }; box.appendChild(b); });
    } catch (e) { box.innerHTML = '<span class="note">AI could not be reached.</span>'; }
  }
  try { const _rm = restoreMessages; restoreMessages = function () { const r = _rm.apply(this, arguments); clearTimeout(suggest.t); suggest.t = setTimeout(() => suggest(false), 500); return r; }; } catch (e) { }
  try { const _tc = toggleChatAI; toggleChatAI = function () { const r = _tc.apply(this, arguments); setTimeout(() => suggest(true), 150); return r; }; } catch (e) { }

  /* ====================== 9. PULL TO REFRESH (soft refresh, no welcome page) ====================== */
  (function () {
    let sy = 0, dy = 0, pulling = false, busy = false; let ind = null;
    const mk = () => { if (!ind) { ind = document.createElement('div'); ind.id = 'v16-ptr'; ind.innerHTML = '<i class="fa-solid fa-arrow-down"></i><span>Pull to refresh</span>'; document.body.appendChild(ind); } return ind; };
    const blocked = t => t.closest && t.closest('#dm-messages-container,#reels-container,#story-viewer,.sx-overlay,.modal-overlay.active,textarea,input,select,#v16-cast,.st-root,#studio-root,.v14-stk-tray,#welcome-screen,.auth-screen');
    document.addEventListener('touchstart', e => { if (busy || e.touches.length !== 1 || blocked(e.target)) return; const se = document.scrollingElement || document.documentElement; if (se.scrollTop > 2) return; const mc = document.querySelector('.main-content'); if (mc && mc.scrollTop > 2) return; const v = document.querySelector('.view-pane.active'); if (v && v.scrollTop > 2) return; sy = e.touches[0].clientY; dy = 0; pulling = true; }, { passive: true });
    document.addEventListener('touchmove', e => { if (!pulling) return; dy = e.touches[0].clientY - sy; if (dy <= 8) return; const i = mk(); i.style.transition = 'none'; i.classList.add('show'); i.style.transform = 'translate(-50%,' + (Math.min(dy * .8, 64) - 60) + 'px)'; i.querySelector('span').textContent = dy > 75 ? 'Release to refresh' : 'Pull to refresh'; i.querySelector('i').style.transform = dy > 75 ? 'rotate(180deg)' : ''; }, { passive: true });
    document.addEventListener('touchend', () => { if (!pulling) return; pulling = false; const i = mk(); i.style.transition = ''; if (dy > 75) refresh(); else { i.classList.remove('show'); i.style.transform = ''; } dy = 0; }, { passive: true });
    async function refresh() {
      if (busy) return; busy = true; const i = mk(); i.classList.add('show', 'spin'); i.style.transform = 'translate(-50%, 6px)'; i.innerHTML = '<i class="fa-solid fa-rotate"></i><span>Refreshing…</span>'; const t0 = Date.now();
      const jobs = []; const run = f => { try { if (typeof f === 'function') jobs.push(Promise.resolve(f()).catch(() => { })); } catch (e) { } };
      run(window.loadNetworkFeed); run(window.loadMessages); run(window.loadGroups); run(window.loadStories); run(window.renderReels); run(window.loadFR16);
      await Promise.allSettled(jobs); await new Promise(r => setTimeout(r, Math.max(0, 800 - (Date.now() - t0))));
      i.classList.remove('spin'); i.innerHTML = '<i class="fa-solid fa-circle-check"></i><span>Updated</span>'; setTimeout(() => { i.classList.remove('show'); i.style.transform = ''; busy = false; }, 700);
    }
    window.Socio16 = Object.assign(window.Socio16 || {}, { refresh });
  })();

  /* ====================== 10. API CARD: any provider, key locked behind your password ====================== */
  const GET_KEY = { gemini: 'https://aistudio.google.com/apikey', openai: 'https://platform.openai.com/api-keys', anthropic: 'https://console.anthropic.com/settings/keys', xai: 'https://console.x.ai', groq: 'https://console.groq.com/keys', openrouter: 'https://openrouter.ai/keys', together: 'https://api.together.ai/settings/api-keys', deepseek: 'https://platform.deepseek.com/api_keys', mistral: 'https://console.mistral.ai/api-keys' };
  function wireApi() {
    const card = $('v16-api-card'); if (!card) return; const inp = $('v16-api-key'); if (!inp) return;
    const st = $('v16-api-status'), prov = $('v16-api-prov'), extra = $('v16-api-extra'), model = $('v16-api-model'), base = $('v16-api-base');
    const show = t => { st.textContent = t; };
    const has = () => !!String(V14().apiKey || '').trim();
    const paint = () => {
      const k = V14(); prov.value = k.apiProvider || 'auto'; model.value = k.apiModel || ''; base.value = k.apiBase || '';
      extra.style.display = (prov.value !== 'auto') ? '' : 'none'; base.style.display = prov.value === 'custom' ? '' : 'none';
      const locked = has() && !inp.dataset.unlocked;
      inp.type = locked ? 'password' : 'text'; inp.value = locked ? '••••••••••••••••' : (inp.dataset.unlocked ? (k.apiKey || '') : ''); inp.disabled = locked; prov.disabled = locked; model.disabled = locked; base.disabled = locked;
      $('v16-api-save').style.display = locked ? 'none' : ''; $('v16-api-show').style.display = locked ? '' : 'none'; $('v16-api-clear').style.display = has() ? '' : 'none';
      show(has() ? (locked ? '🔒 Your key is saved and hidden. Enter your password to view or change it.' : '🔓 Unlocked — edit and press Save.') : 'No key saved — Socio uses its shared key (if the owner set one).');
    };
    if (!card.dataset.v16) {
      card.dataset.v16 = '1';
      prov.onchange = () => { extra.style.display = prov.value !== 'auto' ? '' : 'none'; base.style.display = prov.value === 'custom' ? '' : 'none'; };
      $('v16-api-get').onclick = () => window.open(GET_KEY[prov.value] || GET_KEY.gemini, '_blank', 'noopener');
      $('v16-api-show').onclick = async () => { const pw = await askPassword('Unlock your API key', 'Enter your password to view or change the saved key.'); if (pw === null) return; inp.dataset.unlocked = '1'; paint(); };
      $('v16-api-clear').onclick = async () => { const pw = await askPassword('Remove API key', 'Enter your password to remove the saved key.'); if (pw === null) return; const k = V14(); k.apiKey = ''; k.apiModel = ''; k.apiBase = ''; k.apiProvider = 'auto'; save(); delete inp.dataset.unlocked; paint(); say('API key removed'); };
      $('v16-api-save').onclick = () => {
        const v = inp.value.trim(); if (!v || v.length < 12) { show('That key looks too short.'); return; } if (prov.value === 'custom' && !/^https:\/\//i.test(base.value.trim())) { show('Custom needs an https:// address and a model name.'); return; }
        const k = V14(); k.apiKey = v; k.apiProvider = prov.value; k.apiModel = model.value.trim(); k.apiBase = base.value.trim(); save(); delete inp.dataset.unlocked; paint(); say('API key saved');
      };
      $('v16-api-test').onclick = async () => {
        const typed = inp.dataset.unlocked || !has() ? inp.value.trim() : String(V14().apiKey || ''); if (!typed) { show('Paste a key first.'); return; } show('Testing…');
        const k = V14(); const old = { a: k.apiKey, p: k.apiProvider, m: k.apiModel, b: k.apiBase }; k.apiKey = typed; k.apiProvider = prov.value; k.apiModel = model.value.trim(); k.apiBase = base.value.trim();
        try { const r = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await getToken() }, body: JSON.stringify({ mode: 'autoreply', messages: [{ role: 'user', text: 'Say hi in 3 words.' }] }) }); const j = await r.json().catch(() => ({})); show(r.ok ? '✅ Key works: ' + String(j.reply || '').slice(0, 60) : '❌ ' + (j.error || 'The key was rejected.')); }
        catch (e) { show('❌ Could not reach the server.'); }
        k.apiKey = old.a; k.apiProvider = old.p; k.apiModel = old.m; k.apiBase = old.b;
      };
    }
    paint();
  }

  /* ====================== 11. CONTACT INFO (settings + shown on profiles) ====================== */
  async function wireContact() {
    const card = $('v16-contact-card'); if (!card || !hasSb() || !me()) return;
    if (!card.dataset.v16) {
      card.dataset.v16 = '1';
      try { const { data } = await sb.from('profiles').select('*').eq('id', me()).maybeSingle(); if (data) { $('v16-show-email').checked = !!data.public_email; $('v16-phone').value = data.public_phone || ''; $('v16-show-phone').checked = !!data.public_phone; } } catch (e) { }
      $('v16-contact-save').onclick = async () => {
        const ph = $('v16-phone').value.trim(); const r = await sb.rpc('v16_set_contact', { show_email: $('v16-show-email').checked, phone: ph, show_phone: $('v16-show-phone').checked && !!ph });
        if (r.error) { say(rpcMissing(r.error) ? 'Run supabase-v17.sql first.' : r.error.message); return; } say('Contact info saved'); delete contactCache[me()];
      };
    }
  }
  const contactCache = {}; let viewing = '';
  try { const _op = openProfile; openProfile = function (u) { viewing = norm(u); return _op.apply(this, arguments); }; } catch (e) { }
  async function paintContact() {
    for (const [paneId, own] of [['view-profile', true], ['view-userprofile', false]]) {
      const pane = $(paneId); if (!pane || !pane.classList.contains('active')) continue; const card = pane.querySelector('.card'); if (!card) continue;
      let id = own ? me() : null; if (!own) { if (!viewing) continue; try { const p = await profileByUsername(viewing); id = p && p.id; } catch (e) { } }
      if (!id) continue; if (card.dataset.v16c === id && card.querySelector('.v16-contact')) continue;
      let d = contactCache[id]; if (!d) { try { const r = await sb.from('profiles').select('*').eq('id', id).maybeSingle(); d = contactCache[id] = r.data || {}; } catch (e) { d = {}; } }
      card.dataset.v16c = id; card.querySelectorAll('.v16-contact').forEach(n => n.remove());
      const joined = d.created_at || (own && currentUser && currentUser.created_at); const rows = [];
      if (d.public_email) rows.push('<div><i class="fa-solid fa-envelope"></i><strong>' + esc(d.public_email) + '</strong></div>');
      if (d.public_phone) rows.push('<div><i class="fa-solid fa-phone"></i><strong>' + esc(d.public_phone) + '</strong></div>');
      if (joined) rows.push('<div><i class="fa-solid fa-calendar-days"></i>Joined <strong>' + esc(new Date(joined).toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' })) + '</strong></div>');
      if (rows.length) { const w = document.createElement('div'); w.className = 'v16-contact'; w.innerHTML = rows.join(''); card.appendChild(w); }
    }
  }
  /* the old profile code sometimes drew the extras twice — keep only the newest block */
  function dedupe() { ['view-profile', 'view-userprofile'].forEach(id => { const pane = $(id); if (!pane) return; const ex = pane.querySelectorAll('.pf-extra'); for (let i = 0; i < ex.length - 1; i++) ex[i].remove(); }); }

  /* ====================== 12. CAST (read-only sharing) ====================== */
  const mask = k => String(k).slice(0, 9) + '…';
  async function castCreate() {
    const ok = await new Promise(res => confirmBox('Create a Cast key?', 'Anyone with this key can READ your profile, posts and messages (including what other people wrote to you). They cannot send, post or comment. You can delete the key any time.', 'Continue', () => res(true)));
    if (!ok) return;
    const pw = await askPassword('Confirm it’s you', 'Enter your password to create a Cast key.'); if (pw === null) return;
    const r = await sb.rpc('v16_cast_create', { pw }); if (r.error) { say(rpcMissing(r.error) ? 'Run supabase-v17.sql first.' : r.error.message); return; }
    castKeySheet(r.data); castMine();
  }
  function castKeySheet(key) {
    const sh = S.sheet('Your Cast key', '<div class="v16-key">' + esc(key) + '</div><p class="muted-line">Send it only to someone you trust. Deleting the key removes everyone who joined with it.</p><div class="sx-actions"><button class="btn btn-secondary" id="v16-ck-copy" type="button">Copy</button><button class="btn" id="v16-ck-share" type="button">Send to a friend</button></div>', { cls: 'sx-small' });
    sh.body.querySelector('#v16-ck-copy').onclick = () => { try { navigator.clipboard.writeText(key); say('Key copied'); } catch (e) { say('Copy failed'); } };
    sh.body.querySelector('#v16-ck-share').onclick = () => { sh.close(); friendPicker('Send Cast key to…', async list => { let n = 0; for (const p of list) if (await sendDM(p.id, '📡 Cast key: ' + key + '\nSettings → Account → Cast → Enter a Cast key', p.username)) n++; say(n ? 'Key sent' : 'Could not send'); }); };
  }
  async function castMine() {
    const box = $('v16-cast-mine'), list = $('v16-cast-list'); if (!box || !hasSb() || !me()) return;
    let mine = null; try { const r = await sb.rpc('v16_cast_mine'); if (!r.error) mine = r.data; } catch (e) { }
    if (mine && mine.code) {
      const v = mine.viewers || [];
      box.innerHTML = '<div class="v16-key">' + esc(mask(mine.code)) + ' <small class="muted-line">(created ' + esc(new Date(mine.created_at).toLocaleDateString()) + ')</small></div><div class="v14-btnrow"><button class="btn btn-secondary" id="v16-ck-show" type="button">Share key</button><button class="btn danger-btn" id="v16-ck-del" type="button">Delete key</button></div>';
      $('v16-ck-show').onclick = async () => { const pw = await askPassword('Show Cast key', 'Enter your password to see the key.'); if (pw === null) return; castKeySheet(mine.code); };
      $('v16-ck-del').onclick = () => confirmBox('Delete the Cast key?', 'Everyone using it loses access immediately.', 'Delete key', async () => { const r = await sb.rpc('v16_cast_delete'); if (r.error) { say(r.error.message); return; } say('Cast key deleted — all viewers removed'); castMine(); });
    } else box.innerHTML = '';
    let sess = []; try { const r = await sb.rpc('v16_cast_sessions'); if (!r.error) sess = r.data || []; } catch (e) { }
    let html = '';
    if (mine && mine.code) html += '<h4 style="margin:10px 0 4px">People watching my account</h4>' + ((mine.viewers || []).length ? mine.viewers.map(p => '<div class="v16-cast-row" data-prof="' + esc(p.username || '') + '"><img alt="" src="' + esc(p.avatar_url || '/assets/logo.svg') + '"><div><strong>' + esc(p.name || p.username || 'User') + '</strong><small>@' + esc(p.username || '') + ' · joined ' + esc(new Date(p.joined_at).toLocaleDateString()) + '</small></div></div>').join('') : '<p class="muted-line">Nobody yet.</p>');
    html += '<h4 style="margin:14px 0 4px">Accounts I am casting</h4>' + (sess.length ? sess.map(p => '<div class="v16-cast-row" data-cast="' + p.owner_id + '" data-name="' + esc(p.username || '') + '" data-av="' + esc(p.avatar_url || '') + '"><img alt="" src="' + esc(p.avatar_url || '/assets/logo.svg') + '"><div><strong>' + esc(p.name || p.username || 'User') + '</strong><small>@' + esc(p.username || '') + ' · tap to open</small></div></div>').join('') : '<p class="muted-line">None. Use “Enter a Cast key”.</p>');
    list.innerHTML = html;
    list.querySelectorAll('[data-cast]').forEach(r => r.onclick = () => castView(r.dataset.cast, r.dataset.name, r.dataset.av));
    list.querySelectorAll('[data-prof]').forEach(r => r.onclick = () => { if (r.dataset.prof) try { openProfile(r.dataset.prof); } catch (e) { } });
  }
  function castEnter() {
    const sh = S.sheet('Enter a Cast key', '<input id="v16-cin" class="form-control" placeholder="CAST-XXXXXXXX-XXXXXXXX-XXXXXXXX" autocomplete="off"><p class="muted-line" style="margin-top:6px">You will see a read-only copy of that account. You cannot send, post or comment.</p><div class="sx-actions"><button class="btn" id="v16-cin-go" type="button">Open</button></div>', { cls: 'sx-small' });
    const go = async () => { const c = sh.body.querySelector('#v16-cin').value.trim(); if (!c) return; const r = await sb.rpc('v16_cast_join', { c }); if (r.error) { say(rpcMissing(r.error) ? 'Run supabase-v17.sql first.' : r.error.message); return; } sh.close(); await castMine(); castView(r.data.owner_id); };
    sh.body.querySelector('#v16-cin-go').onclick = go; sh.body.querySelector('#v16-cin').onkeydown = e => { if (e.key === 'Enter') go(); };
  }
  async function castView(owner, uname, av) {
    const old = $('v16-cast'); if (old) old.remove();
    const root = document.createElement('div'); root.id = 'v16-cast'; document.body.appendChild(root); document.body.style.overflow = 'hidden';
    root.innerHTML = '<div class="cast-top"><img alt="" src="' + esc(av || '/assets/logo.svg') + '"><div><small>CAST · READ-ONLY</small><strong id="cast-name">' + esc(uname ? '@' + uname : 'Loading…') + '</strong></div><button class="cast-x" type="button" id="cast-close"><i class="fa-solid fa-xmark"></i> Close</button></div><div class="cast-note">You are watching another account. You can’t send messages, post or comment.</div><div class="cast-tabs"></div><div class="cast-body"></div>';
    const close = () => { root.remove(); document.body.style.overflow = ''; }; root.querySelector('#cast-close').onclick = close;
    const body = root.querySelector('.cast-body'), tabs = root.querySelector('.cast-tabs'); let prof = null;
    const fail = e => { body.innerHTML = '<div class="empty-state" style="padding:30px;text-align:center">' + esc(rpcMissing(e) ? 'Run supabase-v17.sql first.' : (e.message || 'This Cast was closed by its owner.')) + '</div>'; };
    const rp = async (fn, args) => { const r = await sb.rpc(fn, args); if (r.error) { fail(r.error); throw r.error; } return r.data; };
    const person = p => '<div class="crow" data-u="' + esc(p.username || '') + '"><img alt="" src="' + esc(p.avatar_url || '/assets/logo.svg') + '"><div><strong>' + esc(p.name || p.username || 'User') + '</strong><small>@' + esc(p.username || '') + '</small></div></div>';
    const T = {
      async profile() { prof = prof || await rp('v16_cast_profile', { owner }); $('cast-name').textContent = '@' + (prof.username || ''); root.querySelector('.cast-top img').src = prof.avatar_url || '/assets/logo.svg'; body.innerHTML = '<div style="text-align:center;padding:20px 0"><img alt="" src="' + esc(prof.avatar_url || '/assets/logo.svg') + '" style="width:96px;height:96px;border-radius:50%;object-fit:cover"><h2>' + esc(prof.name || prof.username || '') + '</h2><p style="color:#a8b3cf">@' + esc(prof.username || '') + '</p><p>' + esc(prof.bio || '') + '</p></div>'; },
      async posts() { const d = await rp('v16_cast_posts', { owner }); body.innerHTML = d.length ? '<div class="cgrid">' + d.map(p => p.media_type === 'video' ? '<video src="' + esc(p.media_url) + '" muted playsinline controls preload="metadata"></video>' : '<img alt="" loading="lazy" src="' + esc(p.media_url) + '">').join('') + '</div>' : '<div class="empty-state" style="padding:30px;text-align:center">No posts.</div>'; },
      async people() { const d = await rp('v16_cast_people', { owner }); const f = k => d.filter(x => x.kind === k).map(person).join('') || '<p style="color:#a8b3cf">None</p>'; body.innerHTML = '<h4>Followers</h4>' + f('follower') + '<h4 style="margin-top:14px">Following</h4>' + f('following'); },
      async chats() {
        const d = await rp('v16_cast_chats', { owner }); body.innerHTML = d.length ? d.map(c => '<div class="crow" data-peer="' + c.peer_id + '" data-n="' + esc(c.username || '') + '"><img alt="" src="' + esc(c.avatar_url || '/assets/logo.svg') + '"><div><strong>' + esc(c.name || c.username || 'User') + '</strong><small>' + esc(c.kind === 'text' ? c.last : '📎 ' + c.kind) + '</small></div></div>').join('') : '<div class="empty-state" style="padding:30px;text-align:center">No messages.</div>';
        body.querySelectorAll('[data-peer]').forEach(r => r.onclick = () => thread(r.dataset.peer, r.dataset.n));
      }
    };
    async function thread(peer, n) {
      const m = await rp('v16_cast_thread', { owner, peer });
      body.innerHTML = '<button class="cast-x" style="background:rgba(255,255,255,.14);margin-bottom:8px" id="cast-back" type="button"><i class="fa-solid fa-arrow-left"></i> ' + esc(n ? '@' + n : 'Back') + '</button>' + (m.map(x => '<div class="cmsg ' + (x.mine ? 'mine' : '') + '">' + (x.kind === 'text' ? esc(x.body) : (/^image\//.test(x.file_mime || '') ? '<img alt="" src="' + esc(x.file_url) + '">' : /^video\//.test(x.file_mime || '') ? '<video src="' + esc(x.file_url) + '" controls playsinline></video>' : /^audio\//.test(x.file_mime || '') ? '<audio src="' + esc(x.file_url) + '" controls></audio>' : '📎 ' + esc(x.file_name || 'file'))) + '<small>' + esc(new Date(x.at).toLocaleString()) + '</small></div>').join('') || '<p>No messages.</p>');
      $('cast-back').onclick = () => T.chats(); body.scrollTop = body.scrollHeight;
    }
    [['profile', 'Profile'], ['posts', 'Posts'], ['chats', 'Messages'], ['people', 'People']].forEach(([k, l], i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = l; if (!i) b.className = 'on'; b.onclick = async () => { tabs.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); body.innerHTML = '<p style="text-align:center;padding:30px;color:#a8b3cf">Loading…</p>'; try { await T[k](); } catch (e) { } }; tabs.appendChild(b); });
    body.addEventListener('click', e => { const r = e.target.closest('[data-u]'); if (r && r.dataset.u) { /* read-only: no navigation out of the cast */ } });
    try { await T.profile(); } catch (e) { }
  }
  function wireCast() {
    const c = $('v16-cast-card'); if (!c) return; if (!c.dataset.v16) { c.dataset.v16 = '1'; $('v16-cast-new').onclick = castCreate; $('v16-cast-open').onclick = castEnter; }
    castMine();
  }

  /* ====================== 13. DELETE ACCOUNT happens after 24 hours (cancel / pause) ====================== */
  function hookDelete() {
    const b = $('ac-del'); if (!b || b.dataset.v16) return; const nb = b.cloneNode(true); nb.dataset.v16 = '1'; b.replaceWith(nb);
    const p = nb.closest('.hub-card'); if (p) { const t = p.querySelector('p'); if (t) t.textContent = 'Your account is deleted 24 hours after you confirm. Log in again before then to cancel — or choose Deactivate instead to pause it.'; }
    nb.onclick = async () => {
      const v = await S.ask({ title: 'Delete account', text: 'Type <strong>DELETE</strong> to confirm. Everything you own on Socio will be erased <strong>24 hours</strong> from now unless you cancel.', fields: [{ id: 'c', label: 'Confirmation', required: true }], ok: 'Continue', danger: true });
      if (!v || v.c !== 'DELETE') { if (v) say('Confirmation didn’t match.'); return; }
      const pw = await askPassword('Confirm it’s you', 'Enter your password to schedule the deletion.'); if (pw === null) return;
      const r = await sb.rpc('v16_request_deletion'); if (r.error) { say(rpcMissing(r.error) ? 'Run supabase-v17.sql first.' : r.error.message); return; }
      try { sessionStorage.removeItem('socio.welcomed'); } catch (e) { } alert('Your account will be deleted on ' + new Date(r.data).toLocaleString() + '.\nLog in before then and choose “Cancel deletion” to keep it.');
      try { await sb.auth.signOut(); } catch (e) { } location.href = '/';
    };
  }
  async function deletionCheck() {
    if (!hasSb() || !me()) return; let t = null; try { const r = await sb.rpc('v16_deletion_status'); if (!r.error) t = r.data; } catch (e) { } if (!t) return;
    const sh = S.sheet('Your account is scheduled for deletion', '<p>It will be permanently deleted on <strong>' + esc(new Date(t).toLocaleString()) + '</strong>.</p><div class="sx-actions" style="flex-direction:column;align-items:stretch"><button class="btn" id="v16-dl-cancel" type="button">Cancel deletion — keep my account</button><button class="btn btn-secondary" id="v16-dl-pause" type="button">Pause: deactivate instead</button><button class="btn btn-secondary" id="v16-dl-keep" type="button">Keep it scheduled</button></div>', { cls: 'sx-small' });
    sh.body.querySelector('#v16-dl-cancel').onclick = async () => { const r = await sb.rpc('v16_cancel_deletion'); if (r.error) { say(r.error.message); return; } sh.close(); say('Deletion cancelled — welcome back!'); };
    sh.body.querySelector('#v16-dl-pause').onclick = async () => { await sb.rpc('v16_cancel_deletion'); const r = await sb.rpc('deactivate_my_account'); if (r.error) { say(r.error.message); return; } try { await sb.auth.signOut(); } catch (e) { } location.href = '/'; };
    sh.body.querySelector('#v16-dl-keep').onclick = () => sh.close();
  }

  /* ====================== INIT ====================== */
  function wireSettings() { try { wireApi(); wireContact(); wireCast(); renderThemes(); } catch (e) { console.warn('v16 settings', e); } }
  window.__v17Paint = function () { try { paintGifts(); } catch (e) { } };
  function tick() { try { unameUI(); paintGifts(); linkify(); hookDelete(); dedupe(); applyNotInterested(); paintContact(); } catch (e) { } }
  new MutationObserver(() => { clearTimeout(tick.t); tick.t = setTimeout(tick, 140); }).observe(document.body, { childList: true, subtree: true });
  function afterLogin() { loadThemes(); deletionCheck(); tick(); }
  try { const _be = bootApp; bootApp = async function () { const r = await _be.apply(this, arguments); setTimeout(afterLogin, 900); return r; }; } catch (e) { }
  try { const _sv = switchView; switchView = function (v) { const r = _sv.apply(this, arguments); setTimeout(() => { if (v === 'settings') wireSettings(); tick(); }, 90); return r; }; } catch (e) { }
  onReady(() => {
    /* default look = Glass; remember the premium theme the person picked */
    const saved = LS.get('theme', null);
    try {
      if (saved && saved !== 'legendary' && T_ORDER.includes(saved)) applyTheme(saved, true);
      else if (!saved && !localStorage.getItem('nova-theme')) applyTheme('glass', true);
    } catch (e) { }
    unameUI(); tick();
  });
})();
