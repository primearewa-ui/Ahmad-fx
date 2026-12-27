/* =====================================================================
   .sociobot — validator + pure helpers.
   The SAME file runs in the browser (to check a bot before upload) and on the
   server (to trust nothing). Format reference: SOCIOBOT-README.md
   ===================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.SocioBotCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MAX_BYTES = 200 * 1024;
  const RESERVED = {
    base: ['/start', '/help', '/app'],
    store: ['/products', '/product', '/add', '/remove', '/cart', '/clear', '/code', '/checkout', '/orders', '/cancel'],
    downloads: ['/files', '/get', '/download'],
    group: ['/rules', '/mute', '/unmute', '/kick', '/warn', '/warns'],
    admin: ['/stats', '/broadcast', '/users', '/ban', '/unban', '/order'],
  };
  const TOP_KEYS = ['sociobot', 'name', 'username', 'description', 'avatar', 'greeting', 'fallback', 'commands', 'keywords', 'ai', 'store', 'downloads', 'group', 'admins', 'app', 'automation'];

  const isStr = (v, min, max) => typeof v === 'string' && v.trim().length >= (min || 0) && v.length <= (max || 5000);
  const isNum = v => typeof v === 'number' && isFinite(v);
  const isUrl = v => { try { const u = new URL(v); return u.protocol === 'https:' || u.protocol === 'http:'; } catch (e) { return false; } };
  const cleanArr = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);

  function validate(text) {
    const errors = [], warnings = [];
    const bad = m => errors.push(m), warn = m => warnings.push(m);
    if (typeof text !== 'string') return { ok: false, errors: ['The file is empty.'], warnings };
    if (text.length > MAX_BYTES) return { ok: false, errors: ['The file is too big (max 200 KB).'], warnings };
    let raw; try { raw = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (e) { return { ok: false, errors: ['This is not valid .sociobot JSON: ' + e.message], warnings }; }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, errors: ['The file must contain one JSON object { … }.'], warnings };
    if (String(raw.sociobot) !== '1') bad('Missing "sociobot": 1 at the top of the file.');
    Object.keys(raw).forEach(k => { if (!TOP_KEYS.includes(k)) warn('Unknown setting "' + k + '" is ignored.'); });

    const cfg = { sociobot: 1 };
    // identity
    if (!isStr(raw.name, 2, 40)) bad('"name" is required (2–40 characters).'); else cfg.name = raw.name.trim();
    const un = String(raw.username || '').replace(/^@/, '').toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(un)) bad('"username" must be 3–24 letters, numbers or _ .'); else if (!/bot$/.test(un)) bad('"username" must end with "bot" (for example "shop_bot").'); else cfg.username = un;
    cfg.description = isStr(raw.description || '', 0, 200) ? String(raw.description || '').trim() : (bad('"description" can be up to 200 characters.'), '');
    cfg.avatar = raw.avatar ? String(raw.avatar) : '🤖';
    if (cfg.avatar.length > 600) bad('"avatar" is too long. Use one emoji or an https image link.');
    else if (/^https?:/i.test(cfg.avatar) && !isUrl(cfg.avatar)) bad('"avatar" link is not valid.');
    cfg.greeting = isStr(raw.greeting || '', 0, 1500) ? String(raw.greeting || 'Hi {{user.name}}! 👋 I\'m {{bot.name}}. Type /help to see what I can do.') : (bad('"greeting" is too long (max 1500).'), '');
    cfg.fallback = isStr(raw.fallback || '', 0, 1000) ? String(raw.fallback || 'Sorry, I didn\'t understand that. Type /help to see what I can do.') : (bad('"fallback" is too long (max 1000).'), '');
    cfg.admins = cleanArr(raw.admins, 10).map(a => String(a).replace(/^@/, '').toLowerCase()).filter(a => /^[a-z0-9_.]{1,30}$/.test(a));

    // reserved commands depend on enabled features
    const store = raw.store && raw.store.enabled !== false && raw.store.products, dl = raw.downloads && raw.downloads.enabled !== false && raw.downloads.files, grp = raw.group && raw.group.enabled !== false;
    const reserved = new Set([...RESERVED.admin, ...(store ? RESERVED.store : []), ...(dl ? RESERVED.downloads : []), ...(grp ? RESERVED.group : [])]);

    // custom commands
    cfg.commands = [];
    cleanArr(raw.commands, 60).forEach((c, i) => {
      const w = 'commands[' + i + ']';
      if (!c || typeof c !== 'object') { bad(w + ' must be an object.'); return; }
      const cm = String(c.command || '').toLowerCase();
      if (!/^\/[a-z0-9_]{1,32}$/.test(cm)) { bad(w + ': "command" must look like /price (letters, numbers, _).'); return; }
      if (reserved.has(cm)) { bad(w + ': ' + cm + ' is a built-in command for an enabled feature. Choose another name.'); return; }
      if (!isStr(c.reply, 1, 3000)) { bad(w + ' (' + cm + '): "reply" is required (max 3000 characters).'); return; }
      cfg.commands.push({ command: cm, reply: String(c.reply), description: String(c.description || '').slice(0, 80), adminOnly: !!c.adminOnly, file: c.file ? String(c.file) : '' });
    });
    if (new Set(cfg.commands.map(c => c.command)).size !== cfg.commands.length) bad('Two commands have the same name.');

    // keywords
    cfg.keywords = [];
    cleanArr(raw.keywords, 150).forEach((k, i) => {
      const w = 'keywords[' + i + ']';
      if (!k || !Array.isArray(k.match) || !k.match.length) { bad(w + ': "match" must be a list of words or phrases.'); return; }
      if (!isStr(k.reply, 1, 3000)) { bad(w + ': "reply" is required.'); return; }
      cfg.keywords.push({ match: k.match.slice(0, 15).map(x => String(x).toLowerCase().trim()).filter(Boolean), reply: String(k.reply), exact: !!k.exact });
    });

    // AI
    const a = raw.ai || {};
    cfg.ai = { enabled: !!a.enabled, mode: a.mode === 'always' ? 'always' : 'fallback', persona: String(a.persona || '').slice(0, 2500), knowledge: String(a.knowledge || '').slice(0, 9000), groupMode: a.groupMode === 'off' ? 'off' : 'mention', maxChars: Math.min(1500, Math.max(100, Number(a.maxChars) || 500)), perUserPerMinute: Math.min(30, Math.max(1, Number(a.perUserPerMinute) || 8)), language: String(a.language || 'auto').slice(0, 20) };
    if (a.persona && String(a.persona).length > 2500) warn('ai.persona was cut to 2500 characters.');
    if (a.knowledge && String(a.knowledge).length > 9000) warn('ai.knowledge was cut to 9000 characters.');
    if (cfg.ai.enabled && !cfg.ai.persona) warn('ai.persona is empty — add one sentence describing how the bot should behave.');

    // store
    const s = raw.store || {};
    cfg.store = { enabled: false };
    if (raw.store && s.enabled !== false) {
      const prods = [];
      cleanArr(s.products, 100).forEach((p, i) => {
        const w = 'store.products[' + i + ']';
        if (!p || !/^[a-z0-9_-]{1,20}$/i.test(String(p.id || ''))) { bad(w + ': "id" must be 1–20 letters, numbers, - or _ .'); return; }
        if (!isStr(p.name, 1, 80)) { bad(w + ': "name" is required.'); return; }
        if (!isNum(p.price) || p.price < 0) { bad(w + ' (' + p.id + '): "price" must be a number like 2500.'); return; }
        if (p.image && !isUrl(p.image)) { bad(w + ': "image" must be an http(s) link.'); return; }
        prods.push({ id: String(p.id).toLowerCase(), name: String(p.name), price: Math.round(p.price * 100) / 100, description: String(p.description || '').slice(0, 400), image: p.image ? String(p.image) : '', stock: (p.stock === undefined || p.stock === null) ? null : Math.max(0, Math.floor(Number(p.stock) || 0)), category: String(p.category || '').slice(0, 30) });
      });
      if (new Set(prods.map(p => p.id)).size !== prods.length) bad('store.products: two products have the same id.');
      if (!prods.length) bad('store.products: add at least one product (or set "enabled": false).');
      const codes = cleanArr(s.discountCodes, 30).map((d, i) => { if (!d || !/^[A-Za-z0-9_-]{2,20}$/.test(String(d.code || ''))) { bad('store.discountCodes[' + i + ']: "code" must be 2–20 letters/numbers.'); return null; } if (!(isNum(d.percent) && d.percent > 0 && d.percent <= 100) && !(isNum(d.amount) && d.amount > 0)) { bad('store.discountCodes[' + i + ']: use "percent" (1–100) or "amount".'); return null; } return { code: String(d.code).toUpperCase(), percent: isNum(d.percent) ? d.percent : 0, amount: isNum(d.amount) ? d.amount : 0, maxUses: isNum(d.maxUses) ? Math.floor(d.maxUses) : 0, used: 0 }; }).filter(Boolean);
      cfg.store = { enabled: true, currency: String(s.currency || 'NGN').slice(0, 6), products: prods, deliveryFee: isNum(s.deliveryFee) ? Math.max(0, s.deliveryFee) : 0, freeDeliveryOver: isNum(s.freeDeliveryOver) ? s.freeDeliveryOver : 0, discountCodes: codes, paymentInstructions: String(s.paymentInstructions || 'The seller will contact you to confirm payment.').slice(0, 1000), requireContact: !!s.requireContact, thankYou: String(s.thankYou || 'Thank you for your order! 🎉').slice(0, 500) };
    }

    // downloads
    const d = raw.downloads || {};
    cfg.downloads = { enabled: false };
    if (raw.downloads && d.enabled !== false) {
      const files = [];
      cleanArr(d.files, 60).forEach((f, i) => {
        const w = 'downloads.files[' + i + ']';
        if (!f || !/^[a-z0-9_-]{1,24}$/i.test(String(f.id || ''))) { bad(w + ': "id" must be 1–24 letters, numbers, - or _ .'); return; }
        if (!isUrl(f.url)) { bad(w + ' (' + f.id + '): "url" must be an http(s) link to the file.'); return; }
        files.push({ id: String(f.id).toLowerCase(), title: String(f.title || f.id).slice(0, 80), url: String(f.url), description: String(f.description || '').slice(0, 200), type: String(f.type || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) });
      });
      if (new Set(files.map(f => f.id)).size !== files.length) bad('downloads.files: two files have the same id.');
      cfg.downloads = { enabled: true, files, allowUrlDownload: !!d.allowUrlDownload, allowedDomains: cleanArr(d.allowedDomains, 30).map(x => String(x).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')).filter(Boolean), allowedTypes: cleanArr(d.allowedTypes, 20).map(x => String(x).toLowerCase().replace(/[^a-z0-9]/g, '')).filter(Boolean), maxMB: Math.min(50, Math.max(1, Number(d.maxMB) || 25)) };
      if (cfg.downloads.allowUrlDownload && !cfg.downloads.allowedDomains.length) bad('downloads.allowUrlDownload needs "allowedDomains" (for safety). Example: ["example.com"].');
      if (!files.length && !cfg.downloads.allowUrlDownload) bad('downloads: add at least one file, or turn on allowUrlDownload.');
    }

    // group
    const g = raw.group || {};
    cfg.group = { enabled: false };
    if (raw.group && g.enabled !== false) {
      const sp = g.antiSpam || {};
      cfg.group = { enabled: true, welcome: String(g.welcome || 'Welcome {{user.name}}! 👋 Please read the /rules.').slice(0, 1000), rules: String(g.rules || 'Be kind. No spam. No scams.').slice(0, 2000), blockLinks: !!g.blockLinks, allowedLinks: cleanArr(g.allowedLinks, 30).map(x => String(x).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')).filter(Boolean), bannedWords: cleanArr(g.bannedWords, 200).map(x => String(x).toLowerCase().trim()).filter(Boolean), antiSpam: { enabled: sp.enabled !== false, maxMessages: Math.min(30, Math.max(2, Number(sp.maxMessages) || 6)), perSeconds: Math.min(120, Math.max(3, Number(sp.perSeconds) || 10)) }, warnLimit: Math.min(10, Math.max(1, Number(g.warnLimit) || 3)), action: g.action === 'remove' ? 'remove' : 'mute', muteMinutes: Math.min(10080, Math.max(1, Number(g.muteMinutes) || 30)) };
    }

    // mini app (.socioapp) opened with /app
    const ap = raw.app || null; cfg.app = null;
    if (ap) { if (!/^[a-z0-9-]{3,30}$/.test(String(ap.slug || ''))) bad('app.slug must be 3–30 letters, numbers or - (the slug of your .socioapp).'); else cfg.app = { slug: String(ap.slug).toLowerCase(), title: String(ap.title || 'Open app').slice(0, 60) }; }

    // automation (coming soon)
    if (raw.automation) warn('"automation" is coming soon and is ignored for now.');

    if (!cfg.ai.enabled && !cfg.commands.length && !cfg.keywords.length && !cfg.store.enabled && !cfg.downloads.enabled && !cfg.group.enabled) warn('This bot has no features yet — it will only send the greeting and fallback message.');
    return { ok: errors.length === 0, errors, warnings, cfg: errors.length ? null : cfg };
  }

  /* ---------- .socioapp (mini app written in HTML) ---------- */
  const APP_MAX = 300 * 1024;
  function validateApp(text) {
    const errors = [], warnings = [];
    if (typeof text !== 'string' || !text.trim()) return { ok: false, errors: ['The file is empty.'], warnings };
    if (text.length > APP_MAX) return { ok: false, errors: ['The app is too big (max 300 KB). Keep it to one HTML file.'], warnings };
    const t = text.replace(/^\uFEFF/, '').trimStart();
    const m = t.match(/^<!--\s*socioapp\s+(\{[\s\S]*?\})\s*-->/i);
    if (!m) return { ok: false, errors: ['The file must start with a manifest comment, for example:\n<!--socioapp {"name":"My App","slug":"my-app","icon":"🧩"} -->'], warnings };
    let mf; try { mf = JSON.parse(m[1]); } catch (e) { return { ok: false, errors: ['The manifest comment is not valid JSON: ' + e.message], warnings }; }
    if (!isStr(mf.name, 2, 40)) errors.push('manifest "name" is required (2–40 characters).');
    const slug = String(mf.slug || '').toLowerCase(); if (!/^[a-z0-9-]{3,30}$/.test(slug)) errors.push('manifest "slug" must be 3–30 letters, numbers or - .');
    const html = t.slice(m[0].length).trim(); if (!/<[a-z!][\s\S]*>/i.test(html)) errors.push('There is no HTML after the manifest.');
    (html.match(/<script[^>]+src=["']([^"']+)["']/gi) || []).forEach(x => { const u = (x.match(/src=["']([^"']+)["']/i) || [])[1] || ''; if (!/^https:\/\/(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net)\//i.test(u)) warnings.push('Script "' + u.slice(0, 60) + '" will be blocked. Only cdnjs.cloudflare.com and cdn.jsdelivr.net scripts are allowed.'); });
    if (/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource/.test(html)) warnings.push('Network requests are blocked inside mini apps. Use Socio.storage to save data and Socio.send() to talk to your bot.');
    if (/localStorage|sessionStorage|indexedDB|document\.cookie/.test(html)) warnings.push('Browser storage is not available in mini apps. Use Socio.storage.set / get instead.');
    if (errors.length) return { ok: false, errors, warnings };
    return { ok: true, errors, warnings, app: { name: String(mf.name).trim(), slug, icon: String(mf.icon || '🧩').slice(0, 8), description: String(mf.description || '').slice(0, 160), bot: mf.bot ? String(mf.bot).replace(/^@/, '').toLowerCase() : '', html: t.slice(m[0].length).replace(/^\s+/, '') } };
  }

  /* ---------- helpers ---------- */
  const get = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  function render(str, vars) {
    const now = new Date();
    const v = Object.assign({ time: now.toISOString().slice(11, 16) + ' UTC', date: now.toISOString().slice(0, 10) }, vars || {});
    return String(str).replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, p) => { const x = get(v, p); return x == null ? '' : String(x); });
  }
  function money(n, cur) { return (cur ? cur + ' ' : '') + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }); }
  function cartTotals(store, cart, code) {
    const lines = []; let subtotal = 0;
    Object.keys(cart || {}).forEach(id => { const p = store.products.find(x => x.id === id); const q = Math.max(0, Math.floor(cart[id])); if (!p || !q) return; const t = Math.round(p.price * q * 100) / 100; subtotal += t; lines.push({ id, name: p.name, qty: q, price: p.price, total: t }); });
    let discount = 0, dc = null;
    if (code) { dc = (store.discountCodes || []).find(c => c.code === String(code).toUpperCase()); if (dc && (!dc.maxUses || dc.used < dc.maxUses)) discount = dc.percent ? Math.round(subtotal * dc.percent) / 100 : Math.min(subtotal, dc.amount); else dc = null; }
    const after = Math.max(0, subtotal - discount);
    const delivery = lines.length && !(store.freeDeliveryOver && after >= store.freeDeliveryOver) ? (store.deliveryFee || 0) : 0;
    return { lines, subtotal, discount, delivery, total: Math.round((after + delivery) * 100) / 100, code: dc ? dc.code : '' };
  }
  function matchKeyword(cfg, text) {
    const t = ' ' + String(text).toLowerCase().replace(/[^\p{L}\p{N}\s']/gu, ' ').replace(/\s+/g, ' ').trim() + ' ';
    for (const k of cfg.keywords || []) for (const m of k.match) { if (k.exact ? t.trim() === m : t.includes(' ' + m + ' ') || (m.length > 3 && t.includes(m))) return k; }
    return null;
  }
  const URL_RE = /\b((?:https?:\/\/|www\.)[^\s<>"']+|(?:[a-z0-9-]+\.)+(?:com|net|org|io|co|ng|me|app|xyz|info|biz|link|ly|gl|tk|ru|top|site|online|shop|store|live)\b[^\s<>"']*)/gi;
  function findLinks(text) { return String(text).match(URL_RE) || []; }
  function hostOf(u) { try { return new URL(/^https?:/i.test(u) ? u : 'http://' + u).hostname.replace(/^www\./, '').toLowerCase(); } catch (e) { return ''; } }
  function linkAllowed(u, allowed) { const h = hostOf(u); return (allowed || []).some(a => h === a || h.endsWith('.' + a)); }
  function bannedWord(text, words) { const t = ' ' + String(text).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ') + ' '; return (words || []).find(w => t.includes(' ' + w + ' ') || (w.length > 4 && t.includes(w))) || null; }
  const emojiAvatar = (e) => 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#1f2937"/><text x="50" y="50" font-size="54" text-anchor="middle" dominant-baseline="central">' + String(e).replace(/[<>&]/g, '').slice(0, 4) + '</text></svg>');

  return { VERSION: 1, MAX_BYTES, RESERVED, validate, validateApp, render, money, cartTotals, matchKeyword, findLinks, linkAllowed, hostOf, bannedWord, emojiAvatar };
});
