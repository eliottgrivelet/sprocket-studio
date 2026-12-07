// Shafts, bearings, bushings, collars, couplings, linkage and rotary joints.
import { part, lengths, STOCK_LENGTHS } from './common.js';

const P = part('shafts');
const D = (list) => list.map((d) => [d, `${d} mm`, { d }]);
const BRG = [['623', '623 (3 × 10 × 4 mm)', { id: 3, od: 10, w: 4 }], ['625', '625 (5 × 16 × 5 mm)', { id: 5, od: 16, w: 5 }], ['608', '608 (8 × 22 × 7 mm)', { id: 8, od: 22, w: 7 }],
  ['6001', '6001 (12 × 28 × 8 mm)', { id: 12, od: 28, w: 8 }], ['6202', '6202 (15 × 35 × 11 mm)', { id: 15, od: 35, w: 11 }], ['6805', '6805 (25 × 37 × 7 mm)', { id: 25, od: 37, w: 7 }]];
const brgSpecs = (p) => [['Bore', `${p.id} mm`], ['Outside', `${p.od} mm`], ['Width', `${p.w} mm`], ['Seal', { '2rs': 'rubber, both sides', rubber: 'rubber, both sides', zz: 'metal shields', metal: 'metal shields', open: 'open' }[p.seal] || 'rubber, both sides']];
const SEAL = [['2rs', 'Sealed (2RS)'], ['zz', 'Shielded (ZZ)'], ['open', 'Open']];
const bore = (p) => [['Bore', `${p.d} mm`]];

export default [
  P('shaft', 'Shaft', 'shaft', { d: 8 }, (p) => [['Diameter', `${p.d} mm`], ['Length', `${p.length} mm`], ['Form', p.form]],
    { opts: { form: [['round', 'Round'], ['d', 'D-shaft'], ['keyed', 'Keyed'], ['hex', 'Hex'], ['splined', 'Splined'], ['hollow', 'Hollow'], ['ground', 'Precision ground (h6)']], size: D([3, 4, 5, 6, 8, 10, 12]), length: STOCK_LENGTHS }, materials: ['steel', 'stainless', 'aluminium'], tags: 'axle,rod,d-shaft,hex shaft,linear shaft' }),
  P('stub_axle', 'Stub axle', 'shaft', { d: 8, length: 40 }, [['Diameter', '8 mm'], ['Length', '40 mm'], ['Thread', 'M8 one end']], { tags: 'axle,wheel' }),
  P('ball_bearing', 'Ball bearing', 'bearing', {}, brgSpecs, { opts: { size: BRG, seal: SEAL }, tags: 'radial bearing,608,skateboard bearing,sealed' }),
  P('flanged_bearing', 'Flanged bearing', 'bearing', { flange: true }, brgSpecs, { opts: { size: BRG.slice(0, 4), seal: SEAL }, tags: 'flange bearing,wheel bearing,f608' }),
  P('roller_bearing', 'Roller bearing', 'bearing', { id: 20, od: 47, w: 14, seal: 'open' }, [['Bore', '20 mm'], ['Outside', '47 mm'], ['Load', 'heavy radial']], { tags: 'cylindrical roller' }),
  P('needle_bearing', 'Needle bearing', 'bearing', { id: 8, od: 12, w: 10, seal: 'open' }, [['Bore', '8 mm'], ['Outside', '12 mm'], ['Width', '10 mm']], { tags: 'hk0810,thin bearing' }),
  P('thrust_bearing', 'Thrust bearing', 'bearing', { kind: 'thrust', id: 10, od: 24, w: 9 }, [['Bore', '10 mm'], ['Outside', '24 mm'], ['Load', 'along the shaft']], { tags: 'axial bearing,turntable' }),
  P('angular_bearing', 'Angular-contact bearing', 'bearing', { id: 15, od: 35, w: 11 }, [['Bore', '15 mm'], ['Outside', '35 mm'], ['Use', 'in opposed pairs']], { tags: '7202,spindle,opposed bearings' }),
  P('crossed_roller_bearing', 'Crossed-roller bearing', 'bearing', { id: 50, od: 80, w: 13, seal: 'metal' }, [['Bore', '50 mm'], ['Outside', '80 mm'], ['Use', 'robot arm joints']], { tags: 'joint bearing,arm,rotary table' }),
  P('slewing_bearing', 'Slewing bearing', 'bearing', { id: 100, od: 160, w: 20, teeth: true }, [['Bore', '100 mm'], ['Outside', '160 mm'], ['Gear', 'external teeth']], { tags: 'slewing ring,turntable,crane' }),
  P('pillow_block', 'Pillow block', 'block_bearing', {}, bore, { opts: { size: D([8, 10, 12, 15, 20]) }, material: 'steel', color: '#71717a', tags: 'kp08,ucp,bearing block' }),
  P('flange_block', 'Flange block', 'block_bearing', { kind: 'flange' }, bore, { opts: { size: D([8, 10, 12, 15, 20]) }, color: '#71717a', tags: 'kfl08,ucf,bearing flange' }),
  P('bearing_housing', 'Bearing housing', 'block_bearing', { kind: 'flange', d: 8 }, [['Fits', '608 bearings']], { material: 'aluminium', tags: 'bearing holder' }),
  P('bearing_spacer', 'Bearing spacer', 'collar', { kind: 'split', d: 8, w: 3 }, [['Bore', '8 mm'], ['Width', '3 mm']], { material: 'aluminium', tags: 'spacer,shim' }),
  P('shaft_support', 'Shaft support', 'block_bearing', { kind: 'support' }, bore, { opts: { size: D([8, 10, 12, 16]) }, material: 'aluminium', tags: 'sk8,shaft holder,linear rod' }),
  P('eccentric_mount', 'Eccentric bearing mount', 'collar', { kind: 'clamp', d: 5, w: 6 }, [['Offset', '0.8 mm adjustable']], { material: 'aluminium', tags: 'eccentric spacer,v-slot,belt tension' }),
  P('bronze_bushing', 'Oil-impregnated bronze bushing', 'collar', { kind: 'split', w: 10 }, bore, { opts: { size: D([3, 4, 5, 6, 8, 10, 12]) }, material: 'brass', tags: 'oilite,sintered,sleeve,bush' }),
  P('polymer_bushing', 'Polymer bushing', 'collar', { kind: 'split', w: 10 }, bore, { opts: { size: D([4, 5, 6, 8, 10, 12]) }, material: 'nylon', color: '#f5f5f4', tags: 'igus,iglidur,plastic bush' }),
  P('flanged_bushing', 'Flanged bushing', 'bearing', { seal: 'open', flange: true, w: 8 }, (p) => [['Bore', `${p.id} mm`]], { opts: { size: [[4, '4 mm', { id: 4, od: 6 }], [6, '6 mm', { id: 6, od: 8 }], [8, '8 mm', { id: 8, od: 10 }], [10, '10 mm', { id: 10, od: 12 }]] }, material: 'brass', tags: 'flange bush' }),
  P('sleeve_bushing', 'Sleeve bushing', 'collar', { kind: 'split', w: 12 }, bore, { opts: { size: D([4, 6, 8, 10, 12]) }, material: 'brass', tags: 'plain bearing,bush' }),
  P('spherical_bearing', 'Spherical plain bearing', 'linkage', { kind: 'rod_end', d: 5, length: 10 }, [['Bore', '5 mm'], ['Tilt', '±12°']], { tags: 'ge5,self-aligning' }),
  P('shaft_collar', 'Shaft collar', 'collar', {}, (p) => [['Bore', `${p.d} mm`], ['Type', p.kind]], { opts: { kind: [['setscrew', 'Set-screw'], ['clamp', 'Clamping'], ['split', 'Two-piece split']], size: D([3, 4, 5, 6, 8, 10, 12, 15]) }, tags: 'collar,stop,retainer' }),
  P('shaft_key', 'Shaft key', 'block', { x: 12, y: 3, z: 3 }, [['Size', '3 × 3 × 12 mm']], { tags: 'woodruff,keyway' }),
  P('key_stock', 'Key stock', 'profile', { shape: 'flat', w: 3, t: 3, length: 300 }, [['Section', '3 × 3 mm'], ['Length', '300 mm']], { tags: 'keyway,bar' }),
  P('taper_lock_bushing', 'Taper-lock bushing', 'collar', { kind: 'clamp', d: 12, w: 20 }, [['Bore', '12 mm'], ['Series', '1008']], { material: 'steel', tags: 'taper bush,pulley hub' }),
  P('shaft_nut', 'Shaft (bearing) nut', 'nut', { style: 'flange', size: 'M8' }, [['Thread', 'M12 × 1 fine'], ['Locks', 'with a tab washer']], { tags: 'lock nut,km nut' }),
  P('coupling', 'Shaft coupling', 'coupling', {}, (p) => [['Type', p.kind], ['Bores', p.bores]], { opts: { kind: [['beam', 'Beam (flexible)'], ['rigid', 'Rigid'], ['jaw', 'Jaw (spider)'], ['bellows', 'Bellows'], ['oldham', 'Oldham']], bores: [['5-8', '5 mm to 8 mm'], ['5-5', '5 mm to 5 mm'], ['6-8', '6 mm to 8 mm'], ['8-8', '8 mm to 8 mm']] }, material: 'aluminium', tags: 'motor coupler,flexible coupling,lead screw coupler' }),
  P('universal_joint', 'Universal joint', 'ujoint', {}, [['Bores', '6 mm'], ['Angle', 'up to 45°']], { tags: 'u-joint,cardan' }),
  P('flexible_shaft', 'Flexible shaft', 'hose', { d: 4, length: 300, wall: 1.5 }, [['Diameter', '4 mm'], ['Length', '300 mm']], { color: '#18181b', tags: 'drive cable' }),
  P('rod_end', 'Rod end', 'linkage', { kind: 'rod_end' }, [['Thread', 'M6'], ['Bore', '6 mm']], { tags: 'heim joint,rose joint' }),
  P('ball_joint', 'Ball joint', 'linkage', { kind: 'ball', d: 5, length: 20 }, [['Ball', '10 mm'], ['Thread', 'M5']], { tags: 'ball link,steering' }),
  P('clevis', 'Clevis', 'linkage', { kind: 'clevis', d: 6 }, [['Pin', '6 mm'], ['Thread', 'M6']], { tags: 'fork end,actuator end' }),
  P('turnbuckle', 'Turnbuckle', 'linkage', { kind: 'turnbuckle', d: 5, length: 70 }, [['Thread', 'M5 left and right'], ['Length', '70 mm']], { tags: 'tensioner,adjuster' }),
  P('linkage_rod', 'Linkage rod', 'linkage', { d: 3, length: 100 }, (p) => [['Length', `${p.length} mm`], ['Ends', 'ball links']], { opts: { length: lengths([50, 75, 100, 150, 200]).map(([v, l]) => [v, l, { length: v }]) }, tags: 'pushrod,tie rod' }),
  P('hinge_pin', 'Hinge pin', 'pin', { d: 4, length: 40, head: true }, [['Diameter', '4 mm'], ['Length', '40 mm']], { tags: 'pivot pin' }),
  P('turntable_bearing', 'Turntable (lazy Susan) bearing', 'bearing', { kind: 'thrust', id: 60, od: 100, w: 8 }, [['Size', '100 mm square plate'], ['Load', '~100 kg']], { tags: 'lazy susan,rotating base,turntable' }),
  P('slip_ring', 'Slip ring', 'can', { d: 22, length: 20, hollow: true, wires: '#ef4444', plastic: true }, [['Circuits', '6'], ['Current', '2 A per circuit'], ['Use', 'wires through a spinning joint']], { color: '#e5e7eb', tags: 'rotary joint,continuous rotation,wires' }),
  P('rotary_union', 'Rotary union', 'can', { d: 20, length: 35, shaft: 8 }, [['Ports', '1/8 BSP'], ['Medium', 'air or water']], { material: 'brass', tags: 'rotary joint,swivel,air' }),
];
