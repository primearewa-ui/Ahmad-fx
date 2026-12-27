// Tiny Supabase REST helper (service role). The service-role key stays on the server.
const base = () => (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const secretKey = () => (process.env.SUPABASE_SECRET_KEY || '').trim();
const legacyKey = () => (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const hdr = (extra) => {
  const secret = secretKey(), legacy = legacyKey();
  return {
    apikey: secret || legacy,
    ...(!secret && legacy ? { Authorization: 'Bearer ' + legacy } : {}),
    'Content-Type': 'application/json',
    ...extra,
  };
};
async function rest(path, o) {
  o = o || {};
  const r = await fetch(base() + '/rest/v1/' + path, { method: o.method || 'GET', headers: hdr(o.prefer ? { Prefer: o.prefer } : {}), body: o.body === undefined ? undefined : JSON.stringify(o.body) });
  const t = await r.text(); let d = null; try { d = t ? JSON.parse(t) : null; } catch (e) { d = t; }
  if (!r.ok) { const e = new Error((d && (d.message || d.error)) || ('Database error ' + r.status)); e.status = r.status; e.detail = d; throw e; }
  return d;
}
const enc = encodeURIComponent;
const db = {
  configured: () => !!(base() && (secretKey() || legacyKey())),
  select: (table, query) => rest(table + '?' + (query || '')),
  one: async (table, query) => { const d = await rest(table + '?' + (query || '') + '&limit=1'); return Array.isArray(d) ? d[0] || null : null; },
  insert: (table, rows, opts) => rest(table + ((opts && opts.onConflict) ? '?on_conflict=' + opts.onConflict : ''), { method: 'POST', body: rows, prefer: 'return=representation' + (opts && opts.merge ? ',resolution=merge-duplicates' : '') + (opts && opts.ignore ? ',resolution=ignore-duplicates' : '') }),
  update: (table, filter, patch) => rest(table + '?' + filter, { method: 'PATCH', body: patch, prefer: 'return=representation' }),
  del: (table, filter) => rest(table + '?' + filter, { method: 'DELETE', prefer: 'return=representation' }),
  rpc: (fn, args) => rest('rpc/' + fn, { method: 'POST', body: args || {} }),
  enc,
};
async function authUser(token) {
  if (!token) return null;
  const r = await fetch(base() + '/auth/v1/user', { headers: { apikey: (process.env.SUPABASE_ANON_KEY || '').trim(), Authorization: 'Bearer ' + token } });
  if (!r.ok) return null; const u = await r.json().catch(() => null); return u && u.id ? u : null;
}
async function adminCreateUser(email, password, meta) {
  const r = await fetch(base() + '/auth/v1/admin/users', { method: 'POST', headers: hdr(), body: JSON.stringify({ email, password, email_confirm: true, user_metadata: meta }) });
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.msg || d.message || d.error_description || ('Could not create the bot account (' + r.status + ')')); return d;
}
async function adminDeleteUser(id) {
  const r = await fetch(base() + '/auth/v1/admin/users/' + id, { method: 'DELETE', headers: hdr() }); return r.ok;
}
module.exports = { db, authUser, adminCreateUser, adminDeleteUser, enc, serviceHeaders: hdr };
