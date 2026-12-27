/* =====================================================================
   Socio v17 — fixes layer (loads last)
   1. Theme-gift keys are never shown and can't be copied
   2. Profile menu is real pages: /menu, /menu/security, /menu/activity …
   3. Chat no longer jumps while you scroll
   4. Calls: incoming call is picked up on every page, phone (push) alert,
      inbox watchdog that reconnects the call channel
   5. Android: smaller chat header, keyboard-safe height
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Socio || {};
  const $ = id => document.getElementById(id);
  const say = m => { try { (S.say || window.toast || alert)(m); } catch (e) { } };
  const uid = () => { try { return S.uid(); } catch (e) { return null; } };
  const ANDROID = /android/i.test(navigator.userAgent);
  if (ANDROID) document.documentElement.classList.add('v17-android');

  /* ---------- 1. gift keys: never visible, never copyable ---------- */
  const KEY_RE = /novagift-[a-z0-9]+/i;
  function cleanText(root) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const hit = []; let n;
    while ((n = w.nextNode())) { if (n.nodeValue && (n.nodeValue.includes('NOVAGIFT|') || KEY_RE.test(n.nodeValue))) hit.push(n); }
    hit.forEach(t => {
      const p = t.parentElement; if (p && p.closest('input,textarea,[contenteditable],.v16-redeem')) return;
      // message bubbles are turned into gift cards by v16 (it needs the raw text once) — paint them right now
      if (p && p.closest('#dm-messages-container') && window.__v17Paint) { window.__v17Paint(); if (!t.isConnected) return; }
      t.nodeValue = t.nodeValue.replace(/🎁?\s*NOVAGIFT\|[a-z0-9]+\|novagift-[a-z0-9]+/gi, '🎁 Theme gift').replace(/novagift-[a-z0-9]+/gi, '🔒 gift key');
    });
  }
  const mo = new MutationObserver(recs => {
    try {
      if (window.__v17Paint && recs.some(r => { const e = r.target.nodeType === 1 ? r.target : r.target.parentElement; return e && e.closest && e.closest('#dm-messages-container'); })) window.__v17Paint();
      for (const r of recs) {
        if (r.type === 'characterData') { const t = r.target; if (t.nodeValue && (t.nodeValue.includes('NOVAGIFT|') || KEY_RE.test(t.nodeValue)) && t.parentNode) cleanText(t.parentNode); continue; }
        r.addedNodes.forEach(nd => { if (nd.nodeType === 1) { if (nd.textContent && (nd.textContent.includes('NOVAGIFT|') || KEY_RE.test(nd.textContent))) cleanText(nd); } else if (nd.nodeType === 3 && nd.parentNode && nd.nodeValue && (nd.nodeValue.includes('NOVAGIFT|') || KEY_RE.test(nd.nodeValue))) cleanText(nd.parentNode); });
      }
    } catch (e) { }
  });
  const startMO = () => mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  if (document.body) startMO(); else document.addEventListener('DOMContentLoaded', startMO);
  const blockCopy = e => { try { const t = String(window.getSelection && window.getSelection()); const el = e.target && e.target.closest && e.target.closest('.v16-gift,.v17-hidekey'); if (el || KEY_RE.test(t) || /Theme gift/.test(t) && /🔒/.test(t)) { e.preventDefault(); say('Gift keys can’t be copied — use the Add theme button.'); } } catch (x) { } };
  document.addEventListener('copy', blockCopy, true); document.addEventListener('cut', blockCopy, true);
  document.addEventListener('contextmenu', e => { if (e.target.closest && e.target.closest('.v16-gift')) e.preventDefault(); }, true);
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      const w = navigator.clipboard.writeText.bind(navigator.clipboard);
      navigator.clipboard.writeText = t => KEY_RE.test(String(t)) || /NOVAGIFT\|/.test(String(t)) ? (say('Gift keys can’t be copied.'), Promise.resolve()) : w(t);
    }
    if (typeof window.copyTextFallback === 'function') { const f = window.copyTextFallback; window.copyTextFallback = function (v) { if (KEY_RE.test(String(v)) || /NOVAGIFT\|/.test(String(v))) { say('Gift keys can’t be copied.'); return; } return f.apply(this, arguments); }; }
  } catch (e) { }

  /* ---------- 2. profile menu as pages: /menu/<section> ---------- */
  try { if (window.RESERVED && RESERVED.indexOf('menu') < 0) RESERVED.push('menu'); } catch (e) { }
  const REV_ALIAS = { 'privacy/blocked': 'blocked', 'security/login': 'login', 'support/reports': 'reports', 'legal/terms': 'terms', 'legal/privacy': 'privacy-policy', 'legal/guidelines': 'guidelines' };
  const ALIAS_SEC = { blocked: ['privacy', 'blocked'], login: ['security', 'login'], reports: ['support', 'reports'], terms: ['legal', 'terms'], 'privacy-policy': ['legal', 'privacy'], guidelines: ['legal', 'guidelines'] };
  let prevPath = '/profile', hubObs = null, openingFromUrl = false;
  const hubEl = () => document.querySelector('.sx-hubsheet');
  const hubOverlay = () => { const h = hubEl(); return h && h.closest('.sx-overlay'); };
  const setPath = (p, replace) => { try { if (location.pathname !== p) (replace ? history.replaceState : history.pushState).call(history, { v17menu: 1 }, '', p); } catch (e) { } };
  function sectionOfPath(path) { const m = /^\/menu(?:\/([a-z-]+))?(?:\/([a-z-]+))?\/?$/i.exec(path); if (!m) return null; return { sec: (m[1] || '').toLowerCase(), sub: (m[2] || '').toLowerCase() }; }
  function wireHub(sec) {
    const ov = hubOverlay(); if (!ov) return; const nav = ov.querySelector('.hub-nav'); if (!nav || nav.dataset.v17) return; nav.dataset.v17 = '1';
    nav.addEventListener('click', e => { const b = e.target.closest('button[data-s]'); if (b) setPath('/menu/' + b.dataset.s); });
    ov.addEventListener('click', e => { if (e.target.closest('.hub-back')) setPath('/menu'); });
    if (hubObs) hubObs.disconnect();
    hubObs = new MutationObserver(() => { if (!document.body.contains(ov)) { hubObs.disconnect(); hubObs = null; if (/^\/menu/.test(location.pathname)) setPath(prevPath && !/^\/menu/.test(prevPath) ? prevPath : '/profile'); } });
    hubObs.observe(document.body, { childList: true });
    // reflect the section that really opened
    setTimeout(() => { const on = nav.querySelector('button.on'); if (on) setPath('/menu/' + on.dataset.s, true); else setPath('/menu', true); }, 60);
  }
  if (typeof S.openHub === 'function') {
    const orig = S.openHub;
    S.openHub = function (where) {
      if (!/^\/menu/.test(location.pathname)) prevPath = location.pathname + location.search;
      const r = orig.apply(this, arguments);
      if (!openingFromUrl) { const a = ALIAS_SEC[where]; setPath(a ? '/menu/' + a[0] + '/' + a[1] : (where ? '/menu/' + where : '/menu')); }
      setTimeout(() => wireHub(where), 0); return r;
    };
  }
  function closeHub() { const ov = hubOverlay(); if (ov) { const x = ov.querySelector('.sx-close'); if (x) x.click(); else ov.remove(); } }
  function routeMenu() {
    const p = sectionOfPath(decodeURI(location.pathname)); if (!p) { if (hubOverlay()) closeHub(); return false; }
    if (!uid()) return true;                       // wait for login, boot re-runs the router
    let where = p.sec; if (p.sec && p.sub && REV_ALIAS[p.sec + '/' + p.sub]) where = REV_ALIAS[p.sec + '/' + p.sub];
    try { if (typeof switchView === 'function') switchView('profile', false); } catch (e) { }
    openingFromUrl = true; try { if (hubOverlay()) closeHub(); S.openHub(where || undefined); } catch (e) { console.warn(e); } openingFromUrl = false;
    return true;
  }
  try {
    const NR = window.NovaRouter, base = NR.read.bind(NR);
    NR.read = function () { if (/^\/menu(\/|$)/i.test(location.pathname)) { routeMenu(); return; } if (hubOverlay()) closeHub(); return base(); };
    window.addEventListener('popstate', () => { if (!/^\/menu(\/|$)/i.test(location.pathname) && hubOverlay()) closeHub(); });
  } catch (e) { }
  // direct visit to /menu/security etc. once the app has signed in
  let tries = 0; const first = setInterval(() => { if (++tries > 40) clearInterval(first); if (uid() && S.openHub) { clearInterval(first); if (/^\/menu(\/|$)/i.test(location.pathname)) routeMenu(); } }, 300);

  /* ---------- 3. chat: keep the scroll position ---------- */
  try {
    const _rm = window.restoreMessages;
    if (typeof _rm === 'function') {
      window.restoreMessages = function () {
        const box = $('dm-messages-container'); if (!box) return _rm.apply(this, arguments);
        let key = ''; try { key = String(conversationKey()); } catch (e) { }
        const same = box.dataset.v17k === key; const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 140;
        const oldTop = box.scrollTop, oldH = box.scrollHeight, ae = document.activeElement; const typing = ae && ae.id === 'dm-input';
        const r = _rm.apply(this, arguments);
        box.dataset.v17k = key;
        if (same && !nearBottom && !typing) { const prevB = box.style.scrollBehavior; box.style.scrollBehavior = 'auto'; box.scrollTop = oldTop + (box.scrollHeight > oldH && oldTop < 40 ? box.scrollHeight - oldH : 0); box.style.scrollBehavior = prevB; }
        return r;
      };
    }
  } catch (e) { }

  /* ---------- 4. calls everywhere + phone notification ---------- */
  const b64 = v => { const p = '='.repeat((4 - v.length % 4) % 4), s = (v + p).replace(/-/g, '+').replace(/_/g, '/'), r = atob(s); return Uint8Array.from([...r].map(c => c.charCodeAt(0))); };
  async function token() { try { const { data } = await sb.auth.getSession(); return data && data.session && data.session.access_token; } catch (e) { return null; } }
  async function registerPush() {
    try {
      if (!uid() || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;
      const key = (window.__ENV || {}).VAPID_PUBLIC_KEY; const reg = await navigator.serviceWorker.register('/sw.js'); if (!key || Notification.permission !== 'granted') return;
      let sub = await reg.pushManager.getSubscription(); if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) });
      const j = sub.toJSON(); await sb.from('push_subscriptions').upsert({ user_id: uid(), endpoint: j.endpoint, subscription: j }, { onConflict: 'endpoint' });
    } catch (e) { console.warn('push register', e); }
  }
  async function askNotify() { try { if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission(); } catch (e) { } registerPush(); }
  document.addEventListener('click', function once() { if (!uid()) return; document.removeEventListener('click', once, true); askNotify(); }, true);
  setTimeout(registerPush, 4000); document.addEventListener('visibilitychange', () => { if (!document.hidden) registerPush(); });
  window.Socio17 = {
    pushCall: async function (to, kind, extra) {
      try { const t = await token(); if (!t) return; await fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify(Object.assign({ to, kind }, extra || {})), keepalive: true }); } catch (e) { }
    }
  };
  // keep the incoming-call channel alive (phones put sockets to sleep)
  function inboxOK() { try { const id = uid(); return (sb.getChannels() || []).some(c => c.topic === 'realtime:calls-' + id && c.state === 'joined'); } catch (e) { return true; } }
  function ensureInbox(force) {
    try { if (!uid() || (S.callActive && S.callActive())) return; if (!force && inboxOK()) return; if (typeof window.setupCallInbox === 'function') window.setupCallInbox(); } catch (e) { }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(() => ensureInbox(false), 400); });
  window.addEventListener('online', () => setTimeout(() => ensureInbox(true), 600)); window.addEventListener('focus', () => ensureInbox(false));
  setInterval(() => ensureInbox(false), 20000); setTimeout(() => ensureInbox(true), 3500);

  /* ---------- 5. Android: keyboard-safe height ---------- */
  function vv() { const h = (window.visualViewport && window.visualViewport.height) || window.innerHeight; document.documentElement.style.setProperty('--v17-vh', h + 'px'); }
  vv(); window.addEventListener('resize', vv); if (window.visualViewport) window.visualViewport.addEventListener('resize', vv);
})();
