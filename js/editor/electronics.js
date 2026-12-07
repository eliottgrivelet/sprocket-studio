// Wiring model + virtual microcontroller.
//
// Content format (mirrors the original's `electronics` block):
//   electronics: {
//     controller: <object id of the arduino/esp32>,
//     connections: { [componentId]: { [pinName]: controllerPinId } },
//     code: "<C++ sketch>", blocks: <Blockly JSON>, codeMode: 'code'|'blocks'
//   }
// Power (VCC/GND) is wired implicitly from the battery/controller.

import { CATALOG, CONTROLLERS } from './catalog.js';
import { Oled } from './oled.js';
import { gpsSentences, GPS_HOME, lcdState, tmState } from './libs.js';

// I2C addresses of the library-backed parts (a choice in the Design panel where the real board has a jumper)
const I2C_ADDR = { vl53l0x: 0x29, tcs34725: 0x29, qmc5883l: 0x0D, bmp280: 0x76, lcd1602: 0x27, pca9685: 0x40 };
export const i2cAddress = (o) => Number(o.props?.addr ?? I2C_ADDR[o.type] ?? -1);
// Serial parts: their baud rate, how often they send, and what
const UART_PARTS = {
  neo6m: { baud: 9600, period: 1000, emit: (hw, o, at) => { // NMEA once a second
    const f = hw.measure(o, 'gps') || { x: 0, y: 0, z: 0, speed: 0, course: 0 };
    const lat = GPS_HOME.lat - f.z / 111320, lng = GPS_HOME.lng + f.x / (111320 * Math.cos((GPS_HOME.lat * Math.PI) / 180));
    return [...gpsSentences({ lat, lng, alt: 12 + f.y, speed: f.speed, course: f.course }, new Date(hw.clock0 + at))].map((c) => c.charCodeAt(0));
  } },
  tf_luna: { baud: 115200, period: 10, emit: (hw, o) => { // 9-byte frame, 100 a second: 0x59 0x59 dist amp temp checksum
    const d = hw.measure(o, 'range'), ok = d != null && d >= 0.2;
    const cm = ok ? Math.round(d * 100 + (Math.random() - 0.5) * 2) : 0, amp = ok ? Math.min(30000, Math.round(3000 / Math.max(0.04, d * d))) : 40, temp = (25 + 256) * 8;
    const f = [0x59, 0x59, cm & 255, cm >> 8, amp & 255, amp >> 8, temp & 255, temp >> 8];
    return [...f, f.reduce((s, b) => s + b, 0) & 255];
  } },
};
// the motors (or servos) a driver board drives: [prop key, motor id]
export const drivesOf = (o) => (CATALOG[o.type]?.props || []).filter((p) => p[2] === 'motor' && o.props?.[p[0]]).map((p) => [p[0], o.props[p[0]]]);

export function controllerOf(content) {
  const objs = content.objects;
  const id = content.electronics?.controller;
  return objs.find((o) => o.id === id && CATALOG[o.type]?.controller) || objs.find((o) => CATALOG[o.type]?.controller) || null;
}

export function boardOf(content) {
  const c = controllerOf(content);
  return c ? CONTROLLERS[CATALOG[c.type].controller] : CONTROLLERS.arduino;
}

// Motors a driver board drives (L298N, TB6612, A4988, ESC) get their power from it, not from the controller's pins
export const drivenMotors = (content) => new Set(content.objects.flatMap((o) => drivesOf(o).map(([, id]) => id)));
export const wireables = (content) => { const driven = drivenMotors(content); return content.objects.filter((o) => CATALOG[o.type]?.pins && !driven.has(o.id)); };

export function ensureElectronics(content) {
  content.electronics ||= { controller: null, connections: {}, code: '', codeMode: 'code' };
  content.electronics.connections ||= {};
  const c = controllerOf(content);
  content.electronics.controller = c?.id || null;
  // Drop connections to deleted components.
  const ids = new Set(content.objects.map((o) => o.id));
  for (const k of Object.keys(content.electronics.connections)) if (!ids.has(k)) delete content.electronics.connections[k];
  return content.electronics;
}

export function pinName(board, id) { return board.pins.find((p) => p.id === id)?.name ?? `pin ${id}`; }

// Returns {ok, issues:[{level:'error'|'warn', text}]}
export function validate(content) {
  const issues = [];
  const ctrl = controllerOf(content);
  const comps = wireables(content);
  if (!comps.length) return { ok: true, issues };
  if (!ctrl) { issues.push({ level: 'error', text: 'Add an Arduino or ESP32 to control your parts.' }); return { ok: false, issues }; }
  const board = boardOf(content);
  const conns = content.electronics?.connections || {};
  const used = new Map();
  for (const o of comps) {
    if (CATALOG[o.type].driver && !drivesOf(o).length) issues.push({ level: 'warn', text: CATALOG[o.type].driver === 'pca9685' ? `${o.name}: choose the servos it drives (Design panel, "Channel" choices).` : `${o.name}: choose the motor it drives (Design panel, "Drives").` });
    const pins = CATALOG[o.type].pins;
    for (const p of pins) {
      const pin = conns[o.id]?.[p.name];
      if (pin == null && (p.optional || (p.motor && !o.props?.[p.motor]))) continue; // an enable pin with its jumper on, or a channel with no motor
      if (pin == null) { issues.push({ level: 'error', text: `${o.name}: ${p.name} isn't connected.` }); continue; }
      const bp = board.pins.find((x) => x.id === pin);
      if (!bp) { issues.push({ level: 'error', text: `${o.name}: ${p.name} is on a pin this board doesn't have.` }); continue; }
      if (p.role === 'pwm' && !bp.pwm && o.type !== 'led') issues.push({ level: 'warn', text: `${o.name}: ${p.name} needs a PWM pin (~) for speed control.` });
      if ((p.role === 'out' || p.role === 'pwm') && bp.inputOnly) issues.push({ level: 'error', text: `${o.name}: ${bp.name} is input-only.` });
      if (bp.reserved) issues.push({ level: 'warn', text: `${o.name}: ${bp.name} is used by Serial (USB). Pick another pin.` });
      if (p.role === 'analog' && !bp.analog) issues.push({ level: 'error', text: `${o.name}: ${p.name} needs an analog pin (A0–A5 on the Uno).` });
      if (p.role === 'sda' || p.role === 'scl') {
        const want = board.i2c[p.name === 'SCL' ? 'SCL' : 'SDA'];
        if (pin !== want) issues.push({ level: 'error', text: `${o.name}: ${p.name} must go to ${pinName(board, want)}, the board's I2C ${p.name} pin.` });
        continue; // I2C is a shared bus: several devices may use the same two pins
      }
      if (p.role === 'int' && p.name === 'A' && board.interruptPins && !board.interruptPins.includes(pin))
        issues.push({ level: 'warn', text: `${o.name}: put A on ${board.interruptPins.map((x) => pinName(board, x)).join(' or ')} to count pulses with attachInterrupt.` });
      const key = pin;
      if (used.has(key)) issues.push({ level: 'error', text: `${bp.name} is used by both ${used.get(key)} and ${o.name}.` });
      else used.set(key, o.name);
    }
  }
  // one motor chosen by two drivers follows only one of them
  const owner = new Map();
  for (const o of content.objects) for (const [, id] of drivesOf(o)) {
    const m = content.objects.find((x) => x.id === id);
    if (owner.has(id)) issues.push({ level: 'warn', text: `${m?.name || id} is chosen by both ${owner.get(id)} and ${o.name}; it can only follow one driver.` });
    else owner.set(id, o.name);
  }
  // two devices answering at one I2C address talk over each other
  const at = new Map();
  for (const o of comps) {
    if (!CATALOG[o.type].pins.some((p) => p.role === 'sda') || conns[o.id]?.SDA == null || i2cAddress(o) < 0) continue;
    const a = i2cAddress(o);
    if (at.has(a)) issues.push({ level: 'warn', text: `${at.get(a)} and ${o.name} both answer at I2C address 0x${a.toString(16).toUpperCase()}. Use another address if it has one, or an I2C multiplexer.` });
    else at.set(a, o.name);
  }
  return { ok: !issues.some((i) => i.level === 'error'), issues };
}

// Give every unconnected pin a sensible free pin (PWM pins first for motors).
export function autoWire(content) {
  const el = ensureElectronics(content);
  const board = boardOf(content);
  const used = new Set();
  for (const m of Object.values(el.connections)) for (const v of Object.values(m)) if (v != null) used.add(v);
  const i2cPins = new Set(Object.values(board.i2c || {}));
  const free = (wantPwm, needOut, role) => {
    const cands = board.pins.filter((p) => !p.reserved && !used.has(p.id) && !(needOut && p.inputOnly) && !i2cPins.has(p.id));
    let pick;
    if (role === 'analog') pick = cands.find((p) => p.analog && !p.pwm) || cands.find((p) => p.analog);
    else if (role === 'int' && board.interruptPins) pick = cands.find((p) => board.interruptPins.includes(p.id));
    pick ||= (wantPwm ? cands.find((p) => p.pwm) : cands.find((p) => !p.pwm && !p.analog)) || cands.find((p) => !p.analog) || cands[0];
    if (pick) used.add(pick.id);
    return pick?.id ?? null;
  };
  // Interrupt pins are scarce on the Uno (D2, D3): hand them to encoder A channels
  // first, before motors' PWM inputs take D3.
  const isIntA = (p) => p.role === 'int' && p.name === 'A';
  for (const pass of [true, false]) for (const o of wireables(content)) {
    const m = (el.connections[o.id] ||= {});
    for (const p of CATALOG[o.type].pins) {
      if (m[p.name] != null || isIntA(p) !== pass) continue;
      if (p.role === 'sda' || p.role === 'scl') { m[p.name] = board.i2c[p.name === 'SCL' ? 'SCL' : 'SDA']; continue; }
      // only channel A needs an interrupt; B is read inside the ISR
      m[p.name] = free(p.role === 'pwm', p.role !== 'in' && p.role !== 'analog' && p.role !== 'int', p.role === 'int' && p.name === 'B' ? 'in' : p.role);
    }
  }
}

// --------------------------------------------------------------------------
// Virtual board. The interpreter calls these; the simulator reads the outputs
// and supplies sensor callbacks.
const HALF_STEP = ['1000', '1100', '0100', '0110', '0010', '0011', '0001', '1001'];

export class Hardware {
  constructor(content, sensors, io) {
    this.board = boardOf(content);
    this.sensors = sensors; // { ultrasonicCm(obj), irDark(obj), irAnalog(obj), buttonPressed(obj) }
    this.io = io; // { serial(text), millis() }
    this.modes = new Map();
    this.values = new Map();
    this.servoAngles = new Map();
    this.tones = new Map();
    this.byPin = new Map(); // pin -> [{obj, pin: pinName}]
    this.byComp = new Map(); // compId -> {pinName: pin}
    const conns = content.electronics?.connections || {};
    for (const o of wireables(content)) {
      const m = conns[o.id] || {};
      this.byComp.set(o.id, m);
      for (const [name, pin] of Object.entries(m)) {
        if (pin == null) continue;
        if (!this.byPin.has(pin)) this.byPin.set(pin, []);
        this.byPin.get(pin).push({ obj: o, pin: name });
      }
    }
    // OLEDs: one framebuffer each; the sketch talks to the one on the I2C pins
    this.oleds = new Map();
    for (const o of content.objects) if (o.type === 'oled') this.oleds.set(o.id, new Oled());
    // Encoders: q = true quadrature count, view = what pins A/B currently show
    this.imus = new Map(); // obj -> register state
    for (const o of content.objects) if (o.type === 'imu') this.imus.set(o, { reg: 0, sleep: true, accFs: 0, gyroFs: 0 });
    this.pixels = new Map(); // DIN pin -> [[r,g,b], ...]
    this.irReceivers = content.objects.filter((o) => o.type === 'ir_receiver');
    this.encoders = new Map();
    this.watched = new Set();
    for (const o of content.objects) if (CATALOG[o.type]?.encoder || CATALOG[o.type]?.sim?.in === 'knob') this.encoders.set(o.id, { obj: o, q: 0, view: 0 });
    // Driver boards (L298N, TB6612, A4988, ESC): which motor each one drives, from its "Drives" choices
    this.driven = new Map(); // motor id -> { drv, ch: 'A' | 'B' | '' }
    for (const o of content.objects) {
      if (!CATALOG[o.type]?.driver) continue;
      for (const [key, id] of drivesOf(o)) this.driven.set(id, { drv: o, ch: key === 'motor' ? '' : key === 'motorA' ? 'A' : key === 'motorB' ? 'B' : +key.slice(2) }); // PCA9685: ch0..ch15
    }
    this.stepCounts = new Map(); // step/dir driver id -> steps (DIR HIGH counts up)
    // Library-backed parts: displays, servo boards and serial parts keep their state here
    this.objects = content.objects;
    this.lcds = new Map(); // LCD id -> HD44780 state
    this.tm1637s = new Map(); // TM1637 id -> segments
    this.pcas = new Map(); // PCA9685 id -> { freq, ch: [{ on, off }], angles }
    for (const o of content.objects) {
      if (o.type === 'lcd1602') this.lcds.set(o.id, lcdState());
      if (o.type === 'tm1637') this.tm1637s.set(o.id, tmState());
      if (o.type === 'pca9685') this.pcas.set(o.id, { freq: 0, ch: Array.from({ length: 16 }, () => ({ on: 0, off: 4096 })), angles: [] });
    }
    this.uarts = new Map();
    this.clock0 = Date.now(); // the GPS sends today's date and time
  }

  // ---- library-backed parts (js/editor/libs.js talks to these)
  // the part of this type on the I2C pins that answers at addr (null: nothing ACKs, begin() fails)
  i2cPart(type, addr) {
    for (const o of this.objects) if (o.type === type && this.onBus(o.id) && i2cAddress(o) === Math.trunc(addr)) return o;
    return null;
  }
  // the part of this type whose named pins are wired to exactly these board pins
  partOnPins(type, pins) {
    for (const o of this.objects) {
      if (o.type !== type) continue;
      const m = this.byComp.get(o.id);
      if (m && Object.entries(pins).every(([n, p]) => p != null && p >= 0 && m[n] === p)) return o;
    }
    const o = this.objects.find((x) => x.type === type && this.byComp.get(x.id));
    if (o && Object.values(pins).every((p) => Number.isInteger(p) && p >= 0)) {
      const m = this.byComp.get(o.id), say = (q) => Object.keys(pins).map((n) => `${n} on ${q[n] ?? '(not wired)'}`).join(', ');
      this.note(`${o.name}: the code uses ${say(pins)}, but it is wired ${say(m)}. Change the pin numbers in the code to match.`);
    }
    return null;
  }
  measure(o, what) { return this.sensors.measure?.(o, what) ?? null; }
  // HX711 raw counts for the load cell it reads: 420 counts a gram on the 1 kg cell, 84 on 5 kg, 21 on 20 kg
  loadCounts(hx) {
    const cell = this.objects.find((o) => o.id === hx.props?.cell && o.type === 'load_cell');
    const kg = parseFloat(cell?.params?.size) || 1, g = cell ? this.measure(cell, 'load') || 0 : 0;
    return Math.max(-8388608, Math.min(8388607, 84000 + g * (420 / kg)));
  }
  // Bytes a serial part has sent to board pin rx by `now` (ms), at its own baud rate.
  // Listening at the wrong baud rate gives garbage, as it does on a real board.
  uartPoll(rx, baud, now) {
    const hit = (this.byPin.get(rx) || []).find((e) => e.pin === 'TX' && UART_PARTS[e.obj.type]);
    if (!hit) return [];
    const dev = UART_PARTS[hit.obj.type], o = hit.obj;
    let st = this.uarts.get(o.id);
    if (!st) this.uarts.set(o.id, (st = { next: dev.period, msg: null, at: 0, i: 0 }));
    const out = [];
    for (let guard = 0; guard < 400; guard++) {
      if (!st.msg) {
        if (now < st.next) break;
        if (now - st.next > 2000) st.next = now - ((now - st.next) % dev.period); // nobody listened for a while: those bytes are gone
        st.msg = dev.emit(this, o, st.next); st.at = st.next; st.i = 0; st.next += dev.period;
      }
      const sent = Math.min(st.msg.length, Math.floor(((now - st.at) * dev.baud) / 10000)); // 10 bits a byte
      while (st.i < sent) out.push(st.msg[st.i++]);
      if (st.i < st.msg.length) break;
      st.msg = null;
    }
    return baud === dev.baud ? out : out.map(() => Math.floor(Math.random() * 256));
  }

  onBus(id) { const { SDA, SCL } = this.board.i2c || {}; const m = this.byComp.get(id); return m?.SDA === SDA && m?.SCL === SCL; }
  oledDevice() {
    for (const [id, dev] of this.oleds) if (this.onBus(id)) return dev;
    return null; // nothing answers at 0x3C: begin() fails, as on a real board
  }

  // --- MPU6050 (I2C 0x68). Powers up asleep (data reads 0) until PWR_MGMT_1 is cleared,
  // like the real chip; the Adafruit library's begin() does that for you.
  imuDevice() {
    for (const o of this.imus.keys()) if (this.onBus(o.id)) return o;
    return null;
  }
  imuRead() { // SI units in the chip's frame
    const o = this.imuDevice();
    const s = o ? this.sensors.imu?.(o) : null;
    return s ? { acc: s.acc, gyro: s.gyro, temp: s.temp ?? 25 } : null;
  }
  i2cWrite(addr, bytes) {
    if (addr === 0x3C || addr === 0x3D) return !!this.oledDevice();
    if (addr !== 0x68) return false;
    const o = this.imuDevice();
    if (!o) return false;
    const st = this.imus.get(o);
    if (bytes.length) st.reg = bytes[0];
    for (let k = 1; k < bytes.length; k++) {
      const r = st.reg + k - 1, v = bytes[k];
      if (r === 0x6B) st.sleep = !!(v & 0x40);
      if (r === 0x1B) st.gyroFs = (v >> 3) & 3;
      if (r === 0x1C) st.accFs = (v >> 3) & 3;
    }
    return true;
  }
  i2cRead(addr, n) {
    if (addr !== 0x68) return [];
    const o = this.imuDevice();
    if (!o) return [];
    const st = this.imus.get(o);
    const regs = new Uint8Array(128);
    const s16 = (r, v) => { v = Math.max(-32768, Math.min(32767, Math.round(v))) & 0xffff; regs[r] = v >> 8; regs[r + 1] = v & 255; };
    const d = this.imuRead();
    if (d && !st.sleep) {
      const aL = 16384 / (1 << st.accFs) / 9.80665, gL = (131 / (1 << st.gyroFs)) * (180 / Math.PI);
      s16(0x3B, d.acc.x * aL); s16(0x3D, d.acc.y * aL); s16(0x3F, d.acc.z * aL);
      s16(0x41, (d.temp - 36.53) * 340);
      s16(0x43, d.gyro.x * gL); s16(0x45, d.gyro.y * gL); s16(0x47, d.gyro.z * gL);
    }
    regs[0x1B] = st.gyroFs << 3; regs[0x1C] = st.accFs << 3; regs[0x6B] = st.sleep ? 0x40 : 0; regs[0x75] = 0x68;
    const out = [];
    for (let k = 0; k < n; k++) out.push(regs[(st.reg + k) & 127]);
    st.reg = (st.reg + n) & 127;
    return out;
  }

  // --- IR remote: button presses queue up on every IR receiver's OUT pin
  irSend(command, repeat = false) {
    for (const o of this.irReceivers) {
      const pin = this.pinOf(o, 'OUT');
      if (pin == null) continue;
      const q = (this.irQueue ||= new Map()).get(pin) || [];
      if (q.length < 8) q.push({ address: 0, command, repeat });
      this.irQueue.set(pin, q);
    }
  }
  irTake(pin) { return this.irQueue?.get(pin)?.shift() || null; }
  irPeek(pin) { return !!this.irQueue?.get(pin)?.length; }

  // --- NeoPixel strips: the last show() per data pin
  neopixelShow(pin, colors) { this.pixels.set(pin, colors); this.pixelVersion = (this.pixelVersion || 0) + 1; }

  // --- encoders
  setEncoder(obj, q) { const e = this.encoders.get(obj.id); if (e) e.q = q; }
  encoderCount(obj) { return this.encoders.get(obj.id)?.q ?? 0; }
  watchPin(pin, on) { if (on) this.watched.add(pin); else this.watched.delete(pin); }
  // Quadrature edges between what the pins show and the true count, oldest first.
  // Channel A leads B when turning forward.
  takeEdges() {
    const out = [];
    const lv = (v) => { const s = ((v % 4) + 4) % 4; return [s === 1 || s === 2, s >= 2]; };
    for (const enc of this.encoders.values()) {
      const m = this.byComp.get(enc.obj.id) || {}, knob = !CATALOG[enc.obj.type].encoder;
      const pins = { A: m.A ?? m.CLK, B: m.B ?? m.DT }; // a KY-040 knob idles HIGH: its levels are inverted
      if (!this.watched.has(pins.A) && !this.watched.has(pins.B)) { enc.view = enc.q; continue; }
      const dir = Math.sign(enc.q - enc.view);
      if (Math.abs(enc.q - enc.view) > 4000) enc.view = enc.q - dir * 4000; // way too fast: pulses are lost
      while (enc.view !== enc.q) {
        const [a0] = lv(enc.view), nv = enc.view + dir, [a1, b1] = lv(nv);
        const pin = a0 !== a1 ? pins.A : pins.B;
        out.push({ pin, rising: (a0 !== a1 ? a1 : b1) !== knob, apply: () => { enc.view = nv; } });
        enc.view = nv; // apply() re-sets this when the edge is replayed, before its ISR runs
      }
    }
    return out;
  }
  isWatched(obj) { const m = this.byComp.get(obj.id) || {}; return this.watched.has(m.A ?? m.CLK) || this.watched.has(m.B ?? m.DT); } // polled pins show the true count
  finishEdges() { for (const enc of this.encoders.values()) enc.view = enc.q; }
  encoderLevel(obj, name) {
    const e = this.encoders.get(obj.id);
    if (!e) return 0;
    const s = (((this.isWatched(obj) ? e.view : e.q) % 4) + 4) % 4;
    return name === 'A' ? (s === 1 || s === 2 ? 1 : 0) : s >= 2 ? 1 : 0;
  }

  // --- interpreter-facing API
  pinMode(pin, mode) { this.modes.set(pin, mode); }
  write(pin, v) {
    const was = this.values.get(pin) || 0;
    this.values.set(pin, v);
    if (v > 0 && was === 0) for (const { obj, pin: name } of this.byPin.get(pin) || []) { // a STEP pulse: one step, the way DIR says, if enabled (EN low or unwired)
      if (name !== 'STEP' || CATALOG[obj.type]?.driver !== 'stepdir' || this.level(obj, 'EN') > 0.5) continue;
      this.stepCounts.set(obj.id, (this.stepCounts.get(obj.id) || 0) + (this.level(obj, 'DIR') > 0.5 ? 1 : -1));
    }
    for (const { obj } of this.byPin.get(pin) || []) if (obj.type === 'stepper') (this.dirtySteppers ||= new Set()).add(obj);
  }
  // Called by the interpreter whenever time passes (delay, or a frame boundary).
  // Steppers only see coil patterns that were held for a while, not the
  // instant in-between states while four pins are written one after another.
  settle() {
    if (!this.dirtySteppers?.size) return;
    for (const obj of this.dirtySteppers) this.stepperUpdate(obj);
    this.dirtySteppers.clear();
  }

  // 28BYJ-48 via ULN2003: decode the coil pattern on IN1..IN4 into half-steps.
  // Any wave/full/half-step sequence works; a wrong pin order produces
  // non-adjacent patterns and the motor just buzzes in place, like the real one.
  stepperUpdate(obj) {
    const key = ['IN1', 'IN2', 'IN3', 'IN4'].map((n) => (this.level(obj, n) > 0 ? '1' : '0')).join('');
    const st = (this.steppers ||= new Map()).get(obj.id) || { phase: null, pos: 0, on: false };
    this.steppers.set(obj.id, st);
    st.on = key !== '0000';
    const idx = HALF_STEP.indexOf(key);
    if (idx < 0) return;
    if (st.phase != null) {
      const d = ((idx - st.phase + 12) % 8) - 4; // -4..3 half-steps
      if (d !== -4) st.pos += d;
    }
    st.phase = idx;
  }
  read(pin) {
    for (const { obj, pin: name } of this.byPin.get(pin) || []) {
      const sim = CATALOG[obj.type]?.sim;
      if (sim?.in === 'knob' && (name === 'CLK' || name === 'DT')) return 1 - this.encoderLevel(obj, name === 'CLK' ? 'A' : 'B');
      if (sim?.in) { const v = this.sensors.simInput?.(obj, name); if (v != null) return v >= 0.5 ? 1 : 0; }
      if (obj.type === 'button' && name === 'SIG') return this.sensors.buttonPressed(obj) ? 1 : 0;
      if (obj.type === 'ir_sensor' && name === 'OUT') return this.sensors.irDark(obj) ? 1 : 0;
      if (obj.type === 'ultrasonic' && name === 'ECHO') return 0;
      if (CATALOG[obj.type]?.encoder && (name === 'A' || name === 'B')) return this.encoderLevel(obj, name);
      if (obj.type === 'potentiometer') return this.sensors.potValue?.(obj) > 50 ? 1 : 0;
    }
    if (this.values.has(pin)) return this.values.get(pin) > 0 ? 1 : 0;
    return this.modes.get(pin) === 2 ? 1 : 0; // INPUT_PULLUP floats high
  }
  analogRead(pin) {
    const max = this.board.label.startsWith('ESP32') ? 4095 : 1023; // 12-bit vs 10-bit ADC
    for (const { obj, pin: name } of this.byPin.get(pin) || []) {
      if (CATALOG[obj.type]?.sim?.in) { const v = this.sensors.simInput?.(obj, name); if (v != null) return Math.round(Math.min(1, Math.max(0, v)) * max); }
      if (obj.type === 'ir_sensor') return Math.round((this.sensors.irAnalog(obj) / 1023) * max);
      if (obj.type === 'button') return this.sensors.buttonPressed(obj) ? max : 0;
      if (obj.type === 'potentiometer') return Math.round((Math.min(100, Math.max(0, this.sensors.potValue?.(obj) ?? 50)) / 100) * max);
    }
    return Math.floor(Math.random() * 8);
  }
  pulseIn(pin) {
    for (const { obj, pin: name } of this.byPin.get(pin) || []) {
      if (obj.type === 'ultrasonic' && name === 'ECHO') {
        const trig = this.byComp.get(obj.id)?.TRIG;
        if (trig == null) return 0;
        return Math.round(this.sensors.ultrasonicCm(obj) * 58.2);
      }
    }
    return 0;
  }
  tone(pin, f) { this.tones.set(pin, f); }
  noTone(pin) { this.tones.delete(pin); }
  servo(pin, angle) { this.servoAngles.set(pin, angle); }
  serial(text) { this.io.serial(text); }
  millis() { return this.io.millis(); }

  // --- simulator-facing outputs
  pinOf(obj, name) { return this.byComp.get(obj.id)?.[name]; }
  // A one-time message beside the serial output (not an error: the sketch keeps running, as on a real board).
  note(text) { this.noted ||= new Set(); if (this.noted.has(text)) return; this.noted.add(text); this.io.note?.(text); }
  level(obj, name) { const p = this.pinOf(obj, name); return p == null ? 0 : (this.values.get(p) || 0) / 255; }
  motorSpeed(obj) { // -1..1
    if (this.driven.has(obj.id)) return this.driverSpeed(obj);
    const s = this.level(obj, 'IN1') - this.level(obj, 'IN2');
    return obj.props?.invert ? -s : s;
  }
  servoAngle(obj) {
    const dr = this.driven.get(obj.id);
    if (dr?.drv.type === 'pca9685') return this.pcaAngle(dr.drv.id, dr.ch);
    const p = this.pinOf(obj, 'SIG'); return p == null ? 90 : (this.servoAngles.get(p) ?? 90);
  }
  // A servo on a PCA9685 channel follows pulses of 0.5-2.5 ms; at more than 400 Hz (the chip starts at 1 kHz) there are none it understands
  pcaAngle(id, ch) {
    const st = this.pcas.get(id);
    if (!st) return 90;
    const c = st.ch[ch];
    if (c && st.freq >= 24 && st.freq <= 400 && c.off < 4096) {
      const us = (((c.off - c.on + 4096) % 4096) * 1e6) / st.freq / 4096;
      if (us >= 400 && us <= 2600) st.angles[ch] = Math.max(0, Math.min(180, ((us - 544) * 180) / (2400 - 544)));
    }
    return st.angles[ch] ?? 90;
  }
  gripperAngle(obj) { const p = this.pinOf(obj, 'SIG'); return p == null ? 0 : (this.servoAngles.get(p) ?? 0); } // unwired = open
  stepperHalfSteps(obj) { if (this.driven.has(obj.id)) return this.stepDirSteps(obj);
    const s = this.steppers?.get(obj.id); return s ? (obj.props?.invert ? -s.pos : s.pos) : 0; }
  // --- motor driver boards
  drivenBy(obj) { return this.driven.get(obj.id); }
  // H-bridge boards: direction from the two IN pins, speed from the enable PWM. -1..1
  driverSpeed(obj) {
    const { drv, ch } = this.driven.get(obj.id), t = CATALOG[drv.type].driver;
    const hi = (n) => this.level(drv, n) > 0.5 ? 1 : 0;
    const en = (n) => this.pinOf(drv, n) == null ? 1 : this.level(drv, n); // L298N: no wire = jumper on = full speed
    let s = 0;
    const lv = (n) => this.level(drv, n); // PWM on an IN pin works too (ENA jumpered): the speed follows its duty cycle
    if (t === 'l298n') s = ch === 'B' ? (lv('IN3') - lv('IN4')) * en('ENB') : (lv('IN1') - lv('IN2')) * en('ENA');
    else if (t === 'tb6612') s = hi('STBY') ? (ch === 'B' ? (hi('BIN1') - hi('BIN2')) * this.level(drv, 'PWMB') : (hi('AIN1') - hi('AIN2')) * this.level(drv, 'PWMA')) : 0;
    return obj.props?.invert ? -s : s;
  }
  // ESC: Servo pulses 1000 µs (stop) to 2000 µs (full) -> 0..1; a reversible (3D) ESC: 1500 stop, 1000 full reverse -> -1..1; no signal = off
  escThrottle(obj) {
    const e = this.driven.get(obj.id);
    if (!e || CATALOG[e.drv.type].driver !== 'esc') return 0;
    const p = this.pinOf(e.drv, 'SIG');
    if (p == null || !this.servoAngles.has(p)) return 0;
    const us = 544 + (this.servoAngles.get(p) * (2400 - 544)) / 180;
    if (e.drv.params?.kind === 'reversible') { const r = (us - 1500) / 500; return Math.abs(r) < 0.05 ? 0 : Math.min(1, Math.max(-1, r)); }
    return Math.min(1, Math.max(0, (us - 1000) / 1000));
  }
  stepDirSteps(obj) { const e = this.driven.get(obj.id); return e ? (this.stepCounts.get(e.drv.id) || 0) * (obj.props?.invert ? -1 : 1) : 0; }
  stepperOn(obj) { return !!this.steppers?.get(obj.id)?.on; }
  toneOf(obj) { const p = this.pinOf(obj, 'SIG'); if (p == null) return 0; return this.tones.get(p) || (this.values.get(p) > 0 ? 2000 : 0); }
}
