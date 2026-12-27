// Chat-AI proxy. The API key lives ONLY here on the server (env AI_API_KEY) — never in the browser.
// Set the model in .env:  AI_MODEL=gemini-3.5-flash-lite
const { generate } = require('./lib/ai');
const json = (code, obj) => ({ statusCode: code, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) });
const SYSTEMS = {
  autoreply: 'You are a friendly auto-reply assistant inside the Socio chat app. Reply briefly (1-3 sentences), warmly, in the same language as the message.',
  creator: 'You are Socio\'s creative assistant. Help with captions, hashtags, post ideas and bios. Be concise and use the same language as the user.',
  suggest: 'You help someone reply in a chat. Given the conversation, write exactly 3 short, natural reply options (max 12 words each), in the same language as the last message. Output ONLY the 3 options, one per line, with no numbering, quotes or extra text.',
  assistant: 'You are Nova, the helpful AI assistant inside the Socio social app. Answer questions, explain things and write text for the user. Be accurate and concise, use the same language as the user, and say so when you are not sure.',
};
async function verifyUser(token) {
  const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, ''), anon = process.env.SUPABASE_ANON_KEY;
  if (!url || !anon || !token) return false;
  const r = await fetch(url + '/auth/v1/user', { headers: { apikey: anon, Authorization: 'Bearer ' + token } });
  return r.ok;
}
exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'POST only' });
  const auth = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '');
  if (!(await verifyUser(auth))) return json(401, { error: 'Sign in first.' });
  let body; try { body = JSON.parse(event.body || '{}'); } catch (_) { return json(400, { error: 'Bad JSON' }); }
  const userKey = typeof body.apiKey === 'string' ? body.apiKey.trim().slice(0, 200) : '';
  if (!userKey && !(process.env.AI_API_KEY || process.env.GEMINI_API_KEY)) return json(500, { error: 'No AI key. Add your own key in Settings → API.' });
  const messages = (body.messages || []).slice(-12).map(m => ({ role: m.role === 'model' ? 'model' : 'user', text: String(m.text || '').slice(0, 1500) })).filter(m => m.text);
  if (!messages.length) return json(400, { error: 'No messages' });
  try { return json(200, { reply: await generate({ system: SYSTEMS[body.mode] || SYSTEMS.autoreply, messages, apiKey: userKey || undefined, provider: typeof body.provider === 'string' ? body.provider.slice(0, 20) : undefined, model: typeof body.model === 'string' ? body.model.slice(0, 120) : undefined, baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl.slice(0, 300) : undefined, maxOutputTokens: body.mode === 'assistant' ? 900 : 400 }) }); }
  catch (e) { return json(502, { error: e.message }); }
};
