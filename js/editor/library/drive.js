// Gears, belts, chains, cables, brakes and clutches.
import { part } from './common.js';

const P = part('drive');
const MOD = [[0.5, 'Module 0.5'], [0.8, 'Module 0.8'], [1, 'Module 1'], [1.5, 'Module 1.5'], [2, 'Module 2']].map(([v, l]) => [v, l, { module: v }]);
const TEETH = [12, 16, 20, 24, 30, 36, 40, 48, 60].map((t) => [t, `${t} teeth`, { teeth: t }]);
const gearSpecs = (p) => [['Module', `${p.module}`], ['Teeth', `${p.teeth}`], ['Pitch diameter', `${p.teeth * p.module} mm`], ['Face width', `${p.h} mm`], ['Bore', `${p.bore} mm`]];
const gopts = { teeth: TEETH, size: MOD };
const g = (id, label, kind, tags, extra = {}) => P(id, label, 'gear', { kind, h: 6, bore: 5 }, gearSpecs, { opts: gopts, materials: ['steel', 'brass', 'nylon', 'pla'], supplies: ['gear_grease'], tags, ...extra });
const box = (id, label, kind, specs, tags, p = {}, x = {}) => P(id, label, 'gearbox', { kind, ...p }, specs, { tags, color: '#52525b', ...x });
const RATIO = [3, 5, 10, 20, 50, 100].map((r) => [r, `${r}:1`]);
const GT2_LEN = [200, 300, 400, 610, 1000].map((n) => [n, `${n} mm loop`, { a: (n - 63) / 2 }]);

export default [
  g('spur_gear', 'Spur gear (stock)', undefined, 'gear,pinion,cog'),
  g('helical_gear', 'Helical gear', undefined, 'gear,quiet gear'),
  g('bevel_gear', 'Bevel gear', 'bevel', 'gear,right angle'),
  g('miter_gear', 'Miter gear', 'bevel', 'bevel gear,1:1 right angle'),
  g('worm_gear', 'Worm and wheel', 'worm', 'worm drive,self-locking'),
  g('planetary_set', 'Planetary gear set', 'planetary', 'sun gear,planet gears,epicyclic'),
  g('ring_gear', 'Ring (internal) gear', 'ring', 'internal gear,annulus'),
  P('rack_pinion', 'Rack and pinion', 'gear', { kind: 'rack', module: 1, h: 8, bore: 5, length: 200 }, [['Module', '1'], ['Rack length', '200 mm'], ['Pinion', '16 teeth']], { materials: ['steel', 'nylon', 'pla'], tags: 'gear rack,linear gear' }),
  box('planetary_gearbox', 'Planetary gearbox', 'planetary', (p) => [['Ratio', `${p.ratio}:1`], ['Fits', 'NEMA 17 or 36 mm motors'], ['Output shaft', '8 mm']], 'gearhead,reducer,planetary reducer', { d: 42, length: 40 }, { opts: { ratio: RATIO } }),
  box('right_angle_gearbox', 'Right-angle gearbox', 'rightangle', [['Ratio', '1:1'], ['Shafts', '8 mm']], 'angle drive,90 degree'),
  box('worm_reducer', 'Worm reducer', 'worm', [['Ratio', '30:1'], ['Self-locking', 'yes']], 'worm gearbox', { d: 50 }),
  box('cycloidal_reducer', 'Cycloidal reducer', 'cycloidal', [['Ratio', '30:1'], ['Backlash', 'very low']], 'cycloidal drive,robot joint', { d: 70, length: 35 }),
  box('strain_wave_reducer', 'Strain-wave reducer', 'strainwave', [['Ratio', '100:1'], ['Backlash', 'near zero']], 'harmonic drive,robot arm joint', { d: 60, length: 30 }),
  P('timing_belt', 'Timing belt', 'belt', { w: 6, r: 6, t: 1.4 }, (p) => [['Profile', p.profile.toUpperCase()], ['Width', `${p.w} mm`], ['Length', `${p.size} mm`]], { opts: { profile: [['gt2', 'GT2 (2 mm)', { w: 6 }], ['htd5', 'HTD 5M', { w: 15, t: 3.5 }], ['t5', 'T5', { w: 10, t: 2.2 }]], size: GT2_LEN }, material: 'rubber', tags: 'gt2 belt,htd,closed loop belt' }),
  P('timing_pulley', 'Timing pulley', 'pulley', { d: 12, w: 7 }, (p) => [['Teeth', `${p.size}`], ['Bore', `${p.bore} mm`], ['Profile', 'GT2']], { opts: { size: [[16, '16 teeth', { d: 9.7 }], [20, '20 teeth', { d: 12.2 }], [36, '36 teeth', { d: 22.9 }], [60, '60 teeth', { d: 38.2 }]], bore: [[5, '5 mm'], [6, '6 mm'], [8, '8 mm']] }, material: 'aluminium', tags: 'gt2 pulley,flanged pulley,belt pulley' }),
  P('idler_pulley', 'Idler pulley', 'pulley', { d: 12, w: 7, bore: 3, idler: true }, [['Bore', '3 mm (bearing)'], ['Profile', 'GT2 toothed or smooth']], { material: 'aluminium', tags: 'idler,belt idler' }),
  P('belt_clamp', 'Belt clamp', 'block', { x: 20, y: 6, z: 12 }, [['Fits', 'GT2 6 mm belt']], { material: 'aluminium', tags: 'belt holder' }),
  P('belt_tensioner', 'Belt tensioner', 'block_bearing', { kind: 'support', d: 5 }, [['Adjust', '15 mm travel']], { material: 'aluminium', tags: 'tensioner,belt tension' }),
  P('v_belt', 'V-belt', 'belt', { w: 10, r: 25, t: 8, a: 200 }, [['Section', 'Z / 10 mm'], ['Length', '600 mm']], { material: 'rubber', tags: 'vee belt' }),
  P('flat_belt', 'Flat belt', 'belt', { w: 20, r: 20, t: 1.5, a: 200 }, [['Width', '20 mm'], ['Length', '550 mm']], { material: 'rubber', tags: 'conveyor belt,flat drive' }),
  P('round_belt', 'Round belt', 'belt', { w: 5, r: 15, t: 5, a: 100 }, [['Diameter', '5 mm'], ['Material', 'polyurethane']], { material: 'rubber', color: '#f97316', tags: 'o-ring belt,urethane belt' }),
  P('v_pulley', 'V / round-belt pulley', 'pulley', { kind: 'v', d: 40, w: 12, bore: 8 }, [['Diameter', '40 mm'], ['Bore', '8 mm']], { material: 'aluminium', tags: 'sheave,grooved pulley' }),
  P('roller_chain', 'Roller chain', 'belt', { kind: 'chain', w: 5, r: 15, t: 4, a: 200 }, [['Size', '#25 (1/4")'], ['Length', '1 m']], { material: 'steel', supplies: ['chain_lube'], tags: 'chain,25 chain,35 chain' }),
  P('sprocket', 'Sprocket', 'pulley', { kind: 'sprocket', pitch: 6.35, bore: 8 }, (p) => [['Teeth', `${p.teeth}`], ['Chain', '#25']], { opts: { teeth: [10, 15, 20, 30, 40].map((t) => [t, `${t} teeth`]) }, material: 'steel', tags: 'chain sprocket,chain gear' }),
  P('master_link', 'Master link', 'clip', { r: 3, wire: 1 }, [['Fits', '#25 chain']], { material: 'steel', tags: 'connecting link,chain link' }),
  P('chain_tensioner', 'Chain tensioner', 'pulley', { kind: 'sprocket', teeth: 12, pitch: 6.35, bore: 5 }, [['Fits', '#25 chain']], { material: 'nylon', tags: 'chain idler' }),
  P('chain_guide', 'Chain guide', 'strip', { length: 150, w: 10, h: 6 }, [['Length', '150 mm']], { material: 'uhmw', tags: 'chain slider,wear strip' }),
  P('chain_guard', 'Chain guard', 'cover', { r: 30, length: 150, t: 1.5 }, [['Length', '150 mm']], { material: 'aluminium', tags: 'chain cover,guard' }),
  P('wire_rope', 'Wire rope', 'spool', { d: 40, w: 25 }, [['Diameter', '1.5 mm'], ['Length', '10 m']], { color: '#a1a1aa', material: 'stainless', tags: 'steel cable,wire cable' }),
  P('synthetic_cord', 'Synthetic cord', 'spool', { d: 40, w: 25 }, [['Type', 'Dyneema'], ['Diameter', '1 mm'], ['Breaking load', '~100 kg']], { color: '#f8fafc', material: 'hdpe', tags: 'dyneema,spectra,braided line,string' }),
  P('cable_drum', 'Cable drum', 'pulley', { kind: 'drum', d: 30, w: 30, bore: 8 }, [['Diameter', '30 mm'], ['Holds', '2 m of 1 mm cord']], { material: 'aluminium', tags: 'winch drum,spool' }),
  P('capstan', 'Capstan', 'pulley', { kind: 'capstan', d: 20, w: 25, bore: 6 }, [['Diameter', '20 mm']], { material: 'aluminium', tags: 'capstan drive,cable drive' }),
  P('sheave', 'Sheave', 'pulley', { kind: 'sheave', d: 30, w: 8, bore: 3, idler: true }, [['Diameter', '30 mm'], ['Groove', '2 mm rope']], { material: 'nylon', tags: 'rope pulley,cable pulley' }),
  P('cable_clamp', 'Wire-rope clamp', 'ubolt', { size: 'M4', w: 10, length: 18 }, [['Fits', '2–3 mm rope']], { tags: 'rope clip,cable clip,ferrule' }),
  P('bowden_cable', 'Bowden cable', 'hose', { d: 5, length: 500, wall: 1.5 }, [['Outer', '5 mm housing'], ['Inner', '1.5 mm cable']], { color: '#18181b', material: 'steel', tags: 'cable housing,push pull cable,brake cable' }),
  P('friction_brake', 'Friction brake', 'can', { d: 40, length: 12, shaft: 8 }, [['Holding torque', '1 N·m adjustable']], { tags: 'brake disc' }),
  P('em_brake', 'Electromagnetic holding brake', 'can', { d: 40, length: 25, hollow: true, wires: '#ef4444' }, [['Voltage', '24 V'], ['Holding torque', '1 N·m'], ['Holds', 'when power is off']], { color: '#18181b', tags: 'motor brake,fail-safe brake' }),
  P('slip_clutch', 'Slip clutch', 'can', { d: 30, length: 20, shaft: 6 }, [['Slips at', '0.5 N·m adjustable']], { tags: 'friction clutch,overload' }),
  P('one_way_clutch', 'One-way clutch', 'bearing', { id: 8, od: 22, w: 12, seal: 'metal' }, [['Bore', '8 mm'], ['Locks', 'one direction']], { tags: 'sprag clutch,freewheel,ratchet bearing' }),
  P('torque_limiter', 'Torque limiter', 'can', { d: 35, length: 22, shaft: 8, flange: true }, [['Slips at', '2 N·m adjustable']], { tags: 'overload clutch' }),
  P('shear_pin', 'Shear pin', 'pin', { d: 3, length: 16 }, [['Breaks at', 'set load to protect a drive']], { material: 'brass', tags: 'breakaway pin,fuse pin' }),
  P('grease_fitting', 'Grease fitting', 'standoff', { size: 'M6', length: 8 }, [['Thread', 'M6'], ['Type', 'Zerk']], { material: 'brass', tags: 'zerk,grease nipple' }),
];
