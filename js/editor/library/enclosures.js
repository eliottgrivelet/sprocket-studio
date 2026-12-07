// Enclosures, seals, weatherproofing, cooling and panel hardware.
import { part } from './common.js';

const P = part('enclosures');

export default [
  P('project_box', 'Project box', 'enclosure', {}, (p) => [['Outside', `${p.x} × ${p.z} × ${p.y} mm`], ['Type', { abs: 'ABS plastic', aluminium: 'aluminium', sealed: 'gasketed, IP65' }[p.kind]]], { opts: { kind: [['abs', 'ABS plastic'], ['aluminium', 'Aluminium', { metal: true }], ['sealed', 'Gasketed (IP65)', { gasket: true }]], size: [['s', '100 × 60 × 25 mm', { x: 100, z: 60, y: 25 }], ['m', '150 × 100 × 50 mm', { x: 150, z: 100, y: 50 }], ['l', '200 × 120 × 75 mm', { x: 200, z: 120, y: 75 }]] }, material: 'abs', tags: 'enclosure,junction box,case,electronics box' }),
  P('din_cabinet', 'DIN-rail cabinet', 'enclosure', { x: 200, y: 120, z: 100, din: true, window: true }, [['Rail', '35 mm DIN'], ['Modules', '8']], { material: 'abs', color: '#e5e7eb', tags: 'control box,breaker box' }),
  P('printed_housing', 'Printed housing', 'enclosure', { x: 80, y: 40, z: 60 }, [['Size', '80 × 60 × 40 mm']], { material: 'pla', printed: true, tags: 'custom case,3d printed case' }),
  P('o_ring', 'O-ring', 'seal', { kind: 'oring' }, (p) => [['Inside', `${p.d} mm`], ['Section', `${p.t} mm`]], { opts: { size: [[10, '10 × 1.5 mm', { d: 10, t: 1.5 }], [20, '20 × 2 mm', { d: 20, t: 2 }], [40, '40 × 2.5 mm', { d: 40, t: 2.5 }], [80, '80 × 3 mm', { d: 80, t: 3 }]] }, material: 'rubber', tags: 'oring,seal,gasket' }),
  P('flat_gasket', 'Flat gasket', 'seal', { d: 40, t: 1.5 }, [['Size', '40 mm'], ['Thickness', '1.5 mm']], { material: 'neoprene', tags: 'gasket,seal' }),
  P('gasket_sheet', 'Gasket sheet', 'sheet', { x: 0.15, z: 0.15, t: 0.0015 }, [['Size', '150 × 150 × 1.5 mm']], { material: 'neoprene', tags: 'cut your own gasket' }),
  P('lip_seal', 'Lip (shaft) seal', 'seal', { kind: 'lip', d: 22, t: 2 }, [['Shaft', '8 mm'], ['Outside', '22 mm']], { material: 'rubber', tags: 'oil seal,shaft seal,rotary seal' }),
  P('cable_gland', 'Cable gland', 'seal', { kind: 'gland', d: 16, t: 3 }, (p) => [['Thread', `M${p.size}`], ['Cable', { 12: '3–6.5 mm', 16: '4–8 mm', 20: '6–12 mm' }[p.size]], ['Rating', 'IP68']], { opts: { size: [[12, 'M12', { d: 12 }], [16, 'M16', { d: 16 }], [20, 'M20', { d: 20 }]] }, material: 'nylon', color: '#18181b', tags: 'waterproof bulkhead,cable penetrator,cable entry' }),
  P('sealing_washer', 'Sealing washer', 'washer', { style: 'insulating', size: 'M4' }, [['Type', 'bonded rubber']], { material: 'steel', tags: 'dowty washer,bonded seal' }),
  P('vent_membrane', 'Vent membrane', 'seal', { kind: 'gland', d: 12, t: 2 }, [['Lets', 'air through, keeps water out']], { material: 'nylon', color: '#e5e7eb', tags: 'breather vent,gore vent,pressure vent' }),
  P('axial_fan', 'Axial fan', 'fan', {}, (p) => [['Size', `${p.size} mm`], ['Voltage', '5 or 12 V']], { opts: { size: [30, 40, 60, 80, 120].map((s) => [s, `${s} mm`, { size: s, t: s > 60 ? 25 : 10 }]) }, material: 'abs', color: '#27272a', tags: 'cooling fan,case fan' }),
  P('blower_fan', 'Blower fan', 'fan', { kind: 'blower', size: 50, t: 10 }, [['Size', '50 × 15 mm'], ['Voltage', '12 V']], { material: 'abs', color: '#27272a', tags: 'radial fan,centrifugal fan' }),
  P('heatsink', 'Heatsink', 'heatsink', {}, (p) => [['Size', `${p.x} × ${p.z} × ${p.h} mm`]], { opts: { size: [['s', '20 × 20 × 10 mm', { x: 20, z: 20, h: 10, fins: 6 }], ['m', '40 × 40 × 15 mm', { x: 40, z: 40, h: 15, fins: 10 }], ['l', '100 × 60 × 25 mm', { x: 100, z: 60, h: 25, fins: 16 }]] }, material: 'aluminium', supplies: ['thermal_paste'], tags: 'heat sink,cooler' }),
  P('thermal_pad', 'Thermal pad', 'sheet', { x: 0.02, z: 0.02, t: 0.001 }, [['Size', '20 × 20 × 1 mm'], ['Conductivity', '6 W/m·K']], { material: 'silicone', color: '#60a5fa', tags: 'thermal interface' }),
  P('fan_grill', 'Fan grill', 'fan', { kind: 'grill', size: 40 }, [['Fits', '40 mm fan']], { material: 'steel', tags: 'fan guard,finger guard' }),
  P('intake_filter', 'Intake filter', 'sheet', { x: 0.04, z: 0.04, t: 0.005 }, [['Fits', '40 mm fan']], { material: 'foam', tags: 'dust filter,fan filter' }),
  P('air_duct', 'Air duct', 'cover', { r: 20, length: 60, t: 1.5 }, [['Length', '60 mm']], { material: 'pla', printed: true, tags: 'fan duct,shroud' }),
  P('fan_controller', 'Fan controller', 'module', { x: 30, z: 20, chip: [8, 3, 8], pins: 4 }, [['Channels', '2'], ['Control', 'PWM or temperature']], { material: 'fibreglass', color: '#18181b', tags: 'pwm fan,thermostat' }),
  P('din_rail', 'DIN rail', 'profile', { shape: 'channel', w: 35, h: 7.5, t: 1, length: 300 }, [['Size', '35 × 7.5 mm']], { opts: { length: [100, 200, 300, 500].map((n) => [n, `${n} mm`]) }, material: 'steel', tags: 'top hat rail' }),
  P('wire_duct', 'Wire duct', 'profile', { shape: 'channel', w: 25, h: 25, t: 1.5, length: 300 }, [['Size', '25 × 25 mm'], ['Slots', 'with clip-on lid']], { material: 'abs', color: '#94a3b8', tags: 'trunking,cable duct,slotted duct' }),
  P('mounting_plate', 'Removable mounting plate', 'sheet', { x: 0.14, z: 0.09, t: 0.002 }, [['Fits', '150 × 100 mm box']], { material: 'aluminium', tags: 'back plate,sub-panel' }),
  P('captive_screw', 'Captive panel screw', 'screw', { head: 'pan', size: 'M3', length: 12 }, [['Thread', 'M3'], ['Stays', 'in the panel when undone']], { material: 'stainless', tags: 'panel screw,thumb screw' }),
  P('dust_cover', 'Dust cover', 'panel', { x: 60, z: 40, t: 2 }, [['Size', '60 × 40 mm']], { material: 'abs', tags: 'port cover,cap' }),
  P('bellows_cover', 'Bellows cover', 'bellows', { d: 40, length: 80 }, [['Length', '80 mm compressed to 20 mm']], { material: 'rubber', tags: 'way cover,boot,gaiter,bellows' }),
  P('splash_guard', 'Splash guard', 'panel', { x: 120, z: 60, t: 2, see: true }, [['Size', '120 × 60 mm']], { material: 'polycarbonate', color: '#bae6fd', tags: 'splash shield,mud flap' }),
  P('sun_shield', 'Sun shield', 'panel', { x: 120, z: 120, t: 1.5 }, [['Size', '120 × 120 mm']], { material: 'aluminium', tags: 'sunshade,heat shield' }),
  P('moisture_indicator', 'Humidity indicator card', 'sheet', { x: 0.05, z: 0.03, t: 0.0005 }, [['Shows', '10–60 % RH by colour']], { material: 'plywood', color: '#60a5fa', tags: 'moisture card,humidity card' }),
  P('desiccant', 'Desiccant pack', 'block', { x: 30, y: 5, z: 40 }, [['Holds', '10 g silica gel']], { material: 'hdpe', color: '#f8fafc', tags: 'silica gel,dry pack' }),
];
