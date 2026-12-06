// Hash router. Mirrors the original route tree:
//   /  /login  /signup  /forgot-password  /reset-password  /dashboard  /community
//   /tutorials  /project/$id  /share/$token
// (In the original, /project/$id hands off to a separate editor origin; here the
// editor lives in the same app at /project/$id.)

const routes = [];
let current = null;

export function route(pattern, load, opts = {}) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/\$([a-z]+)/gi, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  routes.push({ re, keys, load, opts });
}

export function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  return { path, query: new URLSearchParams(qs || '') };
}

export function navigate(to, { replace = false } = {}) {
  const url = '#' + to;
  if (replace) history.replaceState(null, '', url); else history.pushState(null, '', url);
  resolve();
}

export async function resolve() {
  const { path, query } = parseHash();
  for (const r of routes) {
    const m = path.match(r.re);
    if (!m) continue;
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    if (current?.cleanup) { try { current.cleanup(); } catch (e) { console.warn(e); } }
    current = null;
    const app = document.getElementById('app');
    const guard = r.opts.guard ? await r.opts.guard({ path, query, params }) : true;
    if (guard !== true) return;
    const mod = await r.load();
    app.innerHTML = '';
    window.scrollTo(0, 0);
    current = (await mod.default({ app, params, query })) || null;
    return;
  }
  navigate('/', { replace: true });
}

// Back/forward and manual hash edits fire hashchange; navigate() resolves itself.
window.addEventListener('hashchange', resolve);
