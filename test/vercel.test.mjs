import assert from 'node:assert/strict';
import { test } from 'node:test';
import ai from '../api/ai.mjs';
import bot from '../api/bot.mjs';
import push from '../api/push.mjs';
import purge from '../api/purge-deletions.mjs';
import aiService from '../netlify/functions/lib/ai.js';
import engine from '../netlify/functions/lib/engine.js';
import supabase from '../netlify/functions/lib/db.js';

const url = 'https://example.invalid/api';

test('public API handlers require POST and reject invalid request bodies', async () => {
  for (const route of [ai, bot, push]) {
    const get = await route.fetch(new Request(url));
    assert.equal(get.status, 405);
    assert.equal(get.headers.get('allow'), 'POST');
    for (const body of ['[', 'null', '[]']) {
      const invalid = await route.fetch(new Request(url, { method: 'POST', body }));
      assert.equal(invalid.status, 400);
      assert.equal(invalid.headers.get('cache-control'), 'no-store');
    }
  }
  const large = await push.fetch(new Request(url, { method: 'POST', body: ' '.repeat(100_001) }));
  assert.equal(large.status, 413);
});

test('AI route forwards Supabase authorization and returns the upstream reply', async (t) => {
  await withEnv({ SUPABASE_URL: 'https://auth.example.invalid', SUPABASE_ANON_KEY: 'public-fixture' }, async () => {
    const fake = t.mock.method(globalThis, 'fetch', async (destination, init) => {
      if (destination === 'https://auth.example.invalid/auth/v1/user') {
        assert.equal(init.headers.Authorization, 'Bearer session-fixture');
        assert.equal(init.headers.apikey, 'public-fixture');
        return Response.json({ id: 'test-user' });
      }
      assert.equal(destination, 'https://api.openai.com/v1/chat/completions');
      assert.equal(init.headers.Authorization, 'Bearer test-ai-key');
      assert.equal(init.redirect, 'error');
      return Response.json({ choices: [{ message: { content: 'Hello' } }] });
    });
    const result = await ai.fetch(new Request(url, {
      method: 'POST',
      headers: { Authorization: 'Bearer session-fixture', 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'openai', apiKey: 'test-ai-key', messages: [{ text: 'Hi' }] }),
    }));
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), { reply: 'Hello' });
    assert.equal(fake.mock.callCount(), 2);
  });
});

test('custom AI permits only operator-approved endpoints', async (t) => {
  const approved = 'https://approved.example.invalid/v1/chat/completions';
  const fake = t.mock.method(globalThis, 'fetch', async (destination, init) => {
    assert.equal(destination, approved);
    assert.equal(init.redirect, 'error');
    return Response.json({ choices: [{ message: { content: 'Ready' } }] });
  });
  const options = { apiKey: 'test-ai-key', provider: 'custom', model: 'test', messages: [{ text: 'Hi' }] };
  await withEnv({ AI_CUSTOM_ENDPOINTS: approved }, async () => {
    await assert.rejects(aiService.generate({ ...options, baseUrl: 'https://unapproved.example.invalid/' }), /not been approved/);
    assert.equal(fake.mock.callCount(), 0);
    assert.equal(await aiService.generate({ ...options, baseUrl: approved }), 'Ready');
    assert.equal(fake.mock.callCount(), 1);
  });
});

test('bot link downloads need both the bot and site owner to approve the host', async (t) => {
  const link = 'https://files.example.invalid/guide.pdf';
  const messages = [];
  t.mock.method(supabase.db, 'one', async () => ({ msgs: 0 }));
  t.mock.method(supabase.db, 'update', async () => {});
  t.mock.method(supabase.db, 'insert', async (_table, row) => messages.push(row));
  const fake = t.mock.method(globalThis, 'fetch', async (destination, init) => {
    assert.equal(destination, link);
    assert.equal(init.method, 'HEAD');
    assert.equal(init.redirect, 'error');
    return new Response(null, { headers: { 'Content-Type': 'application/pdf' } });
  });
  const config = {
    name: 'Test bot', username: 'test-bot', admins: [], commands: [], store: { enabled: false },
    downloads: { enabled: true, allowUrlDownload: true, allowedDomains: ['files.example.invalid'], allowedTypes: ['pdf'], maxMB: 25 },
  };
  const download = () => engine.handleDM(
    { id: 'bot', owner_id: 'owner', bot_user_id: 'bot-user', config },
    { id: 'user', username: 'user' }, { body: '/download ' + link },
  );
  await withEnv({ BOT_DOWNLOAD_HOSTS: undefined }, download);
  assert.equal(fake.mock.callCount(), 0);
  assert.match(messages[0].body, /not been approved/);
  await withEnv({ BOT_DOWNLOAD_HOSTS: 'files.example.invalid' }, download);
  assert.equal(fake.mock.callCount(), 1);
  assert.equal(messages[1].file_url, link);
});

test('cleanup is disabled without a secret and runs only on authorized GET requests', async (t) => {
  const fake = t.mock.method(globalThis, 'fetch', async (destination, init) => {
    assert.match(destination, /^https:\/\/db\.example\.invalid\/rest\/v1\/profiles\?/);
    assert.equal(init.headers.apikey, 'sb_secret_fixture');
    assert.equal(init.headers.Authorization, undefined);
    return Response.json([]);
  });
  const get = new Request(url, { headers: { Authorization: 'Bearer cron-fixture' } });
  await withEnv({ CRON_SECRET: undefined }, async () => assert.equal((await purge.fetch(get)).status, 401));
  await withEnv({ CRON_SECRET: 'cron-fixture', SUPABASE_URL: 'https://db.example.invalid', SUPABASE_SECRET_KEY: 'sb_secret_fixture' }, async () => {
    assert.equal((await purge.fetch(new Request(url))).status, 401);
    assert.equal((await purge.fetch(new Request(url, { method: 'POST' }))).status, 405);
    assert.equal(fake.mock.callCount(), 0);
    const result = await purge.fetch(get);
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), { deleted: 0 });
    assert.equal(fake.mock.callCount(), 1);
  });
});

test('legacy service role key still supplies its bearer token', async () => {
  await withEnv({ SUPABASE_SECRET_KEY: undefined, SUPABASE_SERVICE_ROLE_KEY: 'legacy-fixture' }, async () => {
    const headers = supabase.serviceHeaders();
    assert.equal(headers.apikey, 'legacy-fixture');
    assert.equal(headers.Authorization, 'Bearer legacy-fixture');
  });
});

async function withEnv(settings, fn) {
  const previous = {};
  for (const [key, value] of Object.entries(settings)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try { return await fn(); }
  finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}
