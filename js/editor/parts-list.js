// "You'll need": what to buy and what to make to build a robot for real.
// Bought parts are counted by kind (and key size, e.g. wheel diameter); shapes,
// plates, combined shapes, 3D-print parts and imported meshes are listed with
// their own size so they can be printed or cut.
import * as THREE from 'three';
import { CATALOG, buildObject } from './catalog.js';
import { buildCsgMesh } from './csg.js';
import { migrateContent } from './migrate.js';

const ORDER = [
  ['motor_bo', 'motor_dc', 'motor_enc', 'stepper'],
  ['wheel'],
  ['caster'],
  ['servo', 'servo_cr'],
  ['ultrasonic', 'ir_sensor', 'imu', 'ir_receiver', 'potentiometer'],
  ['arduino', 'esp32'],
  ['battery'],
];
const rank = (type) => { const i = ORDER.findIndex((g) => g.includes(type)); return i < 0 ? ORDER.length : i; };
const mm = (m) => Math.round(m * 1000);

function detailOf(o) {
  if (o.type === 'wheel') return `${mm(2 * (o.params?.r ?? CATALOG.wheel.params.r))} mm`;
  return '';
}

function dimsOf(o) {
  try {
    const flat = { ...o, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 } };
    const size = new THREE.Box3().setFromObject(buildObject(flat, buildCsgMesh)).getSize(new THREE.Vector3());
    if (![size.x, size.y, size.z].every(Number.isFinite)) return '';
    return `${mm(size.x)} × ${mm(size.y)} × ${mm(size.z)} mm`;
  } catch { return ''; }
}

export function partsList(content) {
  const c = migrateContent(structuredClone(content || {}));
  const rows = new Map(), make = [];
  for (const o of c.objects || []) {
    const d = CATALOG[o.type];
    if (!d) continue;
    const bought = (d.category === 'mechanical' || d.category === 'electronics') && o.type !== 'plate';
    if (!bought) { make.push({ name: o.name || d.label, dims: dimsOf(o) }); continue; }
    const detail = detailOf(o), key = `${o.type}|${detail}`;
    const row = rows.get(key) || { key, label: d.label, count: 0, detail, type: o.type, seen: rows.size };
    row.count++;
    rows.set(key, row);
  }
  const buy = [...rows.values()]
    .sort((a, b) => rank(a.type) - rank(b.type) || a.seen - b.seen)
    .map(({ key, label, count, detail }) => ({ key, label, count, detail }));
  return { buy, make };
}

export function partsListText(list) {
  if (!list.buy.length && !list.make.length) return 'Nothing to buy yet.';
  const lines = list.buy.map((r) => `${r.count} × ${r.label}${r.detail ? `, ${r.detail}` : ''}`);
  if (list.make.length) {
    if (lines.length) lines.push('');
    lines.push('Parts to 3D print or cut', ...list.make.map((m) => `  ${m.name}${m.dims ? `, ${m.dims}` : ''}`));
  }
  return lines.join('\n');
}
