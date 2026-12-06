// Turns a 3D-print file (STL / 3MF / OBJ / PLY / GLB / GLTF) into a mesh asset.
//
// Pipeline: parse -> bake all meshes into one triangle soup -> Z-up to Y-up for
// print formats -> weld vertices -> simplify if huge -> centre -> measure.

import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { putAsset } from '../data/assets.js';

export const ACCEPT = '.stl,.3mf,.obj,.ply,.glb,.gltf';
export const MAX_BYTES = 80 * 1024 * 1024;
export const MAX_TRIANGLES = 120_000;
export const UNITS = { mm: 0.001, cm: 0.01, in: 0.0254, m: 1 };

// Sample files on a CORS-friendly CDN (three.js example models).
const GH = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models';
export const SAMPLES = [
  { name: 'Slotted disk (STL)', url: `${GH}/stl/ascii/slotted_disk.stl` },
  { name: 'Robot head pan (STL)', url: `${GH}/stl/binary/pr2_head_pan.stl` },
  { name: 'Cube gears (3MF)', url: `${GH}/3mf/cube_gears.3mf` },
  { name: 'Lucy statue, 100k tris (PLY)', url: `${GH}/ply/binary/Lucy100k.ply` },
];

export function formatOf(name, bytes) {
  const ext = (name.match(/\.([a-z0-9]+)(?:$|\?)/i)?.[1] || '').toLowerCase();
  if (['stl', '3mf', 'obj', 'ply', 'glb', 'gltf'].includes(ext)) return ext;
  if (bytes) { // sniff
    const head = new TextDecoder().decode(new Uint8Array(bytes, 0, Math.min(256, bytes.byteLength)));
    if (head.startsWith('glTF')) return 'glb';
    if (head.startsWith('PK')) return '3mf';
    if (head.startsWith('ply')) return 'ply';
    if (/^\s*solid\s/.test(head) || bytes.byteLength > 84) return 'stl';
  }
  return null;
}

async function parse(format, bytes) {
  const text = () => new TextDecoder().decode(bytes);
  switch (format) {
    case 'stl': { const { STLLoader } = await import('three/addons/loaders/STLLoader.js'); return { root: new THREE.Mesh(new STLLoader().parse(bytes)), zUp: true }; }
    case '3mf': { const { ThreeMFLoader } = await import('three/addons/loaders/3MFLoader.js'); return { root: new ThreeMFLoader().parse(bytes), zUp: true }; }
    case 'ply': { const { PLYLoader } = await import('three/addons/loaders/PLYLoader.js'); return { root: new THREE.Mesh(new PLYLoader().parse(bytes)), zUp: false }; }
    case 'obj': { const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js'); return { root: new OBJLoader().parse(text()), zUp: false }; }
    case 'glb': case 'gltf': {
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      const gltf = await new GLTFLoader().parseAsync(format === 'gltf' ? text() : bytes, '');
      return { root: gltf.scene, zUp: false };
    }
  }
  throw new Error('Unsupported file type. Use STL, 3MF, OBJ, PLY or GLB.');
}

// All meshes -> one Float32Array of triangle positions (world space).
function bake(root, zUp) {
  if (zUp) { const g = new THREE.Group(); g.add(root); g.rotation.x = -Math.PI / 2; root = g; }
  root.updateMatrixWorld(true);
  const chunks = [];
  let total = 0;
  root.traverse((m) => {
    if (!m.isMesh || !m.geometry?.attributes?.position) return;
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    const p = g.attributes.position.array;
    chunks.push(p); total += p.length;
  });
  if (!total) throw new Error("That file doesn't contain any 3D triangles.");
  const out = new Float32Array(total);
  let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

// Vertex-clustering simplification: snap vertices to a grid and drop collapsed triangles.
export function simplify(positions, index, target) {
  const box = new THREE.Box3().setFromArray(positions);
  const size = box.getSize(new THREE.Vector3());
  const nv = positions.length / 3;
  let res = 400;
  for (;;) {
    const cell = Math.max(size.x, size.y, size.z) / res;
    const key = new Map(), sums = [], remap = new Uint32Array(nv);
    for (let i = 0; i < nv; i++) {
      const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
      const k = Math.floor((x - box.min.x) / cell) + Math.floor((y - box.min.y) / cell) * 4096 + Math.floor((z - box.min.z) / cell) * 4096 * 4096;
      let id = key.get(k);
      if (id === undefined) { id = sums.length / 4; key.set(k, id); sums.push(0, 0, 0, 0); }
      sums[id * 4] += x; sums[id * 4 + 1] += y; sums[id * 4 + 2] += z; sums[id * 4 + 3]++;
      remap[i] = id;
    }
    const tris = [];
    const seen = new Set();
    for (let t = 0; t < index.length; t += 3) {
      const a = remap[index[t]], b = remap[index[t + 1]], c = remap[index[t + 2]];
      if (a === b || b === c || a === c) continue;
      const sig = [a, b, c].sort((p, q) => p - q).join(',');
      if (seen.has(sig)) continue;
      seen.add(sig); tris.push(a, b, c);
    }
    if (tris.length / 3 <= target || res <= 20) {
      const pos = new Float32Array((sums.length / 4) * 3);
      for (let i = 0; i < sums.length / 4; i++) { const n = sums[i * 4 + 3]; pos[i * 3] = sums[i * 4] / n; pos[i * 3 + 1] = sums[i * 4 + 1] / n; pos[i * 3 + 2] = sums[i * 4 + 2] / n; }
      return { positions: pos, index: new Uint32Array(tris) };
    }
    res = Math.floor(res * 0.75);
  }
}

export function meshVolume(positions, index) {
  let v = 0;
  const n = index ? index.length : positions.length / 3;
  const P = (i) => (index ? index[i] : i) * 3;
  for (let t = 0; t < n; t += 3) {
    const a = P(t), b = P(t + 1), c = P(t + 2);
    v += positions[a] * (positions[b + 1] * positions[c + 2] - positions[b + 2] * positions[c + 1])
      - positions[a + 1] * (positions[b] * positions[c + 2] - positions[b + 2] * positions[c])
      + positions[a + 2] * (positions[b] * positions[c + 1] - positions[b + 1] * positions[c]);
  }
  return Math.abs(v / 6);
}

export function guessUnit(format, maxDim) {
  if (format === 'glb' || format === 'gltf') return maxDim > 20 ? 'mm' : 'm';
  if (maxDim < 0.5) return 'm'; // already tiny numbers: probably meters
  if (maxDim < 3) return 'cm'; // a 1-3 mm robot part is implausible
  return 'mm'; // print files are almost always millimetres
}

// bytes: ArrayBuffer. Returns the stored asset's metadata.
export async function importMesh(name, bytes, { owner, source, attribution } = {}) {
  if (bytes.byteLength > MAX_BYTES) throw new Error(`That file is ${(bytes.byteLength / 1e6).toFixed(0)} MB; the limit is 80 MB.`);
  const format = formatOf(name, bytes);
  if (!format) throw new Error('Unsupported file type. Use STL, 3MF, OBJ, PLY or GLB.');
  let parsed;
  try { parsed = await parse(format, bytes); }
  catch (e) { throw new Error(`Couldn't read that ${format.toUpperCase()} file (${e.message}).`); }
  const soup = bake(parsed.root, parsed.zUp);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(soup, 3));
  g.computeBoundingBox();
  const diag = g.boundingBox.getSize(new THREE.Vector3()).length() || 1;
  const welded = mergeVertices(g, diag * 1e-6);
  let positions = welded.attributes.position.array, index = welded.index.array;
  const originalTris = index.length / 3;
  if (originalTris > MAX_TRIANGLES) ({ positions, index } = simplify(positions, index, MAX_TRIANGLES));
  // centre on the bounding box
  const box = new THREE.Box3().setFromArray(positions);
  const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  positions = Float32Array.from(positions);
  for (let i = 0; i < positions.length; i += 3) { positions[i] -= c.x; positions[i + 1] -= c.y; positions[i + 2] -= c.z; }
  const triangles = index.length / 3;
  return putAsset({
    id: `mesh_${crypto.randomUUID().slice(0, 13)}`,
    name: name.replace(/\.[a-z0-9]+$/i, '').slice(0, 60) || 'Imported part',
    format, unit: guessUnit(format, Math.max(size.x, size.y, size.z)),
    positions, index: Uint32Array.from(index), triangles, originalTriangles: originalTris,
    size: { x: size.x, y: size.y, z: size.z }, volume: meshVolume(positions, index),
    owner: owner || null, source: source || 'upload', attribution: attribution || null, created_at: new Date().toISOString(),
  });
}

// Accepts direct file links; rewrites GitHub "blob" pages; explains page links.
export function normalizeUrl(raw) {
  let u;
  try { u = new URL(raw.trim()); } catch { throw new Error("That doesn't look like a web address."); }
  const gh = u.hostname === 'github.com' && u.pathname.match(/^\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(.+)$/);
  if (gh) return `https://raw.githubusercontent.com/${gh[1]}/${gh[2]}/${gh[3]}`;
  const sites = { 'thingiverse.com': 'Thingiverse', 'printables.com': 'Printables', 'myminifactory.com': 'MyMiniFactory', 'cults3d.com': 'Cults3D', 'makerworld.com': 'MakerWorld', 'thangs.com': 'Thangs' };
  const site = Object.entries(sites).find(([d]) => u.hostname === d || u.hostname.endsWith('.' + d));
  if (site && !formatOf(u.pathname)) {
    throw new Error(`${site[1]} doesn't let other websites download its files directly. Click "Download" on that page, then drag the STL/3MF file into the workshop.`);
  }
  return u.href;
}

export async function importFromUrl(raw, opts) {
  const url = normalizeUrl(raw);
  let res;
  try { res = await fetch(url, { mode: 'cors' }); }
  catch { throw new Error("That site blocks downloads from other websites (CORS). Download the file yourself and drag it in, or use a GitHub / direct CDN link."); }
  if (!res.ok) throw new Error(`Download failed (HTTP ${res.status}).`);
  const bytes = await res.arrayBuffer();
  const name = decodeURIComponent(new URL(url).pathname.split('/').pop() || 'download.stl');
  return importMesh(name, bytes, { ...opts, source: url });
}
