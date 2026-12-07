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
  if (src.trim() && src.trim() !== SKETCHES.blank.code.trim()) { try { code = !check(src); } catch { code = false; } }
  return { build, wire, code };
}
