/* =====================================================================
   Socio v11 — CORE
   - shared helpers (Socio.sheet, Socio.ask, ...)
   - black/white themes + "solid panels" (no transparency)
   - Messages / chat / Reels open full screen
   - sign-up + login + password reset with a 6-digit CODE (not a link)
   - Terms & Conditions checkbox on sign-up
   - ban screen, login activity, two-factor (TOTP) gate, online presence
   Loaded after v10.js.
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Socio = window.Socio || {};
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => { try { return currentUser && currentUser.id; } catch (e) { return null; } };
  const ok = () => { try { return !!(sb && currentUser); } catch (e) { return false; } };
  const say = m => { try { toast(m); } catch (e) { console.log(m); } };
  S.$ = $; S.esc = esc; S.uid = uid; S.ok = ok; S.say = say;
  S.err = e => { try { return dbErr(e); } catch (x) { return (e && e.message) || 'Something went wrong'; } };
  S.ago = t => { const s = Math.max(1, Math.floor((Date.now() - new Date(t).getTime()) / 1000)); if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago'; return Math.floor(s / 86400) + ' d ago'; };
  S.fmtDateTime = t => { try { return new Date(t).toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };

  /* ---------- local (per-user, per-device) preferences ---------- */
  S.pref = (k, d) => { try { const v = localStorage.getItem('socio.' + (uid() || 'guest') + '.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
  S.setPref = (k, v) => { try { localStorage.setItem('socio.' + (uid() || 'guest') + '.' + k, JSON.stringify(v)); } catch (e) { } };

  /* ---------- bottom sheet / dialog ---------- */
  S.sheet = function (title, html, opts) {
    opts = opts || {};
    const o = document.createElement('div');
    o.className = 'sx-overlay' + (opts.full ? ' sx-full' : '');
    o.innerHTML = '<div class="sx-sheet' + (opts.cls ? ' ' + opts.cls : '') + '" role="dialog" aria-modal="true"><div class="sx-head">' +
      (opts.back ? '<button type="button" class="sx-x sx-back" aria-label="Back"><i class="fa-solid fa-arrow-left"></i></button>' : '') +
      '<h3></h3><button type="button" class="sx-x sx-close" aria-label="Close"><i class="fa-solid fa-xmark"></i></button></div><div class="sx-body"></div></div>';
    o.querySelector('h3').textContent = title || '';
    const body = o.querySelector('.sx-body');
    if (typeof html === 'string') body.innerHTML = html; else if (html) body.appendChild(html);
    const api = {
      el: o, body,
      close() { if (o.parentNode) o.remove(); if (opts.onClose) try { opts.onClose(); } catch (e) { } },
      setTitle(t) { o.querySelector('h3').textContent = t; },
    };
    o.querySelector('.sx-close').onclick = api.close;
    const b = o.querySelector('.sx-back'); if (b) b.onclick = () => (opts.onBack ? opts.onBack() : api.close());
    o.addEventListener('mousedown', e => { if (e.target === o && !opts.sticky) api.close(); });
    document.body.appendChild(o);
    return api;
  };
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const all = document.querySelectorAll('.sx-overlay'); const top = all[all.length - 1];
    if (top && !top.dataset.sticky) { const c = top.querySelector('.sx-close'); if (c) c.click(); }
  });

  /* S.ask({title,text,ok,fields:[{id,label,type:'text|textarea|select|password|number',options:[[v,l]],value,placeholder,required}]}) -> values | null */
  S.ask = function (cfg) {
    return new Promise(res => {
      let done = false;
      const f = (cfg.fields || []).map(x => {
        const id = 'ask-' + x.id; let inp;
        if (x.type === 'textarea') inp = '<textarea id="' + id + '" class="form-control" rows="4" maxlength="' + (x.max || 1500) + '" placeholder="' + esc(x.placeholder || '') + '">' + esc(x.value || '') + '</textarea>';
        else if (x.type === 'select') inp = '<select id="' + id + '" class="form-control">' + (x.options || []).map(o => '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(x.value) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select>';
        else inp = '<input id="' + id + '" class="form-control" type="' + (x.type || 'text') + '" value="' + esc(x.value || '') + '" placeholder="' + esc(x.placeholder || '') + '" maxlength="' + (x.max || 300) + '"' + (x.autocomplete ? ' autocomplete="' + x.autocomplete + '"' : '') + '>';
        return '<div class="form-group"><label for="' + id + '">' + esc(x.label || '') + '</label>' + inp + '</div>';
      }).join('');
      const sh = S.sheet(cfg.title || '', (cfg.text ? '<p class="muted-line" style="margin-bottom:12px">' + cfg.text + '</p>' : '') + '<form class="sx-form">' + f +
        '<div class="sx-actions"><button type="button" class="btn btn-secondary sx-cancel">Cancel</button><button type="submit" class="btn ' + (cfg.danger ? 'danger-btn' : '') + '">' + esc(cfg.ok || 'OK') + '</button></div></form>',
        { cls: 'sx-small', onClose: () => { if (!done) { done = true; res(null); } } });
      const form = sh.body.querySelector('form');
      sh.body.querySelector('.sx-cancel').onclick = () => sh.close();
      form.onsubmit = e => {
        e.preventDefault();
        const out = {};
        for (const x of (cfg.fields || [])) { const v = ($('ask-' + x.id) || {}).value || ''; if (x.required && !v.trim()) { say('Please fill in: ' + (x.label || x.id)); return; } out[x.id] = v.trim(); }
        done = true; sh.close(); res(out);
      };
      const first = form.querySelector('input,textarea,select'); if (first) setTimeout(() => first.focus(), 60);
    });
  };

  /* ---------- legal documents ---------- */
  S.legal = function (kind) {
    const d = (S.LEGAL || {})[kind]; if (!d) return;
    S.sheet(d.title, '<div class="legal-doc">' + d.html + '</div>', { cls: 'sx-wide' });
  };

  /* ---------- server-side user settings (privacy + notifications) ---------- */
  const US_DEFAULT = () => ({ hide_online: false, who_can_message: 'everyone', who_can_comment: 'everyone', hide_followers: false,
    notif: { messages: true, likes: true, follows: true, live: true, quiet: false, quiet_from: '22:00', quiet_to: '07:00' } });
  S.us = US_DEFAULT();
  S.loadUS = async function () {
    S.us = US_DEFAULT(); if (!ok()) return S.us;
    try {
      const { data } = await sb.from('user_settings').select('*').eq('user_id', uid()).maybeSingle();
      if (data) S.us = Object.assign(US_DEFAULT(), data, { notif: Object.assign(US_DEFAULT().notif, data.notif || {}) });
    } catch (e) { }
    return S.us;
  };
  S.saveUS = async function (patch) {
    if (!ok()) return false; Object.assign(S.us, patch);
    const row = { user_id: uid(), hide_online: !!S.us.hide_online, who_can_message: S.us.who_can_message, who_can_comment: S.us.who_can_comment,
      hide_followers: !!S.us.hide_followers, notif: S.us.notif, updated_at: new Date().toISOString() };
    const { error } = await sb.from('user_settings').upsert(row);
    if (error) { say(S.err(error)); return false; }
    return true;
  };
  const inQuiet = () => {
    const n = S.us.notif; if (!n || !n.quiet) return false;
    const now = new Date(), m = now.getHours() * 60 + now.getMinutes();
    const p = s => { const [h, mm] = String(s || '0:0').split(':').map(Number); return (h || 0) * 60 + (mm || 0); };
    const a = p(n.quiet_from), b = p(n.quiet_to);
    return a <= b ? (m >= a && m < b) : (m >= a || m < b);
  };
  S.inQuiet = inQuiet;
  const _addNotif = addNotification;
  addNotification = function (type, text) {
    const n = S.us.notif || {};
    const map = { heart: 'likes', comment: 'likes', like: 'likes', message: 'messages', follow: 'follows', live: 'live' };
    const k = map[type];
    if (k && n[k] === false) return;
    if (inQuiet() && type !== 'support') return;
    return _addNotif.apply(this, arguments);
  };

  /* ---------- themes: black / white / solid panels (no transparency) ---------- */
  S.setSolid = function (on) {
    on = !!on; document.body.classList.toggle('solid', on);
    try { localStorage.setItem('socio-solid', on ? '1' : '0'); } catch (e) { }
    try { appData.settings = appData.settings || {}; appData.settings.solid = on; if (on) setTransparency(100); saveData(); } catch (e) { }
    const c = $('opt-solid'); if (c) c.checked = on;
  };
  try { if (localStorage.getItem('socio-solid') === '1') document.body.classList.add('solid'); } catch (e) { }
  const _loadSettings = loadSettings;
  loadSettings = function () {
    _loadSettings.apply(this, arguments);
    let on = false; try { on = !!(appData.settings && appData.settings.solid) || localStorage.getItem('socio-solid') === '1'; } catch (e) { }
    document.body.classList.toggle('solid', on); const c = $('opt-solid'); if (c) c.checked = on;
  };

  /* ---------- Messages, chat and Reels open full screen ---------- */
  const FS = { messages: 1, reels: 1 };
  const _sv = switchView;
  switchView = function (v, u) {
    const r = _sv.apply(this, arguments);
    document.body.classList.toggle('fs-view', !!FS[v]);
    document.body.dataset.view = v || '';
    if (v === 'messages') { const l = document.querySelector('#view-messages .dm-layout'); if (l) l.classList.remove('chat-open'); }
    return r;
  };
  const _oc = openConversation;
  openConversation = function (key) {
    const r = _oc.apply(this, arguments);
    const ev = window.event;
    if (key && ev && ev.type === 'click') { const l = document.querySelector('#view-messages .dm-layout'); if (l) l.classList.add('chat-open'); }
    try { showPeerOnline(key); } catch (e) { }
    return r;
  };
  function ensureFsUI() {
    if (!$('fs-exit')) {
      const b = document.createElement('button'); b.id = 'fs-exit'; b.type = 'button'; b.title = 'Back'; b.setAttribute('aria-label', 'Back to home');
      b.innerHTML = '<i class="fa-solid fa-arrow-left"></i>'; b.onclick = () => switchView('feed'); document.body.appendChild(b);
    }
    const inbox = document.querySelector('.dm-inbox-header');
    if (inbox && !$('dm-home')) {
      const h = document.createElement('button'); h.id = 'dm-home'; h.type = 'button'; h.className = 'sx-x'; h.title = 'Back to home'; h.innerHTML = '<i class="fa-solid fa-arrow-left"></i>';
      h.onclick = () => switchView('feed'); inbox.prepend(h);
    }
    const hd = $('dm-window-header');
    if (hd && !$('dm-back')) {
      const b = document.createElement('button'); b.id = 'dm-back'; b.type = 'button'; b.className = 'sx-x'; b.title = 'Back to chats'; b.innerHTML = '<i class="fa-solid fa-arrow-left"></i>';
      b.onclick = () => { const l = document.querySelector('#view-messages .dm-layout'); if (l) l.classList.remove('chat-open'); };
      hd.prepend(b);
      const t = $('dm-active-title'); if (t && !$('dm-online')) { const s = document.createElement('small'); s.id = 'dm-online'; s.className = 'dm-online'; t.after(s); }
    }
  }

  /* ---------- online presence (respects "Hide online status") ---------- */
  let presence = null; S.online = new Set();
  function startPresence() {
    try {
      if (presence) { sb.removeChannel(presence); presence = null; }
      const me = uid(); if (!me) return;
      presence = sb.channel('socio-presence', { config: { presence: { key: me } } });
      presence.on('presence', { event: 'sync' }, () => { try { S.online = new Set(Object.keys(presence.presenceState())); showPeerOnline(); } catch (e) { } })
        .subscribe(async st => { if (st === 'SUBSCRIBED' && !S.us.hide_online) { try { await presence.track({ t: Date.now() }); } catch (e) { } } });
    } catch (e) { console.warn('presence', e); }
  }
  S.refreshPresence = async function () { if (!presence) return; try { if (S.us.hide_online) await presence.untrack(); else await presence.track({ t: Date.now() }); } catch (e) { } };
  async function showPeerOnline(key) {
    const el = $('dm-online'); if (!el) return;
    key = key || (function () { try { return conversationKey(); } catch (e) { return ''; } })();
    if (!key || String(key).startsWith('group:')) { el.textContent = ''; return; }
    let p = null; try { p = await profileByUsername(key); } catch (e) { }
    el.textContent = p && p.is_bot ? '🤖 Bot · always online' : (p && S.online.has(p.id) && !S.us.hide_online ? '● Online' : '');
  }

  /* ---------- device + login activity ---------- */
  function deviceId() { let d = ''; try { d = localStorage.getItem('socio.device') || ''; if (!d) { d = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); localStorage.setItem('socio.device', d); } } catch (e) { d = 'dx'; } return d; }
  function deviceName() {
    const ua = navigator.userAgent; let b = 'Browser', o = 'Device';
    if (/Edg\//.test(ua)) b = 'Edge'; else if (/OPR\/|Opera/.test(ua)) b = 'Opera'; else if (/Firefox\//.test(ua)) b = 'Firefox'; else if (/Chrome\//.test(ua)) b = 'Chrome'; else if (/Safari\//.test(ua)) b = 'Safari';
    if (/Android/.test(ua)) o = 'Android'; else if (/iPhone|iPad|iPod/.test(ua)) o = 'iOS'; else if (/Windows/.test(ua)) o = 'Windows'; else if (/Mac OS X/.test(ua)) o = 'macOS'; else if (/Linux/.test(ua)) o = 'Linux';
    return b + ' on ' + o;
  }
  S.deviceId = deviceId; S.deviceName = deviceName;
  async function recordLogin() {
    try {
      await sb.rpc('record_login', { dev: deviceId(), dname: deviceName(), ua: navigator.userAgent, tzname: (Intl.DateTimeFormat().resolvedOptions().timeZone || '') });
    } catch (e) { }
  }
  let sessionTimer = null;
  function watchSession() {
    clearInterval(sessionTimer);
    sessionTimer = setInterval(async () => {
      if (!ok()) return;
      try {
        const { data } = await sb.from('login_activity').select('signed_out').eq('user_id', uid()).eq('device_id', deviceId()).maybeSingle();
        if (data && data.signed_out) { clearInterval(sessionTimer); try { await sb.auth.signOut(); } catch (e) { } alert('You were signed out because your account was logged out from other devices.'); location.href = '/'; }
        else recordLogin();
      } catch (e) { }
    }, 90000);
  }

  /* ---------- suspended accounts ---------- */
  let banTimer = null, pingTimer = null, banInfo = null, lastPing = new Date().toISOString();
  function banLeft(until) {
    if (!until) return { text: 'This suspension is permanent.', short: 'Permanent' };
    const ms = Date.parse(until) - Date.now(); if (ms <= 0) return { text: 'Your suspension is ending now.', short: 'Ending' };
    const days = Math.ceil(ms / 86400000), hrs = Math.ceil(ms / 3600000), dt = new Date(until).toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' });
    const n = ms < 86400000 ? hrs + ' hour' + (hrs === 1 ? '' : 's') : days + ' day' + (days === 1 ? '' : 's');
    return { text: n + ' remaining — your account will be restored on ' + dt + '.', short: n + ' left' };
  }
  async function checkBan() {
    if (!ok()) return;
    try {
      const { data, error } = await sb.rpc('my_ban_status'); if (error || !data) return;
      if (data.banned) { const first = !window.__socioBanned; banInfo = data; enterBannedMode(); if (first) showBan(data); else updateBanBanner(); }
      else if (window.__socioBanned) { leaveBannedMode(); say('✅ Your suspension has ended. Welcome back!'); try { location.reload(); } catch (e) { } }
    } catch (e) { }
  }
  function enterBannedMode() {
    window.__socioBanned = true; document.body.classList.add('banned-mode');
    if (document.body.dataset.view !== 'reels') switchView('reels');
    updateBanBanner(); clearInterval(pingTimer); pingTimer = setInterval(pingInbox, 30000);
  }
  function leaveBannedMode() { window.__socioBanned = false; document.body.classList.remove('banned-mode'); const b = $('ban-banner'); if (b) b.remove(); const s = $('ban-screen'); if (s) s.remove(); clearInterval(pingTimer); }
  function updateBanBanner() {
    let b = $('ban-banner'); if (!b) { b = document.createElement('div'); b.id = 'ban-banner'; document.body.appendChild(b); }
    const l = banLeft(banInfo && banInfo.until);
    b.innerHTML = '<span><i class="fa-solid fa-ban"></i> Account suspended · <strong>' + esc(l.short) + '</strong></span><button type="button" id="ban-more">Details</button>';
    $('ban-more').onclick = () => showBan(banInfo);
  }
  async function pingInbox() {
    if (!ok() || !window.__socioBanned) return;
    try {
      const { data } = await sb.rpc('banned_inbox_count', { since: lastPing });
      if (data > 0) { lastPing = new Date().toISOString(); const m = '📩 You have ' + data + ' new message' + (data === 1 ? '' : 's') + '. You can read ' + (data === 1 ? 'it' : 'them') + ' when your suspension ends.'; say(m); try { addNotification('message', m); } catch (e) { } }
    } catch (e) { }
  }
  function showBan(d) {
    banInfo = d || banInfo || {}; const l = banLeft(banInfo.until);
    let el = $('ban-screen'); if (!el) { el = document.createElement('div'); el.id = 'ban-screen'; document.body.appendChild(el); }
    el.innerHTML = '<div class="ban-card"><div class="ban-icon"><i class="fa-solid fa-ban"></i></div><h2>Your account is suspended</h2>' +
      '<p>Your account broke our <a href="#" data-l="terms">Terms &amp; Conditions</a>, <a href="#" data-l="privacy">Privacy Policy</a> or <a href="#" data-l="guidelines">Community Guidelines</a>, so we have suspended it.</p>' +
      (banInfo.reason ? '<p class="ban-reason"><strong>Reason:</strong> ' + esc(banInfo.reason) + '</p>' : '') +
      '<p class="ban-time">' + esc(l.text) + '</p>' +
      '<p class="muted-line">While suspended you can only <strong>watch Reels</strong>. You can’t open messages or chats, comment, post, like, or view stories — you will still get a notification if someone messages you. If you think this is a mistake, you can appeal to support.</p>' +
      '<div class="ban-actions"><button class="btn" id="ban-view">Watch Reels</button><button class="btn btn-secondary" id="ban-support">Appeal to support</button><button class="btn btn-secondary" id="ban-out">Log out</button></div></div>';
    el.querySelectorAll('[data-l]').forEach(a => a.onclick = e => { e.preventDefault(); S.legal(a.dataset.l); });
    $('ban-out').onclick = async () => { try { await sb.auth.signOut(); } catch (e) { } location.href = '/'; };
    $('ban-view').onclick = () => { el.remove(); switchView('reels'); };
    $('ban-support').onclick = () => { el.remove(); if (S.openSupport) S.openSupport('appeal'); };
  }
  S.requireNotBanned = function () { if (window.__socioBanned) { say('Your account is suspended — you can only watch Reels right now.'); return false; } return true; };
  // while suspended only Reels can be opened
  const _swBan = switchView;
  switchView = function (v, u) {
    if (window.__socioBanned && v !== 'reels') { say('Your account is suspended — you can only watch Reels.'); if (document.body.dataset.view !== 'reels') return _swBan.call(this, 'reels', u); return; }
    return _swBan.apply(this, arguments);
  };
  const _omBan = openModal;
  openModal = function (id) { if (window.__socioBanned) { say('Your account is suspended — you can only watch Reels.'); return; } return _omBan.apply(this, arguments); };

  /* ---------- two-factor (TOTP) gate ---------- */
  async function mfaGate(user, proceed) {
    let need = false;
    try {
      const { data } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
      need = !!(data && data.nextLevel === 'aal2' && data.currentLevel !== 'aal2');
    } catch (e) { need = false; }
    if (!need) return proceed();
    const o = document.createElement('div'); o.id = 'mfa-gate'; o.className = 'sx-overlay sx-full'; o.dataset.sticky = '1';
    o.innerHTML = '<div class="sx-sheet sx-small"><div class="sx-head"><h3>Two-factor authentication</h3></div><div class="sx-body"><p class="muted-line">Open your authenticator app and enter the 6-digit code for Socio.</p>' +
      '<input id="mfa-code" class="form-control code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000"><p id="mfa-msg" class="auth-msg"></p>' +
      '<div class="sx-actions"><button class="btn btn-secondary" id="mfa-out">Log out</button><button class="btn" id="mfa-go">Verify</button></div></div></div>';
    document.body.appendChild(o);
    const msg = t => { $('mfa-msg').textContent = t; $('mfa-msg').className = 'auth-msg error'; };
    $('mfa-out').onclick = async () => { try { await sb.auth.signOut(); } catch (e) { } location.href = '/'; };
    const go = async () => {
      const code = $('mfa-code').value.replace(/\D/g, ''); if (code.length < 6) { msg('Enter the 6-digit code.'); return; }
      $('mfa-go').disabled = true;
      try {
        const { data: f, error: fe } = await sb.auth.mfa.listFactors(); if (fe) throw fe;
        const factor = (f.totp || []).find(x => x.status === 'verified'); if (!factor) throw new Error('No authenticator is set up.');
        const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: factor.id, code }); if (error) throw error;
        o.remove(); proceed();
      } catch (e) { msg(/invalid|expired/i.test(e.message || '') ? 'That code is wrong. Try the newest code.' : (e.message || 'Could not verify.')); $('mfa-go').disabled = false; }
    };
    $('mfa-go').onclick = go; $('mfa-code').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    setTimeout(() => $('mfa-code').focus(), 80);
  }

  /* ---------- boot hook ---------- */
  const _boot = bootApp;
  bootApp = function (user) {
    if (!user || !window.sb || !sb.auth || !sb.auth.mfa) return _boot.apply(this, arguments);
    const args = arguments;
    mfaGate(user, () => {
      _boot.apply(null, args);
      document.title = 'Socio — Creator Community';
      setTimeout(async () => {
        if (!ok()) return;
        ensureFsUI();
        await S.loadUS();
        startPresence(); recordLogin(); watchSession(); checkBan();
        clearInterval(banTimer); banTimer = setInterval(checkBan, 60000);
        try {
          const { data } = await sb.from('profiles').select('deactivated').eq('id', uid()).maybeSingle();
          if (data && data.deactivated) { await sb.rpc('reactivate_my_account'); say('Welcome back — your account is active again.'); }
        } catch (e) { }
        if (S.afterBoot) try { S.afterBoot(); } catch (e) { console.warn(e); }
      }, 1300);
    });
  };
  document.addEventListener('DOMContentLoaded', ensureFsUI); ensureFsUI();

  /* =====================================================================
     SIGN-UP / LOGIN / RESET WITH A CODE
     ===================================================================== */
  const USE_CODE = false;   // false = normal email LINKS (default Supabase emails). true = 6-digit codes (needs {{ .Token }} in the Supabase email templates)
  const panelHTML = '<div id="auth-code-panel" style="display:none"><h2 id="acp-title">Enter your code</h2><p class="muted-line" id="acp-text" style="margin:6px 0 14px"></p>' +
    '<input id="acp-code" class="form-control code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="000000" aria-label="Verification code">' +
    '<button class="btn" id="acp-verify" type="button" style="width:100%;justify-content:center;margin-top:12px">Verify</button>' +
    '<div class="auth-links"><a href="#" id="acp-resend">Resend code</a><a href="#" id="acp-back">← Back</a></div><p id="acp-msg" class="auth-msg" role="status" aria-live="polite"></p></div>';
  const termsHTML = '<label id="auth-terms-group" class="terms-row" style="display:none"><input id="auth-terms" type="checkbox"> <span>I agree to the <a href="#" onclick="Socio.legal(\'terms\');return false">Terms &amp; Conditions</a>, <a href="#" onclick="Socio.legal(\'privacy\');return false">Privacy Policy</a> and <a href="#" onclick="Socio.legal(\'guidelines\');return false">Community Guidelines</a>.</span></label>';
  function mountAuthExtras() {
    const card = document.querySelector('#auth-screen .auth-card'); if (!card || $('auth-code-panel')) return;
    const links = $('auth-links'); if (links) links.insertAdjacentHTML('beforebegin', panelHTML);
    const btn = $('auth-submit'); if (btn) btn.insertAdjacentHTML('beforebegin', termsHTML);
    $('acp-verify').onclick = verifyCode; $('acp-resend').onclick = e => { e.preventDefault(); resendCode(); }; $('acp-back').onclick = e => { e.preventDefault(); hideCodePanel(); };
    $('acp-code').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); verifyCode(); } });
  }
  const acpMsg = (t, kind) => { const m = $('acp-msg'); if (m) { m.textContent = t || ''; m.className = 'auth-msg' + (kind ? ' ' + kind : ''); } };
  let CODE = null, resendTimer = null;
  function showCodePanel(email, type) {
    mountAuthExtras(); CODE = { email, type };
    ['auth-title', 'auth-form', 'auth-tabs', 'auth-links', 'auth-social'].forEach(id => { const e = $(id); if (e) e.style.display = 'none'; });
    $('auth-code-panel').style.display = 'block';
    $('acp-title').textContent = type === 'recovery' ? 'Reset your password' : 'Check your email';
    $('acp-text').innerHTML = 'We sent a verification code to <strong>' + esc(email) + '</strong>. Enter it below' + (type === 'recovery' ? ', then you can choose a new password.' : '.') + ' It can take a minute to arrive — check spam too.';
    $('acp-code').value = ''; acpMsg(''); setTimeout(() => $('acp-code').focus(), 60); cooldown(30);
  }
  function hideCodePanel() {
    const p = $('auth-code-panel'); if (p) p.style.display = 'none';
    ['auth-title', 'auth-form', 'auth-links'].forEach(id => { const e = $(id); if (e) e.style.display = ''; });
    CODE = null; clearInterval(resendTimer); authTab('login');
  }
  function cooldown(sec) {
    const a = $('acp-resend'); clearInterval(resendTimer); let left = sec; a.style.pointerEvents = 'none'; a.style.opacity = '.5';
    const tick = () => { a.textContent = left > 0 ? 'Resend code in ' + left + 's' : 'Resend code'; if (left <= 0) { a.style.pointerEvents = ''; a.style.opacity = ''; clearInterval(resendTimer); } left--; };
    tick(); resendTimer = setInterval(tick, 1000);
  }
  async function resendCode() {
    if (!CODE || !sb) return; acpMsg('Sending…');
    try {
      let r;
      if (CODE.type === 'signup') r = await sb.auth.resend({ type: 'signup', email: CODE.email });
      else if (CODE.type === 'recovery') r = await sb.auth.resetPasswordForEmail(CODE.email);
      else r = await sb.auth.signInWithOtp({ email: CODE.email, options: { shouldCreateUser: false } });
      if (r.error) throw r.error; acpMsg('A new code is on its way.', 'ok'); cooldown(30);
    } catch (e) { acpMsg(codeError(e), 'error'); }
  }
  function codeError(e) {
    const m = (e && e.message) || '';
    if (/expired|invalid/i.test(m)) return 'That code is wrong or has expired. Request a new one.';
    if (/rate|too many|seconds/i.test(m)) return 'Please wait a little before asking for another code.';
    return friendlyError(e);
  }
  async function verifyCode() {
    if (!CODE || !sb) return;
    const token = $('acp-code').value.replace(/\s/g, '');
    if (!/^\d{6,10}$/.test(token)) { acpMsg('Enter the digits from your email.', 'error'); return; }
    const b = $('acp-verify'); b.disabled = true; acpMsg('Checking…');
    try {
      if (CODE.type === 'recovery') recoveryMode = true;
      const { error } = await sb.auth.verifyOtp({ email: CODE.email, token, type: CODE.type });
      if (error) throw error;
      acpMsg('Verified ✓', 'ok');
      // the auth listener now boots the app (or shows the "new password" form for recovery)
    } catch (e) { if (CODE && CODE.type === 'recovery') recoveryMode = false; acpMsg(codeError(e), 'error'); }
    finally { b.disabled = false; }
  }

  const _authTab = authTab;
  authTab = function (mode) {
    mountAuthExtras();
    const p = $('auth-code-panel'); if (p) p.style.display = 'none';
    ['auth-title', 'auth-form', 'auth-links'].forEach(id => { const e = $(id); if (e) e.style.display = ''; });
    _authTab.apply(this, arguments);
    const tg = $('auth-terms-group'); if (tg) tg.style.display = mode === 'signup' ? 'flex' : 'none';
    const links = $('auth-links');
    if (USE_CODE && mode === 'login' && links) links.innerHTML = '<a href="#" onclick="authTab(\'forgot\');return false">Forgot password?</a><a href="#" onclick="sendMagicLink();return false">Email me a login code</a>';
    if (USE_CODE && mode === 'forgot') { const s = $('auth-submit'); if (s) s.textContent = 'Send reset code'; }
  };

  const _authSubmit = authSubmit;
  authSubmit = async function (e) {
    if (authMode === 'recovery') return _authSubmit.apply(this, arguments);   // choose-new-password step: unchanged
    if (!USE_CODE) {
      if (authMode !== 'signup') return _authSubmit.apply(this, arguments);   // login / forgot password: normal email links
      e.preventDefault(); if (!sb) { setAuthMsg('Supabase is not configured.', 'error'); return; }
      const btn0 = $('auth-submit'), label0 = btn0.textContent; setAuthMsg(''); btn0.disabled = true; btn0.textContent = 'Please wait…';
      try {
        const email = $('auth-email').value.trim(), pw = $('auth-password').value, pw2 = $('auth-password2').value, username = $('auth-username').value.trim().replace(/^@/, '');
        if (!/^[A-Za-z0-9_.]{3,30}$/.test(username)) throw new Error('Username must be 3–30 characters: letters, numbers, _ or .');
        if (pw.length < 6) throw new Error('Password must be at least 6 characters.');
        if (pw !== pw2) throw new Error('Passwords do not match.');
        const tc = $('auth-terms'); if (!tc || !tc.checked) throw new Error('Please accept the Terms & Conditions to create your account.');
        const { data, error } = await sb.auth.signUp({ email, password: pw, options: { data: { username, name: username, terms_accepted_at: new Date().toISOString(), terms_version: S.TERMS_VERSION || '' }, emailRedirectTo: redirectUrl() } });
        if (error) throw error;
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) throw new Error('This email is already registered. Try logging in.');
        if (!data.session) { authTab('login'); setAuthMsg('Account created! Open the confirmation link we emailed you, then log in.', 'ok'); }
      } catch (err) { setAuthMsg(friendlyError(err), 'error'); }
      finally { btn0.disabled = false; if (btn0.textContent === 'Please wait…') btn0.textContent = label0; }
      return;
    }
    e.preventDefault(); if (!sb) { setAuthMsg('Supabase is not configured.', 'error'); return; }
    const btn = $('auth-submit'), label = btn.textContent;
    const email = $('auth-email').value.trim(), pw = $('auth-password').value, pw2 = $('auth-password2').value;
    setAuthMsg(''); btn.disabled = true; btn.textContent = 'Please wait…';
    try {
      if (authMode === 'login') {
        const { error } = await sb.auth.signInWithPassword({ email, password: pw });
        if (error) {
          if (/not confirmed/i.test(error.message || '')) {
            const r = await sb.auth.resend({ type: 'signup', email }); if (r.error) throw r.error;
            showCodePanel(email, 'signup'); return;
          }
          throw error;
        }
      } else if (authMode === 'signup') {
        const username = $('auth-username').value.trim().replace(/^@/, '');
        if (!/^[A-Za-z0-9_.]{3,30}$/.test(username)) throw new Error('Username must be 3–30 characters: letters, numbers, _ or .');
        if (pw.length < 6) throw new Error('Password must be at least 6 characters.');
        if (pw !== pw2) throw new Error('Passwords do not match.');
        const tc = $('auth-terms'); if (!tc || !tc.checked) throw new Error('Please accept the Terms & Conditions to create your account.');
        const { data, error } = await sb.auth.signUp({ email, password: pw, options: { data: { username, name: username, terms_accepted_at: new Date().toISOString(), terms_version: S.TERMS_VERSION || '' } } });
        if (error) throw error;
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) throw new Error('This email is already registered. Try logging in.');
        if (!data.session) showCodePanel(email, 'signup');
      } else if (authMode === 'forgot') {
        if (!email) throw new Error('Type your email first.');
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin }); if (error) throw error;
        showCodePanel(email, 'recovery');
      }
    } catch (err) { setAuthMsg(friendlyError(err), 'error'); }
    finally { btn.disabled = false; if (btn.textContent === 'Please wait…') btn.textContent = label; }
  };
  if (USE_CODE) sendMagicLink = async function () {
    if (!sb) { setAuthMsg('Supabase is not configured.', 'error'); return; }
    const email = $('auth-email').value.trim();
    if (!email) { setAuthMsg('Type your email above first, then tap “Email me a login code”.', 'error'); return; }
    setAuthMsg('Sending…');
    const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
    if (error) { setAuthMsg(friendlyError(error), 'error'); return; }
    setAuthMsg(''); showCodePanel(email, 'email');
  };
  const _friendly = friendlyError;
  friendlyError = function (err) {
    const m = (err && err.message) || '';
    if (/token has expired|otp.*expired|invalid.*token/i.test(m)) return 'That code is wrong or has expired. Request a new one.';
    if (/signups not allowed|user not found/i.test(m)) return 'No account was found for that email.';
    return _friendly.apply(this, arguments);
  };
  changePasswordEmail = async function () {
    if (!sb || !(currentUser && currentUser.email)) { say('Log in first'); return; }
    const v = await S.ask({ title: 'Change password', fields: [{ id: 'p1', label: 'New password', type: 'password', required: true, autocomplete: 'new-password' }, { id: 'p2', label: 'Confirm new password', type: 'password', required: true, autocomplete: 'new-password' }], ok: 'Update password' });
    if (!v) return;
    if (v.p1.length < 6) { say('Password must be at least 6 characters.'); return; }
    if (v.p1 !== v.p2) { say('Passwords do not match.'); return; }
    const { error } = await sb.auth.updateUser({ password: v.p1 });
    say(error ? friendlyError(error) : 'Password updated');
  };
  document.addEventListener('DOMContentLoaded', () => { mountAuthExtras(); });
  mountAuthExtras();
})();
