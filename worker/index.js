// Cloudflare Worker entry (wrangler.jsonc). The site itself is static files in
// dist/ served by Workers Static Assets (with dist/_headers). This Worker only runs
// for the paths listed in wrangler.jsonc `run_worker_first`:
//   /api/thingiverse/*                     -> the same handler Pages Functions use
//   /js/config.js                          -> public config from the Worker's
//                                             runtime variables (dashboard → Settings →
//                                             Variables and secrets)
//   /assets/trailer.mp4                    -> the video, with Range support for Safari
// Everything else falls through to the static files.

import { onRequest as thingiverse } from '../functions/api/thingiverse/[[path]].js';

const API = { thingiverse };

// AUTH_PROVIDERS: comma list of google/github. Unset or empty = none, so login
// buttons only appear once a provider has really been configured in Supabase.
export function configJs(env) {
  const providers = String(env.AUTH_PROVIDERS || '').split(',').map((s) => s.trim().toLowerCase())
    .filter((p, i, a) => ['google', 'github'].includes(p) && a.indexOf(p) === i);
  const cfg = {
    supabaseUrl: String(env.SUPABASE_URL || '').trim().replace(/\/+(rest\/v1\/?)?$/, ''),
    supabaseAnonKey: String(env.SUPABASE_ANON_KEY || '').trim(),
    siteName: String(env.SITE_NAME || 'Sprocket Studio').trim(),
    authProviders: providers,
  };
  return `// Served by worker/index.js from the Worker's variables.\nexport const CONFIG = ${JSON.stringify(cfg, null, 2)};\n`;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/js/config.js') {
      return new Response(configJs(env), {
        headers: {
          'Content-Type': 'text/javascript; charset=utf-8',
          'Cache-Control': 'no-cache',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }
    const m = url.pathname.match(/^\/api\/(thingiverse)(?:\/(.*))?$/);
    if (m) {
      return API[m[1]]({
        request, env,
        params: { path: (m[2] || '').split('/').filter(Boolean) },
        waitUntil: (p) => ctx.waitUntil(p),
      });
    }
    if (url.pathname.endsWith('.mp4')) return videoRange(request, env);
    return env.ASSETS.fetch(request);
  },
};

// Static assets ignore Range headers, and Safari won't play a video without them.
// Fetch the whole file and send back the part that was asked for.
export async function videoRange(request, env) {
  const res = await env.ASSETS.fetch(new Request(request.url, { method: 'GET' }));
  if (!res.ok) return res;
  const headers = new Headers(res.headers);
  headers.set('Accept-Ranges', 'bytes');
  const head = request.method === 'HEAD';
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('Range') || '');
  if (!m || (!m[1] && !m[2])) return new Response(head ? null : res.body, { status: 200, headers });
  const buf = await res.arrayBuffer(), size = buf.byteLength;
  let start, end;
  if (!m[1]) { start = Math.max(0, size - Number(m[2])); end = size - 1; } // bytes=-N: the last N bytes
  else { start = Number(m[1]); end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1; }
  if (start >= size || start > end) {
    headers.set('Content-Range', `bytes */${size}`);
    headers.delete('Content-Length');
    return new Response(null, { status: 416, headers });
  }
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  headers.set('Content-Length', String(end - start + 1));
  return new Response(head ? null : buf.slice(start, end + 1), { status: 206, headers });
}
