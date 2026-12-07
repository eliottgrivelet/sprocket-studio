// Frame and structure: sheet, stock, frame hardware, purpose-made structures, damping, guards.
import { SHEET_MATERIALS, STOCK_MATERIALS } from './materials.js';
import { STOCK_LENGTHS, sizes, lengths, cmOf, spanner } from './common.js';

const G = 'structure';
const SHEET_DIMS = [['x', 'Width'], ['z', 'Depth'], ['t', 'Thickness', 'mm']];
const sheetSpecs = (p) => [['Size', `${cmOf(p.x)} × ${cmOf(p.z ?? p.x)}`], ['Thickness', cmOf(p.t)]];
const stockSpecs = (what) => (p) => [['Profile', what(p)], ['Length', `${p.length} mm`]];
const stock = (id, label, shape, sizeOpts, tags = []) => ({
  id, label, group: G, kind: 'profile', p: { shape }, opts: { size: sizeOpts, length: STOCK_LENGTHS }, materials: STOCK_MATERIALS, material: 'aluminium',
  specs: stockSpecs((p) => sizeOpts.find((s) => s[0] === p.size)?.[1]), needs: () => ['Hacksaw or mitre saw', 'File or deburring tool'], tags: ['stock', 'metal', ...tags],
});
const dimsOpt = (list) => list.map(([w, h, t]) => [`${w}x${h}x${t}`, t ? `${w} × ${h} × ${t} mm` : `${w} × ${h} mm`, { w, h, t }]);

export default [
  { id: 'sheet', label: 'Sheet or plate', group: G, kind: 'sheet', p: { x: 0.15, z: 0.1, t: 0.003 }, materials: SHEET_MATERIALS, material: 'aluminium', dims: SHEET_DIMS,
    specs: sheetSpecs, detail: (p) => `${cmOf(p.x)} × ${cmOf(p.z)} × ${cmOf(p.t)}`, needs: (p) => (/plywood|mdf|acrylic/.test(p.material) ? ['Laser cutter or jigsaw'] : ['Hacksaw or tin snips', 'Drill and bits']),
    tags: ['chassis', 'base', 'aluminium', 'aluminum', 'acrylic', 'polycarbonate', 'plywood', 'mdf', 'carbon fibre', 'carbon fiber', 'hdpe', 'uhmw', 'fiberglass', 'fr4', 'steel'] },
  { id: 'extrusion', label: 'Aluminium extrusion (T-slot)', group: G, kind: 'profile', p: { shape: 'tslot' }, material: 'aluminium',
    opts: { profile: [['2020', '2020 (20 × 20 mm)', { w: 20, h: 20, shape: 'tslot' }], ['2040', '2040 (20 × 40 mm)', { w: 20, h: 40, shape: 'tslot' }],
      ['3030', '3030 (30 × 30 mm)', { w: 30, h: 30, shape: 'tslot' }], ['v2020', 'V-slot 2020', { w: 20, h: 20, shape: 'vslot' }]], length: STOCK_LENGTHS },
    specs: (p) => [['Profile', p.profile], ['Length', `${p.length} mm`], ['Slot', p.profile === '3030' ? '8 mm (M6 T-nuts)' : '6 mm (M5 T-nuts)']],
    needs: () => ['Mitre saw or hacksaw', 'Hex keys'], tags: ['t-slot', 'tslot', 'v-slot', 'vslot', '2020', '2040', '3030', 'frame', 'aluminum', 'gantry'] },
  stock('angle', 'Aluminium angle', 'angle', dimsOpt([[15, 15, 1.5], [20, 20, 2], [25, 25, 3], [40, 40, 3]]), ['l-angle']),
  stock('channel', 'Aluminium channel', 'channel', dimsOpt([[12, 8, 1.5], [20, 10, 2], [25, 25, 3], [40, 20, 3]]), ['u-channel', 'c-channel']),
  stock('square_tube', 'Square tube', 'square_tube', dimsOpt([[10, 10, 1], [15, 15, 1.5], [20, 20, 1.5], [25, 25, 2]]), ['box section']),
  stock('round_tube', 'Round tube', 'round_tube', dimsOpt([[8, 8, 1], [12, 12, 1], [16, 16, 1.5], [25, 25, 2]]).map(([v, , pt]) => [v, `${pt.w} mm OD × ${pt.t} mm wall`, pt]), ['pipe']),
  stock('flat_bar', 'Flat bar', 'flat', dimsOpt([[10, 0, 2], [20, 0, 3], [25, 0, 5], [40, 0, 5]]).map(([v, , pt]) => [v, `${pt.w} × ${pt.t} mm`, pt])),
  stock('round_bar', 'Round bar', 'round', [[6, '6 mm', { w: 6 }], [8, '8 mm', { w: 8 }], [10, '10 mm', { w: 10 }], [12, '12 mm', { w: 12 }], [20, '20 mm', { w: 20 }]], ['rod']),
  stock('hex_bar', 'Hex bar', 'hex', [[6, '6 mm across flats', { w: 6 }], [10, '10 mm across flats', { w: 10 }], [13, '13 mm across flats', { w: 13 }]]),
  { id: 'threaded_rod', label: 'Threaded rod', group: G, kind: 'threaded_rod', p: {}, opts: { size: sizes(['M3', 'M4', 'M5', 'M6', 'M8']), length: lengths([50, 100, 200, 300, 500, 1000]) },
    material: 'steel', color: '#a1a1aa', specs: (p) => [['Thread', p.size], ['Length', `${p.length} mm`]], needs: (p) => ['Hacksaw', spanner(p)], tags: ['studding', 'all-thread', 'rod'] },

  // frame hardware
  { id: 'corner_bracket', label: 'Corner bracket', group: G, kind: 'corner', p: { t: 3 }, opts: { profile: [['2020', 'For 2020', { a: 20, b: 20, w: 20 }], ['3030', 'For 3030', { a: 30, b: 30, w: 30 }], ['4040', 'For 4040', { a: 40, b: 40, w: 40 }]] },
    material: 'aluminium', specs: (p) => [['Legs', `${p.a} × ${p.b} mm`], ['Width', `${p.w} mm`]], tags: ['angle bracket', 'l-bracket', 'extrusion'] },
  { id: 'gusset_plate', label: 'Gusset plate', group: G, kind: 'sheet', p: { outline: 'tri', x: 0.04, z: 0.04, t: 0.004 }, material: 'aluminium', dims: SHEET_DIMS, specs: sheetSpecs, tags: ['triangle', 'brace'] },
  { id: 'joining_plate', label: 'Joining plate', group: G, kind: 'sheet', p: { x: 0.06, z: 0.02, t: 0.004 }, material: 'aluminium',
    opts: { shape: [['straight', 'Straight', { outline: 'rect', x: 0.06, z: 0.02 }], ['L', 'L-shape', { outline: 'L', x: 0.06, z: 0.06 }], ['T', 'T-shape', { outline: 'T', x: 0.06, z: 0.06 }]] },
    specs: sheetSpecs, tags: ['flat plate', 'splice', 'extrusion'] },
  { id: 'tslot_nut', label: 'T-slot nut', group: G, kind: 'nut', p: { style: 'tslot' }, opts: { size: sizes(['M3', 'M4', 'M5', 'M6']) }, material: 'steel', specs: (p) => [['Thread', p.size], ['Fits', p.size === 'M6' ? '3030 slots' : '2020 slots']], tags: ['hammer nut', 'extrusion'] },
  { id: 'rollin_nut', label: 'Roll-in spring nut', group: G, kind: 'block', p: { x: 10, y: 4, z: 6, boss: 2 }, opts: { size: sizes(['M3', 'M4', 'M5']) }, material: 'steel', specs: (p) => [['Thread', p.size], ['Fits', '2020 slots']], tags: ['drop-in nut', 'extrusion'] },
  { id: 'end_cap', label: 'Extrusion end cap', group: G, kind: 'block', p: { y: 3, finish: 'plastic' }, color: '#18181b',
    opts: { profile: [['2020', 'For 2020', { x: 20, z: 20 }], ['2040', 'For 2040', { x: 20, z: 40 }], ['3030', 'For 3030', { x: 30, z: 30 }]] }, material: 'abs', specs: (p) => [['Fits', p.profile]], tags: ['extrusion'] },
  { id: 'extrusion_hinge', label: 'Extrusion hinge', group: G, kind: 'hinge', p: { length: 40, w: 20, t: 4 }, material: 'aluminium', specs: () => [['Fits', '2020 / 2040'], ['Swing', '180°']], tags: ['pivot', 'door', 'extrusion'] },
  { id: 'adjustable_foot', label: 'Adjustable foot', group: G, kind: 'foot', p: { d: 30, h: 8, stud: 8, length: 30 }, material: 'steel', specs: () => [['Pad', '30 mm'], ['Stud', 'M8 × 30 mm']], tags: ['foot', 'stand'] },
  { id: 'leveling_foot', label: 'Levelling foot', group: G, kind: 'foot', p: { d: 50, h: 12, stud: 10, length: 50 }, material: 'steel', specs: () => [['Pad', '50 mm swivel'], ['Stud', 'M10 × 50 mm']], tags: ['leveling', 'foot', 'stand', 'test stand'] },

  // purpose-made structures
  { id: 'electronics_tray', label: 'Electronics tray', group: G, kind: 'tray', p: { x: 100, z: 70, h: 12, t: 2 }, material: 'pla', printed: true, color: '#334155', specs: () => [['Inside', '96 × 66 × 10 mm']], tags: ['board tray', 'mount'] },
  { id: 'motor_plate', label: 'Motor plate', group: G, kind: 'sheet', p: { x: 0.05, z: 0.042, t: 0.004 }, material: 'aluminium', dims: SHEET_DIMS, specs: (p) => [...sheetSpecs(p), ['Hole pattern', 'NEMA 17 (31 mm) or 25 mm gearmotor']], tags: ['motor mount', 'nema'] },
  { id: 'bulkhead', label: 'Bulkhead plate', group: G, kind: 'sheet', p: { x: 0.1, z: 0.06, t: 0.003 }, material: 'aluminium', dims: SHEET_DIMS, specs: sheetSpecs, tags: ['divider', 'wall'] },
  { id: 'crossmember', label: 'Crossmember', group: G, kind: 'profile', p: { shape: 'square_tube', w: 15, h: 15, t: 1.5 }, opts: { length: STOCK_LENGTHS }, material: 'aluminium', specs: (p) => [['Section', '15 × 15 × 1.5 mm tube'], ['Length', `${p.length} mm`]], tags: ['cross brace', 'beam'] },
  { id: 'sensor_tower', label: 'Sensor tower', group: G, kind: 'tower', p: { x: 40, h: 60 }, material: 'pla', printed: true, color: '#475569', specs: () => [['Deck', '40 × 40 mm'], ['Height', '60 mm']], tags: ['mast', 'lidar mount', 'camera mount', 'rover'] },
  { id: 'battery_tray', label: 'Battery tray', group: G, kind: 'tray', p: { x: 90, z: 45, h: 22, t: 2 }, material: 'pla', printed: true, color: '#1e293b', specs: () => [['Inside', '86 × 41 mm'], ['Fits', '2S or 3S LiPo']], tags: ['battery holder', 'lipo'] },
  { id: 'payload_deck', label: 'Payload deck', group: G, kind: 'tower', p: { x: 120, z: 100, h: 30 }, material: 'pla', printed: true, color: '#475569', specs: () => [['Deck', '120 × 100 mm'], ['Height', '30 mm']], tags: ['top plate', 'second deck', 'rover'] },
  { id: 'mounting_rail', label: 'Mounting rail', group: G, kind: 'profile', p: { shape: 'channel', w: 12, h: 6, t: 1.5 }, opts: { length: STOCK_LENGTHS }, material: 'aluminium', specs: (p) => [['Section', '12 × 6 mm channel'], ['Length', `${p.length} mm`]], tags: ['rail', 'picatinny', 'accessory rail'] },
  { id: 'backbone_tube', label: 'Backbone tube', group: G, kind: 'profile', p: { shape: 'round_tube', w: 25, t: 2 }, opts: { length: STOCK_LENGTHS }, materials: ['aluminium', 'carbon', 'stainless'], material: 'carbon', specs: (p) => [['Section', '25 mm OD × 2 mm wall'], ['Length', `${p.length} mm`]], tags: ['spine', 'boom', 'tube'] },

  // damping and isolation
  { id: 'bobbin_mount', label: 'Rubber bobbin mount', group: G, kind: 'bobbin', p: { d: 20, h: 15, stud: 6 }, material: 'rubber', color: '#1f2937', specs: () => [['Body', '20 mm × 15 mm'], ['Studs', 'M6 both ends']], tags: ['anti-vibration', 'isolator', 'damper'] },
  { id: 'silicone_isolator', label: 'Silicone vibration isolator', group: G, kind: 'bobbin', p: { d: 10, h: 8, taper: true, stud: 3, studL: 4 }, material: 'silicone', color: '#ef4444', specs: () => [['Fits', 'M3 screws'], ['Use', 'flight controllers, IMUs']], tags: ['grommet', 'damper', 'drone', 'imu'] },
  { id: 'rubber_foot', label: 'Rubber foot', group: G, kind: 'bobbin', p: { d: 20, h: 10, taper: true, studs: false }, material: 'rubber', color: '#111827', specs: () => [['Size', '20 × 10 mm']], tags: ['bumper', 'pad'] },
  { id: 'foam_pad', label: 'Foam pad', group: G, kind: 'sheet', p: { x: 0.05, z: 0.05, t: 0.006 }, material: 'foam', dims: SHEET_DIMS, specs: sheetSpecs, supplies: ['foam_tape'], tags: ['padding', 'damping'] },
  { id: 'neoprene_sheet', label: 'Neoprene sheet', group: G, kind: 'sheet', p: { x: 0.1, z: 0.1, t: 0.003 }, material: 'neoprene', dims: SHEET_DIMS, specs: sheetSpecs, tags: ['rubber sheet', 'gasket', 'grip'] },
  { id: 'elastomer_bushing', label: 'Elastomer bushing', group: G, kind: 'bobbin', p: { d: 12, h: 10, studs: false }, material: 'rubber', color: '#334155', specs: () => [['Size', '12 mm OD × 10 mm']], tags: ['bush', 'damper'] },
  { id: 'shock_mount', label: 'Shock mount', group: G, kind: 'bobbin', p: { d: 15, h: 30, spring: true, stud: 4 }, material: 'rubber', color: '#111827', specs: () => [['Length', '30 mm'], ['Ends', 'M4 studs']], tags: ['shock absorber', 'suspension', 'damper'] },

  // guards and barriers
  { id: 'pinch_guard', label: 'Pinch-point guard', group: G, kind: 'panel', p: { x: 60, z: 40, t: 2, finish: 'plastic' }, color: '#facc15', material: 'abs', specs: () => [['Size', '60 × 40 mm']], tags: ['finger guard', 'safety'] },
  { id: 'gear_cover', label: 'Gear cover', group: G, kind: 'cover', p: { r: 25, length: 20 }, material: 'abs', color: '#334155', specs: () => [['Covers', 'gears up to 50 mm']], tags: ['guard', 'safety'] },
  { id: 'belt_cover', label: 'Belt cover', group: G, kind: 'cover', p: { r: 15, length: 120 }, material: 'abs', color: '#334155', specs: () => [['Length', '120 mm']], tags: ['guard', 'safety'] },
  { id: 'wire_mesh', label: 'Wire mesh panel', group: G, kind: 'panel', p: { x: 100, z: 80, t: 1, see: true, frame: true }, material: 'steel', color: '#9ca3af', specs: () => [['Size', '100 × 80 mm'], ['Opening', '5 mm']], tags: ['grille', 'guard', 'safety'] },
  { id: 'poly_shield', label: 'Polycarbonate shield', group: G, kind: 'panel', p: { x: 100, z: 80, t: 2, see: true }, material: 'polycarbonate', color: '#bae6fd', specs: () => [['Size', '100 × 80 × 2 mm']], tags: ['window', 'guard', 'safety', 'lexan', 'test stand'] },
  { id: 'edge_trim', label: 'Edge trim', group: G, kind: 'strip', p: { length: 200, w: 8, h: 6, soft: true }, material: 'rubber', color: '#111827', specs: () => [['Fits', '1–2 mm sheet edges']], tags: ['edge guard', 'u-channel trim', 'safety'] },
  { id: 'brush_strip', label: 'Brush strip', group: G, kind: 'strip', p: { length: 200, w: 8, h: 4, bristles: 12 }, material: 'aluminium', color: '#a1a1aa', specs: () => [['Bristles', '12 mm']], tags: ['skirt', 'sweeper', 'seal'] },
];
