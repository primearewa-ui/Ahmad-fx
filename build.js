// Netlify/local build helper: expose only Supabase's public anon/publishable key.
const fs = require('fs');
const path = require('path');
function readDotEnv() {
  const out = {};
  try {
    for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
      if (!line.trim() || line.trim().startsWith('#')) continue;
      const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (!m) continue;
      let value = m[2];
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
      out[m[1]] = value;
    }
  } catch (_) { /* Netlify variables may be configured in the dashboard instead. */ }
  return out;
}
const fileEnv = readDotEnv();
const get = (name) => (process.env[name] || fileEnv[name] || '').trim();
const url = get('SUPABASE_URL').replace(/\/+$/, '');
const key = get('SUPABASE_ANON_KEY');
function jwtRole(value) {
  try { return JSON.parse(Buffer.from(value.split('.')[1], 'base64url').toString()).role; }
  catch (_) { return null; }
}
if (key.startsWith('sb_secret_') || jwtRole(key) === 'service_role') {
  throw new Error('SUPABASE_ANON_KEY must be the anon/public or publishable key, never a service-role/secret key.');
}
if (!url || !key) throw new Error('Supabase is not configured. Add SUPABASE_URL and SUPABASE_ANON_KEY to .env or Netlify environment variables.');
const out = path.join(__dirname, 'public', 'env.js');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, 'window.__ENV = ' + JSON.stringify({ SUPABASE_URL: url, SUPABASE_ANON_KEY: key, TURN_URL: get('TURN_URL'), TURN_USERNAME: get('TURN_USERNAME'), TURN_CREDENTIAL: get('TURN_CREDENTIAL'), VAPID_PUBLIC_KEY: get('VAPID_PUBLIC_KEY') }) + ';\n');
console.log('Generated public/env.js using public Supabase settings only.');
