// Shared helpers for the Cloudflare Pages Functions (the hosted version of serve.ps1).

export const MAX_JSON = 8 * 1024 * 1024;
export const MAX_DOWNLOAD = 80 * 1024 * 1024;
const UA = 'SprocketStudio/1.0';

export function json(status, obj, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra },
  });
}

// Per-client rate limit: the Workers rate-limiting binding API_LIMITER when it is
// configured (see wrangler.toml), otherwise a best-effort per-isolate counter
// (Cloudflare runs many isolates, so treat it as a speed bump, not a guarantee).
const LIMITS = { tv: 60, pr: 60, 'tv-file': 20, 'pr-file': 20 }; // per minute
const seen = new Map();
export async function limited(context, kind) {
  const ip = context.request.headers.get('CF-Connecting-IP') || 'anon';
  const key = `${kind}:${ip}`;
  let success;
  if (context.env.API_LIMITER) ({ success } = await context.env.API_LIMITER.limit({ key }));
  else {
    const now = Date.now(), win = Math.floor(now / 60000);
    const e = seen.get(key);
    const n = e?.win === win ? e.n + 1 : 1;
    seen.set(key, { win, n });
    if (seen.size > 5000) for (const [k, v] of seen) if (v.win !== win) seen.delete(k);
    success = n <= (LIMITS[kind] || 60);
  }
  return success ? null : json(429, { error: 'Too many requests. Wait a minute and try again.' }, { 'Retry-After': '60' });
}

// fetch that follows up to 5 redirects by hand, so request headers such as
// Authorization are only ever sent to the first host (never to a CDN it redirects to).
export async function fetchFollow(url, init = {}, { allowHost } = {}) {
  let u = url, opts = { ...init, redirect: 'manual', headers: { 'User-Agent': UA, ...(init.headers || {}) } };
  for (let i = 0; i < 6; i++) {
    const r = await fetch(u, opts);
    if (r.status < 300 || r.status >= 400 || !r.headers.get('Location')) return { res: r, url: u };
    const next = new URL(r.headers.get('Location'), u);
    if (next.protocol !== 'https:') throw new Error('Insecure redirect');
    if (allowHost && !allowHost(next.host)) throw new Error('Unexpected download location');
    u = next.href;
    opts = { method: 'GET', redirect: 'manual', headers: { 'User-Agent': UA } }; // drop auth + body
  }
  throw new Error('Too many redirects');
}

// Read a JSON body with a size cap.
export async function readCapped(res, limit = MAX_JSON) {
  const len = +res.headers.get('Content-Length') || 0;
  if (len > limit) throw Object.assign(new Error('Response too large'), { status: 413 });
  const buf = await res.arrayBuffer();
  if (buf.byteLength > limit) throw Object.assign(new Error('Response too large'), { status: 413 });
  return buf;
}

// Stream a file download through to the browser, aborting past the size cap.
export function streamFile(res, finalUrl) {
  const len = +res.headers.get('Content-Length') || 0;
  if (len > MAX_DOWNLOAD) return json(413, { error: 'File too large (over 80 MB).' });
  let seen = 0;
  const cap = new TransformStream({
    transform(chunk, ctl) {
      seen += chunk.byteLength;
      if (seen > MAX_DOWNLOAD) ctl.error(new Error('File too large'));
      else ctl.enqueue(chunk);
    },
  });
  const name = decodeURIComponent(new URL(finalUrl).pathname.split('/').pop() || '');
  const headers = { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (len) headers['Content-Length'] = String(len);
  if (name) headers['X-File-Name'] = encodeURIComponent(name);
  return new Response(res.body.pipeThrough(cap), { status: 200, headers });
}

// Cache successful GET JSON responses at the edge for a while (saves API quota).
export async function cached(context, ttl, produce) {
  const cache = caches.default;
  const key = new Request(new URL(context.request.url).toString(), { method: 'GET' });
  const hit = await cache.match(key);
  if (hit) return hit;
  const res = await produce();
  if (res.status === 200) {
    const copy = new Response(res.clone().body, res);
    copy.headers.set('Cache-Control', `public, max-age=${ttl}`);
    context.waitUntil(cache.put(key, copy));
  }
  return res;
}

export function searchParams(context) {
  const q = new URL(context.request.url).searchParams;
  const term = (q.get('q') || '').trim().slice(0, 100);
  const page = /^\d{1,3}$/.test(q.get('page') || '') ? +q.get('page') : 1;
  return { term, page: Math.max(1, page) };
}
