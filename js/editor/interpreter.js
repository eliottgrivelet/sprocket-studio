// Arduino C++ subset interpreter.
//
// Supports: #define (object-like), #include (ignored), globals, functions with
// params (incl. references and default args), int/float/bool/char/byte/long/
// unsigned/String types with C-style integer truncation, arrays (any number of dimensions) + {} init,
// if/else, while, do/while, for, switch/case, break/continue/return, all
// C operators incl. ternary, compound assignment, ++/--, casts, sizeof.
// Libraries: Serial, Servo (Servo.h / ESP32Servo.h), Stepper (Stepper.h, 4-wire), tone/noTone, pulseIn,
// millis/micros/delay, map/constrain/min/max/abs/random, math, ESP32 ledc*.
//
// Execution uses generators: delay() yields {sleep: ms} to the simulator, and
// a statement budget yields {tick} so `while(true){}` can't freeze the page.
import { LIB_CLASSES, LIB_CONSTS, FLOAT_METHODS, construct as libConstruct, callLib, distanceBetween, courseTo, cardinal } from './libs.js';

const KEYWORDS = new Set(['if', 'else', 'while', 'for', 'do', 'return', 'break', 'continue', 'switch', 'case', 'default', 'sizeof']);
const TYPE_WORDS = new Set(['void', 'int', 'long', 'short', 'float', 'double', 'char', 'bool', 'boolean', 'byte', 'word', 'String',
  'uint8_t', 'int8_t', 'uint16_t', 'int16_t', 'uint32_t', 'int32_t', 'uint64_t', 'int64_t', 'size_t', 'unsigned', 'signed',
  'const', 'static', 'volatile', 'auto', 'constexpr']);
const CLASSES = new Set(['Servo', 'Stepper', 'Adafruit_SSD1306', 'Adafruit_NeoPixel', 'Adafruit_MPU6050', 'sensors_event_t', 'IRrecv', 'decode_results', ...LIB_CLASSES]);
const OPS3 = ['<<=', '>>='];
const OPS2 = ['++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '==', '!=', '<=', '>=', '&&', '||', '<<', '>>', '->', '::'];
const PREC = { '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '<': 7, '>': 7, '<=': 7, '>=': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10 };
const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=']);

export class SketchError extends Error {
  constructor(msg, line) { super(line ? `line ${line}: ${msg}` : msg); this.line = line; }
}

// ------------------------------------------------------------------ lexer
export function tokenize(src) {
  const toks = [];
  const macros = new Map();
  let i = 0, line = 1;
  const n = src.length;
  const push = (t, v, extra) => {
    if (t === 'id' && macros.has(v)) { for (const m of macros.get(v)) toks.push({ ...m, line }); return; }
    toks.push({ t, v, line, ...extra });
  };
  let lineStart = true;
  const at = (k) => (k < n ? src[k] : ''); // never test regexes against "undefined"
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; lineStart = true; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') line++; i++; }
      i += 2; continue;
    }
    if (c === '#' && lineStart) {
      let j = i; while (j < n && src[j] !== '\n') { if (src[j] === '\\' && src[j + 1] === '\n') { j += 2; line++; continue; } j++; }
      const text = src.slice(i + 1, j).replace(/\\\n/g, ' ').replace(/\/\/.*$/, '').trim();
      const m = text.match(/^define\s+([A-Za-z_]\w*)(\(.*?\))?\s*(.*)$/);
      if (m) {
        if (m[2]) throw new SketchError('function-like #define macros are not supported; use a function', line);
        macros.set(m[1], m[3] ? tokenize(m[3]).slice(0, -1) : []);
      }
      i = j; continue;
    }
    lineStart = false;
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(at(i + 1)))) {
      let j = i, isFloat = false, v;
      if (c === '0' && /[xX]/.test(at(i + 1))) { j += 2; while (/[0-9a-fA-F]/.test(at(j))) j++; v = parseInt(src.slice(i + 2, j), 16); }
      else if (c === '0' && /[bB]/.test(at(i + 1))) { j += 2; while (/[01]/.test(at(j))) j++; v = parseInt(src.slice(i + 2, j), 2); }
      else {
        while (/[0-9.]/.test(at(j))) { if (src[j] === '.') isFloat = true; j++; }
        if (/[eE]/.test(at(j))) { isFloat = true; j++; if (/[+-]/.test(at(j))) j++; while (/[0-9]/.test(at(j))) j++; }
        v = parseFloat(src.slice(i, j));
      }
      while (/[uUlLfF]/.test(at(j))) { if (/[fF]/.test(at(j))) isFloat = true; j++; }
      push('num', v, { isFloat }); i = j; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i; while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
      push('id', src.slice(i, j)); i = j; continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1, s = '';
      while (j < n && src[j] !== c) {
        if (src[j] === '\n') throw new SketchError('missing terminating quote', line);
        if (src[j] === '\\') { j++; const e = src[j]; s += e === 'n' ? '\n' : e === 't' ? '\t' : e === 'r' ? '\r' : e === '0' ? '\0' : e; }
        else s += src[j];
        j++;
      }
      push(c === '"' ? 'str' : 'chr', c === '"' ? s : s.charCodeAt(0) || 0); i = j + 1; continue;
    }
    const three = src.substr(i, 3), two = src.substr(i, 2);
    if (OPS3.includes(three)) { push('op', three); i += 3; continue; }
    if (OPS2.includes(two)) { push('op', two); i += 2; continue; }
    if ('+-*/%=<>!&|^~?:;,.(){}[]'.includes(c)) { push('op', c); i++; continue; }
    throw new SketchError(`stray '${c}' in program`, line);
  }
  toks.push({ t: 'eof', v: '', line });
  return toks;
}

// ------------------------------------------------------------------ parser
export function parse(src) {
  const toks = tokenize(src);
  let p = 0;
  const peek = (k = 0) => toks[Math.min(p + k, toks.length - 1)];
  const next = () => toks[p++];
  const is = (v, k = 0) => { const t = peek(k); return (t.t === 'op' || t.t === 'id') && t.v === v; };
  const eat = (v) => { if (is(v)) { p++; return true; } return false; };
  const expect = (v) => {
    if (!eat(v)) { const t = peek(); throw new SketchError(`expected '${v}' before '${t.v || 'end of file'}'`, t.line); }
  };
  const ident = () => {
    const t = next();
    if (t.t !== 'id' || KEYWORDS.has(t.v)) throw new SketchError(`expected a name before '${t.v || 'end of file'}'`, t.line);
    return t.v;
  };
  const isTypeTok = (t) => t.t === 'id' && (TYPE_WORDS.has(t.v) || CLASSES.has(t.v));
  const isDeclStart = () => {
    const a = peek(), b = peek(1);
    if (a.t !== 'id' || KEYWORDS.has(a.v)) return false;
    if (isTypeTok(a)) return !(b.t === 'op' && b.v === '('); // int(x) is a cast
    return b.t === 'id' && !KEYWORDS.has(b.v); // UnknownClass name(...)
  };
  const parseType = () => {
    const words = [];
    while (isTypeTok(peek())) words.push(next().v);
    if (!words.length) words.push(ident()); // unknown class
    while (eat('*')) words.push('*');
    const t = words.filter((w) => !['const', 'static', 'volatile', 'constexpr'].includes(w)).join(' ') || 'int';
    return t;
  };

  const program = { globals: [], funcs: new Map() };
  while (peek().t !== 'eof') {
    if (eat(';')) continue;
    const line = peek().line;
    const type = parseType();
    const name = ident();
    if (is("(") && (isTypeTok(peek(1)) || is(")", 1))) { // else `Stepper m(2048, 8, 10, 9, 11);` is an object with constructor args
      next();
      const params = [];
      if (!(is('void') && is(')', 1))) {
        while (!is(')')) {
          const pt = parseType();
          const ref = eat('&');
          const pn = ident();
          let isArray = false, def = null;
          while (eat('[')) { while (!eat(']')) next(); isArray = true; }
          if (eat('=')) def = parseAssign();
          params.push({ type: pt, name: pn, ref, isArray, def });
          if (!eat(',')) break;
        }
      } else next();
      expect(')');
      if (eat(';')) continue; // prototype
      const body = parseBlock();
      program.funcs.set(name, { k: 'Fn', name, ret: type, params, body, line });
    } else {
      p--; // rewind to name
      program.globals.push(parseDeclRest(type, line));
      expect(';');
    }
  }
  return program;

  function parseDeclRest(type, line) {
    const decls = [];
    do {
      const name = ident();
      const d = { name, isArray: false, size: null, init: null, ctor: null };
      d.sizes = [];
      while (eat('[')) { d.isArray = true; d.sizes.push(is(']') ? null : parseExpr()); expect(']'); }
      d.size = d.sizes[0] ?? null;
      if (eat('=')) d.init = is('{') ? parseArrayInit() : parseAssign();
      else if (is('(') && !d.isArray) { next(); d.ctor = []; while (!is(')')) { d.ctor.push(parseAssign()); if (!eat(',')) break; } expect(')'); }
      decls.push(d);
    } while (eat(','));
    return { k: 'VarDecl', type, decls, line };
  }
  function parseArrayInit() {
    const line = peek().line;
    expect('{');
    const items = [];
    while (!is('}')) { items.push(is('{') ? parseArrayInit() : parseAssign()); if (!eat(',')) break; }
    expect('}');
    return { k: 'ArrayInit', items, line };
  }
  function parseBlock() {
    const line = peek().line;
    expect('{');
    const body = [];
    while (!is('}')) { if (peek().t === 'eof') throw new SketchError("expected '}' at end of input", peek().line); body.push(parseStmt()); }
    expect('}');
    return { k: 'Block', body, line };
  }
  function parseStmt() {
    const t = peek(), line = t.line;
    if (is('{')) return parseBlock();
    if (eat(';')) return { k: 'Empty', line };
    if (t.t === 'id') {
      switch (t.v) {
        case 'if': { next(); expect('('); const test = parseExpr(); expect(')'); const cons = parseStmt(); const alt = eat('else') ? parseStmt() : null; return { k: 'If', test, cons, alt, line }; }
        case 'while': { next(); expect('('); const test = parseExpr(); expect(')'); return { k: 'While', test, body: parseStmt(), line }; }
        case 'do': { next(); const body = parseStmt(); expect('while'); expect('('); const test = parseExpr(); expect(')'); expect(';'); return { k: 'DoWhile', test, body, line }; }
        case 'for': {
          next(); expect('(');
          let init = null;
          if (!is(';')) init = isDeclStart() ? parseDeclRest(parseType(), line) : { k: 'ExprStmt', expr: parseExpr(), line };
          expect(';');
          const test = is(';') ? null : parseExpr(); expect(';');
          const update = is(')') ? null : parseExpr(); expect(')');
          return { k: 'For', init, test, update, body: parseStmt(), line };
        }
        case 'return': { next(); const arg = is(';') ? null : parseExpr(); expect(';'); return { k: 'Return', arg, line }; }
        case 'break': next(); expect(';'); return { k: 'Break', line };
        case 'continue': next(); expect(';'); return { k: 'Continue', line };
        case 'switch': {
          next(); expect('('); const disc = parseExpr(); expect(')'); expect('{');
          const cases = [];
          while (!eat('}')) {
            if (eat('case')) { const test = parseCond(); expect(':'); cases.push({ test, body: [] }); }
            else if (eat('default')) { expect(':'); cases.push({ test: null, body: [] }); }
            else { if (!cases.length) throw new SketchError("statement before first 'case'", peek().line); cases[cases.length - 1].body.push(parseStmt()); }
          }
          return { k: 'Switch', disc, cases, line };
        }
      }
      if (isDeclStart()) { const d = parseDeclRest(parseType(), line); expect(';'); return d; }
    }
    const expr = parseExpr();
    expect(';');
    return { k: 'ExprStmt', expr, line };
  }
  function parseExpr() {
    const line = peek().line;
    let e = parseAssign();
    if (is(',')) { const list = [e]; while (eat(',')) list.push(parseAssign()); e = { k: 'Seq', list, line }; }
    return e;
  }
  function parseAssign() {
    const line = peek().line;
    const left = parseCond();
    const t = peek();
    if (t.t === 'op' && ASSIGN.has(t.v)) {
      next();
      if (!['Id', 'Index', 'Member'].includes(left.k)) throw new SketchError('lvalue required as left operand of assignment', line);
      return { k: 'Asg', op: t.v, target: left, value: parseAssign(), line };
    }
    return left;
  }
  function parseCond() {
    const line = peek().line;
    const test = parseBin(1);
    if (eat('?')) { const a = parseAssign(); expect(':'); const b = parseCond(); return { k: 'Cond', test, a, b, line }; }
    return test;
  }
  function parseBin(min) {
    let left = parseUnary();
    for (;;) {
      const t = peek();
      const pr = t.t === 'op' ? PREC[t.v] : undefined;
      if (pr === undefined || pr < min) return left;
      next();
      const right = parseBin(pr + 1);
      left = { k: t.v === '&&' || t.v === '||' ? 'Log' : 'Bin', op: t.v, l: left, r: right, line: t.line };
    }
  }
  function parseUnary() {
    const t = peek(), line = t.line;
    if (t.t === 'op' && ['!', '-', '+', '~', '&'].includes(t.v)) { next(); return { k: 'Un', op: t.v, arg: parseUnary(), line }; }
    if (t.t === 'op' && (t.v === '++' || t.v === '--')) { next(); return { k: 'Upd', op: t.v, prefix: true, arg: parseUnary(), line }; }
    if (is('(') && isTypeTok(peek(1))) {
      let k = 1; while (isTypeTok(peek(k)) || is('*', k)) k++;
      if (is(')', k)) { next(); const type = parseType(); expect(')'); return { k: 'Cast', type, arg: parseUnary(), line }; }
    }
    if (is('sizeof')) {
      next(); expect('(');
      if (isTypeTok(peek())) { const ty = parseType(); expect(')'); return { k: 'Num', v: sizeOfType(ty), isFloat: false, line }; }
      const arg = parseExpr(); expect(')'); return { k: 'SizeOf', arg, line };
    }
    return parsePostfix(parsePrimary());
  }
  function parsePrimary() {
    const t = next(), line = t.line;
    if (t.t === 'num') return { k: 'Num', v: t.v, isFloat: t.isFloat, line };
    if (t.t === 'str') {
      let v = t.v; while (peek().t === 'str') v += next().v; // "a" "b" concatenation
      return { k: 'Str', v, line };
    }
    if (t.t === 'chr') return { k: 'Num', v: t.v, isFloat: false, isChar: true, line };
    if (t.t === 'id') {
      if (t.v === 'true') return { k: 'Num', v: 1, isFloat: false, isBool: true, line };
      if (t.v === 'false') return { k: 'Num', v: 0, isFloat: false, isBool: true, line };
      if (TYPE_WORDS.has(t.v) && t.v !== 'String' && is('(')) { next(); const arg = parseExpr(); expect(')'); return { k: 'Cast', type: t.v, arg, line }; }
      if (KEYWORDS.has(t.v)) throw new SketchError(`expected expression before '${t.v}'`, line);
      if (eat('::')) return { k: 'Id', name: ident(), line }; // Foo::BAR -> BAR
      return { k: 'Id', name: t.v, line };
    }
    if (t.t === 'op' && t.v === '(') { const e = parseExpr(); expect(')'); return e; }
    if (t.t === 'op' && t.v === '{') { p--; return parseArrayInit(); }
    throw new SketchError(`expected expression before '${t.v || 'end of file'}'`, line);
  }
  function parsePostfix(e) {
    for (;;) {
      const line = peek().line;
      if (eat('(')) { const args = []; while (!is(')')) { args.push(parseAssign()); if (!eat(',')) break; } expect(')'); e = { k: 'Call', callee: e, args, line }; }
      else if (eat('.') || eat('->')) e = { k: 'Member', obj: e, prop: ident(), line };
      else if (eat('[')) { const idx = parseExpr(); expect(']'); e = { k: 'Index', obj: e, idx, line }; }
      else if (is('++') || is('--')) { e = { k: 'Upd', op: next().v, prefix: false, arg: e, line }; }
      else return e;
    }
  }
}

function sizeOfType(t) {
  if (/double|float|long|int32|uint32/.test(t)) return 4;
  if (/char|byte|bool|int8|uint8/.test(t)) return 1;
  return 2;
}

// ------------------------------------------------------------------ runtime
const isIntType = (t) => !!t && !/float|double|String/.test(t) && t !== 'void';
function coerce(type, v) {
  if (!type || type === 'auto') return v;
  if (type === 'String') return typeof v === 'string' ? v : formatNum(v, true);
  if (typeof v === 'string') { if (/char\s*\*/.test(type)) return v; v = parseFloat(v) || 0; }
  if (typeof v === 'object') return v;
  if (/float|double/.test(type)) return Number(v);
  if (/bool/.test(type)) return v ? 1 : 0;
  let n = Math.trunc(Number(v)) || 0;
  if (/^(unsigned char|byte|uint8_t)$/.test(type)) return n & 0xff;
  if (/^(char|int8_t|signed char)$/.test(type)) return (n << 24) >> 24;
  if (/^(short|int16_t)$/.test(type)) return (n << 16) >> 16;
  if (/^(word|uint16_t|unsigned short)$/.test(type)) return n & 0xffff;
  if (/unsigned|uint32_t|size_t/.test(type)) return n >>> 0;
  if (/uint64|int64|long long/.test(type)) return n;
  return n | 0;
}
function formatNum(v, isFloat, decimals = 2) {
  if (typeof v === 'string') return v;
  if (isFloat) return Number.isFinite(v) ? v.toFixed(decimals) : (Number.isNaN(v) ? 'nan' : 'inf');
  return String(Math.trunc(v));
}

class Scope {
  constructor(parent) { this.parent = parent; this.vars = new Map(); }
  lookup(name) { let s = this; while (s) { const r = s.vars.get(name); if (r) return r; s = s.parent; } return null; }
  define(name, rec) { this.vars.set(name, rec); return rec; }
}

const SIG_BREAK = { brk: true }, SIG_CONT = { cont: true };
const sleep = (ms) => ({ __sleep: Math.max(0, ms) });

// Constants available to every sketch.
function constants(board) {
  const c = {
    HIGH: 1, LOW: 0, INPUT: 0, OUTPUT: 1, INPUT_PULLUP: 2, LED_BUILTIN: board.ledBuiltin, PI: Math.PI, HALF_PI: Math.PI / 2,
    TWO_PI: Math.PI * 2, DEG_TO_RAD: Math.PI / 180, RAD_TO_DEG: 180 / Math.PI, DEC: 10, HEX: 16, OCT: 8, BIN: 2, NULL: 0,
    CHANGE: 1, RISING: 3, FALLING: 2, NOT_AN_INTERRUPT: -1,
    // Adafruit_SSD1306 / GFX
    ENABLE_LED_FEEDBACK: 1, DISABLE_LED_FEEDBACK: 0, USE_DEFAULT_FEEDBACK_LED_PIN: 0, IRDATA_FLAGS_IS_REPEAT: 1, NEC: 8, UNKNOWN: 0,
    NEO_GRB: 82, NEO_RGB: 6, NEO_GRBW: 210, NEO_RGBW: 27, NEO_KHZ800: 0, NEO_KHZ400: 256,
    MPU6050_RANGE_2_G: 0, MPU6050_RANGE_4_G: 1, MPU6050_RANGE_8_G: 2, MPU6050_RANGE_16_G: 3,
    MPU6050_RANGE_250_DEG: 0, MPU6050_RANGE_500_DEG: 1, MPU6050_RANGE_1000_DEG: 2, MPU6050_RANGE_2000_DEG: 3,
    MPU6050_BAND_260_HZ: 0, MPU6050_BAND_184_HZ: 1, MPU6050_BAND_94_HZ: 2, MPU6050_BAND_44_HZ: 3, MPU6050_BAND_21_HZ: 4, MPU6050_BAND_10_HZ: 5, MPU6050_BAND_5_HZ: 6,
    SSD1306_SWITCHCAPVCC: 2, SSD1306_EXTERNALVCC: 1, SSD1306_WHITE: 1, SSD1306_BLACK: 0, SSD1306_INVERSE: 2, WHITE: 1, BLACK: 0, INVERSE: 2,
  };
  Object.assign(c, LIB_CONSTS);
  Object.assign(c, board.analogAliases);
  return c;
}
const FLOAT_CONSTS = new Set(['PI', 'HALF_PI', 'TWO_PI', 'DEG_TO_RAD', 'RAD_TO_DEG']);

export class Sketch {
  // hw: { pinMode, write(pin,val,kind), read(pin), analogRead(pin), pulseIn(pin,level),
  //       tone(pin,f,ms), noTone(pin), servo(pin,angle), serial(text), millis() }
  constructor(src, hw, board) {
    this.program = parse(src);
    this.hw = hw;
    this.board = board;
    this.ops = 0;
    this.budget = 20000;
    this.wake = 0;
    this.done = false;
    this.error = null;
    if (!this.program.funcs.has('setup')) throw new SketchError("your sketch needs a 'void setup()' function");
    if (!this.program.funcs.has('loop')) throw new SketchError("your sketch needs a 'void loop()' function");
    this.consts = constants(board);
    this.ledcChannels = new Map();
    this.isEsp = board.label.startsWith('ESP32');
    this.isrs = new Map(); // pin -> {fn, mode}
    this.gen = this.main();
  }

  // The sketch keeps its own clock (this.vt, ms). delay() advances it exactly, so
  // timing doesn't snap to simulator frames; the sketch never runs ahead of nowMs.
  step(nowMs) {
    if (this.done) return;
    if (this.vt == null) this.vt = nowMs;
    // Interrupts fire every frame, even while the main code is inside delay().
    try { this.serviceInterrupts(); } catch (e) {
      this.done = true;
      this.error = e instanceof SketchError ? e : new SketchError(e.message);
      throw this.error;
    }
    if (this.vt > nowMs) return;
    if (this.ticked) { this.vt = nowMs; this.ticked = false; }
    this.ops = 0;
    let guard = 0;
    try {
      for (;;) {
        const r = this.gen.next();
        if (r.done) { this.done = true; return; }
        if (r.value.__sleep != null) {
          this.hw.settle?.(); // outputs held for a while: let slow devices (steppers) react
          this.vt += r.value.__sleep;
          this.slept = true;
          if (this.vt > nowMs || ++guard > 2000) return;
          continue;
        }
        if (r.value.tick) { this.hw.settle?.(); this.ticked = true; return; }
      }
    } catch (e) {
      this.done = true;
      this.error = e instanceof SketchError ? e : new SketchError(e.message);
      throw this.error;
    }
  }

  // Pin edges since the last frame (e.g. encoder pulses), replayed in order. Each ISR
  // runs to completion with the pins showing the state right after its edge, so
  // `if (digitalRead(ENC_B))` inside the ISR sees the right direction.
  serviceInterrupts() {
    if (!this.isrs.size || !this.hw.takeEdges) return;
    const edges = this.hw.takeEdges();
    for (const ed of edges) {
      ed.apply();
      if (this.intOff) continue;
      const isr = this.isrs.get(ed.pin);
      if (!isr) continue;
      const fire = isr.mode === 1 || (isr.mode === 3 && ed.rising) || (isr.mode === 2 && !ed.rising) || (isr.mode === 0 && !ed.rising);
      if (!fire) continue;
      const g = this.callUser(isr.fn, [], this.global, 0);
      for (let n = 0; !g.next().done; n++) if (n > 100000) this.err(`interrupt function '${isr.fn}' never finishes`); // delay() does nothing in an ISR
    }
    this.hw.finishEdges?.();
  }

  *main() {
    this.global = new Scope(null);
    for (const d of this.program.globals) yield* this.exec(d, this.global);
    yield* this.callUser('setup', [], this.global, 0);
    for (;;) {
      this.slept = false;
      yield* this.callUser('loop', [], this.global, 0);
      // A loop() that never delays runs once per simulation frame.
      if (!this.slept) yield { tick: true };
    }
  }

  err(msg, node) { throw new SketchError(msg, node?.line); }

  // ---------- statements
  *exec(s, scope) {
    if (++this.ops > this.budget) { this.ops = 0; yield { tick: true }; }
    switch (s.k) {
      case 'Block': {
        const inner = new Scope(scope);
        for (const st of s.body) { const r = yield* this.exec(st, inner); if (r) return r; }
        return;
      }
      case 'ExprStmt': yield* this.ev(s.expr, scope); return;
      case 'Empty': return;
      case 'VarDecl': {
        const primitive = s.type.split(' ').every((w) => TYPE_WORDS.has(w) || w === '*');
        for (const d of s.decls) {
          if (!primitive) {
            const args = [];
            if (d.ctor) for (const a of d.ctor) args.push(yield* this.ev(a, scope));
            else if (d.init?.k === 'Call' && d.init.callee.k === 'Id' && d.init.callee.name === s.type) for (const a of d.init.args) args.push(yield* this.ev(a, scope)); // Foo x = Foo(...)
            scope.define(d.name, { type: s.type, value: this.construct(s.type, args, s) });
            continue;
          }
          if (d.isArray) {
            const dims = [];
            for (const sz of d.sizes) dims.push(sz ? Math.trunc(yield* this.ev(sz, scope)) : null);
            const arr = yield* this.makeArray(s.type, dims, d.init, scope, s);
            scope.define(d.name, { type: s.type, value: arr, isArray: true });
          } else {
            let v = d.init ? yield* this.ev(d.init, scope) : (s.type === 'String' ? '' : 0);
            scope.define(d.name, { type: s.type, value: coerce(s.type, v) });
          }
        }
        return;
      }
      case 'If': {
        if (yield* this.ev(s.test, scope)) return yield* this.exec(s.cons, scope);
        if (s.alt) return yield* this.exec(s.alt, scope);
        return;
      }
      case 'While': {
        while (yield* this.ev(s.test, scope)) {
          const r = yield* this.exec(s.body, scope);
          if (r === SIG_BREAK) break;
          if (r && r !== SIG_CONT) return r;
          if (++this.ops > this.budget) { this.ops = 0; yield { tick: true }; }
        }
        return;
      }
      case 'DoWhile': {
        do {
          const r = yield* this.exec(s.body, scope);
          if (r === SIG_BREAK) break;
          if (r && r !== SIG_CONT) return r;
          if (++this.ops > this.budget) { this.ops = 0; yield { tick: true }; }
        } while (yield* this.ev(s.test, scope));
        return;
      }
      case 'For': {
        const fs = new Scope(scope);
        if (s.init) yield* this.exec(s.init, fs);
        while (!s.test || (yield* this.ev(s.test, fs))) {
          const r = yield* this.exec(s.body, fs);
          if (r === SIG_BREAK) break;
          if (r && r !== SIG_CONT) return r;
          if (s.update) yield* this.ev(s.update, fs);
          if (++this.ops > this.budget) { this.ops = 0; yield { tick: true }; }
        }
        return;
      }
      case 'Switch': {
        const v = yield* this.ev(s.disc, scope);
        let start = -1;
        for (let i = 0; i < s.cases.length && start < 0; i++) if (s.cases[i].test && (yield* this.ev(s.cases[i].test, scope)) === v) start = i;
        if (start < 0) start = s.cases.findIndex((c) => !c.test);
        if (start < 0) return;
        const inner = new Scope(scope);
        for (let i = start; i < s.cases.length; i++) {
          for (const st of s.cases[i].body) {
            const r = yield* this.exec(st, inner);
            if (r === SIG_BREAK) return;
            if (r) return r;
          }
        }
        return;
      }
      case 'Return': return { ret: true, value: s.arg ? yield* this.ev(s.arg, scope) : undefined };
      case 'Break': return SIG_BREAK;
      case 'Continue': return SIG_CONT;
      default: this.err(`unsupported statement ${s.k}`, s);
    }
  }

  construct(type, args, node) {
    if (type === 'Servo') return { __class: 'Servo', pin: -1, angle: 90 };
    if (type === 'Adafruit_NeoPixel') {
      const n = Math.max(0, Math.trunc(args[0] ?? 0)), pin = Math.trunc(args[1] ?? -1);
      return { __class: 'NeoPixel', n, pin, px: new Array(n).fill(0), bright: 255 };
    }
    if (type === 'IRrecv') return { __class: 'IRrecv', pin: Math.trunc(args[0] ?? -1) };
    if (type === 'decode_results') return { __class: 'decode_results', __data: true, value: 0, decode_type: 0, bits: 0, address: 0, command: 0 };
    if (type === 'Adafruit_MPU6050') return { __class: 'MPU6050', ok: false };
    if (type === 'sensors_event_t') {
      const v = () => ({ __data: true, x: 0, y: 0, z: 0 });
      return { __class: 'sensors_event_t', __data: true, acceleration: v(), gyro: v(), temperature: 0 };
    }
    if (type === 'Adafruit_SSD1306') return { __class: 'SSD1306', w: args[0] || 128, h: args[1] || 64, dev: null };
    if (type === 'Stepper') {
      if (args.length !== 5) this.err(args.length === 3 ? 'only 4-wire steppers are supported: Stepper(steps, in1, in3, in2, in4)' : 'Stepper needs (steps, pin1, pin2, pin3, pin4)', node);
      const [steps, ...pins] = args.map((a) => Math.trunc(a));
      if (steps <= 0) this.err('Stepper steps per revolution must be positive', node);
      for (const p of pins) this.hw.pinMode(p, 1);
      return { __class: 'Stepper', steps, pins, rpm: 0, n: 0 };
    }
    const lib = libConstruct(type, args, this);
    if (lib) return lib;
    this.err(`'${type}' does not name a type (that library isn't in this simulator)`, node);
  }

  // ---------- expressions
  // Does this expression have type char (so print() shows it as a character)?
  isChar(e, scope) {
    if (e.k === 'Num') return !!e.isChar;
    if (e.k === 'Cast') return e.type === 'char';
    if (e.k === 'Id' || (e.k === 'Index' && e.obj.k === 'Id')) { const r = scope.lookup(e.k === 'Id' ? e.name : e.obj.name); return r?.type === 'char' && (e.k === 'Index' || typeof r.value === 'number'); }
    return false;
  }
  isInt(e, scope) {
    switch (e.k) {
      case 'Num': return !e.isFloat;
      case 'Member': return !['x', 'y', 'z', 'temperature'].includes(e.prop); // sensor readings are floats; IR codes etc. are ints
      case 'Str': return false;
      case 'Id': { const r = scope.lookup(e.name); if (r) return isIntType(r.type); return e.name in this.consts ? !FLOAT_CONSTS.has(e.name) : true; } // a variable hides a constant of the same name
      case 'Index': { const r = e.obj.k === 'Id' && scope.lookup(e.obj.name); return r ? isIntType(r.type) : true; }
      case 'Bin': return ['==', '!=', '<', '>', '<=', '>=', '&', '|', '^', '<<', '>>', '%'].includes(e.op) || (this.isInt(e.l, scope) && this.isInt(e.r, scope));
      case 'Log': return true;
      case 'Un': return e.op === '!' || e.op === '~' || this.isInt(e.arg, scope);
      case 'Upd': return this.isInt(e.arg, scope);
      case 'Asg': return this.isInt(e.target, scope);
      case 'Cast': return isIntType(e.type);
      case 'Cond': return this.isInt(e.a, scope) && this.isInt(e.b, scope);
      case 'Call': {
        if (e.callee.k === 'Id') {
          const f = this.program.funcs.get(e.callee.name);
          if (f) return isIntType(f.ret);
          if (['sqrt', 'pow', 'sin', 'cos', 'tan', 'atan2', 'atan', 'asin', 'acos', 'exp', 'log', 'log10', 'fabs', 'floor', 'ceil', 'round', 'fmod', 'radians', 'degrees', 'float', 'double', 'sq'].includes(e.callee.name)) {
            return e.callee.name === 'sq' ? this.isInt(e.args[0], scope) : false;
          }
          if (['abs', 'min', 'max', 'constrain'].includes(e.callee.name)) return e.args.every((a) => this.isInt(a, scope));
        }
        if (e.callee.k === 'Member' && ['toFloat'].includes(e.callee.prop)) return false;
        if (e.callee.k === 'Member' && FLOAT_METHODS.has(e.callee.prop)) return false;
        if (e.callee.k === 'Id' && FLOAT_METHODS.has(e.callee.name)) return false;
        return true;
      }
      default: return true;
    }
  }

  // Builds a (possibly nested) array. dims[k] null = size taken from the initialiser.
  *makeArray(type, dims, init, scope, node) {
    for (let k = 1; k < dims.length; k++) if (dims[k] == null) this.err('array bound missing in inner dimension', node);
    const blank = type === 'String' ? '' : 0;
    const self = this;
    function* build(k, ini) {
      let items = [];
      if (ini?.k === 'ArrayInit') items = ini.items;
      else if (ini?.k === 'Str' && k === dims.length - 1) items = [...ini.v].map((ch) => ({ k: 'Num', v: ch.charCodeAt(0) })).concat({ k: 'Num', v: 0 });
      else if (ini) self.err('array must be initialized with a brace-enclosed list', node);
      const n = dims[k] ?? items.length;
      if (items.length > n) self.err(`too many initializers for an array of size ${n}`, node);
      const out = [];
      for (let i = 0; i < n; i++) {
        if (k < dims.length - 1) out.push(yield* build(k + 1, items[i]));
        else out.push(items[i] ? coerce(type, yield* self.ev(items[i], scope)) : blank);
      }
      return out;
    }
    return yield* build(0, init);
  }

  ref(e, scope) {
    if (e.k === 'Id') {
      const r = scope.lookup(e.name);
      if (!r) this.err(`'${e.name}' was not declared in this scope`, e);
      return r;
    }
    this.err('expression is not assignable', e);
  }

  *assignTo(target, value, scope) {
    if (target.k === 'Id') { const r = this.ref(target, scope); if (r.isArray) this.err('invalid array assignment', target); r.value = coerce(r.type, value); return r.value; }
    if (target.k === 'Index' && target.obj.k === 'Index') { // a[i][j] = v: rows are shared JS arrays
      const row = yield* this.ev(target.obj, scope);
      const i = yield* this.ev(target.idx, scope);
      if (!Array.isArray(row)) this.err('subscripted value is not an array', target);
      if (i < 0 || i >= row.length) this.err(`array index ${i} is out of bounds (size ${row.length})`, target);
      let root = target.obj;
      while (root.k === 'Index') root = root.obj;
      return (row[i] = coerce(this.ref(root, scope).type, value));
    }
    if (target.k === 'Index') {
      const r = this.ref(target.obj, scope);
      const i = yield* this.ev(target.idx, scope);
      if (!Array.isArray(r.value)) {
        if (typeof r.value === 'string') { r.value = r.value.slice(0, i) + String.fromCharCode(value) + r.value.slice(i + 1); return value; }
        this.err('subscripted value is not an array', target);
      }
      if (i < 0 || i >= r.value.length) this.err(`array index ${i} is out of bounds (size ${r.value.length})`, target);
      return (r.value[i] = coerce(r.type, value));
    }
    this.err('expression is not assignable', target);
  }

  *ev(e, scope) {
    switch (e.k) {
      case 'Num': return e.v;
      case 'Str': return e.v;
      case 'Id': {
        const r = scope.lookup(e.name);
        if (r) return r.value;
        if (e.name in this.consts) return this.consts[e.name];
        if (e.name === 'Serial') return { __class: 'Serial' };
        if (e.name === 'Wire') return { __class: 'Wire' };
        if (e.name === 'IrReceiver') return (this.irRecv ||= { __class: 'IrReceiver', __data: true, pin: -1, decodedIRData: { __data: true, command: 0, address: 0, protocol: 0, flags: 0, decodedRawData: 0 } });
        if (this.program.funcs.has(e.name)) return { __fn: e.name }; // function name used as a value (an ISR)
        return this.err(`'${e.name}' was not declared in this scope`, e);
      }
      case 'Seq': { let v; for (const x of e.list) v = yield* this.ev(x, scope); return v; }
      case 'ArrayInit': { const out = []; for (const it of e.items) out.push(yield* this.ev(it, scope)); return out; }
      case 'SizeOf': {
        if (e.arg.k === 'Id') { const r = this.ref(e.arg, scope); return r.isArray ? r.value.flat(Infinity).length * sizeOfType(r.type) : sizeOfType(r.type); }
        if (e.arg.k === 'Index') { let root = e.arg; while (root.k === 'Index') root = root.obj; const sz = root.k === 'Id' ? sizeOfType(this.ref(root, scope).type) : 4; const v = yield* this.ev(e.arg, scope); return (Array.isArray(v) ? v.flat(Infinity).length : 1) * sz; }
        return 2;
      }
      case 'Index': {
        const base = yield* this.ev(e.obj, scope);
        const i = yield* this.ev(e.idx, scope);
        if (typeof base === 'string') return base.charCodeAt(i) || 0;
        if (!Array.isArray(base)) return this.err('subscripted value is not an array', e);
        if (i < 0 || i >= base.length) return this.err(`array index ${i} is out of bounds (size ${base.length})`, e);
        return base[i];
      }
      case 'Cast': { const v = yield* this.ev(e.arg, scope); return coerce(e.type, v); }
      case 'Cond': return (yield* this.ev(e.test, scope)) ? yield* this.ev(e.a, scope) : yield* this.ev(e.b, scope);
      case 'Log': {
        const l = yield* this.ev(e.l, scope);
        if (e.op === '&&') return l ? ((yield* this.ev(e.r, scope)) ? 1 : 0) : 0;
        return l ? 1 : ((yield* this.ev(e.r, scope)) ? 1 : 0);
      }
      case 'Un': {
        const v = yield* this.ev(e.arg, scope);
        switch (e.op) { case '!': return v ? 0 : 1; case '-': return -v; case '+': return +v; case '~': return ~v; case '&': return v; } // &x: objects and functions are already references
        break;
      }
      case 'Upd': {
        const old = yield* this.ev(e.arg, scope);
        const nv = yield* this.assignTo(e.arg, e.op === '++' ? old + 1 : old - 1, scope);
        return e.prefix ? nv : old;
      }
      case 'Asg': {
        let v = yield* this.ev(e.value, scope);
        if (e.op !== '=') {
          const cur = yield* this.ev(e.target, scope);
          const op = e.op.slice(0, -1);
          v = this.binop(op, cur, v, this.isInt(e.target, scope) && this.isInt(e.value, scope), e);
        }
        return yield* this.assignTo(e.target, v, scope);
      }
      case 'Bin': {
        const l = yield* this.ev(e.l, scope);
        const r = yield* this.ev(e.r, scope);
        return this.binop(e.op, l, r, e.op === '/' || e.op === '%' ? this.isInt(e.l, scope) && this.isInt(e.r, scope) : false, e, scope);
      }
      case 'Call': return yield* this.call(e, scope);
      case 'Member': {
        const base = yield* this.ev(e.obj, scope);
        if (base?.__data && e.prop in base) return base[e.prop]; // e.g. a.acceleration.x from sensors_event_t
        return this.err(`'${e.prop}' must be called as a function`, e);
      }
      default: return this.err(`unsupported expression ${e.k}`, e);
    }
  }

  binop(op, l, r, intDiv, e, scope) {
    if (op === '+' && (typeof l === 'string' || typeof r === 'string')) {
      const fmt = (v, side) => (typeof v === 'string' ? v : formatNum(v, scope ? !this.isInt(side, scope) : !Number.isInteger(v)));
      return fmt(l, e.l) + fmt(r, e.r);
    }
    if (typeof l === 'string' && typeof r === 'string') {
      if (op === '==') return l === r ? 1 : 0;
      if (op === '!=') return l !== r ? 1 : 0;
    }
    switch (op) {
      case '+': return l + r; case '-': return l - r; case '*': return l * r;
      case '/': if (intDiv) { if (r === 0) return this.err('division by zero', e); return Math.trunc(l / r); } return l / r;
      case '%': if (r === 0) return this.err('division by zero', e); return intDiv ? Math.trunc(l) % Math.trunc(r) : l % r;
      case '==': return l === r ? 1 : 0; case '!=': return l !== r ? 1 : 0;
      case '<': return l < r ? 1 : 0; case '>': return l > r ? 1 : 0;
      case '<=': return l <= r ? 1 : 0; case '>=': return l >= r ? 1 : 0;
      case '&': return l & r; case '|': return l | r; case '^': return l ^ r;
      case '<<': return l << r; case '>>': return l >> r;
    }
    return this.err(`bad operator ${op}`, e);
  }

  *callUser(name, argNodes, scope, line) {
    const f = this.program.funcs.get(name);
    const fs = new Scope(this.global);
    for (let i = 0; i < f.params.length; i++) {
      const prm = f.params[i];
      const a = argNodes[i];
      if (!a) {
        if (prm.def) { fs.define(prm.name, { type: prm.type, value: coerce(prm.type, yield* this.ev(prm.def, this.global)) }); continue; }
        this.err(`too few arguments to function '${name}'`, { line });
      }
      if ((prm.ref || prm.isArray) && a.k === 'Id') { fs.define(prm.name, this.ref(a, scope)); continue; }
      const v = yield* this.ev(a, scope);
      fs.define(prm.name, { type: prm.type, value: prm.isArray ? v : coerce(prm.type, v), isArray: prm.isArray });
    }
    if (argNodes.length > f.params.length) this.err(`too many arguments to function '${name}'`, { line });
    this.depth = (this.depth || 0) + 1;
    if (this.depth > 200) { this.depth = 0; this.err('stack overflow (too much recursion)', { line }); }
    const r = yield* this.exec(f.body, fs);
    this.depth--;
    return r?.ret ? coerce(f.ret, r.value) : undefined;
  }

  *args(e, scope) { const out = []; for (const a of e.args) out.push(yield* this.ev(a, scope)); return out; }

  *call(e, scope) {
    const hw = this.hw;
    if (e.callee.k === 'Member') return yield* this.callMember(e, scope);
    if (e.callee.k !== 'Id') return this.err('called object is not a function', e);
    const name = e.callee.name;
    if (this.program.funcs.has(name)) return yield* this.callUser(name, e.args, scope, e.line);
    const a = yield* this.args(e, scope);
    const need = (n) => { if (a.length < n) this.err(`too few arguments to function '${name}'`, e); };
    switch (name) {
      case 'digitalPinToInterrupt': need(1); return this.isEsp ? a[0] : ({ 2: 0, 3: 1 })[a[0]] ?? -1;
      case 'attachInterrupt': {
        need(3);
        if (!a[1]?.__fn) this.err('attachInterrupt needs a function name, e.g. attachInterrupt(digitalPinToInterrupt(2), onPulse, RISING)', e);
        const pin = this.isEsp ? a[0] : ({ 0: 2, 1: 3 })[a[0]];
        if (pin == null) this.err(`interrupt ${a[0]} doesn't exist on the Arduino Uno: only pins 2 and 3 have interrupts. Use digitalPinToInterrupt(2) or digitalPinToInterrupt(3)`, e);
        if (this.program.funcs.get(a[1].__fn).params.length) this.err('an interrupt function must take no parameters', e);
        this.isrs.set(pin, { fn: a[1].__fn, mode: a[2] });
        hw.watchPin?.(pin, true);
        return;
      }
      case 'detachInterrupt': need(1); { const pin = this.isEsp ? a[0] : ({ 0: 2, 1: 3 })[a[0]]; this.isrs.delete(pin); hw.watchPin?.(pin, false); } return;
      case 'interrupts': this.intOff = false; return;
      case 'noInterrupts': this.intOff = true; return;
      case 'pinMode': need(2); hw.pinMode(a[0], a[1]); return;
      case 'digitalWrite': need(2); hw.write(a[0], a[1] ? 255 : 0, 'digital'); return;
      case 'digitalRead': need(1); return hw.read(a[0]) ? 1 : 0;
      case 'analogWrite': need(2); hw.write(a[0], Math.max(0, Math.min(255, Math.trunc(a[1]))), 'pwm'); return;
      case 'analogRead': need(1); return hw.analogRead(a[0]);
      case 'analogReadResolution': return;
      case 'delay': need(1); yield sleep(a[0]); return;
      case 'delayMicroseconds': need(1); if (a[0] > 0) yield sleep(a[0] / 1000); return;
      case 'millis': return Math.floor(this.vt ?? hw.millis());
      case 'micros': return Math.floor((this.vt ?? hw.millis()) * 1000);
      case 'pulseIn': need(2); return hw.pulseIn(a[0], a[1], a[2]);
      case 'tone': need(2); hw.tone(a[0], a[1], a[2]); return;
      case 'noTone': need(1); hw.noTone(a[0]); return;
      case 'map': need(5); { const [x, i0, i1, o0, o1] = a; if (i1 === i0) return o0; const v = ((x - i0) * (o1 - o0)) / (i1 - i0) + o0; return e.args.every((x2) => this.isInt(x2, scope)) ? Math.trunc(v) : v; }
      case 'constrain': need(3); return Math.min(Math.max(a[0], a[1]), a[2]);
      case 'min': need(2); return Math.min(a[0], a[1]);
      case 'max': need(2); return Math.max(a[0], a[1]);
      case 'abs': case 'fabs': need(1); return Math.abs(a[0]);
      case 'sq': need(1); return a[0] * a[0];
      case 'sqrt': return Math.sqrt(a[0]); case 'pow': return Math.pow(a[0], a[1]);
      case 'sin': return Math.sin(a[0]); case 'cos': return Math.cos(a[0]); case 'tan': return Math.tan(a[0]);
      case 'asin': return Math.asin(a[0]); case 'acos': return Math.acos(a[0]); case 'atan': return Math.atan(a[0]);
      case 'atan2': return Math.atan2(a[0], a[1]); case 'exp': return Math.exp(a[0]);
      case 'log': return Math.log(a[0]); case 'log10': return Math.log10(a[0]);
      case 'floor': return Math.floor(a[0]); case 'ceil': return Math.ceil(a[0]); case 'round': return Math.round(a[0]);
      case 'fmod': return a[0] % a[1];
      case 'radians': return (a[0] * Math.PI) / 180; case 'degrees': return (a[0] * 180) / Math.PI;
      case 'isnan': return Number.isNaN(a[0]) ? 1 : 0;
      case 'distanceBetween': return distanceBetween(a[0], a[1], a[2], a[3]); // TinyGPSPlus::distanceBetween
      case 'courseTo': return courseTo(a[0], a[1], a[2], a[3]);
      case 'cardinal': return cardinal(a[0]);
      case 'random': if (a.length >= 2) return Math.floor(a[0] + Math.random() * (a[1] - a[0])); need(1); return Math.floor(Math.random() * a[0]);
      case 'randomSeed': return;
      case 'bitRead': return (a[0] >> a[1]) & 1;
      case 'bitSet': case 'bitClear': case 'bitWrite': return this.err(`${name} is not supported; use bit operators`, e);
      case 'lowByte': return a[0] & 0xff; case 'highByte': return (a[0] >> 8) & 0xff;
      case 'yield': yield { tick: true }; return;
      // ESP32 LEDC PWM (both the 2.x and 3.x core APIs)
      case 'ledcSetup': return;
      case 'ledcAttachPin': this.ledcChannels.set(a[1], a[0]); return;
      case 'ledcAttach': this.ledcChannels.set(a[0], a[0]); return 1;
      case 'ledcWrite': { const pin = this.ledcChannels.has(a[0]) ? this.ledcChannels.get(a[0]) : a[0]; hw.write(pin, Math.max(0, Math.min(255, Math.trunc(a[1]))), 'pwm'); return; }
      case 'F': return a[0]; // F("text") flash-string macro
      case 'String': return a.length ? (typeof a[0] === 'string' ? a[0] : formatNum(a[0], !this.isInt(e.args[0], scope), a[1] ?? 2)) : '';
      case 'int': case 'long': case 'byte': case 'float': case 'double': case 'char': case 'bool': case 'word': return coerce(name, a[0]);
    }
    return this.err(`'${name}' was not declared in this scope`, e);
  }

  *callMember(e, scope) {
    const objNode = e.callee.obj;
    const prop = e.callee.prop;
    const obj = yield* this.ev(objNode, scope);
    const a = yield* this.args(e, scope);
    const hw = this.hw;
    if (obj?.__lib) { const r = yield* callLib(this, obj, prop, a, e, scope); if (r !== callLib.NOPE) return r; }
    if (obj?.__class === 'Serial') {
      switch (prop) {
        case 'begin': case 'end': case 'flush': case 'setTimeout': return;
        // Input typed into the Serial monitor arrives in hw.rx
        case 'available': return (hw.rx || '').length;
        case 'read': { const s = hw.rx || ''; if (!s) return -1; hw.rx = s.slice(1); return s.charCodeAt(0); }
        case 'peek': return hw.rx ? hw.rx.charCodeAt(0) : -1;
        case 'readString': { const s = hw.rx || ''; hw.rx = ''; return s; }
        case 'readStringUntil': {
          const s = hw.rx || '', ch = typeof a[0] === 'string' ? a[0] : String.fromCharCode(a[0]);
          const i = s.indexOf(ch);
          if (i < 0) { hw.rx = ''; return s; }
          hw.rx = s.slice(i + 1); return s.slice(0, i);
        }
        case 'parseInt': case 'parseFloat': {
          // skips leading junk, reads a number, leaves the rest (returns 0 if none, like the 1 s timeout)
          const s = hw.rx || '';
          const m = (prop === 'parseInt' ? /-?\d+/ : /-?\d+(?:\.\d+)?|-?\.\d+/).exec(s);
          if (!m) { hw.rx = ''; return 0; }
          hw.rx = s.slice(m.index + m[0].length);
          return prop === 'parseInt' ? parseInt(m[0], 10) : parseFloat(m[0]);
        }
        case 'print': case 'println': case 'write': {
          let text = '';
          if (a.length) {
            const v = a[0];
            if (typeof v === 'string') text = v;
            else if (prop === 'write') text = String.fromCharCode(v);
            else if (a.length === 1 && this.isChar(e.args[0], scope)) text = String.fromCharCode(v);
            else if (a.length > 1 && this.isInt(e.args[0], scope)) text = Math.trunc(v).toString(a[1]).toUpperCase();
            else text = formatNum(v, !this.isInt(e.args[0], scope), a[1] ?? 2);
          }
          hw.serial(prop === 'println' ? text + '\n' : text);
          return text.length;
        }
        case 'printf': {
          let i = 1;
          const s = String(a[0]).replace(/%(-?\d*)(?:\.(\d+))?([dicsfuxX%])/g, (_, w, prec, f) => {
            if (f === '%') return '%';
            const v = a[i++];
            if (f === 'f') return Number(v).toFixed(prec ? +prec : 6);
            if (f === 'x' || f === 'X') return Math.trunc(v).toString(16)[f === 'X' ? 'toUpperCase' : 'toLowerCase']();
            if (f === 'c') return String.fromCharCode(v);
            if (f === 's') return String(v);
            return String(Math.trunc(v));
          });
          hw.serial(s); return s.length;
        }
      }
      return this.err(`'Serial' has no member named '${prop}'`, e);
    }
    if (obj?.__class === 'Servo') {
      switch (prop) {
        case 'attach': obj.pin = a[0]; hw.pinMode(a[0], 1); hw.servo(obj.pin, obj.angle); return 1;
        case 'detach': obj.pin = -1; return;
        case 'attached': return obj.pin >= 0 ? 1 : 0;
        case 'write': obj.angle = Math.max(0, Math.min(180, a[0])); if (obj.pin >= 0) hw.servo(obj.pin, obj.angle); return;
        case 'writeMicroseconds': obj.angle = Math.max(0, Math.min(180, ((a[0] - 544) * 180) / (2400 - 544))); if (obj.pin >= 0) hw.servo(obj.pin, obj.angle); return;
        case 'read': return Math.round(obj.angle);
        case 'setPeriodHertz': return;
      }
      return this.err(`'Servo' has no member named '${prop}'`, e);
    }
    if (obj?.__class === 'Wire') {
      // Minimal I2C bus: the SSD1306 answers at 0x3C, the MPU6050 at 0x68 with real registers.
      const w = (this.wire ||= { addr: 0, tx: [], rx: [] });
      switch (prop) {
        case 'begin': case 'setClock': case 'setWireTimeout': return;
        case 'beginTransmission': w.addr = a[0]; w.tx = []; return;
        case 'write': w.tx.push(a[0] & 255); return 1;
        case 'endTransmission': return hw.i2cWrite?.(w.addr, w.tx) ? 0 : 2; // 0 = ACK, 2 = no device at that address
        case 'requestFrom': w.rx = hw.i2cRead?.(a[0], a[1]) || []; return w.rx.length;
        case 'available': return w.rx.length;
        case 'read': return w.rx.length ? w.rx.shift() : -1;
      }
      return this.err(`'Wire' has no member named '${prop}'`, e);
    }
    if (obj?.__class === 'NeoPixel') {
      const rgb = (r, g, b) => ((r & 255) << 16) | ((g & 255) << 8) | (b & 255);
      const i = Math.trunc(a[0]);
      switch (prop) {
        case 'begin': case 'updateType': case 'updateLength': return;
        case 'show': hw.neopixelShow?.(obj.pin, obj.px.map((c) => {
          const k = obj.bright / 255; // setBrightness scales on output, like the library
          return [((c >> 16) & 255) * k, ((c >> 8) & 255) * k, (c & 255) * k];
        })); return;
        case 'clear': obj.px.fill(0); return;
        case 'setPixelColor': if (i >= 0 && i < obj.n) obj.px[i] = a.length >= 4 ? rgb(a[1], a[2], a[3]) : a[1] >>> 0; return;
        case 'getPixelColor': return i >= 0 && i < obj.n ? obj.px[i] : 0;
        case 'fill': { const first = Math.trunc(a[1] ?? 0), cnt = a[2] ? Math.trunc(a[2]) : obj.n - first; for (let k = first; k < Math.min(obj.n, first + cnt); k++) obj.px[k] = (a[0] ?? 0) >>> 0; return; }
        case 'setBrightness': obj.bright = Math.max(0, Math.min(255, Math.trunc(a[0]))); return;
        case 'getBrightness': return obj.bright;
        case 'numPixels': return obj.n;
        case 'canShow': return 1;
        case 'Color': return rgb(a[0], a[1], a[2]);
        case 'gamma32': return a[0];
        case 'ColorHSV': {
          // hue 0..65535, sat/val 0..255 (defaults 255), same as the library
          const h = (((a[0] ?? 0) % 65536) + 65536) % 65536 / 65536 * 6, s = (a[1] ?? 255) / 255, v = (a[2] ?? 255) / 255;
          const f = (n) => { const k = (n + h) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
          return rgb(Math.round(f(5) * 255), Math.round(f(3) * 255), Math.round(f(1) * 255));
        }
      }
      return this.err(`'Adafruit_NeoPixel' has no member named '${prop}'`, e);
    }
    if (obj?.__class === 'IrReceiver' || obj?.__class === 'IRrecv') {
      // IRremote: new API (IrReceiver.begin/decode/decodedIRData/resume) and classic (IRrecv + decode_results)
      switch (prop) {
        case 'begin': obj.pin = Math.trunc(a[0]); return;
        case 'enableIRIn': case 'blink13': case 'stop': case 'start': case 'enableLEDFeedback': case 'disableLEDFeedback': return;
        case 'resume': obj.held = null; return;
        case 'available': return hw.irPeek?.(obj.pin) ? 1 : 0;
        case 'decode': {
          if (obj.held) return 1; // still holding the last code until resume()
          const c = hw.irTake?.(obj.pin);
          if (!c) return 0;
          obj.held = c;
          const nec = ((c.address & 255) << 24) | ((~c.address & 255) << 16) | ((c.command & 255) << 8) | (~c.command & 255);
          if (obj.__class === 'IrReceiver') Object.assign(obj.decodedIRData, { command: c.command, address: c.address, protocol: 8, flags: c.repeat ? 1 : 0,
            decodedRawData: (((~c.command & 255) << 24) | ((c.command & 255) << 16) | ((~c.address & 255) << 8) | (c.address & 255)) >>> 0 });
          const res = a[0];
          if (res?.__class === 'decode_results') Object.assign(res, { value: c.repeat ? 0xFFFFFFFF : nec >>> 0, decode_type: 3, bits: c.repeat ? 0 : 32, address: c.address, command: c.command });
          return 1;
        }
        case 'printIRResultShort': {
          const d = obj.decodedIRData;
          hw.serial(`Protocol=NEC Address=0x${d.address.toString(16).toUpperCase()} Command=0x${d.command.toString(16).toUpperCase()}${d.flags ? ' Repeat' : ''}\n`);
          return;
        }
      }
      return this.err(`'${obj.__class}' has no member named '${prop}'`, e);
    }
    if (obj?.__class === 'MPU6050') {
      switch (prop) {
        case 'begin': obj.ok = !!hw.imuDevice?.(); if (obj.ok) hw.i2cWrite(0x68, [0x6B, 0]); return obj.ok ? 1 : 0; // wakes the chip, like the library
        case 'setAccelerometerRange': case 'setGyroRange': case 'setFilterBandwidth': case 'setHighPassFilter': case 'setMotionInterrupt':
        case 'setMotionDetectionThreshold': case 'setMotionDetectionDuration': case 'setInterruptPinLatch': case 'setInterruptPinPolarity': return;
        case 'getAccelerometerRange': case 'getGyroRange': case 'getFilterBandwidth': return 0;
        case 'getEvent': {
          const s = obj.ok ? hw.imuRead() : null;
          const [acc, gyro, temp] = a;
          if (acc?.acceleration) Object.assign(acc.acceleration, s ? s.acc : { x: 0, y: 0, z: 0 });
          if (gyro?.gyro) Object.assign(gyro.gyro, s ? s.gyro : { x: 0, y: 0, z: 0 });
          if (temp && 'temperature' in temp) temp.temperature = s ? s.temp : 0;
          return 1;
        }
      }
      return this.err(`'Adafruit_MPU6050' has no member named '${prop}'`, e);
    }
    if (obj?.__class === 'SSD1306') {
      if (prop === 'begin') { obj.dev = hw.oledDevice?.() || null; if (!obj.dev) return 0; obj.dev.begin(); return 1; }
      if (prop === 'width') return obj.w;
      if (prop === 'height') return obj.h;
      if (prop === 'print' || prop === 'println' || prop === 'write') {
        let text = '';
        if (a.length) {
          const v = a[0];
          if (typeof v === 'string') text = v;
          else if (prop === 'write') text = String.fromCharCode(v);
          else if (a.length > 1 && this.isInt(e.args[0], scope)) text = Math.trunc(v).toString(a[1]).toUpperCase();
          else text = formatNum(v, !this.isInt(e.args[0], scope), a[1] ?? 2);
        }
        obj.dev?.write(prop === 'println' ? text + '\n' : text);
        return text.length;
      }
      const OPS = ['display', 'clearDisplay', 'invertDisplay', 'fillScreen', 'drawPixel', 'drawFastHLine', 'drawFastVLine', 'drawLine', 'drawRect',
        'fillRect', 'drawRoundRect', 'fillRoundRect', 'drawCircle', 'fillCircle', 'drawTriangle', 'fillTriangle', 'setCursor', 'setTextSize',
        'setTextColor', 'setTextWrap', 'getCursorX', 'getCursorY', 'drawChar'];
      if (prop === 'setRotation' || prop === 'dim' || prop === 'cp437' || prop === 'startscrollright' || prop === 'stopscroll') return;
      if (!OPS.includes(prop)) return this.err(`'Adafruit_SSD1306' has no member named '${prop}' in this simulator`, e);
      if (prop === 'drawChar') { obj.dev?.drawChar(a[0], a[1], String.fromCharCode(a[2]), a[3], a[4] ?? -1, a[5] ?? 1); return; }
      return obj.dev ? obj.dev[prop](...a) ?? 0 : 0;
    }
    if (obj?.__class === 'Stepper') {
      switch (prop) {
        case 'setSpeed': obj.rpm = Math.max(0, a[0]); return;
        case 'step': {
          // Arduino Stepper.h 4-wire sequence; blocks for steps * (60 s / steps / rpm)
          const SEQ = [[1, 0, 1, 0], [0, 1, 1, 0], [0, 1, 0, 1], [1, 0, 0, 1]];
          const n = Math.trunc(a[0]), dir = n > 0 ? 1 : -1;
          const stepMs = obj.rpm > 0 ? 60000 / obj.steps / obj.rpm : 0;
          for (let i = 0; i < Math.abs(n); i++) {
            if (stepMs) yield sleep(stepMs);
            obj.n = (obj.n + dir + obj.steps) % obj.steps;
            const pat = SEQ[obj.n % 4];
            obj.pins.forEach((p, k) => hw.write(p, pat[k] ? 255 : 0, 'digital'));
            if (!stepMs && ++this.ops > this.budget) { this.ops = 0; yield { tick: true }; }
          }
          return;
        }
      }
      return this.err(`'Stepper' has no member named '${prop}'`, e);
    }
    if (typeof obj === 'string') {
      switch (prop) {
        case 'length': return obj.length;
        case 'toInt': return parseInt(obj, 10) || 0;
        case 'toFloat': return parseFloat(obj) || 0;
        case 'charAt': return obj.charCodeAt(a[0]) || 0;
        case 'substring': return obj.substring(a[0], a[1]);
        case 'indexOf': return obj.indexOf(typeof a[0] === 'number' ? String.fromCharCode(a[0]) : a[0]);
        case 'equals': return obj === a[0] ? 1 : 0;
        case 'startsWith': return obj.startsWith(a[0]) ? 1 : 0;
        case 'endsWith': return obj.endsWith(a[0]) ? 1 : 0;
        case 'toUpperCase': case 'toLowerCase': case 'trim': {
          const nv = prop === 'trim' ? obj.trim() : obj[prop]();
          if (objNode.k === 'Id') this.ref(objNode, scope).value = nv; // Arduino mutates in place
          return;
        }
      }
      return this.err(`'String' has no member named '${prop}'`, e);
    }
    return this.err(`request for member '${prop}' in something that is not an object`, e);
  }
}

// Check a sketch without running it; returns null or {line, message}.
export function check(src) {
  try {
    const prog = parse(src);
    if (!prog.funcs.has('setup')) return { line: null, message: "missing 'void setup()'" };
    if (!prog.funcs.has('loop')) return { line: null, message: "missing 'void loop()'" };
    return null;
  } catch (e) {
    return { line: e.line ?? null, message: e.message };
  }
}
