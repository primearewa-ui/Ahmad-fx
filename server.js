// Socio dev server — zero dependencies.
// Serves ./public and exposes ONLY your Supabase URL + anon key (from .env) at /env.js,
// so the keys never have to be written inside index.html.
const http = require('http');
const fs = require('fs');
const path = require('path');

function readDotEnv() {
  const out = {};
  try {
    for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
      if (!line.trim() || line.trim().startsWith('#')) continue;
      const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (!m) continue;
      let v = m[2];
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      out[m[1]] = v;
    }
  } catch (_) { /* no .env file */ }
  return out;
}

const fileEnv = readDotEnv();
for (const k of ['AI_API_KEY','GEMINI_API_KEY','AI_MODEL','AI_MODEL_FALLBACK','SUPABASE_URL','SUPABASE_ANON_KEY','SUPABASE_SERVICE_ROLE_KEY','BOT_WEBHOOK_SECRET','BOT_LIMIT','VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY','VAPID_SUBJECT']) if (!process.env[k] && fileEnv[k]) process.env[k] = fileEnv[k];
const aiHandler = require('./netlify/functions/ai.js').handler;
const botHandler = require('./netlify/functions/bot.js').handler;
const pushHandler = require('./netlify/functions/push.js').handler;
const get = (k) => (process.env[k] || fileEnv[k] || '').trim();
const SUPABASE_URL = get('SUPABASE_URL').replace(/\/+$/, '');
const SUPABASE_ANON_KEY = get('SUPABASE_ANON_KEY');
const PORT = Number(get('PORT')) || 3000;

function jwtRole(key) {
  try { return JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role; } catch (_) { return null; }
}

// Safety: never expose a secret key to the browser.
if (SUPABASE_ANON_KEY && (SUPABASE_ANON_KEY.startsWith('sb_secret_') || jwtRole(SUPABASE_ANON_KEY) === 'service_role')) {
  console.error('\n✖ SUPABASE_ANON_KEY looks like a SERVICE ROLE / secret key.');
  console.error('  Never put that in a browser app. Use the "anon public" (or publishable) key instead.\n');
  process.exit(1);
}
if (SUPABASE_URL && !/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/i.test(SUPABASE_URL)) {
  console.warn('! SUPABASE_URL does not look like https://<project-ref>.supabase.co — double-check it.');
}
if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.warn('! Supabase is not configured. Copy .env.example to .env and fill it in. The app will show the sign-in screen until Supabase is configured.');
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};
const PUBLIC = path.join(__dirname, 'public');

http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

  if (urlPath === '/env.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('window.__ENV = ' + JSON.stringify({ SUPABASE_URL, SUPABASE_ANON_KEY, TURN_URL: get('TURN_URL'), TURN_USERNAME: get('TURN_USERNAME'), TURN_CREDENTIAL: get('TURN_CREDENTIAL'), VAPID_PUBLIC_KEY: get('VAPID_PUBLIC_KEY') }) + ';');
    return;
  }

  if (urlPath === '/api/bot' && req.method === 'POST') {
    let raw = ''; req.on('data', c => { raw += c; if (raw.length > 1e6) req.destroy(); });
    req.on('end', async () => {
      const out = await botHandler({ httpMethod: 'POST', headers: req.headers, body: raw });
      res.writeHead(out.statusCode, out.headers); res.end(out.body);
    });
    return;
  }

  if (urlPath === '/api/push' && req.method === 'POST') {
    let raw = ''; req.on('data', c => { raw += c; if (raw.length > 1e5) req.destroy(); });
    req.on('end', async () => {
      const out = await pushHandler({ httpMethod: 'POST', headers: req.headers, body: raw });
      res.writeHead(out.statusCode, out.headers); res.end(out.body);
    });
    return;
  }

  if (urlPath === '/api/ai' && req.method === 'POST') {
    let raw = ''; req.on('data', c => { raw += c; if (raw.length > 1e6) req.destroy(); });
    req.on('end', async () => {
      const out = await aiHandler({ httpMethod: 'POST', headers: req.headers, body: raw });
      res.writeHead(out.statusCode, out.headers); res.end(out.body);
    });
    return;
  }

  const rel = urlPath === '/' ? '/index.html' : (urlPath.replace(/\/+$/, '') === '/admin' ? '/admin.html' : urlPath);
  let file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); res.end('Forbidden'); return; }

  // Serve real files normally. For clean app routes such as /reels or /post/123,
  // serve the single-page app entry point so client-side routing can take over.
  fs.stat(file, (statErr, stat) => {
    if (statErr || !stat.isFile()) {
      if (/\.(js|css|png|jpe?g|gif|svg|ico|json|map|webp|mp4|webm|woff2?|txt)$/i.test(urlPath)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      file = path.join(PUBLIC, 'index.html');
    }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
      res.end(data);
    });
  });
}).listen(PORT, () => console.log('\n✔ Socio running at http://localhost:' + PORT + '\n'));
