// Runs every hour (see netlify.toml). Permanently deletes accounts whose 24-hour deletion delay is over.
// Needs: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (server env only).
const { db, adminDeleteUser } = require('./lib/db');

async function removeFiles(uid) {
  const base = (process.env.SUPABASE_URL || '').replace(/\/+$/, ''), srk = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const paths = [];
  try { (await db.select('posts', 'user_id=eq.' + uid + '&select=media_path')).forEach(p => p.media_path && paths.push(p.media_path)); } catch (_) { }
  try { (await db.select('stories', 'user_id=eq.' + uid + '&select=media_path')).forEach(p => p.media_path && paths.push(p.media_path)); } catch (_) { }
  if (!paths.length || !base || !srk) return;
  try { await fetch(base + '/storage/v1/object/media', { method: 'DELETE', headers: { apikey: srk, Authorization: 'Bearer ' + srk, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: paths }) }); } catch (_) { }
}

exports.handler = async () => {
  if (!db.configured()) return { statusCode: 200, body: 'not configured' };
  const due = await db.select('profiles', 'deletion_at=lte.' + encodeURIComponent(new Date().toISOString()) + '&select=id').catch(() => []);
  let done = 0;
  for (const p of (Array.isArray(due) ? due : [])) {
    try { await removeFiles(p.id); await adminDeleteUser(p.id); try { await db.del('profiles', 'id=eq.' + p.id); } catch (_) { } done++; } catch (e) { console.error('purge failed', p.id, e.message); }
  }
  return { statusCode: 200, body: JSON.stringify({ deleted: done }) };
};
