// Tests for the Cloudflare Pages Functions in /functions and worker/index.js, run in the browser with
// fetch and caches.default stubbed (no wrangler needed). Logs "[F] PASS|FAIL ...".
import { onRequest as tv } from '../functions/api/thingiverse/[[path]].js';

const results = [];
const log = (s) => { console.log(s); const p = document.createElement('pre'); p.textContent = s; document.body.append(p); };
async function test(name, fn) {
  try { const r = await fn(); results.push(true); log(`[F] PASS ${name} -- ${r ?? ''}`); }
  catch (e) { results.push(false); log(`[F] FAIL ${name} -- ${e.message}`); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };

// ---- stubs
const store = new Map();
Object.defineProperty(globalThis, 'caches', { configurable: true, value: { default: { match: async (r) => store.get(r.url)?.clone(), put: async (r, res) => { store.set(r.url, res); } } } });
let calls = [];
let routes = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  calls.push({ url: u, init });
  for (const [re, fn] of routes) if (re.test(u)) return fn(u, init);
  return new Response('nope', { status: 404 });
};
function ctx(fn, path, { env = {}, method = 'GET', ip = '1.2.3.4' } = {}) {
  const url = new URL(`https://site.example/api/x/${path}`);
  const pending = [];
  const context = {
    request: new Request(url, { method, headers: { 'CF-Connecting-IP': ip } }),
    env, params: { path: url.pathname.split('/').slice(3).filter(Boolean) },
    waitUntil: (p) => pending.push(p),
  };
  return fn(context).then(async (r) => { await Promise.all(pending); return r; });
}
const reset = () => { calls = []; routes = []; store.clear(); };
const body = async (r) => r.headers.get('Content-Type')?.includes('json') ? r.json() : r.text();

await test('thingiverse: status reports configured, and canConfigure false', async () => {
  reset();
  const a = await body(await ctx(tv, 'status'));
  const b = await body(await ctx(tv, 'status', { env: { THINGIVERSE_TOKEN: 'abc12345' } }));
  assert(a.configured === false && a.canConfigure === false && b.configured === true, JSON.stringify([a, b]));
  return JSON.stringify(b);
});

await test('thingiverse: visitors cannot set the token', async () => {
  reset();
  const r = await ctx(tv, 'token', { method: 'POST', env: { THINGIVERSE_TOKEN: 'abc12345' } });
  assert(r.status === 403 && calls.length === 0, `${r.status}, ${calls.length} upstream calls`);
  return r.status;
});

await test('thingiverse: not configured -> 503 not_configured', async () => {
  reset();
  const r = await ctx(tv, 'search?q=gear');
  assert(r.status === 503 && (await r.json()).error === 'not_configured', r.status);
  return r.status;
});

await test('thingiverse: search sends Bearer token, caches the result', async () => {
  reset();
  routes.push([/api\.thingiverse\.com\/search\//, () => new Response(JSON.stringify({ hits: [{ id: 1 }] }), { status: 200, headers: { 'Content-Type': 'application/json' } })]);
  const env = { THINGIVERSE_TOKEN: 'tok_abcdef' };
  const r = await ctx(tv, 'search?q=wheel%20hub&page=2', { env });
  const d = await r.json();
  assert(r.status === 200 && d.hits[0].id === 1, `${r.status} ${JSON.stringify(d)}`);
  assert(calls[0].url === 'https://api.thingiverse.com/search/wheel%20hub?type=things&per_page=24&page=2&sort=relevant', calls[0].url);
  assert(calls[0].init.headers.Authorization === 'Bearer tok_abcdef', 'no bearer');
  await ctx(tv, 'search?q=wheel%20hub&page=2', { env });
  assert(calls.length === 1, `second identical search hit upstream (${calls.length} calls)`);
  return 'cached on repeat';
});

await test('thingiverse: rejects unknown paths and bad ids without calling upstream', async () => {
  reset();
  const env = { THINGIVERSE_TOKEN: 'tok_abcdef' };
  const a = await ctx(tv, 'users/me', { env }), b = await ctx(tv, 'thing/12x', { env }), c = await ctx(tv, 'search?q=', { env });
  assert(a.status === 404 && b.status === 404 && c.status === 400 && calls.length === 0, `${a.status} ${b.status} ${c.status} calls=${calls.length}`);
  return `${a.status} ${b.status} ${c.status}`;
});

await test('thingiverse: file download follows redirect without leaking the token', async () => {
  reset();
  routes.push([/api\.thingiverse\.com\/files\/77\/download/, () => new Response(null, { status: 302, headers: { Location: 'https://cdn.thingiverse.com/assets/ab/part%20one.stl' } })]);
  routes.push([/cdn\.thingiverse\.com/, () => new Response(new Uint8Array([1, 2, 3, 4]), { status: 200, headers: { 'Content-Length': '4' } })]);
  const r = await ctx(tv, 'file/77', { env: { THINGIVERSE_TOKEN: 'tok_abcdef' } });
  const bytes = new Uint8Array(await r.arrayBuffer());
  assert(r.status === 200 && bytes.length === 4, `${r.status} ${bytes.length}`);
  assert(decodeURIComponent(r.headers.get('X-File-Name')) === 'part one.stl', r.headers.get('X-File-Name'));
  assert(!calls[1].init.headers.Authorization, 'token sent to the CDN');
  return 'token only sent to api.thingiverse.com';
});

await test('thingiverse: refuses files over 80 MB', async () => {
  reset();
  routes.push([/download/, () => new Response('x', { status: 200, headers: { 'Content-Length': String(90 * 1024 * 1024) } })]);
  const r = await ctx(tv, 'file/5', { env: { THINGIVERSE_TOKEN: 'tok_abcdef' } });
  assert(r.status === 413, r.status);
  return r.status;
});

await test('thingiverse: bad token upstream -> clear 502 message', async () => {
  reset();
  routes.push([/things\/9$/, () => new Response('{}', { status: 401 })]);
  const r = await ctx(tv, 'thing/9', { env: { THINGIVERSE_TOKEN: 'tok_abcdef' } });
  assert(r.status === 502 && /refused the app token/.test((await r.json()).error), r.status);
  return r.status;
});

await test('rate limit: 61st search in a minute from one IP gets 429', async () => {
  reset();
  routes.push([/api\.thingiverse\.com/, () => new Response('{"hits":[]}', { status: 200, headers: { 'Content-Type': 'application/json' } })]);
  const env = { THINGIVERSE_TOKEN: 'tok_abcdef' };
  let last;
  for (let i = 0; i < 61; i++) last = await ctx(tv, `search?q=gear${i}`, { env, ip: '9.9.9.9' });
  const other = await ctx(tv, 'search?q=gear', { env, ip: '8.8.8.8' });
  assert(last.status === 429 && other.status === 200, `${last.status} ${other.status}`);
  return 'other IPs unaffected';
});

await test('worker: /js/config.js comes from runtime variables (URL cleaned, providers filtered)', async () => {
  const { default: worker } = await import('../worker/index.js');
  const env = { SUPABASE_URL: 'https://abc.supabase.co/rest/v1/', SUPABASE_ANON_KEY: 'sb_publishable_x', AUTH_PROVIDERS: 'GitHub, facebook, github', ASSETS: { fetch: async () => new Response('static') } };
  const r = await worker.fetch(new Request('https://site.example/js/config.js'), env, { waitUntil() {} });
  const src = await r.text();
  const cfg = (await import(`data:text/javascript,${encodeURIComponent(src)}`)).CONFIG;
  assert(r.headers.get('Content-Type').startsWith('text/javascript'), r.headers.get('Content-Type'));
  assert(cfg.supabaseUrl === 'https://abc.supabase.co' && cfg.supabaseAnonKey === 'sb_publishable_x', JSON.stringify(cfg));
  assert(JSON.stringify(cfg.authProviders) === '["github"]', JSON.stringify(cfg.authProviders));
  const none = (await import(`data:text/javascript,${encodeURIComponent(await (await worker.fetch(new Request('https://site.example/js/config.js'), { ASSETS: env.ASSETS }, {})).text())}`)).CONFIG;
  assert(none.authProviders.length === 0 && none.supabaseUrl === '', 'unset vars -> local mode, no providers');
  return src.length + ' bytes';
});

await test('worker: routes /api/* to the handlers, everything else to static assets', async () => {
  reset();
  const { default: worker } = await import('../worker/index.js');
  const pending = [];
  const env = { THINGIVERSE_TOKEN: 'tok', ASSETS: { fetch: async (req) => new Response(`static:${new URL(req.url).pathname}`) } };
  const c = { waitUntil: (p) => pending.push(p) };
  const st = await (await worker.fetch(new Request('https://site.example/api/thingiverse/status', { headers: { 'CF-Connecting-IP': '9.9.9.9' } }), env, c)).json();
  const page = await (await worker.fetch(new Request('https://site.example/index.html'), env, c)).text();
  const gone = await (await worker.fetch(new Request('https://site.example/api/printables/search?q=x'), env, c)).text();
  await Promise.all(pending);
  assert(st.configured === true && st.canConfigure === false, JSON.stringify(st));
  assert(page === 'static:/index.html', page);
  assert(gone === 'static:/api/printables/search', `removed Printables proxy should fall through to static files: ${gone}`);
  return 'status ok, assets ok, no Printables proxy';
});

await test('worker: videos answer Range requests (Safari will not play them otherwise)', async () => {
  const { default: worker } = await import('../worker/index.js');
  const bytes = new Uint8Array(1000).map((_, i) => i % 256);
  let sawRange = false;
  const env = { ASSETS: { fetch: async (req) => { if (req.headers.get('Range')) sawRange = true; return new Response(bytes, { headers: { 'Content-Type': 'video/mp4', ETag: '"v1"' } }); } } };
  const get = (range, method = 'GET') => worker.fetch(new Request('https://site.example/assets/trailer.mp4', { method, headers: range ? { Range: range } : {} }), env, {});
  const full = await get();
  assert(full.status === 200 && full.headers.get('Accept-Ranges') === 'bytes' && (await full.arrayBuffer()).byteLength === 1000, `full: ${full.status} ${full.headers.get('Accept-Ranges')}`);
  const first = await get('bytes=0-99');
  const fb = new Uint8Array(await first.arrayBuffer());
  assert(first.status === 206 && first.headers.get('Content-Range') === 'bytes 0-99/1000' && fb.length === 100 && fb[99] === 99, `0-99: ${first.status} ${first.headers.get('Content-Range')} ${fb.length}`);
  assert(first.headers.get('Content-Type') === 'video/mp4' && first.headers.get('Content-Length') === '100', '206 keeps type, sets length');
  const open = await get('bytes=990-');
  assert(open.status === 206 && open.headers.get('Content-Range') === 'bytes 990-999/1000' && (await open.arrayBuffer()).byteLength === 10, `990-: ${open.headers.get('Content-Range')}`);
  const tail = await get('bytes=-10');
  assert(tail.status === 206 && tail.headers.get('Content-Range') === 'bytes 990-999/1000', `-10: ${tail.headers.get('Content-Range')}`);
  const past = await get('bytes=900-5000');
  assert(past.status === 206 && past.headers.get('Content-Range') === 'bytes 900-999/1000', `900-5000: ${past.headers.get('Content-Range')}`);
  const bad = await get('bytes=1000-1010');
  assert(bad.status === 416 && bad.headers.get('Content-Range') === 'bytes */1000', `1000-: ${bad.status} ${bad.headers.get('Content-Range')}`);
  const head = await get('bytes=0-1', 'HEAD');
  assert(head.status === 206 && head.headers.get('Content-Range') === 'bytes 0-1/1000' && (await head.arrayBuffer()).byteLength === 0, `HEAD: ${head.status}`);
  assert(!sawRange, 'the asset store is asked for the whole file');
  const page = await (await worker.fetch(new Request('https://site.example/index.html', { headers: { Range: 'bytes=0-1' } }), { ASSETS: { fetch: async () => new Response('page') } }, {})).text();
  assert(page === 'page', 'other files go straight to static assets');
  return '200 full, 206 ranges, 416 past the end';
});

globalThis.fetch = realFetch;
const pass = results.filter(Boolean).length;
document.title = `F ${pass}/${results.length}`;
log(`[F] DONE ${pass}/${results.length}`);
