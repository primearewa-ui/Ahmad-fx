/* =====================================================================
   Socio — BOTS (.sociobot) and MINI APPS (.socioapp)
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Socio, $ = S.$, esc = S.esc, say = S.say, Core = window.SocioBotCore;

  const token = async () => { const { data } = await sb.auth.getSession(); return (data && data.session && data.session.access_token) || ''; };
  async function api(action, payload) {
    const r = await fetch('/api/bot', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await token() }, body: JSON.stringify(Object.assign({ action }, payload || {})) });
    const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.error || 'The bot server did not answer (' + r.status + ').'); e.errors = j.errors; throw e; } return j;
  }
  S.botApi = api;
  const readFile = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result || '')); r.onerror = () => rej(new Error('Could not read the file.')); r.readAsText(f); });
  const saveText = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type || 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1200); };
  const feats = c => [c.ai && c.ai.enabled && '🤖 AI', c.store && c.store.enabled && '🛍️ Store', c.downloads && c.downloads.enabled && '📁 Files', c.group && c.group.enabled && '🛡️ Groups', c.app && '🧩 App', (c.commands || []).length && ('/ ' + c.commands.length + ' commands'), (c.keywords || []).length && ('💬 ' + c.keywords.length + ' keywords')].filter(Boolean);

  /* ---------- starter templates ---------- */
  const TEMPLATES = {
    'ai-assistant': { sociobot: 1, name: 'Helper Bot', username: 'helper_bot', description: 'Ask me anything — powered by Gemini.', avatar: '🤖', greeting: 'Hi {{user.name}}! 👋 I\'m {{bot.name}}. Ask me anything.', ai: { enabled: true, mode: 'fallback', persona: 'You are a friendly, concise assistant. Answer clearly and say so when you are not sure.', knowledge: '', maxChars: 500 }, commands: [{ command: '/about', description: 'About this bot', reply: 'I\'m {{bot.name}}, an AI assistant on Socio.' }] },
    'store': { sociobot: 1, name: 'Mini Shop', username: 'mini_shop_bot', description: 'Order from my shop in chat.', avatar: '🛍️', greeting: 'Welcome to {{bot.name}}, {{user.name}}! Type /products to browse.', ai: { enabled: true, persona: 'You are a helpful shop assistant. Be short and friendly. Help customers choose products and use /add and /checkout.', maxChars: 400 }, store: { currency: 'NGN', deliveryFee: 1500, freeDeliveryOver: 20000, requireContact: true, paymentInstructions: 'Pay to: Bank XYZ · 0123456789 · Your Name. Send the receipt to this chat.', discountCodes: [{ code: 'WELCOME10', percent: 10 }], products: [{ id: 'tee', name: 'Classic T-shirt', price: 6500, stock: 20, description: 'Soft cotton, sizes S–XL.', category: 'Clothing' }, { id: 'cap', name: 'Socio Cap', price: 4000, stock: 15, category: 'Clothing' }] }, keywords: [{ match: ['delivery', 'shipping'], reply: 'We deliver in 2–3 days. Delivery costs NGN 1,500 (free over NGN 20,000).' }] },
    'file-bot': { sociobot: 1, name: 'File Bot', username: 'file_bot', description: 'Get my guides and files.', avatar: '📁', greeting: 'Hi {{user.name}}! Type /files to see what I have.', downloads: { files: [{ id: 'guide', title: 'Starter guide', type: 'pdf', url: 'https://example.com/guide.pdf', description: 'A short PDF guide' }] } },
    'group-manager': { sociobot: 1, name: 'Group Guard', username: 'group_guard_bot', description: 'Keeps your group clean.', avatar: '🛡️', group: { welcome: 'Welcome {{user.name}}! 👋 Please read /rules.', rules: '1. Be kind\n2. No spam\n3. No scams or fake giveaways', blockLinks: true, allowedLinks: [], bannedWords: ['free money', 'giveaway scam'], antiSpam: { maxMessages: 6, perSeconds: 10 }, warnLimit: 3, action: 'mute', muteMinutes: 30 }, ai: { enabled: true, groupMode: 'mention', persona: 'You are the helpful group assistant.' } },
  };
  const APP_TEMPLATE = `<!--socioapp {"name":"Tip Counter","slug":"tip-counter","icon":"💡","description":"A tiny demo app","bot":""} -->
<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  body{font-family:system-ui,sans-serif;margin:0;padding:24px;background:#111827;color:#fff;text-align:center}
  button{font-size:1.1rem;padding:12px 22px;border:0;border-radius:12px;background:#38bdf8;color:#000;font-weight:700;cursor:pointer}
  h1{margin-top:8px}
</style></head>
<body>
  <h1 id="hi">Hello 👋</h1>
  <p>You pressed the button <strong id="n">0</strong> times.</p>
  <button id="b">Press me</button>
<script>
  let n = 0;
  Socio.ready(async (user) => {
    document.getElementById('hi').textContent = 'Hello ' + (user.name || user.username) + ' 👋';
    n = Number(await Socio.storage.get('count')) || 0;      // saved for this user
    document.getElementById('n').textContent = n;
  });
  document.getElementById('b').onclick = async () => {
    n++; document.getElementById('n').textContent = n;
    await Socio.storage.set('count', n);
    if (n === 5) Socio.toast('5 presses! 🎉');
  };
</script>
</body></html>
`;
  S.TEMPLATES = TEMPLATES;

  /* =====================================================================
     BOTS & APPS PAGE
     ===================================================================== */
  S.botsPage = async function (pg, sub, show) {
    let tab = sub && ['discover', 'mine', 'create', 'apps'].includes(sub) ? sub : (S._botsTab || 'discover'); S._botsTab = tab;
    const render = async () => {
      pg.innerHTML = '<h2>Bots &amp; Apps</h2><p class="muted-line">Chat with bots, build your own with a <code>.sociobot</code> file, or publish mini apps with a <code>.socioapp</code> file.</p>' +
        '<div class="sx-tabs">' + [['discover', 'Discover'], ['mine', 'My bots'], ['create', 'Create a bot'], ['apps', 'Mini apps']].map(t => '<button data-t="' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + t[1] + '</button>').join('') + '</div><div id="bt-body"></div>';
      pg.querySelectorAll('.sx-tabs button').forEach(b => b.onclick = () => { tab = S._botsTab = b.dataset.t; render(); });
      const body = $('bt-body');
      try { await ({ discover, mine, create, apps })[tab](body, render); } catch (e) { body.innerHTML = '<div class="empty-state">' + esc(e.message) + '</div>'; }
    };
    render();
  };

  /* ----- discover ----- */
  async function discover(body) {
    body.innerHTML = '<p class="muted-line">Loading…</p>';
    const { data, error } = await sb.rpc('list_bots'); if (error) throw new Error(/function|does not exist/i.test(error.message) ? 'Run supabase-v11-upgrade.sql first (bots tables are missing).' : error.message);
    if (!data.length) { body.innerHTML = '<div class="empty-state">No bots yet. Be the first — open “Create a bot”.</div>'; return; }
    body.innerHTML = data.map(b => '<div class="hub-card dev bot-card"><img class="bot-av" src="' + esc(b.avatar_url || '/assets/logo.svg') + '" alt=""><div style="flex:1;min-width:0"><strong>' + esc(b.name) + ' <span class="sx-badge answered">BOT</span></strong><small>@' + esc(b.username) + ' · by @' + esc(b.owner_username || '?') + '</small><small>' + esc(b.description || '') + '</small></div>' +
      '<button class="btn" data-chat="' + esc(b.username) + '">Chat</button>' + (b.app_slug ? '<button class="btn btn-secondary" data-app="' + esc(b.app_slug) + '">App</button>' : '') + '</div>').join('');
    body.querySelectorAll('[data-chat]').forEach(b => b.onclick = () => { if (S.closeHub) S.closeHub(); messageFriend(b.dataset.chat); });
    body.querySelectorAll('[data-app]').forEach(b => b.onclick = () => S.openApp(b.dataset.app));
  }

  /* ----- my bots ----- */
  async function mine(body, render) {
    body.innerHTML = '<p class="muted-line">Loading…</p>';
    const { data, error } = await sb.from('bots').select('id,username,name,enabled,created_at,config').order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    if (!data.length) { body.innerHTML = '<div class="empty-state">You have no bots yet. Open “Create a bot” and upload a <code>.sociobot</code> file.</div>'; return; }
    body.innerHTML = data.map(b => '<button class="hub-link" data-id="' + b.id + '"><i class="fa-solid fa-robot"></i><span><strong>' + esc(b.name) + ' · @' + esc(b.username) + '</strong><small>' + (b.enabled ? '🟢 online' : '⚪ paused') + ' · ' + esc(feats(b.config).join(' · ') || 'no features') + '</small></span><i class="fa-solid fa-chevron-right"></i></button>').join('');
    body.querySelectorAll('[data-id]').forEach(b => b.onclick = () => dashboard(body, b.dataset.id, render));
  }
  async function dashboard(body, id, back) {
    body.innerHTML = '<p class="muted-line">Loading dashboard…</p>';
    let d; try { d = await api('dashboard', { botId: id }); } catch (e) { body.innerHTML = '<div class="empty-state">' + esc(e.message) + '</div>'; return; }
    const b = d.bot, st = d.stats, store = b.config.store && b.config.store.enabled;
    const money = n => Core.money(n, st.currency);
    body.innerHTML = '<button class="btn btn-secondary" id="bd-back"><i class="fa-solid fa-arrow-left"></i> My bots</button>' +
      '<div class="hub-card dev" style="margin-top:12px"><div><h3>' + esc(b.name) + ' <small>@' + esc(b.username) + '</small></h3><small>' + esc(feats(b.config).join(' · ')) + '</small></div><label class="setting-row" style="border:0;padding:0"><span>' + (b.enabled ? 'Online' : 'Paused') + '</span><input type="checkbox" id="bd-on"' + (b.enabled ? ' checked' : '') + '></label></div>' +
      '<div class="dash-grid"><div class="dash-tile"><strong>' + st.users + '</strong><span>Users</span></div><div class="dash-tile"><strong>' + st.messages + '</strong><span>Messages</span></div>' + (store ? '<div class="dash-tile"><strong>' + st.orders + '</strong><span>Orders (' + st.pending + ' pending)</span></div><div class="dash-tile"><strong>' + esc(money(st.revenue)) + '</strong><span>Revenue</span></div>' : '') + '<div class="dash-tile"><strong>' + st.banned + '</strong><span>Banned</span></div></div>' +
      '<div class="st-row" style="margin:14px 0"><button class="btn" id="bd-chat">Chat with it</button><label class="btn btn-secondary">Update (.sociobot)<input type="file" id="bd-up" accept=".sociobot" hidden></label><button class="btn btn-secondary" id="bd-dl">Download .sociobot</button><button class="btn danger-btn" id="bd-del">Delete bot</button></div>' +
      '<h4 class="st-h" style="color:inherit">📣 Broadcast to all users</h4><form id="bd-bc" class="cmt-form"><input class="form-control" id="bd-bct" maxlength="1000" placeholder="Announcement…"><button class="btn" type="submit">Send</button></form>' +
      (store ? '<h4 class="st-h" style="color:inherit">🛒 Orders</h4>' + (d.orders.map(o => '<div class="hub-card"><p><span>#' + o.id + ' · @' + esc(o.buyer) + '</span><strong>' + esc(Core.money(o.total, o.currency)) + '</strong></p><small>' + esc(o.items.map(i => i.name + '×' + i.qty).join(', ')) + (o.contact ? ' · ' + esc(o.contact) : '') + '</small><div class="st-row"><select class="form-control" data-o="' + o.id + '">' + ['pending', 'confirmed', 'paid', 'shipped', 'delivered', 'cancelled'].map(s => '<option' + (s === o.status ? ' selected' : '') + '>' + s + '</option>').join('') + '</select></div></div>').join('') || '<div class="empty-state">No orders yet.</div>') : '') +
      '<h4 class="st-h" style="color:inherit">👥 Users</h4>' + (d.users.map(u => '<div class="hub-card dev"><div><strong>@' + esc(u.username) + '</strong><small>' + u.msgs + ' messages · ' + esc(S.ago(u.last_seen)) + '</small></div><button class="btn ' + (u.banned ? '' : 'btn-secondary') + '" data-ban="' + u.user_id + '" data-b="' + (u.banned ? 0 : 1) + '">' + (u.banned ? 'Unban' : 'Ban from bot') + '</button></div>').join('') || '<div class="empty-state">Nobody has used your bot yet.</div>');
    $('bd-back').onclick = back;
    $('bd-on').onchange = async e => { try { await api('toggle', { botId: id, enabled: e.target.checked }); say(e.target.checked ? 'Bot is online' : 'Bot paused'); } catch (x) { say(x.message); } };
    $('bd-chat').onclick = () => { if (S.closeHub) S.closeHub(); messageFriend(b.username); };
    $('bd-dl').onclick = () => saveText(b.username + '.sociobot', JSON.stringify(b.config, null, 2));
    $('bd-up').onchange = async e => { const f = e.target.files[0]; if (!f) return; await deployFile(f, id, () => dashboard(body, id, back)); };
    $('bd-del').onclick = () => confirmBox('Delete @' + b.username + '?', 'The bot, its users, orders and chat history are removed.', 'Delete', async () => { try { await api('remove', { botId: id }); say('Bot deleted'); back(); } catch (x) { say(x.message); } });
    $('bd-bc').onsubmit = async e => { e.preventDefault(); const t = $('bd-bct').value.trim(); if (!t) return; try { const r = await api('broadcast', { botId: id, text: t }); say('Sent to ' + r.sent + ' people'); $('bd-bct').value = ''; } catch (x) { say(x.message); } };
    body.querySelectorAll('[data-o]').forEach(s => s.onchange = async () => { try { await api('order', { botId: id, orderId: s.dataset.o, status: s.value }); say('Order updated · customer notified'); } catch (x) { say(x.message); } });
    body.querySelectorAll('[data-ban]').forEach(bt => bt.onclick = async () => { try { await api('banuser', { botId: id, userId: bt.dataset.ban, banned: bt.dataset.b === '1' }); dashboard(body, id, back); } catch (x) { say(x.message); } });
    if (S.botDashExtras) { try { S.botDashExtras(body, id, b, d, api); } catch (e) { console.warn(e); } }
  }

  /* ----- create ----- */
  async function deployFile(file, botId, done) {
    if (!/\.sociobot$/i.test(file.name)) { say('Only .sociobot files are allowed.'); return; }
    const text = await readFile(file), v = Core.validate(text);
    if (!v.ok) { S.sheet('Your .sociobot has problems', '<ul class="bt-err">' + v.errors.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul><p class="muted-line">Fix the file and upload it again. See SOCIOBOT-README.md.</p>', { cls: 'sx-wide' }); return; }
    try { say(botId ? 'Updating…' : 'Deploying…'); const r = await api(botId ? 'update' : 'deploy', { source: text, botId }); say('✅ @' + r.bot.username + (r.updated ? ' updated' : ' is online')); if (r.warnings && r.warnings.length) S.sheet('Deployed — with notes', '<ul>' + r.warnings.map(w => '<li>' + esc(w) + '</li>').join('') + '</ul>', { cls: 'sx-small' }); if (done) done(r); }
    catch (e) { S.sheet('Could not deploy', '<p style="white-space:pre-wrap">' + esc(e.message) + '</p>', { cls: 'sx-wide' }); }
  }
  async function create(body, render) {
    body.innerHTML = '<div class="hub-card"><h4>Upload a .sociobot file</h4><p class="muted-line">A <code>.sociobot</code> file is a small text file that describes your bot: its name, commands, AI, shop, files and group rules. No server needed — your bot runs on Socio 24/7.</p>' +
      '<label class="bt-drop" id="bt-drop"><i class="fa-solid fa-file-arrow-up"></i><span>Choose or drop a <strong>.sociobot</strong> file</span><input type="file" id="bt-file" accept=".sociobot" hidden></label><div id="bt-check"></div></div>' +
      '<h4 class="st-h" style="color:inherit">Start from a template</h4><div class="st-row">' + Object.keys(TEMPLATES).map(k => '<button class="btn btn-secondary" data-tpl="' + k + '">' + k + '.sociobot</button>').join('') + '</div><p class="muted-line">Download one, edit it in any text editor, then upload it here. The full guide is in <strong>SOCIOBOT-README.md</strong> (included with the app).</p>';
    body.querySelectorAll('[data-tpl]').forEach(b => b.onclick = () => saveText(b.dataset.tpl + '.sociobot', JSON.stringify(TEMPLATES[b.dataset.tpl], null, 2)));
    const check = async f => {
      const out = $('bt-check'); if (!f) return; if (!/\.sociobot$/i.test(f.name)) { out.innerHTML = '<p class="bt-bad">Only .sociobot files are allowed.</p>'; return; }
      const v = Core.validate(await readFile(f));
      if (!v.ok) { out.innerHTML = '<p class="bt-bad">This file has problems:</p><ul class="bt-err">' + v.errors.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>'; return; }
      out.innerHTML = '<div class="hub-card"><strong>' + esc(v.cfg.name) + '</strong> · @' + esc(v.cfg.username) + '<br><small>' + esc(feats(v.cfg).join(' · ') || 'No features yet') + '</small>' + (v.warnings.length ? '<ul>' + v.warnings.map(w => '<li class="muted-line">⚠️ ' + esc(w) + '</li>').join('') + '</ul>' : '') + '<div class="sx-actions"><button class="btn" id="bt-go">Deploy bot</button></div></div>';
      $('bt-go').onclick = async () => { $('bt-go').disabled = true; await deployFile(f, null, () => { S._botsTab = 'mine'; render(); }); $('bt-go').disabled = false; };
    };
    $('bt-file').onchange = e => check(e.target.files[0]);
    const dz = $('bt-drop'); dz.ondragover = e => { e.preventDefault(); dz.classList.add('over'); }; dz.ondragleave = () => dz.classList.remove('over'); dz.ondrop = e => { e.preventDefault(); dz.classList.remove('over'); check(e.dataTransfer.files[0]); };
  }

  /* ----- mini apps ----- */
  async function apps(body, render) {
    body.innerHTML = '<p class="muted-line">Loading…</p>';
    const { data, error } = await sb.from('socio_apps').select('id,slug,name,icon,description,owner_id,bot_id,enabled,updated_at').order('updated_at', { ascending: false }).limit(100);
    if (error) throw new Error(/relation|does not exist/i.test(error.message) ? 'Run supabase-v11-upgrade.sql first (apps table is missing).' : error.message);
    const mineApps = data.filter(a => a.owner_id === S.uid()), others = data.filter(a => a.owner_id !== S.uid() && a.enabled);
    body.innerHTML = '<div class="hub-card"><h4>Publish a mini app</h4><p class="muted-line">Write your app in plain HTML and save it with the <code>.socioapp</code> extension. It runs safely inside Socio and can talk to your bot.</p>' +
      '<label class="bt-drop" id="ap-drop"><i class="fa-solid fa-file-arrow-up"></i><span>Choose or drop a <strong>.socioapp</strong> file</span><input type="file" id="ap-file" accept=".socioapp" hidden></label><div class="st-row"><button class="btn btn-secondary" id="ap-tpl">Download starter .socioapp</button></div><div id="ap-check"></div></div>' +
      '<h4 class="st-h" style="color:inherit">Your apps</h4>' + (mineApps.map(a => '<div class="hub-card dev"><div><strong>' + esc(a.icon) + ' ' + esc(a.name) + '</strong><small>/' + esc(a.slug) + ' · ' + esc(a.description || '') + '</small></div><button class="btn" data-open="' + a.slug + '">Open</button><button class="btn btn-secondary" data-dl="' + a.id + '">Download</button><button class="btn danger-btn" data-del="' + a.id + '">Delete</button></div>').join('') || '<div class="empty-state">You haven’t published an app yet.</div>') +
      '<h4 class="st-h" style="color:inherit">Discover apps</h4>' + (others.map(a => '<div class="hub-card dev"><div><strong>' + esc(a.icon) + ' ' + esc(a.name) + '</strong><small>' + esc(a.description || '') + '</small></div><button class="btn" data-open="' + a.slug + '">Open</button></div>').join('') || '<div class="empty-state">No apps from other people yet.</div>');
    $('ap-tpl').onclick = () => saveText('tip-counter.socioapp', APP_TEMPLATE, 'text/html');
    body.querySelectorAll('[data-open]').forEach(b => b.onclick = () => S.openApp(b.dataset.open));
    body.querySelectorAll('[data-dl]').forEach(b => b.onclick = async () => { const { data: r } = await sb.from('socio_apps').select('*').eq('id', b.dataset.dl).single(); const a = r; saveText(a.slug + '.socioapp', '<!--socioapp ' + JSON.stringify({ name: a.name, slug: a.slug, icon: a.icon, description: a.description }) + ' -->\n' + a.html, 'text/html'); });
    body.querySelectorAll('[data-del]').forEach(b => b.onclick = () => confirmBox('Delete this app?', 'It disappears for everyone.', 'Delete', async () => { await sb.from('socio_apps').delete().eq('id', b.dataset.del); render(); }));
    const check = async f => {
      const out = $('ap-check'); if (!f) return; if (!/\.socioapp$/i.test(f.name)) { out.innerHTML = '<p class="bt-bad">Only .socioapp files are allowed.</p>'; return; }
      const v = Core.validateApp(await readFile(f));
      if (!v.ok) { out.innerHTML = '<p class="bt-bad">This file has problems:</p><ul class="bt-err">' + v.errors.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>'; return; }
      const a = v.app; const exists = mineApps.find(x => x.slug === a.slug);
      out.innerHTML = '<div class="hub-card"><strong>' + esc(a.icon) + ' ' + esc(a.name) + '</strong> · /' + esc(a.slug) + (exists ? ' <span class="sx-badge open">will update</span>' : '') + (v.warnings.length ? '<ul>' + v.warnings.map(w => '<li class="muted-line">⚠️ ' + esc(w) + '</li>').join('') + '</ul>' : '') + '<div class="sx-actions"><button class="btn" id="ap-go">' + (exists ? 'Update app' : 'Publish app') + '</button></div></div>';
      $('ap-go').onclick = async () => {
        let bot_id = null; if (a.bot) { const { data: b } = await sb.from('bots').select('id').eq('username', a.bot).maybeSingle(); if (!b) { say('Bot @' + a.bot + ' was not found among your bots.'); return; } bot_id = b.id; }
        const row = { owner_id: S.uid(), slug: a.slug, name: a.name, description: a.description, icon: a.icon, html: a.html, bot_id, enabled: true, updated_at: new Date().toISOString() };
        const q = exists ? await sb.from('socio_apps').update(row).eq('id', exists.id) : await sb.from('socio_apps').insert(row);
        if (q.error) { say(/duplicate|unique/i.test(q.error.message) ? 'The slug “' + a.slug + '” is taken. Change "slug" in your file.' : S.err(q.error)); return; }
        say('✅ App published'); render();
      };
    };
    $('ap-file').onchange = e => check(e.target.files[0]);
    const dz = $('ap-drop'); dz.ondragover = e => { e.preventDefault(); dz.classList.add('over'); }; dz.ondragleave = () => dz.classList.remove('over'); dz.ondrop = e => { e.preventDefault(); dz.classList.remove('over'); check(e.dataTransfer.files[0]); };
  }

  /* =====================================================================
     MINI APP RUNTIME (sandboxed iframe, no access to your Socio session)
     ===================================================================== */
  const CSP = "default-src 'none'; script-src 'unsafe-inline' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net; style-src 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com; font-src https://fonts.gstatic.com https://cdnjs.cloudflare.com data:; img-src https: data: blob:; media-src https: data: blob:; connect-src 'none'; form-action 'none'; frame-src 'none'; base-uri 'none'";
  const BRIDGE = "(function(){var pend={},id=0,user=null,q=[];function call(t,d){return new Promise(function(r){var i=++id;pend[i]=r;parent.postMessage({socioapp:1,id:i,type:t,data:d},'*')})}window.Socio={user:null,ready:function(f){if(user)f(user);else q.push(f)},send:function(t){return call('send',{text:String(t).slice(0,1000)})},close:function(){call('close')},toast:function(m){call('toast',{text:String(m).slice(0,200)})},openChat:function(){call('chat')},storage:{get:function(k){return call('get',{key:String(k)})},set:function(k,v){return call('set',{key:String(k),value:String(v)})},remove:function(k){return call('remove',{key:String(k)})}}};addEventListener('message',function(e){var m=e.data||{};if(m.socioapp!==1)return;if(m.type==='init'){user=m.user;Socio.user=user;Socio.theme=m.theme;q.splice(0).forEach(function(f){f(user)})}else if(pend[m.id]){pend[m.id](m.data);delete pend[m.id]}});parent.postMessage({socioapp:1,type:'hello'},'*')})();";
  function buildDoc(html) {
    const inject = '<meta http-equiv="Content-Security-Policy" content="' + CSP + '"><script>' + BRIDGE + '<\/script>';
    if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, m => m + inject);
    if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, m => m + '<head>' + inject + '</head>');
    return '<!doctype html><html><head><meta charset="utf-8">' + inject + '</head><body>' + html + '</body></html>';
  }
  S.openApp = async function (slug) {
    if (!S.ok()) return;
    const { data: app, error } = await sb.from('socio_apps').select('*').eq('slug', String(slug).toLowerCase()).maybeSingle();
    if (error || !app) { say('That app was not found.'); return; }
    let owner = null; try { await fetchProfiles([app.owner_id]); owner = profById[app.owner_id]; } catch (e) { }
    let bot = null; if (app.bot_id) { const { data: b } = await sb.rpc('list_bots'); bot = (b || []).find(x => x.id === app.bot_id) || null; }
    const host = document.createElement('div'); host.className = 'app-host'; host.dataset.sticky = '1';
    host.innerHTML = '<div class="app-bar"><span class="app-ic">' + esc(app.icon) + '</span><div class="app-t"><strong>' + esc(app.name) + '</strong><small>by @' + esc((owner && owner.username) || '?') + ' · mini app</small></div><button class="app-b" id="app-rep" title="Report"><i class="fa-solid fa-flag"></i></button><button class="app-b" id="app-x" title="Close"><i class="fa-solid fa-xmark"></i></button></div><div class="app-warn">Made by another person. Never enter passwords or payment details here.</div>';
    const frame = document.createElement('iframe'); frame.setAttribute('sandbox', 'allow-scripts'); frame.setAttribute('referrerpolicy', 'no-referrer'); frame.className = 'app-frame'; frame.title = app.name; frame.srcdoc = buildDoc(app.html);
    host.appendChild(frame); document.body.appendChild(host); document.body.classList.add('in-call');
    let allowSend = false, lastSend = 0;
    const close = () => { window.removeEventListener('message', onMsg); host.remove(); document.body.classList.remove('in-call'); };
    host.querySelector('#app-x').onclick = close; host.querySelector('#app-rep').onclick = () => S.report({ type: 'account', userId: app.owner_id, username: owner && owner.username });
    const reply = (id, data) => { try { frame.contentWindow.postMessage({ socioapp: 1, id, data }, '*'); } catch (e) { } };
    async function onMsg(e) {
      if (e.source !== frame.contentWindow) return; const m = e.data || {}; if (m.socioapp !== 1) return;
      const d = m.data || {};
      if (m.type === 'hello') { const p = appData.profile || {}; frame.contentWindow.postMessage({ socioapp: 1, type: 'init', user: { username: String(p.username || '').replace(/^@/, ''), name: p.name || '', avatar: /^https?:/.test(p.avatar || '') ? p.avatar : '' }, theme: document.body.dataset.theme || 'dark' }, '*'); }
      else if (m.type === 'close') close();
      else if (m.type === 'toast') say(String(d.text || '').slice(0, 200));
      else if (m.type === 'chat') { if (bot) { close(); messageFriend(bot.username); } else say('This app is not linked to a bot.'); }
      else if (m.type === 'get') { const { data: r } = await sb.from('app_data').select('value').eq('app_id', app.id).eq('user_id', S.uid()).eq('key', String(d.key).slice(0, 60)).maybeSingle(); reply(m.id, r ? r.value : null); }
      else if (m.type === 'set') { const { count } = await sb.from('app_data').select('key', { count: 'exact', head: true }).eq('app_id', app.id).eq('user_id', S.uid()); const { error: er } = await sb.from('app_data').upsert({ app_id: app.id, user_id: S.uid(), key: String(d.key).slice(0, 60), value: String(d.value).slice(0, 8000), updated_at: new Date().toISOString() }); reply(m.id, !er && (count || 0) < 60); }
      else if (m.type === 'remove') { await sb.from('app_data').delete().eq('app_id', app.id).eq('user_id', S.uid()).eq('key', String(d.key).slice(0, 60)); reply(m.id, true); }
      else if (m.type === 'send') {
        if (!bot) { reply(m.id, { ok: false, error: 'not linked to a bot' }); return; }
        if (!allowSend) { allowSend = await new Promise(r => confirmBox('Send a message?', 'This app wants to send messages to @' + bot.username + ' for you.', 'Allow', () => r(true))); if (!allowSend) { reply(m.id, { ok: false, error: 'denied' }); return; } }
        if (Date.now() - lastSend < 2500) { reply(m.id, { ok: false, error: 'too fast' }); return; } lastSend = Date.now();
        const { error: er } = await sb.from('messages').insert({ sender_id: S.uid(), recipient_id: bot.bot_user_id, kind: 'text', body: String(d.text || '').slice(0, 1000) }); reply(m.id, { ok: !er, error: er ? er.message : '' });
      }
    }
    window.addEventListener('message', onMsg);
  };

  /* =====================================================================
     BOT TRIGGERS — when I message a bot (or write in a group with a bot), ask the bot server to answer
     ===================================================================== */
  const botIds = new Set(), notBot = new Set(); let botGroups = new Set();
  async function loadBotIds() { try { const { data } = await sb.rpc('list_bots'); (data || []).forEach(b => botIds.add(b.bot_user_id)); const g = await sb.rpc('my_group_bots'); botGroups = new Set(g.data || []); } catch (e) { } }
  async function isBot(id) { if (botIds.has(id)) return true; if (notBot.has(id)) return false; try { const { data } = await sb.from('profiles').select('is_bot').eq('id', id).maybeSingle(); if (data && data.is_bot) { botIds.add(id); return true; } } catch (e) { } notBot.add(id); return false; }
  async function trigger(kind, id) {
    try { const r = await fetch('/api/bot', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await token() }, body: JSON.stringify({ action: 'reply', kind, messageId: id }) }); if (!r.ok) { const j = await r.json().catch(() => ({})); console.warn('bot:', j.error); } } catch (e) { console.warn('bot trigger failed', e); }
  }
  function listen() {
    try {
      sb.channel('socio-bot-out-' + S.uid())
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: 'sender_id=eq.' + S.uid() }, async pl => { const r = pl.new; if (r && await isBot(r.recipient_id)) trigger('dm', r.id); })
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'group_messages', filter: 'sender_id=eq.' + S.uid() }, pl => { const r = pl.new; if (r && botGroups.has(r.group_id)) trigger('group', r.id); })
        .subscribe();
    } catch (e) { console.warn('bot listener', e); }
  }
  const _after = S.afterBoot;
  S.afterBoot = function () { if (_after) _after(); loadBotIds().then(listen); setInterval(loadBotIds, 120000); };
  S.closeHub = function () { document.querySelectorAll('.sx-hubsheet').forEach(e => { const o = e.closest('.sx-overlay'); if (o) o.remove(); }); };

  /* =====================================================================
     NOVA AI (the in-app assistant) now answers with Gemini
     ===================================================================== */
  const aiHist = [];
  askNovaAI = async function (e) {
    e.preventDefault(); const input = $('nova-ai-input'), q = (input && input.value || '').trim(); if (!q) return;
    const box = $('nova-ai-chat'); const u = document.createElement('div'); u.className = 'nova-ai-message user'; u.textContent = q; box.appendChild(u);
    const r = document.createElement('div'); r.className = 'nova-ai-message'; r.textContent = 'Thinking…'; box.appendChild(r); input.value = ''; box.scrollTop = box.scrollHeight;
    aiHist.push({ role: 'user', text: q });
    try {
      const resp = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await token() }, body: JSON.stringify({ mode: 'assistant', messages: aiHist.slice(-10) }) });
      const j = await resp.json().catch(() => ({})); if (!resp.ok || !j.reply) throw new Error(j.error || 'AI unavailable');
      r.textContent = j.reply; aiHist.push({ role: 'model', text: j.reply });
    } catch (err) { aiHist.pop(); r.textContent = novaLocalAnswer(q) + '\n\n(Gemini is offline: ' + (err.message || 'error') + ')'; }
    box.scrollTop = box.scrollHeight;
  };
})();
