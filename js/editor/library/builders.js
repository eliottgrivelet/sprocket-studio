// Procedural 3D models shared by the parts library. BUILDERS[kind](p, color) returns meshes in
// metres, roughly centred on the origin (the editor drops new parts onto the floor). Long parts
// run along X. Keep models simple: a few primitives that read as the real part.
import * as THREE from 'three';

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05, ...extra });
const metal = (color) => mat(color, { metalness: 0.75, roughness: 0.32 });
const soft = (color) => mat(color, { roughness: 0.9 });
const isMetal = (p) => /steel|alumin|brass|zinc|metal/i.test(p.finish || 'steel');
const finish = (p, color) => (p.finish === 'plastic' || p.finish === 'rubber' ? mat(color) : metal(color));

function M(geo, material, pos, rot) {
  const m = new THREE.Mesh(geo, material);
  if (pos) m.position.set(...pos);
  if (rot) m.rotation.set(...rot);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const cyl = (r, h, seg = 24, r2 = r) => new THREE.CylinderGeometry(r, r2, h, seg);
// Washer/tube shape around Y: inner radius ri, outer ro, height h (closed lathe)
function ring(ro, ri, h, seg = 32) {
  const pts = [[ri, -h / 2], [ro, -h / 2], [ro, h / 2], [ri, h / 2], [ri, -h / 2]].map(([x, y]) => new THREE.Vector2(Math.max(x, 1e-5), y));
  return new THREE.LatheGeometry(pts, seg);
}
// Extrude a 2D outline (in Y-Z, metres) along X, centred
function alongX(shape, len) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false, curveSegments: 16 });
  g.translate(0, 0, -len / 2);
  g.rotateY(Math.PI / 2);
  return g;
}
const poly = (pts) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; };
const circle = (r, ri = 0) => {
  const s = new THREE.Shape(); s.absarc(0, 0, r, 0, Math.PI * 2, false);
  if (ri) { const hole = new THREE.Path(); hole.absarc(0, 0, ri, 0, Math.PI * 2, true); s.holes.push(hole); }
  return s;
};
const rectHole = (w, h, t) => {
  const s = poly([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]);
  const i = new THREE.Path(); [[-w / 2 + t, -h / 2 + t], [-w / 2 + t, h / 2 - t], [w / 2 - t, h / 2 - t], [w / 2 - t, -h / 2 + t]].forEach(([x, y], k) => (k ? i.lineTo(x, y) : i.moveTo(x, y)));
  s.holes.push(i);
  return s;
};

// ---- metric hardware sizes (mm): thread d, socket head D/H, hex key, nut across flats/height, washer OD
export const METRIC = {
  M2: { d: 2, head: 3.8, headH: 2, key: 1.5, btnKey: 1.3, nut: 4, nutH: 1.6, washer: 5 },
  'M2.5': { d: 2.5, head: 4.5, headH: 2.5, key: 2, btnKey: 1.5, nut: 5, nutH: 2, washer: 6 },
  M3: { d: 3, head: 5.5, headH: 3, key: 2.5, btnKey: 2, nut: 5.5, nutH: 2.4, washer: 7 },
  M4: { d: 4, head: 7, headH: 4, key: 3, btnKey: 2.5, nut: 7, nutH: 3.2, washer: 9 },
  M5: { d: 5, head: 8.5, headH: 5, key: 4, btnKey: 3, nut: 8, nutH: 4, washer: 10 },
  M6: { d: 6, head: 10, headH: 6, key: 5, btnKey: 4, nut: 10, nutH: 5, washer: 12 },
  M8: { d: 8, head: 13, headH: 8, key: 6, btnKey: 5, nut: 13, nutH: 6.5, washer: 16 },
};
const mmv = (v) => v / 1000;
const thread = (p) => METRIC[p.size] || METRIC.M3;

// ---- builders
const hexPrism = (across, h) => cyl(across / Math.sqrt(3), h, 6);

export const BUILDERS = {
  // flat sheet/plate with an outline: rect, tri (gusset), L, T, disc
  sheet(p, c) {
    const t = p.t, x = p.x, z = p.z ?? p.x;
    const m = p.material ? mat(c, { metalness: /alumin|steel|stainless/.test(p.material) ? 0.6 : 0.05 }) : mat(c);
    if (!p.outline || p.outline === 'rect') return [M(box(x, t, z), m)];
    if (p.outline === 'disc') return [M(cyl(x / 2, t, 40), m)];
    const shapes = {
      tri: [[0, 0], [x, 0], [0, z]],
      L: [[0, 0], [x, 0], [x, z * 0.35], [x * 0.35, z * 0.35], [x * 0.35, z], [0, z]],
      T: [[0, 0], [x, 0], [x, z * 0.35], [x * 0.65, z * 0.35], [x * 0.65, z], [x * 0.35, z], [x * 0.35, z * 0.35], [0, z * 0.35]],
    }[p.outline];
    const g = new THREE.ExtrudeGeometry(poly(shapes.map(([a, b]) => [a - x / 2, b - z / 2])), { depth: t, bevelEnabled: false });
    g.rotateX(Math.PI / 2); g.translate(0, t / 2, 0);
    return [M(g, m)];
  },

  // stock along X: tslot profiles, tubes, bars, angle, channel
  profile(p, c) {
    const L = mmv(p.length || 300), w = mmv(p.w || 20), h = mmv(p.h || p.w || 20), t = mmv(p.t || 2);
    const m = metal(c);
    let s;
    switch (p.shape) {
      case 'tslot': case 'vslot': {
        // outline with a slot in the middle of every 20 mm face
        const slot = w * 0.3, depth = w * 0.3, out = [];
        const face = (x0, y0, x1, y1, n) => { // along a side, inserting n slots
          for (let i = 0; i < n; i++) {
            const a = i / n, b = (i + 1) / n, mid = (a + b) / 2;
            const lerp = (u) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u];
            const nx = -(y1 - y0), ny = x1 - x0, len = Math.hypot(nx, ny), ix = (nx / len) * depth, iy = (ny / len) * depth;
            const half = slot / 2 / Math.hypot(x1 - x0, y1 - y0);
            const p0 = lerp(a), p1 = lerp(mid - half), p2 = lerp(mid + half);
            out.push(p0, p1, [p1[0] + ix, p1[1] + iy], [p2[0] + ix, p2[1] + iy], p2);
          }
        };
        const nw = Math.max(1, Math.round(w / mmv(20))), nh = Math.max(1, Math.round(h / mmv(20)));
        face(-w / 2, -h / 2, w / 2, -h / 2, nw); face(w / 2, -h / 2, w / 2, h / 2, nh); face(w / 2, h / 2, -w / 2, h / 2, nw); face(-w / 2, h / 2, -w / 2, -h / 2, nh);
        s = poly(out);
        break;
      }
      case 'square_tube': s = rectHole(w, h, t); break;
      case 'round_tube': s = circle(w / 2, w / 2 - t); break;
      case 'flat': s = poly([[-w / 2, -t / 2], [w / 2, -t / 2], [w / 2, t / 2], [-w / 2, t / 2]]); break;
      case 'round': return [M(cyl(w / 2, L, 24).rotateZ(Math.PI / 2), m)];
      case 'hex': return [M(hexPrism(w, L).rotateZ(Math.PI / 2), m)];
      case 'angle': s = poly([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, -h / 2 + t], [-w / 2 + t, -h / 2 + t], [-w / 2 + t, h / 2], [-w / 2, h / 2]]); break;
      case 'channel': s = poly([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [w / 2 - t, h / 2], [w / 2 - t, -h / 2 + t], [-w / 2 + t, -h / 2 + t], [-w / 2 + t, h / 2], [-w / 2, h / 2]]); break;
      default: s = poly([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]);
    }
    return [M(alongX(s, L), m)];
  },

  threaded_rod(p, c) {
    const d = mmv(thread(p).d), L = mmv(p.length || 100), m = metal(c), out = [M(cyl(d * 0.42, L, 16).rotateZ(Math.PI / 2), m)];
    for (let x = -L / 2 + d / 2; x < L / 2; x += Math.max(d * 0.5, L / 40)) out.push(M(new THREE.TorusGeometry(d * 0.42, d * 0.08, 6, 16).rotateY(Math.PI / 2), m, [x, 0, 0]));
    return out;
  },

  // L bracket with a triangular gusset, legs a×b mm, width w, thickness t
  corner(p, c) {
    const a = mmv(p.a || 20), b = mmv(p.b || 20), w = mmv(p.w || 20), t = mmv(p.t || 3), m = finish(p, c);
    const out = [M(box(a, t, w), m, [a / 2, t / 2, 0]), M(box(t, b, w), m, [t / 2, b / 2, 0])];
    if (p.gusset !== false) {
      const g = new THREE.ExtrudeGeometry(poly([[t, t], [a * 0.8, t], [t, b * 0.8]]), { depth: t, bevelEnabled: false });
      g.translate(0, 0, -t / 2); out.push(M(g, m));
    }
    return out;
  },

  // small rectangular block, e.g. T-slot nut, end cap, latch body
  block(p, c) {
    const out = [M(box(mmv(p.x), mmv(p.y), mmv(p.z ?? p.x)), finish(p, c))];
    if (p.boss) out.push(M(cyl(mmv(p.boss) / 2, mmv(p.y) * 0.6, 20), finish(p, c), [0, mmv(p.y) * 0.8, 0]));
    return out;
  },

  // levelling/adjustable foot: pad + threaded stud
  foot(p, c) {
    const D = mmv(p.d || 30), H = mmv(p.h || 8), s = mmv(p.stud || 8), L = mmv(p.length || 30);
    return [M(cyl(D / 2, H, 32, D / 2 * 0.85), soft('#1f2937'), [0, H / 2, 0]), M(hexPrism(s * 1.7, s * 0.7), metal('#a1a1aa'), [0, H + s * 0.35, 0]),
      M(cyl(s / 2, L, 16), metal(c), [0, H + L / 2, 0])];
  },

  // two leaves + barrel; folded flat
  hinge(p, c) {
    const L = mmv(p.length || 40), w = mmv(p.w || 20), t = mmv(p.t || 1.5), m = finish(p, c);
    return [M(box(L, t, w), m, [0, t / 2, -w / 2]), M(box(L, t, w), m, [0, t / 2, w / 2]), M(cyl(t * 1.6, L, 16).rotateZ(Math.PI / 2), m, [0, t * 1.6, 0])];
  },

  // open-top tray / box: base + 4 walls (x, z footprint, wall height h, thickness t)
  tray(p, c) {
    const x = mmv(p.x), z = mmv(p.z), h = mmv(p.h), t = mmv(p.t || 2), m = mat(c);
    return [M(box(x, t, z), m, [0, t / 2, 0]), M(box(x, h, t), m, [0, h / 2, -z / 2 + t / 2]), M(box(x, h, t), m, [0, h / 2, z / 2 - t / 2]),
      M(box(t, h, z), m, [-x / 2 + t / 2, h / 2, 0]), M(box(t, h, z), m, [x / 2 - t / 2, h / 2, 0])];
  },

  // posts between two plates (sensor tower, payload deck)
  tower(p, c) {
    const x = mmv(p.x), z = mmv(p.z ?? p.x), h = mmv(p.h), t = mmv(p.t || 3), m = mat(c), post = metal('#d4a72c');
    const out = [M(box(x, t, z), m, [0, t / 2, 0]), M(box(x, t, z), m, [0, h - t / 2, 0])];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push(M(hexPrism(mmv(5), h - 2 * t), post, [sx * (x / 2 - mmv(5)), h / 2, sz * (z / 2 - mmv(5))]));
    return out;
  },

  // rubber bobbin / isolator / shock mount: soft cylinder with studs
  bobbin(p, c) {
    const D = mmv(p.d || 20), H = mmv(p.h || 15), s = mmv(p.stud || 6), out = [M(cyl(D / 2, H, 28, p.taper ? D / 2 * 0.7 : D / 2), soft(c))];
    if (p.studs !== false) for (const y of [-1, 1]) out.push(M(cyl(s / 2, mmv(p.studL || 8), 12), metal('#a1a1aa'), [0, y * (H / 2 + mmv(p.studL || 8) / 2), 0]));
    if (p.spring) out.push(M(new THREE.TorusGeometry(D / 2 * 1.1, mmv(1.2), 6, 24), metal('#e5e7eb'), [0, 0, 0], [Math.PI / 2, 0, 0]));
    return out;
  },

  // see-through panel: shield, mesh, guard
  panel(p, c) {
    const x = mmv(p.x), z = mmv(p.z), t = mmv(p.t || 2);
    const m = p.see ? mat(c, { transparent: true, opacity: 0.45, roughness: 0.15 }) : finish(p, c);
    const out = [M(box(x, t, z), m, [0, t / 2, 0])];
    if (p.frame) for (const [w, d, px, pz] of [[x, t * 3, 0, -z / 2], [x, t * 3, 0, z / 2], [t * 3, z, -x / 2, 0], [t * 3, z, x / 2, 0]]) out.push(M(box(w, t * 2, d), metal('#a1a1aa'), [px, t, pz]));
    return out;
  },

  // half-round cover (gear/belt cover)
  cover(p, c) {
    const r = mmv(p.r || 30), L = mmv(p.length || 40), t = mmv(p.t || 2);
    const g = new THREE.CylinderGeometry(r, r, L, 32, 1, true, 0, Math.PI); g.rotateZ(Math.PI / 2);
    const side = new THREE.CircleGeometry(r, 32, 0, Math.PI);
    return [M(g, mat(c, { side: THREE.DoubleSide })), M(side.clone().rotateY(Math.PI / 2).rotateX(-Math.PI / 2), mat(c, { side: THREE.DoubleSide }), [-L / 2, 0, 0]),
      M(box(L, t, 2 * r), mat(c), [0, -t / 2, 0])];
  },

  // long strip: edge trim, brush strip, strap
  strip(p, c) {
    const L = mmv(p.length || 100), w = mmv(p.w || 10), h = mmv(p.h || 3), out = [M(box(L, h, w), p.soft ? soft(c) : mat(c), [0, h / 2, 0])];
    if (p.bristles) out.push(M(box(L, mmv(p.bristles), w * 0.5), soft('#18181b'), [0, h + mmv(p.bristles) / 2, 0]));
    return out;
  },

  // ---- fasteners
  screw(p, c) {
    const T = thread(p), d = mmv(T.d), L = mmv(p.length || 10), m = finish(p, c);
    const style = p.head || 'socket';
    const out = [M(cyl(d / 2, L, 16), m, [0, -L / 2, 0])];
    const hd = mmv(T.head), hh = mmv(T.headH);
    if (style === 'socket') out.push(M(cyl(hd / 2, hh, 24), m, [0, hh / 2, 0]));
    else if (style === 'button') out.push(M(new THREE.SphereGeometry(hd * 0.95 / 2, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1), m, [0, 0, 0]), M(cyl(hd * 0.95 / 2, mmv(0.3), 24), m, [0, mmv(0.15), 0]));
    else if (style === 'countersunk') out.push(M(cyl(hd * 1.05 / 2, hh * 0.6, 24, d / 2), m, [0, -hh * 0.3, 0]));
    else if (style === 'pan') out.push(M(cyl(hd / 2, hh * 0.7, 24, hd / 2 * 0.9), m, [0, hh * 0.35, 0]));
    else if (style === 'hex' || style === 'flange') {
      out.push(M(hexPrism(mmv(T.nut), mmv(T.nutH)), m, [0, mmv(T.nutH) / 2, 0]));
      if (style === 'flange') out.push(M(cyl(mmv(T.washer) / 2, mmv(0.8), 28), m, [0, mmv(0.4), 0]));
    } else if (style === 'carriage') out.push(M(new THREE.SphereGeometry(hd * 1.2 / 2, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 1), m), M(box(d, d, d), m, [0, -d / 2, 0]));
    else if (style === 'shoulder') out.push(M(cyl(hd / 2, hh, 24), m, [0, hh / 2, 0]), M(cyl(d * 0.67, L * 0.6, 16), m, [0, -L * 0.3, 0]));
    else if (style === 'set') { /* no head: a grub screw */ }
    else if (style === 'tiny') out.push(M(cyl(d * 0.9, d * 0.7, 16), m, [0, d * 0.35, 0]));
    return out;
  },
  ubolt(p, c) {
    const d = mmv(thread(p).d), w = mmv(p.w || 30), L = mmv(p.length || 40), m = metal(c);
    return [M(new THREE.TorusGeometry(w / 2, d / 2, 8, 20, Math.PI), m, [0, L, 0]), M(cyl(d / 2, L, 12), m, [-w / 2, L / 2, 0]), M(cyl(d / 2, L, 12), m, [w / 2, L / 2, 0])];
  },
  eyebolt(p, c) {
    const d = mmv(thread(p).d), L = mmv(p.length || 30), m = metal(c);
    return [M(new THREE.TorusGeometry(d * 1.6, d * 0.5, 8, 24), m, [0, L + d * 1.6, 0], [0, 0, 0]), M(cyl(d / 2, L, 12), m, [0, L / 2, 0])];
  },
  nut(p, c) {
    const T = thread(p), s = mmv(T.nut), h = mmv(T.nutH), m = finish(p, c), d = mmv(T.d);
    switch (p.style) {
      case 'nyloc': return [M(hexPrism(s, h), m, [0, h / 2, 0]), M(cyl(s * 0.45, h * 0.5, 20), mat('#2563eb'), [0, h * 1.2, 0])];
      case 'flange': return [M(hexPrism(s, h), m, [0, h / 2 + mmv(0.8), 0]), M(cyl(s * 0.75, mmv(0.8), 28), m, [0, mmv(0.4), 0])];
      case 'jam': return [M(hexPrism(s, h * 0.55), m, [0, h * 0.275, 0])];
      case 'square': return [M(box(s, h, s), m, [0, h / 2, 0])];
      case 'wing': return [M(cyl(s * 0.45, h * 1.2, 20), m, [0, h * 0.6, 0]), M(box(s * 2.4, h * 1.6, h * 0.5), m, [0, h * 1.1, 0])];
      case 'cage': return [M(box(s * 1.3, h, s * 1.3), m, [0, h / 2, 0]), M(box(s * 1.8, h * 0.3, s * 0.4), metal('#d4d4d8'), [0, h * 1.1, 0])];
      case 'captive': return [M(hexPrism(s, h), m, [0, h / 2, 0]), M(box(s * 1.8, h * 0.4, s * 1.2), m, [0, h * 0.2, 0])];
      case 'weld': return [M(hexPrism(s, h), m, [0, h / 2, 0]), ...[0, 1, 2].map((i) => M(box(s * 0.2, h * 0.3, s * 0.2), m, [Math.cos(i * 2.1) * s * 0.55, h * 0.15, Math.sin(i * 2.1) * s * 0.55]))];
      case 'tee': return [M(ring(d * 0.8, d / 2, h * 3), m, [0, h * 1.5, 0]), M(cyl(s * 1.1, h * 0.4, 28), m, [0, h * 3, 0])];
      case 'tslot': return [M(box(mmv(10), mmv(4), mmv(6)), m, [0, mmv(2), 0])];
      default: return [M(hexPrism(s, h), m, [0, h / 2, 0])];
    }
  },
  washer(p, c) {
    const T = thread(p), d = mmv(T.d) * 1.08, od = mmv(T.washer) * (p.od || 1), t = mmv(p.t || T.d * 0.18), m = finish(p, c);
    switch (p.style) {
      case 'spring': return [M(new THREE.TorusGeometry((d + od * 0.75) / 4, t, 6, 20, Math.PI * 1.9), m, [0, t, 0], [Math.PI / 2, 0, 0])];
      case 'belleville': return [M(cyl(od / 2, t * 2, 28, d / 2 + t), m, [0, t, 0])];
      case 'wave': return [M(new THREE.TorusGeometry((d + od) / 4, t * 0.6, 6, 28), m, [0, t, 0], [Math.PI / 2 + 0.06, 0, 0])];
      case 'insulating': return [M(ring(od / 2, d / 2, t), m, [0, t / 2, 0]), M(ring(d * 0.8, d / 2, t * 2), m, [0, t * 1.5, 0])];
      default: return [M(ring(od / 2, d / 2, t), m, [0, t / 2, 0])];
    }
  },
  standoff(p, c) {
    const T = thread(p), L = mmv(p.length || 10), s = mmv(T.d * 1.8), m = finish(p, c);
    const out = [M(p.round ? ring(s / 2, mmv(T.d) / 2 * 1.05, L) : hexPrism(s, L), m, [0, L / 2, 0])];
    if (p.male) out.push(M(cyl(mmv(T.d) / 2, mmv(6), 12), m, [0, L + mmv(3), 0]));
    if (p.flange) out.push(M(cyl(s * 0.8, mmv(1), 24), m, [0, mmv(0.5), 0]));
    return out;
  },
  insert(p, c) {
    const T = thread(p), od = mmv(T.d * (p.od || 1.5)), L = mmv(p.length || T.d * 1.6), m = metal(c), out = [M(ring(od / 2, mmv(T.d) / 2, L), m, [0, L / 2, 0])];
    for (let i = 1; i <= 2; i++) out.push(M(new THREE.TorusGeometry(od / 2, od * 0.06, 4, 16), m, [0, (L * i) / 3, 0], [Math.PI / 2, 0, 0]));
    if (p.flange) out.push(M(ring(od * 0.85, mmv(T.d) / 2, mmv(0.8)), m, [0, L, 0]));
    if (p.coil) out.length = 0, out.push(M(new THREE.TorusGeometry(od / 2, od * 0.1, 6, 20), m, [0, L * 0.25, 0], [Math.PI / 2, 0, 0]), M(new THREE.TorusGeometry(od / 2, od * 0.1, 6, 20), m, [0, L * 0.75, 0], [Math.PI / 2, 0, 0]), M(cyl(od * 0.1, L, 6), m, [od / 2, L / 2, 0]));
    return out;
  },
  pin(p, c) {
    const d = mmv(p.d || 4), L = mmv(p.length || 20), m = finish(p, c), out = [M(p.hollow ? ring(d / 2, d * 0.3, L) : cyl(d / 2, L, 16), m)];
    if (p.head) out.push(M(cyl(d * 0.9, d * 0.5, 20), m, [0, L / 2 + d * 0.25, 0]));
    if (p.ring) out.push(M(new THREE.TorusGeometry(d * 2.2, d * 0.18, 6, 24), m, [0, L / 2 + d * 2.4, 0]));
    if (p.button) out.push(M(cyl(d * 0.35, d * 0.6, 12), mat('#ef4444'), [0, L / 2 + d * 0.8, 0]));
    if (p.hole) out.push(M(cyl(d * 0.25, d * 1.05, 8).rotateZ(Math.PI / 2), mat('#18181b'), [0, -L / 2 + d, 0]));
    return out;
  },
  // bent wire clips and rings: arc of a torus
  clip(p, c) {
    const r = mmv(p.r || 5), w = mmv(p.wire || 0.8), m = metal(c), arc = (p.arc || 300) * Math.PI / 180;
    const out = [M(new THREE.TorusGeometry(r, w, 6, 28, arc), m, [0, w, 0], [Math.PI / 2, 0, 0])];
    if (p.legs) out.push(M(cyl(w, mmv(p.legs), 8).rotateZ(Math.PI / 2), m, [r + mmv(p.legs) / 2, w, 0]), M(cyl(w, mmv(p.legs) * 0.8, 8).rotateZ(Math.PI / 2), m, [r * 0.6 + mmv(p.legs) * 0.4, w, r * 0.5]));
    if (p.lugs) for (const a of [0.2, -0.2]) out.push(M(box(w * 3, w * 2, w * 3), m, [Math.cos(a) * r, w, Math.sin(a) * r]));
    return out;
  },
  rivet(p, c) {
    const d = mmv(p.d || 4), L = mmv(p.length || 10), m = metal(c);
    const out = [M(cyl(d / 2, L, 16), m, [0, -L / 2, 0]), M(new THREE.SphereGeometry(d, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.45, 1), m)];
    if (p.mandrel) out.push(M(cyl(d * 0.22, L * 1.8, 8), metal('#a1a1aa'), [0, L * 0.6, 0]));
    if (p.threaded) out[0] = M(ring(d / 2, d * 0.3, L), m, [0, -L / 2, 0]);
    return out;
  },
  latch(p, c) {
    const L = mmv(p.length || 40), m = finish(p, c);
    return [M(box(L * 0.6, mmv(6), mmv(18)), m, [-L * 0.2, mmv(3), 0]), M(box(L * 0.45, mmv(3), mmv(12)), m, [L * 0.25, mmv(7), 0]),
      M(box(mmv(10), mmv(4), mmv(14)), m, [L * 0.48, mmv(2), 0])];
  },
  clamp(p, c) { // toggle clamp: base, arm with spindle, handle
    const L = mmv(p.length || 80), m = metal(c);
    return [M(box(L * 0.35, mmv(4), mmv(24)), m, [-L * 0.25, mmv(2), 0]), M(box(L * 0.6, mmv(6), mmv(8)), m, [L * 0.1, mmv(20), 0]),
      M(cyl(mmv(3), mmv(22), 12), metal('#a1a1aa'), [L * 0.38, mmv(9), 0]), M(cyl(mmv(6), mmv(4), 16), soft('#ef4444'), [L * 0.38, mmv(-1), 0]),
      M(box(mmv(8), mmv(40), mmv(8)), soft('#ef4444'), [-L * 0.35, mmv(28), 0])];
  },
  magnet(p, c) {
    const D = mmv(p.d || 10), H = mmv(p.h || 3);
    if (p.block) return [M(box(D, H, D * 0.5), metal(c), [0, H / 2, 0])];
    return [M(cyl(D / 2, H, 28), metal(c), [0, H / 2, 0]), M(cyl(D / 2 * 0.98, H * 0.02, 28), mat('#ef4444'), [0, H, 0])];
  },
};

// Which icon each builder's parts use on their tiles
export const BUILDER_ICON = {
  sheet: 'plate', profile: 'extrusion', threaded_rod: 'screw', corner: 'bracket', block: 'box', foot: 'foot', hinge: 'hinge', tray: 'tray',
  tower: 'standoff', bobbin: 'damper', panel: 'guard', cover: 'guard', strip: 'strip', screw: 'screw', ubolt: 'screw', eyebolt: 'screw',
  nut: 'nut', washer: 'washer', standoff: 'standoff', insert: 'nut', pin: 'pin', clip: 'clip', rivet: 'pin', latch: 'hinge', clamp: 'bracket', magnet: 'magnet',
};
export { isMetal, M, mat, metal, soft, box, cyl, ring, alongX, poly, circle, hexPrism, mmv };
