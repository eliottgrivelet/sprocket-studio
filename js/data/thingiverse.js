// Thingiverse search through the local server's proxy (serve.ps1 -> /api/thingiverse/*).
// The app token stays on the server; the browser never sees it.

const BASE = new URL('../../api/thingiverse/', import.meta.url).href;
export const PRINTABLE = /\.(stl|3mf|obj|ply|glb|gltf)$/i;

async function call(path, opts) {
  let res;
  try { res = await fetch(BASE + path, opts); }
  catch { throw new Error("Can't reach the local server. Start Sprocket Studio with start.cmd."); }
  const isJson = (res.headers.get('content-type') || '').includes('json');
  if (res.status === 404 && !isJson) throw Object.assign(new Error('Thingiverse search needs the included server (start.cmd). This host only serves static files.'), { code: 'no_server' });
  const data = isJson ? await res.json() : null;
  if (!res.ok) {
    if (data?.error === 'not_configured') throw Object.assign(new Error('Thingiverse is not connected yet.'), { code: 'not_configured' });
    throw new Error(data?.error || `Server error (HTTP ${res.status})`);
  }
  return { res, data };
}

export async function status() {
  try { return (await call('status')).data; }
  catch (e) { return { configured: false, error: e.message, code: e.code || 'no_server' }; }
}

export async function connect(token) {
  return (await call('token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) })).data;
}

const normThing = (t) => ({
  id: t.id, name: t.name || `Thing ${t.id}`,
  thumbnail: t.thumbnail || t.preview_image || t.default_image?.url || '',
  author: t.creator?.name || t.creator?.first_name || 'unknown maker',
  likes: t.like_count ?? t.likes_count ?? 0,
  url: t.public_url || `https://www.thingiverse.com/thing:${t.id}`,
});

export async function search(q, page = 1) {
  const { data } = await call(`search?q=${encodeURIComponent(q)}&page=${page}`);
  const hits = Array.isArray(data) ? data : data?.hits || [];
  return { total: data?.total ?? hits.length, hits: hits.map(normThing) };
}

export async function thing(id) {
  const [{ data: t }, { data: files }] = await Promise.all([call(`thing/${id}`), call(`thing/${id}/files`)]);
  return {
    ...normThing(t), license: t.license || 'See the Thing page',
    files: (Array.isArray(files) ? files : []).map((f) => ({ id: f.id, name: f.name, size: f.size || 0, printable: PRINTABLE.test(f.name || '') })),
  };
}

export async function downloadFile(_thingId, fileId) {
  const { res } = await call(`file/${fileId}`);
  return { bytes: await res.arrayBuffer(), name: decodeURIComponent(res.headers.get('x-file-name') || '') };
}
