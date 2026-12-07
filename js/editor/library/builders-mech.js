// More procedural models: rotary parts, transmissions, linear motion, motors, wheels, arms,
// fluid parts, enclosures. Same rules as builders.js (metres out, mm params, long parts on X,
// shafts along +X like the built-in motors).
import * as THREE from 'three';
import { M, mat, metal, soft, box, cyl, ring, alongX, poly, circle, hexPrism, mmv } from './builders.js';
import * as PR from '../printables.js';

const X = [0, 0, Math.PI / 2]; // rotate a Y-axis primitive onto X
const dark = () => mat('#1f2937');
const lathe = (pts, seg = 40) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-5), y)), seg);
// closed "stadium" loop (belt/chain/track) in the XY plane, width along Z
function loop(a, r, t, w) {
  const s = new THREE.Shape(); s.absarc(-a / 2, 0, r + t, Math.PI / 2, Math.PI * 1.5, false); s.absarc(a / 2, 0, r + t, -Math.PI / 2, Math.PI / 2, false);
  const hole = new THREE.Path(); hole.absarc(-a / 2, 0, r, Math.PI / 2, Math.PI * 1.5, false); hole.absarc(a / 2, 0, r, -Math.PI / 2, Math.PI / 2, false); s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false, curveSegments: 20 }); g.translate(0, 0, -w / 2);
  return g;
}
function helix(R, wire, turns, len, seg = 12) {
  const pts = []; const n = Math.max(24, turns * 16);
  for (let i = 0; i <= n; i++) { const a = (i / n) * turns * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * R, -len / 2 + (i / n) * len, Math.sin(a) * R)); }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, wire, 6, false);
}
const gearGeo = (teeth, module, h, bore) => PR.gear({ teeth, module: mmv(module), h: mmv(h), bore: mmv(bore) / 2 }); // bore: diameter in mm

export const MECH_BUILDERS = {
  shaft(p, c) {
    const d = mmv(p.d || 8), L = mmv(p.length || 100), m = metal(c);
    switch (p.form) {
      case 'hex': return [M(hexPrism(d, L).rotateZ(Math.PI / 2), m)];
      case 'hollow': return [M(ring(d / 2, d / 2 - mmv(1.5), L), m, null, X)];
      case 'd': return [M(cyl(d / 2, L, 24), m, null, X), M(box(L, mmv(0.4), d * 0.7), mat('#52525b'), [0, d * 0.42, 0])];
      case 'keyed': return [M(cyl(d / 2, L, 24), m, null, X), M(box(L * 0.3, d * 0.25, d * 0.25), metal('#71717a'), [L * 0.3, d / 2, 0])];
      case 'splined': return [M(cyl(d * 0.44, L, 24), m, null, X), ...[0, 1, 2, 3, 4, 5].map((i) => M(box(L, d * 0.14, d * 0.14), m, [0, Math.cos(i) * d * 0.44, Math.sin(i) * d * 0.44], [i, 0, 0]))];
      default: return [M(cyl(d / 2, L, 24), m, null, X)];
    }
  },
  bearing(p, c) {
    const id = mmv(p.id || 8), od = mmv(p.od || 22), w = mmv(p.w || 7), m = metal(c);
    const out = [M(ring(od / 2, od / 2 - (od - id) * 0.16, w), m), M(ring(id / 2 + (od - id) * 0.16, id / 2, w), m)];
    if (p.kind === 'thrust') return [M(ring(od / 2, id / 2, w * 0.3), m, [0, w * 0.35, 0]), M(ring(od / 2, id / 2, w * 0.3), m, [0, -w * 0.35, 0]), M(new THREE.TorusGeometry((od + id) / 4, w * 0.22, 8, 24), metal('#e5e7eb'), null, [Math.PI / 2, 0, 0])];
    out.push(M(ring(od / 2 - (od - id) * 0.16, id / 2 + (od - id) * 0.16, w * 0.9), p.seal === 'open' ? metal('#e5e7eb') : (!p.seal || p.seal === 'rubber' || p.seal === '2rs') ? mat('#b91c1c') : mat('#1f2937')));
    if (p.flange) out.push(M(ring(od / 2 + mmv(1.5), od / 2 - mmv(0.5), mmv(1.2)), m, [0, w / 2 - mmv(0.6), 0]));
    if (p.teeth) out.push(M(gearGeo(Math.round(od * 1000 / 3), 3, w, od * 1000 * 0.9), metal('#71717a')));
    return out;
  },
  // pillow block / flange block / housing: base + bearing housing around an X axle
  block_bearing(p, c) {
    const d = mmv(p.d || 8), H = d * 3.2, m = metal(c), out = [];
    if (p.kind === 'flange') out.push(M(box(mmv(4), H * 1.6, H * 1.6), m), M(cyl(H / 2, mmv(10), 32), m, [mmv(5), 0, 0], X));
    else if (p.kind === 'support') out.push(M(box(mmv(14), mmv(4), H * 1.9), m, [0, mmv(2), 0]), M(box(mmv(14), H, H), m, [0, H / 2, 0]));
    else out.push(M(box(H * 0.8, mmv(5), H * 2.6), m, [0, mmv(2.5), 0]), M(cyl(H / 2, H * 0.8, 32), m, [0, H * 0.75, 0], X));
    out.push(M(ring(d * 0.9, d / 2, mmv(11)), mat('#1f2937'), [p.kind === 'flange' ? mmv(5) : 0, p.kind === 'flange' ? 0 : p.kind === 'support' ? H / 2 : H * 0.75, 0], X));
    return out;
  },
  collar(p, c) {
    const d = mmv(p.d || 8), od = d * 2.1, w = mmv(p.w || 8), m = metal(c), out = [M(ring(od / 2, d / 2, w), m, null, X)];
    if (p.kind !== 'split') out.push(M(cyl(mmv(1.5), mmv(3), 10), mat('#18181b'), [0, od / 2, 0]));
    if (p.kind === 'clamp' || p.kind === 'split') out.push(M(box(w, mmv(3), od * 0.45), m, [0, od * 0.42, od * 0.25]));
    return out;
  },
  coupling(p, c) {
    const d = mmv(p.d || 20), L = mmv(p.length || 25), m = metal(c);
    switch (p.kind) {
      case 'jaw': return [M(cyl(d / 2, L * 0.42, 28), m, [-L * 0.29, 0, 0], X), M(cyl(d / 2, L * 0.42, 28), m, [L * 0.29, 0, 0], X), M(cyl(d * 0.47, L * 0.16, 12), mat('#ef4444'), null, X)];
      case 'beam': return [M(cyl(d / 2, L, 28), m, null, X), ...[-0.25, 0, 0.25].map((x) => M(new THREE.TorusGeometry(d / 2, mmv(0.5), 6, 28), mat('#18181b'), [x * L, 0, 0], [0, Math.PI / 2, 0]))];
      case 'bellows': return [M(cyl(d / 2, L * 0.25, 28), m, [-L * 0.375, 0, 0], X), M(cyl(d / 2, L * 0.25, 28), m, [L * 0.375, 0, 0], X), ...[-0.1, 0, 0.1].map((x) => M(new THREE.TorusGeometry(d * 0.42, mmv(1.2), 8, 28), m, [x * L, 0, 0], [0, Math.PI / 2, 0]))];
      case 'oldham': return [M(cyl(d / 2, L * 0.38, 28), m, [-L * 0.31, 0, 0], X), M(cyl(d / 2, L * 0.24, 28), mat('#1f2937'), null, X), M(cyl(d / 2, L * 0.38, 28), m, [L * 0.31, 0, 0], X)];
      default: return [M(cyl(d / 2, L, 28), m, null, X)];
    }
  },
  ujoint(p, c) {
    const d = mmv(p.d || 16), L = mmv(p.length || 40), m = metal(c);
    return [M(cyl(d / 2, L * 0.35, 20), m, [-L * 0.32, 0, 0], X), M(cyl(d / 2, L * 0.35, 20), m, [L * 0.32, 0, 0], X), M(box(d * 0.6, d * 1.2, d * 0.6), m), M(box(d * 0.6, d * 0.6, d * 1.2), m)];
  },
  // rod end, ball joint, clevis, turnbuckle, linkage rod
  linkage(p, c) {
    const d = mmv(p.d || 6), L = mmv(p.length || 60), m = metal(c);
    switch (p.kind) {
      case 'rod_end': return [M(new THREE.TorusGeometry(d * 1.1, d * 0.45, 10, 24), m, [L / 2, 0, 0]), M(new THREE.SphereGeometry(d * 0.8, 16, 12), metal('#e5e7eb'), [L / 2, 0, 0]), M(cyl(d / 2, L - d * 2, 16), m, [-d, 0, 0], X)];
      case 'ball': return [M(new THREE.SphereGeometry(d, 16, 12), metal('#e5e7eb')), M(cyl(d * 1.2, d * 1.4, 20), m, [0, -d * 0.9, 0]), M(cyl(d / 2, L * 0.4, 12), m, [0, d + L * 0.2, 0])];
      case 'clevis': return [M(box(d * 2, d * 0.8, d * 2), m, [0, 0, -d * 1.2]), M(box(d * 2, d * 0.8, d * 2), m, [0, 0, d * 1.2]), M(box(d * 1.2, d * 2, d * 3.2), m, [-d * 1.6, 0, 0]), M(cyl(d * 0.4, d * 4, 12), metal('#e5e7eb'), null, [Math.PI / 2, 0, 0])];
      case 'turnbuckle': return [M(box(L * 0.5, d * 1.4, d * 0.5), m, [0, 0, d * 0.5]), M(box(L * 0.5, d * 1.4, d * 0.5), m, [0, 0, -d * 0.5]), M(cyl(d / 2, L, 12), metal('#a1a1aa'), null, X)];
      default: return [M(cyl(d / 2, L, 12), m, null, X), M(new THREE.SphereGeometry(d, 12, 10), metal('#e5e7eb'), [L / 2, 0, 0]), M(new THREE.SphereGeometry(d, 12, 10), metal('#e5e7eb'), [-L / 2, 0, 0])];
    }
  },
  spring(p, c) {
    const D = mmv(p.d || 10), wire = mmv(p.wire || 1), L = mmv(p.length || 30), m = metal(c);
    switch (p.kind) {
      case 'extension': return [M(helix(D / 2, wire / 2, Math.round(L / (wire * 1.05)), L), m), M(new THREE.TorusGeometry(D / 2, wire / 2, 6, 20), m, [0, L / 2 + D / 2, 0]), M(new THREE.TorusGeometry(D / 2, wire / 2, 6, 20), m, [0, -L / 2 - D / 2, 0])];
      case 'torsion': return [M(helix(D / 2, wire / 2, 5, wire * 6), m), M(cyl(wire / 2, L, 8), m, [L / 2, wire * 3, D / 2], X), M(cyl(wire / 2, L, 8), m, [L / 2, -wire * 3, -D / 2], X)];
      case 'gas': return [M(cyl(D / 2, L * 0.55, 24), metal('#18181b'), [-L * 0.2, 0, 0], X), M(cyl(D * 0.22, L * 0.45, 16), metal('#e5e7eb'), [L * 0.3, 0, 0], X)];
      case 'constant': return [M(ring(D / 2, D * 0.2, mmv(p.w || 10)), metal('#a1a1aa'), null, [Math.PI / 2, 0, 0]), M(box(L, mmv(0.4), mmv(p.w || 10)), metal('#a1a1aa'), [L / 2, -D / 2, 0])];
      default: return [M(helix(D / 2, wire / 2, Math.max(3, Math.round(L / (wire * 3))), L), m)];
    }
  },
  gear(p, c) {
    const T = p.teeth || 20, mod = p.module || 1, h = p.h || 6, bore = p.bore || 5, m = p.metal === false ? mat(c) : metal(c), r = (T * mod) / 2;
    switch (p.kind) {
      case 'bevel': return [M(new THREE.CylinderGeometry(mmv(r * 0.6), mmv(r), mmv(h), T * 2), m), M(ring(mmv(r * 0.45), mmv(bore / 2), mmv(h * 1.6)), m, [0, mmv(h), 0])];
      case 'worm': return [M(gearGeo(T, mod, h, bore), m), M(cyl(mmv(mod * 3), mmv(r * 2.4), 16), m, [0, mmv(h / 2 + mod * 3), mmv(r + mod * 2)], X), M(helix(mmv(mod * 3.2), mmv(mod * 0.5), 6, mmv(r * 1.8)), m, [0, mmv(h / 2 + mod * 3), mmv(r + mod * 2)], X)];
      case 'planetary': return [M(ring(mmv(r * 1.25), mmv(r * 1.05), mmv(h)), m), M(gearGeo(Math.round(T / 2), mod, h, bore), m), ...[0, 2.09, 4.19].map((a) => M(gearGeo(Math.round(T / 4), mod, h, 3), metal('#a1a1aa'), [Math.cos(a) * mmv(r * 0.72), 0, Math.sin(a) * mmv(r * 0.72)]))];
      case 'ring': return [M(ring(mmv(r * 1.2), mmv(r), mmv(h)), m), ...Array.from({ length: T }, (_, i) => M(box(mmv(mod), mmv(h), mmv(mod * 1.5)), m, [Math.cos((i / T) * 6.283) * mmv(r - mod * 0.5), 0, Math.sin((i / T) * 6.283) * mmv(r - mod * 0.5)], [0, -(i / T) * 6.283, 0]))];
      case 'rack': return [M(box(mmv(p.length || 100), mmv(h * 1.5), mmv(h)), m, [0, mmv(h * 0.75), 0]), ...Array.from({ length: Math.floor((p.length || 100) / (mod * 3.14)) }, (_, i) => M(box(mmv(mod * 1.4), mmv(mod * 2), mmv(h)), m, [mmv(-(p.length || 100) / 2 + mod * 1.6 + i * mod * 3.14), mmv(h * 1.5 + mod), 0])),
        M(gearGeo(16, mod, h, bore), metal('#a1a1aa'), [0, mmv(h * 1.5 + mod * 2 + 8 * mod), mmv(h)], [Math.PI / 2, 0, 0])];
      default: return [M(gearGeo(T, mod, h, bore), m)];
    }
  },
  gearbox(p, c) {
    const d = mmv(p.d || 42), L = mmv(p.length || 40), s = mmv(p.shaft || 8), m = metal(c);
    if (p.kind === 'rightangle' || p.kind === 'worm') return [M(box(d, d, d), m), M(cyl(s / 2, d * 0.6, 16), metal('#e5e7eb'), [d * 0.8, 0, 0], X), M(cyl(s / 2, d * 0.6, 16), metal('#e5e7eb'), [0, 0, d * 0.8], [Math.PI / 2, 0, 0])];
    const out = [M(cyl(d / 2, L, 36), m, null, X), M(cyl(s / 2, d * 0.5, 16), metal('#e5e7eb'), [L / 2 + d * 0.25, 0, 0], X)];
    if (p.kind === 'strainwave' || p.kind === 'cycloidal') out.push(M(ring(d / 2 * 1.1, d * 0.3, L * 0.25), metal('#71717a'), [L * 0.3, 0, 0], X));
    return out;
  },
  // timing/idler/V pulley, sprocket, drum, capstan, sheave: lathe profiles around X
  pulley(p, c) {
    const r = mmv(p.d || 20) / 2, w = mmv(p.w || 8), bore = mmv(p.bore || 5) / 2, m = metal(c);
    const prof = {
      timing: [[bore, -w / 2 - mmv(1)], [r * 1.25, -w / 2 - mmv(1)], [r * 1.25, -w / 2], [r, -w / 2], [r, w / 2], [r * 1.25, w / 2], [r * 1.25, w / 2 + mmv(1)], [bore, w / 2 + mmv(1)]],
      v: [[bore, -w / 2], [r, -w / 2], [r * 0.7, 0], [r, w / 2], [bore, w / 2]],
      drum: [[bore, -w / 2], [r * 1.4, -w / 2], [r * 1.4, -w / 2 + mmv(2)], [r, -w / 2 + mmv(2)], [r, w / 2 - mmv(2)], [r * 1.4, w / 2 - mmv(2)], [r * 1.4, w / 2], [bore, w / 2]],
      sheave: [[bore, -w / 2], [r, -w / 2], [r * 0.82, 0], [r, w / 2], [bore, w / 2]],
      capstan: [[bore, -w / 2], [r * 1.3, -w / 2], [r, -w * 0.3], [r, w * 0.3], [r * 1.3, w / 2], [bore, w / 2]],
    }[p.kind || 'timing'];
    if (p.kind === 'sprocket') return [M(gearGeo(p.teeth || 15, (p.pitch || 8) / 3.14, 3, (p.bore || 5)), m, null, X)];
    const out = [M(lathe([...prof, prof[0]]), m, null, X)];
    if (p.idler) out.push(M(ring(bore * 2.2, bore, w * 0.95), metal('#e5e7eb'), null, X));
    return out;
  },
  // belt, chain, cord, track: a closed loop
  belt(p, c) {
    const a = mmv(p.a || 100), r = mmv(p.r || 10), t = mmv(p.t || 1.5), w = mmv(p.w || 6);
    const out = [M(loop(a, r, t, w), p.kind === 'chain' ? metal(c) : soft(c))];
    if (p.kind === 'track') for (let i = -4; i <= 4; i++) for (const y of [-1, 1]) out.push(M(box(mmv(3), t * 1.2, w), soft(c), [(i * a) / 9, y * (r + t * 1.4), 0]));
    return out;
  },
  // a reel of rope, cord, wire or tube
  spool(p, c) {
    const r = mmv(p.d || 40) / 2, w = mmv(p.w || 20);
    return [M(lathe([[mmv(4), -w / 2 - mmv(2)], [r * 1.25, -w / 2 - mmv(2)], [r * 1.25, -w / 2], [mmv(8), -w / 2], [mmv(8), w / 2], [r * 1.25, w / 2], [r * 1.25, w / 2 + mmv(2)], [mmv(4), w / 2 + mmv(2)], [mmv(4), -w / 2 - mmv(2)]]), mat('#334155'), null, X),
      M(cyl(r, w * 0.98, 32), soft(c), null, X)];
  },
  // cylindrical device on an X axis: brakes, clutches, slip rings, encoders, rotary unions…
  can(p, c) {
    const d = mmv(p.d || 30), L = mmv(p.length || 25), s = mmv(p.shaft || 0), m = p.plastic ? mat(c) : metal(c);
    const out = [M(cyl(d / 2, L, 32), m, null, X)];
    if (s) out.push(M(cyl(s / 2, mmv(p.shaftL || 12), 16), metal('#e5e7eb'), [L / 2 + mmv(p.shaftL || 12) / 2, 0, 0], X));
    if (p.flange) out.push(M(cyl(d * 0.68, mmv(2), 32), m, [-L / 2, 0, 0], X));
    if (p.wires) out.push(M(cyl(mmv(2.5), mmv(30), 8), mat(p.wires), [-L / 2 - mmv(15), 0, 0], X));
    if (p.hollow) out.push(M(cyl(d * 0.2, L * 1.02, 16), mat('#0f172a'), null, X));
    return out;
  },
  motor(p, c) {
    const d = mmv(p.d || 28), L = mmv(p.length || 40), s = mmv(p.shaft || 3), m = metal(c), out = [];
    if (p.kind === 'nema') out.push(M(box(L, d, d), mat('#27272a'), null), M(box(L * 0.4, d * 1.01, d * 1.01), metal('#a1a1aa'), [L * 0.3, 0, 0]), M(cyl(d * 0.38, mmv(2), 28), metal('#a1a1aa'), [L / 2 + mmv(1), 0, 0], X));
    else if (p.kind === 'outrunner') out.push(M(cyl(d / 2, L * 0.75, 32), m, [L * 0.1, 0, 0], X), M(cyl(d * 0.45, L * 0.25, 32), metal('#27272a'), [-L * 0.38, 0, 0], X));
    else if (p.kind === 'servo') { const sz = p.size || 1; out.push(M(box(mmv(40) * sz, mmv(38) * sz, mmv(20) * sz), mat(c)), M(box(mmv(54) * sz, mmv(2.5) * sz, mmv(20) * sz), mat(c), [0, mmv(8) * sz, 0]), M(cyl(mmv(3) * sz, mmv(5) * sz, 16), metal('#e5e7eb'), [mmv(10) * sz, mmv(21) * sz, 0])); return out; }
    else if (p.kind === 'bus') { out.push(M(box(mmv(45), mmv(32), mmv(24)), mat(c)), M(cyl(mmv(10), mmv(3), 24), metal('#e5e7eb'), [mmv(10), mmv(17.5), 0]), M(box(mmv(6), mmv(10), mmv(26)), mat('#f8fafc'), [-mmv(20), 0, 0])); return out; }
    else out.push(M(cyl(d / 2, L, 32), m, null, X), M(cyl(d * 0.42, mmv(2), 28), metal('#a1a1aa'), [-L / 2 - mmv(1), 0, 0], X));
    if (p.encoder) out.push(M(cyl(d * 0.48, mmv(12), 28), mat('#18181b'), [-L / 2 - mmv(6), 0, 0], X));
    out.push(M(cyl(s / 2, mmv(p.shaftL || 12), 16), metal('#e5e7eb'), [L / 2 + mmv(p.shaftL || 12) / 2 + (p.kind === 'nema' ? mmv(2) : 0), 0, 0], X));
    return out;
  },
  // electric / pneumatic / hydraulic / solenoid / voice coil: a body along X and a rod
  actuator(p, c) {
    const d = mmv(p.d || 25), body = mmv(p.length || 120), rod = mmv(p.stroke || 50), m = p.plastic ? mat(c) : metal(c);
    const out = [M(cyl(d / 2, body, 28), m, null, X), M(cyl(d * 0.22, rod, 16), metal('#e5e7eb'), [body / 2 + rod / 2, 0, 0], X)];
    if (p.ports) out.push(M(cyl(mmv(3), mmv(8), 12), metal('#d4a72c'), [-body * 0.4, d / 2 + mmv(3), 0]), M(cyl(mmv(3), mmv(8), 12), metal('#d4a72c'), [body * 0.4, d / 2 + mmv(3), 0]));
    if (p.motor) out.push(M(cyl(d * 0.45, body * 0.6, 24), metal('#27272a'), [-body * 0.2, d * 0.95, 0], X));
    if (p.eyes) out.push(M(new THREE.TorusGeometry(d * 0.25, d * 0.08, 8, 16), metal('#a1a1aa'), [-body / 2 - d * 0.3, 0, 0], [Math.PI / 2, 0, 0]), M(new THREE.TorusGeometry(d * 0.2, d * 0.07, 8, 16), metal('#a1a1aa'), [body / 2 + rod + d * 0.25, 0, 0], [Math.PI / 2, 0, 0]));
    return out;
  },
  // rail + carriage (MGN, HGR, SBR, round), V-slot wheel, drawer slide, dovetail, lead screw + nut
  rail(p, c) {
    const L = mmv(p.length || 200), w = mmv(p.w || 12), h = mmv(p.h || 8), m = metal(c), out = [];
    if (p.kind !== 'carriage') out.push(p.kind === 'round' ? M(cyl(w / 2, L, 24), m, [0, w / 2 + mmv(4), 0], X) : M(box(L, h, w), m, [0, h / 2, 0]));
    if (p.kind === 'round') out.push(M(box(L, mmv(4), w * 2.4), metal('#a1a1aa'), [0, mmv(2), 0]));
    if (p.carriage !== false) out.push(M(box(p.cl ? mmv(p.cl) : w * 2.6, h * 1.25, w * 2.2), metal('#a1a1aa'), [0, h * 1.2, 0]));
    return out;
  },
  screw_drive(p, c) {
    const d = mmv(p.d || 8), L = mmv(p.length || 300), m = metal(c), out = [];
    if (p.screw !== false) { out.push(M(cyl(d / 2 * 0.85, L, 16), m, null, X)); for (let x = -L / 2; x < L / 2; x += d * 0.8) out.push(M(new THREE.TorusGeometry(d * 0.42, d * 0.1, 5, 14), m, [x, 0, 0], [0, Math.PI / 2, 0])); }
    if (p.nut) out.push(M(cyl(d * 1.1, mmv(15), 28), metal(p.nutColor || '#d4a72c'), [0, 0, 0], X), M(cyl(d * 1.8, mmv(3), 28), metal(p.nutColor || '#d4a72c'), [mmv(6), 0, 0], X));
    if (p.spring) out.push(M(cyl(d * 1.1, mmv(10), 28), metal('#d4a72c'), [mmv(16), 0, 0], X));
    return out;
  },
  wheel(p, c) {
    const r = mmv(p.d || 60) / 2, w = mmv(p.w || 25), hub = metal(c), out = [];
    switch (p.kind) {
      case 'omni': case 'mecanum': {
        out.push(M(cyl(r * 0.7, w * 0.25, 28), hub, [-w * 0.3, 0, 0], X), M(cyl(r * 0.7, w * 0.25, 28), hub, [w * 0.3, 0, 0], X));
        const n = p.kind === 'omni' ? 10 : 9, rr = r * 0.2;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2, roll = M(cyl(rr, p.kind === 'omni' ? r * 0.5 : w * 1.2, 12, rr * 0.85), soft('#1f2937'), [p.kind === 'omni' ? (i % 2 ? w * 0.25 : -w * 0.25) : 0, Math.cos(a) * (r - rr), Math.sin(a) * (r - rr)]);
          roll.rotation.set(a, 0, p.kind === 'omni' ? Math.PI / 2 : Math.PI / 4); out.push(roll);
        }
        return out;
      }
      case 'pneumatic': return [M(new THREE.TorusGeometry(r * 0.74, r * 0.26, 14, 36), soft('#111827'), null, [0, Math.PI / 2, 0]), M(cyl(r * 0.5, w * 0.8, 28), hub, null, X)];
      case 'foam': return [M(cyl(r, w, 36), soft('#fde047'), null, X), M(cyl(r * 0.35, w * 1.05, 24), hub, null, X)];
      case 'caster': return [M(box(mmv(40), mmv(3), mmv(40)), hub, [0, r * 2 + mmv(8), 0]), M(box(w + mmv(6), r * 1.6, mmv(3)), hub, [0, r * 1.4, 0]), M(cyl(r, w, 28), soft('#111827'), [0, r, 0], X)];
      default: return [M(cyl(r, w, 36), soft('#1f2937'), null, X), M(cyl(r * 0.6, w * 1.04, 28), hub, null, X)];
    }
  },
  hub(p, c) {
    const d = mmv(p.d || 6), od = mmv(p.od || 30), m = metal(c);
    const out = [M(cyl(od / 2, mmv(3), 32), m, [mmv(1.5), 0, 0], X), M(p.kind === 'hex' ? hexPrism(d * 2.2, mmv(10)).rotateZ(Math.PI / 2) : cyl(d * 1.2, mmv(10), 24), m, [-mmv(5), 0, 0], p.kind === 'hex' ? null : X)];
    for (let i = 0; i < 4; i++) out.push(M(cyl(mmv(1.6), mmv(3.2), 10), mat('#18181b'), [mmv(1.6), Math.cos(i * 1.571) * od * 0.35, Math.sin(i * 1.571) * od * 0.35], X));
    return out;
  },
  // flat link with round ends (arm links, bellcranks, tie rods, control arms, leg links)
  link(p, c) {
    const L = mmv(p.length || 80), w = mmv(p.w || 14), t = mmv(p.t || 3), m = p.plastic ? mat(c) : metal(c);
    if (p.kind === 'tri') { const g = new THREE.ExtrudeGeometry(poly([[-L / 2, 0], [L / 2, -w], [L / 2, w]]), { depth: t, bevelEnabled: false }); g.rotateX(Math.PI / 2); return [M(g, m), M(cyl(mmv(4), t * 1.4, 16), metal('#e5e7eb'), [-L / 2, -t / 2, 0])]; }
    const s = new THREE.Shape(); s.absarc(-L / 2, 0, w / 2, Math.PI / 2, Math.PI * 1.5, false); s.absarc(L / 2, 0, w / 2, -Math.PI / 2, Math.PI / 2, false);
    for (const x of [-L / 2, L / 2]) { const hp = new THREE.Path(); hp.absarc(x, 0, w * 0.2, 0, Math.PI * 2, true); s.holes.push(hp); }
    const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 12 }); g.rotateX(Math.PI / 2); g.translate(0, t, 0);
    const out = [M(g, m)];
    if (p.double) { const g2 = g.clone(); g2.translate(0, w * 0.9, 0); out.push(M(g2, m)); }
    return out;
  },
  // U-shaped servo/joint bracket
  ubracket(p, c) {
    const w = mmv(p.w || 25), h = mmv(p.h || 40), t = mmv(p.t || 2), d = mmv(p.d || 25), m = metal(c);
    return [M(box(w, t, d), m, [0, t / 2, 0]), M(box(t, h, d), m, [-w / 2 + t / 2, h / 2, 0]), M(box(t, h, d), m, [w / 2 - t / 2, h / 2, 0])];
  },
  gripper(p, c) {
    const s = mmv(p.size || 40), m = metal(c), jaw = p.soft ? soft('#f97316') : metal('#a1a1aa'), out = [M(box(s, s * 0.5, s * 0.6), m, [0, s * 0.25, 0])];
    if (p.kind === 'three') for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; out.push(M(box(s * 0.15, s * 0.8, s * 0.15), jaw, [Math.cos(a) * s * 0.25, s * 0.9, Math.sin(a) * s * 0.25])); }
    else for (const x of [-1, 1]) { const f = M(box(s * 0.12, s * 0.75, s * 0.4), jaw, [x * s * (p.kind === 'angular' ? 0.3 : 0.32), s * 0.85, 0]); if (p.kind === 'angular') f.rotation.z = x * -0.3; out.push(f); }
    return out;
  },
  // soft/compliant finger: tapered, slightly curved
  finger(p, c) {
    const L = mmv(p.length || 60), w = mmv(p.w || 18), g = new THREE.CylinderGeometry(w * 0.3, w * 0.5, L, p.fin ? 3 : 12, 6);
    const pos = g.attributes.position; for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / L + 0.5; pos.setX(i, pos.getX(i) + y * y * L * 0.18); }
    g.computeVertexNormals(); g.translate(0, L / 2, 0);
    return [M(g, p.fin ? mat(c) : soft(c))];
  },
  cup(p, c) {
    const d = mmv(p.d || 20), out = [M(cyl(d / 2, d * 0.35, 28, d * 0.2), soft(c), [0, d * 0.175, 0])];
    if (p.kind === 'bellows') for (let i = 1; i <= 2; i++) out.push(M(new THREE.TorusGeometry(d * 0.25, d * 0.07, 8, 20), soft(c), [0, d * 0.35 + i * d * 0.12, 0], [Math.PI / 2, 0, 0]));
    out.push(M(cyl(mmv(3), d * 0.6, 12), metal('#a1a1aa'), [0, d * 0.7, 0]));
    return out;
  },
  // pressure vessel / reservoir / capsule along X
  tank(p, c) {
    const d = mmv(p.d || 60), L = mmv(p.length || 120), m = p.clear ? mat(c, { transparent: true, opacity: 0.55 }) : p.plastic ? mat(c) : metal(c);
    if (p.box) return [M(box(L, d, d * 0.8), m, [0, d / 2, 0]), M(cyl(mmv(6), mmv(6), 16), mat('#18181b'), [0, d + mmv(3), 0])];
    return [M(cyl(d / 2, L - d, 28), m, null, X), M(new THREE.SphereGeometry(d / 2, 24, 12), m, [(L - d) / 2, 0, 0]), M(new THREE.SphereGeometry(d / 2, 24, 12), m, [-(L - d) / 2, 0, 0]),
      M(cyl(mmv(3), mmv(10), 12), metal('#d4a72c'), [0, d / 2 + mmv(4), 0])];
  },
  pump(p, c) {
    const s = mmv(p.size || 40), m = p.plastic ? mat(c) : metal(c), out = [];
    if (p.kind === 'peristaltic') out.push(M(box(s, s, s * 0.9), mat('#18181b'), [0, s / 2, 0]), M(cyl(s * 0.42, s * 0.3, 28), mat(c), [0, s / 2, s * 0.6], [Math.PI / 2, 0, 0]));
    else if (p.kind === 'compressor') out.push(M(box(s * 1.6, s * 0.8, s), mat(c), [0, s * 0.4, 0]), M(cyl(s * 0.3, s * 0.6, 20), metal('#a1a1aa'), [s * 0.4, s * 1.1, 0]));
    else out.push(M(cyl(s * 0.4, s * 0.9, 28), metal('#27272a'), [-s * 0.3, s * 0.4, 0], X), M(cyl(s * 0.45, s * 0.45, 28), m, [s * 0.4, s * 0.4, 0], X));
    out.push(M(cyl(mmv(2.5), mmv(10), 12), metal('#d4a72c'), [s * 0.4, s * 0.85, 0]), M(cyl(mmv(2.5), mmv(10), 12), metal('#d4a72c'), [s * 0.4, s * 0.4, s * 0.3], [Math.PI / 2, 0, 0]));
    return out;
  },
  valve(p, c) {
    const s = mmv(p.size || 22), n = p.coils || 1, m = metal(c), out = [M(box(s * 1.2 * n, s * 0.8, s), m, [0, s * 0.4, 0])];
    for (let i = 0; i < n; i++) out.push(M(p.manual ? cyl(s * 0.25, s * 0.5, 16) : box(s * 0.9, s, s * 0.9), p.manual ? mat('#ef4444') : mat('#18181b'), [(i - (n - 1) / 2) * s * 1.2, s * 1.3, 0]));
    for (const x of [-1, 1]) out.push(M(cyl(mmv(3), mmv(8), 12), metal('#d4a72c'), [x * (s * 0.6 * n + mmv(4)), s * 0.4, 0], X));
    return out;
  },
  gauge(p, c) {
    const d = mmv(p.d || 40);
    return [M(cyl(d / 2, mmv(12), 32), metal(c), null, [Math.PI / 2, 0, 0]), M(cyl(d * 0.44, mmv(0.5), 32), mat('#f8fafc'), [0, 0, mmv(6.2)], [Math.PI / 2, 0, 0]), M(box(d * 0.35, mmv(1), mmv(0.5)), mat('#ef4444'), [d * 0.1, d * 0.05, mmv(6.6)]), M(cyl(mmv(3), mmv(12), 12), metal('#d4a72c'), [0, -d / 2 - mmv(6), 0])];
  },
  fitting(p, c) {
    const d = mmv(p.d || 6), m = metal(c), body = M(cyl(d * 0.9, d * 2.2, 16), m, null, X), cap = (x, y, z, r) => M(cyl(d * 0.95, d * 0.6, 16), mat(p.ringColor || '#2563eb'), [x, y, z], r);
    switch (p.kind) {
      case 'tee': return [body, cap(-d * 1.3, 0, 0, X), cap(d * 1.3, 0, 0, X), M(cyl(d * 0.9, d * 1.2, 16), m, [0, d * 0.6, 0]), cap(0, d * 1.3, 0)];
      case 'elbow': return [M(cyl(d * 0.9, d * 1.2, 16), m, [d * 0.6, 0, 0], X), M(cyl(d * 0.9, d * 1.2, 16), m, [0, d * 0.6, 0]), cap(d * 1.3, 0, 0, X), cap(0, d * 1.3, 0)];
      case 'reducer': return [M(cyl(d * 0.9, d * 1.4, 16), m, [-d * 0.5, 0, 0], X), M(cyl(d * 0.65, d * 1.4, 16), m, [d * 0.7, 0, 0], X)];
      case 'clamp': return [M(new THREE.TorusGeometry(d * 1.4, d * 0.25, 6, 24), metal('#d4d4d8'), null, [0, Math.PI / 2, 0]), M(box(d * 0.8, d * 0.8, d * 1.6), metal('#d4d4d8'), [0, d * 1.6, 0])];
      case 'bulkhead': return [M(cyl(d, d * 3, 16), m, null, X), M(hexPrism(d * 2.6, d * 0.8).rotateZ(Math.PI / 2), m, [d * 0.6, 0, 0]), M(hexPrism(d * 2.6, d * 0.8).rotateZ(Math.PI / 2), m, [-d * 0.6, 0, 0])];
      case 'strainer': return [M(cyl(d * 1.6, d * 2.4, 16), mat('#94a3b8', { wireframe: true }), [-d * 1.2, 0, 0], X), M(cyl(d * 0.6, d * 2, 12), m, [d, 0, 0], X)];
      default: return [body, cap(-d * 1.3, 0, 0, X), cap(d * 1.3, 0, 0, X)];
    }
  },
  // straight hose/tube along X
  hose(p, c) {
    const d = mmv(p.d || 6), L = mmv(p.length || 200);
    const out = [M(ring(d / 2, d / 2 - mmv(p.wall || 1), L), soft(c), null, X)];
    if (p.ends) for (const x of [-1, 1]) out.push(M(hexPrism(d * 1.8, d).rotateZ(Math.PI / 2), metal('#d4a72c'), [x * (L / 2 + d / 2), 0, 0]));
    return out;
  },
  enclosure(p, c) {
    const x = mmv(p.x || 100), y = mmv(p.y || 50), z = mmv(p.z || 70), m = p.metal ? metal(c) : mat(c), out = [M(box(x, y * 0.85, z), m, [0, y * 0.425, 0]), M(box(x * 1.005, y * 0.15, z * 1.005), m, [0, y * 0.925, 0])];
    if (p.gasket) out.push(M(box(x * 1.01, mmv(1.5), z * 1.01), mat('#111827'), [0, y * 0.85, 0]));
    if (p.window) out.push(M(box(x * 0.6, mmv(1), z * 0.4), mat('#bae6fd', { transparent: true, opacity: 0.6 }), [0, y + mmv(0.5), 0]));
    if (p.din) out.push(M(box(x * 0.9, mmv(7.5), mmv(35)), metal('#d4d4d8'), [0, y * 0.5, 0]));
    return out;
  },
  seal(p, c) {
    const d = mmv(p.d || 20), t = mmv(p.t || 2);
    if (p.kind === 'oring') return [M(new THREE.TorusGeometry(d / 2, t / 2, 10, 36), soft(c), [0, t / 2, 0], [Math.PI / 2, 0, 0])];
    if (p.kind === 'lip') return [M(ring(d / 2, d * 0.32, t * 3), soft(c), [0, t * 1.5, 0]), M(new THREE.TorusGeometry(d * 0.36, t * 0.3, 6, 24), metal('#a1a1aa'), [0, t * 2, 0], [Math.PI / 2, 0, 0])];
    if (p.kind === 'gland') return [M(hexPrism(d * 1.1, t * 3), mat(c), [0, t * 1.5, 0]), M(cyl(d * 0.42, t * 4, 16), mat(c), [0, t * 5, 0]), M(cyl(d * 0.3, t * 2, 16), metal('#a1a1aa'), [0, -t, 0])];
    return [M(ring(d / 2, d * 0.3, t), soft(c), [0, t / 2, 0])];
  },
  fan(p, c) {
    const s = mmv(p.size || 40), t = mmv(p.t || 10), out = [];
    if (p.kind === 'blower') return [M(cyl(s / 2, t * 1.5, 32), mat(c), [0, t * 0.75, 0]), M(box(s * 0.35, t * 1.5, s * 0.4), mat(c), [s * 0.4, t * 0.75, s * 0.25]), M(cyl(s * 0.2, t * 1.52, 24), mat('#27272a'), [0, t * 0.75, 0])];
    if (p.kind === 'grill') return [M(new THREE.TorusGeometry(s * 0.45, mmv(0.6), 6, 32), metal(c), null, [Math.PI / 2, 0, 0]), M(new THREE.TorusGeometry(s * 0.3, mmv(0.6), 6, 32), metal(c), null, [Math.PI / 2, 0, 0]), M(box(s, mmv(1), mmv(1)), metal(c)), M(box(mmv(1), mmv(1), s), metal(c))];
    const frame = new THREE.Shape(); frame.moveTo(-s / 2, -s / 2); frame.lineTo(s / 2, -s / 2); frame.lineTo(s / 2, s / 2); frame.lineTo(-s / 2, s / 2); frame.closePath();
    const hole = new THREE.Path(); hole.absarc(0, 0, s * 0.47, 0, Math.PI * 2, true); frame.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(frame, { depth: t, bevelEnabled: false, curveSegments: 24 }); g.rotateX(Math.PI / 2); g.translate(0, t, 0);
    out.push(M(g, mat(c)), M(cyl(s * 0.17, t, 24), mat('#27272a'), [0, t / 2, 0]));
    for (let i = 0; i < 7; i++) { const b = M(box(s * 0.3, mmv(0.8), s * 0.12), mat('#3f3f46'), [Math.cos(i * 0.9) * s * 0.3, t / 2, Math.sin(i * 0.9) * s * 0.3]); b.rotation.set(0.5, -i * 0.9, 0); out.push(b); }
    return out;
  },
  heatsink(p, c) {
    const x = mmv(p.x || 40), z = mmv(p.z || 40), h = mmv(p.h || 15), n = p.fins || 10, m = metal(c), out = [M(box(x, mmv(2), z), m, [0, mmv(1), 0])];
    for (let i = 0; i < n; i++) out.push(M(box(mmv(1), h, z), m, [-x / 2 + mmv(1) + (i * (x - mmv(2))) / (n - 1), h / 2 + mmv(1), 0]));
    return out;
  },
  // accordion bellows / boot along X
  bellows(p, c) {
    const d = mmv(p.d || 40), L = mmv(p.length || 80), n = Math.max(4, Math.round(L / mmv(8))), pts = [];
    for (let i = 0; i <= n * 2; i++) pts.push([i % 2 ? d / 2 : d * 0.38, -L / 2 + (i / (n * 2)) * L]);
    return [M(lathe([[d * 0.3, -L / 2], ...pts, [d * 0.3, L / 2], [d * 0.3, -L / 2]]), soft(c), null, X)];
  },
  // tools on the end of an arm
  tool(p, c) {
    const s = mmv(p.size || 40), m = metal(c);
    switch (p.kind) {
      case 'hook': return [M(new THREE.TorusGeometry(s * 0.25, mmv(2), 8, 20, Math.PI * 1.3), m, [0, s * 0.25, 0]), M(cyl(mmv(2), s * 0.6, 10), m, [s * 0.25, s * 0.6, 0])];
      case 'scoop': return [M(box(s, mmv(2), s), m, [0, mmv(1), 0]), M(box(s, s * 0.4, mmv(2)), m, [0, s * 0.2, -s / 2]), M(box(mmv(2), s * 0.4, s), m, [-s / 2, s * 0.2, 0]), M(box(mmv(2), s * 0.4, s), m, [s / 2, s * 0.2, 0])];
      case 'rollers': return [M(cyl(s * 0.15, s * 1.4, 20), soft('#16a34a'), [0, s * 0.15, 0], X), M(cyl(s * 0.15, s * 1.4, 20), soft('#16a34a'), [0, s * 0.5, s * 0.3], X), M(box(mmv(3), s * 0.8, s * 0.6), m, [-s * 0.72, s * 0.3, s * 0.1]), M(box(mmv(3), s * 0.8, s * 0.6), m, [s * 0.72, s * 0.3, s * 0.1])];
      case 'brush': return [M(box(s, mmv(8), mmv(12)), mat('#78350f'), [0, mmv(16), 0]), M(box(s * 0.95, mmv(14), mmv(8)), soft('#18181b'), [0, mmv(5), 0])];
      case 'nozzle': return [M(cyl(mmv(1), s * 0.5, 12, mmv(5)), m, [0, s * 0.25, 0]), M(cyl(mmv(8), s * 0.4, 16), mat('#e5e7eb'), [0, s * 0.7, 0])];
      case 'cone': return [M(new THREE.ConeGeometry(s * 0.3, s * 0.5, 24), m, [0, s * 0.25, 0]), M(cyl(s * 0.35, mmv(4), 24), m, [0, mmv(2), 0])];
      case 'qc': return [M(cyl(s * 0.5, mmv(8), 32), m, [0, mmv(4), 0]), M(cyl(s * 0.5, mmv(8), 32), metal('#71717a'), [0, mmv(12), 0]), M(box(mmv(10), mmv(6), mmv(10)), mat('#ef4444'), [s * 0.5, mmv(8), 0])];
      default: return [M(cyl(mmv(1.5), s, 12), m, [0, s / 2, 0]), M(cyl(mmv(6), s * 0.3, 16), mat(c), [0, s * 0.9, 0])];
    }
  },
  // small electronics module: board + a part on top (sensors, switches, controllers)
  module(p, c) {
    const x = mmv(p.x || 30), z = mmv(p.z || 20), out = [M(box(x, mmv(1.6), z), mat(p.board || '#166534'), [0, mmv(0.8), 0])];
    if (p.chip) out.push(M(box(mmv(p.chip[0]), mmv(p.chip[1] || 2), mmv(p.chip[2] || p.chip[0])), mat(c), [0, mmv(1.6) + mmv(p.chip[1] || 2) / 2, 0]));
    if (p.pins) out.push(M(box(mmv(2.5 * p.pins), mmv(8), mmv(2.5)), mat('#18181b'), [0, mmv(4.8), z / 2 - mmv(1.5)]));
    if (p.dome) out.push(M(new THREE.SphereGeometry(mmv(p.dome), 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat('#f8fafc', { transparent: true, opacity: 0.85 }), [0, mmv(1.6), 0]));
    return out;
  },
  // microswitch with lever, M12 proximity barrel, slot (U) sensor
  switch_part(p, c) {
    switch (p.kind) {
      case 'barrel': return [M(cyl(mmv(6), mmv(50), 24), metal('#a1a1aa'), null, X), M(hexPrism(mmv(17), mmv(4)).rotateZ(Math.PI / 2), metal('#71717a'), [mmv(10), 0, 0]), M(cyl(mmv(5.8), mmv(4), 24), mat(c), [mmv(27), 0, 0], X)];
      case 'slot': return [M(box(mmv(25), mmv(6), mmv(6)), mat(c), [0, mmv(3), 0]), M(box(mmv(6), mmv(10), mmv(6)), mat(c), [-mmv(9.5), mmv(11), 0]), M(box(mmv(6), mmv(10), mmv(6)), mat(c), [mmv(9.5), mmv(11), 0])];
      case 'button': return [M(cyl(mmv(12), mmv(8), 24), mat('#18181b'), [0, mmv(4), 0]), M(cyl(mmv(8), mmv(4), 24), mat(c), [0, mmv(10), 0])];
      default: return [M(box(mmv(20), mmv(10), mmv(6.5)), mat(c), [0, mmv(5), 0]), M(box(mmv(16), mmv(0.6), mmv(4)), metal('#e5e7eb'), [mmv(2), mmv(12), 0], [0, 0, -0.18]), M(cyl(mmv(1.5), mmv(3), 10), metal('#e5e7eb'), [mmv(9), mmv(12), 0], [Math.PI / 2, 0, 0])];
    }
  },
  // propeller (air or water) spinning about X
  propeller(p, c) {
    const D = mmv(p.d || 127), n = p.blades || 2, hub = mmv(p.hub || 8), out = [M(cyl(hub / 2, hub * 1.2, 16), mat(c), null, X)];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = M(box(hub * 0.5, D / 2 - hub / 2, p.water ? D * 0.22 : D * 0.09), mat(c), [0, Math.cos(a) * (D / 4 + hub / 4), Math.sin(a) * (D / 4 + hub / 4)]);
      b.rotation.set(a, 0, 0); b.rotateY(0.35); out.push(b);
    }
    return out;
  },
  // boat hull along X: tapered bow, flat transom
  hull(p, c) {
    const L = mmv(p.length || 600), W = mmv(p.w || 180), H = mmv(p.h || 90), s = new THREE.Shape();
    s.moveTo(-L / 2, -W / 2); s.lineTo(L * 0.2, -W / 2); s.quadraticCurveTo(L / 2, -W / 2, L / 2, 0); s.quadraticCurveTo(L / 2, W / 2, L * 0.2, W / 2); s.lineTo(-L / 2, W / 2); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: H, bevelEnabled: true, bevelThickness: H * 0.25, bevelSize: W * 0.08, bevelSegments: 3 }); g.rotateX(-Math.PI / 2); g.translate(0, H * 0.25, 0);
    return [M(g, mat(c))];
  },
  // ducted thruster: motor pod + nozzle ring around a prop, along X
  thruster(p, c) {
    const D = mmv(p.d || 60);
    return [M(cyl(D * 0.22, D * 0.9, 20), metal('#27272a'), [-D * 0.2, 0, 0], X), M(ring(D / 2, D * 0.44, D * 0.5), mat(c), [D * 0.25, 0, 0], X),
      ...[0, 1, 2].map((i) => { const b = M(box(D * 0.05, D * 0.4, D * 0.12), mat('#f97316'), [D * 0.25, Math.cos(i * 2.09) * D * 0.2, Math.sin(i * 2.09) * D * 0.2]); b.rotation.x = i * 2.09; return b; })];
  },
};

export const MECH_ICONS = {
  shaft: 'shaft', bearing: 'bearing', block_bearing: 'bearing', collar: 'washer', coupling: 'coupling', ujoint: 'coupling', linkage: 'linkage', spring: 'spring',
  gear: 'gear', gearbox: 'motor', pulley: 'pulley', belt: 'belt', spool: 'pulley', can: 'cylinder', motor: 'motor', actuator: 'actuator', rail: 'rail',
  screw_drive: 'screw', wheel: 'wheel', hub: 'pulley', link: 'linkage', ubracket: 'bracket', gripper: 'gripper', finger: 'gripper', cup: 'cup', tank: 'tank',
  pump: 'pump', valve: 'valve', gauge: 'gauge', fitting: 'fitting', hose: 'hose', enclosure: 'box', seal: 'washer', fan: 'fan', heatsink: 'heatsink',
  bellows: 'spring', tool: 'gripper', module: 'board', switch_part: 'button', propeller: 'fan', hull: 'tray', thruster: 'fan',
};
