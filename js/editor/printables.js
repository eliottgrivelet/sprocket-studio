// Parametric 3D-printable parts. Each generator returns a watertight BufferGeometry
// in meters, centred on the origin. Holes are cut with CSG so the exported STL
// prints as-is. Results are cached by parameters.

import * as THREE from 'three';
import { Brush, Evaluator, SUBTRACTION, ADDITION } from 'three-bvh-csg';

const ev = new Evaluator();
ev.attributes = ['position', 'normal'];
ev.useGroups = false;
const cache = new Map();

function cached(kind, p, make) {
  const key = kind + JSON.stringify(p);
  if (!cache.has(key)) {
    const g = make();
    g.computeVertexNormals(); g.computeBoundingBox();
    const c = g.boundingBox.getCenter(new THREE.Vector3());
    g.translate(-c.x, -c.y, -c.z); g.computeBoundingBox();
    if (cache.size > 300) cache.clear();
    cache.set(key, g);
  }
  return cache.get(key).clone();
}

const brush = (geo, pos = [0, 0, 0], rot = [0, 0, 0]) => {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g.attributes.uv) g.deleteAttribute('uv');
  const b = new Brush(g); b.position.set(...pos); b.rotation.set(...rot); b.updateMatrixWorld(); return b;
};
function cut(base, holes) { let acc = base; for (const h of holes) acc = ev.evaluate(acc, h, SUBTRACTION); return acc.geometry; }
function join(parts) { let acc = parts[0]; for (const p of parts.slice(1)) acc = ev.evaluate(acc, p, ADDITION); return acc; }
const cyl = (r, h, seg = 28) => new THREE.CylinderGeometry(r, r, h, seg);

// Spur gear (trapezoidal teeth), axis = Y.
export function gear(p) {
  return cached('gear', p, () => {
    const N = Math.max(6, Math.round(p.teeth)), m = p.module;
    const r = (m * N) / 2, ra = r + m, rf = Math.max(r - 1.25 * m, p.bore + m);
    const s = new THREE.Shape();
    const step = (Math.PI * 2) / N;
    for (let i = 0; i < N; i++) {
      const a = i * step;
      const pts = [[rf, a - step * 0.5], [rf, a - step * 0.26], [ra, a - step * 0.12], [ra, a + step * 0.12], [rf, a + step * 0.26]];
      pts.forEach(([rr, aa], k) => (i === 0 && k === 0 ? s.moveTo : s.lineTo).call(s, rr * Math.cos(aa), rr * Math.sin(aa)));
    }
    s.closePath();
    const hole = new THREE.Path(); hole.absarc(0, 0, p.bore, 0, Math.PI * 2, true); s.holes.push(hole);
    return new THREE.ExtrudeGeometry(s, { depth: p.h, bevelEnabled: false, curveSegments: 24 }).rotateX(-Math.PI / 2);
  });
}

// L-bracket with two holes per leg. Legs along +X (horizontal) and +Y (vertical).
export function bracket(p) {
  return cached('bracket', p, () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0); s.lineTo(p.a, 0); s.lineTo(p.a, p.t); s.lineTo(p.t, p.t); s.lineTo(p.t, p.b); s.lineTo(0, p.b); s.closePath();
    const base = brush(new THREE.ExtrudeGeometry(s, { depth: p.w, bevelEnabled: false }).translate(0, 0, -p.w / 2));
    const holes = [];
    for (const f of [0.45, 0.8]) {
      holes.push(brush(cyl(p.hole, p.t * 4, 20), [p.a * f + p.t * (1 - f), p.t / 2, 0]));
      holes.push(brush(cyl(p.hole, p.t * 4, 20), [p.t / 2, p.b * f + p.t * (1 - f), 0], [0, 0, Math.PI / 2]));
    }
    return cut(base, holes);
  });
}

// Clamp for a yellow TT gear motor: base plate + two walls with a shaft hole.
export function motorMount(p) {
  return cached('mount', p, () => {
    const L = 0.07, W = 0.026, H = 0.024, t = p.t;
    const parts = [
      brush(new THREE.BoxGeometry(L, t, W + 2 * t), [0, t / 2, 0]),
      brush(new THREE.BoxGeometry(t, H, W + 2 * t), [L / 2 - t / 2 - 0.004, t + H / 2, 0]),
      brush(new THREE.BoxGeometry(t, H, W + 2 * t), [-L / 2 + t / 2 + 0.004, t + H / 2, 0]),
    ];
    const holes = [
      brush(cyl(0.0045, t * 4), [L / 2 - t / 2 - 0.004, t + 0.011, 0], [0, 0, Math.PI / 2]),
      brush(cyl(p.hole, t * 4), [0.012, t / 2, 0]), brush(cyl(p.hole, t * 4), [-0.012, t / 2, 0]),
    ];
    return cut(join(parts), holes);
  });
}

// Servo horn / arm: rounded bar with a hub and holes along it, lying flat (XZ).
export function servoHorn(p) {
  return cached('horn', p, () => {
    const s = new THREE.Shape();
    const r1 = 0.0045, r2 = 0.0028;
    s.absarc(0, 0, r1, Math.PI / 2, Math.PI * 1.5, false);
    s.lineTo(p.len, -r2); s.absarc(p.len, 0, r2, -Math.PI / 2, Math.PI / 2, false); s.lineTo(0, r1);
    const holeAt = (x, r) => { const h = new THREE.Path(); h.absarc(x, 0, r, 0, Math.PI * 2, true); s.holes.push(h); };
    holeAt(0, 0.0012);
    for (let x = 0.008; x <= p.len + 1e-6; x += 0.004) holeAt(x, 0.0007);
    return new THREE.ExtrudeGeometry(s, { depth: p.t, bevelEnabled: false, curveSegments: 16 }).rotateX(-Math.PI / 2).translate(-p.len / 2, 0, 0);
  });
}

// Hex standoff with a through bore, axis = Y.
export function standoff(p) {
  return cached('standoff', p, () => {
    const s = new THREE.Shape();
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; (i ? s.lineTo : s.moveTo).call(s, p.r * Math.cos(a), p.r * Math.sin(a)); }
    s.closePath();
    const h = new THREE.Path(); h.absarc(0, 0, p.bore, 0, Math.PI * 2, true); s.holes.push(h);
    return new THREE.ExtrudeGeometry(s, { depth: p.h, bevelEnabled: false, curveSegments: 20 }).rotateX(-Math.PI / 2);
  });
}

// V-groove pulley (lathe profile), axis = Y.
export function pulley(p) {
  return cached('pulley', p, () => {
    const { r, h, bore } = p, g = Math.min(r * 0.25, h * 0.35);
    const pts = [[bore, 0], [r, 0], [r, h * 0.2], [r - g, h * 0.5], [r, h * 0.8], [r, h], [bore, h], [bore, 0]].map(([x, y]) => new THREE.Vector2(x, y));
    return new THREE.LatheGeometry(pts, 48);
  });
}

// Chassis plate with a grid of mounting holes, lying flat.
export function holePlate(p) {
  return cached('holeplate', p, () => {
    const s = new THREE.Shape();
    const rr = Math.min(0.005, p.x / 6, p.z / 6), x = p.x / 2, z = p.z / 2;
    s.moveTo(-x + rr, -z); s.lineTo(x - rr, -z); s.quadraticCurveTo(x, -z, x, -z + rr); s.lineTo(x, z - rr);
    s.quadraticCurveTo(x, z, x - rr, z); s.lineTo(-x + rr, z); s.quadraticCurveTo(-x, z, -x, z - rr); s.lineTo(-x, -z + rr); s.quadraticCurveTo(-x, -z, -x + rr, -z);
    const nx = Math.max(1, Math.floor((p.x - 0.008) / p.pitch)), nz = Math.max(1, Math.floor((p.z - 0.008) / p.pitch));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const hx = -nx * p.pitch / 2 + i * p.pitch, hz = -nz * p.pitch / 2 + j * p.pitch;
      const hole = new THREE.Path(); hole.absarc(hx, hz, p.hole, 0, Math.PI * 2, true); s.holes.push(hole);
    }
    return new THREE.ExtrudeGeometry(s, { depth: p.t, bevelEnabled: false, curveSegments: 10 }).rotateX(-Math.PI / 2);
  });
}

// Volume of a closed mesh (m^3), signed-tetrahedron method.
export function geoVolume(geo) {
  const pos = geo.attributes.position.array, idx = geo.index?.array;
  const n = idx ? idx.length : pos.length / 3;
  let v = 0;
  for (let t = 0; t < n; t += 3) {
    const a = (idx ? idx[t] : t) * 3, b = (idx ? idx[t + 1] : t + 1) * 3, c = (idx ? idx[t + 2] : t + 2) * 3;
    v += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  return Math.abs(v / 6);
}
