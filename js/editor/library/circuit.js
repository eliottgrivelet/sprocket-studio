// Prototyping boards and circuit components.
import { epart } from './common.js';

const P = epart('circuit');
const c = (id, label, p, specs, tags, x = {}) => P(id, label, 'component', p, specs, { tags, mass: 0.0005, ...x });
const BANDS = { 220: ['#ef4444', '#ef4444', '#a16207'], 1000: ['#a16207', '#18181b', '#ef4444'], 10000: ['#a16207', '#18181b', '#f97316'], 100000: ['#a16207', '#18181b', '#eab308'] };
const ICS = { gate: 'Logic gates (74HC00)', buffer: 'Buffer (74HC125)', schmitt: 'Schmitt trigger (74HC14)', shift: 'Shift register (74HC595)', 555: '555 timer', opamp: 'Op-amp (LM358)', comparator: 'Comparator (LM393)', eeprom: 'EEPROM (24LC256)', flash: 'Flash memory (W25Q)' };
const ohms = (v) => (v >= 1000 ? `${v / 1000} kΩ` : `${v} Ω`);

export default [
  P('breadboard', 'Solderless breadboard', 'pack', { x: 165, y: 9, z: 55 }, (p) => [['Holes', p.size === 'half' ? '400' : '830'], ['Pitch', '2.54 mm']], { opts: { size: [['full', 'Full size'], ['half', 'Half size', { x: 82 }]] }, material: 'abs', color: '#f8fafc', mass: 0.06, tags: 'breadboard,protoboard' }),
  P('perfboard', 'Perfboard', 'board', { x: 70, z: 50, pcb: '#a16207' }, (p) => [['Type', p.kind === 'strip' ? 'stripboard (copper rows)' : 'perfboard (pads)'], ['Pitch', '2.54 mm']], { opts: { kind: [['perf', 'Perfboard'], ['strip', 'Stripboard']] }, mass: 0.01, tags: 'protoboard,veroboard,stripboard' }),
  P('proto_shield', 'Prototype shield', 'board', { x: 68, z: 53, header: 16, pcb: 'blue' }, [['Fits', 'Arduino Uno']], { mass: 0.015, tags: 'proto shield,arduino shield' }),
  c('resistor', 'Resistor', { bands: BANDS[1000] }, (p) => [['Value', ohms(p.size)], ['Power', '¼ W']], 'resistor,ohm,pull-up', { opts: { size: [220, 1000, 10000, 100000].map((v) => [v, ohms(v), { bands: BANDS[v] }]) }, color: '#e5d3b3' }),
  P('trimpot', 'Trimmer potentiometer', 'board', { x: 10, z: 10, pcb: '#2563eb', knob: 3 }, [['Value', '10 kΩ'], ['Turns', '1 or 25']], { mass: 0.0005, color: '#f8fafc', tags: 'trimmer,preset,3296' }),
  c('ceramic_cap', 'Ceramic capacitor', { kind: 'disc', size: 4 }, [['Value', '100 nF'], ['Use', 'next to every chip\'s power pin']], 'decoupling capacitor,104', { color: '#eab308' }),
  c('electrolytic_cap', 'Electrolytic capacitor', { kind: 'cap', size: 8 }, (p) => [['Value', p.size], ['Watch', 'polarity: stripe is negative']], 'bulk capacitor,electrolytic', { opts: { size: [['10 µF', '10 µF', { size: 5 }], ['100 µF', '100 µF', { size: 6 }], ['1000 µF', '1000 µF', { size: 10 }]] }, color: '#1e3a8a' }),
  c('film_cap', 'Film capacitor', { kind: 'disc', size: 7 }, [['Value', '1 µF'], ['Type', 'polyester']], 'mkt,polyester capacitor', { color: '#ef4444' }),
  c('inductor', 'Inductor', { kind: 'inductor', size: 8 }, [['Value', '100 µH']], 'choke,coil'),
  c('shunt', 'Current shunt', { size: 10, bands: [] }, [['Value', '0.01 Ω'], ['Use', 'measure current by voltage drop']], 'shunt resistor,sense resistor', { color: '#d4d4d8', material: 'brass' }),
  c('diode', 'Diode', { bands: ['#f8fafc'] }, (p) => [['Type', { signal: '1N4148 signal', rectifier: '1N4007 rectifier / flyback', schottky: 'Schottky (low drop)', zener: 'Zener (voltage reference)' }[p.kind]]], 'diode,1n4148,1n4007,flyback,schottky,zener', { opts: { kind: [['signal', 'Signal'], ['rectifier', 'Rectifier'], ['schottky', 'Schottky'], ['zener', 'Zener']] }, color: '#18181b' }),
  c('transistor', 'Transistor', { pkg: 'to92' }, (p) => [['Type', p.kind === 'mosfet' ? 'MOSFET (e.g. IRLZ44N)' : 'BJT (e.g. 2N2222)']], 'bjt,mosfet,npn,2n2222,irlz44n', { opts: { kind: [['bjt', 'BJT', { pkg: 'to92' }], ['mosfet', 'MOSFET', { pkg: 'to220' }]] }, color: '#18181b' }),
  c('logic_ic', 'Chip (IC)', { pkg: 'dip', pins: 14 }, (p) => [['Type', ICS[p.kind]]], 'ic,chip,op-amp,comparator,shift register,555 timer,eeprom,flash,74hc,buffer,schmitt trigger', { opts: { kind: [['gate', 'Logic gates (74HC00)', { pkg: 'dip', pins: 14 }], ['buffer', 'Buffer (74HC125)', { pkg: 'dip', pins: 14 }], ['schmitt', 'Schmitt trigger (74HC14)', { pkg: 'dip', pins: 14 }], ['shift', 'Shift register (74HC595)', { pkg: 'dip', pins: 16 }], ['555', '555 timer', { pkg: 'dip', pins: 8 }], ['opamp', 'Op-amp (LM358)', { pkg: 'dip', pins: 8 }], ['comparator', 'Comparator (LM393)', { pkg: 'dip', pins: 8 }], ['eeprom', 'EEPROM (24LC256)', { pkg: 'dip', pins: 8 }], ['flash', 'Flash memory (W25Q)', { pkg: 'dip', pins: 8 }]] } }),
  c('crystal', 'Crystal', { pkg: 'crystal' }, (p) => [['Type', p.kind === 'oscillator' ? 'oscillator (powered)' : 'crystal'], ['Frequency', '16 MHz']], 'oscillator,quartz,xtal', { opts: { kind: [['crystal', 'Crystal', { pkg: 'crystal' }], ['oscillator', 'Oscillator', { pkg: 'dip', pins: 4 }]] } }),
  P('test_point', 'Test point', 'pin', { d: 1, length: 8 }, [['Grab', 'with a probe hook']], { material: 'brass', mass: 0.0002, tags: 'test loop' }),
  P('dip_switch', 'DIP switch', 'component', { kind: 'dip', pins: 8 }, [['Switches', '4'], ['Use', 'settings, addresses, boot mode']], { color: '#dc2626', mass: 0.001, tags: 'dip switch,boot switch,config switch' }),
  P('ic_socket', 'IC socket', 'component', { kind: 'dip', pins: 16 }, [['Fits', '16-pin DIP']], { color: '#18181b', mass: 0.001, tags: 'dip socket,chip socket' }),
];
