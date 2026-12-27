// Socio v17 — sends a phone (Web Push) notification, used for incoming calls.
// Needs env: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:you@example.com)
// Create the VAPID keys once with:  npx web-push generate-vapid-keys
const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const env = k => (process.env[k] || '').trim();
const last = new Map();   // simple anti-spam: one push per caller→target every 8 s

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'POST only' });
  let webpush; try { webpush = require('web-push'); } catch (e) { return json(500, { error: 'web-push is not installed. Run: npm install' }); }
  const url = env('SUPABASE_URL').replace(/\/+$/, ''), anon = env('SUPABASE_ANON_KEY'), svc = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anon || !svc || !env('VAPID_PUBLIC_KEY') || !env('VAPID_PRIVATE_KEY')) return json(200, { skipped: 'push is not configured' });
  const token = String((event.headers && (event.headers.authorization || event.headers.Authorization)) || '').replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'Sign in first' });
  try {
    const ur = await fetch(url + '/auth/v1/user', { headers: { apikey: anon, Authorization: 'Bearer ' + token } });
    if (!ur.ok) return json(401, { error: 'Invalid session' });
    const caller = await ur.json();
    const b = JSON.parse(event.body || '{}');
    const to = String(b.to || ''); if (!/^[0-9a-f-]{36}$/i.test(to) || to === caller.id) return json(400, { error: 'Bad target' });
    const kind = b.kind === 'cancel' ? 'cancel' : 'call';
    const key = caller.id + '>' + to + ':' + kind; const now = Date.now();
    if (kind === 'call' && last.get(key) && now - last.get(key) < 8000) return json(200, { skipped: 'throttled' });
    last.set(key, now); if (last.size > 500) last.clear();
    const H = { apikey: svc, Authorization: 'Bearer ' + svc };
    // refuse if the target blocked the caller (table/columns may differ, so this is best-effort)
    try { const bl = await fetch(url + '/rest/v1/user_blocks?select=*&blocker_id=eq.' + to + '&blocked_id=eq.' + caller.id + '&limit=1', { headers: H }); if (bl.ok && (await bl.json()).length) return json(200, { skipped: 'blocked' }); } catch (e) { }
    const sr = await fetch(url + '/rest/v1/push_subscriptions?select=id,subscription&user_id=eq.' + to, { headers: H });
    const subs = sr.ok ? await sr.json() : [];
    if (!subs.length) return json(200, { sent: 0 });
    webpush.setVapidDetails(env('VAPID_SUBJECT') || 'mailto:admin@example.com', env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));
    const name = String(b.name || 'Someone').slice(0, 60);
    const payload = JSON.stringify({ type: kind, callId: String(b.callId || '').slice(0, 40), title: kind === 'call' ? 'Incoming ' + (b.video ? 'video' : 'voice') + ' call' : 'Call ended', body: kind === 'call' ? name + ' is calling you' : '', from: caller.id, url: '/messages' });
    let sent = 0;
    await Promise.all(subs.map(async s => {
      try { await webpush.sendNotification(s.subscription, payload, { TTL: 45, urgency: 'high' }); sent++; }
      catch (e) { if (e && (e.statusCode === 404 || e.statusCode === 410)) await fetch(url + '/rest/v1/push_subscriptions?id=eq.' + s.id, { method: 'DELETE', headers: H }); }
    }));
    return json(200, { sent });
  } catch (e) { return json(500, { error: String(e.message || e) }); }
};
