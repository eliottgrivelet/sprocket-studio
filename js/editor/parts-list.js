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
  const d = CATALOG[o.type];
  if (d?.library) return d.detail?.(o.params) || '';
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

export function partsListText(list, ts) {
  if (!list.buy.length && !list.make.length) return 'Nothing to buy yet.';
  const lines = list.buy.map((r) => `${r.count} × ${r.label}${r.detail ? `, ${r.detail}` : ''}`);
  if (list.make.length) {
    if (lines.length) lines.push('');
    lines.push('Parts to 3D print or cut', ...list.make.map((m) => `  ${m.name}${m.dims ? `, ${m.dims}` : ''}`));
  }
  if (ts && (ts.tools.length || ts.supplies.length)) {
    lines.push('', 'Tools and supplies', ...ts.tools.map((t) => `  ${t}`), ...ts.supplies.map((s) => `  ${s}`));
  }
  return lines.join('\n');
}

// ---- Tools and supplies: not parts of the robot, but what you need to build it.
// Consumables (section 2 and 14 of the master list) and workshop tools (section 19).
export const SUPPLIES = {
  gear_grease: 'Gear grease', bearing_grease: 'Bearing grease', dry_lube: 'Dry PTFE lubricant', chain_lube: 'Chain lubricant', oiler: 'Precision oiler (light machine oil)',
  thermal_paste: 'Thermal paste', silicone_casting: 'Silicone casting rubber (two-part)',
  reusable_ties: 'Reusable cable ties', heat_shrink_adhesive: 'Adhesive-lined heat-shrink',
  electrical_tape: 'Electrical tape', wire_labels: 'Wire labels', solder_paste: 'Solder paste',
  stencil: 'Solder-paste stencil', desoldering_wick: 'Desoldering wick', chip_removal: 'Chip-removal alloy',
  ipa: 'Isopropyl alcohol (cleaner)', conformal_coating: 'Conformal coating',
  threadlocker: 'Removable threadlocker (blue)', retaining_compound: 'Retaining compound', anti_seize: 'Anti-seize',
  superglue: 'Superglue (cyanoacrylate)', epoxy: 'Two-part epoxy', structural_tape: 'Structural tape',
  foam_tape: 'Double-sided foam tape', silicone_sealant: 'Silicone sealant', jumper_wires: 'Jumper wires',
  zip_ties: 'Cable ties', heat_shrink: 'Heat-shrink tubing', solder: 'Solder (lead-free)', flux: 'Flux',
};
export const TOOLS = {
  screwdrivers: 'Small screwdriver set', side_cutters: 'Side cutters', hex_keys: 'Metric hex keys', usb_cable: 'USB cable for the board',
  wire_strippers: 'Wire strippers', soldering_iron: 'Soldering iron', printer: '3D printer (or one at a library or makerspace)', calipers: 'Calipers',
  nut_drivers: 'Nut drivers', spanners: 'Spanners (wrenches)', sockets: 'Socket set', pliers: 'Pliers',
  snap_ring_pliers: 'Snap-ring pliers', files: 'Files', deburr: 'Deburring tool', ruler: 'Steel ruler',
  square: 'Try square', micrometer: 'Micrometer', feeler_gauges: 'Feeler gauges', thread_gauge: 'Thread pitch gauge',
  dial_indicator: 'Dial indicator', protractor: 'Protractor', torque_wrench: 'Torque wrench', drill: 'Drill',
  drill_press: 'Drill press', drill_bits: 'Drill bits', step_bits: 'Step drill bits', countersink: 'Countersink bit',
  taps: 'Taps and tap wrench', dies: 'Dies and die holder', reamers: 'Reamers', saw: 'Hacksaw',
  vise: 'Bench vise', clamps: 'Clamps', centre_punch: 'Centre punch', rivet_tool: 'Rivet tool',
  rivet_nut_tool: 'Rivet-nut tool', nozzles: 'Spare printer nozzles', filament_dryer: 'Filament dryer',
  cnc_router: 'CNC router', laser_cutter: 'Laser cutter', sheet_brake: 'Sheet-metal brake', mill: 'Milling machine',
  lathe: 'Lathe', solder_tips: 'Spare soldering tips', hot_air: 'Hot-air station', ferrule_crimper: 'Ferrule crimper',
  crimper: 'Connector crimper (matched to the connector)', heat_gun: 'Heat gun', pin_extractor: 'Pin extraction tool', multimeter: 'Multimeter',
  oscilloscope: 'Oscilloscope', logic_analyzer: 'Logic analyser', electronic_load: 'Electronic load',
  battery_tester: 'Battery tester', tachometer: 'Tachometer', ir_thermometer: 'Infrared thermometer',
  spring_scale: 'Spring scale', work_mat: 'Anti-static work mat', pcb_holder: 'PCB holder', magnifier: 'Magnifier',
  alligator_leads: 'Alligator leads', banana_leads: 'Banana leads', probe_hooks: 'Probe hooks',
  shop_towels: 'Shop towels',
};
const CORE_TOOLS = ['screwdrivers', 'side_cutters'];

export function toolsFor(content) {
  const c = migrateContent(structuredClone(content || {}));
  const tools = new Set(CORE_TOOLS.map((k) => TOOLS[k])), supplies = new Set();
  for (const o of c.objects || []) {
    const d = CATALOG[o.type];
    if (!d) continue;
    for (const t of [].concat(d.needs?.(o.params) || [])) tools.add(t);
    for (const s of d.supplies || []) supplies.add(SUPPLIES[s] || s);
    if (d.controller) tools.add(TOOLS.usb_cable);
    if (d.pins?.length) { supplies.add(SUPPLIES.jumper_wires); tools.add(TOOLS.wire_strippers); }
    if (d.category === 'shapes' || d.category === 'print' || d.printable) tools.add(TOOLS.printer);
  }
  if (c.objects?.length) supplies.add(SUPPLIES.zip_ties);
  return { tools: [...tools], supplies: [...supplies] };
}
