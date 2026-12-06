// /api/thingiverse/*: proxies the Thingiverse API with the app token kept as a
// Cloudflare secret (THINGIVERSE_TOKEN). Same endpoints as serve.ps1, minus /token:
// the hosted site never lets a visitor set or change the token.
import { json, limited, fetchFollow, readCapped, streamFile, cached, searchParams } from '../../_lib.js';

const API = 'https://api.thingiverse.com';

export async function onRequest(context) {
  const { request, env, params } = context;
  const sub = (params.path || []).join('/');
  const token = (env.THINGIVERSE_TOKEN || '').trim();

  if (sub === 'status') return json(200, { configured: !!token, canConfigure: false });
  if (sub === 'token') return json(403, { error: 'The Thingiverse token is set by the site owner.' });
  if (request.method !== 'GET') return json(405, { error: 'Method not allowed' });
  if (!token) return json(503, { error: 'not_configured' });

  let path, isFile = false;
  let m;
  if (sub === 'search') {
    const { term, page } = searchParams(context);
    if (!term) return json(400, { error: 'Type something to search for.' });
    path = `/search/${encodeURIComponent(term)}?type=things&per_page=24&page=${page}&sort=relevant`;
  } else if ((m = /^thing\/(\d{1,12})$/.exec(sub))) path = `/things/${m[1]}`;
  else if ((m = /^thing\/(\d{1,12})\/files$/.exec(sub))) path = `/things/${m[1]}/files`;
  else if ((m = /^file\/(\d{1,12})$/.exec(sub))) { path = `/files/${m[1]}/download`; isFile = true; }
  else return json(404, { error: 'Unknown endpoint' });

  const block = await limited(context, isFile ? 'tv-file' : 'tv');
  if (block) return block;

  const go = async () => {
    let up;
    try { up = await fetchFollow(API + path, { headers: { Authorization: `Bearer ${token}` } }); }
    catch (e) { return json(502, { error: `Couldn't reach Thingiverse (${e.message}).` }); }
    const { res } = up;
    if (res.status === 401 || res.status === 403) return json(502, { error: 'Thingiverse refused the app token. The site owner needs to update it.' });
    if (res.status !== 200) return json(res.status === 404 ? 404 : 502, { error: `Thingiverse returned HTTP ${res.status}.` });
    if (isFile) return streamFile(res, up.url);
    try {
      const body = await readCapped(res);
      return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff' } });
    } catch (e) { return json(e.status || 502, { error: e.message }); }
  };
  return isFile ? go() : cached(context, 600, go);
}
