// Procedural models for electronics: cells and packs, boards, components, connectors, wire,
// boxed devices. Same rules as builders.js (metres out, mm params).
import * as THREE from 'three';
import { M, mat, metal, soft, box, cyl, mmv } from './builders.js';

const X = [0, 0, Math.PI / 2];
const PCB = { green: '#166534', blue: '#1e3a8a', black: '#18181b', red: '#991b1b', purple: '#5b21b6' };

export const ELEC_BUILDERS = {
  // cylindrical cell (18650 etc.) or a row of them
  cell(p, c) {
    const d = mmv(p.d || 18), L = mmv(p.length || 65), n = p.n || 1, out = [];
    for (let i = 0; i < n; i++) {
      const z = (i - (n - 1) / 2) * d * 1.05;
      out.push(M(cyl(d / 2, L, 24), mat(c), [0, d / 2, z], X), M(cyl(d * 0.2, mmv(1), 12), metal('#e5e7eb'), [L / 2 + mmv(0.5), d / 2, z], X));
    }
    if (p.holder) out.push(M(box(L * 1.08, d * 0.5, d * 1.05 * n + mmv(2)), mat('#18181b'), [0, d * 0.25, 0]));
    return out;
  },
  // rectangular pack/battery/brick with optional leads
  pack(p, c) {
    const x = mmv(p.x || 70), y = mmv(p.y || 25), z = mmv(p.z || 35), out = [M(box(x, y, z), p.soft ? soft(c) : mat(c), [0, y / 2, 0])];
    if (p.label) out.push(M(box(x * 0.7, mmv(0.3), z * 0.6), mat(p.label), [0, y + mmv(0.15), 0]));
    if (p.leads) for (const [i, col] of ['#ef4444', '#18181b'].entries()) out.push(M(cyl(mmv(2), mmv(40), 8), soft(col), [x / 2 + mmv(20), y / 2, (i - 0.5) * mmv(5)], X));
    if (p.terminals) for (const s of [-1, 1]) out.push(M(cyl(mmv(4), mmv(6), 12), s < 0 ? mat('#ef4444') : mat('#18181b'), [s * x * 0.3, y + mmv(3), 0]));
    if (p.vents) for (let i = -3; i <= 3; i++) out.push(M(box(mmv(1.5), mmv(0.4), z * 0.6), mat('#0f172a'), [i * x * 0.1, y + mmv(0.2), 0]));
    return out;
  },
  // circuit board with a choice of things on it
  board(p, c) {
    const x = mmv(p.x || 40), z = mmv(p.z || 25), t = mmv(1.6), out = [M(box(x, t, z), mat(PCB[p.pcb] || p.pcb || PCB.green), [0, t / 2, 0])];
    const top = (w, h, d, col, px = 0, pz = 0, m) => out.push(M(box(mmv(w), mmv(h), mmv(d)), m || mat(col), [mmv(px), t + mmv(h) / 2, mmv(pz)]));
    if (p.chip) top(p.chip, 1.2, p.chip, '#111827');
    if (p.screen) top(p.screen[0], 1.5, p.screen[1], '#0b1220', p.screenAt?.[0] || 0, p.screenAt?.[1] || 0, mat('#0b1220', { roughness: 0.2 }));
    if (p.screen) out.at(-1).name = 'screen'; // Test paints LCD and digit displays onto it
    if (p.header) top(2.5 * p.header, 2.5, 2.5, '#18181b', 0, (p.z || 25) / 2 - 2);
    if (p.terminal) top(5 * p.terminal, 10, 7, '#2563eb', -(p.x || 40) / 2 + 2.5 * p.terminal + 1, 0);
    if (p.usb) top(8, 3, 6, '#a1a1aa', -(p.x || 40) / 2 + 3, 0, metal('#a1a1aa'));
    if (p.sink) for (let i = 0; i < 5; i++) top(1, 10, p.sink, '#94a3b8', (i - 2) * 3, 0, metal('#94a3b8'));
    if (p.relay) for (let i = 0; i < p.relay; i++) top(19, 15, 15, '#1d4ed8', 0, (i - (p.relay - 1) / 2) * 17);
    if (p.cap) top(6, 10, 6, '#18181b', (p.x || 40) / 2 - 5, (p.z || 25) / 2 - 5, mat('#1e293b'));
    if (p.antenna) out.push(M(cyl(mmv(2.5), mmv(25), 12), mat('#18181b'), [x / 2 - mmv(3), t + mmv(12.5), 0]));
    if (p.eye) for (const s of [-1, 1]) out.push(M(cyl(mmv(p.eye), mmv(4), 16), mat(c), [s * mmv(p.eye * 1.6), t + mmv(2), 0]));
    if (p.leds) for (let i = 0; i < p.leds; i++) top(3, 1, 3, '#f8fafc', (i - (p.leds - 1) / 2) * ((p.x || 40) / p.leds), 0);
    if (p.knob) out.push(M(cyl(mmv(p.knob), mmv(12), 20), mat(c), [0, t + mmv(6), 0]));
    if (p.stick) out.push(M(cyl(mmv(2), mmv(15), 10), mat('#18181b'), [0, t + mmv(8), 0]), M(new THREE.SphereGeometry(mmv(6), 16, 10), mat(c), [0, t + mmv(16), 0]));
    if (p.keys) for (let r = 0; r < 4; r++) for (let k = 0; k < (p.keys > 12 ? 4 : 3); k++) top(9, 3, 9, '#e5e7eb', (k - 1.5) * 11 + ((p.keys > 12) ? 0 : 5.5), (r - 1.5) * 11);
    if (p.dome) out.push(M(new THREE.SphereGeometry(mmv(p.dome), 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat('#f8fafc', { transparent: true, opacity: 0.85 }), [0, t, 0]));
    if (p.coil) out.push(M(new THREE.TorusGeometry(mmv(p.coil), mmv(1.5), 8, 24), metal('#b45309'), [0, t + mmv(1.5), 0], [Math.PI / 2, 0, 0]));
    return out;
  },
  // through-hole components lying on X
  component(p, c) {
    const s = mmv(p.d || p.size || 6), lead = (y = 0, z = 0) => M(cyl(mmv(0.3), s * 2.2, 6), metal('#d4d4d8'), [0, y, z], X);
    switch (p.pkg || p.kind) {
      case 'cap': return [M(cyl(s / 2, s * 1.6, 20), mat(c), [0, s * 0.8 + mmv(2), 0]), M(cyl(mmv(0.3), mmv(4), 6), metal('#d4d4d8'), [-s * 0.2, mmv(1), 0]), M(cyl(mmv(0.3), mmv(4), 6), metal('#d4d4d8'), [s * 0.2, mmv(1), 0])];
      case 'disc': return [M(cyl(s / 2, s * 0.3, 20), mat(c), [0, s / 2 + mmv(3), 0], [Math.PI / 2, 0, 0]), M(box(s * 0.4, mmv(4), mmv(0.6)), metal('#d4d4d8'), [0, mmv(2), 0])];
      case 'to92': return [M(cyl(s / 2, s * 0.9, 16, s / 2), mat(c), [0, s + mmv(3), 0]), ...[-1, 0, 1].map((i) => M(box(mmv(0.4), mmv(6), mmv(0.4)), metal('#d4d4d8'), [i * mmv(1.27), mmv(3), 0]))];
      case 'to220': return [M(box(mmv(10), mmv(9), mmv(4.5)), mat('#18181b'), [0, mmv(9.5), 0]), M(box(mmv(10), mmv(6), mmv(1.3)), metal('#d4d4d8'), [0, mmv(17), -mmv(1.6)]), ...[-1, 0, 1].map((i) => M(box(mmv(0.8), mmv(5), mmv(0.5)), metal('#d4d4d8'), [i * mmv(2.54), mmv(2.5), 0]))];
      case 'dip': { const n = p.pins || 8, L = mmv(n / 2 * 2.54); return [M(box(L, mmv(3.5), mmv(6.4)), mat('#18181b'), [0, mmv(3.5), 0]), M(box(L * 0.95, mmv(3), mmv(8)), metal('#d4d4d8'), [0, mmv(1.5), 0])]; }
      case 'crystal': return [M(box(mmv(11), mmv(4), mmv(4.5)), metal('#d4d4d8'), [0, mmv(4), 0], null)];
      case 'inductor': return [M(cyl(s / 2, s * 0.6, 20), mat('#18181b'), [0, s * 0.3, 0]), M(new THREE.TorusGeometry(s * 0.35, s * 0.12, 8, 20), metal('#b45309'), [0, s * 0.62, 0], [Math.PI / 2, 0, 0])];
      default: return [lead(s * 0.25), M(cyl(s * 0.22, s, 14), mat(c), [0, s * 0.25, 0], X), ...(p.bands || []).map((b, i) => M(cyl(s * 0.23, s * 0.08, 14), mat(b), [(-0.3 + i * 0.2) * s, s * 0.25, 0], X))];
    }
  },
  // connector housing with pins/wires coming out of it
  connector(p, c) {
    const n = p.pins || 2, pitch = mmv(p.pitch || 2.54), w = n * pitch + mmv(1), h = mmv(p.h || 5), d = mmv(p.d || 6), out = [M(box(w, h, d), mat(c), [0, h / 2, 0])];
    if (p.round) return [M(cyl(mmv(p.round) / 2, mmv(15), 20), metal('#a1a1aa'), [0, mmv(p.round) / 2, 0], X), M(cyl(mmv(p.round) * 0.4, mmv(30), 12), mat(c), [-mmv(22), mmv(p.round) / 2, 0], X)];
    if (p.wires) for (let i = 0; i < n; i++) out.push(M(cyl(mmv(0.8), mmv(30), 6), soft(p.wires[i % p.wires.length]), [(i - (n - 1) / 2) * pitch, h / 2, -d / 2 - mmv(15)], [Math.PI / 2, 0, 0]));
    else for (let i = 0; i < n; i++) out.push(M(box(mmv(0.64), mmv(6), mmv(0.64)), metal('#d4a72c'), [(i - (n - 1) / 2) * pitch, h + mmv(3), 0]));
    return out;
  },
  // crimp terminal / ferrule / splice: a small tube with a tongue
  terminal(p, c) {
    const d = mmv(p.d || 4), out = [M(cyl(d / 2, d * 2, 12), mat(c), [-d, d / 2, 0], X)];
    const kind = p.style || p.kind;
    if (kind === 'ring') out.push(M(new THREE.TorusGeometry(d * 0.6, d * 0.25, 6, 16), metal('#d4d4d8'), [d * 0.8, d * 0.1, 0], [Math.PI / 2, 0, 0]));
    else if (kind === 'ferrule') out.push(M(cyl(d * 0.3, d * 2, 10), metal('#d4d4d8'), [d * 1.2, d / 2, 0], X));
    else if (kind === 'butt') out.push(M(cyl(d / 2, d * 2, 12), mat(c), [d, d / 2, 0], X));
    else out.push(M(box(d * 1.8, mmv(0.6), d * (kind === 'blade' ? 0.8 : 1.2)), metal('#d4d4d8'), [d * 0.9, d * 0.1, 0]));
    return out;
  },
  // wire / cable: a loose coil
  coil(p, c) {
    const r = mmv(p.r || 30), w = mmv(p.w || 1.5), n = p.turns || 4, out = [];
    const cols = p.colors || [c];
    for (let i = 0; i < n; i++) out.push(M(new THREE.TorusGeometry(r - i * w * 0.4, w, 6, 40), soft(cols[i % cols.length]), [0, w + i * w * 1.6, 0], [Math.PI / 2, 0, 0]));
    if (p.flat) return [M(box(mmv(p.flat), mmv(1), r * 2), mat(c), [0, mmv(0.5), 0])];
    return out;
  },
  // boxed device with a front face (power supplies, PLCs, chargers, instruments)
  device(p, c) {
    const x = mmv(p.x || 100), y = mmv(p.y || 40), z = mmv(p.z || 60), out = [M(box(x, y, z), p.metal ? metal(c) : mat(c), [0, y / 2, 0])];
    if (p.face) out.push(M(box(x * 0.5, y * 0.4, mmv(0.5)), mat(p.face, { roughness: 0.2 }), [-x * 0.15, y * 0.6, z / 2 + mmv(0.25)]));
    if (p.knobs) for (let i = 0; i < p.knobs; i++) out.push(M(cyl(mmv(5), mmv(6), 16), mat('#18181b'), [x * 0.2 + i * mmv(14), y * 0.55, z / 2 + mmv(3)], [Math.PI / 2, 0, 0]));
    if (p.jacks) for (let i = 0; i < p.jacks; i++) out.push(M(cyl(mmv(3), mmv(4), 12), mat(i ? '#ef4444' : '#18181b'), [x * 0.25 + i * mmv(10), y * 0.2, z / 2 + mmv(2)], [Math.PI / 2, 0, 0]));
    if (p.din) out.push(M(box(x, mmv(5), mmv(35)), metal('#d4d4d8'), [0, -mmv(2.5), 0]));
    if (p.screw) for (let i = 0; i < p.screw; i++) out.push(M(box(mmv(5), mmv(6), mmv(7)), mat('#16a34a'), [(i - (p.screw - 1) / 2) * mmv(5.5), y + mmv(3), z / 2 - mmv(4)]));
    if (p.lights) for (let i = 0; i < p.lights.length; i++) out.push(M(cyl(x / 2, y * 0.6, 24), mat(p.lights[i], { transparent: true, opacity: 0.8 }), [0, y + y * 0.6 * i + y * 0.3, 0]));
    return out;
  },
  // round panel part: e-stop, panel light, selector, beacon, buzzer, speaker, mic
  round(p, c) {
    const kind = p.style || p.kind;
    const d = mmv(p.d || 22), out = [M(cyl(d / 2, mmv(p.h || 8), 28), mat(p.base || '#18181b'), [0, mmv(p.h || 8) / 2, 0])];
    if (kind === 'mushroom') out.push(M(new THREE.SphereGeometry(d * 0.8, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1), mat(c), [0, mmv(p.h || 8), 0]));
    else if (kind === 'dome') out.push(M(new THREE.SphereGeometry(d / 2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(c, { transparent: true, opacity: 0.85 }), [0, mmv(p.h || 8), 0]));
    else if (kind === 'lever') out.push(M(box(d * 0.25, d * 0.5, d * 0.9), mat(c), [0, mmv(p.h || 8) + d * 0.25, 0]));
    else if (kind === 'cone') out.push(M(cyl(d * 0.42, mmv(2), 28, d * 0.2), mat(c), [0, mmv(p.h || 8) + mmv(1), 0]));
    else out.push(M(cyl(d * 0.42, mmv(3), 28), mat(c), [0, mmv(p.h || 8) + mmv(1.5), 0]));
    return out;
  },
};

export const ELEC_ICONS = { cell: 'battery', pack: 'battery', board: 'board', component: 'sensor', connector: 'wire', terminal: 'wire', coil: 'wire', device: 'box', round: 'button' };
