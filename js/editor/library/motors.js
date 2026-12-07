// Motors and actuators (looks, weight and spec sheet; the ones that move in Test are the
// built-in motors and the simulated parts).
import { part } from './common.js';

const P = part('motors');
const V = (list) => list.map((v) => [v, `${v} V`]);
const NEMA = [['14', 'NEMA 14 (35 mm)', { d: 35, length: 34, shaft: 5 }], ['17', 'NEMA 17 (42 mm)', { d: 42, length: 40, shaft: 5 }], ['23', 'NEMA 23 (57 mm)', { d: 57, length: 56, shaft: 8 }]];

export default [
  P('bldc_inrunner', 'Brushless inrunner', 'motor', { d: 28, length: 50, shaft: 3.17 }, [['Kv', '3500 rpm/V'], ['Voltage', '7.4–11.1 V'], ['Needs', 'an ESC']], { color: '#2563eb', material: 'aluminium', tags: 'bldc,rc car motor,brushless' }),
  P('bldc_outrunner', 'Brushless outrunner', 'motor', { kind: 'outrunner', d: 28, length: 30, shaft: 3.17 }, (p) => [['Kv', `${p.size} rpm/V`], ['Voltage', '7.4–14.8 V'], ['Needs', 'an ESC']], { opts: { size: [[920, '2212 920 Kv'], [1400, '2207 1400 Kv', { d: 28, length: 26 }], [2300, '2306 2300 Kv', { d: 28, length: 24 }]] }, color: '#dc2626', material: 'aluminium', tags: 'bldc,drone motor,brushless,quadcopter' }),
  P('nema17', 'NEMA stepper motor', 'motor', { kind: 'nema' }, (p) => [['Frame', `NEMA ${p.size}`], ['Step angle', '1.8° (200 steps/turn)'], ['Current', '1.5 A per phase'], ['Shaft', `${p.shaft} mm`]], { opts: { size: NEMA }, tags: 'nema 17,stepper,step motor,3d printer motor' }),
  P('closed_loop_stepper', 'Closed-loop stepper', 'motor', { kind: 'nema', d: 42, length: 48, shaft: 5, encoder: true }, [['Frame', 'NEMA 17'], ['Encoder', '1000 line']], { tags: 'servo stepper,hybrid servo' }),
  P('smart_servo', 'Smart bus servo', 'motor', { kind: 'bus' }, [['Torque', '15 kg·cm'], ['Bus', 'half-duplex serial, daisy-chain'], ['Feedback', 'position, load, temperature']], { color: '#18181b', material: 'abs', tags: 'dynamixel-style,serial servo,feetech,robot joint,smart actuator' }),
  P('industrial_servo', 'Industrial servo motor', 'motor', { kind: 'nema', d: 60, length: 90, shaft: 14, encoder: true }, [['Power', '200 W'], ['Speed', '3000 rpm'], ['Needs', 'a servo drive']], { color: '#1e293b', tags: 'ac servo' }),
  P('linear_actuator', 'Electric linear actuator', 'actuator', { d: 25, length: 150, stroke: 100, motor: true, eyes: true }, (p) => [['Stroke', `${p.stroke} mm`], ['Force', '200 N'], ['Speed', '10 mm/s'], ['Voltage', '12 V']], { opts: { stroke: [50, 100, 150, 200].map((s) => [s, `${s} mm`]) }, material: 'aluminium', tags: 'linear actuator,electric ram' }),
  P('solenoid', 'Solenoid', 'actuator', { d: 18, length: 30, stroke: 10 }, [['Voltage', '12 V'], ['Stroke', '10 mm'], ['Type', 'push-pull']], { tags: 'push solenoid,pull solenoid,plunger' }),
  P('voice_coil', 'Voice-coil actuator', 'can', { d: 30, length: 25, shaft: 6, shaftL: 8 }, [['Stroke', '6 mm'], ['Force', '10 N']], { color: '#27272a', tags: 'vca' }),
  P('piezo_actuator', 'Piezo actuator', 'block', { x: 10, y: 10, z: 10 }, [['Stroke', '10 µm'], ['Voltage', '0–150 V']], { material: 'abs', color: '#f5f5f4', tags: 'piezo stack' }),
  P('pneumatic_cylinder', 'Pneumatic cylinder', 'actuator', { d: 20, length: 90, stroke: 50, ports: true, eyes: true }, (p) => [['Bore', '20 mm'], ['Stroke', '50 mm'], ['Type', p.kind === 'single' ? 'single-acting (spring return)' : 'double-acting']], { opts: { kind: [['double', 'Double-acting'], ['single', 'Single-acting']] }, material: 'aluminium', tags: 'air cylinder,air ram,piston' }),
  P('hydraulic_cylinder', 'Hydraulic cylinder', 'actuator', { d: 32, length: 160, stroke: 100, ports: true, eyes: true }, [['Bore', '32 mm'], ['Stroke', '100 mm'], ['Pressure', 'up to 160 bar']], { tags: 'hydraulic ram' }),
  P('motor_bracket', 'Motor bracket', 'corner', { a: 42, b: 42, w: 42, t: 4 }, [['Fits', 'NEMA 17 or 37 mm gearmotors']], { material: 'aluminium', tags: 'motor mount,stepper mount' }),
  P('encoder_disc', 'Encoder disc', 'gear', { teeth: 20, module: 1, h: 1, bore: 4, metal: false }, [['Slots', '20']], { material: 'abs', color: '#18181b', tags: 'encoder wheel,slotted disc' }),
  P('hall_sensor', 'Hall sensor', 'module', { x: 20, z: 15, chip: [4, 3, 2], pins: 3 }, [['Senses', 'magnets'], ['Output', 'digital']], { material: 'fibreglass', color: '#18181b', tags: 'a3144,magnetic sensor,hall effect' }),
  P('motor_fan', 'Motor cooling fan', 'fan', { size: 30, t: 8 }, [['Size', '30 mm'], ['Voltage', '5 V']], { material: 'abs', color: '#27272a', tags: 'fan' }),
  P('motor_thermistor', 'Motor thermistor', 'module', { x: 8, z: 4, board: '#18181b' }, [['Type', 'NTC 10 kΩ'], ['Use', 'glue to a motor can']], { material: 'abs', tags: 'temperature sensor,ntc' }),
  P('shaft_adapter', 'Shaft adapter', 'collar', { kind: 'clamp', d: 5, w: 15 }, [['From', '5 mm'], ['To', '8 mm']], { material: 'aluminium', tags: 'axle adapter,shaft reducer' }),
  P('limit_switch', 'Limit switch', 'switch_part', {}, [['Type', 'microswitch with lever'], ['Contacts', 'NO and NC']], { color: '#18181b', material: 'abs', tags: 'microswitch,endstop,bump switch,part-present switch' }),
  P('fsr', 'Force-sensing resistor', 'sheet', { x: 0.018, z: 0.018, t: 0.0005 }, [['Pad', '18 mm round'], ['Range', '0.2–20 N'], ['Output', 'resistance drops as you press']], { material: 'fibreglass', color: '#18181b', tags: 'fsr,pressure sensor,force sensor,fingertip sensor' }),
];
