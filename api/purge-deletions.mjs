import purge from '../netlify/functions/purge-deletions.js';
import { invoke } from '../server/vercel-adapter.mjs';

export default {
  async fetch(request) {
    const headers = { 'Cache-Control': 'no-store' };
    if (request.method !== 'GET') return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET' } });
    const secret = process.env.CRON_SECRET;
    if (!secret || request.headers.get('authorization') !== 'Bearer ' + secret) {
      return new Response(null, { status: 401, headers });
    }
    return invoke(purge.handler, request);
  },
};
