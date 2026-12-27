const json = (status, error, headers) =>
  Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

export function post(handler, maxBytes = 1_000_000) {
  return {
    async fetch(request) {
      if (request.method !== 'POST') return json(405, 'POST only', { Allow: 'POST' });
      let body;
      try { body = await request.text(); }
      catch { return json(400, 'Could not read the request body'); }
      if (Buffer.byteLength(body) > maxBytes) return json(413, 'Request body is too large');
      if (body) {
        try {
          const data = JSON.parse(body);
          if (!data || typeof data !== 'object' || Array.isArray(data)) return json(400, 'Expected a JSON object');
        } catch { return json(400, 'Bad JSON'); }
      }
      return invoke(handler, request, body);
    },
  };
}

export async function invoke(handler, request, body) {
  try {
    const result = await handler({
      httpMethod: request.method,
      headers: Object.fromEntries(request.headers),
      body,
    });
    const headers = new Headers(result.headers);
    headers.set('Cache-Control', 'no-store');
    return new Response(result.body, { status: result.statusCode, headers });
  } catch (error) {
    console.error('Socio API handler failed:', error.name);
    return json(500, 'Internal server error');
  }
}
