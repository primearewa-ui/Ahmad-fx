// /api/bot — Socio bot server.
// Needs (server env): SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, AI_API_KEY, AI_MODEL
// Optional: BOT_WEBHOOK_SECRET (for the Supabase Database Webhook = bots that answer even if nobody's app is open), BOT_LIMIT
const crypto = require('crypto');
const core = require('../../public/assets/sociobot-core.js');
const { db, authUser, adminCreateUser, adminDeleteUser, enc } = require('./lib/db');
const eng = require('./lib/engine');

const json = (code, obj) => ({ statusCode: code, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) });
const BOT_LIMIT = () => 2;

async function isBanned(uid) { const b = await db.one('banned_users', 'user_id=eq.' + uid + '&select=until'); return !!(b && (!b.until || Date.parse(b.until) > Date.now())); }
async function isSiteAdmin(uid) { return !!(await db.one('admins', 'user_id=eq.' + uid + '&select=user_id')); }
async function profile(uid) { return db.one('profiles', 'id=eq.' + uid + '&select=id,username,name,deactivated'); }
async function ownBot(uid, botId) { const b = await db.one('bots', 'id=eq.' + enc(botId)); if (!b) throw new Error('Bot not found.'); if (b.owner_id !== uid && !(await isSiteAdmin(uid))) throw new Error('This is not your bot.'); return b; }
async function claim(key) { try { const r = await db.insert('bot_processed', { key }, { ignore: true }); return Array.isArray(r) && r.length > 0; } catch (e) { return true; } }

/* ---------- run bots for a message ---------- */
async function processDM(msgId, expectSender) {
  const msg = await db.one('messages', 'id=eq.' + msgId); if (!msg) return { skipped: 'no message' };
  if (expectSender && msg.sender_id !== expectSender) throw new Error('Not your message.');
  const bot = await db.one('bots', 'bot_user_id=eq.' + msg.recipient_id + '&enabled=eq.true'); if (!bot) return { skipped: 'not a bot' };
  if (msg.sender_id === bot.bot_user_id) return { skipped: 'own message' };
  if (await isBanned(bot.owner_id)) return { skipped: 'owner banned' };
  if (!(await claim('dm:' + msg.id))) return { skipped: 'already handled' };
  const user = await profile(msg.sender_id); if (!user) return { skipped: 'no user' };
  await eng.handleDM(bot, user, msg); return { handled: true };
}
async function processGroup(msgId, expectSender) {
  const msg = await db.one('group_messages', 'id=eq.' + msgId); if (!msg) return { skipped: 'no message' };
  if (expectSender && msg.sender_id !== expectSender) throw new Error('Not your message.');
  const members = await db.select('group_members', 'group_id=eq.' + msg.group_id + '&select=user_id');
  const ids = members.map(m => m.user_id).filter(id => id !== msg.sender_id); if (!ids.length) return { skipped: 'empty' };
  const bots = await db.select('bots', 'bot_user_id=in.(' + ids.join(',') + ')&enabled=eq.true'); if (!bots.length) return { skipped: 'no bots' };
  const group = await db.one('chat_groups', 'id=eq.' + msg.group_id); const user = await profile(msg.sender_id); if (!group || !user) return { skipped: 'no group' };
  const senderIsBot = await db.one('bots', 'bot_user_id=eq.' + msg.sender_id + '&select=id'); if (senderIsBot) return { skipped: 'bot message' };
  let n = 0;
  for (const bot of bots) { if (await isBanned(bot.owner_id)) continue; if (!(await claim('g:' + bot.id + ':' + msg.id))) continue; try { await eng.handleGroup(bot, user, msg, group); n++; } catch (e) { console.error('group bot', bot.username, e.message); } }
  return { handled: n };
}

/* ---------- deploy / update ---------- */
const randomPw = () => crypto.randomBytes(24).toString('base64url') + 'aA1!';
async function avatarFor(cfg) { return /^https?:/i.test(cfg.avatar) ? cfg.avatar : core.emojiAvatar(cfg.avatar); }

async function deploy(user, source, botId) {
  if (await isBanned(user.id)) throw new Error('Your account is suspended.');
  const v = core.validate(source); if (!v.ok) { const e = new Error('The .sociobot file has problems:\n• ' + v.errors.join('\n• ')); e.errors = v.errors; throw e; }
  const cfg = v.cfg; const avatar = await avatarFor(cfg);
  if (botId) {
    const b = await ownBot(user.id, botId);
    if (b.username !== cfg.username) throw new Error('A bot’s username can’t be changed (this bot is @' + b.username + '). Keep "username": "' + b.username + '" in your file.');
    // keep order/stock-related runtime counters
    if (b.config && b.config.store && cfg.store.enabled) cfg.store.discountCodes.forEach(c => { const old = (b.config.store.discountCodes || []).find(o => o.code === c.code); if (old) c.used = old.used || 0; });
    await db.update('profiles', 'id=eq.' + b.bot_user_id, { name: cfg.name, bio: cfg.description, avatar_url: avatar });
    await db.update('bots', 'id=eq.' + b.id, { name: cfg.name, config: cfg, updated_at: new Date().toISOString() });
    return { bot: { id: b.id, username: b.username, name: cfg.name }, warnings: v.warnings, updated: true };
  }
  const mine = await db.select('bots', 'owner_id=eq.' + user.id + '&select=id'); if (mine.length >= BOT_LIMIT()) throw new Error('You can have up to ' + BOT_LIMIT() + ' bots. Delete one first.');
  const taken = await db.one('profiles', 'username=ilike.' + enc(cfg.username) + '&select=id'); if (taken) throw new Error('The username @' + cfg.username + ' is already taken. Change "username" in your file.');
  const au = await adminCreateUser(cfg.username + '@bots.socio.example', randomPw(), { username: cfg.username, name: cfg.name, is_bot: true });
  try {
    await db.update('profiles', 'id=eq.' + au.id, { username: cfg.username, name: cfg.name, bio: cfg.description, avatar_url: avatar, is_bot: true });
    const [row] = await db.insert('bots', { owner_id: user.id, bot_user_id: au.id, username: cfg.username, name: cfg.name, config: cfg, enabled: true });
    return { bot: { id: row.id, username: row.username, name: row.name }, warnings: v.warnings };
  } catch (e) { await adminDeleteUser(au.id); throw new Error(/duplicate|unique/i.test(e.message) ? 'The username @' + cfg.username + ' is already taken.' : e.message); }
}

/* ---------- dashboard ---------- */
async function dashboard(user, botId) {
  const b = await ownBot(user.id, botId);
  const [users, orders] = await Promise.all([db.select('bot_users', 'bot_id=eq.' + b.id + '&order=last_seen.desc&limit=100'), db.select('bot_orders', 'bot_id=eq.' + b.id + '&order=id.desc&limit=100')]);
  const ids = [...users.map(u => u.user_id), ...orders.map(o => o.buyer_id)]; const nm = {};
  if (ids.length) (await db.select('profiles', 'id=in.(' + [...new Set(ids)].join(',') + ')&select=id,username,name')).forEach(p => { nm[p.id] = p; });
  const rev = orders.filter(o => ['confirmed', 'paid', 'shipped', 'delivered'].includes(o.status)).reduce((s, o) => s + Number(o.total), 0);
  return { bot: { id: b.id, username: b.username, name: b.name, enabled: b.enabled, config: b.config, created_at: b.created_at, bot_user_id: b.bot_user_id },
    stats: { users: users.length, banned: users.filter(u => u.banned).length, messages: users.reduce((s, u) => s + (u.msgs || 0), 0), orders: orders.length, pending: orders.filter(o => o.status === 'pending').length, revenue: rev, currency: (b.config.store || {}).currency || '' },
    users: users.map(u => ({ user_id: u.user_id, username: (nm[u.user_id] || {}).username || '?', name: (nm[u.user_id] || {}).name || '', msgs: u.msgs, banned: u.banned, last_seen: u.last_seen })),
    orders: orders.map(o => ({ id: o.id, buyer: (nm[o.buyer_id] || {}).username || '?', items: o.items, total: o.total, currency: o.currency, status: o.status, contact: o.contact, created_at: o.created_at, code: o.code })) };
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'POST only' });
  if (!db.configured()) return json(500, { error: 'The bot server is not set up. Add SUPABASE_SERVICE_ROLE_KEY (Supabase → Project Settings → API → service_role) to your server environment / .env, then restart or redeploy.' });
  let body; try { body = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Bad JSON' }); }
  const h = event.headers || {};

  try {
    /* ----- Supabase Database Webhook (optional, makes bots work even if nobody's app is open) ----- */
    const secret = h['x-socio-secret'] || h['X-Socio-Secret'];
    if (secret) {
      if (!process.env.BOT_WEBHOOK_SECRET || secret !== process.env.BOT_WEBHOOK_SECRET) return json(401, { error: 'Bad secret' });
      const rec = body.record || {}; if (body.type !== 'INSERT' || !rec.id) return json(200, { ok: true, skipped: true });
      if (body.table === 'messages') return json(200, await processDM(rec.id));
      if (body.table === 'group_messages') return json(200, await processGroup(rec.id));
      return json(200, { ok: true, skipped: true });
    }

    const token = (h.authorization || h.Authorization || '').replace(/^Bearer\s+/i, '');
    const au = await authUser(token); if (!au) return json(401, { error: 'Sign in first.' });
    const act = body.action;

    if (act === 'reply') {
      if (!body.messageId) return json(400, { error: 'messageId needed' });
      return json(200, body.kind === 'group' ? await processGroup(body.messageId, au.id) : await processDM(body.messageId, au.id));
    }
    if (act === 'deploy') return json(200, Object.assign({ ok: true }, await deploy(au, String(body.source || ''), null)));
    if (act === 'update') return json(200, Object.assign({ ok: true }, await deploy(au, String(body.source || ''), body.botId)));
    if (act === 'remove') { const b = await ownBot(au.id, body.botId); await adminDeleteUser(b.bot_user_id); return json(200, { ok: true }); }
    if (act === 'setkey') { const b = await ownBot(au.id, body.botId); const k = String(body.key || '').trim(); if (k.length < 20 || k.length > 400 || /\s/.test(k)) return json(400, { error: 'That does not look like an AI API key.' }); await db.insert('bot_secrets', { bot_id: b.id, owner_id: b.owner_id, ai_key: require('./lib/secret').seal(k), updated_at: new Date().toISOString() }, { onConflict: 'bot_id', merge: true }); return json(200, { ok: true, hasKey: true }); }
    if (act === 'clearkey') { const b = await ownBot(au.id, body.botId); await db.del('bot_secrets', 'bot_id=eq.' + b.id); return json(200, { ok: true, hasKey: false }); }
    if (act === 'haskey') { const b = await ownBot(au.id, body.botId); const r = await db.one('bot_secrets', 'bot_id=eq.' + b.id + '&select=updated_at'); return json(200, { ok: true, hasKey: !!r, updated_at: r ? r.updated_at : null }); }
    if (act === 'chatlog') { const b = await ownBot(au.id, body.botId); const uid = String(body.userId || ''); if (!/^[0-9a-f-]{36}$/i.test(uid)) return json(400, { error: 'Bad user.' }); const rows = await db.select('messages', 'or=(and(sender_id.eq.' + uid + ',recipient_id.eq.' + b.bot_user_id + '),and(sender_id.eq.' + b.bot_user_id + ',recipient_id.eq.' + uid + '))&kind=eq.text&order=id.desc&limit=60&select=id,sender_id,body,created_at'); return json(200, { ok: true, messages: (rows || []).reverse().map(m => ({ id: m.id, from: m.sender_id === uid ? 'user' : 'bot', text: m.body, at: m.created_at })) }); }
    if (act === 'toggle') { const b = await ownBot(au.id, body.botId); await db.update('bots', 'id=eq.' + b.id, { enabled: !!body.enabled }); return json(200, { ok: true }); }
    if (act === 'dashboard') return json(200, await dashboard(au, body.botId));
    if (act === 'broadcast') { const b = await ownBot(au.id, body.botId); const t = String(body.text || '').trim(); if (!t) return json(400, { error: 'Write a message first.' }); return json(200, { ok: true, sent: await eng.broadcast(b, t.slice(0, 1000)) }); }
    if (act === 'order') { const b = await ownBot(au.id, body.botId); const st = String(body.status || '').toLowerCase(); if (!eng.ORDER_STATUS.includes(st)) return json(400, { error: 'Bad status' }); const o = await db.one('bot_orders', 'id=eq.' + parseInt(body.orderId, 10) + '&bot_id=eq.' + b.id); if (!o) return json(404, { error: 'Order not found' }); await db.update('bot_orders', 'id=eq.' + o.id, { status: st, updated_at: new Date().toISOString() }); await eng.sendDM(b, o.buyer_id, [{ text: '📦 Your order #' + o.id + ' is now: ' + st }]); return json(200, { ok: true }); }
    if (act === 'banuser') { const b = await ownBot(au.id, body.botId); await db.update('bot_users', 'bot_id=eq.' + b.id + '&user_id=eq.' + enc(body.userId), { banned: !!body.banned }); return json(200, { ok: true }); }
    return json(400, { error: 'Unknown action' });
  } catch (e) { console.error('bot error', e.message); return json(e.status && e.status < 500 ? e.status : 400, { error: e.message, errors: e.errors }); }
};
