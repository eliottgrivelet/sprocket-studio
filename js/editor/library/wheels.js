// Wheels, hubs, steering, tracks, suspension and walking-robot legs.
import { part } from './common.js';

const P = part('wheels');
const DIA = (list) => list.map((d) => [d, `${d} mm`, { d }]);
const wspec = (p) => [['Diameter', `${p.d} mm`], ['Width', `${p.w} mm`]];
const link = (id, label, length, specs, tags, x = {}) => P(id, label, 'link', { length, w: 14, t: 3 }, specs, { material: 'aluminium', tags, ...x });

export default [
  P('foam_wheel', 'Foam wheel', 'wheel', { kind: 'foam', w: 20 }, wspec, { opts: { size: DIA([50, 65, 80, 100]) }, material: 'foam', color: '#475569', tags: 'light wheel,foam tyre' }),
  P('pneumatic_wheel', 'Pneumatic tyre and rim', 'wheel', { kind: 'pneumatic', w: 50 }, wspec, { opts: { size: DIA([100, 150, 200, 250]) }, material: 'rubber', tags: 'air tyre,inflatable wheel,tire' }),
  P('solid_wheel', 'Solid tyre wheel', 'wheel', { w: 30 }, wspec, { opts: { size: DIA([60, 80, 100, 125, 150]) }, material: 'rubber', tags: 'solid tire,rubber wheel,puncture-proof' }),
  P('omni_wheel', 'Omni wheel', 'wheel', { kind: 'omni', w: 25 }, wspec, { opts: { size: DIA([48, 60, 100, 127]) }, material: 'aluminium', tags: 'omniwheel,holonomic,omni-directional', tip: 'Grips the way it rolls and slides freely sideways on its little rollers. Attach it to a motor. Three or four of them at angles make a robot that drives in any direction.' }),
  P('mecanum_wheel', 'Mecanum wheel', 'wheel', { kind: 'mecanum', w: 40 }, wspec, { opts: { size: DIA([60, 80, 100, 152]), hand: [['left', 'Left-hand'], ['right', 'Right-hand']] }, material: 'aluminium', tags: 'mecanum,strafe,holonomic', tip: 'Rollers at 45° let a four-wheel robot drive sideways. Use left-hand wheels front-left and back-right, right-hand wheels front-right and back-left. To strafe, run front-left and back-right forward and the other two backward (swap them to strafe the other way).' }),
  P('swivel_caster', 'Swivel caster', 'wheel', { kind: 'caster', w: 18 }, wspec, { opts: { size: DIA([25, 40, 50, 75]) }, material: 'steel', tags: 'castor,swivel wheel' }),
  P('clamping_hub', 'Wheel hub', 'hub', {}, (p) => [['Shaft', `${p.d} mm ${p.kind}`], ['Bolt circle', '4 × M3 on 24 mm']], { opts: { kind: [['clamping', 'Clamping'], ['keyed', 'Keyed'], ['hex', 'Hex']], size: DIA([4, 5, 6, 8, 10]) }, material: 'aluminium', tags: 'mounting hub,hex hub,shaft hub,keyed hub' }),
  P('wheel_nut', 'Wheel nut', 'nut', { style: 'flange', size: 'M4' }, [['Thread', 'M4'], ['Type', 'flanged nyloc']], { tags: 'axle nut,lug nut' }),
  P('steering_knuckle', 'Steering knuckle', 'ubracket', { w: 20, h: 30, t: 3, d: 15 }, [['Axle', '5 mm'], ['Kingpin', '3 mm']], { material: 'aluminium', tags: 'upright,steering hub' }),
  P('kingpin', 'Kingpin', 'pin', { d: 3, length: 25, head: true }, [['Diameter', '3 mm']], { tags: 'steering pin' }),
  P('tie_rod', 'Tie rod', 'linkage', { d: 3, length: 60 }, [['Length', '60 mm adjustable'], ['Ends', 'ball links']], { tags: 'steering link,track rod' }),
  P('servo_saver', 'Servo saver', 'link', { length: 30, w: 12, t: 4 }, [['Fits', '25T servo spline']], { material: 'nylon', tags: 'steering servo,saver' }),
  link('bellcrank', 'Bellcrank', 40, [['Arms', '40 mm at 90°']], 'bell crank,linkage', { p: { kind: 'tri', length: 40, w: 20, t: 3 } }),
  P('steering_rack', 'Steering rack', 'gear', { kind: 'rack', module: 0.8, h: 6, bore: 4, length: 100 }, [['Travel', '±15 mm']], { material: 'nylon', tags: 'rack and pinion steering' }),
  P('differential', 'Differential', 'gear', { kind: 'bevel', teeth: 38, module: 1, h: 10, bore: 5 }, [['Ring gear', '38 teeth'], ['Outputs', '2 × 5 mm']], { material: 'steel', tags: 'diff,axle' }),
  P('cv_joint', 'CV joint', 'ujoint', { d: 12, length: 50 }, [['Angle', 'up to 40°']], { tags: 'constant velocity,drive shaft,dogbone' }),
  P('rubber_track', 'Rubber track', 'belt', { kind: 'track', a: 180, r: 25, t: 4, w: 40 }, [['Width', '40 mm'], ['Length', '520 mm']], { material: 'rubber', tags: 'tank track,crawler,tread' }),
  P('modular_tread', 'Modular tread links', 'belt', { kind: 'track', a: 180, r: 25, t: 5, w: 45 }, [['Pitch', '20 mm'], ['Links', 'snap together']], { material: 'nylon', color: '#27272a', tags: 'tank tread,track links' }),
  P('track_sprocket', 'Track drive sprocket', 'pulley', { kind: 'sprocket', teeth: 12, pitch: 14, bore: 6 }, [['Teeth', '12']], { material: 'nylon', color: '#27272a', tags: 'drive sprocket,tank' }),
  P('track_idler', 'Track idler wheel', 'pulley', { kind: 'v', d: 50, w: 40, bore: 5, idler: true }, [['Diameter', '50 mm']], { material: 'nylon', color: '#27272a', tags: 'idler,tank' }),
  P('bogie_wheel', 'Bogie (road) wheel', 'pulley', { kind: 'v', d: 30, w: 35, bore: 4, idler: true }, [['Diameter', '30 mm']], { material: 'nylon', color: '#27272a', tags: 'road wheel,tank' }),
  P('return_roller', 'Return roller', 'pulley', { kind: 'v', d: 15, w: 35, bore: 3, idler: true }, [['Diameter', '15 mm']], { material: 'nylon', color: '#27272a', tags: 'top roller,tank' }),
  P('track_tensioner', 'Track tensioner', 'block_bearing', { kind: 'support', d: 5 }, [['Adjust', '10 mm']], { material: 'aluminium', tags: 'tensioner,tank' }),
  P('track_guide', 'Track guide', 'strip', { length: 200, w: 10, h: 5 }, [['Length', '200 mm']], { material: 'uhmw', tags: 'slider,tank' }),
  link('control_arm', 'Control arm', 60, [['Length', '60 mm']], 'a-arm,wishbone,suspension arm', { p: { kind: 'tri', length: 60, w: 25, t: 4 } }),
  link('trailing_arm', 'Trailing arm', 90, [['Length', '90 mm']], 'swing arm,suspension'),
  P('anti_roll_bar', 'Anti-roll bar', 'shaft', { d: 2, length: 120 }, [['Wire', '2 mm spring steel']], { tags: 'sway bar,stabiliser' }),
  link('rocker_bogie', 'Rocker-bogie link', 200, [['Length', '200 mm'], ['Pivots', '3']], 'rover,mars rover,rocker,bogie', { p: { length: 200, w: 20, t: 5, kind: 'tri' } }),
  P('bump_stop', 'Bump stop', 'bobbin', { d: 10, h: 10, taper: true, studs: false }, [['Diameter', '10 mm']], { material: 'rubber', tags: 'stop,bumper' }),
  P('servo_bracket', 'Servo / joint bracket', 'ubracket', {}, [['Fits', 'standard servos'], ['Holes', 'horn + bearing side']], { material: 'aluminium', tags: 'u bracket,joint bracket,robot arm bracket,biped bracket' }),
  link('leg_link', 'Hip / knee link', 80, (p) => [['Length', `${p.length} mm`]], 'leg,thigh,shin,biped,quadruped', { opts: { length: [60, 80, 100, 120].map((n) => [n, `${n} mm`]) } }),
  P('leg_tube', 'Leg tube', 'profile', { shape: 'round_tube', w: 12, t: 1, length: 120 }, [['Tube', '12 mm carbon']], { material: 'carbon', tags: 'carbon tube,limb tube' }),
  P('foot_pad', 'Foot pad', 'bobbin', { d: 25, h: 8, taper: true, studs: false }, [['Diameter', '25 mm']], { material: 'silicone', color: '#18181b', tags: 'robot foot,rubber foot,grip pad' }),
  P('toe_bumper', 'Heel / toe pad', 'strip', { length: 40, w: 15, h: 6, soft: true }, [['Size', '40 × 15 mm']], { material: 'rubber', tags: 'toe pad,heel pad' }),
  P('sole_plate', 'Sole plate', 'sheet', { x: 0.08, z: 0.05, t: 0.003 }, [['Size', '80 × 50 mm']], { material: 'aluminium', tags: 'foot plate,biped foot' }),
  P('foot_switch', 'Foot contact switch', 'switch_part', { kind: 'button' }, [['Type', 'momentary, normally open'], ['Use', 'senses ground contact']], { color: '#ef4444', material: 'abs', tags: 'contact sensor,touch switch,ground contact' }),
  P('limb_cover', 'Limb cover', 'cover', { r: 25, length: 80, t: 2 }, [['Length', '80 mm']], { material: 'abs', printed: true, color: '#e5e7eb', tags: 'shell,fairing,armor' }),
  P('damper', 'Shock absorber', 'spring', { kind: 'gas', d: 12, length: 70 }, [['Length', '70 mm'], ['Travel', '20 mm'], ['Fill', 'oil']], { material: 'aluminium', color: '#dc2626', tags: 'damper,shock,coilover,suspension' }),
];
