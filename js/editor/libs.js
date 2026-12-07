// Arduino libraries for the library-backed parts, run by the interpreter.
// Each one talks to its part the way the real library does: I2C parts answer only on the
// board's SDA/SCL pins (and at their address), serial parts only on the pin their TX is wired
// to and at their baud rate, and slow chips take as long as the real ones.
//
//   VL53L0X (Pololu) + Adafruit_VL53L0X, SoftwareSerial (TF-Luna, NEO-6M), TinyGPS++, HX711,
//   Adafruit_TCS34725, QMC5883LCompass, Adafruit_BMP280, DHT, LiquidCrystal_I2C,
//   TM1637Display, Adafruit_PWMServoDriver.

export const LIB_CLASSES = ['VL53L0X', 'Adafruit_VL53L0X', 'VL53L0X_RangingMeasurementData_t', 'SoftwareSerial', 'TinyGPSPlus', 'HX711',
  'Adafruit_TCS34725', 'QMC5883LCompass', 'Adafruit_BMP280', 'DHT', 'LiquidCrystal_I2C', 'TM1637Display', 'Adafruit_PWMServoDriver'];

const STANDBY = { STANDBY_MS_1: 0, STANDBY_MS_63: 1, STANDBY_MS_125: 2, STANDBY_MS_250: 3, STANDBY_MS_500: 4, STANDBY_MS_1000: 5, STANDBY_MS_2000: 6, STANDBY_MS_4000: 7 };
export const LIB_CONSTS = {
  DHT11: 11, DHT12: 12, DHT21: 21, DHT22: 22, AM2301: 21,
  TCS34725_INTEGRATIONTIME_2_4MS: 0xFF, TCS34725_INTEGRATIONTIME_24MS: 0xF6, TCS34725_INTEGRATIONTIME_50MS: 0xEB, TCS34725_INTEGRATIONTIME_60MS: 0xE7,
  TCS34725_INTEGRATIONTIME_101MS: 0xD6, TCS34725_INTEGRATIONTIME_120MS: 0xCE, TCS34725_INTEGRATIONTIME_154MS: 0xC0, TCS34725_INTEGRATIONTIME_180MS: 0xB5,
  TCS34725_INTEGRATIONTIME_199MS: 0xAD, TCS34725_INTEGRATIONTIME_240MS: 0x9C, TCS34725_INTEGRATIONTIME_300MS: 0x83, TCS34725_INTEGRATIONTIME_360MS: 0x6A,
  TCS34725_INTEGRATIONTIME_401MS: 0x59, TCS34725_INTEGRATIONTIME_420MS: 0x51, TCS34725_INTEGRATIONTIME_480MS: 0x38, TCS34725_INTEGRATIONTIME_499MS: 0x30,
  TCS34725_INTEGRATIONTIME_540MS: 0x1F, TCS34725_INTEGRATIONTIME_600MS: 0x06, TCS34725_INTEGRATIONTIME_614MS: 0x00,
  TCS34725_GAIN_1X: 0, TCS34725_GAIN_4X: 1, TCS34725_GAIN_16X: 2, TCS34725_GAIN_60X: 3,
  BMP280_ADDRESS: 0x77, BMP280_ADDRESS_ALT: 0x76, BMP280_CHIPID: 0x58,
  MODE_SLEEP: 0, MODE_FORCED: 1, MODE_NORMAL: 3, SAMPLING_NONE: 0, SAMPLING_X1: 1, SAMPLING_X2: 2, SAMPLING_X4: 3, SAMPLING_X8: 4, SAMPLING_X16: 5,
  FILTER_OFF: 0, FILTER_X2: 1, FILTER_X4: 2, FILTER_X8: 3, FILTER_X16: 4, ...STANDBY,
  VcselPeriodPreRange: 0, VcselPeriodFinalRange: 1, SEG_A: 0x01, SEG_B: 0x02, SEG_C: 0x04, SEG_D: 0x08, SEG_E: 0x10, SEG_F: 0x20, SEG_G: 0x40, SEG_DP: 0x80,
  LCD_5x8DOTS: 0, LCD_5x10DOTS: 4,
};

// Library calls that return floats (so Serial.print shows decimals, like on a real board)
export const FLOAT_METHODS = new Set(['readTemperature', 'readHumidity', 'computeHeatIndex', 'convertCtoF', 'convertFtoC', 'readPressure', 'readAltitude',
  'seaLevelForAltitude', 'get_units', 'get_scale', 'lat', 'lng', 'meters', 'kilometers', 'miles', 'feet', 'knots', 'mph', 'mps', 'kmph', 'deg', 'hdop',
  'distanceBetween', 'courseTo']);

const NOPE = Symbol('not a library object');
const sleep = (ms) => ({ __sleep: Math.max(0, ms) });
const fmt = (v, isFloat, decimals = 2) => (typeof v === 'string' ? v : isFloat ? (Number.isFinite(v) ? v.toFixed(decimals) : (Number.isNaN(v) ? 'nan' : 'inf')) : String(Math.trunc(v)));
const noise = (k) => (Math.random() - 0.5) * 2 * k;

// ---------------------------------------------------------------- GPS sentences
export const GPS_HOME = { lat: 51.4779, lng: -0.0015 }; // Royal Observatory, Greenwich: walk east and the longitude turns positive
const M_PER_DEG = 111320;
function nmea(body) { let cs = 0; for (const ch of body) cs ^= ch.charCodeAt(0); return `$${body}*${cs.toString(16).toUpperCase().padStart(2, '0')}\r\n`; }
const ddmm = (v, degDigits) => { const a = Math.abs(v), d = Math.floor(a), m = (a - d) * 60; return `${String(d).padStart(degDigits, '0')}${m.toFixed(5).padStart(8, '0')}`; };
// $GPRMC + $GPGGA for one fix, as a NEO-6M sends once a second
export function gpsSentences(fix, date) {
  const p2 = (n) => String(n).padStart(2, '0');
  const t = `${p2(date.getUTCHours())}${p2(date.getUTCMinutes())}${p2(date.getUTCSeconds())}.00`;
  const d = `${p2(date.getUTCDate())}${p2(date.getUTCMonth() + 1)}${p2(date.getUTCFullYear() % 100)}`;
  const lat = `${ddmm(fix.lat, 2)},${fix.lat >= 0 ? 'N' : 'S'}`, lng = `${ddmm(fix.lng, 3)},${fix.lng >= 0 ? 'E' : 'W'}`;
  return nmea(`GPRMC,${t},A,${lat},${lng},${(fix.speed / 0.514444).toFixed(3)},${fix.course.toFixed(2)},${d},,,A`)
    + nmea(`GPGGA,${t},${lat},${lng},1,08,0.90,${fix.alt.toFixed(1)},M,45.9,M,,`);
}

// TinyGPS++: parses the NMEA characters fed to encode()
function tinyGps() {
  const f = (cls, extra) => ({ __lib: true, __class: cls, valid: false, updated: false, at: 0, ...extra });
  return { __lib: true, __data: true, __class: 'TinyGPSPlus', line: '', chars: 0, withFix: 0, failed: 0, passed: 0,
    location: f('TinyGPSLocation', { lat: 0, lng: 0 }), date: f('TinyGPSDate', { v: 0 }), time: f('TinyGPSTime', { v: 0 }),
    speed: f('TinyGPSSpeed', { v: 0 }), course: f('TinyGPSCourse', { v: 0 }), altitude: f('TinyGPSAltitude', { v: 0 }),
    satellites: f('TinyGPSInteger', { v: 0 }), hdop: f('TinyGPSHDOP', { v: 0 }) };
}
function gpsEncode(g, c, now) {
  g.chars++;
  const ch = String.fromCharCode(c & 255);
  if (ch === '$') { g.line = '$'; return 0; }
  if (!g.line) return 0;
  if (ch !== '\r' && ch !== '\n') { g.line += ch; return 0; }
  const s = g.line; g.line = '';
  const m = /^\$([^*]*)\*([0-9A-F]{2})$/.exec(s);
  if (!m) return 0;
  let cs = 0; for (const x of m[1]) cs ^= x.charCodeAt(0);
  if (cs !== parseInt(m[2], 16)) { g.failed++; return 0; }
  g.passed++;
  const p = m[1].split(','), type = p[0].slice(2);
  const deg = (v, h) => { if (!v) return null; const i = v.indexOf('.') - 2; const r = +v.slice(0, i) + +v.slice(i) / 60; return h === 'S' || h === 'W' ? -r : r; };
  const set = (o, vals) => Object.assign(o, vals, { valid: true, updated: true, at: now });
  const time = (v) => { if (v) set(g.time, { v: Math.round(+v * 100) }); };
  if (type === 'RMC') {
    time(p[1]);
    if (p[2] !== 'A') return 1;
    g.withFix++;
    set(g.location, { lat: deg(p[3], p[4]), lng: deg(p[5], p[6]) });
    set(g.speed, { v: Math.round(+p[7] * 100) }); set(g.course, { v: Math.round(+p[8] * 100) });
    if (p[9]) set(g.date, { v: +p[9] });
    return 1;
  }
  if (type === 'GGA') {
    time(p[1]);
    set(g.satellites, { v: +p[7] || 0 }); set(g.hdop, { v: Math.round(+p[8] * 100) || 0 });
    if (!(+p[6] > 0)) return 1;
    g.withFix++;
    set(g.location, { lat: deg(p[2], p[3]), lng: deg(p[4], p[5]) });
    set(g.altitude, { v: Math.round(+p[9] * 100) });
    return 1;
  }
  return 1;
}
export function distanceBetween(lat1, lng1, lat2, lng2) { // metres, as TinyGPSPlus::distanceBetween
  const r = Math.PI / 180, dl = (lng1 - lng2) * r;
  const [s1, c1, s2, c2] = [Math.sin(lat1 * r), Math.cos(lat1 * r), Math.sin(lat2 * r), Math.cos(lat2 * r)];
  const d = Math.sqrt((c1 * s2 - s1 * c2 * Math.cos(dl)) ** 2 + (c2 * Math.sin(dl)) ** 2);
  return Math.atan2(d, s1 * s2 + c1 * c2 * Math.cos(dl)) * 6372795;
}
export function courseTo(lat1, lng1, lat2, lng2) {
  const r = Math.PI / 180, dl = (lng2 - lng1) * r;
  const a = Math.atan2(Math.sin(dl) * Math.cos(lat2 * r), Math.cos(lat1 * r) * Math.sin(lat2 * r) - Math.sin(lat1 * r) * Math.cos(lat2 * r) * Math.cos(dl));
  return ((a / r) + 360) % 360;
}
export const cardinal = (c) => ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round(c / 22.5) % 16];

// ---------------------------------------------------------------- TM1637 digits
export const SEG_DIGITS = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f, 0x77, 0x7c, 0x39, 0x5e, 0x79, 0x71];
function tmNumber(st, num, dots, lz, len, pos, base = 10) {
  num = Math.trunc(num); len = Math.max(1, Math.min(4, Math.trunc(len))); pos = Math.max(0, Math.min(3, Math.trunc(pos)));
  let neg = false;
  if (base === 10 && num < 0) { neg = true; num = -num; }
  const d = new Array(len).fill(0);
  if (num === 0 && !lz) d[len - 1] = SEG_DIGITS[0];
  else for (let i = len - 1; i >= 0; i--) {
    const digit = num % base;
    d[i] = digit === 0 && num === 0 && !lz ? 0 : SEG_DIGITS[digit];
    if (digit === 0 && num === 0 && neg) { d[i] = 0x40; neg = false; }
    num = Math.floor(num / base);
  }
  for (let i = 0; i < len && dots; i++) { d[i] |= dots & 0x80; dots = (dots << 1) & 0xff; }
  tmSegments(st, d, len, pos);
}
function tmSegments(st, segs, len = 4, pos = 0) {
  for (let i = 0; i < Math.min(len, segs.length) && pos + i < 4; i++) st.segs[pos + i] = segs[i] & 0xff;
  st.lit = st.pending; // brightness takes effect with the next write, like the chip
  st.version++;
}

// ---------------------------------------------------------------- construct
export function construct(type, args, sk) {
  const L = (cls, extra) => ({ __lib: true, __class: cls, ...extra });
  switch (type) {
    case 'VL53L0X': return L('VL53L0X', { dev: null, cont: false });
    case 'Adafruit_VL53L0X': return L('Adafruit_VL53L0X', { dev: null });
    case 'VL53L0X_RangingMeasurementData_t': return { __data: true, __class: 'RangeData', RangeMilliMeter: 0, RangeStatus: 0 };
    case 'SoftwareSerial': return L('SoftwareSerial', { rx: Math.trunc(args[0] ?? -1), tx: Math.trunc(args[1] ?? -1), baud: 0, buf: [], over: false });
    case 'TinyGPSPlus': return tinyGps();
    case 'HX711': return L('HX711', { dt: -1, sck: -1, offset: 0, scale: 1 });
    case 'Adafruit_TCS34725': return L('TCS34725', { it: args[0] ?? 0xFF, gain: args[1] ?? 0, dev: null });
    case 'QMC5883LCompass': return L('QMC5883L', { addr: 0x0D, x: 0, y: 0, z: 0, ox: 0, oy: 0, oz: 0, sx: 1, sy: 1, sz: 1 });
    case 'Adafruit_BMP280': return L('BMP280', { dev: null });
    case 'DHT': return L('DHT', { pin: Math.trunc(args[0] ?? -1), kind: Math.trunc(args[1] ?? 22), last: -1e9, t: NaN, h: NaN });
    case 'LiquidCrystal_I2C': return L('LCD', { addr: Math.trunc(args[0] ?? 0x27), cols: args[1] ?? 16, rows: args[2] ?? 2, dev: null });
    case 'TM1637Display': return L('TM1637', { clk: Math.trunc(args[0] ?? -1), dio: Math.trunc(args[1] ?? -1) });
    case 'Adafruit_PWMServoDriver': return L('PCA9685', { addr: Math.trunc(args[0] ?? 0x40), dev: null });
  }
  return null;
}

// ---------------------------------------------------------------- member calls
// A generator: slow chips yield sleeps. Returns NOPE when obj is not a library object.
export function* callLib(sk, obj, prop, a, e, scope) {
  if (!obj?.__lib) return NOPE;
  const hw = sk.hw, now = () => sk.vt ?? hw.millis?.() ?? 0;
  const out = function* (i, v) { const n = e.args[i]; if (!n) return; yield* sk.assignTo(n.k === 'Un' && n.op === '&' ? n.arg : n, v, scope); };
  const bad = () => sk.err(`'${obj.__class}' has no member named '${prop}' in this simulator`, e);
  const text = () => { // what print() would show for its argument
    if (!a.length) return '';
    const v = a[0];
    if (typeof v === 'string') return v;
    if (a.length === 1 && sk.isChar(e.args[0], scope)) return String.fromCharCode(v);
    if (a.length > 1 && sk.isInt(e.args[0], scope)) return Math.trunc(v).toString(a[1]).toUpperCase();
    return fmt(v, !sk.isInt(e.args[0], scope), a[1] ?? 2);
  };
  switch (obj.__class) {
    case 'VL53L0X': {
      const range = () => { const d = obj.dev && hw.measure(obj.dev, 'range'); return d == null || d > 2 ? 8190 : Math.max(20, Math.round(d * 1000 + noise(2))); };
      switch (prop) {
        case 'init': obj.dev = hw.i2cPart('vl53l0x', 0x29); return obj.dev ? 1 : 0;
        case 'setTimeout': case 'setAddress': case 'stopContinuous': return;
        case 'getTimeout': return 500;
        case 'getAddress': return 0x29;
        case 'timeoutOccurred': return obj.dev ? 0 : 1;
        case 'setMeasurementTimingBudget': case 'setSignalRateLimit': case 'setVcselPulsePeriod': return 1;
        case 'getMeasurementTimingBudget': return 33000;
        case 'startContinuous': obj.cont = true; return;
        case 'readRangeSingleMillimeters': case 'readRangeContinuousMillimeters':
          if (!obj.dev) return 65535; // the library times out
          yield sleep(33); // one measurement takes the 33 ms timing budget
          return range();
      }
      return bad();
    }
    case 'Adafruit_VL53L0X': {
      switch (prop) {
        case 'begin': obj.dev = hw.i2cPart('vl53l0x', 0x29); return obj.dev ? 1 : 0;
        case 'rangingTest': case 'readRange': case 'getSingleRangingMeasurement': {
          yield sleep(33);
          const d = obj.dev && hw.measure(obj.dev, 'range'), ok = d != null && d <= 2;
          const mm = ok ? Math.max(20, Math.round(d * 1000 + noise(2))) : 8190;
          obj.status = ok ? 0 : 4;
          if (prop !== 'readRange' && a[0]?.__class === 'RangeData') Object.assign(a[0], { RangeMilliMeter: mm, RangeStatus: obj.status });
          return prop === 'readRange' ? mm : 0;
        }
        case 'readRangeStatus': return obj.status ?? 0;
        case 'startRangeContinuous': case 'stopRangeContinuous': case 'setAddress': return 1;
        case 'isRangeComplete': return 1;
        case 'timeoutOccurred': return obj.dev ? 0 : 1;
      }
      return bad();
    }
    case 'SoftwareSerial': {
      const poll = () => {
        if (!obj.baud) return;
        for (const b of hw.uartPoll(obj.rx, obj.baud, now())) { if (obj.buf.length < 64) obj.buf.push(b); else obj.over = true; } // 64-byte buffer, like the library
      };
      switch (prop) {
        case 'begin': obj.baud = Math.trunc(a[0]); hw.uartPoll(obj.rx, obj.baud, now()); return; // bytes sent before begin() are lost
        case 'end': obj.baud = 0; obj.buf = []; return;
        case 'listen': return 1;
        case 'isListening': return obj.baud ? 1 : 0;
        case 'available': poll(); return obj.buf.length;
        case 'read': poll(); return obj.buf.length ? obj.buf.shift() : -1;
        case 'peek': poll(); return obj.buf.length ? obj.buf[0] : -1;
        case 'overflow': { const o = obj.over; obj.over = false; return o ? 1 : 0; }
        case 'write': return 1;
        case 'print': case 'println': return text().length;
        case 'flush': case 'setTimeout': return;
      }
      return bad();
    }
    case 'TinyGPSPlus':
      switch (prop) {
        case 'encode': return gpsEncode(obj, a[0], now());
        case 'charsProcessed': return obj.chars;
        case 'sentencesWithFix': return obj.withFix;
        case 'failedChecksum': return obj.failed;
        case 'passedChecksum': return obj.passed;
        case 'distanceBetween': return distanceBetween(...a);
        case 'courseTo': return courseTo(...a);
        case 'cardinal': return cardinal(a[0]);
      }
      return bad();
    case 'TinyGPSLocation': case 'TinyGPSDate': case 'TinyGPSTime': case 'TinyGPSSpeed': case 'TinyGPSCourse': case 'TinyGPSAltitude': case 'TinyGPSInteger': case 'TinyGPSHDOP': {
      if (prop === 'isValid') return obj.valid ? 1 : 0;
      if (prop === 'isUpdated') return obj.updated ? 1 : 0;
      if (prop === 'age') return obj.valid ? Math.round(now() - obj.at) : 0xFFFFFFFF;
      const was = obj.updated; obj.updated = false; // reading the value clears isUpdated(), as in TinyGPS++
      const v = obj.v;
      switch (`${obj.__class}.${prop}`) {
        case 'TinyGPSLocation.lat': return obj.lat;
        case 'TinyGPSLocation.lng': return obj.lng;
        case 'TinyGPSDate.value': case 'TinyGPSTime.value': case 'TinyGPSSpeed.value': case 'TinyGPSCourse.value': case 'TinyGPSAltitude.value':
        case 'TinyGPSInteger.value': case 'TinyGPSHDOP.value': return v;
        case 'TinyGPSDate.year': return 2000 + (v % 100);
        case 'TinyGPSDate.month': return Math.floor(v / 100) % 100;
        case 'TinyGPSDate.day': return Math.floor(v / 10000);
        case 'TinyGPSTime.hour': return Math.floor(v / 1000000);
        case 'TinyGPSTime.minute': return Math.floor(v / 10000) % 100;
        case 'TinyGPSTime.second': return Math.floor(v / 100) % 100;
        case 'TinyGPSTime.centisecond': return v % 100;
        case 'TinyGPSSpeed.knots': return v / 100;
        case 'TinyGPSSpeed.mph': return v / 100 * 1.15077945;
        case 'TinyGPSSpeed.mps': return v / 100 * 0.51444444;
        case 'TinyGPSSpeed.kmph': return v / 100 * 1.852;
        case 'TinyGPSCourse.deg': return v / 100;
        case 'TinyGPSAltitude.meters': return v / 100;
        case 'TinyGPSAltitude.kilometers': return v / 100000;
        case 'TinyGPSAltitude.miles': return v / 100 * 0.00062137112;
        case 'TinyGPSAltitude.feet': return v / 100 * 3.2808399;
        case 'TinyGPSHDOP.hdop': return v / 100;
      }
      obj.updated = was;
      return bad();
    }
    case 'HX711': {
      const dev = () => hw.partOnPins('hx711', { DT: obj.dt, SCK: obj.sck });
      const raw = function* () { // one conversion: 10 samples a second (the RATE pin low)
        const d = dev();
        if (!d) return 0;
        const t = now(), next = Math.ceil((t + 0.001) / 100) * 100;
        yield sleep(next - t);
        return Math.round(hw.loadCounts(d) + noise(30));
      };
      const avg = function* (n) { n = Math.max(1, Math.trunc(n ?? 1)); let s = 0; for (let i = 0; i < n; i++) s += yield* raw(); return s / n; };
      switch (prop) {
        case 'begin': obj.dt = Math.trunc(a[0]); obj.sck = Math.trunc(a[1]); return;
        case 'is_ready': case 'wait_ready_timeout': case 'wait_ready_retry': return dev() ? 1 : 0;
        case 'wait_ready': return;
        case 'read': return yield* raw();
        case 'read_average': return Math.trunc(yield* avg(a[0] ?? 10));
        case 'get_value': return (yield* avg(a[0] ?? 1)) - obj.offset;
        case 'get_units': return ((yield* avg(a[0] ?? 1)) - obj.offset) / obj.scale;
        case 'tare': obj.offset = yield* avg(a[0] ?? 10); return;
        case 'set_scale': obj.scale = a.length ? a[0] || 1 : 1; return;
        case 'get_scale': return obj.scale;
        case 'set_offset': obj.offset = a[0]; return;
        case 'get_offset': return Math.trunc(obj.offset);
        case 'set_gain': case 'power_down': case 'power_up': return;
      }
      return bad();
    }
    case 'TCS34725': {
      const ms = (256 - (obj.it & 255)) * 2.4, max = Math.min(65535, (256 - (obj.it & 255)) * 1024);
      const raw = () => {
        const c = obj.dev ? hw.measure(obj.dev, 'colour') : null; // linear 0..1 reflectance seen by the sensor, lit by its own LED
        const k = (ms / 2.4) * [1, 4, 16, 60][obj.gain & 3] * 50;
        const ch = (v) => Math.max(0, Math.min(max, Math.round(v * k + 3 + noise(2))));
        const [r, g, b] = c ? [0.8 * c.r + 0.15 * c.g + 0.05 * c.b, 0.1 * c.r + 0.8 * c.g + 0.1 * c.b, 0.05 * c.r + 0.15 * c.g + 0.8 * c.b] : [0.01, 0.01, 0.01];
        return [ch(r), ch(g), ch(b), ch(r + g + b)];
      };
      switch (prop) {
        case 'begin': obj.dev = hw.i2cPart('tcs34725', 0x29); return obj.dev ? 1 : 0;
        case 'setIntegrationTime': obj.it = a[0]; return;
        case 'setGain': obj.gain = a[0]; return;
        case 'enable': case 'disable': case 'setInterrupt': case 'clearInterrupt': case 'setIntLimits': return;
        case 'getRawData': case 'getRawDataOneShot': {
          yield sleep(ms);
          const v = raw();
          for (let i = 0; i < 4; i++) yield* out(i, v[i]);
          return;
        }
        case 'getRGB': {
          yield sleep(ms);
          const [r, g, b, c] = raw();
          const v = c ? [r / c * 255, g / c * 255, b / c * 255] : [0, 0, 0];
          for (let i = 0; i < 3; i++) yield* out(i, v[i]);
          return;
        }
        case 'calculateColorTemperature': case 'calculateColorTemperature_dn40': {
          const [r, g, b] = a;
          const X = -0.14282 * r + 1.54924 * g - 0.95641 * b, Y = -0.32466 * r + 1.57837 * g - 0.73191 * b, Z = -0.68202 * r + 0.77073 * g + 0.56332 * b;
          const s = X + Y + Z; if (!s) return 0;
          const n = (X / s - 0.332) / (0.1858 - Y / s);
          return Math.max(0, Math.trunc(449 * n ** 3 + 3525 * n ** 2 + 6823.3 * n + 5520.33)) & 0xffff;
        }
        case 'calculateLux': return Math.max(0, Math.trunc(-0.32466 * a[0] + 1.57837 * a[1] - 0.73191 * a[2])) & 0xffff;
      }
      return bad();
    }
    case 'QMC5883L': {
      switch (prop) {
        case 'init': obj.dev = hw.i2cPart('qmc5883l', obj.addr); return;
        case 'setADDR': obj.addr = a[0]; return;
        case 'setMode': case 'setReset': case 'setSmoothing': case 'setMagneticDeclination': return;
        case 'setCalibration': obj.ox = (a[0] + a[1]) / 2; obj.oy = (a[2] + a[3]) / 2; obj.oz = (a[4] + a[5]) / 2; return;
        case 'setCalibrationOffsets': [obj.ox, obj.oy, obj.oz] = a; return;
        case 'setCalibrationScales': [obj.sx, obj.sy, obj.sz] = a; return;
        case 'clearCalibration': Object.assign(obj, { ox: 0, oy: 0, oz: 0, sx: 1, sy: 1, sz: 1 }); return;
        case 'read': {
          const az = obj.dev ? hw.measure(obj.dev, 'heading') : null;
          if (az == null) { obj.x = obj.y = obj.z = 0; return; }
          const r = (az * Math.PI) / 180, B = 1800; // raw counts for the Earth's field at 8 gauss range
          Object.assign(obj, { x: Math.round(B * Math.cos(r) + noise(4)), y: Math.round(B * Math.sin(r) + noise(4)), z: Math.round(-2600 + noise(4)) });
          return;
        }
        case 'getX': return Math.round((obj.x - obj.ox) * obj.sx);
        case 'getY': return Math.round((obj.y - obj.oy) * obj.sy);
        case 'getZ': return Math.round((obj.z - obj.oz) * obj.sz);
        case 'getAzimuth': { const d = Math.trunc((Math.atan2((obj.y - obj.oy) * obj.sy, (obj.x - obj.ox) * obj.sx) * 180) / Math.PI); return d < 0 ? 360 + d : d; }
        case 'getBearing': return Math.trunc(((a[0] % 360) + 360) % 360 / 22.5 + 0.5) % 16;
      }
      return bad();
    }
    case 'BMP280': {
      const air = () => (obj.dev ? hw.measure(obj.dev, 'air') : null);
      switch (prop) {
        case 'begin': obj.dev = hw.i2cPart('bmp280', Math.trunc(a[0] ?? 0x77)); return obj.dev ? 1 : 0;
        case 'setSampling': case 'reset': return;
        case 'takeForcedMeasurement': return 1;
        case 'sensorID': return obj.dev ? 0x58 : 0;
        case 'getStatus': return 0;
        case 'readTemperature': { const s = air(); return s ? Math.round((s.t + noise(0.02)) * 100) / 100 : NaN; }
        case 'readPressure': { const s = air(); return s ? s.p + noise(1.5) : NaN; }
        case 'readAltitude': { const s = air(); return s ? 44330 * (1 - Math.pow(s.p / 100 / (a[0] ?? 1013.25), 0.1903)) : NaN; }
        case 'seaLevelForAltitude': return a[1] / Math.pow(1 - a[0] / 44330, 5.255);
      }
      return bad();
    }
    case 'DHT': {
      const sample = () => { // the sensor answers at most every 2 s; asking sooner gives the last reading
        if (now() - obj.last < 2000) return;
        obj.last = now();
        const dev = hw.partOnPins('dht22', { DATA: obj.pin });
        if (!dev) { obj.t = obj.h = NaN; return; }
        const room = hw.measure(dev, 'room') || { t: 22.5, rh: 45 };
        const t10 = Math.round((room.t + noise(0.05)) * 10), h10 = Math.round((room.rh + noise(0.2)) * 10);
        if (obj.kind === 22 || obj.kind === 21) { obj.t = t10 / 10; obj.h = h10 / 10; return; }
        // a DHT22 read as a DHT11: the same 5 bytes decoded the DHT11 way (wrong numbers, as on a real board)
        const b = [(h10 >> 8) & 255, h10 & 255, (t10 >> 8) & 255, t10 & 255];
        obj.h = b[0] + b[1] * 0.1; obj.t = b[2] + (b[3] & 15) * 0.1;
      };
      switch (prop) {
        case 'begin': return;
        case 'readTemperature': { sample(); const t = obj.t; return a[0] ? t * 1.8 + 32 : t; }
        case 'readHumidity': sample(); return obj.h;
        case 'convertCtoF': return a[0] * 1.8 + 32;
        case 'convertFtoC': return (a[0] - 32) / 1.8;
        case 'computeHeatIndex': {
          const isF = a.length < 3 ? 1 : a[2], T = isF ? a[0] : a[0] * 1.8 + 32, R = a[1];
          let hi = 0.5 * (T + 61 + (T - 68) * 1.2 + R * 0.094);
          if (hi > 79) {
            hi = -42.379 + 2.04901523 * T + 10.14333127 * R - 0.22475541 * T * R - 0.00683783 * T * T - 0.05481717 * R * R + 0.00122874 * T * T * R + 0.00085282 * T * R * R - 0.00000199 * T * T * R * R;
            if (R < 13 && T >= 80 && T <= 112) hi -= ((13 - R) * 0.25) * Math.sqrt((17 - Math.abs(T - 95)) * 0.05882);
            else if (R > 85 && T >= 80 && T <= 87) hi += ((R - 85) * 0.1) * ((87 - T) * 0.2);
          }
          return isF ? hi : (hi - 32) / 1.8;
        }
      }
      return bad();
    }
    case 'LCD': {
      const st = obj.dev ? hw.lcds.get(obj.dev.id) : null; // writes to a missing address go nowhere
      const put = (s) => { if (!st) return; for (const ch of s) lcdChar(st, ch.charCodeAt(0)); };
      switch (prop) {
        case 'init': case 'begin': obj.dev = hw.i2cPart('lcd1602', obj.addr); if (obj.dev) lcdReset(hw.lcds.get(obj.dev.id)); return;
        case 'clear': if (st) { st.ddram.fill(32); st.addr = 0; st.shift = 0; lcdSync(st); } yield sleep(2); return;
        case 'home': if (st) { st.addr = 0; st.shift = 0; lcdSync(st); } yield sleep(2); return;
        case 'setCursor': if (a.length < 2) return sk.err('setCursor needs a column and a row, like lcd.setCursor(0, 1)', e); if (st) { const r = Math.max(0, Math.min(1, Math.trunc(a[1]))); st.addr = r * 40 + Math.max(0, Math.min(39, Math.trunc(a[0]))); lcdSync(st); } return;
        case 'print': { const s = text(); put(s); return s.length; }
        case 'println': { const s = text() + '\r\n'; put(s); return s.length; } // the library has no new line: \r\n show as two odd characters
        case 'write': if (st) lcdChar(st, Math.trunc(a[0]) & 255); return 1;
        case 'backlight': case 'setBacklight': if (st) { st.backlight = prop === 'backlight' || !!a[0]; lcdSync(st); } return;
        case 'noBacklight': if (st) { st.backlight = false; lcdSync(st); } return;
        case 'display': case 'noDisplay': if (st) { st.on = prop === 'display'; lcdSync(st); } return;
        case 'cursor': case 'noCursor': if (st) { st.cursor = prop === 'cursor'; lcdSync(st); } return;
        case 'blink': case 'noBlink': if (st) { st.blink = prop === 'blink'; lcdSync(st); } return;
        case 'scrollDisplayLeft': if (st) { st.shift = (st.shift + 1) % 40; lcdSync(st); } return;
        case 'scrollDisplayRight': if (st) { st.shift = (st.shift + 39) % 40; lcdSync(st); } return;
        case 'leftToRight': case 'rightToLeft': if (st) st.rtl = prop === 'rightToLeft'; return;
        case 'autoscroll': case 'noAutoscroll': if (st) st.auto = prop === 'autoscroll'; return;
        case 'createChar': if (st) st.glyphs[Math.trunc(a[0]) & 7] = Array.from({ length: 8 }, (_, i) => (a[1]?.[i] ?? 0) & 31); if (st) lcdSync(st); return;
        case 'printstr': put(String(a[0])); return;
      }
      return bad();
    }
    case 'TM1637': {
      const dev = hw.partOnPins('tm1637', { CLK: obj.clk, DIO: obj.dio });
      const st = dev ? hw.tm1637s.get(dev.id) : null;
      const sink = st || { segs: [0, 0, 0, 0], version: 0 };
      switch (prop) {
        case 'setBrightness': if (st) st.pending = { level: Math.trunc(a[0]) & 7, on: a.length < 2 || !!a[1] }; return;
        case 'setSegments': tmSegments(sink, Array.from(a[0] || []), a[1] ?? 4, a[2] ?? 0); if (st) tmSync(st); return;
        case 'clear': tmSegments(sink, [0, 0, 0, 0]); if (st) tmSync(st); return;
        case 'showNumberDec': tmNumber(sink, a[0], 0, !!a[1], a[2] ?? 4, a[3] ?? 0); if (st) tmSync(st); return;
        case 'showNumberDecEx': tmNumber(sink, a[0], a[1] ?? 0, !!a[2], a[3] ?? 4, a[4] ?? 0); if (st) tmSync(st); return;
        case 'showNumberHexEx': tmNumber(sink, a[0], a[1] ?? 0, !!a[2], a[3] ?? 4, a[4] ?? 0, 16); if (st) tmSync(st); return;
        case 'encodeDigit': return SEG_DIGITS[Math.trunc(a[0]) & 15];
      }
      return bad();
    }
    case 'PCA9685': {
      const st = obj.dev ? hw.pcas.get(obj.dev.id) : null;
      const ch = Math.trunc(a[0]);
      switch (prop) {
        case 'begin': obj.dev = hw.i2cPart('pca9685', obj.addr); if (obj.dev) hw.pcas.get(obj.dev.id).freq = 1000; return 1; // the library starts the chip at about 1 kHz
        case 'reset': case 'sleep': case 'wakeup': case 'setOscillatorFrequency': case 'setOutputMode': case 'setExtClk': return;
        case 'getOscillatorFrequency': return 25000000;
        case 'setPWMFreq': if (st) st.freq = Math.max(24, Math.min(1526, a[0])); return;
        case 'setPWM': if (st && ch >= 0 && ch < 16) st.ch[ch] = { on: a[1] & 4095, off: a[2] & 8191 }; return 0;
        case 'setPin': if (st && ch >= 0 && ch < 16) { const v = Math.max(0, Math.min(4095, Math.trunc(a[1]))), inv = !!a[2]; st.ch[ch] = { on: 0, off: inv ? 4095 - v : v }; } return;
        case 'getPWM': return st && ch >= 0 && ch < 16 ? (a[1] ? st.ch[ch].off : st.ch[ch].on) : 0;
        case 'writeMicroseconds': if (st && ch >= 0 && ch < 16) st.ch[ch] = { on: 0, off: Math.round((a[1] * st.freq * 4096) / 1e6) }; return;
      }
      return bad();
    }
  }
  return NOPE;
}
callLib.NOPE = NOPE;

// ---------------------------------------------------------------- HD44780 character LCD state
export function lcdState() {
  return { ddram: new Array(80).fill(32), addr: 0, shift: 0, backlight: false, on: true, cursor: false, blink: false, rtl: false, auto: false,
    glyphs: Array.from({ length: 8 }, () => new Array(8).fill(0)), rows: ['', ''], version: 0 };
}
function lcdReset(st) { Object.assign(st, lcdState()); lcdSync(st); }
function lcdChar(st, code) {
  st.ddram[st.addr] = code;
  st.addr = st.rtl ? (st.addr + 79) % 80 : (st.addr + 1) % 80; // past column 39 the address runs on into the other line
  if (st.auto) st.shift = (st.shift + (st.rtl ? 39 : 1)) % 40;
  lcdSync(st);
}
function lcdSync(st) {
  st.rows = [0, 1].map((r) => Array.from({ length: 16 }, (_, c) => { const v = st.ddram[r * 40 + ((c + st.shift) % 40)]; return v < 16 ? '■' : String.fromCharCode(v); }).join(''));
  st.version++;
}
function tmSync(st) {
  const ch = (s) => { const v = s & 0x7f; if (!v) return ' '; if (v === 0x40) return '-'; const i = SEG_DIGITS.indexOf(v); return i < 0 ? '?' : i.toString(16).toUpperCase().replace('B', 'b').replace('D', 'd'); };
  st.text = st.segs.map(ch).join('');
  st.colon = !!(st.segs[1] & 0x80);
}
export function tmState() { return { segs: [0, 0, 0, 0], pending: { level: 7, on: true }, lit: { level: 7, on: true }, text: '    ', colon: false, version: 0 }; }
