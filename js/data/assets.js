// Mesh asset store for uploaded 3D-print files.
//
// Meshes are too big for localStorage (where projects live), so they go in
// IndexedDB and projects reference them by id: { type: 'custom', params: { asset } }.
// Assets are immutable, so forks and duplicates can share them. A sync in-memory
// cache lets the 3D code build parts synchronously once preloadAssets() has run.

import * as THREE from 'three';
import { enabled as cloudEnabled, client as cloudClient } from './cloud.js';
import { CONFIG } from '../config.js';

const DB_NAME = 'sprocket-assets', STORE = 'meshes';
const cache = new Map(); // id -> { meta, geometry }
let dbp = null;

// If IndexedDB is unavailable (some private modes, sandboxed frames) or never
// answers, keep meshes in memory for this session instead of failing.
const mem = new Map();
const memStore = {
  put: (r) => { mem.set(r.id, r); }, delete: (id) => { mem.delete(id); },
  get: (id) => ({ result: mem.get(id) }), getAll: () => ({ result: [...mem.values()] }),
};
export let persistent = true;

function open() {
  return (dbp ||= new Promise((res) => {
    const fallback = () => { persistent = false; res(null); };
    if (globalThis.__SPROCKET_MEMORY_ASSETS) return fallback(); // headless tests: virtual time stalls IndexedDB
    const timer = setTimeout(fallback, 2500);
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.onsuccess = () => { clearTimeout(timer); res(req.result); };
      req.onerror = () => { clearTimeout(timer); fallback(); };
    } catch { clearTimeout(timer); fallback(); }
  }));
}
async function tx(mode, fn) {
  const db = await open();
  const unwrap = (out) => (out && typeof out === 'object' && 'result' in out ? out.result : out);
  if (!db) return unwrap(fn(memStore));
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => res(unwrap(out));
    t.onerror = () => rej(t.error);
  });
}

function toGeometry(rec) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(rec.positions, 3));
  if (rec.index) g.setIndex(new THREE.BufferAttribute(rec.index, 1));
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.userData.shared = true; // viewport must not dispose cached geometry
  return g;
}

const metaOf = (rec) => ({ id: rec.id, name: rec.name, format: rec.format, unit: rec.unit, triangles: rec.triangles,
  size: rec.size, volume: rec.volume, owner: rec.owner, created_at: rec.created_at, source: rec.source, attribution: rec.attribution || null });

// rec: { id, name, format, unit, positions: Float32Array, index: Uint32Array|null, triangles, size:{x,y,z}, volume, owner, source }
export async function putAsset(rec, { upload = true } = {}) {
  await tx('readwrite', (s) => s.put(rec));
  if (cloudEnabled && upload) await uploadMesh(rec); // so other devices and viewers can load it
  cache.set(rec.id, { meta: metaOf(rec), geometry: toGeometry(rec) });
  return metaOf(rec);
}

export async function listAssets(ownerId) {
  const all = await tx('readonly', (s) => s.getAll());
  return all.filter((r) => !ownerId || r.owner === ownerId).map(metaOf).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function deleteAsset(id) { await tx('readwrite', (s) => s.delete(id)); cache.delete(id); }

export const getCached = (id) => cache.get(id) || null;

async function getRaw(id) { return tx('readonly', (s) => s.get(id)); }

export function assetIdsIn(content) {
  const ids = new Set();
  const walk = (objs) => { for (const o of objs || []) { if (o.type === 'custom' && o.params?.asset) ids.add(o.params.asset); if (o.children) walk(o.children); } };
  walk(content?.objects);
  return [...ids];
}

// Load every mesh a project needs into the sync cache. Returns ids that are missing.
export async function preloadAssets(content) {
  const missing = [];
  for (const id of assetIdsIn(content)) {
    if (cache.has(id)) continue;
    let rec = await getRaw(id).catch(() => null);
    if (!rec && cloudEnabled) rec = await downloadMesh(id);
    if (rec) cache.set(id, { meta: metaOf(rec), geometry: toGeometry(rec) });
    else missing.push(id);
  }
  return missing;
}

// --- portable bundles (project download/import embeds the meshes)
const b64 = (buf) => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (str) => { const s = atob(str); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };

export async function exportAssets(content) {
  const out = {};
  for (const id of assetIdsIn(content)) {
    const r = await getRaw(id);
    if (!r) continue;
    out[id] = { ...metaOf(r), positions: b64(r.positions.buffer), index: r.index ? b64(r.index.buffer) : null };
  }
  return out;
}

export async function importAssets(bundle, ownerId) {
  for (const [id, a] of Object.entries(bundle || {})) {
    if (await getRaw(id)) continue;
    await putAsset({ ...a, id, owner: ownerId ?? a.owner, positions: new Float32Array(unb64(a.positions)), index: a.index ? new Uint32Array(unb64(a.index)) : null });
  }
}

// --- hosted mode: meshes also live in Supabase Storage (bucket "meshes", <id>.bin)
// File layout: "SPM1" | u32 meta length | meta JSON | Float32 positions | Uint32 index
const MAGIC = 0x314d5053; // "SPM1"
function encodeMesh(rec) {
  const meta = new TextEncoder().encode(JSON.stringify({ ...metaOf(rec), nPos: rec.positions.length, nIdx: rec.index?.length || 0 }));
  const pad = (4 - ((8 + meta.length) % 4)) % 4;
  const head = 8 + meta.length + pad;
  const buf = new ArrayBuffer(head + rec.positions.byteLength + (rec.index?.byteLength || 0));
  const dv = new DataView(buf);
  dv.setUint32(0, MAGIC, true); dv.setUint32(4, meta.length, true);
  new Uint8Array(buf, 8, meta.length).set(meta);
  new Float32Array(buf, head, rec.positions.length).set(rec.positions);
  if (rec.index) new Uint32Array(buf, head + rec.positions.byteLength, rec.index.length).set(rec.index);
  return buf;
}
function decodeMesh(buf) {
  const dv = new DataView(buf);
  if (buf.byteLength < 8 || dv.getUint32(0, true) !== MAGIC) throw new Error('Not a Sprocket mesh file');
  const len = dv.getUint32(4, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len)));
  const head = 8 + len + ((4 - ((8 + len) % 4)) % 4);
  const positions = new Float32Array(buf.slice(head, head + meta.nPos * 4));
  const index = meta.nIdx ? new Uint32Array(buf.slice(head + meta.nPos * 4, head + meta.nPos * 4 + meta.nIdx * 4)) : null;
  delete meta.nPos; delete meta.nIdx;
  return { ...meta, positions, index };
}
const validId = (id) => /^mesh_[0-9a-f-]{13,36}$/.test(id);

async function uploadMesh(rec) {
  if (!validId(rec.id)) return;
  const { error } = await cloudClient().storage.from('meshes')
    .upload(`${rec.id}.bin`, new Blob([encodeMesh(rec)], { type: 'application/octet-stream' }), { upsert: false, cacheControl: '31536000' });
  // "already exists" is fine: meshes are immutable, so the stored copy is the same one
  if (error && !/exists|Duplicate/i.test(error.message)) throw new Error(`Couldn't upload the mesh: ${error.message}`);
}

async function downloadMesh(id) {
  if (!validId(id)) return null;
  try {
    const res = await fetch(`${CONFIG.supabaseUrl}/storage/v1/object/public/meshes/${id}.bin`);
    if (!res.ok) return null;
    const rec = decodeMesh(await res.arrayBuffer());
    if (rec.id !== id) return null;
    await tx('readwrite', (s) => s.put(rec)).catch(() => {}); // keep a local copy
    return rec;
  } catch (e) { console.warn('mesh download failed', id, e); return null; }
}

// Exposed for tests.
export const _meshCodec = { encodeMesh, decodeMesh };
