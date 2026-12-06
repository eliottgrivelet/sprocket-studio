// Cloudflare Worker entry (wrangler.jsonc). The site itself is static files in
// dist/ served by Workers Static Assets (with dist/_headers). This Worker only runs
// for the paths listed in wrangler.jsonc `run_worker_first`:
//   /api/thingiverse/*, /api/printables/*  -> the same handlers Pages Functions use
//   /js/config.js                          -> public config from the Worker's
//                                             runtime variables (dashboard → Settings →
//                                             Variables and secrets)
// Everything else falls through to the static files.

import { onRequest as thingiverse } from '../functions/api/thingiverse/[[path]].js';
import { onRequest as printables } from '../functions/api/printables/[[path]].js';

const API = { thingiverse, printables };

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
    const m = url.pathname.match(/^\/api\/(thingiverse|printables)(?:\/(.*))?$/);
    if (m) {
      return API[m[1]]({
        request, env,
        params: { path: (m[2] || '').split('/').filter(Boolean) },
        waitUntil: (p) => ctx.waitUntil(p),
      });
    }
    return env.ASSETS.fetch(request);
  },
};
