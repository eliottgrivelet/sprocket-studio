// The four steps along the editor's top bar (Build, Wire, Code, Test) and when the
// first three count as done. Test never ticks: it is where you go to check them.
import { CATALOG } from './catalog.js';
import { validate } from './electronics.js';
import { check } from './interpreter.js';
import { SKETCHES } from './sketches.js';

const isMotor = (o) => !!o && !!CATALOG[o.type]?.motor;

export function stepStatus(content, { codeSource = '' } = {}) {
  const objs = content?.objects || [];
  const byId = new Map(objs.map((o) => [o.id, o]));
  // Build: at least one wheel is attached to a motor, so the robot can drive.
  const build = objs.some((o) => o.type === 'wheel' && isMotor(byId.get(o.attach?.to)));
  // Wire: something is connected and the wiring check finds no errors (warnings are fine).
  const conns = content?.electronics?.connections || {};
  const anyWire = Object.values(conns).some((pins) => Object.values(pins || {}).some((p) => p != null));
  let wire = false;
  if (anyWire) { try { wire = validate(content).ok; } catch { wire = false; } }
  // Code: there is a program of your own and it parses.
  const src = String(codeSource || '');
  let code = false;
  if (src.trim() && src.trim() !== SKETCHES.blank.code.trim() && doesSomething(src)) { try { code = !check(src); } catch { code = false; } }
  return { build, wire, code };
}

// The body of `void name() { ... }`, braces matched, or null.
function body(src, name) {
  const m = new RegExp(`void\\s+${name}\\s*\\(\\s*\\)\\s*\\{`).exec(src);
  if (!m) return null;
  let depth = 1, i = m.index + m[0].length;
  const start = i;
  for (; i < src.length && depth; i++) { if (src[i] === '{') depth++; else if (src[i] === '}') depth--; }
  return src.slice(start, i - 1);
}

// False for a program that only sets up pins and serial and then does nothing — the blank
// sketch, or what the Blocks tab generates for its untouched starter block.
function doesSomething(src) {
  const plain = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  const loop = body(plain, 'loop'), setup = body(plain, 'setup');
  if (loop === null && setup === null) return true; // unusual shape: let the parser decide
  if (loop && loop.replace(/[\s;]/g, '')) return true;
  const rest = (setup || '').split(';').map((s) => s.trim()).filter((s) => s && !/^(Serial\.begin|pinMode)\s*\(/.test(s));
  return rest.length > 0;
}
