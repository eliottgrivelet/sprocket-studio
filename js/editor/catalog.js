// Part catalog. Units are meters/kg/radians internally; the UI shows cm and degrees.
//
// Mirrors the categories found in the original editor bundle:
//   CAD primitives (box, sphere, cylinder, cone, torus, wedge/rectprism, csg)
//   Mechanical (wheel, caster, motor_dc, motor_bo, servo, servo_cr)
//   Electronics (arduino, esp32, battery, ultrasonic, ir_sensor, led, buzzer, button)
//
// Every part's local frame: sensors look along local +Z, motor shafts point
// along local +X, servo shafts along local +Y.

import * as THREE from 'three';
import * as PR from './printables.js';
import { getCached } from '../data/assets.js';
import { dress } from './surfaces.js';
import { libraryDefs, worksInTest } from './library/index.js';
import { MATERIALS, PRINT_MATERIALS, densityOf, materialChoices } from './library/materials.js';

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05, ...extra });
const mesh = (geo, material, pos, rot) => {
  const m = new THREE.Mesh(geo, material);
  if (pos) m.position.set(...pos);
  if (rot) m.rotation.set(...rot);
  m.castShadow = true; m.receiveShadow = true;
  return m;
};
const DENSITY = 450; // ~PLA at 35% infill, kg/m^3

export const CONTROLLERS = {
  arduino: {
    label: 'Arduino Uno',
    pins: [
      ...Array.from({ length: 14 }, (_, i) => ({ id: i, name: `D${i}`, pwm: [3, 5, 6, 9, 10, 11].includes(i), analog: false, reserved: i < 2 })),
      ...Array.from({ length: 6 }, (_, i) => ({ id: 14 + i, name: `A${i}`, pwm: false, analog: true })),
    ],
    analogAliases: { A0: 14, A1: 15, A2: 16, A3: 17, A4: 18, A5: 19 },
    ledBuiltin: 13,
    i2c: { SDA: 18, SCL: 19 }, // A4, A5
    interruptPins: [2, 3],
  },
  esp32: {
    label: 'ESP32 DevKit',
    pins: [0, 2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39]
      .map((g) => ({ id: g, name: `GPIO${g}`, pwm: g < 34, analog: [32, 33, 34, 35, 36, 39, 25, 26, 27, 12, 13, 14, 15, 2, 4, 0].includes(g), inputOnly: g >= 34 })),
    analogAliases: {},
    ledBuiltin: 2,
    i2c: { SDA: 21, SCL: 22 },
    interruptPins: null, // any pin
  },
};

// ------------------------------------------------------------------ builders
function box(p, color) { return [mesh(new THREE.BoxGeometry(p.x, p.y, p.z), mat(color))]; }

function wedgeGeometry(p) {
  const s = new THREE.Shape();
  s.moveTo(-p.z / 2, -p.y / 2); s.lineTo(p.z / 2, -p.y / 2); s.lineTo(-p.z / 2, p.y / 2); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: p.x, bevelEnabled: false });
  g.translate(0, 0, -p.x / 2);
  g.rotateY(Math.PI / 2); // extrusion along X, slope faces +Z
  return g;
}

export function primitiveGeometry(type, p) {
  switch (type) {
    case 'box': return new THREE.BoxGeometry(p.x, p.y, p.z);
    case 'sphere': return new THREE.SphereGeometry(p.r, 32, 18);
    case 'cylinder': return new THREE.CylinderGeometry(p.r, p.r, p.h, 40);
    case 'cone': return new THREE.ConeGeometry(p.r, p.h, 40);
    case 'torus': return new THREE.TorusGeometry(p.R, p.r, 16, 48).rotateX(Math.PI / 2);
    case 'wedge': return wedgeGeometry(p);
    case 'tube': {
      const shape = new THREE.Shape(); shape.absarc(0, 0, p.r, 0, Math.PI * 2);
      const hole = new THREE.Path(); hole.absarc(0, 0, Math.max(0.001, p.r - p.t), 0, Math.PI * 2, true);
      shape.holes.push(hole);
      return new THREE.ExtrudeGeometry(shape, { depth: p.h, bevelEnabled: false, curveSegments: 40 }).translate(0, 0, -p.h / 2).rotateX(Math.PI / 2);
    }
    default: return null;
  }
}

function wheel(p, color) {
  const g = [];
  const tire = mesh(new THREE.CylinderGeometry(p.r, p.r, p.w, 40), mat('#1f2430', { roughness: 0.9 }), null, [0, 0, Math.PI / 2]);
  const hub = mesh(new THREE.CylinderGeometry(p.r * 0.62, p.r * 0.62, p.w * 1.06, 32), mat(color), null, [0, 0, Math.PI / 2]);
  g.push(tire, hub);
  for (let i = 0; i < 3; i++) { // spokes so rotation is visible
    const s = mesh(new THREE.BoxGeometry(p.w * 1.1, p.r * 1.1, p.r * 0.12), mat('#e2e8f0'));
    s.rotation.x = (i * Math.PI) / 3;
    g.push(s);
  }
  return g;
}

function motorBO(p, color) {
  const g = [mesh(new THREE.BoxGeometry(0.064, 0.022, 0.019), mat(color))];
  g.push(mesh(new THREE.CylinderGeometry(0.0095, 0.0095, 0.02, 24), mat('#c0c6d0', { metalness: 0.6 }), [-0.03, 0, 0], [0, 0, Math.PI / 2]));
  g.push(mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.01, 12), mat('#f8fafc'), [0.037, 0, 0], [0, 0, Math.PI / 2]));
  return g;
}
function motorDC(p, color) {
  return [
    mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 28), mat(color, { metalness: 0.7, roughness: 0.3 }), null, [0, 0, Math.PI / 2]),
    mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 0.012, 10), mat('#e2e8f0', { metalness: 0.8 }), [0.021, 0, 0], [0, 0, Math.PI / 2]),
  ];
}
function servo(p, color) {
  const s = p.s || 1; // 1 = SG90 size; MG996R is about 1.77x
  return [
    mesh(new THREE.BoxGeometry(0.023 * s, 0.022 * s, 0.0122 * s), mat(color)),
    mesh(new THREE.BoxGeometry(0.032 * s, 0.0025 * s, 0.0122 * s), mat(color), [0, 0.006 * s, 0]),
    mesh(new THREE.CylinderGeometry(0.006 * s, 0.006 * s, 0.004 * s, 20), mat(color), [0.006 * s, 0.013 * s, 0]),
    mesh(new THREE.CylinderGeometry(0.0022 * s, 0.0022 * s, 0.004 * s, 12), mat('#f8fafc'), [0.006 * s, 0.0165 * s, 0]),
  ];
}
// 28BYJ-48: can lying on its side, shaft along +X, 8 mm off-centre (like the real one).
function stepper(p, color) {
  return [
    mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.019, 32), mat(color, { metalness: 0.6, roughness: 0.35 }), null, [0, 0, Math.PI / 2]),
    mesh(new THREE.BoxGeometry(0.001, 0.007, 0.042), mat(color, { metalness: 0.6 }), [0.0095, 0, 0]), // mounting ears
    mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.002, 20), mat('#94a3b8', { metalness: 0.6 }), [0.0105, 0.008, 0], [0, 0, Math.PI / 2]),
    mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.009, 14), mat('#e2e8f0', { metalness: 0.8 }), [0.014, 0.008, 0], [0, 0, Math.PI / 2]),
    mesh(new THREE.BoxGeometry(0.016, 0.006, 0.017), mat('#2563eb'), [-0.001, -0.016, 0]), // wire cover
  ];
}
// JGA25-370-style gear motor with a Hall encoder board on the back; shaft along +X.
function encoderMotor(p, color) {
  return [
    mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.021, 28), mat('#d4d4d8', { metalness: 0.7, roughness: 0.3 }), [0.0105, 0, 0], [0, 0, Math.PI / 2]), // gearbox
    mesh(new THREE.CylinderGeometry(0.0122, 0.0122, 0.03, 28), mat(color, { metalness: 0.6, roughness: 0.35 }), [-0.015, 0, 0], [0, 0, Math.PI / 2]), // motor can
    mesh(new THREE.BoxGeometry(0.0016, 0.026, 0.026), mat('#065f46'), [-0.031, 0, 0]), // encoder PCB
    mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.003, 20), mat('#111827'), [-0.0335, 0, 0], [0, 0, Math.PI / 2]), // magnet disc
    mesh(new THREE.BoxGeometry(0.003, 0.004, 0.012), mat('#f8fafc'), [-0.031, -0.013, 0]), // connector
    mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.012, 14), mat('#e2e8f0', { metalness: 0.8 }), [0.027, 0, 0], [0, 0, Math.PI / 2]), // shaft
  ];
}
// 0.96" SSD1306 module: blue PCB, glass panel facing +Y. The panel mesh is named
// 'screen' so the simulator can paint the framebuffer onto it.
function oledModule(p, color) {
  const screen = mesh(new THREE.PlaneGeometry(0.0216, 0.0108), new THREE.MeshBasicMaterial({ color: '#05080f' }), [0, 0.00195, 0.0015], [-Math.PI / 2, 0, 0]);
  screen.name = 'screen';
  return [
    mesh(new THREE.BoxGeometry(0.027, 0.0016, 0.028), mat(color)),
    mesh(new THREE.BoxGeometry(0.026, 0.0012, 0.0145), mat('#0b0f19', { roughness: 0.2 }), [0, 0.0012, 0.0015]),
    screen,
    ...[-0.00381, -0.00127, 0.00127, 0.00381].map((x) => mesh(new THREE.CylinderGeometry(0.0005, 0.0005, 0.006, 6), mat('#e5e7eb', { metalness: 0.8 }), [x, 0.003, -0.0115])),
  ];
}
// Rotary potentiometer with a knob; the knob group is named 'knob' so it can turn in the simulator.
function potentiometer(p, color) {
  const knob = new THREE.Group(); knob.name = 'knob';
  knob.add(mesh(new THREE.CylinderGeometry(0.006, 0.0065, 0.008, 24), mat(color), [0, 0.004, 0]));
  knob.add(mesh(new THREE.BoxGeometry(0.0012, 0.0012, 0.005), mat('#f8fafc'), [0, 0.0083, 0.0025]));
  knob.position.y = 0.006;
  return [
    mesh(new THREE.BoxGeometry(0.016, 0.006, 0.016), mat('#1f2937')),
    mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.004, 16), mat('#94a3b8', { metalness: 0.7 }), [0, 0.005, 0]),
    knob,
  ];
}

// GY-521 (MPU6050) breakout: chip axes printed as X right, Y forward (+Z), Z up.
function imuModule(p, color) {
  const arrow = (dir, c) => {
    const g = new THREE.Group();
    g.add(mesh(new THREE.BoxGeometry(0.0006, 0.0003, 0.006), mat(c), [0, 0, 0.003]));
    g.add(mesh(new THREE.ConeGeometry(0.001, 0.002, 8), mat(c), [0, 0, 0.0065], [Math.PI / 2, 0, 0]));
    g.position.set(0.006, 0.001, -0.004);
    g.rotation.y = dir;
    return g;
  };
  return [
    mesh(new THREE.BoxGeometry(0.021, 0.0016, 0.016), mat(color)),
    mesh(new THREE.BoxGeometry(0.004, 0.0009, 0.004), mat('#111827'), [-0.002, 0.0012, 0.001]),
    ...[-0.0089, -0.0064, -0.0038, -0.0013, 0.0013, 0.0038, 0.0064, 0.0089].map((x) => mesh(new THREE.CylinderGeometry(0.0004, 0.0004, 0.005, 6), mat('#e5e7eb', { metalness: 0.8 }), [x, 0.0025, -0.0068])),
    arrow(0, '#22c55e'), arrow(-Math.PI / 2, '#ef4444'), // Y (forward), X (right)
  ];
}
// WS2812 strip, 60 LEDs/m, LEDs along +X; each LED mesh is named px<i>.
function neopixelStrip(p, color) {
  const n = Math.max(1, Math.round(p.count)), pitch = 1 / 60, len = n * pitch;
  const out = [mesh(new THREE.BoxGeometry(len, 0.0012, 0.01), mat(color))];
  for (let i = 0; i < n; i++) {
    const m = mesh(new THREE.BoxGeometry(0.005, 0.0016, 0.005), mat('#f8fafc', { roughness: 0.3, emissive: '#000000' }), [-len / 2 + pitch * (i + 0.5), 0.0014, 0]);
    m.name = `px${i}`;
    out.push(m);
  }
  return out;
}

// Gripper jaw geometry (shared with physics.js): fingers stick out along +Z and slide along X.
export const JAW = { t: 0.004, h: 0.016, len: 0.032, z: 0.026 };
export const GRIPPER_BASE = [0.044, 0.016, 0.02];
export const jawX = (gap) => gap / 2 + JAW.t / 2; // finger centre for a given inner gap
function gripper(p, color) {
  const g = [
    mesh(new THREE.BoxGeometry(...GRIPPER_BASE), mat(color)),
    mesh(new THREE.BoxGeometry(0.023, 0.012, 0.012), mat('#3b82f6'), [0, 0.014, -0.002]), // micro servo
    mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.003, 14), mat('#f8fafc'), [0, 0.0095, 0.006]),
  ];
  for (const [name, s] of [['jawL', 1], ['jawR', -1]]) {
    const jaw = new THREE.Group(); jaw.name = name;
    jaw.add(mesh(new THREE.BoxGeometry(JAW.t, JAW.h, JAW.len), mat('#cbd5e1', { metalness: 0.5, roughness: 0.4 }), [0, 0, JAW.z]));
    jaw.add(mesh(new THREE.BoxGeometry(0.0012, JAW.h * 0.75, JAW.len * 0.6), mat('#1f2937', { roughness: 0.9 }), [-s * (JAW.t / 2 + 0.0006), 0, JAW.z + 0.005])); // rubber pad
    jaw.position.x = s * jawX(p.open);
    g.push(jaw);
  }
  return g;
}

function board(w, d, color, extras) {
  const g = [mesh(new THREE.BoxGeometry(w, 0.0016, d), mat(color, { roughness: 0.4 }))];
  for (const [geo, c, pos] of extras) g.push(mesh(geo, mat(c, { roughness: 0.5, metalness: c === '#cbd5e1' ? 0.7 : 0.1 }), pos));
  return g;
}

const SHAPE_PARAMS = {
  box: [['x', 'Width'], ['y', 'Height'], ['z', 'Depth']],
  sphere: [['r', 'Radius']],
  cylinder: [['r', 'Radius'], ['h', 'Height']],
  cone: [['r', 'Radius'], ['h', 'Height']],
  torus: [['R', 'Ring R'], ['r', 'Tube r']],
  wedge: [['x', 'Width'], ['y', 'Height'], ['z', 'Depth']],
  tube: [['r', 'Radius'], ['t', 'Wall'], ['h', 'Height']],
};

const UNIT_M = { mm: 0.001, cm: 0.01, in: 0.0254, m: 1 };
export const customScale = (p) => (UNIT_M[p.unit] ?? 0.001) * (p.scale || 1);
// Fresh, scaled copy of an imported mesh (callers may mutate it).
function customGeometry(p) {
  const c = getCached(p.asset);
  if (!c) return null;
  const s = customScale(p);
  const g = c.geometry.clone();
  g.userData = {}; // the clone is ours to dispose
  return g.scale(s, s, s);
}

// Material choice for 3D-printed shapes and parts (sets colour and mass)
const PRINT_MATERIAL = ['material', 'Material', 'choice', materialChoices(PRINT_MATERIALS)];
const volCache = new Map();
function printable(type, label, icon, color, gen, params, paramSchema) {
  return {
    type, label, icon, category: 'print', csgable: true, printable: true, color, params, paramSchema: [...(paramSchema || []), PRINT_MATERIAL],
    geometry: (p) => gen(p),
    build: (o) => [mesh(gen(o.params), mat(o.color))],
    collider: 'hull',
    volume: (p) => {
      const k = type + JSON.stringify(p);
      if (!volCache.has(k)) volCache.set(k, PR.geoVolume(gen(p)));
      return volCache.get(k);
    },
  };
}

function shapeDef(type, label, icon, params, color) {
  return {
    type, label, icon, category: 'shapes', csgable: true, color, params,
    paramSchema: [...SHAPE_PARAMS[type], PRINT_MATERIAL],
    geometry: (p) => primitiveGeometry(type, p),
    build: (o) => [mesh(primitiveGeometry(type, o.params), mat(o.color))],
    collider: type === 'box' ? 'box' : type === 'sphere' ? 'ball' : type === 'cylinder' ? 'cylinder' : type === 'cone' ? 'cone' : 'hull',
    volume: (p) => ({ box: p.x * p.y * p.z, sphere: (4 / 3) * Math.PI * p.r ** 3, cylinder: Math.PI * p.r ** 2 * p.h,
      cone: (Math.PI * p.r ** 2 * p.h) / 3, torus: 2 * Math.PI ** 2 * p.R * p.r ** 2, wedge: (p.x * p.y * p.z) / 2,
      tube: Math.PI * (p.r ** 2 - Math.max(0, p.r - p.t) ** 2) * p.h })[type],
  };
}

export const CATALOG = {
  box: shapeDef('box', 'Box', 'box', { x: 0.06, y: 0.06, z: 0.06 }, '#38bdf8'),
  sphere: shapeDef('sphere', 'Sphere', 'sphere', { r: 0.03 }, '#f472b6'),
  cylinder: shapeDef('cylinder', 'Cylinder', 'cylinder', { r: 0.03, h: 0.06 }, '#a78bfa'),
  cone: shapeDef('cone', 'Cone', 'cone', { r: 0.03, h: 0.06 }, '#fbbf24'),
  torus: shapeDef('torus', 'Torus', 'torus', { R: 0.03, r: 0.01 }, '#34d399'),
  wedge: shapeDef('wedge', 'Wedge', 'wedge', { x: 0.08, y: 0.04, z: 0.08 }, '#fb923c'),
  tube: shapeDef('tube', 'Tube', 'tube', { r: 0.03, t: 0.005, h: 0.06 }, '#94a3b8'),
  plate: {
    ...shapeDef('box', 'Chassis plate', 'plate', { x: 0.16, y: 0.006, z: 0.12 }, '#e2e8f0'),
    type: 'plate', category: 'mechanical', build: (o) => box(o.params, o.color),
  },
  csg: { type: 'csg', label: 'Combined shape', icon: 'combine', category: null, csgable: true, collider: 'hull', build: null },

  // ---- 3D-printable parametric parts (Print tab). Exported STL is in mm.
  gear: printable('gear', 'Spur gear', 'gear', '#f59e0b', PR.gear, { teeth: 20, module: 0.0015, h: 0.006, bore: 0.0025 },
    [['teeth', 'Teeth', 'count'], ['module', 'Module', 'mm'], ['h', 'Thickness', 'mm'], ['bore', 'Bore r', 'mm']]),
  bracket: printable('bracket', 'L-bracket', 'bracket', '#60a5fa', PR.bracket, { a: 0.03, b: 0.03, w: 0.02, t: 0.003, hole: 0.0016 },
    [['a', 'Leg A', 'mm'], ['b', 'Leg B', 'mm'], ['w', 'Width', 'mm'], ['t', 'Wall', 'mm'], ['hole', 'Hole r', 'mm']]),
  motor_mount: printable('motor_mount', 'Motor mount', 'mount', '#34d399', PR.motorMount, { t: 0.003, hole: 0.0016 },
    [['t', 'Wall', 'mm'], ['hole', 'Screw r', 'mm']]),
  servo_horn: printable('servo_horn', 'Servo arm', 'horn', '#f472b6', PR.servoHorn, { len: 0.03, t: 0.003 },
    [['len', 'Length', 'mm'], ['t', 'Thickness', 'mm']]),
  standoff: printable('standoff', 'Hex standoff', 'standoff', '#cbd5e1', PR.standoff, { r: 0.003, h: 0.015, bore: 0.0013 },
    [['r', 'Hex r', 'mm'], ['h', 'Height', 'mm'], ['bore', 'Bore r', 'mm']]),
  pulley: printable('pulley', 'Pulley', 'pulley', '#a78bfa', PR.pulley, { r: 0.012, h: 0.008, bore: 0.0025 },
    [['r', 'Radius', 'mm'], ['h', 'Height', 'mm'], ['bore', 'Bore r', 'mm']]),
  hole_plate: printable('hole_plate', 'Hole plate', 'holeplate', '#e2e8f0', PR.holePlate, { x: 0.12, z: 0.08, t: 0.003, pitch: 0.01, hole: 0.0016 },
    [['x', 'Width', 'mm'], ['z', 'Depth', 'mm'], ['t', 'Thickness', 'mm'], ['pitch', 'Hole pitch', 'mm'], ['hole', 'Hole r', 'mm']]),

  // ---- user-imported mesh (STL / 3MF / OBJ / PLY / GLB). params.asset -> IndexedDB.
  custom: {
    type: 'custom', label: 'Imported part', icon: 'mesh', category: null, color: '#a3e635', csgable: true, collider: 'hull',
    params: { asset: null, unit: 'mm', scale: 1 },
    paramSchema: [['scale', 'Scale', 'pct']],
    props: [['collider', 'Collision', 'select', [['hull', 'Convex hull'], ['box', 'Bounding box']]], ['friction', 'Grip', 'number']],
    geometry: (p) => customGeometry(p),
    build: (o) => {
      const geo = customGeometry(o.params);
      if (geo) return [mesh(geo, mat(o.color))];
      // asset missing on this device: show a red placeholder
      return [mesh(new THREE.BoxGeometry(0.03, 0.03, 0.03), mat('#ef4444', { wireframe: true }))];
    },
    volume: (p) => { const c = getCached(p.asset); return c ? c.meta.volume * customScale(p) ** 3 : 0.00001; },
  },

  wheel: {
    type: 'wheel', label: 'Wheel', icon: 'wheel', category: 'mechanical', color: '#f97316',
    params: { r: 0.033, w: 0.026 }, paramSchema: [['r', 'Radius'], ['w', 'Width']],
    build: (o) => wheel(o.params, o.color), collider: 'wheel', mass: 0.03, friction: 1.4, attachable: true,
  },
  caster: {
    type: 'caster', label: 'Ball caster', icon: 'caster', category: 'mechanical', color: '#cbd5e1',
    params: { r: 0.01 }, paramSchema: [['r', 'Ball r']],
    build: (o) => [mesh(new THREE.SphereGeometry(o.params.r, 20, 12), mat(o.color, { metalness: 0.8, roughness: 0.2 })),
      mesh(new THREE.CylinderGeometry(o.params.r * 1.2, o.params.r * 1.2, o.params.r, 20), mat('#334155'), [0, o.params.r * 0.7, 0])],
    collider: 'ball', mass: 0.01, friction: 0.0,
  },
  motor_bo: {
    type: 'motor_bo', label: 'Gear motor', icon: 'motor', category: 'mechanical', color: '#facc15',
    params: {}, build: (o) => motorBO(o.params, o.color), collider: 'box', mass: 0.03,
    motor: { kind: 'dc', maxSpeed: 20, torque: 0.12, mount: [0.042, 0, 0], axis: [1, 0, 0] },
    pins: [{ name: 'IN1', role: 'pwm' }, { name: 'IN2', role: 'pwm' }],
    props: [['invert', 'Reverse', 'bool']],
  },
  motor_dc: {
    type: 'motor_dc', label: 'DC motor', icon: 'motor', category: 'mechanical', color: '#cbd5e1',
    params: {}, build: (o) => motorDC(o.params, o.color), collider: 'box', mass: 0.02,
    motor: { kind: 'dc', maxSpeed: 60, torque: 0.03, mount: [0.027, 0, 0], axis: [1, 0, 0] },
    pins: [{ name: 'IN1', role: 'pwm' }, { name: 'IN2', role: 'pwm' }],
    props: [['invert', 'Reverse', 'bool']],
  },
  servo: {
    type: 'servo', label: 'Servo 180°', icon: 'servo', category: 'mechanical', color: '#3b82f6',
    params: {}, build: (o) => servo(o.params, o.color), collider: 'box', mass: 0.009,
    motor: { kind: 'servo', torque: 0.18, mount: [0.006, 0.0185, 0], axis: [0, 1, 0] },
    pins: [{ name: 'SIG', role: 'pwm' }],
  },
  servo_sg90: {
    type: 'servo_sg90', label: 'SG90 micro servo', icon: 'servo', category: 'mechanical', color: '#2563eb', tags: ['9g servo', 'micro servo', 'tower pro'],
    tip: 'Tiny 9 g servo, 0–180°, about 1.8 kg·cm. Signal (orange) on a pin, Servo library: s.attach(pin); s.write(angle). Fine for light flaps and sensor turrets.',
    params: {}, build: (o) => servo(o.params, o.color), collider: 'box', mass: 0.009,
    motor: { kind: 'servo', torque: 0.18, mount: [0.006, 0.0185, 0], axis: [0, 1, 0] },
    pins: [{ name: 'SIG', role: 'pwm' }],
  },
  servo_mg996r: {
    type: 'servo_mg996r', label: 'MG996R metal-gear servo', icon: 'servo', category: 'mechanical', color: '#18181b', tags: ['mg996r', 'mg995', 'standard servo', 'high torque servo', 'robot arm servo'],
    tip: 'Standard-size servo with metal gears, 0–180°, about 10 kg·cm: strong enough for robot-arm joints. Same Servo library code as the SG90. Power it from its own 5–6 V supply on a real robot.',
    params: { s: 1.77 }, build: (o) => servo(o.params, o.color), collider: 'box', mass: 0.055,
    motor: { kind: 'servo', torque: 1.0, mount: [0.006 * 1.77, 0.0185 * 1.77, 0], axis: [0, 1, 0] },
    pins: [{ name: 'SIG', role: 'pwm' }],
  },
  stepper: {
    type: 'stepper', label: 'Stepper motor', icon: 'stepper', category: 'mechanical', color: '#cbd5e1',
    tip: '28BYJ-48 with ULN2003 driver: 2048 steps per turn. Use the Stepper library with pins in the order IN1, IN3, IN2, IN4.',
    params: {}, build: (o) => stepper(o.params, o.color), collider: 'box', mass: 0.035,
    // 4096 half-steps per output turn; torque ~ pull-in torque at 5 V, maxSpeed ~ 18 rpm
    motor: { kind: 'stepper', halfSteps: 4096, maxSpeed: 1.9, torque: 0.034, mount: [0.0185, 0.008, 0], axis: [1, 0, 0] },
    pins: [{ name: 'IN1', role: 'out' }, { name: 'IN2', role: 'out' }, { name: 'IN3', role: 'out' }, { name: 'IN4', role: 'out' }],
    props: [['invert', 'Reverse', 'bool']],
  },
  motor_enc: {
    type: 'motor_enc', label: 'Encoder motor', icon: 'motor', category: 'mechanical', color: '#9ca3af',
    tip: 'Gear motor (~250 rpm) with a quadrature Hall encoder: 360 pulses per output turn on A and on B. Put A on an interrupt pin (D2/D3 on the Uno) and count with attachInterrupt.',
    params: {}, build: (o) => encoderMotor(o.params, o.color), collider: 'box', mass: 0.09,
    motor: { kind: 'dc', maxSpeed: 26, torque: 0.12, mount: [0.033, 0, 0], axis: [1, 0, 0] },
    encoder: { ppr: 360 },
    pins: [{ name: 'IN1', role: 'pwm' }, { name: 'IN2', role: 'pwm' }, { name: 'A', role: 'int' }, { name: 'B', role: 'int' }],
    props: [['invert', 'Reverse', 'bool']],
  },
  gripper: {
    type: 'gripper', label: 'Gripper', icon: 'gripper', category: 'mechanical', color: '#475569',
    tip: 'Servo claw. Servo angle 0 = fully open, 180 = closed. Fingers point forward (+Z).',
    params: { open: 0.04 }, paramSchema: [['open', 'Max opening', 'mm']],
    build: (o) => gripper(o.params, o.color), collider: 'box', colliderBox: { size: GRIPPER_BASE, center: [0, 0, 0] },
    mass: 0.024, gripper: { stiffness: 15 }, // N/m per finger; ~0.15 N grip on a part 1 cm narrower than closed-fully
    pins: [{ name: 'SIG', role: 'pwm' }],
  },
  servo_cr: {
    type: 'servo_cr', label: 'Servo 360°', icon: 'servo', category: 'mechanical', color: '#8b5cf6',
    params: {}, build: (o) => servo(o.params, o.color), collider: 'box', mass: 0.009,
    motor: { kind: 'servo_cr', maxSpeed: 12, torque: 0.15, mount: [0.006, 0.0185, 0], axis: [0, 1, 0] },
    pins: [{ name: 'SIG', role: 'pwm' }],
  },

  arduino: {
    type: 'arduino', label: 'Arduino Uno', icon: 'board', category: 'electronics', color: '#0e7490', controller: 'arduino',
    params: {}, collider: 'box', mass: 0.025,
    build: (o) => board(0.0686, 0.0534, o.color, [
      [new THREE.BoxGeometry(0.036, 0.008, 0.0025), '#111827', [0.012, 0.0048, -0.024]],
      [new THREE.BoxGeometry(0.03, 0.008, 0.0025), '#111827', [0.015, 0.0048, 0.024]],
      [new THREE.BoxGeometry(0.016, 0.011, 0.012), '#cbd5e1', [-0.03, 0.0063, -0.012]],
      [new THREE.BoxGeometry(0.035, 0.004, 0.009), '#111827', [0.01, 0.0028, 0.008]],
    ]),
  },
  esp32: {
    type: 'esp32', label: 'ESP32', icon: 'board', category: 'electronics', color: '#111827', controller: 'esp32',
    params: {}, collider: 'box', mass: 0.01,
    build: (o) => board(0.051, 0.028, o.color, [
      [new THREE.BoxGeometry(0.018, 0.003, 0.016), '#cbd5e1', [0.012, 0.0023, 0]],
      [new THREE.BoxGeometry(0.044, 0.008, 0.0025), '#020617', [0, -0.0048, 0.0125]],
      [new THREE.BoxGeometry(0.044, 0.008, 0.0025), '#020617', [0, -0.0048, -0.0125]],
    ]),
  },
  battery: {
    type: 'battery', label: 'Battery pack', icon: 'battery', category: 'electronics', color: '#111827',
    params: {}, collider: 'box', mass: 0.06,
    build: (o) => [mesh(new THREE.BoxGeometry(0.058, 0.016, 0.031), mat(o.color)),
      mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.05, 18), mat('#dc2626'), [0, 0.006, 0.0075], [0, 0, Math.PI / 2]),
      mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.05, 18), mat('#dc2626'), [0, 0.006, -0.0075], [0, 0, Math.PI / 2])],
  },
  ultrasonic: {
    type: 'ultrasonic', label: 'Ultrasonic', icon: 'ultrasonic', category: 'electronics', color: '#2563eb',
    params: {}, collider: 'box', mass: 0.008, sensor: 'ultrasonic',
    build: (o) => [mesh(new THREE.BoxGeometry(0.045, 0.02, 0.0016), mat(o.color)),
      mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 24), mat('#cbd5e1', { metalness: 0.6 }), [-0.013, 0, 0.0068], [Math.PI / 2, 0, 0]),
      mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 24), mat('#cbd5e1', { metalness: 0.6 }), [0.013, 0, 0.0068], [Math.PI / 2, 0, 0])],
    pins: [{ name: 'TRIG', role: 'out' }, { name: 'ECHO', role: 'in' }],
  },
  ir_sensor: {
    type: 'ir_sensor', label: 'IR line sensor', icon: 'sensor', category: 'electronics', color: '#16a34a',
    params: {}, collider: 'box', mass: 0.003, sensor: 'ir',
    build: (o) => [mesh(new THREE.BoxGeometry(0.014, 0.0016, 0.03), mat(o.color)),
      mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.006, 12), mat('#1e293b'), [-0.003, -0.0035, 0.01]),
      mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.006, 12), mat('#e0f2fe'), [0.003, -0.0035, 0.01])],
    pins: [{ name: 'OUT', role: 'in' }],
  },
  led: {
    type: 'led', label: 'LED', icon: 'led', category: 'electronics', color: '#ef4444',
    params: {}, collider: 'box', mass: 0.001,
    build: (o) => [mesh(new THREE.CylinderGeometry(0.0025, 0.0028, 0.005, 16), mat(o.color, { transparent: true, opacity: 0.85 }), [0, 0.0025, 0]),
      mesh(new THREE.SphereGeometry(0.0025, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(o.color, { transparent: true, opacity: 0.85 }), [0, 0.005, 0])],
    pins: [{ name: 'SIG', role: 'pwm' }],
  },
  buzzer: {
    type: 'buzzer', label: 'Buzzer', icon: 'buzzer', category: 'electronics', color: '#111827',
    params: {}, collider: 'box', mass: 0.002,
    build: (o) => [mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.0095, 24), mat(o.color)),
      mesh(new THREE.CylinderGeometry(0.001, 0.001, 0.001, 8), mat('#475569'), [0, 0.0052, 0])],
    pins: [{ name: 'SIG', role: 'out' }],
  },
  potentiometer: {
    type: 'potentiometer', label: 'Potentiometer', icon: 'knob', category: 'electronics', color: '#0f172a',
    tip: '10 kΩ knob. analogRead gives 0–1023 on the Uno (0–4095 on ESP32). Turn it with the slider in the Test panel.',
    params: {}, collider: 'box', mass: 0.004, build: (o) => potentiometer(o.params, o.color),
    pins: [{ name: 'SIG', role: 'analog' }],
    props: [['start', 'Start position (%)', 'number', 50]],
  },
  oled: {
    type: 'oled', label: 'OLED 128×64', icon: 'screen', category: 'electronics', color: '#1d4ed8',
    tip: 'SSD1306 I2C display. Use Adafruit_SSD1306: display.begin(SSD1306_SWITCHCAPVCC, 0x3C), draw, then display.display(). SDA/SCL go to A4/A5 on the Uno (21/22 on ESP32).',
    params: {}, collider: 'box', mass: 0.004, build: (o) => oledModule(o.params, o.color),
    pins: [{ name: 'SDA', role: 'sda' }, { name: 'SCL', role: 'scl' }],
  },
  imu: {
    type: 'imu', label: 'Gyro + accel (MPU6050)', icon: 'compass', category: 'electronics', color: '#1e40af',
    tip: 'I2C at 0x68 (shares A4/A5 with an OLED). Axes: X right, Y forward, Z up. Use Adafruit_MPU6050 (getEvent) or read the registers with Wire. Gyro in rad/s, acceleration in m/s² (Z ≈ 9.8 when flat).',
    params: {}, collider: 'box', mass: 0.003, build: (o) => imuModule(o.params, o.color),
    pins: [{ name: 'SDA', role: 'sda' }, { name: 'SCL', role: 'scl' }],
  },
  neopixel: {
    type: 'neopixel', label: 'NeoPixel strip', icon: 'leds', category: 'electronics', color: '#f8fafc',
    tip: 'WS2812 RGB LEDs. Adafruit_NeoPixel strip(count, pin, NEO_GRB + NEO_KHZ800); setPixelColor, then show().',
    params: { count: 8 }, paramSchema: [['count', 'LEDs', 'count']], collider: 'box', mass: 0.006,
    build: (o) => neopixelStrip(o.params, o.color),
    pins: [{ name: 'DIN', role: 'out' }],
  },
  ir_receiver: {
    type: 'ir_receiver', label: 'IR receiver', icon: 'receiver', category: 'electronics', color: '#111827',
    tip: 'VS1838B for the remote in the Test panel (or arrow keys). NEC codes: up 0x18, down 0x52, left 0x08, right 0x5A, OK 0x1C, 1–9 0x45 0x46 0x47 0x44 0x40 0x43 0x07 0x15 0x09, 0 0x19. Use IRremote: IrReceiver.begin(pin), decode(), decodedIRData.command, resume().',
    params: {}, collider: 'box', mass: 0.002,
    build: (o) => [mesh(new THREE.BoxGeometry(0.007, 0.006, 0.0045), mat(o.color, { roughness: 0.3 })),
      mesh(new THREE.SphereGeometry(0.0022, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#1f2937', { roughness: 0.2 }), [0, 0, 0.0022], [Math.PI / 2, 0, 0]),
      ...[-0.00254, 0, 0.00254].map((x) => mesh(new THREE.CylinderGeometry(0.00035, 0.00035, 0.008, 6), mat('#e5e7eb', { metalness: 0.8 }), [x, -0.007, 0]))],
    pins: [{ name: 'OUT', role: 'in' }],
  },
  button: {
    type: 'button', label: 'Push button', icon: 'button', category: 'electronics', color: '#ef4444',
    params: {}, collider: 'box', mass: 0.001, input: 'button',
    build: (o) => [mesh(new THREE.BoxGeometry(0.012, 0.0035, 0.012), mat('#1f2937')),
      mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.004, 16), mat(o.color), [0, 0.0035, 0])],
    pins: [{ name: 'SIG', role: 'in' }],
  },
};

// The parts library (js/editor/library): hundreds of looks-and-weight parts, merged in as
// ordinary definitions. Built-in mechanical and electronics parts make up each tab's Popular group.
for (const d of Object.values(CATALOG)) if (d.category === 'mechanical' || d.category === 'electronics') d.group = 'popular';
for (const [type, d] of Object.entries(libraryDefs())) {
  if (CATALOG[type]) throw new Error(`library part "${type}" clashes with a built-in part`);
  CATALOG[type] = d;
}
export { worksInTest };
// Is a part listed in this group? Popular also lists every library part that works in Test (it stays in its own group too).
export const inGroup = (d, group) => d.group === group || (group === 'popular' && d.library && worksInTest(d));

// Set a size/material style choice on a part: the value, its params patch, and (materials) colour.
// A saved part whose choice values are missing or no longer offered (renamed, removed,
// hand-edited) gets the part's default for that choice, with its patch. Returns o.
export function sanitizeChoices(o) {
  const d = CATALOG[o?.type];
  if (!d?.paramSchema) return o;
  const fresh = newObject(o.type).params;
  for (const [key, , kind, list] of d.paramSchema) {
    if (kind !== 'choice' || !Array.isArray(list)) continue;
    if (list.some((c) => String(c[0]) === String(o.params?.[key]))) continue;
    const c = list.find((x) => String(x[0]) === String(fresh[key])) || list[0];
    o.params = { ...o.params, [key]: c[0], ...(c[2] || {}) };
  }
  return o;
}

export function applyChoice(o, key, value) {
  const row = (CATALOG[o.type]?.paramSchema || []).find((r) => r[0] === key && r[2] === 'choice');
  const c = row?.[3].find((x) => String(x[0]) === String(value));
  if (!c) return false;
  o.params = { ...o.params, [key]: c[0], ...(c[2] || {}) };
  if (key === 'material' && MATERIALS[c[0]]) o.color = MATERIALS[c[0]].color;
  return true;
}

export const CATEGORIES = [
  { id: 'shapes', label: 'Shapes' },
  { id: 'mechanical', label: 'Mechanical' },
  { id: 'electronics', label: 'Electronics' },
  { id: 'print', label: '3D print' },
];

export function def(type) { return CATALOG[type]; }

let counter = 0;
// A part's motor, with mount and axis worked out for its size (library motors depend on their params)
export function motorOf(o) {
  const d = CATALOG[o?.type];
  return d?.motorOf ? d.motorOf(o.params || d.params || {}) : d?.motor;
}
export const isWheel = (o) => CATALOG[o?.type]?.collider === 'wheel';
// Wheel radius and width in metres (built-in wheels store metres, library wheels millimetres)
export function wheelDims(o) {
  const d = CATALOG[o.type], p = o.params || {};
  return d.library ? { r: (p.d || 60) / 2000, w: (p.w || 25) / 1000 } : { r: p.r, w: p.w };
}

export function newObject(type, overrides = {}) {
  const d = CATALOG[type];
  return {
    id: overrides.id || `${type}_${Date.now().toString(36)}${(counter++).toString(36)}`,
    type,
    name: overrides.name || d.label,
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    color: d.color,
    params: structuredClone(d.params || {}),
    mass: null, // null = automatic
    fixed: false,
    props: {},
    ...overrides,
  };
}

export function massOf(o) {
  if (o.mass != null && o.mass > 0) return o.mass;
  const d = CATALOG[o.type];
  if (d.mass) return typeof d.mass === 'function' ? d.mass(o.params || {}) : d.mass;
  if (d.volume) {
    const rho = d.density ? d.density(o.params) : o.params?.material ? densityOf(o.params.material, true) : DENSITY;
    const m = d.volume(o.params) * rho;
    return Number.isFinite(m) ? Math.max(d.library ? 0.00005 : 0.002, m) : (d.library ? 0.00005 : 0.002);
  }
  if (o.type === 'csg') return Math.max(0.002, (o.children || []).reduce((s, c) => s + massOf(c), 0) * (o.op === 'union' ? 1 : 0.6));
  return 0.01;
}

// Build the three.js object for a part (csg handled in csg.js and injected).
// What a part's main body is made of, for its surface: its Material choice, the library part's
// fixed material, or PLA for shapes and printed parts (null: judge each mesh by how it was drawn).
const bodyMaterial = (o, d) => o.params?.material || d?.baseMaterial || (d?.controller ? 'pcb' : null) || (d?.category === 'shapes' || d?.printable || o.type === 'csg' ? 'pla' : null);

export function buildObject(o, csgBuild) {
  const g = new THREE.Group();
  const d = CATALOG[o.type];
  const parts = o.type === 'csg' ? [csgBuild(o)] : d.build(o);
  for (const p of parts) g.add(p);
  dress(g, o.color, bodyMaterial(o, d));
  g.userData.id = o.id;
  applyTransform(g, o);
  return g;
}

export function applyTransform(g, o) {
  g.position.set(o.position.x, o.position.y, o.position.z);
  g.rotation.set(THREE.MathUtils.degToRad(o.rotation.x), THREE.MathUtils.degToRad(o.rotation.y), THREE.MathUtils.degToRad(o.rotation.z), 'XYZ');
}
