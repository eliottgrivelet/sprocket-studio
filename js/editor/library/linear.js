// Linear motion, springs and travel sensing.
import { part, lengths } from './common.js';

const P = part('linear');
const LEN = lengths([100, 200, 300, 400, 500, 800]);
const railSpecs = (p) => [['Rail length', `${p.length} mm`], ['Rail width', `${p.w} mm`], ['Usable travel', `${p.length - 45} mm`]];

export default [
  P('linear_rail', 'Miniature linear rail', 'rail', { w: 12, h: 8 }, railSpecs, { opts: { size: [['mgn9', 'MGN9', { w: 9, h: 6.5 }], ['mgn12', 'MGN12', { w: 12, h: 8 }], ['mgn15', 'MGN15', { w: 15, h: 10 }]], length: LEN }, tags: 'mgn12,linear guide,rail and carriage' }),
  P('profile_rail', 'Profile rail', 'rail', { w: 20, h: 18, cl: 60 }, railSpecs, { opts: { size: [['hgr15', 'HGR15', { w: 15, h: 15 }], ['hgr20', 'HGR20', { w: 20, h: 18 }]], length: LEN }, tags: 'hgr20,hiwin,square rail' }),
  P('carriage_block', 'Carriage block', 'rail', { kind: 'carriage', w: 12, h: 8 }, [['Fits', 'MGN12 rail'], ['Holes', '4 × M3']], { tags: 'linear block,mgn12h' }),
  P('supported_rail', 'Supported round rail', 'rail', { kind: 'round', w: 16 }, railSpecs, { opts: { length: LEN }, tags: 'sbr16,round rail' }),
  P('linear_bushing', 'Linear ball bushing', 'collar', { kind: 'split', d: 8, w: 24 }, [['Bore', '8 mm'], ['Size', 'LM8UU']], { tags: 'lm8uu,linear bearing' }),
  P('vslot_wheel', 'V-slot wheel', 'pulley', { kind: 'v', d: 24, w: 11, bore: 5, idler: true }, [['Fits', 'V-slot 2020'], ['Bearing', '625']], { material: 'polycarbonate', color: '#1f2937', tags: 'delrin wheel,v wheel,openbuilds' }),
  P('dovetail_slide', 'Dovetail slide', 'rail', { w: 25, h: 8, length: 60 }, [['Travel', '25 mm'], ['Adjust', 'thumbscrew']], { material: 'aluminium', tags: 'manual stage,xy stage' }),
  P('leadscrew_stage', 'Lead-screw linear stage', 'rail', { length: 250, w: 40, h: 12 }, (p) => [['Travel', `${p.length - 50} mm`], ['Lead', `${p.lead} mm per turn`], ['Motor', 'NEMA 17, 200 steps a turn'], ['Moves', `${(p.lead / 200).toFixed(3)} mm per step`]], { opts: { lead: [[8, '8 mm lead (fast)'], [2, '2 mm lead (strong, precise)']] }, material: 'aluminium', mass: 0.9, tags: 'linear stage,z axis,lead screw stage,cnc axis,actuator',
    motor: (p) => ({ kind: 'stage', steps: 200, lead: (p.lead || 8) / 1000, stroke: ((p.length || 250) - 50) / 1000, maxSpeed: 0.05, mount: [0, 0.012, 0], axis: [1, 0, 0] }),
    tip: 'A carriage on a lead screw with a NEMA 17 on the end. Drive it with an A4988 (choose the stage under "Drives"): every STEP pulse moves the carriage lead ÷ 200, so 0.04 mm with the 8 mm lead. Attach the part the carriage should carry.' }),
  P('lead_screw', 'Lead screw', 'screw_drive', {}, (p) => [['Diameter', `${p.d} mm`], ['Lead', `${p.lead} mm per turn`], ['Length', `${p.length} mm`]], { opts: { size: [['t8', 'T8 (8 mm lead)', { d: 8, lead: 8 }], ['t8x2', 'T8 (2 mm lead)', { d: 8, lead: 2 }], ['tr12', 'Tr12 × 3', { d: 12, lead: 3 }]], length: LEN }, material: 'stainless', supplies: ['dry_lube'], tags: 't8,acme,trapezoidal' }),
  P('lead_nut', 'Lead nut', 'screw_drive', { screw: false, nut: true, d: 8 }, (p) => [['Fits', 'T8 lead screw'], ['Type', p.kind === 'antibacklash' ? 'anti-backlash (sprung)' : 'plain']], { opts: { kind: [['plain', 'Plain'], ['antibacklash', 'Anti-backlash', { spring: true }]] }, material: 'brass', tags: 't8 nut,acme nut' }),
  P('ball_screw', 'Ball screw', 'screw_drive', { d: 16, length: 400 }, [['Size', 'SFU1605'], ['Lead', '5 mm']], { opts: { length: LEN }, tags: 'sfu1605' }),
  P('ball_nut', 'Ball nut', 'screw_drive', { screw: false, nut: true, d: 16, nutColor: '#71717a' }, [['Fits', 'SFU1605']], { tags: 'ballnut' }),
  P('screw_support', 'Screw end support', 'block_bearing', { kind: 'support', d: 10 }, [['Fits', '12 mm end-machined screw'], ['Type', 'BK10 / BF10']], { tags: 'bk10,bf10,end block,bearing end support' }),
  P('belt_stage', 'Belt-driven linear stage', 'rail', { w: 40, h: 40, cl: 70 }, [['Travel', '300 mm'], ['Drive', 'GT2 belt, NEMA 17']], { opts: { length: LEN }, material: 'aluminium', tags: 'linear module,belt actuator,gantry' }),
  P('rack_stage', 'Rack-and-pinion stage', 'gear', { kind: 'rack', module: 1, h: 10, bore: 5, length: 300 }, [['Travel', '250 mm'], ['Module', '1']], { tags: 'linear stage' }),
  P('linear_motor', 'Linear motor', 'rail', { w: 30, h: 15, cl: 50 }, [['Force', '50 N'], ['Speed', 'up to 2 m/s']], { color: '#27272a', tags: 'magnetic linear motor' }),
  P('electric_cylinder', 'Electric cylinder', 'actuator', { d: 40, length: 200, stroke: 100, motor: true }, [['Stroke', '100 mm'], ['Force', '500 N'], ['Drive', 'ball screw']], { material: 'aluminium', tags: 'electric actuator,servo cylinder' }),
  P('telescoping_actuator', 'Telescoping actuator', 'actuator', { d: 30, length: 120, stroke: 150 }, [['Retracted', '120 mm'], ['Extended', '270 mm']], { material: 'aluminium', tags: 'telescopic,mast' }),
  P('drawer_slide', 'Drawer slide', 'rail', { w: 12, h: 35, carriage: false }, [['Length', '300 mm'], ['Load', '20 kg pair']], { opts: { length: lengths([250, 300, 350, 400]) }, tags: 'ball-bearing slide,telescopic slide' }),
  P('nested_tubes', 'Nested tubes', 'shaft', { form: 'hollow', d: 20, length: 300 }, [['Outer', '20 mm'], ['Inner', '16 mm']], { material: 'aluminium', tags: 'telescoping tube,mast' }),
  P('scissor_link', 'Scissor link', 'link', { length: 150, w: 15, t: 3, double: true }, [['Length', '150 mm'], ['Holes', '3 (ends and middle)']], { material: 'aluminium', tags: 'scissor lift,lift' }),
  P('lift_guide', 'Lift guide', 'rail', { kind: 'round', w: 10, length: 300 }, [['Rod', '10 mm']], { tags: 'elevator guide' }),
  P('compression_spring', 'Compression spring', 'spring', {}, (p) => [['Outside', `${p.d} mm`], ['Wire', `${p.wire} mm`], ['Free length', `${p.length} mm`]], { opts: { size: [['s', 'Small (6 × 0.6 × 20 mm)', { d: 6, wire: 0.6, length: 20 }], ['m', 'Medium (10 × 1 × 30 mm)', { d: 10, wire: 1, length: 30 }], ['l', 'Large (20 × 2 × 60 mm)', { d: 20, wire: 2, length: 60 }]] }, tags: 'coil spring,spring' }),
  P('extension_spring', 'Extension spring', 'spring', { kind: 'extension', d: 8, wire: 0.8, length: 30 }, [['Outside', '8 mm'], ['Body', '30 mm']], { tags: 'tension spring' }),
  P('torsion_spring', 'Torsion spring', 'spring', { kind: 'torsion', d: 8, wire: 1, length: 25 }, [['Coil', '8 mm'], ['Legs', '25 mm']], { tags: 'return spring' }),
  P('gas_spring', 'Gas spring', 'spring', { kind: 'gas', d: 18, length: 250 }, [['Force', '100 N'], ['Stroke', '100 mm']], { tags: 'gas strut,lid stay' }),
  P('constant_force_spring', 'Constant-force spring', 'spring', { kind: 'constant', d: 20, length: 80, w: 10 }, [['Force', '5 N steady']], { material: 'stainless', tags: 'counterbalance,clock spring' }),
  P('counterweight', 'Counterweight', 'block', { x: 40, y: 20, z: 40 }, (p) => [['Size', '40 × 20 × 40 mm']], { material: 'steel', tags: 'weight,ballast,counterbalance' }),
  P('hard_stop', 'Hard stop', 'block', { x: 15, y: 15, z: 20 }, [['Bolt', 'M5']], { material: 'aluminium', tags: 'end stop,mechanical stop' }),
  P('soft_bumper', 'Soft bumper', 'foot', { d: 12, h: 8, stud: 4 }, [['Thread', 'M4'], ['Diameter', '12 mm']], { material: 'rubber', tags: 'rubber bumper,end stop' }),
  P('inductive_sensor', 'Inductive proximity switch', 'switch_part', { kind: 'barrel' }, [['Body', 'M12'], ['Senses', 'metal within 4 mm'], ['Supply', '6–36 V']], { color: '#f97316', material: 'steel', tags: 'proximity sensor,lj12a3,metal detector,homing' }),
  P('slot_sensor', 'Optical interrupter', 'switch_part', { kind: 'slot' }, [['Slot', '10 mm'], ['Output', 'digital']], { color: '#18181b', material: 'abs', tags: 'slot sensor,photo interrupter,optical endstop,optical gate' }),
  P('linear_encoder', 'Linear encoder', 'rail', { w: 10, h: 4, cl: 25 }, (p) => [['Resolution', '5 µm'], ['Type', p.kind === 'magnetic' ? 'magnetic scale' : 'glass scale']], { opts: { kind: [['glass', 'Glass scale'], ['magnetic', 'Magnetic scale']] }, material: 'aluminium', tags: 'scale,dro' }),
  P('linear_pot', 'Linear potentiometer', 'actuator', { d: 12, length: 80, stroke: 50, plastic: true }, [['Travel', '50 mm'], ['Resistance', '10 kΩ']], { color: '#1e293b', material: 'abs', tags: 'displacement sensor,position sensor,slide pot' }),
];
