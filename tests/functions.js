// Tests for the Cloudflare Pages Functions in /functions, run in the browser with
// fetch and caches.default stubbed (no wrangler needed). Logs "[F] PASS|FAIL ...".
import { onRequest as tv } from '../functions/api/thingiverse/[[path]].js';
import { onRequest as pr } from '../functions/api/printables/[[path]].js';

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
  routes.push([/printables\.com\/graphql/, () => new Response('{"data":{}}', { status: 200 })]);
  let last;
  for (let i = 0; i < 61; i++) last = await ctx(pr, `search?q=gear${i}`, { ip: '9.9.9.9' });
  const other = await ctx(pr, 'search?q=gear', { ip: '8.8.8.8' });
  assert(last.status === 429 && other.status === 200, `${last.status} ${other.status}`);
  return 'other IPs unaffected';
});

await test('printables: search sends the fixed query with variables', async () => {
  reset();
  routes.push([/printables\.com\/graphql/, () => new Response('{"data":{"searchPrints2":{"totalCount":1,"items":[]}}}', { status: 200 })]);
  const r = await ctx(pr, 'search?q=servo%22%20horn&page=3');
  assert(r.status === 200, r.status);
  const sent = JSON.parse(calls[0].init.body);
  assert(sent.query.startsWith('query S(') && sent.variables.q === 'servo" horn' && sent.variables.offset === 48, JSON.stringify(sent.variables));
  return JSON.stringify(sent.variables);
});

await test('printables: download only from files.printables.com', async () => {
  reset();
  let link = 'https://evil.example/x.stl';
  routes.push([/printables\.com\/graphql/, () => new Response(JSON.stringify({ data: { getDownloadLink: { ok: true, output: { link } } } }), { status: 200 })]);
  routes.push([/files\.printables\.com/, () => new Response(new Uint8Array(10), { status: 200 })]);
  const bad = await ctx(pr, 'file/1/2');
  link = 'https://files.printables.com/media/prints/1/stls/2/bracket.stl';
  const good = await ctx(pr, 'file/1/2');
  assert(bad.status === 502 && good.status === 200 && decodeURIComponent(good.headers.get('X-File-Name')) === 'bracket.stl', `${bad.status} ${good.status}`);
  assert(!calls.some((c) => c.url.includes('evil.example')), 'fetched the bad host');
  return 'evil.example refused';
});

await test('printables: upstream failure is a JSON 502, not a crash', async () => {
  reset();
  routes.push([/api\.printables\.com/, () => new Response('blocked', { status: 403 })]);
  const r = await ctx(pr, 'search?q=gripper', { ip: '7.7.7.7' }).catch((e) => ({ status: 'threw', e }));
  assert(r.status === 502, `got ${r.status} ${r.e?.message || ''}`);
  const b = await r.json();
  assert(/HTTP 403/.test(b.error), b.error);
  return b.error;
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
  const miss = await worker.fetch(new Request('https://site.example/api/printables/nope'), env, c);
  await Promise.all(pending);
  assert(st.configured === true && st.canConfigure === false, JSON.stringify(st));
  assert(page === 'static:/index.html', page);
  assert(miss.status === 404, `printables unknown path -> ${miss.status}`);
  return 'status ok, assets ok, unknown api 404';
});

globalThis.fetch = realFetch;
const pass = results.filter(Boolean).length;
document.title = `F ${pass}/${results.length}`;
log(`[F] DONE ${pass}/${results.length}`);
