// Scheduled on Netlify; optional on Vercel. Only processes accounts past their deletion delay.
const { db, adminDeleteUser, serviceHeaders } = require('./lib/db');

async function removeFiles(uid) {
  const base = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const paths = [];
  try { (await db.select('posts', 'user_id=eq.' + uid + '&select=media_path')).forEach(p => p.media_path && paths.push(p.media_path)); } catch (_) { }
  try { (await db.select('stories', 'user_id=eq.' + uid + '&select=media_path')).forEach(p => p.media_path && paths.push(p.media_path)); } catch (_) { }
  if (!paths.length || !base) return;
  try { await fetch(base + '/storage/v1/object/media', { method: 'DELETE', headers: serviceHeaders(), body: JSON.stringify({ prefixes: paths }) }); } catch (_) { }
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
