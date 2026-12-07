// Fasteners, joining and retention: screws, nuts, washers, standoffs, inserts, pins, clips, rivets.
import { sizes, lengths, SCREW_LENGTHS, fastenerSpecs, hexKey, buttonKey, spanner, thread } from './common.js';
import { METRIC } from './builders.js';

const G = 'fasteners';
const ALL = sizes();
// Default size M3 everywhere (most common in robot kits)
const m3first = (list) => [...list.filter((s) => s[0] === 'M3'), ...list.filter((s) => s[0] !== 'M3')];
const screwDetail = (p) => `${p.size} × ${p.length} mm`;
const screw = (id, label, head, needs, extra = {}) => ({
  id, label, group: G, kind: 'screw', p: { head, length: extra.length || 10 }, opts: { size: m3first(extra.sizes || ALL), length: extra.lengths || SCREW_LENGTHS },
  materials: extra.materials || ['steel', 'stainless', 'nylon'], material: 'steel', color: extra.color || '#3f3f46',
  specs: fastenerSpecs(extra.headLabel), detail: screwDetail, needs, supplies: ['threadlocker'], tags: ['screw', 'bolt', 'hardware', ...(extra.tags || [])],
});
const nut = (id, label, style, extra = {}) => ({
  id, label, group: G, kind: 'nut', p: { style }, opts: { size: m3first(extra.sizes || ALL) }, materials: extra.materials || ['steel', 'stainless', 'nylon'], material: 'steel',
  color: '#a1a1aa', specs: (p) => [['Thread', thread(p)], ['Across flats', `${(METRIC[p.size] || METRIC.M3).nut} mm`], ...(extra.specs || [])],
  detail: (p) => p.size, needs: extra.needs === false ? undefined : spanner, tags: ['nut', 'hardware', ...(extra.tags || [])],
});
const washer = (id, label, style, extra = {}) => ({
  id, label, group: G, kind: 'washer', p: { style, ...(extra.p || {}) }, opts: { size: m3first(extra.sizes || ALL) }, materials: extra.materials || ['steel', 'stainless', 'nylon'], material: extra.material || 'steel',
  color: extra.color || '#a1a1aa', specs: (p) => [['For', `${p.size} screws`], ['Outside', `${Math.round((METRIC[p.size] || METRIC.M3).washer * (extra.p?.od || 1))} mm`], ...(extra.specs || [])],
  detail: (p) => p.size, tags: ['washer', 'hardware', ...(extra.tags || [])],
});
const fixed = (id, label, kind, p, specs, extra = {}) => ({ id, label, group: G, kind, p, specs: () => specs, material: 'steel', color: '#a1a1aa', ...extra });

export default [
  // screws and bolts
  screw('cap_screw', 'Socket-head cap screw', 'socket', hexKey, { headLabel: 'Socket (hex key)', tags: ['shcs', 'allen'] }),
  screw('button_screw', 'Button-head screw', 'button', buttonKey, { headLabel: 'Button (hex key)', tags: ['bhcs', 'allen'] }),
  screw('countersunk_screw', 'Countersunk screw', 'countersunk', buttonKey, { headLabel: 'Countersunk, flush (hex key)', tags: ['flat head', 'csk'] }),
  screw('pan_screw', 'Pan-head screw', 'pan', () => ['Phillips screwdriver'], { headLabel: 'Pan (Phillips)', tags: ['phillips', 'machine screw'] }),
  screw('shoulder_bolt', 'Shoulder bolt', 'shoulder', hexKey, { sizes: sizes(['M3', 'M4', 'M5', 'M6']), lengths: lengths([10, 16, 20, 25, 30, 40]), headLabel: 'Socket, with a smooth shoulder', tags: ['pivot bolt', 'stripper bolt', 'linkage'] }),
  screw('carriage_bolt', 'Carriage bolt', 'carriage', spanner, { length: 20, sizes: sizes(['M5', 'M6', 'M8']), lengths: lengths([20, 30, 40, 50]), headLabel: 'Dome with square neck', tags: ['coach bolt', 'wood'] }),
  screw('flange_bolt', 'Flange bolt', 'flange', spanner, { sizes: sizes(['M4', 'M5', 'M6', 'M8']), lengths: lengths([10, 16, 20, 25, 30]), headLabel: 'Hex with flange' }),
  screw('set_screw', 'Set (grub) screw', 'set', hexKey, { sizes: sizes(['M3', 'M4', 'M5', 'M6']), lengths: lengths([3, 4, 5, 6, 8, 10]), headLabel: 'Headless, cup point', tags: ['grub screw', 'pulley set screw'] }),
  { id: 'u_bolt', label: 'U-bolt', group: G, kind: 'ubolt', p: {}, opts: { size: sizes(['M5', 'M6', 'M8']), length: lengths([30, 40, 60]) }, material: 'steel', color: '#a1a1aa',
    specs: (p) => [['Thread', thread(p)], ['Leg length', `${p.length} mm`], ['Fits', 'tube up to 30 mm']], needs: spanner, tags: ['tube clamp', 'hardware'] },
  { id: 'eye_bolt', label: 'Eye bolt', group: G, kind: 'eyebolt', p: {}, opts: { size: sizes(['M4', 'M5', 'M6', 'M8']), length: lengths([20, 30, 40]) }, material: 'steel', color: '#a1a1aa',
    specs: (p) => [['Thread', thread(p)], ['Length', `${p.length} mm`]], needs: spanner, tags: ['lifting', 'cable anchor', 'hardware'] },
  fixed('servo_screw', 'Servo mounting screw', 'screw', { size: 'M2', length: 8, head: 'pan' }, [['Size', 'M2 × 8 mm self-tapping'], ['Use', 'servo ears into plastic']], { needs: () => ['Phillips screwdriver'], color: '#3f3f46', tags: ['servo', 'self-tapping', 'screw'] }),
  fixed('horn_screw', 'Servo horn screw', 'screw', { size: 'M2', length: 5, head: 'tiny' }, [['Size', 'M2 × 5 mm'], ['Use', 'horn onto servo spline']], { needs: () => ['Small Phillips screwdriver'], color: '#3f3f46', tags: ['servo', 'horn', 'screw'] }),
  { id: 'pcb_screw', label: 'PCB mounting screw', group: G, kind: 'screw', p: { head: 'pan', length: 6 }, opts: { size: sizes(['M2.5', 'M3', 'M2']), length: lengths([4, 5, 6, 8]) }, materials: ['nylon', 'steel'], material: 'nylon', color: '#e5e7eb',
    specs: fastenerSpecs('Pan'), detail: screwDetail, needs: () => ['Small Phillips screwdriver'], tags: ['board', 'raspberry pi', 'arduino', 'screw'] },

  // nuts
  nut('hex_nut', 'Hex nut', 'hex', { tags: ['nut'] }),
  nut('nyloc_nut', 'Nyloc nut', 'nyloc', { specs: [['Locking', 'nylon insert, stays put under vibration']], tags: ['lock nut', 'locknut'] }),
  nut('flange_nut', 'Flange nut', 'flange', { tags: ['serrated'] }),
  nut('jam_nut', 'Jam nut', 'jam', { specs: [['Height', 'thin (half height)']], tags: ['thin nut', 'lock'] }),
  nut('square_nut', 'Square nut', 'square', { tags: ['captive', 'printed slot'] }),
  nut('wing_nut', 'Wing nut', 'wing', { needs: false, specs: [['Tightened', 'by hand']], tags: ['thumb nut', 'tool-free'] }),
  nut('captive_nut', 'Captive nut', 'captive', { needs: false, tags: ['clip nut'] }),
  nut('cage_nut', 'Cage nut', 'cage', { sizes: sizes(['M5', 'M6']), needs: false, specs: [['Fits', '9.5 mm square holes (racks)']], tags: ['rack nut', 'enclosure'] }),
  nut('weld_nut', 'Weld nut', 'weld', { sizes: sizes(['M4', 'M5', 'M6', 'M8']), needs: false, tags: ['projection nut'] }),
  nut('t_nut', 'Tee nut', 'tee', { sizes: sizes(['M4', 'M5', 'M6', 'M8']), needs: false, specs: [['Use', 'hammered into wood']], tags: ['t-nut', 'wood', 'plywood'] }),

  // washers and spacers
  washer('flat_washer', 'Flat washer', 'flat'),
  washer('fender_washer', 'Fender washer', 'flat', { p: { od: 2.2 }, specs: [['Use', 'spreads load on soft or thin parts']], tags: ['penny washer', 'large washer'] }),
  washer('thrust_washer', 'Thrust washer', 'flat', { p: { od: 1.4, t: 1.5 }, materials: ['brass', 'steel', 'nylon'], material: 'brass', color: '#d4a72c', tags: ['bearing washer', 'pivot'] }),
  washer('shim_washer', 'Shim washer', 'flat', { p: { t: 0.1 }, specs: [['Thickness', '0.1 mm']], tags: ['shim', 'spacing'] }),
  washer('spring_washer', 'Spring (split) washer', 'spring', { tags: ['lock washer', 'split washer'] }),
  washer('belleville_washer', 'Belleville washer', 'belleville', { tags: ['disc spring', 'conical washer'] }),
  washer('wave_washer', 'Wave washer', 'wave', { tags: ['bearing preload'] }),
  washer('insulating_washer', 'Insulating washer', 'insulating', { materials: ['nylon'], material: 'nylon', color: '#f5f5f4', specs: [['Use', 'isolate a screw from a board or heatsink']], tags: ['shoulder washer', 'nylon', 'pcb'] }),
  { id: 'threaded_standoff', label: 'Threaded standoff', group: G, kind: 'standoff', p: {}, opts: { size: sizes(['M3', 'M2.5', 'M2', 'M4']), length: lengths([5, 6, 8, 10, 12, 15, 20, 25, 30, 40]), kind: [['ff', 'Female–female', { male: false }], ['mf', 'Male–female', { male: true }]] },
    materials: ['brass', 'nylon', 'aluminium'], material: 'brass', color: '#d4a72c', specs: (p) => [['Thread', thread(p)], ['Length', `${p.length} mm`], ['Ends', p.male ? 'male–female' : 'female–female']],
    detail: (p) => `${p.size} × ${p.length} mm`, tags: ['pcb spacer', 'pillar', 'raspberry pi', 'hardware'] },
  { id: 'spacer', label: 'Round spacer', group: G, kind: 'standoff', p: { round: true }, opts: { size: sizes(['M3', 'M2.5', 'M4', 'M5']), length: lengths([2, 3, 5, 8, 10, 15, 20]) },
    materials: ['nylon', 'aluminium', 'brass'], material: 'nylon', color: '#f5f5f4', specs: (p) => [['For', `${p.size} screws`], ['Length', `${p.length} mm`]], detail: (p) => `${p.size} × ${p.length} mm`, tags: ['unthreaded', 'bushing', 'hardware'] },

  // threaded inserts
  { id: 'heatset_insert', label: 'Heat-set insert', group: G, kind: 'insert', p: { flange: true }, opts: { size: m3first(sizes(['M2', 'M2.5', 'M3', 'M4', 'M5'])) }, material: 'brass', color: '#d4a72c',
    specs: (p) => [['Thread', thread(p)], ['Hole', `${Math.round((METRIC[p.size] || METRIC.M3).d * 1.35 * 10) / 10} mm in the print`]], detail: (p) => p.size, needs: () => ['Soldering iron with an insert tip'], tags: ['3d print', 'brass insert', 'threaded insert'] },
  { id: 'pressfit_insert', label: 'Press-fit insert', group: G, kind: 'insert', p: {}, opts: { size: m3first(sizes(['M2', 'M3', 'M4', 'M5'])) }, material: 'brass', color: '#d4a72c', specs: (p) => [['Thread', thread(p)]], detail: (p) => p.size, needs: () => ['Arbor press or vice'], tags: ['threaded insert'] },
  { id: 'rivet_nut', label: 'Rivet nut', group: G, kind: 'rivet', p: { threaded: true, d: 6, length: 10 }, opts: { size: sizes(['M4', 'M3', 'M5', 'M6']) }, material: 'steel', color: '#a1a1aa', specs: (p) => [['Thread', thread(p)], ['Grip', '0.5–3 mm sheet']], detail: (p) => p.size, needs: () => ['Rivet-nut tool'], tags: ['nutsert', 'rivnut', 'sheet metal'] },
  { id: 'clinch_nut', label: 'Self-clinching nut', group: G, kind: 'insert', p: { flange: true, od: 1.8, length: 2 }, opts: { size: m3first(sizes(['M2.5', 'M3', 'M4', 'M5'])) }, material: 'steel', specs: (p) => [['Thread', thread(p)], ['Sheet', '1 mm and up']], detail: (p) => p.size, needs: () => ['Arbor press or vice'], tags: ['pem nut', 'sheet metal'] },
  { id: 'clinch_standoff', label: 'Self-clinching standoff', group: G, kind: 'standoff', p: { flange: true }, opts: { size: sizes(['M3', 'M2.5', 'M4']), length: lengths([5, 8, 10, 15]) }, material: 'steel', color: '#a1a1aa', specs: (p) => [['Thread', thread(p)], ['Length', `${p.length} mm`]], detail: (p) => `${p.size} × ${p.length} mm`, needs: () => ['Arbor press or vice'], tags: ['pem standoff', 'sheet metal'] },
  { id: 'thread_repair_insert', label: 'Thread repair insert', group: G, kind: 'insert', p: { coil: true }, opts: { size: m3first(sizes(['M3', 'M4', 'M5', 'M6', 'M8'])) }, material: 'stainless', color: '#d4d4d8', specs: (p) => [['Thread', thread(p)]], detail: (p) => p.size, needs: () => ['Thread repair kit (drill, tap, insert tool)'], tags: ['helicoil', 'helical insert', 'stripped thread'] },

  // pins and clips
  { id: 'dowel_pin', label: 'Dowel pin', group: G, kind: 'pin', p: {}, opts: { size: [[3, '3 mm', { d: 3 }], [4, '4 mm', { d: 4 }], [5, '5 mm', { d: 5 }], [6, '6 mm', { d: 6 }]], length: lengths([10, 16, 20, 30]) }, material: 'steel', specs: (p) => [['Diameter', `${p.d} mm`], ['Length', `${p.length} mm`], ['Fit', 'press fit, h6']], tags: ['locating pin', 'alignment'] },
  { id: 'spring_pin', label: 'Spring (roll) pin', group: G, kind: 'pin', p: { hollow: true }, opts: { size: [[2, '2 mm', { d: 2 }], [3, '3 mm', { d: 3 }], [4, '4 mm', { d: 4 }]], length: lengths([10, 16, 20]) }, material: 'steel', specs: (p) => [['Diameter', `${p.d} mm`], ['Length', `${p.length} mm`]], needs: () => ['Pin punch and hammer'], tags: ['roll pin', 'shaft pin'] },
  { id: 'clevis_pin', label: 'Clevis pin', group: G, kind: 'pin', p: { head: true, hole: true }, opts: { size: [[4, '4 mm', { d: 4 }], [5, '5 mm', { d: 5 }], [6, '6 mm', { d: 6 }], [8, '8 mm', { d: 8 }]], length: lengths([16, 20, 30]) }, material: 'steel', specs: (p) => [['Diameter', `${p.d} mm`], ['Length', `${p.length} mm`], ['Retained by', 'cotter pin or hairpin clip']], tags: ['linkage', 'pivot'] },
  { id: 'cotter_pin', label: 'Cotter pin', group: G, kind: 'clip', p: { r: 1.5, wire: 0.6, arc: 360, legs: 20 }, material: 'steel', specs: () => [['Size', '1.6 × 20 mm']], needs: () => ['Pliers'], tags: ['split pin'] },
  { id: 'hairpin_clip', label: 'Hairpin clip', group: G, kind: 'clip', p: { r: 4, wire: 0.7, arc: 200, legs: 25 }, material: 'steel', specs: () => [['Fits', '4–8 mm pins']], tags: ['r-clip', 'beta pin'] },
  { id: 'detent_pin', label: 'Detent pin', group: G, kind: 'pin', p: { d: 6, length: 30, ring: true }, material: 'stainless', specs: () => [['Diameter', '6 mm'], ['Length', '30 mm'], ['Locks', 'spring ball']], tags: ['ball lock pin', 'tool-free'] },
  { id: 'quick_release_pin', label: 'Quick-release pin', group: G, kind: 'pin', p: { d: 6, length: 30, ring: true, button: true }, material: 'stainless', specs: () => [['Diameter', '6 mm'], ['Length', '30 mm'], ['Release', 'push button']], tags: ['push button pin', 'tool-free', 'tool change'] },
  { id: 'e_clip', label: 'E-clip', group: G, kind: 'clip', p: { r: 2.5, wire: 0.5, arc: 270, lugs: true }, opts: { size: [[3, 'For 3 mm shafts', { r: 1.8 }], [4, 'For 4 mm shafts', { r: 2.4 }], [5, 'For 5 mm shafts', { r: 3 }], [8, 'For 8 mm shafts', { r: 4.8 }]] }, material: 'steel', specs: (p) => [['Shaft', `${p.size} mm`]], needs: () => ['Snap-ring pliers or a flat screwdriver'], tags: ['circlip', 'shaft clip'] },
  { id: 'retaining_ring', label: 'Retaining ring (circlip)', group: G, kind: 'clip', p: { wire: 0.7, arc: 320, lugs: true }, opts: { kind: [['external', 'External (on a shaft)', {}], ['internal', 'Internal (in a bore)', {}]], size: [[8, '8 mm', { r: 4.5 }], [10, '10 mm', { r: 5.5 }], [12, '12 mm', { r: 6.5 }], [22, '22 mm', { r: 11.5 }]] }, material: 'steel', specs: (p) => [['Type', p.kind], ['Size', `${p.size} mm`]], needs: () => ['Snap-ring pliers'], tags: ['circlip', 'snap ring', 'bearing'] },

  // other joining hardware
  { id: 'blind_rivet', label: 'Blind (pop) rivet', group: G, kind: 'rivet', p: { mandrel: true }, opts: { size: [[3.2, '3.2 mm', { d: 3.2 }], [4, '4 mm', { d: 4 }], [4.8, '4.8 mm', { d: 4.8 }]], length: lengths([6, 8, 10, 12]) }, materials: ['aluminium', 'steel', 'stainless'], material: 'aluminium', specs: (p) => [['Diameter', `${p.d} mm`], ['Length', `${p.length} mm`]], needs: () => ['Rivet tool', 'Drill and bits'], tags: ['pop rivet', 'sheet metal'] },
  { id: 'solid_rivet', label: 'Solid rivet', group: G, kind: 'rivet', p: {}, opts: { size: [[3, '3 mm', { d: 3 }], [4, '4 mm', { d: 4 }]], length: lengths([6, 8, 10]) }, materials: ['aluminium', 'steel', 'brass'], material: 'aluminium', specs: (p) => [['Diameter', `${p.d} mm`], ['Length', `${p.length} mm`]], needs: () => ['Hammer and rivet set'], tags: ['sheet metal'] },
  fixed('hinge', 'Hinge', 'hinge', { length: 40, w: 15, t: 1.2 }, [['Size', '40 × 30 mm open'], ['Holes', 'M3']], { tags: ['butt hinge', 'lid', 'door', 'hatch'] }),
  fixed('latch', 'Draw latch', 'latch', { length: 40 }, [['Length', '40 mm'], ['Holes', 'M3']], { tags: ['catch', 'toggle latch', 'lid', 'hatch'] }),
  fixed('cam_lock', 'Cam lock', 'block', { x: 20, y: 10, z: 20, boss: 12 }, [['Fits', '16 mm panel hole'], ['Turn', 'quarter turn']], { color: '#52525b', tags: ['quarter-turn', 'panel lock', 'hatch'] }),
  fixed('toggle_clamp', 'Toggle clamp', 'clamp', { length: 80 }, [['Holding force', '~90 kg'], ['Base', '4 holes, M5']], { tags: ['hold-down clamp', 'jig', 'test stand'] }),
  fixed('spring_clip', 'Spring clip', 'clip', { r: 8, wire: 0.8, arc: 250 }, [['Holds', 'tubes 12–16 mm']], { tags: ['tube clip', 'p-clip'] }),
  { id: 'magnet', label: 'Neodymium magnet', group: G, kind: 'magnet', p: {}, opts: { size: [['d6', '6 × 2 mm disc', { d: 6, h: 2 }], ['d10', '10 × 3 mm disc', { d: 10, h: 3 }], ['d20', '20 × 5 mm disc', { d: 20, h: 5 }], ['b20', '20 × 10 × 5 mm block', { d: 20, h: 5, block: true }]] },
    material: 'steel', color: '#d4d4d8', specs: (p) => [['Size', p.size.replace(/^[db]/, '') + ' mm'], ['Grade', 'N42']], supplies: ['superglue'], tags: ['neodymium', 'ndfeb', 'latch', 'reed switch', 'hall sensor', 'docking'], tip: 'Strong and brittle. In Test a reed switch or Hall sensor within about 4 cm of it switches on: put one on a wheel, door or arm to sense where it is.' },
  fixed('hook_loop_strap', 'Hook-and-loop strap', 'strip', { length: 200, w: 20, h: 2, soft: true }, [['Size', '20 × 200 mm']], { material: 'nylon', color: '#18181b', tags: ['velcro', 'battery strap', 'cable strap'] }),
];
