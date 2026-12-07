// Realistic part surfaces: each material gets its own shine and roughness, and a texture
// drawn once in the browser (no downloads) — brushed metal, wood grain, carbon weave,
// 3D-print layer lines, rubber, foam, circuit board. Textures are shared by every part and
// laid on in real-world size, so a big plate shows more grain than a small one.
import * as THREE from 'three';

// --- quality: weak devices keep the material looks (cheap) but skip the textures
let quality = typeof navigator !== 'undefined' && ((navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2)) ? 'low' : 'high';
export const setSurfaceQuality = (q) => { quality = q; };
export const surfaceQuality = () => quality;

// --- procedural textures (512 px, grey around white so the part colour still shows through)
const N = 512;
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
// smooth value noise that tiles every `period` cells
function noise2(seed, period) {
  const r = rng(seed), g = Array.from({ length: period * period }, r);
  const at = (i, j) => g[((j % period) + period) % period * period + ((i % period) + period) % period];
  return (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * sx, b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * sx;
    return a + (b - a) * sy;
  };
}
function paint(fn) { // fn(x, y) -> brightness 0..1 for each pixel
  const c = document.createElement('canvas'); c.width = c.height = N;
  const ctx = c.getContext('2d'), img = ctx.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = Math.max(0, Math.min(255, Math.round(fn(x, y) * 255))), i = (y * N + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
// Each pattern: how big one tile is in the world (metres) and how to draw it.
const PATTERNS = {
  brushed: { tile: 0.06, draw() { // fine streaks along U
    const r = rng(1), n = noise2(2, 16), rows = Array.from({ length: N }, () => r());
    return paint((x, y) => 0.9 + 0.08 * rows[y] + 0.015 * n((x / N) * 16, (y / N) * 16));
  } },
  wood: { tile: 0.16, draw() { // growth rings warped by noise, running along U
    const n = noise2(3, 8), f = noise2(4, 64);
    return paint((x, y) => { const u = x / N, v = y / N, w = Math.sin((v * 7 + 1.6 * n(u * 2, v * 8)) * Math.PI * 2); return 0.8 + 0.12 * w * Math.abs(w) + 0.06 * f(u * 64, v * 64); });
  } },
  mdf: { tile: 0.05, draw() { const n = noise2(5, 128); return paint((x, y) => 0.88 + 0.12 * n((x / N) * 128, (y / N) * 128)); } },
  carbon: { tile: 0.016, draw() { // 2x2 twill: tows alternate direction, each shaded across its width
    return paint((x, y) => {
      const c = 128, i = Math.floor(x / c), j = Math.floor(y / c), across = ((i + j) & 1) === 0;
      const t = ((across ? y : x) % c) / c, along = ((across ? x : y) % 8) / 8;
      return (across ? 0.62 : 0.95) * (0.75 + 0.25 * Math.sin(t * Math.PI)) * (0.96 + 0.04 * along);
    });
  } },
  weave: { tile: 0.004, draw() { return paint((x, y) => { const c = 64, k = ((Math.floor(x / c) + Math.floor(y / c)) & 1) === 0; const t = ((k ? y : x) % c) / c; return 0.82 + 0.16 * Math.sin(t * Math.PI); }); } },
  layers: { tile: 0.008, draw() { // 0.2 mm layers: 40 ridges a tile, constant V
    const n = noise2(6, 32);
    return paint((x, y) => { const t = ((y / N) * 40) % 1; return 0.8 + 0.2 * Math.sin(t * Math.PI) + 0.03 * n((x / N) * 32, (y / N) * 32); });
  } },
  rubber: { tile: 0.01, draw() { const n = noise2(7, 128), m = noise2(8, 16); return paint((x, y) => 0.84 + 0.1 * n((x / N) * 128, (y / N) * 128) + 0.06 * m((x / N) * 16, (y / N) * 16)); } },
  foam: { tile: 0.02, draw() { const n = noise2(9, 96); return paint((x, y) => { const v = n((x / N) * 96, (y / N) * 96); return v < 0.32 ? 0.55 : 0.85 + 0.15 * v; }); } },
  pcb: { tile: 0.03, draw() { // solder mask over copper: faint traces and vias
    const c = paint(() => 0.94), ctx = c.getContext('2d'), r = rng(10);
    ctx.strokeStyle = 'rgb(252,252,252)'; ctx.lineCap = 'round';
    for (let k = 0; k < 46; k++) {
      ctx.lineWidth = 3 + r() * 5; ctx.beginPath();
      let x = r() * N, y = r() * N; ctx.moveTo(x, y);
      for (let s = 0; s < 3; s++) { const d = (r() * 120 + 30) * (r() < 0.5 ? -1 : 1); if (s % 2) y += d; else x += d; ctx.lineTo(x, y); if (r() < 0.4) { x += d * 0.4; y += d * 0.4; ctx.lineTo(x, y); } }
      ctx.stroke();
    }
    ctx.fillStyle = 'rgb(190,190,190)';
    for (let k = 0; k < 40; k++) { ctx.beginPath(); ctx.arc(r() * N, r() * N, 4, 0, Math.PI * 2); ctx.fill(); }
    return c;
  } },
};
const texCache = new Map();
// The texture for a pattern, as colour (sRGB) or as data (roughness/bump). Made once, shared.
export function patternTexture(name, kind = 'color') {
  const key = `${name}:${kind}`;
  if (texCache.has(key)) return texCache.get(key);
  const p = PATTERNS[name];
  let canvas = texCache.get(`${name}:canvas`);
  if (!canvas) { canvas = p.draw(); texCache.set(`${name}:canvas`, canvas); }
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / p.tile, 1 / p.tile); // UVs are in metres
  t.colorSpace = kind === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

// --- what each material looks like. tex: pattern; map/rmap/bump: where the pattern goes.
const METAL = { metalness: 1, tex: 'brushed', rmap: true, map: true };
const PRINT = { metalness: 0, roughness: 0.5, tex: 'layers', bump: 0.6, map: true };
export const SURFACES = {
  aluminium: { ...METAL, roughness: 0.36 }, aluminium_tooling: { ...METAL, roughness: 0.28 },
  steel: { ...METAL, roughness: 0.42 }, stainless: { ...METAL, roughness: 0.26 }, brass: { ...METAL, roughness: 0.3 },
  metal_part: { ...METAL, roughness: 0.34 }, // screws, shafts, motor cans
  pla: PRINT, petg: { ...PRINT, roughness: 0.3, clearcoat: 0.4 }, abs: { ...PRINT, roughness: 0.6 }, asa: { ...PRINT, roughness: 0.65 },
  nylon: { ...PRINT, roughness: 0.7 }, cf_nylon: { ...PRINT, roughness: 0.75 }, tpu: { ...PRINT, roughness: 0.7 },
  resin: { metalness: 0, roughness: 0.32 }, tough_resin: { metalness: 0, roughness: 0.4 },
  polycarbonate: { metalness: 0, roughness: 0.04, clearcoat: 1, opacity: 0.55 }, acrylic: { metalness: 0, roughness: 0.03, clearcoat: 1, opacity: 0.5 },
  hdpe: { metalness: 0, roughness: 0.55, tex: 'mdf', bump: 0.15 }, uhmw: { metalness: 0, roughness: 0.6, tex: 'mdf', bump: 0.15 },
  plywood: { metalness: 0, roughness: 0.72, tex: 'wood', map: true, bump: 0.4 }, mdf: { metalness: 0, roughness: 0.85, tex: 'mdf', map: true, bump: 0.3 },
  fibreglass: { metalness: 0, roughness: 0.45, tex: 'weave', map: true, clearcoat: 0.3 },
  carbon: { metalness: 0, roughness: 0.38, tex: 'carbon', map: true, rmap: true, clearcoat: 0.8 },
  rubber: { metalness: 0, roughness: 0.92, tex: 'rubber', map: true, bump: 0.5 }, neoprene: { metalness: 0, roughness: 0.95, tex: 'rubber', map: true, bump: 0.4 },
  silicone: { metalness: 0, roughness: 0.6, tex: 'rubber', bump: 0.2 }, foam: { metalness: 0, roughness: 1, tex: 'foam', map: true, bump: 0.8 },
  pcb: { metalness: 0, roughness: 0.42, tex: 'pcb', map: true, bump: 0.5, clearcoat: 0.25 },
  plastic: { metalness: 0, roughness: 0.48 }, // moulded parts: smooth, no texture
};

// A material for surface `id` in colour `color`. emissive stays available (LEDs glow).
export function surface(id, color) {
  const s = SURFACES[id] || SURFACES.plastic;
  const physical = !!s.clearcoat;
  const m = new (physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ color, metalness: s.metalness ?? 0, roughness: s.roughness ?? 0.5 });
  if (physical) { m.clearcoat = s.clearcoat; m.clearcoatRoughness = 0.08; }
  if (s.opacity) { m.transparent = true; m.opacity = s.opacity; }
  if (s.tex && quality === 'high') {
    if (s.map) m.map = patternTexture(s.tex, 'color');
    if (s.rmap) m.roughnessMap = patternTexture(s.tex, 'data');
    if (s.bump) { m.bumpMap = patternTexture(s.tex, 'data'); m.bumpScale = s.bump; }
  }
  m.userData.surface = id;
  return m;
}

// Lay UVs on a geometry in metres by projecting each face along its main axis (box mapping):
// sides get (along, up) so print layers and wood grain run level; tops get (x, z).
// m: the mesh's matrix inside its part, so a rotated sub-mesh keeps the part's directions.
export function worldUV(geo, m) {
  const pos = geo.getAttribute('position');
  if (!pos) return;
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const nor = geo.getAttribute('normal'), uv = new Float32Array(pos.count * 2);
  const p = new THREE.Vector3(), n = new THREE.Vector3(), nm = m ? new THREE.Matrix3().getNormalMatrix(m) : null;
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i); n.fromBufferAttribute(nor, i);
    if (m) { p.applyMatrix4(m); n.applyMatrix3(nm); }
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    if (ay >= ax && ay >= az) { uv[i * 2] = p.x; uv[i * 2 + 1] = p.z; }
    else if (ax >= az) { uv[i * 2] = p.z; uv[i * 2 + 1] = p.y; }
    else { uv[i * 2] = p.x; uv[i * 2 + 1] = p.y; }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

const PCB_COLORS = ['#166534', '#1e3a8a', '#18181b', '#991b1b', '#5b21b6', '#0f766e', '#065f46'].map((c) => new THREE.Color(c).getHex());

// Give a freshly built part its surfaces. body: the part's material id (null when it has none):
// meshes in the part's own colour get it; the rest are judged by how they were drawn
// (shiny -> metal, matte -> rubber, board colours on thin slabs -> circuit board).
export function dress(group, color, body) {
  const main = new THREE.Color(color).getHex();
  group.traverse((mesh) => {
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const old = mesh.material;
    if (!old?.isMeshStandardMaterial || old.map || old.userData.surface || old.transparent) return; // screens, decals, glass: leave them
    const hex = old.color.getHex();
    let id;
    if (body && hex === main) id = body;
    else if (old.metalness >= 0.6) id = 'metal_part';
    else if (old.roughness >= 0.85) id = 'rubber';
    else if (PCB_COLORS.includes(hex) && thinSlab(mesh.geometry)) id = 'pcb';
    else id = 'plastic';
    const m = surface(id, old.color.clone());
    m.side = old.side; m.flatShading = old.flatShading;
    if (old.emissive) { m.emissive.copy(old.emissive); m.emissiveIntensity = old.emissiveIntensity; }
    mesh.material = m; old.dispose();
    if (m.map || m.bumpMap || m.roughnessMap) { mesh.updateMatrix(); worldUV(mesh.geometry, mesh.matrix); }
  });
  return group;
}
function thinSlab(geo) {
  geo.computeBoundingBox();
  const s = geo.boundingBox.getSize(new THREE.Vector3()), d = [s.x, s.y, s.z].sort((a, b) => a - b);
  return d[0] < 0.004 && d[1] > 0.008;
}

// --- a soft photo-studio room for reflections: dark walls, a big softbox above and two strips.
export function studioEnvironment(renderer) {
  const scene = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(10, 6, 10), new THREE.MeshBasicMaterial({ color: '#b4bcc8', side: THREE.BackSide }));
  room.position.y = 2; scene.add(room);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshBasicMaterial({ color: '#7c838e' }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.9; scene.add(floor);
  const light = (w, h, x, y, z, k, ry = 0, rx = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k) }));
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0); m.lookAt(0, 0.5, 0); scene.add(m);
  };
  light(4, 3, 0, 4.9, 0, 6); // softbox overhead
  light(1, 4, -4.9, 2, 1, 4); light(1, 4, 4.9, 2, -1, 3); // strip lights left and right
  light(3, 1.5, 0, 1.5, 4.9, 2.5); // fill in front
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromScene(scene, 0.03).texture;
  pm.dispose();
  scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  return env;
}
