// Pneumatics, hydraulics and liquid handling.
import { part } from './common.js';

const P = part('fluids');
const TUBE = [[4, '4 mm'], [6, '6 mm'], [8, '8 mm'], [10, '10 mm']].map(([v, l]) => [v, l, { d: v }]);

export default [
  P('air_compressor', 'Air compressor', 'pump', { kind: 'compressor', size: 80 }, [['Voltage', '12 V'], ['Pressure', 'up to 7 bar']], { material: 'steel', color: '#1d4ed8', tags: 'compressor,air pump' }),
  P('air_tank', 'Air storage tank', 'tank', { d: 60, length: 150 }, [['Volume', '0.3 l'], ['Rated', '10 bar']], { material: 'aluminium', tags: 'reservoir,air tank,pressure vessel' }),
  P('air_regulator', 'Pressure regulator', 'valve', { size: 25, manual: true }, [['Output', '0–7 bar adjustable']], { material: 'aluminium', tags: 'regulator,frl' }),
  P('water_separator', 'Water separator', 'tank', { d: 30, length: 60, clear: true }, [['Port', '1/4 BSP']], { color: '#bae6fd', material: 'polycarbonate', tags: 'filter,moisture trap' }),
  P('pressure_gauge', 'Pressure gauge', 'gauge', {}, [['Range', '0–10 bar'], ['Dial', '40 mm']], { material: 'steel', tags: 'gauge,manometer' }),
  P('solenoid_valve', 'Solenoid valve', 'valve', {}, (p) => [['Voltage', '12 V'], ['Type', p.kind]], { opts: { kind: [['5/2', '5/2 (drives a double-acting cylinder)'], ['3/2', '3/2'], ['2/2', '2/2 water/air on-off']] }, material: 'aluminium', tags: 'air valve,pneumatic valve,water valve' }),
  P('valve_manifold', 'Valve manifold', 'valve', { coils: 4 }, [['Stations', '4'], ['Voltage', '12 V']], { material: 'aluminium', tags: 'valve bank,valve island' }),
  P('silencer', 'Silencer', 'fitting', { kind: 'bulkhead', d: 5 }, [['Thread', '1/8 BSP']], { material: 'brass', tags: 'muffler,exhaust' }),
  P('push_fitting', 'Push-to-connect fitting', 'fitting', {}, (p) => [['Tube', `${p.d} mm`], ['Shape', p.kind]], { opts: { kind: [['straight', 'Straight'], ['elbow', 'Elbow'], ['tee', 'Tee'], ['reducer', 'Reducer']], size: TUBE }, material: 'brass', tags: 'push-in fitting,pneumatic fitting,tee,elbow' }),
  P('pneumatic_tube', 'Pneumatic tubing', 'hose', { length: 300 }, (p) => [['Outside', `${p.d} mm`], ['Material', 'polyurethane']], { opts: { size: TUBE }, material: 'rubber', color: '#2563eb', tags: 'air hose,pu tube,vacuum hose,flexible tubing' }),
  P('flow_control', 'Flow control valve', 'fitting', { kind: 'elbow', d: 6, ringColor: '#64748b' }, [['Adjust', 'needle screw']], { material: 'brass', tags: 'speed controller,needle valve' }),
  P('quick_disconnect', 'Quick disconnect coupler', 'fitting', { d: 6, ringColor: '#d4a72c' }, [['Type', 'push and click']], { material: 'brass', tags: 'quick coupler' }),
  P('check_valve', 'Check valve', 'fitting', { d: 6, ringColor: '#ef4444' }, [['Flow', 'one direction only']], { material: 'brass', tags: 'non-return valve,one-way valve' }),
  P('hydraulic_pump', 'Hydraulic pump', 'pump', { size: 60 }, [['Flow', '1 l/min'], ['Pressure', '100 bar']], { tags: 'gear pump' }),
  P('hydraulic_reservoir', 'Hydraulic reservoir', 'tank', { d: 70, length: 120, box: true }, [['Volume', '1 l']], { tags: 'oil tank' }),
  P('directional_valve', 'Directional valve', 'valve', { size: 30, manual: true }, [['Positions', '3'], ['Control', 'lever']], { tags: 'spool valve,control valve' }),
  P('relief_valve', 'Relief valve', 'fitting', { kind: 'tee', d: 8, ringColor: '#ef4444' }, [['Opens at', 'set pressure']], { material: 'brass', tags: 'safety valve,pressure relief' }),
  P('hydraulic_filter', 'Hydraulic filter', 'tank', { d: 50, length: 100 }, [['Element', '25 µm']], { tags: 'oil filter' }),
  P('hydraulic_hose', 'Hydraulic hose', 'hose', { d: 12, length: 500, wall: 3, ends: true }, [['Rated', '200 bar'], ['Ends', 'crimped fittings']], { material: 'rubber', tags: 'high pressure hose' }),
  P('peristaltic_pump', 'Peristaltic pump', 'pump', { kind: 'peristaltic', size: 35 }, [['Voltage', '12 V'], ['Flow', '100 ml/min']], { material: 'abs', color: '#e5e7eb', tags: 'dosing pump,liquid pump' }),
  P('diaphragm_pump', 'Diaphragm pump', 'pump', { size: 40 }, [['Voltage', '12 V'], ['Flow', '2 l/min']], { material: 'abs', color: '#18181b', tags: 'water pump,miniature pump,mini pump' }),
  P('centrifugal_pump', 'Centrifugal pump', 'pump', { size: 40 }, [['Voltage', '12 V'], ['Flow', '8 l/min']], { material: 'abs', color: '#2563eb', tags: 'water pump,submersible' }),
  P('water_reservoir', 'Liquid reservoir', 'tank', { d: 80, length: 120, box: true, clear: true }, [['Volume', '1 l']], { material: 'polycarbonate', color: '#bae6fd', tags: 'water tank,bottle' }),
  P('drip_tray', 'Drip tray', 'tray', { x: 150, z: 100, h: 15 }, [['Size', '150 × 100 mm']], { material: 'abs', tags: 'tray,spill tray' }),
  P('pinch_valve', 'Pinch valve', 'valve', { size: 18 }, [['Fits', '6 mm silicone tube']], { material: 'abs', tags: 'tube valve' }),
  P('bulkhead_fitting', 'Bulkhead fitting', 'fitting', { kind: 'bulkhead', d: 6 }, [['Seals', 'through a wall']], { material: 'brass', tags: 'tank fitting,through-wall' }),
  P('hose_clamp', 'Hose clamp', 'fitting', { kind: 'clamp', d: 8 }, (p) => [['Range', `${p.d * 2}–${p.d * 2 + 6} mm`]], { opts: { size: [[6, 'Small'], [8, 'Medium'], [12, 'Large']].map(([v, l]) => [v, l, { d: v }]) }, material: 'stainless', tags: 'jubilee clip,worm clamp' }),
  P('pickup_strainer', 'Pickup strainer', 'fitting', { kind: 'strainer', d: 5 }, [['Fits', '6 mm tube']], { material: 'stainless', tags: 'inlet filter' }),
];
