// Block coding (Blockly) with a Blockly -> Arduino C++ generator.
// The generated sketch runs through the same interpreter as hand-written code,
// exactly like the original's "Block Coding" / "C++ Coding" split.

import { CATALOG, motorOf } from './catalog.js';
import { boardOf, drivesOf, drivenMotors } from './electronics.js';
import { getTheme } from '../ui/theme.js';

const BASE = new URL('../../vendor/blockly/', import.meta.url).href; // Blockly 11.2.1, vendored
let loading = null;
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error(`Couldn't load ${src}`)); document.head.append(s); });
}
export function loadBlockly() {
  return (loading ||= (async () => {
    await loadScript(BASE + 'blockly_compressed.js');
    await loadScript(BASE + 'blocks_compressed.js');
    await loadScript(BASE + 'msg/en.js');
    defineBlocks(window.Blockly);
    return window.Blockly;
  })());
}

let ctx = { content: null }; // current project for dropdowns + generation

const comps = (types) => () => {
  const list = (ctx.content?.objects || []).filter((o) => types.includes(o.type));
  return list.length ? list.map((o) => [o.name, o.id]) : [['(add one first)', '']];
};

// Library parts with simple pins: which pin and level mean "triggered", and which pin switches an output on
const TRIGGER = { limit_switch: ['SIG', 'LOW'], reed_switch: ['SIG', 'LOW'], hall_sensor: ['SIG', 'LOW'], break_beam: ['OUT', 'LOW'],
  tilt_switch: ['SIG', 'HIGH'], toggle_switch: ['SIG', 'HIGH'], joystick: ['SW', 'LOW'], rotary_encoder: ['SW', 'LOW'] };
const POWERED = { relay: 'IN', solenoid: 'SIG', vibration_motor: 'SIG' };
const PULLUP = new Set(['contact', 'magnet', 'beam', 'tilt']); // switch-to-ground inputs: generated code turns on the pull-up
const readings = () => {
  const out = [];
  for (const o of ctx.content?.objects || []) {
    if (o.type === 'fsr' || o.type === 'ldr') out.push([o.name, `${o.id}|SIG`]);
    if (o.type === 'joystick') out.push([`${o.name} left-right`, `${o.id}|VRX`], [`${o.name} up-down`, `${o.id}|VRY`]);
  }
  return out.length ? out : [['(add one first)', '']];
};

// Library-backed sensors: what each one can report (the "reading" block's choices)
const MEASURES = {
  vl53l0x: [['distance (cm)', 'cm']], sharp_ir: [['distance (cm)', 'cm']], tf_luna: [['distance (cm)', 'cm']], hx711: [['weight (g)', 'g']],
  tcs34725: [['red', 'red'], ['green', 'green'], ['blue', 'blue'], ['brightness', 'clear']],
  neo6m: [['metres north of start', 'north'], ['metres east of start', 'east'], ['satellites', 'sats'], ['speed (km/h)', 'kmh']],
  qmc5883l: [['heading (°)', 'heading']], bmp280: [['pressure (Pa)', 'pressure'], ['altitude (m)', 'altitude'], ['temperature (°C)', 'temp']],
  dht22: [['temperature (°C)', 'temp'], ['humidity (%)', 'humidity']],
};
const measures = () => {
  const out = [];
  for (const o of ctx.content?.objects || []) for (const [l, k] of MEASURES[o.type] || []) out.push([`${o.name} ${l}`, `${o.id}|${k}`]);
  return out.length ? out : [['(add a sensor first)', '']];
};
const san = (id) => id.replace(/[^A-Za-z0-9_]/g, '_');

const COLORS = { robot: 168, sensors: 200, sound: 290, pins: 230, time: 40, serial: 330 };

function defineBlocks(B) {
  const def = (name, init) => { B.Blocks[name] = { init() { init.call(this); } }; };

  def('arduino_program', function () {
    this.appendDummyInput().appendField('when the robot starts');
    this.appendStatementInput('SETUP');
    this.appendDummyInput().appendField('repeat forever');
    this.appendStatementInput('LOOP');
    this.setColour(168); this.setDeletable(false); this.setTooltip('setup() runs once, loop() runs forever.');
  });
  def('motor_set', function () {
    this.appendValueInput('SPEED').setCheck('Number').appendField('set motor').appendField(new B.FieldDropdown(comps(['motor_bo', 'motor_dc', 'motor_enc', 'linear_actuator'])), 'C').appendField('speed');
    this.setInputsInline(true); this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.robot);
    this.setTooltip('-255 (full reverse) to 255 (full forward)');
  });
  def('motor_stop_all', function () {
    this.appendDummyInput().appendField('stop all motors');
    this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.robot);
  });
  def('servo_write', function () {
    this.appendValueInput('ANGLE').setCheck('Number').appendField('set servo').appendField(new B.FieldDropdown(comps(['servo', 'servo_cr', 'servo_sg90', 'servo_mg996r'])), 'C').appendField('to angle');
    this.setInputsInline(true); this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.robot);
  });
  def('stepdir_move', function () {
    this.appendValueInput('N').setCheck('Number').appendField('move').appendField(new B.FieldDropdown(comps(['nema17', 'closed_loop_stepper', 'leadscrew_stage'])), 'C');
    this.appendDummyInput().appendField('steps');
    this.setInputsInline(true); this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.robot);
    this.setTooltip('Through its A4988 driver: 200 steps = one turn (1.8° each). Negative steps go the other way. Waits until done.');
  });
  def('esc_power', function () {
    this.appendValueInput('P').setCheck('Number').appendField('set brushless').appendField(new B.FieldDropdown(comps(['bldc_outrunner', 'bldc_inrunner'])), 'C').appendField('power %');
    this.setInputsInline(true); this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.robot);
    this.setTooltip('0 = stopped, 100 = full power, through its ESC.');
  });
  def('stepper_step', function () {
    this.appendValueInput('N').setCheck('Number').appendField('turn stepper').appendField(new B.FieldDropdown(comps(['stepper'])), 'C');
    this.appendValueInput('RPM').setCheck('Number').appendField('steps at');
    this.appendDummyInput().appendField('rpm');
    this.setInputsInline(true); this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.robot);
    this.setTooltip('2048 steps = one full turn. Negative steps turn backwards. Waits until the move is done.');
  });
  def('gripper_set', function () {
    this.appendDummyInput().appendField(new B.FieldDropdown([['close', '180'], ['open', '0'], ['half-close', '90']]), 'S')
      .appendField('gripper').appendField(new B.FieldDropdown(comps(['gripper'])), 'C');
    this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.robot);
  });
  def('led_set', function () {
    this.appendDummyInput().appendField('turn LED').appendField(new B.FieldDropdown(comps(['led'])), 'C')
      .appendField(new B.FieldDropdown([['on', 'HIGH'], ['off', 'LOW']]), 'S');
    this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.robot);
  });
  def('sensor_distance', function () {
    this.appendDummyInput().appendField('distance (cm) from').appendField(new B.FieldDropdown(comps(['ultrasonic'])), 'C');
    this.setOutput(true, 'Number'); this.setColour(COLORS.sensors);
  });
  def('sensor_line', function () {
    this.appendDummyInput().appendField(new B.FieldDropdown(comps(['ir_sensor'])), 'C').appendField('sees the line');
    this.setOutput(true, 'Boolean'); this.setColour(COLORS.sensors);
  });
  def('pot_value', function () {
    this.appendDummyInput().appendField('knob').appendField(new B.FieldDropdown(comps(['potentiometer'])), 'C').appendField('value');
    this.setOutput(true, 'Number'); this.setColour(COLORS.sensors);
    this.setTooltip('0 to 1023 on the Uno (0 to 4095 on ESP32).');
  });
  def('encoder_count', function () {
    this.appendDummyInput().appendField('encoder count of').appendField(new B.FieldDropdown(comps(['motor_enc'])), 'C');
    this.setOutput(true, 'Number'); this.setColour(COLORS.sensors);
    this.setTooltip('Counts up going forward, down going backward: 360 counts per wheel turn.');
  });
  def('encoder_reset', function () {
    this.appendDummyInput().appendField('reset encoder').appendField(new B.FieldDropdown(comps(['motor_enc'])), 'C');
    this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.sensors);
  });
  def('oled_line', function () {
    this.appendValueInput('V').appendField('OLED line').appendField(new B.FieldDropdown([0, 1, 2, 3, 4, 5, 6, 7].map((n) => [`${n + 1}`, `${n}`])), 'L').appendField('show');
    this.setInputsInline(true); this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.serial);
    this.setTooltip('Writes text or a number on one of the 8 text lines of the OLED display.');
  });
  def('pixel_set', function () {
    this.appendValueInput('I').setCheck('Number').appendField('set LED');
    this.appendDummyInput().appendField('of').appendField(new B.FieldDropdown(comps(['neopixel'])), 'C').appendField('to');
    this.appendValueInput('R').setCheck('Number').appendField('red');
    this.appendValueInput('G').setCheck('Number').appendField('green');
    this.appendValueInput('B').setCheck('Number').appendField('blue');
    this.setInputsInline(true); this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.pins);
    this.setTooltip('LEDs are numbered from 0. Colours are 0 to 255. Shows immediately.');
  });
  def('pixel_fill', function () {
    this.appendDummyInput().appendField('fill').appendField(new B.FieldDropdown(comps(['neopixel'])), 'C').appendField('with');
    this.appendValueInput('R').setCheck('Number').appendField('red');
    this.appendValueInput('G').setCheck('Number').appendField('green');
    this.appendValueInput('B').setCheck('Number').appendField('blue');
    this.setInputsInline(true); this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.pins);
  });
  def('imu_value', function () {
    this.appendDummyInput().appendField('gyro').appendField(new B.FieldDropdown([
      ['tilt nose-up (°)', '0'], ['tilt right-side-up (°)', '1'], ['turn rate left (°/s)', '2'], ['forward acceleration (m/s²)', '3']]), 'W');
    this.setOutput(true, 'Number'); this.setColour(COLORS.sensors);
    this.setTooltip('Reads the MPU6050. Level on the ground: both tilts are 0.');
  });
  def('ir_pressed', function () {
    this.appendDummyInput().appendField('remote button').appendField(new B.FieldDropdown([['up', '0x18'], ['down', '0x52'], ['left', '0x08'], ['right', '0x5A'], ['OK', '0x1C'],
      ['1', '0x45'], ['2', '0x46'], ['3', '0x47'], ['4', '0x44'], ['5', '0x40'], ['6', '0x43'], ['7', '0x07'], ['8', '0x15'], ['9', '0x09'], ['0', '0x19'], ['*', '0x16'], ['#', '0x0D']]), 'K').appendField('pressed');
    this.setOutput(true, 'Boolean'); this.setColour(COLORS.sensors);
    this.setTooltip('True once per press (and while held) of that button on the IR remote. Needs an IR receiver.');
  });
  def('button_pressed', function () {
    this.appendDummyInput().appendField(new B.FieldDropdown(comps(['button'])), 'C').appendField('is pressed');
    this.setOutput(true, 'Boolean'); this.setColour(COLORS.sensors);
  });
  def('part_triggered', function () {
    this.appendDummyInput().appendField(new B.FieldDropdown(comps(Object.keys(TRIGGER))), 'C').appendField('is triggered');
    this.setOutput(true, 'Boolean'); this.setColour(COLORS.sensors);
    this.setTooltip('Limit switch pressed, magnet near a reed switch or Hall sensor, break-beam blocked, tilt switch tipped, toggle switch on, or joystick / encoder knob pushed in.');
  });
  def('part_reading', function () {
    this.appendDummyInput().appendField('reading of').appendField(new B.FieldDropdown(readings), 'C');
    this.setOutput(true, 'Number'); this.setColour(COLORS.sensors);
    this.setTooltip('0 to 1023 on the Uno (0 to 4095 on ESP32). A joystick reads about 512 in the middle.');
  });
  def('sensor_measure', function () {
    this.appendDummyInput().appendField(new B.FieldDropdown(measures), 'C');
    this.setOutput(true, 'Number'); this.setColour(COLORS.sensors);
    this.setTooltip('Distance sensors, scale, colour sensor, GPS, compass, barometer and DHT22: pick the part and what it measures.');
  });
  def('lcd_show', function () {
    this.appendValueInput('V').appendField('show on').appendField(new B.FieldDropdown(comps(['lcd1602'])), 'C')
      .appendField('line').appendField(new B.FieldDropdown([['1', '0'], ['2', '1']]), 'ROW');
    this.setInputsInline(true); this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.sensors);
    this.setTooltip('Clears that line of the 16x2 LCD and writes text or a number on it.');
  });
  def('digits_show', function () {
    this.appendValueInput('V').setCheck('Number').appendField('show number on').appendField(new B.FieldDropdown(comps(['tm1637'])), 'C');
    this.setInputsInline(true); this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.sensors);
    this.setTooltip('Whole numbers from -999 to 9999 on the TM1637 4-digit display.');
  });
  def('line_eye', function () {
    this.appendDummyInput().appendField('eye').appendField(new B.FieldDropdown([1, 2, 3, 4, 5].map((n) => [`${n}`, `S${n}`])), 'E')
      .appendField('of').appendField(new B.FieldDropdown(comps(['line_array'])), 'C').appendField('sees the line');
    this.setOutput(true, 'Boolean'); this.setColour(COLORS.sensors);
    this.setTooltip('Eye 1 is on the left, eye 3 in the middle.');
  });
  def('part_power', function () {
    this.appendDummyInput().appendField('turn').appendField(new B.FieldDropdown(comps(Object.keys(POWERED))), 'C')
      .appendField(new B.FieldDropdown([['on', 'HIGH'], ['off', 'LOW']]), 'S');
    this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.robot);
    this.setTooltip('Relay clicks on, solenoid pushes out, vibration motor buzzes.');
  });
  def('rgb_set', function () {
    this.appendDummyInput().appendField('colour').appendField(new B.FieldDropdown(comps(['rgb_led'])), 'C');
    this.appendValueInput('R').setCheck('Number').appendField('red');
    this.appendValueInput('G').setCheck('Number').appendField('green');
    this.appendValueInput('B').setCheck('Number').appendField('blue');
    this.setInputsInline(true); this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.robot);
    this.setTooltip('Each colour is 0 to 255. Red + blue = magenta.');
  });
  def('buzzer_tone', function () {
    this.appendValueInput('F').setCheck('Number').appendField('play').appendField(new B.FieldDropdown(comps(['buzzer'])), 'C').appendField('at Hz');
    this.setInputsInline(true); this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.sound);
  });
  def('buzzer_stop', function () {
    this.appendDummyInput().appendField('silence').appendField(new B.FieldDropdown(comps(['buzzer'])), 'C');
    this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.sound);
  });
  def('time_wait', function () {
    this.appendValueInput('MS').setCheck('Number').appendField('wait');
    this.appendDummyInput().appendField('ms');
    this.setInputsInline(true); this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.time);
  });
  def('time_millis', function () {
    this.appendDummyInput().appendField('milliseconds since start');
    this.setOutput(true, 'Number'); this.setColour(COLORS.time);
  });
  def('pin_write', function () {
    this.appendValueInput('PIN').setCheck('Number').appendField('digital write pin');
    this.appendDummyInput().appendField(new B.FieldDropdown([['HIGH', 'HIGH'], ['LOW', 'LOW']]), 'S');
    this.setInputsInline(true); this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.pins);
  });
  def('pin_pwm', function () {
    this.appendValueInput('PIN').setCheck('Number').appendField('analog write pin');
    this.appendValueInput('V').setCheck('Number').appendField('value');
    this.setInputsInline(true); this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.pins);
  });
  def('pin_read', function () {
    this.appendValueInput('PIN').setCheck('Number').appendField('digital read pin');
    this.setOutput(true, 'Number'); this.setColour(COLORS.pins);
  });
  def('pin_aread', function () {
    this.appendValueInput('PIN').setCheck('Number').appendField('analog read pin');
    this.setOutput(true, 'Number'); this.setColour(COLORS.pins);
  });
  def('serial_print', function () {
    this.appendValueInput('V').appendField('print');
    this.setPreviousStatement(true); this.setNextStatement(true); this.setColour(COLORS.serial);
  });
  def('math_map', function () {
    this.appendValueInput('V').setCheck('Number').appendField('map');
    this.appendValueInput('A').setCheck('Number').appendField('from');
    this.appendValueInput('B').setCheck('Number').appendField('–');
    this.appendValueInput('C').setCheck('Number').appendField('to');
    this.appendValueInput('D').setCheck('Number').appendField('–');
    this.setInputsInline(true); this.setOutput(true, 'Number'); this.setColour(230);
  });
}

const TOOLBOX = {
  kind: 'categoryToolbox',
  contents: [
    { kind: 'category', name: 'Robot', colour: '168', contents: [
      { kind: 'block', type: 'motor_set', inputs: { SPEED: { shadow: { type: 'math_number', fields: { NUM: 200 } } } } },
      { kind: 'block', type: 'motor_stop_all' },
      { kind: 'block', type: 'servo_write', inputs: { ANGLE: { shadow: { type: 'math_number', fields: { NUM: 90 } } } } },
      { kind: 'block', type: 'stepper_step', inputs: { N: { shadow: { type: 'math_number', fields: { NUM: 512 } } }, RPM: { shadow: { type: 'math_number', fields: { NUM: 12 } } } } },
      { kind: 'block', type: 'stepdir_move', inputs: { N: { shadow: { type: 'math_number', fields: { NUM: 200 } } } } },
      { kind: 'block', type: 'esc_power', inputs: { P: { shadow: { type: 'math_number', fields: { NUM: 30 } } } } },
      { kind: 'block', type: 'gripper_set' },
      { kind: 'block', type: 'led_set' },
      { kind: 'block', type: 'part_power' },
      { kind: 'block', type: 'rgb_set', inputs: { R: { shadow: { type: 'math_number', fields: { NUM: 255 } } }, G: { shadow: { type: 'math_number', fields: { NUM: 0 } } }, B: { shadow: { type: 'math_number', fields: { NUM: 255 } } } } },
      { kind: 'block', type: 'pixel_set', inputs: { I: { shadow: { type: 'math_number', fields: { NUM: 0 } } }, R: { shadow: { type: 'math_number', fields: { NUM: 255 } } }, G: { shadow: { type: 'math_number', fields: { NUM: 0 } } }, B: { shadow: { type: 'math_number', fields: { NUM: 0 } } } } },
      { kind: 'block', type: 'pixel_fill', inputs: { R: { shadow: { type: 'math_number', fields: { NUM: 0 } } }, G: { shadow: { type: 'math_number', fields: { NUM: 0 } } }, B: { shadow: { type: 'math_number', fields: { NUM: 80 } } } } },
    ] },
    { kind: 'category', name: 'Sensors', colour: '200', contents: [
      { kind: 'block', type: 'sensor_distance' }, { kind: 'block', type: 'sensor_line' }, { kind: 'block', type: 'button_pressed' },
      { kind: 'block', type: 'part_triggered' }, { kind: 'block', type: 'part_reading' }, { kind: 'block', type: 'sensor_measure' }, { kind: 'block', type: 'line_eye' },
      { kind: 'block', type: 'pot_value' }, { kind: 'block', type: 'encoder_count' }, { kind: 'block', type: 'encoder_reset' }, { kind: 'block', type: 'imu_value' }, { kind: 'block', type: 'ir_pressed' },
      { kind: 'block', type: 'oled_line', inputs: { V: { shadow: { type: 'text', fields: { TEXT: 'Hello' } } } } },
      { kind: 'block', type: 'lcd_show', inputs: { V: { shadow: { type: 'text', fields: { TEXT: 'Hello' } } } } },
      { kind: 'block', type: 'digits_show', inputs: { V: { shadow: { type: 'math_number', fields: { NUM: 1234 } } } } },
    ] },
    { kind: 'category', name: 'Sound', colour: '290', contents: [
      { kind: 'block', type: 'buzzer_tone', inputs: { F: { shadow: { type: 'math_number', fields: { NUM: 440 } } } } },
      { kind: 'block', type: 'buzzer_stop' },
    ] },
    { kind: 'category', name: 'Time', colour: '40', contents: [
      { kind: 'block', type: 'time_wait', inputs: { MS: { shadow: { type: 'math_number', fields: { NUM: 500 } } } } },
      { kind: 'block', type: 'time_millis' },
    ] },
    { kind: 'category', name: 'Logic', categorystyle: 'logic_category', contents: [
      { kind: 'block', type: 'controls_if' }, { kind: 'block', type: 'controls_if', extraState: { hasElse: true } },
      { kind: 'block', type: 'logic_compare' }, { kind: 'block', type: 'logic_operation' },
      { kind: 'block', type: 'logic_negate' }, { kind: 'block', type: 'logic_boolean' },
    ] },
    { kind: 'category', name: 'Loops', categorystyle: 'loop_category', contents: [
      { kind: 'block', type: 'controls_repeat_ext', inputs: { TIMES: { shadow: { type: 'math_number', fields: { NUM: 4 } } } } },
      { kind: 'block', type: 'controls_whileUntil' },
    ] },
    { kind: 'category', name: 'Math', categorystyle: 'math_category', contents: [
      { kind: 'block', type: 'math_number' }, { kind: 'block', type: 'math_arithmetic' },
      { kind: 'block', type: 'math_random_int', inputs: { FROM: { shadow: { type: 'math_number', fields: { NUM: 1 } } }, TO: { shadow: { type: 'math_number', fields: { NUM: 100 } } } } },
      { kind: 'block', type: 'math_map' },
    ] },
    { kind: 'category', name: 'Text', categorystyle: 'text_category', contents: [
      { kind: 'block', type: 'text' }, { kind: 'block', type: 'serial_print' },
    ] },
    { kind: 'category', name: 'Pins', colour: '230', contents: [
      { kind: 'block', type: 'pin_write', inputs: { PIN: { shadow: { type: 'math_number', fields: { NUM: 13 } } } } },
      { kind: 'block', type: 'pin_pwm', inputs: { PIN: { shadow: { type: 'math_number', fields: { NUM: 9 } } }, V: { shadow: { type: 'math_number', fields: { NUM: 128 } } } } },
      { kind: 'block', type: 'pin_read', inputs: { PIN: { shadow: { type: 'math_number', fields: { NUM: 2 } } } } },
      { kind: 'block', type: 'pin_aread', inputs: { PIN: { shadow: { type: 'math_number', fields: { NUM: 14 } } } } },
    ] },
    { kind: 'category', name: 'Variables', categorystyle: 'variable_category', custom: 'VARIABLE' },
  ],
};

// ------------------------------------------------------------------ generator
const O = { ATOMIC: 0, UNARY: 2, MUL: 3, ADD: 4, REL: 6, EQ: 7, AND: 11, OR: 12, COND: 13, NONE: 99 };

function makeGenerator(B) {
  const g = new (B.CodeGenerator || B.Generator)('CPP');
  g.INDENT = '  ';
  g.scrub_ = function (block, code, thisOnly) {
    const next = block.nextConnection && block.nextConnection.targetBlock();
    return next && !thisOnly ? code + g.blockToCode(next) : code;
  };
  const val = (b, n, o = O.NONE, d = '0') => g.valueToCode(b, n, o) || d;
  const varName = (b) => 'v_' + b.getField('VAR').getText().replace(/[^A-Za-z0-9_]/g, '_');
  const F = g.forBlock;
  const pinOf = (id, name) => ctx.content?.electronics?.connections?.[id]?.[name];
  const need = (id, name, b) => {
    const p = pinOf(id, name);
    if (p == null) { g.missing.add(`${b.getField('C')?.getText?.() || 'part'} (${name})`); return -1; }
    return p;
  };

  F.arduino_program = (b) => { g.setupCode = g.statementToCode(b, 'SETUP'); g.loopCode = g.statementToCode(b, 'LOOP'); return ''; };
  // the driver board (if any) that drives this motor
  const driverOf = (id) => {
    for (const o of ctx.content?.objects || []) {
      if (!CATALOG[o.type]?.driver) continue;
      for (const [key, m] of drivesOf(o)) if (m === id) return { drv: o, ch: key === 'motor' ? '' : key === 'motorA' ? 'A' : key === 'motorB' ? 'B' : +key.slice(2) }; // PCA9685: ch0..ch15
    }
    return null;
  };
  F.stepdir_move = (b) => {
    const id = b.getFieldValue('C'), d = driverOf(id);
    if (!d) { g.missing.add(`${b.getField('C')?.getText?.() || 'stepper'} (no A4988 driving it)`); return ''; }
    g.uses.add('stepdir');
    return `stepDir(${need(d.drv.id, 'STEP', b)}, ${need(d.drv.id, 'DIR', b)}, ${val(b, 'N')});\n`;
  };
  F.esc_power = (b) => {
    const id = b.getFieldValue('C'), d = driverOf(id);
    if (!d) { g.missing.add(`${b.getField('C')?.getText?.() || 'motor'} (no ESC driving it)`); return ''; }
    g.servos.add(d.drv.id); g.escs.add(d.drv.id); need(d.drv.id, 'SIG', b);
    return `${servoVar(d.drv.id)}.writeMicroseconds(1000 + 10 * constrain(${val(b, 'P')}, 0, 100));\n`;
  };
  // code that sets one motor's speed, directly or through its H-bridge board (b: the block, for missing-pin notes)
  const motorCode = (id, speed, b) => {
    const d = driverOf(id);
    if (d && ['l298n', 'tb6612'].includes(CATALOG[d.drv.type].driver)) { // through an H-bridge board
      g.uses.add('driver');
      const l = CATALOG[d.drv.type].driver === 'l298n', B = d.ch === 'B';
      const pin = (n) => pinOf(d.drv.id, n) ?? -1;
      if (!l) { const s = pinOf(d.drv.id, 'STBY'); if (s == null) need(d.drv.id, 'STBY', b); else g.stbys.add(s); }
      return `setDriver(${pin(l ? (B ? 'ENB' : 'ENA') : (B ? 'PWMB' : 'PWMA'))}, ${need(d.drv.id, l ? (B ? 'IN3' : 'IN1') : (B ? 'BIN1' : 'AIN1'), b)}, ${need(d.drv.id, l ? (B ? 'IN4' : 'IN2') : (B ? 'BIN2' : 'AIN2'), b)}, ${speed});\n`;
    }
    g.uses.add('motor'); return `setMotor(${need(id, 'IN1', b)}, ${need(id, 'IN2', b)}, ${speed});\n`;
  };
  F.motor_set = (b) => motorCode(b.getFieldValue('C'), val(b, 'SPEED'), b);
  F.motor_stop_all = () => { // DC motors and linear actuators, wired directly or through a driver board
    return (ctx.content?.objects || []).filter((o) => ['dc', 'linear'].includes(motorOf(o)?.kind))
      .map((o) => motorCode(o.id, '0', { getField: () => ({ getText: () => o.name }) })).join('');
  };
  F.servo_write = (b) => {
    const id = b.getFieldValue('C'), d = driverOf(id);
    if (d && CATALOG[d.drv.type].driver === 'pca9685') return `${pcaVar(d.drv)}.writeMicroseconds(${d.ch}, map(constrain(${val(b, 'ANGLE')}, 0, 180), 0, 180, 544, 2400));\n`; // same pulse widths as the Servo library
    g.servos.add(id); need(id, 'SIG', b); return `${servoVar(id)}.write(${val(b, 'ANGLE')});\n`; };
  F.stepper_step = (b) => {
    const id = b.getFieldValue('C'); g.steppers.add(id);
    for (const n of ['IN1', 'IN2', 'IN3', 'IN4']) need(id, n, b);
    return `${stepperVar(id)}.setSpeed(${val(b, 'RPM')});\n${stepperVar(id)}.step(${val(b, 'N')});\n`;
  };
  F.gripper_set = (b) => { const id = b.getFieldValue('C'); g.servos.add(id); need(id, 'SIG', b); return `${servoVar(id)}.write(${b.getFieldValue('S')});\n`; };
  F.led_set =(b) => `digitalWrite(${need(b.getFieldValue('C'), 'SIG', b)}, ${b.getFieldValue('S')});\n`;
  F.sensor_distance = (b) => { g.uses.add('distance'); const id = b.getFieldValue('C'); return [`readDistanceCm(${need(id, 'TRIG', b)}, ${need(id, 'ECHO', b)})`, O.ATOMIC]; };
  F.sensor_line = (b) => [`(digitalRead(${need(b.getFieldValue('C'), 'OUT', b)}) == HIGH)`, O.ATOMIC];
  F.button_pressed = (b) => [`(digitalRead(${need(b.getFieldValue('C'), 'SIG', b)}) == HIGH)`, O.ATOMIC];
  F.ir_pressed = (b) => { g.uses.add('ir'); return [`irPressed(${b.getFieldValue('K')})`, O.ATOMIC]; };
  const rgb = (b) => `${val(b, 'R')}, ${val(b, 'G')}, ${val(b, 'B')}`;
  F.pixel_set = (b) => { const id = b.getFieldValue('C'); need(id, 'DIN', b); g.strips.add(id); return `${stripVar(id)}.setPixelColor(${val(b, 'I')}, ${rgb(b)});\n${stripVar(id)}.show();\n`; };
  F.pixel_fill = (b) => { const id = b.getFieldValue('C'); need(id, 'DIN', b); g.strips.add(id); return `${stripVar(id)}.fill(${stripVar(id)}.Color(${rgb(b)}));\n${stripVar(id)}.show();\n`; };
  F.imu_value = (b) => { g.uses.add('imu'); return [`imuRead(${b.getFieldValue('W')})`, O.ATOMIC]; };
  F.pot_value = (b) => [`analogRead(${need(b.getFieldValue('C'), 'SIG', b)})`, O.ATOMIC];
  F.encoder_count = (b) => { const id = b.getFieldValue('C'); need(id, 'A', b); need(id, 'B', b); g.encoders.add(id); return [encVar(id), O.ATOMIC]; };
  F.encoder_reset = (b) => { const id = b.getFieldValue('C'); g.encoders.add(id); return `noInterrupts();\n${encVar(id)} = 0;\ninterrupts();\n`; };
  F.oled_line = (b) => {
    g.uses.add('oled');
    const y = +b.getFieldValue('L') * 8;
    return `display.fillRect(0, ${y}, 128, 8, BLACK);\ndisplay.setCursor(0, ${y});\ndisplay.print(${g.valueToCode(b, 'V', O.NONE) || '""'});\ndisplay.display();\n`;
  };
  F.part_triggered = (b) => {
    const id = b.getFieldValue('C'), t = ctx.content?.objects.find((o) => o.id === id)?.type;
    const [pin, lvl] = TRIGGER[t] || ['SIG', 'LOW'];
    return [`(digitalRead(${need(id, pin, b)}) == ${lvl})`, O.ATOMIC];
  };
  F.part_reading = (b) => { const [id, pin] = String(b.getFieldValue('C')).split('|'); return [`analogRead(${need(id, pin || 'SIG', b)})`, O.ATOMIC]; };
  // library parts: each adds its #includes, object and setup lines once (see generate)
  const lib = (key, { inc = [], glob = [], setup = [] }) => { if (!g.libs.has(key)) g.libs.set(key, { inc, glob, setup }); };
  const objOf = (id) => ctx.content?.objects.find((o) => o.id === id);
  const pcaVar = (drv) => {
    const v = `pwm_${san(drv.id)}`;
    need(drv.id, 'SDA', { getField: () => ({ getText: () => drv.name }) });
    lib(v, { inc: ['#include <Wire.h>', '#include <Adafruit_PWMServoDriver.h>'], glob: [`Adafruit_PWMServoDriver ${v} = Adafruit_PWMServoDriver(0x40);`], setup: [`${v}.begin();`, `${v}.setPWMFreq(50); // servos want 50 pulses a second`] });
    return v;
  };
  F.sensor_measure = (b) => {
    const [id, what] = String(b.getFieldValue('C')).split('|'), o = objOf(id);
    if (!o) { g.missing.add('a sensor'); return ['0', O.ATOMIC]; }
    const n = san(id), c = ctx.content?.electronics?.connections?.[id] || {};
    const i2c = () => need(id, 'SDA', b);
    switch (o.type) {
      case 'vl53l0x': i2c();
        lib(`tof_${n}`, { inc: ['#include <Wire.h>', '#include <VL53L0X.h>'], glob: [`VL53L0X tof_${n};`], setup: ['Wire.begin();', `tof_${n}.setTimeout(500);`, `tof_${n}.init();`] });
        return [`(tof_${n}.readRangeSingleMillimeters() / 10)`, O.ATOMIC];
      case 'sharp_ir':
        lib('sharpCm', { glob: ['', '// Sharp IR: volts to centimetres (good from 10 to 80 cm)', 'float sharpCm(int pin) {', '  float v = analogRead(pin) * 5.0 / 1023.0;', '  return v > 0.35 ? 29.988 * pow(v, -1.173) : 80;', '}'] });
        return [`sharpCm(${need(id, 'OUT', b)})`, O.ATOMIC];
      case 'tf_luna':
        lib(`lidar_${n}`, { inc: ['#include <SoftwareSerial.h>'], glob: [`SoftwareSerial lidar_${n}(${need(id, 'TX', b)}, ${c.RX ?? -1});`, `int lidar_${n}_cm = 0;`, '',
          `// TF-Luna frames: 0x59 0x59, distance low, high, then 5 more bytes`, `int lidar_${n}_read() {`, `  while (lidar_${n}.available() >= 9) {`,
          `    if (lidar_${n}.read() != 0x59 || lidar_${n}.peek() != 0x59) continue;`, `    lidar_${n}.read();`, `    int lo = lidar_${n}.read(), hi = lidar_${n}.read();`,
          `    for (int i = 0; i < 5; i++) lidar_${n}.read();`, `    lidar_${n}_cm = lo + hi * 256;`, '  }', `  return lidar_${n}_cm;`, '}'], setup: [`lidar_${n}.begin(115200);`] });
        return [`lidar_${n}_read()`, O.ATOMIC];
      case 'hx711': {
        const cell = objOf(o.props?.cell), kg = parseFloat(cell?.params?.size) || 1;
        if (!cell) g.missing.add(`${o.name} (choose its load cell)`);
        lib(`scale_${n}`, { inc: ['#include <HX711.h>'], glob: [`HX711 scale_${n};`], setup: [`scale_${n}.begin(${need(id, 'DT', b)}, ${need(id, 'SCK', b)});`, `scale_${n}.set_scale(${420 / kg}); // counts per gram for the ${kg} kg cell`, `scale_${n}.tare(); // zero with nothing on it`] });
        return [`scale_${n}.get_units(1)`, O.ATOMIC];
      }
      case 'tcs34725': i2c();
        lib(`tcs_${n}`, { inc: ['#include <Wire.h>', '#include <Adafruit_TCS34725.h>'], glob: [`Adafruit_TCS34725 tcs_${n} = Adafruit_TCS34725(TCS34725_INTEGRATIONTIME_50MS, TCS34725_GAIN_4X);`, '',
          `// 0 red, 1 green, 2 blue, 3 clear`, `int tcs_${n}_read(int ch) {`, '  uint16_t r, g, b, c;', `  tcs_${n}.getRawData(&r, &g, &b, &c);`, '  return ch == 0 ? r : ch == 1 ? g : ch == 2 ? b : c;', '}'], setup: [`tcs_${n}.begin();`] });
        return [`tcs_${n}_read(${['red', 'green', 'blue', 'clear'].indexOf(what)})`, O.ATOMIC];
      case 'neo6m':
        lib(`gps_${n}`, { inc: ['#include <TinyGPSPlus.h>', '#include <SoftwareSerial.h>'], glob: [`TinyGPSPlus gps_${n};`, `SoftwareSerial gps_${n}_serial(${need(id, 'TX', b)}, ${c.RX ?? -1});`,
          `double gps_${n}_lat0 = 0, gps_${n}_lng0 = 0;`, `bool gps_${n}_home = false;`, '', '// read what the GPS sent; the first fix is the start point',
          `void gps_${n}_feed() {`, `  while (gps_${n}_serial.available()) gps_${n}.encode(gps_${n}_serial.read());`,
          `  if (!gps_${n}_home && gps_${n}.location.isValid()) { gps_${n}_home = true; gps_${n}_lat0 = gps_${n}.location.lat(); gps_${n}_lng0 = gps_${n}.location.lng(); }`, '}',
          `float gps_${n}_north() { gps_${n}_feed(); return gps_${n}_home ? (gps_${n}.location.lat() - gps_${n}_lat0) * 111320.0 : 0; }`,
          `float gps_${n}_east() { gps_${n}_feed(); return gps_${n}_home ? (gps_${n}.location.lng() - gps_${n}_lng0) * 111320.0 * cos(radians(gps_${n}_lat0)) : 0; }`],
          setup: [`gps_${n}_serial.begin(9600);`] });
        if (what === 'north' || what === 'east') return [`gps_${n}_${what}()`, O.ATOMIC];
        return [`(gps_${n}_feed(), ${what === 'sats' ? `gps_${n}.satellites.value()` : `gps_${n}.speed.kmph()`})`, O.ATOMIC];
      case 'qmc5883l': i2c();
        lib(`compass_${n}`, { inc: ['#include <QMC5883LCompass.h>'], glob: [`QMC5883LCompass compass_${n};`, `int compass_${n}_heading() { compass_${n}.read(); return compass_${n}.getAzimuth(); }`], setup: [`compass_${n}.init();`] });
        return [`compass_${n}_heading()`, O.ATOMIC];
      case 'bmp280': i2c();
        lib(`bmp_${n}`, { inc: ['#include <Adafruit_BMP280.h>'], glob: [`Adafruit_BMP280 bmp_${n};`], setup: [`bmp_${n}.begin(${o.props?.addr || '0x76'});`] });
        return [`bmp_${n}.${{ pressure: 'readPressure()', altitude: 'readAltitude(1013.25)', temp: 'readTemperature()' }[what]}`, O.ATOMIC];
      case 'dht22':
        lib(`dht_${n}`, { inc: ['#include <DHT.h>'], glob: [`DHT dht_${n}(${need(id, 'DATA', b)}, DHT22);`], setup: [`dht_${n}.begin();`] });
        return [`dht_${n}.${what === 'temp' ? 'readTemperature()' : 'readHumidity()'}`, O.ATOMIC];
    }
    return ['0', O.ATOMIC];
  };
  F.lcd_show = (b) => {
    const id = b.getFieldValue('C'), o = objOf(id);
    if (!o) { g.missing.add('an LCD'); return ''; }
    const v = `lcd_${san(id)}`, r = b.getFieldValue('ROW');
    need(id, 'SDA', b);
    lib(v, { inc: ['#include <Wire.h>', '#include <LiquidCrystal_I2C.h>'], glob: [`LiquidCrystal_I2C ${v}(${o.props?.addr || '0x27'}, 16, 2);`], setup: [`${v}.init();`, `${v}.backlight();`] });
    // value first, then spaces to wipe what was there: they run on into the line's hidden
    // 40-character memory, not onto line 2, and the line never flickers blank
    return `${v}.setCursor(0, ${r});\n${v}.print(${val(b, 'V', O.NONE, '""')});\n${v}.print("                ");\n`;
  };
  F.digits_show = (b) => {
    const id = b.getFieldValue('C');
    if (!objOf(id)) { g.missing.add('a 4-digit display'); return ''; }
    const v = `digits_${san(id)}`;
    lib(v, { inc: ['#include <TM1637Display.h>'], glob: [`TM1637Display ${v}(${need(id, 'CLK', b)}, ${need(id, 'DIO', b)});`], setup: [`${v}.setBrightness(7);`] });
    return `${v}.showNumberDec(${val(b, 'V')});\n`;
  };
  F.line_eye = (b) => [`(digitalRead(${need(b.getFieldValue('C'), b.getFieldValue('E'), b)}) == HIGH)`, O.ATOMIC];
  F.part_power = (b) => { const id = b.getFieldValue('C'), t = ctx.content?.objects.find((o) => o.id === id)?.type; return `digitalWrite(${need(id, POWERED[t] || 'SIG', b)}, ${b.getFieldValue('S')});\n`; };
  F.rgb_set = (b) => { const id = b.getFieldValue('C'); return ['R', 'G', 'B'].map((n) => `analogWrite(${need(id, n, b)}, ${val(b, n)});\n`).join(''); };
  F.buzzer_tone = (b) => `tone(${need(b.getFieldValue('C'), 'SIG', b)}, ${val(b, 'F')});\n`;
  F.buzzer_stop = (b) => `noTone(${need(b.getFieldValue('C'), 'SIG', b)});\n`;
  F.time_wait = (b) => `delay(${val(b, 'MS')});\n`;
  F.time_millis = () => ['millis()', O.ATOMIC];
  F.pin_write = (b) => `digitalWrite(${val(b, 'PIN')}, ${b.getFieldValue('S')});\n`;
  F.pin_pwm = (b) => `analogWrite(${val(b, 'PIN')}, ${val(b, 'V')});\n`;
  F.pin_read = (b) => [`digitalRead(${val(b, 'PIN')})`, O.ATOMIC];
  F.pin_aread = (b) => [`analogRead(${val(b, 'PIN')})`, O.ATOMIC];
  F.serial_print = (b) => `Serial.println(${val(b, 'V', O.NONE, '""')});\n`;
  F.math_map = (b) => [`map(${val(b, 'V')}, ${val(b, 'A')}, ${val(b, 'B')}, ${val(b, 'C')}, ${val(b, 'D')})`, O.ATOMIC];

  F.controls_if = (b) => {
    let code = '', n = 0;
    do {
      code += `${n ? ' else ' : ''}if (${val(b, 'IF' + n, O.NONE, 'false')}) {\n${g.statementToCode(b, 'DO' + n)}}`;
      n++;
    } while (b.getInput('IF' + n));
    if (b.getInput('ELSE')) code += ` else {\n${g.statementToCode(b, 'ELSE')}}`;
    return code + '\n';
  };
  F.logic_compare = (b) => {
    const op = { EQ: '==', NEQ: '!=', LT: '<', LTE: '<=', GT: '>', GTE: '>=' }[b.getFieldValue('OP')];
    return [`${val(b, 'A', O.REL)} ${op} ${val(b, 'B', O.REL)}`, op === '==' || op === '!=' ? O.EQ : O.REL];
  };
  F.logic_operation = (b) => {
    const and = b.getFieldValue('OP') === 'AND';
    const ord = and ? O.AND : O.OR;
    return [`${val(b, 'A', ord, 'false')} ${and ? '&&' : '||'} ${val(b, 'B', ord, 'false')}`, ord];
  };
  F.logic_negate = (b) => [`!${val(b, 'BOOL', O.UNARY, 'true')}`, O.UNARY];
  F.logic_boolean = (b) => [b.getFieldValue('BOOL') === 'TRUE' ? 'true' : 'false', O.ATOMIC];
  F.controls_repeat_ext = (b) => {
    const i = `i${g.loopDepth = (g.loopDepth || 0) + 1}`;
    const body = g.statementToCode(b, 'DO'); g.loopDepth--;
    return `for (int ${i} = 0; ${i} < ${val(b, 'TIMES', O.REL)}; ${i}++) {\n${body}}\n`;
  };
  F.controls_whileUntil = (b) => {
    const until = b.getFieldValue('MODE') === 'UNTIL';
    const c = val(b, 'BOOL', until ? O.UNARY : O.NONE, 'false');
    return `while (${until ? '!' + c : c}) {\n${g.statementToCode(b, 'DO')}}\n`;
  };
  F.math_number = (b) => { const n = Number(b.getFieldValue('NUM')); return [String(n), n < 0 ? O.UNARY : O.ATOMIC]; };
  F.math_arithmetic = (b) => {
    const op = b.getFieldValue('OP');
    if (op === 'POWER') return [`pow(${val(b, 'A')}, ${val(b, 'B')})`, O.ATOMIC];
    const [sym, ord] = { ADD: ['+', O.ADD], MINUS: ['-', O.ADD], MULTIPLY: ['*', O.MUL], DIVIDE: ['/', O.MUL] }[op];
    return [`${val(b, 'A', ord)} ${sym} ${val(b, 'B', ord + 0.5)}`, ord];
  };
  F.math_random_int = (b) => [`random(${val(b, 'FROM')}, ${val(b, 'TO', O.ADD)} + 1)`, O.ATOMIC];
  F.text = (b) => [JSON.stringify(b.getFieldValue('TEXT')), O.ATOMIC];
  F.variables_get = (b) => { g.vars.add(varName(b)); return [varName(b), O.ATOMIC]; };
  F.variables_set = (b) => { g.vars.add(varName(b)); return `${varName(b)} = ${val(b, 'VALUE')};\n`; };
  F.math_change = (b) => { g.vars.add(varName(b)); return `${varName(b)} += ${val(b, 'DELTA')};\n`; };
  return g;
}

const servoVar = (id) => 'servo_' + id.replace(/[^A-Za-z0-9_]/g, '_');
const stepperVar = (id) => 'stepper_' + id.replace(/[^A-Za-z0-9_]/g, '_');
const encVar = (id) => 'enc_' + id.replace(/[^A-Za-z0-9_]/g, '_');
const stripVar = (id) => 'strip_' + id.replace(/[^A-Za-z0-9_]/g, '_');

export function generate(B, gen, ws, content) {
  ctx.content = content;
  Object.assign(gen, { uses: new Set(), libs: new Map(), servos: new Set(), escs: new Set(), stbys: new Set(), steppers: new Set(), encoders: new Set(), strips: new Set(), vars: new Set(), missing: new Set(), setupCode: '', loopCode: '' });
  gen.init?.(ws);
  for (const top of ws.getTopBlocks(true)) if (top.type === 'arduino_program') gen.blockToCode(top);
  const conns = content.electronics?.connections || {};
  const objs = content.objects;
  const out = ['// Generated from blocks. Switch to the C++ tab to edit by hand.'];
  if (gen.servos.size) out.push('#include <Servo.h>');
  if (gen.steppers.size) out.push('#include <Stepper.h>');
  if (gen.uses.has('oled')) out.push('#include <Wire.h>', '#include <Adafruit_GFX.h>', '#include <Adafruit_SSD1306.h>');
  if (gen.strips.size) out.push('#include <Adafruit_NeoPixel.h>');
  if (gen.uses.has('imu')) out.push('#include <Adafruit_MPU6050.h>');
  if (gen.uses.has('ir')) out.push('#include <IRremote.hpp>');
  for (const i of new Set([...gen.libs.values()].flatMap((l) => l.inc))) out.push(i);
  out.push('');
  for (const id of gen.servos) out.push(`Servo ${servoVar(id)};`);
  for (const id of gen.steppers) {
    const c = conns[id] || {};
    // 28BYJ-48 + ULN2003: Stepper.h wants the coils in the order IN1, IN3, IN2, IN4
    out.push(`Stepper ${stepperVar(id)}(2048, ${c.IN1 ?? -1}, ${c.IN3 ?? -1}, ${c.IN2 ?? -1}, ${c.IN4 ?? -1});`);
  }
  for (const v of gen.vars) out.push(`float ${v} = 0;`);
  if (gen.uses.has('oled')) out.push('Adafruit_SSD1306 display(128, 64, &Wire, -1);');
  for (const id of gen.strips) {
    const o = objs.find((x) => x.id === id);
    out.push(`Adafruit_NeoPixel ${stripVar(id)}(${Math.round(o?.params.count || 8)}, ${conns[id]?.DIN ?? -1}, NEO_GRB + NEO_KHZ800);`);
  }
  if (gen.uses.has('ir')) out.push('', 'int irLast = -1;', '// true once for each press of that remote button', 'bool irPressed(int code) {',
    '  if (IrReceiver.decode()) { irLast = IrReceiver.decodedIRData.command; IrReceiver.resume(); }', '  if (irLast == code) { irLast = -1; return true; }', '  return false;', '}');
  if (gen.uses.has('imu')) out.push('Adafruit_MPU6050 mpu;', '', '// 0 = nose-up tilt, 1 = right-side-up tilt (degrees), 2 = turn rate left (deg/s), 3 = forward accel (m/s^2)',
    'float imuRead(int what) {', '  sensors_event_t a, g, t;', '  mpu.getEvent(&a, &g, &t);',
    '  if (what == 0) return atan2(a.acceleration.y, a.acceleration.z) * RAD_TO_DEG;',
    '  if (what == 1) return atan2(a.acceleration.x, a.acceleration.z) * RAD_TO_DEG;',
    '  if (what == 2) return g.gyro.z * RAD_TO_DEG;', '  return a.acceleration.y;', '}');
  for (const id of gen.encoders) {
    // Count on A's rising edge; B tells the direction (A leads B going forward).
    const c = conns[id] || {};
    out.push(`volatile long ${encVar(id)} = 0;`, `void ${encVar(id)}_pulse() {`, `  if (digitalRead(${c.B ?? -1}) == HIGH) ${encVar(id)}--;`, `  else ${encVar(id)}++;`, '}');
  }
  for (const l of gen.libs.values()) out.push(...l.glob);
  if (gen.uses.has('motor')) out.push('', 'void setMotor(int in1, int in2, int speed) {', '  speed = constrain(speed, -255, 255);',
    '  if (in1 < 0 || in2 < 0) return;', '  if (speed >= 0) { analogWrite(in1, speed); analogWrite(in2, 0); }',
    '  else { analogWrite(in1, 0); analogWrite(in2, -speed); }', '}');
  if (gen.uses.has('driver')) out.push('', '// H-bridge board: direction on two pins, speed as PWM on the enable pin (-1 = not wired, full speed)', 'void setDriver(int en, int in1, int in2, int speed) {', '  speed = constrain(speed, -255, 255);', '  digitalWrite(in1, speed > 0 ? HIGH : LOW);', '  digitalWrite(in2, speed < 0 ? HIGH : LOW);', '  if (en >= 0) analogWrite(en, abs(speed));', '}');
  if (gen.uses.has('stepdir')) out.push('', '// Step/direction driver (A4988): one pulse on STEP per step', 'void stepDir(int stepPin, int dirPin, long steps) {', '  digitalWrite(dirPin, steps >= 0 ? HIGH : LOW);', '  for (long i = 0; i < abs(steps); i++) {', '    digitalWrite(stepPin, HIGH);', '    delayMicroseconds(800);', '    digitalWrite(stepPin, LOW);', '    delayMicroseconds(800);', '  }', '}');
  if (gen.uses.has('distance')) out.push('', 'long readDistanceCm(int trig, int echo) {', '  digitalWrite(trig, LOW);', '  delayMicroseconds(2);',
    '  digitalWrite(trig, HIGH);', '  delayMicroseconds(10);', '  digitalWrite(trig, LOW);', '  long us = pulseIn(echo, HIGH);', '  return us / 58;', '}');
  out.push('', 'void setup() {', '  Serial.begin(9600);');
  const driven = drivenMotors(content);
  for (const o of objs) {
    const d = CATALOG[o.type];
    if (!d?.pins) continue;
    for (const p of d.pins) {
      const pin = conns[o.id]?.[p.name];
      if (pin == null || driven.has(o.id) || (gen.servos.has(o.id) && p.name === 'SIG') || p.role === 'sda' || p.role === 'scl') continue; // a driven motor's old pins are not its own any more
      const up = p.role === 'in' && (PULLUP.has(d.sim?.in) || (d.sim && p.name === 'SW'));
      out.push(`  pinMode(${pin}, ${up ? 'INPUT_PULLUP' : ['in', 'analog', 'int'].includes(p.role) ? 'INPUT' : 'OUTPUT'}); // ${o.name} ${p.name}`);
    }
  }
  for (const id of gen.servos) { const pin = conns[id]?.SIG; if (pin != null) out.push(`  ${servoVar(id)}.attach(${pin});`); if (gen.escs.has(id)) out.push(`  ${servoVar(id)}.writeMicroseconds(1000); // ESC armed at zero power`); }
  for (const s of gen.stbys) out.push(`  digitalWrite(${s}, HIGH); // TB6612 out of standby`);
  for (const id of gen.encoders) { const a = conns[id]?.A; if (a != null) out.push(`  attachInterrupt(digitalPinToInterrupt(${a}), ${encVar(id)}_pulse, RISING);`); }
  if (gen.uses.has('oled')) out.push('  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);', '  display.clearDisplay();', '  display.setTextColor(WHITE, BLACK);', '  display.display();');
  for (const id of gen.strips) out.push(`  ${stripVar(id)}.begin();`, `  ${stripVar(id)}.show();`);
  if (gen.uses.has('imu')) out.push('  mpu.begin();');
  if (gen.uses.has('ir')) { const rx = objs.find((o) => o.type === 'ir_receiver'); out.push(`  IrReceiver.begin(${conns[rx?.id]?.OUT ?? -1});`); if (!rx) gen.missing.add('IR receiver'); }
  for (const s of new Set([...gen.libs.values()].flatMap((l) => l.setup))) out.push(`  ${s}`);
  out.push(gen.setupCode.replace(/\n$/, ''), '}', '', 'void loop() {', gen.loopCode.replace(/\n$/, ''), '}', '');
  return { code: out.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n'), missing: [...gen.missing], board: boardOf(content) };
}

export const STARTER = {
  blocks: { languageVersion: 0, blocks: [{ type: 'arduino_program', x: 30, y: 30 }] },
};

// Mount a Blockly workspace. Returns { dispose, refresh, resize }.
export async function mountBlocks(host, { content, onChange, readOnly = false }) {
  const B = await loadBlockly();
  ctx.content = content;
  // Workspace colours come from the page theme (css/app.css) and follow the toggle.
  const makeTheme = () => {
    const cs = getComputedStyle(document.documentElement);
    const v = (n) => cs.getPropertyValue(n).trim();
    return B.Theme.defineTheme(`sprocket-${getTheme()}`, {
      base: B.Themes.Classic,
      componentStyles: {
        workspaceBackgroundColour: v('--paper'), toolboxBackgroundColour: v('--paper-2'), toolboxForegroundColour: v('--ink'),
        flyoutBackgroundColour: v('--raised'), flyoutForegroundColour: v('--muted'), flyoutOpacity: 0.96,
        scrollbarColour: v('--line-2'), insertionMarkerColour: v('--ink'), insertionMarkerOpacity: 0.3,
      },
      fontStyle: { family: 'Archivo, sans-serif', size: 11 },
    });
  };
  const ws = B.inject(host, { toolbox: TOOLBOX, theme: makeTheme(), renderer: 'zelos', trashcan: !readOnly, readOnly, media: BASE + 'media/', zoom: { controls: true, wheel: true, startScale: 0.75 },
    grid: { spacing: 24, length: 2, colour: '#7d958955', snap: true }, move: { scrollbars: true, drag: true, wheel: false } });
  const onTheme = () => ws.setTheme(makeTheme());
  window.addEventListener('themechange', onTheme);
  const gen = makeGenerator(B);
  try { B.serialization.workspaces.load(content.electronics?.blocks || STARTER, ws); }
  catch (e) { console.warn('blocks load failed', e); B.serialization.workspaces.load(STARTER, ws); }
  if (!ws.getTopBlocks().some((b) => b.type === 'arduino_program')) B.serialization.workspaces.load(STARTER, ws);

  const emit = () => {
    const res = generate(B, gen, ws, ctx.content);
    onChange(res.code, B.serialization.workspaces.save(ws), res.missing);
  };
  let t;
  const listener = (e) => { if (e.isUiEvent) return; clearTimeout(t); t = setTimeout(emit, 250); };
  ws.addChangeListener(listener);
  setTimeout(emit, 50);
  const ro = new ResizeObserver(() => B.svgResize(ws));
  ro.observe(host);
  return {
    refresh(c) { ctx.content = c; emit(); },
    dispose() { ro.disconnect(); window.removeEventListener('themechange', onTheme); ws.removeChangeListener(listener); ws.dispose(); },
  };
}
