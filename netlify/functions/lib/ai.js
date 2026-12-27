// AI helper used by /api/ai and by Socio bots. Works with ANY of these providers:
//   gemini · openai (ChatGPT) · anthropic (Claude) · xai (Grok) · groq / openrouter / together (Meta Llama and others)
//   · deepseek · mistral · custom (operator-approved OpenAI-compatible endpoint)
// A person's own key arrives per request (Settings → API) and is never stored or logged on the server.
// The shared server key (optional) lives ONLY in env:  AI_API_KEY=...  AI_MODEL=...
const serverKey = () => (process.env.AI_API_KEY || process.env.GEMINI_API_KEY || '').trim();

const PROVIDERS = {
  gemini:     { kind: 'gemini', models: ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-latest', 'gemini-2.5-flash-lite'] },
  openai:     { kind: 'openai', url: 'https://api.openai.com/v1/chat/completions', models: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-5-mini'] },
  anthropic:  { kind: 'anthropic', url: 'https://api.anthropic.com/v1/messages', models: ['claude-haiku-5-5', 'claude-haiku-4-5', 'claude-3-5-haiku-latest'] },
  xai:        { kind: 'openai', url: 'https://api.x.ai/v1/chat/completions', models: ['grok-3-mini', 'grok-4'] },
  groq:       { kind: 'openai', url: 'https://api.groq.com/openai/v1/chat/completions', models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'] },
  openrouter: { kind: 'openai', url: 'https://openrouter.ai/api/v1/chat/completions', models: ['meta-llama/llama-3.3-70b-instruct', 'openai/gpt-4o-mini'] },
  together:   { kind: 'openai', url: 'https://api.together.xyz/v1/chat/completions', models: ['meta-llama/Llama-3.3-70B-Instruct-Turbo'] },
  deepseek:   { kind: 'openai', url: 'https://api.deepseek.com/chat/completions', models: ['deepseek-chat'] },
  mistral:    { kind: 'openai', url: 'https://api.mistral.ai/v1/chat/completions', models: ['mistral-small-latest'] },
  custom:     { kind: 'openai', url: '', models: [] },
};

// guess the provider from the shape of the key
function detect(k) {
  if (/^sk-ant-/i.test(k)) return 'anthropic';
  if (/^sk-or-/i.test(k)) return 'openrouter';
  if (/^xai-/i.test(k)) return 'xai';
  if (/^gsk_/i.test(k)) return 'groq';
  if (/^(AIza|AQ\.)/.test(k)) return 'gemini';
  if (/^sk-/i.test(k)) return 'openai';
  return 'gemini';
}
function safeUrl(u) {
  let x; try { x = new URL(String(u)); } catch (_) { throw new Error('The custom API address is not a valid URL.'); }
  const allowed = (process.env.AI_CUSTOM_ENDPOINTS || '').split(',').map(value => value.trim());
  if (x.protocol !== 'https:' || x.username || x.password || x.hash || !allowed.includes(x.href)) {
    throw new Error('This custom AI endpoint has not been approved by the site owner.');
  }
  return x.toString();
}
const clean = s => String(s || '').slice(0, 2500);
const fetchJson = async (url, opts) => {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 25000);
  try { const r = await fetch(url, { ...opts, signal: ctl.signal, redirect: 'error' }); const j = await r.json().catch(() => ({})); return { ok: r.ok, status: r.status, j }; }
  finally { clearTimeout(t); }
};
const errText = (j, fallback) => (j && ((j.error && (j.error.message || (typeof j.error === 'string' ? j.error : ''))) || j.message)) || fallback;

// messages: [{role:'user'|'model', text}]
async function generate({ system, messages, maxOutputTokens, temperature, apiKey, provider, model, baseUrl }) {
  const own = String(apiKey || '').trim();
  const k = own || serverKey();
  if (!k) throw new Error('No AI key. Add your own key in Settings → API.');
  const prov = own ? ((provider && provider !== 'auto' && PROVIDERS[provider]) ? provider : detect(own)) : 'gemini';
  const P = PROVIDERS[prov];
  const endpoint = prov === 'custom' ? safeUrl(baseUrl) : P.url;
  const msgs = (messages || []).slice(-16).map(m => ({ role: m.role === 'model' ? 'model' : 'user', text: clean(m.text) })).filter(m => m.text);
  if (!msgs.length) throw new Error('No messages');
  const maxTok = maxOutputTokens || 700, temp = temperature == null ? 0.7 : temperature;
  const list = (own && model) ? [String(model).slice(0, 120)] : (!own && process.env.AI_MODEL ? [process.env.AI_MODEL].concat(String(process.env.AI_MODEL_FALLBACK || '').split(',').map(s => s.trim()).filter(Boolean), P.models) : P.models);
  if (!list.length) throw new Error('Type the model name for your custom provider.');
  let lastErr = 'AI request failed';

  for (const mdl of list) {
    try {
      if (P.kind === 'gemini') {
        const body = { contents: msgs.map(m => ({ role: m.role, parts: [{ text: m.text }] })), generationConfig: { maxOutputTokens: maxTok, temperature: temp } };
        if (system) body.systemInstruction = { parts: [{ text: String(system).slice(0, 14000) }] };
        const modelPath = encodeURIComponent(mdl);
        const eps = ['https://generativelanguage.googleapis.com/v1beta/models/' + modelPath + ':generateContent', 'https://aiplatform.googleapis.com/v1/publishers/google/models/' + modelPath + ':generateContent'];
        for (const ep of eps) {
          const { ok, j } = await fetchJson(ep, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': k }, body: JSON.stringify(body) });
          const text = j.candidates && j.candidates[0] && j.candidates[0].content && (j.candidates[0].content.parts || []).map(p => p.text || '').join('').trim();
          if (ok && text) return text;
          lastErr = errText(j, (j.promptFeedback && j.promptFeedback.blockReason) ? 'The AI declined this request.' : lastErr) + ' [' + mdl + ']';
        }
      } else if (P.kind === 'anthropic') {
        const body = { model: mdl, max_tokens: maxTok, temperature: Math.min(1, temp), messages: msgs.map(m => ({ role: m.role === 'model' ? 'assistant' : 'user', content: m.text })) };
        if (system) body.system = String(system).slice(0, 14000);
        const { ok, j } = await fetchJson(P.url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': k, 'anthropic-version': '2023-06-01' }, body: JSON.stringify(body) });
        const text = ok && (j.content || []).map(c => c.text || '').join('').trim();
        if (text) return text; lastErr = errText(j, lastErr) + ' [' + mdl + ']';
      } else {
        const chat = [];
        if (system) chat.push({ role: 'system', content: String(system).slice(0, 14000) });
        msgs.forEach(m => chat.push({ role: m.role === 'model' ? 'assistant' : 'user', content: m.text }));
        const { ok, j } = await fetchJson(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + k }, body: JSON.stringify({ model: mdl, messages: chat, max_tokens: maxTok, temperature: temp }) });
        const text = ok && j.choices && j.choices[0] && j.choices[0].message && String(j.choices[0].message.content || '').trim();
        if (text) return text; lastErr = errText(j, lastErr) + ' [' + mdl + ']';
      }
    } catch (e) { lastErr = (e.name === 'AbortError' ? 'The AI took too long.' : e.message) + ' [' + mdl + ']'; }
  }
  throw new Error(lastErr);
}
module.exports = { generate, PROVIDERS, detect };
