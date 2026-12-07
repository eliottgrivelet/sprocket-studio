// The parts library: data entries (one file per area) turned into ordinary CATALOG definitions.
//
// An entry: { id, label, group, kind, p, opts?, materials?, material?, printed?, color?, mass?,
//   dims?, tags?, specs?(p), detail?(p), needs?(p), supplies?, tip?, collider? }
//   kind      a BUILDERS key (builders.js); p its default params
//   opts      { key: [[value, label, paramsPatch?], ...] }: size-style choices (first is default)
//   materials ids from MATERIALS offered as a Material choice; material: the fixed/default one
//   mass      kg, when the model's volume x density would be wrong (electronics, hollow things)
//   dims      extra numeric paramSchema rows, e.g. [['x', 'Width'], ['t', 'Thickness', 'mm']]
//   specs     (p) => [[field, value], ...] for the spec sheet; detail: short size text for the
//             "Build it for real" list; needs: (p) => tool labels; supplies: SUPPLIES ids
import { BUILDERS as BASE_BUILDERS, BUILDER_ICON as BASE_ICON } from './builders.js';
import { MECH_BUILDERS, MECH_ICONS } from './builders-mech.js';
import { ELEC_BUILDERS, ELEC_ICONS } from './builders-elec.js';
import { MATERIALS, densityOf, materialChoices } from './materials.js';
import { geoVolume } from '../printables.js';
import structure from './structure.js';
import fasteners from './fasteners.js';
import shafts from './shafts.js';
import drive from './drive.js';
import linear from './linear.js';
import motors from './motors.js';
import wheels from './wheels.js';
import arms from './arms.js';
import fluids from './fluids.js';
import enclosures from './enclosures.js';
import vehicles from './vehicles.js';
import power from './power.js';
import drivers from './drivers.js';
import controllers from './controllers.js';
import sensors from './sensors.js';
import wiring from './wiring.js';
import circuit from './circuit.js';
import iface from './interface.js';

const BUILDERS = { ...BASE_BUILDERS, ...MECH_BUILDERS, ...ELEC_BUILDERS };
const BUILDER_ICON = { ...BASE_ICON, ...MECH_ICONS, ...ELEC_ICONS };
for (const k in { ...MECH_BUILDERS, ...ELEC_BUILDERS }) if ([BASE_BUILDERS, MECH_BUILDERS, ELEC_BUILDERS].filter((b) => b[k]).length > 1) throw new Error(`builder "${k}" defined twice`);

// Data files (besides index, builders, materials), for the size budget test
export const LIBRARY_FILES = ['common', 'builders-mech', 'builders-elec', 'structure', 'fasteners', 'shafts', 'drive', 'linear', 'motors', 'wheels', 'arms', 'fluids', 'enclosures', 'vehicles', 'power', 'drivers', 'controllers', 'sensors', 'wiring', 'circuit', 'interface'];
const DATA = [...structure, ...fasteners, ...shafts, ...drive, ...linear, ...motors, ...wheels, ...arms, ...fluids, ...enclosures, ...vehicles, ...power, ...drivers, ...controllers, ...sensors, ...wiring, ...circuit, ...iface];

export const LIBRARY_GROUPS = [
  { id: 'popular', label: 'Popular', category: 'mechanical' },
  { id: 'structure', label: 'Frame and structure', category: 'mechanical' },
  { id: 'fasteners', label: 'Fasteners', category: 'mechanical' },
  { id: 'shafts', label: 'Shafts and bearings', category: 'mechanical' },
  { id: 'drive', label: 'Gears, belts and chains', category: 'mechanical' },
  { id: 'linear', label: 'Linear motion', category: 'mechanical' },
  { id: 'motors', label: 'Motors and actuators', category: 'mechanical' },
  { id: 'wheels', label: 'Wheels, tracks and legs', category: 'mechanical' },
  { id: 'arms', label: 'Arms and grippers', category: 'mechanical' },
  { id: 'fluids', label: 'Air and fluids', category: 'mechanical' },
  { id: 'enclosures', label: 'Enclosures and cooling', category: 'mechanical' },
  { id: 'vehicles', label: 'Drones, boats and special robots', category: 'mechanical' },
  { id: 'popular', label: 'Popular', category: 'electronics' },
  { id: 'controllers', label: 'Controllers and computers', category: 'electronics' },
  { id: 'sensors', label: 'Sensors', category: 'electronics' },
  { id: 'drivers', label: 'Motor drivers', category: 'electronics' },
  { id: 'power', label: 'Power and batteries', category: 'electronics' },
  { id: 'wiring', label: 'Wire and connectors', category: 'electronics' },
  { id: 'circuit', label: 'Circuit parts', category: 'electronics' },
  { id: 'interface', label: 'Displays, buttons and lights', category: 'electronics' },
  { id: 'radio', label: 'Radio and networking', category: 'electronics' },
];
const categoryOf = (group) => LIBRARY_GROUPS.find((g) => g.id === group && g.id !== 'popular')?.category;

// Parts that do something in Test (not just sit there and weigh something)
export function worksInTest(d) {
  return !!(d && (d.pins?.length || d.sim?.in || d.motor || d.controller || d.sensor || d.input || d.collider === 'wheel' || d.thrust || d.type === 'caster'));
}

const CHOICE_LABEL = { lead: 'Lead', size: 'Size', length: 'Length', profile: 'Profile', kind: 'Type', material: 'Material', shape: 'Shape', teeth: 'Teeth', bore: 'Bore', seal: 'Seal', form: 'Form', bores: 'Bores', ratio: 'Ratio', voltage: 'Voltage', cells: 'Cells', hand: 'Hand', travel: 'Travel', stroke: 'Stroke', rpm: 'Speed' };
const volCache = new Map();
function volumeOf(kind, p) {
  const k = kind + JSON.stringify(p);
  if (!volCache.has(k)) {
    let v = 0;
    for (const m of BUILDERS[kind](p, '#888')) { m.traverse?.((x) => { if (x.isMesh) { v += geoVolume(x.geometry); if (!x.geometry.userData.shared) x.geometry.dispose(); x.material.dispose(); } }); }
    volCache.set(k, v);
  }
  return volCache.get(k);
}

function toDef(e) {
  if (!BUILDERS[e.kind]) throw new Error(`library part ${e.id}: no builder "${e.kind}"`);
  const params = { ...(e.p || {}) }, schema = [];
  for (const [key, list] of Object.entries(e.opts || {})) {
    schema.push([key, CHOICE_LABEL[key] || key, 'choice', list]);
    if (params[key] == null) { params[key] = list[0][0]; Object.assign(params, list[0][2] || {}); }
  }
  if (e.materials) {
    schema.push(['material', 'Material', 'choice', materialChoices(e.materials)]);
    if (params.material == null) params.material = e.material || e.materials[0];
  }
  schema.push(...(e.dims || []));
  const matId = (p) => p.material || e.material || 'steel';
  const label = (key, value) => (e.opts?.[key] || []).find((c) => String(c[0]) === String(value))?.[1];
  return {
    type: e.id, label: e.label, group: e.group, category: categoryOf(e.group), library: true,
    icon: e.icon || BUILDER_ICON[e.kind], tags: typeof e.tags === 'string' ? e.tags.split(',').map((s) => s.trim()) : e.tags || [], tip: e.tip,
    color: e.color || MATERIALS[params.material || e.material]?.color || '#a1a1aa',
    baseMaterial: e.material,
    params, paramSchema: schema, collider: e.collider || 'box',
    build: (o) => BUILDERS[e.kind](o.params, o.color),
    mass: e.mass,
    volume: e.mass ? undefined : (p) => volumeOf(e.kind, p),
    density: (p) => densityOf(matId(p), !!e.printed),
    specs: (p) => [...(e.specs ? e.specs(p) : []), ...(e.materials || e.material ? [['Material', MATERIALS[matId(p)]?.label]] : [])].filter((r) => r[1] != null && r[1] !== ''),
    detail: e.detail || ((p) => Object.keys(e.opts || {}).map((k) => label(k, p[k])).filter(Boolean).join(', ')),
    needs: e.needs, supplies: e.supplies || [],
    ...(e.pins ? { pins: e.pins, sim: e.sim || {}, props: e.props } : e.sim ? { sim: e.sim } : {}), // a load cell senses without pins (its HX711 reads it)
    ...(e.motor ? { motor: typeof e.motor === 'function' ? e.motor(params) : e.motor, motorOf: typeof e.motor === 'function' ? e.motor : undefined } : {}),
    // every library wheel rolls and can go on a motor; omni and mecanum rollers grip one way only (physics.js)
    // a swivel caster is not a drive wheel: it keeps its drawn shape and slides like a ball caster
    ...(e.kind === 'wheel' && params.kind === 'caster' ? { friction: 0.05 } : {}),
    ...(e.kind === 'wheel' && params.kind !== 'caster' ? { collider: 'wheel', attachable: true, grip: ['omni', 'mecanum'].includes(params.kind) ? params.kind : undefined } : {}),
    ...(e.attachable ? { attachable: true } : {}),
    ...(e.friction != null || (e.kind === 'wheel' && ['omni', 'mecanum'].includes(params.kind)) ? { friction: e.kind === 'wheel' && ['omni', 'mecanum'].includes(params.kind) ? 0 : e.friction } : {}),
    ...(e.thrust ? { thrust: e.thrust } : {}),
    ...(e.driver ? { driver: e.driver } : {}),
  };
}

export function libraryDefs() {
  const out = {};
  for (const e of DATA) {
    if (out[e.id]) throw new Error(`library part ${e.id} defined twice`);
    out[e.id] = toDef(e);
  }
  return out;
}

