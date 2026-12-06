// Printables search through the local server (serve.ps1 -> /api/printables/*).
// Printables' public API needs no account. Same interface as thingiverse.js.
import { PRINTABLE } from './thingiverse.js';

const BASE = new URL('../../api/printables/', import.meta.url).href;
const MEDIA = 'https://media.printables.com/';

async function call(path) {
  let res;
  try { res = await fetch(BASE + path); }
  catch { throw new Error("Can't reach the local server. Start Sprocket Studio with start.cmd."); }
  const isJson = (res.headers.get('content-type') || '').includes('json');
  if (res.status === 404 && !isJson) throw Object.assign(new Error('Printables search needs the included server (start.cmd). This host only serves static files.'), { code: 'no_server' });
  if (!res.ok) throw new Error((isJson && (await res.json()).error) || `Server error (HTTP ${res.status})`);
  return res;
}
async function gql(path) {
  const body = await (await call(path)).json();
  if (body.errors?.length) throw new Error(`Printables: ${body.errors[0].message}`);
  return body.data;
}

const norm = (p) => ({
  id: p.id, name: p.name,
  thumbnail: p.image?.filePath ? MEDIA + p.image.filePath : '',
  author: p.user?.publicUsername || 'unknown maker',
  likes: p.likesCount ?? 0,
  license: p.license?.name?.replace(/\s+/g, ' ') || 'See the model page',
  url: `https://www.printables.com/model/${p.id}${p.slug ? '-' + p.slug : ''}`,
});

export async function status() { return { configured: true }; } // no account needed

export async function search(q, page = 1) {
  const d = await gql(`search?q=${encodeURIComponent(q)}&page=${page}`);
  const r = d.searchPrints2 || { totalCount: 0, items: [] };
  return { total: Math.min(r.totalCount, 24 * 40), more: r.totalCount > 24 * 40, hits: r.items.map(norm) };
}

export async function thing(id) {
  const d = await gql(`model/${id}`);
  if (!d.print) throw new Error('That model was not found (it may be private or removed).');
  return { ...norm(d.print), files: (d.print.stls || []).map((f) => ({ id: f.id, name: f.name, size: f.fileSize || 0, printable: PRINTABLE.test(f.name || '') })) };
}

export async function downloadFile(thingId, fileId) {
  const res = await call(`file/${thingId}/${fileId}`);
  return { bytes: await res.arrayBuffer(), name: decodeURIComponent(res.headers.get('x-file-name') || '') };
}
