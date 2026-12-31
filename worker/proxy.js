// Cloudflare Worker: CORS proxy for publishing and the Creator Store Toolbox. Logs and stores nothing.
// Allowed origins: your GitHub Pages site and the Android APK.
const ALLOWED_ORIGINS = ['https://responsequotes-web.github.io', 'https://appassets.androidplatform.net'];

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin');
    const cors = {
      'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'x-api-key, content-type',
      Vary: 'Origin',
    };
    const reply = (status, body) => new Response(body, { status, headers: cors });

    if (!ALLOWED_ORIGINS.includes(origin)) return reply(403, 'Origin not allowed');
    if (request.method === 'OPTIONS') return reply(204, null);

    const url = new URL(request.url);
    const pass = async (target, init) => {
      const res = await fetch(target, init);
      return new Response(res.body, { status: res.status, headers: { ...cors, 'Content-Type': 'application/json' } });
    };
    if (request.method === 'POST' && url.pathname === '/toolbox-service/v2/assets:search') {
      return pass(`https://apis.roblox.com${url.pathname}`, {
        method: 'POST',
        headers: { 'x-api-key': request.headers.get('x-api-key') || '', 'Content-Type': 'application/json' },
        body: request.body,
      });
    }
    if (request.method === 'GET' && url.pathname === '/thumbnails') {
      const ids = url.searchParams.get('assetIds') || '';
      if (!/^\d+(,\d+)*$/.test(ids)) return reply(400, 'Bad ids');
      return pass(`https://thumbnails.roblox.com/v1/assets?assetIds=${ids}&size=150x150&format=Png`);
    }
    const versionType = url.searchParams.get('versionType');
    if (request.method !== 'POST'
      || !/^\/universes\/v1\/\d+\/places\/\d+\/versions$/.test(url.pathname)
      || !['Published', 'Saved'].includes(versionType)) return reply(404, 'Not found');

    const upstream = await fetch(`https://apis.roblox.com${url.pathname}?versionType=${versionType}`, {
      method: 'POST',
      headers: { 'x-api-key': request.headers.get('x-api-key') || '', 'Content-Type': 'application/xml' },
      body: request.body,
    });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { ...cors, 'Content-Type': upstream.headers.get('Content-Type') || 'application/json' },
    });
  },
};
