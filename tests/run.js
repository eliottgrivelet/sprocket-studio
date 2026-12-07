// In-browser test suite. Open http://localhost:5173/tests/run.html
// (or run headless; results are written into #out and window.__results).
import { Sketch, check } from '../js/editor/interpreter.js';
import { CONTROLLERS, newObject } from '../js/editor/catalog.js';
import { SKETCHES } from '../js/editor/sketches.js';
import { EXAMPLES } from '../js/data/seed.js';
import { Viewport } from '../js/editor/viewport.js';
import { Simulation, distToLine } from '../js/editor/physics.js';
import { combine } from '../js/editor/csg.js';
import { validate, autoWire, ensureElectronics } from '../js/editor/electronics.js';

globalThis.__SPROCKET_MEMORY_ASSETS = true; // see js/data/assets.js
const out = document.getElementById('out');
const results = [];
const log = (ok, name, detail = '') => { results.push({ ok, name, detail }); console.log(`[T] ${ok ? 'PASS' : 'FAIL'} ${name} -- ${String(detail).slice(0, 300)}`); };
async function _start(n) { console.log('[T] start ' + n); }
async function test(name, fn) {
  _start(name);
  try { const d = await fn(); log(true, name, d ?? ''); }
  catch (e) { log(false, name, `${e.message}\n${(e.stack || '').split('\n').slice(1, 3).join('\n')}`); }
}
const eq = (a, b, msg) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg || 'mismatch'}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };

function runSketch(src, ms = 1000, extra = {}) {
  let serial = '';
  let t = 0;
  const writes = [];
  const hw = {
    pinMode() {}, write(p, v) { writes.push([p, v]); }, read: extra.read || (() => 0), analogRead: () => 512,
    pulseIn: () => 1164, tone() {}, noTone() {}, servo(p, a) { writes.push(['servo', p, a]); },
    serial: (s) => { serial += s; }, millis: () => t,
  };
  const sk = new Sketch(src, hw, CONTROLLERS.arduino);
  for (t = 0; t <= ms && !sk.done; t += 16) sk.step(t);
  return { serial, writes, sk };
}
const prog = (body, setup = '') => `void setup(){Serial.begin(9600);${setup}}\nvoid loop(){${body}\nwhile(true){delay(1000);}}`;

// ---------------------------------------------------------------- interpreter
await test('int division truncates, float does not', () => {
  const { serial } = runSketch(prog('int a = 7/2; float b = 7/2.0; Serial.println(a); Serial.println(b); Serial.println(7 % 3);'));
  eq(serial, '3\n3.50\n1\n');
});
await test('for / while / do / break / continue', () => {
  const { serial } = runSketch(prog('int s=0; for(int i=0;i<10;i++){ if(i==3) continue; if(i==8) break; s+=i; } int k=0; while(k<5) k++; do { k--; } while(k>2); Serial.println(s); Serial.println(k);'));
  eq(serial, '25\n2\n');
});
await test('switch with fallthrough + default', () => {
  const { serial } = runSketch(prog('for(int i=0;i<4;i++){ switch(i){ case 0: Serial.print("a"); case 1: Serial.print("b"); break; default: Serial.print("d"); } }'));
  eq(serial, 'abbdd');
});
await test('functions, recursion, references, defaults', () => {
  const src = `int fact(int n){ return n<=1 ? 1 : n*fact(n-1); }
void bump(int &x, int by = 2){ x += by; }
void setup(){ Serial.begin(9600); int v = 1; bump(v); bump(v, 10); Serial.println(fact(5)); Serial.println(v); }
void loop(){ while(true) delay(1000); }`;
  eq(runSketch(src).serial, '120\n13\n');
});
await test('arrays, sizeof, #define, String concat, casts', () => {
  const src = `#define N 4
int a[N] = {3, 1, 4, 1};
String name = "bot";
void setup(){ Serial.begin(9600); int s=0; for(int i=0;i<sizeof(a)/sizeof(a[0]);i++) s+=a[i];
  Serial.println("sum=" + String(s)); Serial.println(name + 7); Serial.println((int)3.9); Serial.println(map(512,0,1023,0,255)); Serial.println(constrain(300,0,255)); }
void loop(){ while(true) delay(1000); }`;
  eq(runSketch(src).serial, 'sum=9\nbot7\n3\n127\n255\n');
});
await test('byte overflow wraps, unsigned long, hex/bin print', () => {
  const { serial } = runSketch(prog('byte b = 250; b += 10; Serial.println(b); unsigned long t = millis(); Serial.println(t); Serial.println(255, HEX); Serial.println(5, BIN);'));
  eq(serial, '4\n0\nFF\n101\n');
});
await test('delay uses simulated time; loop repeats', () => {
  const { serial } = runSketch('void setup(){Serial.begin(9600);} void loop(){ Serial.print("x"); delay(100); }', 1000);
  if (serial.length < 9 || serial.length > 12) throw new Error(`expected ~10 loops, got ${serial.length}`);
  return `${serial.length} loops in 1s`;
});
await test('infinite loop does not hang (statement budget)', () => {
  const { sk } = runSketch('void setup(){} void loop(){ int i=0; while(true){ i++; } }', 100);
  if (sk.done) throw new Error('should still be running');
});
await test('Servo library', () => {
  const { writes } = runSketch('#include <Servo.h>\nServo s; void setup(){ s.attach(9); s.write(45); s.write(200); } void loop(){ while(true) delay(1000); }');
  eq(writes.filter((w) => w[0] === 'servo').map((w) => w[2]), [90, 45, 180]);
});
await test('digitalWrite/analogWrite levels', () => {
  const { writes } = runSketch(prog('digitalWrite(13, HIGH); analogWrite(5, 128); analogWrite(6, 999); digitalWrite(13, LOW);'));
  eq(writes, [[13, 255], [5, 128], [6, 255], [13, 0]]);
});
await test('compile errors carry line numbers', () => {
  const e1 = check('void setup(){\n  int x = 5\n}\nvoid loop(){}');
  if (!e1 || e1.line !== 3) throw new Error(`got ${JSON.stringify(e1)}`);
  const e2 = check('void setup(){}');
  if (!e2 || !/loop/.test(e2.message)) throw new Error(`got ${JSON.stringify(e2)}`);
  let msg = '';
  try { runSketch('void setup(){ foo(); }\nvoid loop(){}'); } catch (e) { msg = e.message; }
  if (!/line 1: 'foo' was not declared/.test(msg)) throw new Error(`runtime error was: ${msg}`);
  return `${e1.message} | ${msg}`;
});
for (const [k, s] of Object.entries(SKETCHES)) await test(`starter sketch parses: ${k}`, () => { const e = check(s.code); if (e) throw new Error(e.message); });

// ---------------------------------------------------------------- electronics
await test('wiring validation + auto-wire', () => {
  const c = { objects: [newObject('arduino', { id: 'a' }), newObject('motor_bo', { id: 'm' }), newObject('led', { id: 'l' })] };
  ensureElectronics(c);
  if (validate(c).ok) throw new Error('unwired project should not validate');
  autoWire(c);
  const v = validate(c);
  if (!v.ok) throw new Error(v.issues.map((i) => i.text).join('; '));
  const m = c.electronics.connections.m;
  if (![3, 5, 6, 9, 10, 11].includes(m.IN1)) throw new Error('motor should get a PWM pin');
  return JSON.stringify(c.electronics.connections);
});
for (const [k, mk] of Object.entries(EXAMPLES)) await test(`example wiring valid: ${k}`, () => { const v = validate(mk().content); if (!v.ok) throw new Error(v.issues.map((i) => i.text).join('; ')); });
for (const [k, mk] of Object.entries(EXAMPLES)) await test(`example code parses: ${k}`, () => { const e = check(mk().content.electronics.code); if (e) throw new Error(e.message); });

// ---------------------------------------------------------------- blocks
await test('Blockly -> C++ generator (blocks demo)', async () => {
  const ex = EXAMPLES.blocksDemo().content;
  ensureElectronics(ex);
  const host = document.createElement('div'); host.style.cssText = 'width:600px;height:400px'; document.body.append(host);
  const { mountBlocks } = await import('../js/editor/blocks.js');
  const code = await new Promise((res) => { mountBlocks(host, { content: ex, onChange: (c) => res(c) }); });
  const e = check(code);
  if (e) throw new Error(`${e.message}\n${code}`);
  if (!/digitalRead\(2\) == HIGH/.test(code) || !/tone\(8, 523\)/.test(code)) throw new Error(code);
  return 'generated code compiles';
});

// ---------------------------------------------------------------- CSG
await test('CSG subtract builds a mesh', () => {
  const host = document.getElementById('host');
  const view = new Viewport(host, { onSelect() {}, onTransformEnd() {} });
  const a = newObject('box', { id: 'A' }), b = newObject('cylinder', { id: 'B', params: { r: 0.02, h: 0.1 } });
  const c = combine([a, b], 'subtract', () => 'C');
  const g = view.add(c);
  let tris = 0; g.traverse((m) => { if (m.isMesh) tris += m.geometry.attributes.position.count / 3; });
  view.dispose();
  if (tris < 20) throw new Error(`only ${tris} triangles`);
  return `${tris} triangles`;
});

// ---------------------------------------------------------------- physics
async function simulate(content, seconds, terrain) {
  const host = document.getElementById('host');
  const view = new Viewport(host, { onSelect() {}, onTransformEnd() {} });
  for (const o of content.objects) view.add(o);
  let serial = ''; const errors = [];
  const sim = new Simulation({ content, view, world: 'earth', terrain: terrain || content.settings.terrain,
    onSerial: (t) => { serial += t; }, onError: (e) => errors.push(e.message) });
  await sim.start();
  const start = sim.focusPoint().clone();
  const track = [];
  for (let i = 0; i < seconds * 60; i++) { sim.update(1 / 60); if (i % 30 === 0) track.push(sim.focusPoint().clone()); }
  const end = sim.focusPoint().clone();
  const bodies = new Set([...sim.parts.values()].map((p) => p.body.handle)).size;
  const joints = sim.bindings.length;
  sim.dispose(); view.dispose();
  return { start, end, track, serial, errors, bodies, joints };
}
const fmt = (v) => `(${v.x.toFixed(2)}, ${v.y.toFixed(3)}, ${v.z.toFixed(2)})`;

await test('physics: robot settles, bodies + joints built', async () => {
  const c = EXAMPLES.avoider().content; c.electronics.code = 'void setup(){} void loop(){}';
  const r = await simulate(c, 2, 'flat');
  if (r.bodies !== 3) throw new Error(`expected 3 bodies (chassis + 2 wheels), got ${r.bodies}`);
  if (r.joints !== 2) throw new Error(`expected 2 joints, got ${r.joints}`);
  if (Math.abs(r.end.y - r.start.y) > 0.02 || r.end.distanceTo(r.start) > 0.05) throw new Error(`robot drifted/fell: ${fmt(r.start)} -> ${fmt(r.end)}`);
  return `rest ${fmt(r.end)}`;
});
await test('physics: drive forward goes +Z and straight', async () => {
  const c = EXAMPLES.avoider().content;
  c.electronics.code = 'void setup(){} void loop(){ analogWrite(5,200); analogWrite(6,0); analogWrite(9,200); analogWrite(10,0); }';
  const r = await simulate(c, 3, 'flat');
  const dz = r.end.z - r.start.z, dx = Math.abs(r.end.x - r.start.x);
  if (dz < 0.5) throw new Error(`moved only dz=${dz.toFixed(2)} ${fmt(r.end)}`);
  if (dx > dz * 0.2) throw new Error(`veered: dx=${dx.toFixed(2)} dz=${dz.toFixed(2)}`);
  return `dz=${dz.toFixed(2)} m in 3 s (${(dz / 3).toFixed(2)} m/s), dx=${dx.toFixed(3)}`;
});
await test('physics: spin in place turns without travelling', async () => {
  const c = EXAMPLES.avoider().content;
  c.electronics.code = 'void setup(){} void loop(){ analogWrite(5,180); analogWrite(10,180); }';
  const r = await simulate(c, 2, 'flat');
  if (r.end.distanceTo(r.start) > 0.15) throw new Error(`travelled ${r.end.distanceTo(r.start).toFixed(2)}`);
});
await test('example: obstacle avoider runs + reads distances', async () => {
  const r = await simulate(EXAMPLES.avoider().content, 8);
  if (r.errors.length) throw new Error(r.errors.join('; '));
  const ds = [...r.serial.matchAll(/distance: (\d+)/g)].map((m) => +m[1]);
  if (ds.length < 20) throw new Error(`only ${ds.length} readings`);
  const travelled = r.track.reduce((s, p, i) => s + (i ? p.distanceTo(r.track[i - 1]) : 0), 0);
  const maxR = Math.max(...r.track.map((p) => Math.max(Math.abs(p.x), Math.abs(p.z))));
  if (maxR > 1.5) throw new Error('escaped the room');
  return `${ds.length} readings, min ${Math.min(...ds)} cm, max ${Math.max(...ds)} cm, path ${travelled.toFixed(2)} m`;
});
await test('example: line follower stays on the line', async () => {
  const r = await simulate(EXAMPLES.lineFollower().content, 12);
  if (r.errors.length) throw new Error(r.errors.join('; '));
  const d = r.track.map((p) => distToLine(p.x, p.z));
  const travelled = r.track.reduce((s, p, i) => s + (i ? p.distanceTo(r.track[i - 1]) : 0), 0);
  const worst = Math.max(...d);
  if (travelled < 2) throw new Error(`travelled only ${travelled.toFixed(2)} m`);
  if (worst > 0.12) throw new Error(`lost the line: max offset ${worst.toFixed(3)} m, path ${travelled.toFixed(2)} m, end ${fmt(r.end)}`);
  return `path ${travelled.toFixed(2)} m, max offset ${(worst * 100).toFixed(1)} cm`;
});
await test('example: blocks demo button lights LED', async () => {
  const c = EXAMPLES.blocksDemo().content;
  const host = document.getElementById('host');
  const view = new Viewport(host, { onSelect() {}, onTransformEnd() {} });
  for (const o of c.objects) view.add(o);
  const sim = new Simulation({ content: c, view, terrain: 'flat', onError: (e) => { throw e; } });
  await sim.start();
  for (let i = 0; i < 20; i++) sim.update(1 / 60);
  const off = sim.hw.level(c.objects.find((o) => o.type === 'led'), 'SIG');
  sim.pressed.add('bd_btn');
  for (let i = 0; i < 20; i++) sim.update(1 / 60);
  const on = sim.hw.level(c.objects.find((o) => o.type === 'led'), 'SIG');
  const tone = sim.hw.toneOf(c.objects.find((o) => o.type === 'buzzer'));
  sim.dispose(); view.dispose();
  eq([off, on, tone], [0, 1, 523]);
});
await test('moon gravity: robot still drives', async () => {
  const c = EXAMPLES.avoider().content;
  c.electronics.code = 'void setup(){} void loop(){ analogWrite(5,200); analogWrite(9,200); }';
  const host = document.getElementById('host');
  const view = new Viewport(host, { onSelect() {}, onTransformEnd() {} });
  for (const o of c.objects) view.add(o);
  const sim = new Simulation({ content: c, view, world: 'moon', terrain: 'flat' });
  await sim.start();
  const s = sim.focusPoint().clone();
  for (let i = 0; i < 180; i++) sim.update(1 / 60);
  const d = sim.focusPoint().distanceTo(s);
  sim.dispose(); view.dispose();
  if (d < 0.2) throw new Error(`moved ${d.toFixed(2)}`);
  return `moved ${d.toFixed(2)} m`;
});

// ---------------------------------------------------------------- 3D printing
const { importMesh, importFromUrl, normalizeUrl, simplify, SAMPLES } = await import('../js/editor/importer.js');
const { preloadAssets, getCached, exportAssets, importAssets, deleteAsset } = await import('../js/data/assets.js');
const { CATALOG, massOf } = await import('../js/editor/catalog.js');

// ASCII STL of a box, Z-up (height 5 along Z)
function boxStl(x, y, z) {
  const v = (a, b, c) => `vertex ${a} ${b} ${c}`;
  const P = [[0,0,0],[x,0,0],[x,y,0],[0,y,0],[0,0,z],[x,0,z],[x,y,z],[0,y,z]];
  const F = [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
  return 'solid box\n' + F.map((f) => `facet normal 0 0 0\nouter loop\n${f.map((i) => v(...P[i])).join('\n')}\nendloop\nendfacet`).join('\n') + '\nendsolid box\n';
}

await test('printable parts: all generate solid geometry, holes remove material', () => {
  const out = [];
  for (const d of Object.values(CATALOG).filter((d) => d.printable)) {
    const g = d.geometry(d.params);
    const tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
    const vol = d.volume(d.params) * 1e9;
    if (tris < 12 || !(vol > 1)) throw new Error(`${d.type}: ${tris} tris, ${vol} mm³`);
    out.push(`${d.type} ${Math.round(vol)}mm³`);
  }
  const gear = CATALOG.gear, p = gear.params;
  const solid = gear.volume({ ...p, bore: 0.0005 }), bored = gear.volume({ ...p, bore: 0.004 });
  if (!(bored < solid)) throw new Error('bigger bore did not reduce gear volume');
  const plate = CATALOG.hole_plate.params, pv = CATALOG.hole_plate.volume(plate), full = plate.x * plate.z * plate.t;
  if (!(pv < full * 0.97)) throw new Error(`hole plate ${pv} vs solid ${full}`);
  return out.join(', ');
});

let boxMeta;
await test('import STL: Z-up -> Y-up, mm units, volume, centred', async () => {
  const bytes = new TextEncoder().encode(boxStl(40, 20, 10)).buffer;
  boxMeta = await importMesh('test-box.stl', bytes, { owner: 'tester' });
  eq(boxMeta.unit, 'mm', 'unit');
  const s = boxMeta.size;
  if (Math.abs(s.x - 40) > 1e-4 || Math.abs(s.y - 10) > 1e-4 || Math.abs(s.z - 20) > 1e-4) throw new Error(`size ${JSON.stringify(s)}`);
  if (Math.abs(boxMeta.volume - 8000) > 0.05) throw new Error(`volume ${boxMeta.volume}`);
  const g = getCached(boxMeta.id).geometry; g.computeBoundingBox();
  const c = g.boundingBox.getCenter(new (await import('three')).Vector3());
  if (c.length() > 1e-6) throw new Error('not centred');
  const o = newObject('custom', { params: { asset: boxMeta.id, unit: 'mm', scale: 1 } });
  const m = massOf(o) * 1000;
  if (Math.abs(m - 3.6) > 0.01) throw new Error(`mass ${m} g`);
  return `${s.x}×${s.y}×${s.z} mm, ${boxMeta.volume.toFixed(0)} mm³, ${m.toFixed(2)} g`;
});

await test('import rejects junk, explains Thingiverse links, rewrites GitHub blobs', async () => {
  let err = '';
  try { await importMesh('notes.txt', new TextEncoder().encode('hi').buffer); } catch (e) { err = e.message; }
  if (!/Unsupported|Couldn't|triangles/.test(err)) throw new Error(`junk accepted: ${err}`);
  err = ''; try { normalizeUrl('https://www.thingiverse.com/thing:12345'); } catch (e) { err = e.message; }
  if (!/Thingiverse/.test(err)) throw new Error('no thingiverse explanation');
  eq(normalizeUrl('https://github.com/a/b/blob/main/x/y.stl'), 'https://raw.githubusercontent.com/a/b/main/x/y.stl');
  return 'ok';
});

await test('simplify caps triangle count', () => {
  // dense grid sheet: 200x200 cells = 80k triangles
  const n = 200, pos = [], idx = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pos.push(i / n, Math.sin(i / 9) * 0.05, j / n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
  const r = simplify(new Float32Array(pos), new Uint32Array(idx), 10000);
  if (r.index.length / 3 > 10000) throw new Error(`${r.index.length / 3} tris`);
  return `80000 -> ${r.index.length / 3} triangles`;
});

await test('import from URL (3MF sample from CDN)', async () => {
  const s = SAMPLES.find((x) => x.url.endsWith('.3mf'));
  const meta = await importFromUrl(s.url, { owner: 'tester' });
  if (meta.triangles < 100) throw new Error(`${meta.triangles} triangles`);
  await deleteAsset(meta.id);
  return `${meta.name}: ${meta.triangles} tris, ${meta.size.x.toFixed(0)}×${meta.size.y.toFixed(0)}×${meta.size.z.toFixed(0)} ${meta.unit}`;
});

await test('imported part: CSG cut, export/import bundle round-trip', async () => {
  const host = document.getElementById('host');
  const view = new Viewport(host, { onSelect() {}, onTransformEnd() {} });
  const a = newObject('custom', { id: 'IA', params: { asset: boxMeta.id, unit: 'mm', scale: 1 } });
  const b = newObject('cylinder', { id: 'IB', params: { r: 0.003, h: 0.02 } });
  const c = combine([a, b], 'subtract', () => 'IC');
  const g = view.add(c);
  let tris = 0; g.traverse((m) => { if (m.isMesh) tris += m.geometry.attributes.position.count / 3; });
  view.dispose();
  if (tris <= 12) throw new Error(`cut produced ${tris} tris`);
  const content = { objects: [a] };
  const bundle = await exportAssets(content);
  if (!bundle[boxMeta.id]?.positions) throw new Error('asset not bundled');
  await deleteAsset(boxMeta.id);
  if (getCached(boxMeta.id)) throw new Error('cache not cleared');
  eq(await preloadAssets(content), [boxMeta.id], 'missing after delete');
  await importAssets(bundle, 'tester');
  eq(await preloadAssets(content), [], 'restored');
  return `cut ${tris} tris; bundle ${JSON.stringify(bundle).length} bytes`;
});

await test('physics: imported part and printed gear fall and rest on the floor', async () => {
  const content = { settings: { terrain: 'flat' }, electronics: {}, objects: [
    newObject('custom', { id: 'F1', position: { x: 0, y: 0.08, z: 0 }, params: { asset: boxMeta.id, unit: 'mm', scale: 2 } }),
    newObject('gear', { id: 'F2', position: { x: 0.08, y: 0.1, z: 0 } }),
  ] };
  ensureElectronics(content);
  content.electronics.code = 'void setup(){} void loop(){}';
  const host = document.getElementById('host');
  const view = new Viewport(host, { onSelect() {}, onTransformEnd() {} });
  for (const o of content.objects) view.add(o);
  const sim = new Simulation({ content, view, world: 'earth', terrain: 'flat' });
  await sim.start();
  for (let i = 0; i < 180; i++) sim.update(1 / 60);
  const y1 = sim.parts.get('F1').group.position.y, y2 = sim.parts.get('F2').group.position.y;
  sim.dispose(); view.dispose();
  // box scaled x2 is 20 mm tall -> centre ~10 mm; gear 6 mm thick -> ~3 mm
  if (Math.abs(y1 - 0.010) > 0.003 || Math.abs(y2 - 0.003) > 0.003) throw new Error(`rest heights ${y1.toFixed(4)}, ${y2.toFixed(4)}`);
  await deleteAsset(boxMeta.id);
  return `box rests at ${(y1 * 1000).toFixed(1)} mm, gear at ${(y2 * 1000).toFixed(1)} mm`;
});

// ---------------------------------------------------------------- stepper + gripper
const { Hardware } = await import('../js/editor/electronics.js');
function stepperRig(code, pins = { IN1: 8, IN2: 9, IN3: 10, IN4: 11 }) {
  const content = { objects: [newObject('arduino', { id: 'U' }), newObject('stepper', { id: 'S' })], electronics: { controller: 'U', connections: { S: pins } } };
  ensureElectronics(content);
  let t = 0;
  const hw = new Hardware(content, {}, { serial() {}, millis: () => t });
  const sk = new Sketch(code, hw, CONTROLLERS.arduino);
  return { hw, obj: content.objects[1], run(ms) { for (const end = t + ms; t <= end && !sk.done; t += 16) sk.step(t); }, now: () => t };
}

await test('stepper: Stepper.h steps decode to shaft position, with real timing', () => {
  const r = stepperRig(`#include <Stepper.h>
Stepper m(2048, 8, 10, 9, 11);
long done1 = -1, done2 = -1;
void setup() { m.setSpeed(10); m.step(512); done1 = millis(); m.step(-1024); done2 = millis(); }
void loop() { delay(1000); }`);
  r.run(1000);
  const a = r.hw.stepperHalfSteps(r.obj); // after 1 s at 10 rpm: 2048*10/60 = 341 full steps
  if (Math.abs(a - 682) > 14) throw new Error(`after 1 s: ${a} half-steps, want ~682`);
  r.run(9000);
  const b = r.hw.stepperHalfSteps(r.obj);
  if (Math.abs(b + 1024) > 2) throw new Error(`end: ${b} half-steps, want -1024 (= +512 - 1024 full steps)`);
  return `1 s -> ${a} half-steps (rpm-limited), end ${b}`;
});

await test('stepper: hand-written half-step sequence works, wrong pin order just buzzes', () => {
  const r = stepperRig(`int P[4] = {8, 9, 10, 11};
int SEQ[32] = {1,0,0,0, 1,1,0,0, 0,1,0,0, 0,1,1,0, 0,0,1,0, 0,0,1,1, 0,0,0,1, 1,0,0,1};
void setup() { for (int i = 0; i < 4; i++) pinMode(P[i], OUTPUT); }
int k = 0;
void loop() { for (int i = 0; i < 4; i++) digitalWrite(P[i], SEQ[k * 4 + i]); k = (k + 1) % 8; delay(2); }`);
  r.run(1000);
  const raw = r.hw.stepperHalfSteps(r.obj);
  if (raw < 400) throw new Error(`hand sequence moved ${raw}`);
  const w = stepperRig(`#include <Stepper.h>
Stepper m(2048, 8, 9, 10, 11);
void setup() { m.setSpeed(10); m.step(400); }
void loop() { delay(1000); }`);
  w.run(4000);
  const wrong = w.hw.stepperHalfSteps(w.obj);
  if (Math.abs(wrong) > 4) throw new Error(`wrong order moved ${wrong}`);
  return `hand sequence ${raw} half-steps/s; wrong pin order ${wrong}`;
});

await test('Blockly: stepper + gripper blocks generate compiling code', async () => {
  const content = { objects: [newObject('arduino', { id: 'U' }), newObject('stepper', { id: 'S', name: 'Lift' }), newObject('gripper', { id: 'G', name: 'Claw' })],
    electronics: { controller: 'U', codeMode: 'blocks', connections: { S: { IN1: 8, IN2: 9, IN3: 10, IN4: 11 }, G: { SIG: 3 } },
      blocks: { blocks: { languageVersion: 0, blocks: [{ type: 'arduino_program', x: 10, y: 10, inputs: { LOOP: { block: {
        type: 'gripper_set', fields: { S: '180', C: 'G' }, next: { block: { type: 'stepper_step', fields: { C: 'S' },
          inputs: { N: { shadow: { type: 'math_number', fields: { NUM: 512 } } }, RPM: { shadow: { type: 'math_number', fields: { NUM: 12 } } } } } } } } } }] } } } };
  ensureElectronics(content);
  const host = document.createElement('div'); host.style.cssText = 'width:600px;height:400px'; document.body.append(host);
  const { mountBlocks } = await import('../js/editor/blocks.js');
  const code = await new Promise((res) => { mountBlocks(host, { content, onChange: (c) => res(c) }); });
  host.remove();
  const e = check(code);
  if (e) throw new Error(`${e.message}\n${code}`);
  for (const want of ['#include <Stepper.h>', 'Stepper stepper_S(2048, 8, 10, 9, 11);', 'servo_G.attach(3);', 'servo_G.write(180);', 'stepper_S.step(512);'])
    if (!code.includes(want)) throw new Error(`missing "${want}" in\n${code}`);
  return 'ok';
});

async function runSim(content, seconds, each) {
  ensureElectronics(content);
  content.settings ||= { terrain: 'flat' };
  const host = document.getElementById('host');
  const view = new Viewport(host, { onSelect() {}, onTransformEnd() {} });
  for (const o of content.objects) view.add(o);
  let serial = '';
  const errors = [];
  const sim = new Simulation({ content, view, world: 'earth', terrain: content.settings.terrain || 'flat', onSerial: (t) => { serial += t; }, onError: (e) => errors.push(e.message) });
  await sim.start();
  for (let i = 0; i < seconds * 60; i++) { sim.update(1 / 60); each?.(sim, i / 60); }
  const out = { sim, serial, errors };
  return { ...out, done() { sim.dispose(); view.dispose(); } };
}

await test('physics: stepper turns an arm to the commanded angle', async () => {
  const content = { objects: [
    newObject('plate', { id: 'B', position: { x: 0, y: 0.003, z: 0 }, params: { x: 0.08, y: 0.006, z: 0.08 }, fixed: true }),
    newObject('arduino', { id: 'U', position: { x: -0.02, y: 0.0068, z: 0 } }),
    newObject('stepper', { id: 'S', position: { x: 0.02, y: 0.08, z: 0 }, fixed: true }),
    newObject('box', { id: 'A', position: { x: 0.045, y: 0.088, z: 0.02 }, params: { x: 0.006, y: 0.006, z: 0.05 }, attach: { to: 'S' } }),
  ], electronics: { controller: 'U', connections: { S: { IN1: 8, IN2: 9, IN3: 10, IN4: 11 } },
    code: `#include <Stepper.h>
Stepper m(2048, 8, 10, 9, 11);
void setup() { m.setSpeed(12); m.step(512); }
void loop() { delay(1000); }` } };
  const r = await runSim(content, 4);
  const b = r.sim.bindings.find((x) => x.kind === 'stepper');
  const ang = b.angle * 180 / Math.PI;
  const armQ = r.sim.parts.get('A').group.quaternion.clone();
  r.done();
  if (r.errors.length) throw new Error(r.errors.join('; '));
  if (Math.abs(ang - 90) > 3) throw new Error(`shaft at ${ang.toFixed(1)}°, want 90°`);
  const armTurned = 2 * Math.acos(Math.min(1, Math.abs(armQ.w))) * 180 / Math.PI;
  if (Math.abs(armTurned - 90) > 4) throw new Error(`arm turned ${armTurned.toFixed(1)}°`);
  return `shaft ${ang.toFixed(1)}°, arm ${armTurned.toFixed(1)}°`;
});

await test('physics: two-stepper robot drives forward slowly and straight', async () => {
  const P = (x, y, z) => ({ x, y, z });
  const content = { objects: [
    newObject('plate', { id: 'C', position: P(0, 0.047, 0), params: { x: 0.12, y: 0.006, z: 0.14 } }),
    newObject('stepper', { id: 'SL', position: P(0.025, 0.030, 0.03) }),
    newObject('stepper', { id: 'SR', position: P(-0.025, 0.030, 0.03), rotation: P(0, 180, 0), props: { invert: true } }),
    newObject('wheel', { id: 'WL', position: P(0.0575, 0.038, 0.03), attach: { to: 'SL' } }),
    newObject('wheel', { id: 'WR', position: P(-0.0575, 0.038, 0.03), rotation: P(0, 180, 0), attach: { to: 'SR' } }),
    newObject('caster', { id: 'CS', position: P(0, 0.022, -0.05), params: { r: 0.022 } }),
    newObject('arduino', { id: 'U', position: P(0, 0.0508, -0.02) }),
  ], electronics: { controller: 'U', connections: { SL: { IN1: 2, IN2: 3, IN3: 4, IN4: 5 }, SR: { IN1: 8, IN2: 9, IN3: 10, IN4: 11 } },
    code: `#include <Stepper.h>
Stepper left(2048, 2, 4, 3, 5);
Stepper right(2048, 8, 10, 9, 11);
void setup() { left.setSpeed(30); right.setSpeed(30); }
void loop() { left.step(1); right.step(1); }` } };
  let start = null;
  const r = await runSim(content, 6, (sim, t) => { if (!start && t > 0.5) start = sim.focusPoint().clone(); });
  const end = r.sim.focusPoint().clone();
  r.done();
  if (r.errors.length) throw new Error(r.errors.join('; '));
  const dz = end.z - start.z, dx = end.x - start.x;
  // 30 rpm per call, two calls per loop -> ~15 rpm each = 1.57 rad/s * 0.033 m = 5.2 cm/s
  if (dz < 0.15 || Math.abs(dx) > 0.03) throw new Error(`moved dz=${dz.toFixed(3)} dx=${dx.toFixed(3)}`);
  return `dz=${(dz * 100).toFixed(1)} cm in 5.5 s (${(dz / 5.5 * 100).toFixed(1)} cm/s), dx=${(dx * 100).toFixed(1)} cm`;
});

function gripRig(closeIt) {
  const P = (x, y, z) => ({ x, y, z });
  // stepper on a fixed post; gripper hangs from its shaft, fingers around a block on the floor
  return { objects: [
    newObject('arduino', { id: 'U', position: P(-0.06, 0.2, 0), fixed: true }),
    newObject('stepper', { id: 'S', position: P(0, 0.08, 0), fixed: true }),
    newObject('gripper', { id: 'G', position: P(0.04, 0.02, -0.026), attach: { to: 'S' } }),
    newObject('box', { id: 'X', position: P(0.04, 0.0101, 0), params: { x: 0.02, y: 0.02, z: 0.02 }, color: '#f59e0b' }),
  ], electronics: { controller: 'U', connections: { S: { IN1: 8, IN2: 9, IN3: 10, IN4: 11 }, G: { SIG: 3 } },
    code: `#include <Servo.h>
#include <Stepper.h>
Servo claw;
Stepper lift(2048, 8, 10, 9, 11);
void setup() {
  claw.attach(3);
  claw.write(0);
  delay(300);
  ${closeIt ? 'claw.write(180);' : ''}
  delay(1200);
  lift.setSpeed(10);
  lift.step(512);
}
void loop() { delay(1000); }` } };
}
const jawGap = (sim) => {
  const g = sim.grippers[0];
  const [a, b] = g.jaws.map((j) => j.body.translation());
  return Math.abs((a.x - b.x) * g.axis.x + (a.y - b.y) * g.axis.y + (a.z - b.z) * g.axis.z) - 0.004; // along the slide axis
};

await test('gripper: fingers close on a block and stop at its width', async () => {
  let gapAt1s = null;
  const r = await runSim(gripRig(true), 1.4, (sim, t) => { if (gapAt1s == null && t >= 1.3) gapAt1s = jawGap(sim); });
  const bodies = new Set([...r.sim.parts.values()].map((p) => p.body.handle)).size;
  r.done();
  if (r.errors.length) throw new Error(r.errors.join('; '));
  if (Math.abs(gapAt1s - 0.02) > 0.002) throw new Error(`gap ${(gapAt1s * 1000).toFixed(1)} mm, want ~20 (block width)`);
  return `gap ${(gapAt1s * 1000).toFixed(1)} mm on a 20 mm block; ${bodies} part bodies`;
});

await test('gripper: holds the block while the stepper lifts it (and drops nothing when open)', async () => {
  const held = await runSim(gripRig(true), 5);
  const yHeld = held.sim.parts.get('X').group.position.y, gap = jawGap(held.sim);
  held.done();
  const open = await runSim(gripRig(false), 5);
  const yOpen = open.sim.parts.get('X').group.position.y;
  open.done();
  if (yHeld < 0.05) throw new Error(`held block only at y=${(yHeld * 1000).toFixed(0)} mm (gap ${(gap * 1000).toFixed(1)})`);
  if (yOpen > 0.015) throw new Error(`open gripper still lifted the block to ${(yOpen * 1000).toFixed(0)} mm`);
  return `gripped: block lifted to ${(yHeld * 1000).toFixed(0)} mm; open: stays at ${(yOpen * 1000).toFixed(0)} mm`;
});

await test('gripper on a servo arm: grabs and swings the block up', async () => {
  const P = (x, y, z) => ({ x, y, z });
  // servo on its side (shaft along -X), gripper hanging below the horn
  const content = { objects: [
    newObject('arduino', { id: 'U', position: P(0.1, 0.2, 0), fixed: true }),
    newObject('servo', { id: 'SV', position: P(0, 0.08, 0), rotation: P(0, 0, 90), fixed: true }),
    newObject('gripper', { id: 'G', position: P(-0.03, 0.02, -0.026), attach: { to: 'SV' } }),
    newObject('box', { id: 'X', position: P(-0.03, 0.0101, 0), params: { x: 0.02, y: 0.02, z: 0.02 } }),
  ], electronics: { controller: 'U', connections: { SV: { SIG: 5 }, G: { SIG: 3 } },
    code: `#include <Servo.h>
Servo claw, arm;
void setup() {
  arm.attach(5); arm.write(90);
  claw.attach(3); claw.write(0);
  delay(500);
  claw.write(180);
  delay(1000);
  for (int a = 90; a >= 20; a--) { arm.write(a); delay(15); }
}
void loop() { delay(1000); }` } };
  let sagMax = 0;
  const r = await runSim(content, 4, (sim, t) => {
    if (t < 0.5) { const b = sim.bindings[0]; sagMax = Math.max(sagMax, Math.abs(sim.shaftAngle(b))); }
  });
  const y = r.sim.parts.get('X').group.position.y;
  r.done();
  if (r.errors.length) throw new Error(r.errors.join('; '));
  if (sagMax > 0.06) throw new Error(`servo arm sagged ${(sagMax * 57.3).toFixed(1)}° while holding still`);
  if (y < 0.03) throw new Error(`block only at y=${(y * 1000).toFixed(0)} mm`);
  return `max sag ${(sagMax * 57.3).toFixed(1)}°, block raised to ${(y * 1000).toFixed(0)} mm`;
});

// ---------------------------------------------------------------- round 1: arrays, OLED, knob, encoder
function benchRig(objects, connections, code, sensors = {}) {
  const content = { objects: [newObject('arduino', { id: 'U' }), ...objects], electronics: { controller: 'U', connections } };
  ensureElectronics(content);
  let t = 0, serial = '';
  const hw = new Hardware(content, sensors, { serial: (s) => { serial += s; }, millis: () => t });
  const sk = new Sketch(code, hw, CONTROLLERS.arduino);
  return { hw, sk, content, get serial() { return serial; }, run(ms, each) { for (const end = t + ms; t <= end && !sk.done; t += 16) { each?.(t); sk.step(t); } } };
}

await test('interpreter: 2-D arrays (init, assign, ++, sizeof, pass to function)', () => {
  const r = benchRig([], {}, `int grid[3][4];
byte k[2][3] = {{1, 2, 3}, {4, 5, 6}};
int sumRow(int m[][3], int row) { int s = 0; for (int i = 0; i < 3; i++) s += m[row][i]; return s; }
void setup() {
  Serial.begin(9600);
  grid[1][2] = 5; grid[1][2]++; grid[2][3] += 10;
  int total = 0;
  for (int r = 0; r < 2; r++) for (int c = 0; c < 3; c++) total += k[r][c];
  Serial.println(grid[1][2]); Serial.println(grid[2][3]); Serial.println(total);
  Serial.println(sizeof(k)); Serial.println(sizeof(k[0])); Serial.println(sumRow(k, 1));
}
void loop() { delay(1000); }`);
  r.run(50);
  const lines = r.serial.trim().split('\n').map((s) => s.trim());
  if (lines.join(',') !== '6,10,21,6,3,15') throw new Error(lines.join(','));
  return lines.join(',');
});

await test('OLED: Adafruit_SSD1306 draws text and shapes, only after display()', () => {
  const objs = [newObject('oled', { id: 'D' })];
  const conns = { D: { SDA: 18, SCL: 19 } };
  const code = (show) => `#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#define W 128
Adafruit_SSD1306 display(W, 64, &Wire, -1);
void setup() {
  Serial.begin(9600);
  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) { Serial.println(F("no oled")); for (;;); }
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(0, 0);
  display.print("H");
  display.fillRect(100, 40, 10, 5, WHITE);
  display.drawCircle(64, 32, 10, WHITE);
  ${show ? 'display.display();' : ''}
  Serial.println(display.width());
}
void loop() { delay(1000); }`;
  const r = benchRig(objs, conns, code(true));
  r.run(50);
  const dev = r.hw.oleds.get('D');
  const at = (x, y) => dev.screen[y * 128 + x];
  // 'H' = columns 0x7F,0x08,0x08,0x08,0x7F: full left/right columns, crossbar on row 3
  const H = at(0, 0) && at(0, 6) && !at(0, 7) && at(4, 0) && at(2, 3) && !at(2, 2);
  const rect = at(100, 40) && at(109, 44) && !at(110, 44);
  const circle = at(74, 32) && at(64, 22) && !at(64, 32);
  if (!H || !rect || !circle) throw new Error(`H=${!!H} rect=${!!rect} circle=${!!circle}`);
  if (!r.serial.includes('128')) throw new Error(r.serial);
  const r2 = benchRig(objs, conns, code(false));
  r2.run(50);
  if (r2.hw.oleds.get('D').screen.some((v) => v)) throw new Error('drew without display()');
  const r3 = benchRig(objs, { D: { SDA: 2, SCL: 4 } }, code(true)); // miswired: begin() fails
  r3.run(50);
  if (!r3.serial.includes('no oled')) throw new Error('begin() should fail when SDA/SCL are miswired');
  return 'text, shapes, display() and miswiring behave like the real module';
});

await test('potentiometer: analogRead follows the knob, map() to a servo angle', () => {
  let knob = 25;
  const r = benchRig([newObject('potentiometer', { id: 'P' })], { P: { SIG: 14 } }, `void setup() { Serial.begin(9600); }
void loop() { Serial.println(analogRead(A0)); delay(100); }`, { potValue: () => knob });
  r.run(120); knob = 100; r.run(100);
  const v = r.serial.trim().split('\n').map(Number);
  if (v[0] !== 256 || v[v.length - 1] !== 1023) throw new Error(v.join(','));
  return `25% -> ${v[0]}, 100% -> ${v[v.length - 1]}`;
});

await test('auto-wire: encoder A channels get the interrupt pins, OLED gets I2C, knob gets analog', () => {
  const content = { objects: [newObject('arduino', { id: 'U' }), newObject('motor_enc', { id: 'M1' }), newObject('motor_enc', { id: 'M2' }),
    newObject('oled', { id: 'D' }), newObject('potentiometer', { id: 'P' })], electronics: { controller: 'U', connections: {} } };
  autoWire(content);
  const c = content.electronics.connections;
  const aPins = [c.M1.A, c.M2.A].sort().join(',');
  if (aPins !== '2,3') throw new Error(`encoder A pins ${aPins}`);
  if (c.D.SDA !== 18 || c.D.SCL !== 19) throw new Error(`OLED ${JSON.stringify(c.D)}`);
  if (c.P.SIG < 14 || c.P.SIG === 18 || c.P.SIG === 19) throw new Error(`pot on ${c.P.SIG}`);
  const v = validate(content);
  if (!v.ok) throw new Error(v.issues.map((i) => i.text).join('; '));
  return JSON.stringify(c);
});

await test('Blockly: knob, encoder and OLED blocks generate compiling code', async () => {
  const content = { objects: [newObject('arduino', { id: 'U' }), newObject('motor_enc', { id: 'M', name: 'Left' }), newObject('oled', { id: 'D' }), newObject('potentiometer', { id: 'P' })],
    electronics: { controller: 'U', codeMode: 'blocks', connections: { M: { IN1: 5, IN2: 6, A: 2, B: 4 }, D: { SDA: 18, SCL: 19 }, P: { SIG: 14 } },
      blocks: { blocks: { languageVersion: 0, blocks: [{ type: 'arduino_program', x: 10, y: 10, inputs: { LOOP: { block: {
        type: 'oled_line', fields: { L: '2' }, inputs: { V: { block: { type: 'encoder_count', fields: { C: 'M' } } } },
        next: { block: { type: 'oled_line', fields: { L: '3' }, inputs: { V: { block: { type: 'pot_value', fields: { C: 'P' } } } },
          next: { block: { type: 'encoder_reset', fields: { C: 'M' } } } } } } } } }] } } } };
  ensureElectronics(content);
  const host = document.createElement('div'); host.style.cssText = 'width:600px;height:400px'; document.body.append(host);
  const { mountBlocks } = await import('../js/editor/blocks.js');
  const code = await new Promise((res) => { mountBlocks(host, { content, onChange: (c) => res(c) }); });
  host.remove();
  const e = check(code);
  if (e) throw new Error(`${e.message}\n${code}`);
  for (const want of ['#include <Adafruit_SSD1306.h>', 'volatile long enc_M = 0;', 'attachInterrupt(digitalPinToInterrupt(2), enc_M_pulse, RISING);', 'display.print(enc_M);', 'analogRead(14)'])
    if (!code.includes(want)) throw new Error(`missing "${want}" in\n${code}`);
  // and it runs: the OLED shows the count
  const r = benchRig(content.objects.slice(1), content.electronics.connections, code, { potValue: () => 50 });
  r.run(100);
  if (r.sk.error) throw r.sk.error;
  if (!r.hw.oleds.get('D').screen.some((v) => v)) throw new Error('OLED stayed blank');
  return 'ok';
});

await test('encoder motor: interrupt counting matches the wheel, both directions', async () => {
  const mk = (fwd) => ({ objects: [
    newObject('arduino', { id: 'U', position: { x: -0.08, y: 0.2, z: 0 }, fixed: true }),
    newObject('motor_enc', { id: 'M', position: { x: 0, y: 0.1, z: 0 }, fixed: true }),
    newObject('wheel', { id: 'W', position: { x: 0.045, y: 0.1, z: 0 }, attach: { to: 'M' } }),
  ], electronics: { controller: 'U', connections: { M: { IN1: 5, IN2: 6, A: 2, B: 4 } },
    code: `volatile long count = 0;
void onPulse() { if (digitalRead(4) == HIGH) count--; else count++; }
void setup() { Serial.begin(9600); attachInterrupt(digitalPinToInterrupt(2), onPulse, RISING); analogWrite(${fwd ? 5 : 6}, 255); }
void loop() { delay(100); }` } });
  const out = [];
  for (const fwd of [true, false]) {
    let count = 0;
    const r = await runSim(mk(fwd), 1.5);
    const b = r.sim.bindings[0];
    count = r.sim.sketch.global.lookup('count').value;
    const turns = b.angle / (2 * Math.PI);
    r.done();
    if (r.errors.length) throw new Error(r.errors.join('; '));
    if (Math.abs(count - turns * 360) > 30 || Math.abs(turns) < 1) // ISRs see the shaft one 16 ms frame late throw new Error(`count ${count} vs ${(turns * 360).toFixed(1)} expected (${turns.toFixed(2)} turns)`);
    if (fwd !== count > 0) throw new Error(`direction: ${fwd ? 'forward' : 'reverse'} gave ${count}`);
    out.push(`${fwd ? 'fwd' : 'rev'} ${count} counts = ${turns.toFixed(2)} turns`);
  }
  return out.join('; ');
});

await test('attachInterrupt: Uno interrupt-number rules', () => {
  const bad = benchRig([], {}, `void f() {} void setup() { attachInterrupt(2, f, RISING); } void loop() {}`);
  try { bad.run(20); } catch {}
  if (!/only pins 2 and 3/.test(bad.sk.error?.message)) throw new Error(`expected an interrupt-number error, got ${bad.sk.error?.message}`);
  return bad.sk.error.message.slice(0, 80) + '…';
});

// ---------------------------------------------------------------- round 2: serial input, NeoPixel, MPU6050, flipper
await test('Serial input: readStringUntil, parseInt, available/read', () => {
  const r = benchRig([], {}, `void setup() { Serial.begin(9600); }
void loop() {
  if (Serial.available()) {
    String cmd = Serial.readStringUntil('\\n');
    cmd.trim();
    if (cmd.startsWith("add")) { Serial.print("sum="); Serial.println(cmd.substring(4).toInt() + 1); }
    else if (cmd == "num") { int a = Serial.parseInt(); int b = Serial.parseInt(); Serial.print("ab="); Serial.println(a * b); }
    else { Serial.print("got:"); Serial.println(cmd); }
  }
  delay(10);
}`);
  r.run(50);
  r.hw.rx = 'hello \n';
  r.run(50);
  r.hw.rx = 'add 41\n';
  r.run(50);
  r.hw.rx = 'num\n6 x 7\n';
  r.run(80);
  const s = r.serial;
  if (!s.includes('got:hello') || !s.includes('sum=42') || !s.includes('ab=42')) throw new Error(JSON.stringify(s));
  return JSON.stringify(s.trim());
});

await test('NeoPixel: setPixelColor/fill/ColorHSV/brightness reach the strip on show()', () => {
  const r = benchRig([newObject('neopixel', { id: 'N' })], { N: { DIN: 6 } }, `#include <Adafruit_NeoPixel.h>
Adafruit_NeoPixel strip(8, 6, NEO_GRB + NEO_KHZ800);
void setup() {
  strip.begin();
  strip.setPixelColor(0, 255, 0, 0);
  strip.setPixelColor(1, strip.Color(0, 0, 255));
  strip.setPixelColor(2, strip.ColorHSV(21845)); // 1/3 of the wheel = green
  strip.show();
  strip.setPixelColor(3, 255, 255, 255); // not shown yet
}
void loop() { delay(100); }`);
  r.run(50);
  const px = r.hw.pixels.get(6).map((c) => c.map(Math.round).join('/'));
  if (px[0] !== '255/0/0' || px[1] !== '0/0/255' || px[2] !== '0/255/0' || px[3] !== '0/0/0') throw new Error(px.join(' '));
  const r2 = benchRig([newObject('neopixel', { id: 'N' })], { N: { DIN: 6 } }, `#include <Adafruit_NeoPixel.h>
Adafruit_NeoPixel strip(8, 6, NEO_GRB + NEO_KHZ800);
void setup() { strip.begin(); strip.setBrightness(51); strip.fill(strip.Color(200, 100, 0), 2, 3); strip.show(); }
void loop() { delay(100); }`);
  r2.run(50);
  const q = r2.hw.pixels.get(6).map((c) => c.map(Math.round).join('/'));
  if (q[1] !== '0/0/0' || q[2] !== '40/20/0' || q[4] !== '40/20/0' || q[5] !== '0/0/0') throw new Error(q.join(' '));
  return `${px.slice(0, 4).join(' ')} | dimmed fill ${q[2]}`;
});

function imuRig(code, rotX = 0) {
  return { objects: [
    newObject('arduino', { id: 'U', position: { x: -0.08, y: 0.2, z: 0 }, fixed: true }),
    newObject('imu', { id: 'I', position: { x: 0, y: 0.05, z: 0 }, rotation: { x: rotX, y: 0, z: 0 }, fixed: true }),
  ], electronics: { controller: 'U', connections: { I: { SDA: 18, SCL: 19 } }, code } };
}
await test('MPU6050 (Adafruit library): gravity and tilt read correctly', async () => {
  const code = `#include <Adafruit_MPU6050.h>
Adafruit_MPU6050 mpu;
void setup() { Serial.begin(9600); if (!mpu.begin()) Serial.println("NOPE"); }
void loop() {
  sensors_event_t a, g, t;
  mpu.getEvent(&a, &g, &t);
  Serial.print(a.acceleration.z, 2); Serial.print(" ");
  Serial.println(atan2(a.acceleration.y, a.acceleration.z) * RAD_TO_DEG, 1);
  delay(200);
}`;
  const out = [];
  for (const rot of [0, -30]) {
    const r = await runSim(imuRig(code, rot), 1);
    const last = r.serial.trim().split('\n').pop().split(' ').map(Number);
    r.done();
    if (r.errors.length || r.serial.includes('NOPE')) throw new Error(r.errors.join(';') + r.serial);
    const [az, pitch] = last;
    const wantPitch = -rot;
    if (Math.abs(pitch - wantPitch) > 1.5 || Math.abs(az - 9.81 * Math.cos(rot * Math.PI / 180)) > 0.15) throw new Error(`rot ${rot}: az ${az}, pitch ${pitch}`);
    out.push(`tilt ${-rot}° -> az ${az}, pitch ${pitch}°`);
  }
  return out.join('; ');
});

await test('MPU6050 raw registers over Wire: WHO_AM_I, sleep until woken, 16384 LSB/g', async () => {
  const code = `#include <Wire.h>
int16_t readAz() {
  Wire.beginTransmission(0x68); Wire.write(0x3F); Wire.endTransmission(false);
  Wire.requestFrom(0x68, 2, true);
  return Wire.read() << 8 | Wire.read();
}
void setup() {
  Serial.begin(9600);
  Wire.begin();
  Wire.beginTransmission(0x68); Wire.write(0x75); Wire.endTransmission(false);
  Wire.requestFrom(0x68, 1, true);
  Serial.print("who "); Serial.println(Wire.read(), HEX);
  Serial.print("asleep "); Serial.println(readAz());
  Wire.beginTransmission(0x68); Wire.write(0x6B); Wire.write(0); Wire.endTransmission(true);
  delay(50);
  Serial.print("awake "); Serial.println(readAz());
  Wire.beginTransmission(0x29); byte err = Wire.endTransmission();
  Serial.print("nobody "); Serial.println(err);
}
void loop() { delay(1000); }`;
  const r = await runSim(imuRig(code), 0.5);
  const s = r.serial;
  r.done();
  const awake = +(/awake (-?\d+)/.exec(s)?.[1]);
  if (!/who 68/.test(s) || !/asleep 0\b/.test(s) || Math.abs(awake - 16384) > 200 || !/nobody 2/.test(s)) throw new Error(JSON.stringify(s));
  return s.trim().replace(/\n/g, ' | ');
});

await test('MPU6050 gyro: Z rate matches a spinning turntable', async () => {
  const P = (x, y, z) => ({ x, y, z });
  // DC motor standing up (shaft vertical) spinning a disc with the IMU on it
  const content = { objects: [
    newObject('arduino', { id: 'U', position: P(-0.1, 0.2, 0), fixed: true }),
    newObject('motor_dc', { id: 'M', position: P(0, 0.03, 0), rotation: P(0, 0, 90), fixed: true }),
    newObject('cylinder', { id: 'T', position: P(0, 0.06, 0), params: { r: 0.03, h: 0.004 }, attach: { to: 'M' } }),
    newObject('imu', { id: 'I', position: P(0.012, 0.0628, 0) }),
  ], electronics: { controller: 'U', connections: { M: { IN1: 5, IN2: 6 }, I: { SDA: 18, SCL: 19 } },
    code: `#include <Adafruit_MPU6050.h>
Adafruit_MPU6050 mpu;
void setup() { Serial.begin(9600); mpu.begin(); analogWrite(5, 80); }
void loop() { sensors_event_t a, g, t; mpu.getEvent(&a, &g, &t); Serial.println(g.gyro.z, 3); delay(100); }` } };
  let spin = 0;
  let same = null;
  const r = await runSim(content, 1.5, (sim) => { spin = sim.bindings[0].bodyP.angvel().y; same = sim.parts.get('I').body === sim.bindings[0].bodyP ? 'turntable' : sim.parts.get('I').body === sim.bindings[0].bodyM ? 'motor' : 'own'; });
  const gz = +r.serial.trim().split('\n').pop();
  r.done();
  if (r.errors.length) throw new Error(r.errors.join('; '));
  if (Math.abs(spin) < 1 || Math.abs(gz - spin) > 0.15 * Math.abs(spin)) throw new Error(`gyro z ${gz} vs actual ${spin.toFixed(3)} rad/s (imu body: ${same}) ${r.serial.slice(-80)}`);
  return `gyro z ${gz} rad/s, turntable ${spin.toFixed(2)} rad/s`;
});

await test('Blockly: NeoPixel and gyro blocks generate code that runs', async () => {
  const content = { objects: [newObject('arduino', { id: 'U' }), newObject('neopixel', { id: 'N', params: { count: 5 } }), newObject('imu', { id: 'I' })],
    electronics: { controller: 'U', codeMode: 'blocks', connections: { N: { DIN: 6 }, I: { SDA: 18, SCL: 19 } },
      blocks: { blocks: { languageVersion: 0, blocks: [{ type: 'arduino_program', x: 10, y: 10, inputs: { LOOP: { block: {
        type: 'pixel_fill', fields: { C: 'N' }, inputs: { R: { block: { type: 'math_number', fields: { NUM: 9 } } }, G: { block: { type: 'math_number', fields: { NUM: 0 } } }, B: { block: { type: 'math_number', fields: { NUM: 0 } } } },
        next: { block: { type: 'pixel_set', fields: { C: 'N' }, inputs: { I: { block: { type: 'math_number', fields: { NUM: 4 } } }, R: { block: { type: 'math_number', fields: { NUM: 0 } } },
          G: { block: { type: 'imu_value', fields: { W: '0' } } }, B: { block: { type: 'math_number', fields: { NUM: 7 } } } } } } } } } }] } } } };
  ensureElectronics(content);
  const host = document.createElement('div'); host.style.cssText = 'width:600px;height:400px'; document.body.append(host);
  const { mountBlocks } = await import('../js/editor/blocks.js');
  const code = await new Promise((res) => { mountBlocks(host, { content, onChange: (c) => res(c) }); });
  host.remove();
  const e = check(code);
  if (e) throw new Error(`${e.message}\n${code}`);
  for (const want of ['Adafruit_NeoPixel strip_N(5, 6, NEO_GRB + NEO_KHZ800);', 'strip_N.setPixelColor(4, 0, imuRead(0), 7);', 'float imuRead(int what)'])
    if (!code.includes(want)) throw new Error(`missing "${want}" in\n${code}`);
  const r = benchRig(content.objects.slice(1), content.electronics.connections, code, { imu: () => ({ acc: { x: 0, y: 0, z: 9.8 }, gyro: { x: 0, y: 0, z: 0 } }) });
  r.run(100);
  if (r.sk.error) throw r.sk.error;
  const px = r.hw.pixels.get(6).map((c) => c.map(Math.round).join('/'));
  if (px[0] !== '9/0/0' || px[4] !== '0/0/7') throw new Error(px.join(' '));
  return px.join(' ');
});

// ---------------------------------------------------------------- round 3: IR remote, flamethrower
await test('IR remote: IRremote new API and classic IRrecv API decode NEC presses', () => {
  const objs = [newObject('ir_receiver', { id: 'R' })];
  const r = benchRig(objs, { R: { OUT: 2 } }, `#include <IRremote.hpp>
void setup() { Serial.begin(9600); IrReceiver.begin(2, ENABLE_LED_FEEDBACK); }
void loop() {
  if (IrReceiver.decode()) {
    Serial.print(IrReceiver.decodedIRData.command, HEX);
    if (IrReceiver.decodedIRData.flags & IRDATA_FLAGS_IS_REPEAT) Serial.print("r");
    Serial.print(" ");
    IrReceiver.resume();
  }
  delay(20);
}`);
  r.run(40); r.hw.irSend(0x18); r.run(60); r.hw.irSend(0x18, true); r.run(60); r.hw.irSend(0x1C); r.run(60);
  if (r.serial.trim() !== '18 18r 1C') throw new Error(JSON.stringify(r.serial));
  const c = benchRig(objs, { R: { OUT: 2 } }, `#include <IRremote.h>
IRrecv irrecv(2);
decode_results results;
void setup() { Serial.begin(9600); irrecv.enableIRIn(); }
void loop() { if (irrecv.decode(&results)) { Serial.println(results.value, HEX); irrecv.resume(); } delay(20); }`);
  c.run(40); c.hw.irSend(0x18); c.run(60); c.hw.irSend(0x45, true); c.run(60);
  const lines = c.serial.trim().split('\n').map((s) => s.trim());
  if (lines[0] !== 'FF18E7' || lines[1] !== 'FFFFFFFF') throw new Error(lines.join(','));
  const unwired = benchRig(objs, {}, `void setup() { Serial.begin(9600); IrReceiver.begin(2); } void loop() { if (IrReceiver.decode()) { Serial.print("X"); IrReceiver.resume(); } delay(20); }`);
  unwired.run(40); unwired.hw.irSend(0x18); unwired.run(60);
  if (unwired.serial.includes('X')) throw new Error('unwired receiver got a code');
  return `new API "${r.serial.trim()}", classic ${lines.join(' ')}`;
});

await test('Blockly: remote button block', async () => {
  const content = { objects: [newObject('arduino', { id: 'U' }), newObject('ir_receiver', { id: 'R' }), newObject('led', { id: 'F' })],
    electronics: { controller: 'U', codeMode: 'blocks', connections: { R: { OUT: 2 }, F: { SIG: 7 } },
      blocks: { blocks: { languageVersion: 0, blocks: [{ type: 'arduino_program', x: 10, y: 10, inputs: { LOOP: { block: {
        type: 'controls_if', inputs: { IF0: { block: { type: 'ir_pressed', fields: { K: '0x1C' } } }, DO0: { block: { type: 'led_set', fields: { C: 'F', S: 'HIGH' } } } } } } } }] } } } };
  ensureElectronics(content);
  const host = document.createElement('div'); host.style.cssText = 'width:600px;height:400px'; document.body.append(host);
  const { mountBlocks } = await import('../js/editor/blocks.js');
  const code = await new Promise((res) => { mountBlocks(host, { content, onChange: (c) => res(c) }); });
  host.remove();
  const e = check(code);
  if (e) throw new Error(`${e.message}\n${code}`);
  const r = benchRig(content.objects.slice(1), content.electronics.connections, code);
  r.run(100);
  if (r.hw.values.get(7)) throw new Error('LED on before OK was pressed');
  r.hw.irSend(0x18); r.run(60);
  if (r.hw.values.get(7)) throw new Error('LED on after the wrong button');
  r.hw.irSend(0x1C); r.run(60);
  if (r.sk.error) throw r.sk.error;
  if (r.hw.values.get(7) !== 255) throw new Error(`OK did not light the LED\n${code}`);
  return 'OK button -> digitalWrite(7, HIGH)';
});

// ---------------------------------------------------------------- error reporting
await test('error reports: scrub emails, share tokens, codes and JWTs', async () => {
  const { redact, browserName } = await import('../js/ui/errors.js');
  const s = redact('Failed for ada@example.co.uk at /#/share/abc123XYZ?x=1 via ?token_hash=th_99&type=signup and eyJhbGciOi.eyJzdWIi.c2lnbmF0dXJl');
  if (/ada@|abc123|th_99|eyJhbG/.test(s)) throw new Error(s);
  eq(browserName('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Edg/140.0'), 'Edge 140 on Windows');
  eq(browserName('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1'), 'Safari 19 on iOS');
  return s;
});

await test('error reports: catches uncaught errors + rejections, ignores extensions, dedupes, max 5', async () => {
  const { installErrorReporting } = await import('../js/ui/errors.js');
  const win = new EventTarget();
  const got = [];
  const report = installErrorReporting(async (a) => { got.push(a); }, { win });
  const err = new TypeError('boom'); err.stack = `TypeError: boom\n    at f (${location.origin}/js/x.js:1:2)`;
  win.dispatchEvent(Object.assign(new Event('error'), { message: 'boom', error: err, filename: `${location.origin}/js/x.js` }));
  win.dispatchEvent(Object.assign(new Event('error'), { message: 'boom', error: err, filename: `${location.origin}/js/x.js` })); // duplicate
  win.dispatchEvent(Object.assign(new Event('error'), { message: 'theirs', filename: 'https://ads.example/x.js' })); // other site's script
  win.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: new Error('nope') }));
  report('ext', 'at chrome-extension://abcdef/content.js:1:1');
  report('ResizeObserver loop completed with undelivered notifications.');
  for (let i = 0; i < 10; i++) report(`flood ${i}`);
  await new Promise((r) => setTimeout(r, 10));
  eq(got.map((g) => g.p_message), ['TypeError: boom', 'Error: nope', 'flood 0', 'flood 1', 'flood 2']);
  if (!got[0].p_page || !got[0].p_browser || got[0].p_release !== 'dev') throw new Error(JSON.stringify(got[0]));
  return `${got.length} sent of 16 events`;
});

await test('dialogs: labelled, focus starts inside, Tab wraps, Escape returns focus to the opener', async () => {
  const { modal, h, pressable } = await import('../js/ui/dom.js');
  const opener = h('button', null, 'Open'); document.body.append(opener); opener.focus();
  let a, b;
  const done = modal((box, close) => { a = h('input', { 'aria-label': 'Name' }); b = h('button', { onclick: () => close('ok') }, 'OK'); box.append(h('h2', null, 'Rename'), a, b); });
  await new Promise((r) => setTimeout(r, 60));
  const dlg = document.querySelector('.modal');
  eq([dlg.getAttribute('role'), dlg.getAttribute('aria-modal'), document.getElementById(dlg.getAttribute('aria-labelledby'))?.textContent], ['dialog', 'true', 'Rename']);
  if (document.activeElement !== a) throw new Error('focus did not start in the dialog');
  b.focus(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
  if (document.activeElement !== a) throw new Error('Tab did not wrap to the first control');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const v = await done;
  if (v !== null || document.activeElement !== opener) throw new Error(`closed with ${v}, focus on ${document.activeElement?.tagName}`);
  let clicks = 0; const tile = pressable(h('div', { onclick: () => clicks++ }, 'Box'), 'Add Box'); document.body.append(tile);
  tile.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); tile.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
  opener.remove(); tile.remove();
  eq([clicks, tile.tabIndex, tile.getAttribute('role')], [2, 0, 'button']);
  return 'role=dialog, focus trapped and restored; Enter/Space press tiles';
});

await test('contrast: every text/background token pair passes AA in both themes', async () => {
  const css = await (await fetch('../css/app.css')).text();
  const block = (sel) => {
    const i = css.indexOf(sel + ' {'); if (i < 0) throw new Error(`no ${sel} block`);
    const body = css.slice(i, css.indexOf('}', i));
    return Object.fromEntries([...body.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1], m[2]]));
  };
  const dark = block(':root'), light = { ...dark, ...block(':root[data-theme="light"]') };
  const graphite = { ...dark, ...block(':root[data-workspace="graphite"]') }, black = { ...dark, ...block(':root[data-workspace="black"]') };
  const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const AA = [['ink', 'paper'], ['ink', 'paper-2'], ['muted', 'paper'], ['muted', 'paper-2'], ['tape-ink', 'tape'], ['mat-text', 'mat'], ['wire', 'paper'], ['ok', 'paper'], ['link', 'paper']];
  const failures = [];
  for (const [name, t] of [['dark', dark], ['light', light], ['graphite', graphite], ['black', black]]) {
    for (const [fg, bg] of AA) {
      if (!t[fg] || !t[bg]) { failures.push(`${name} missing --${!t[fg] ? fg : bg}`); continue; }
      const r = ratio(t[fg], t[bg]); if (r < 4.5) failures.push(`${name} ${fg}/${bg} ${r.toFixed(2)}`);
    }
    if (t.tape && t.mat && ratio(t.tape, t.mat) < 3) failures.push(`${name} tape/mat ${ratio(t.tape, t.mat).toFixed(2)}`);
    // keyboard focus ring (WCAG 2.4.11): at least 3:1 against the page
    for (const bg of ['paper', 'paper-2', 'raised']) {
      if (!t.focus) { failures.push(`${name} missing --focus`); break; }
      if (t[bg] && ratio(t.focus, t[bg]) < 3) failures.push(`${name} focus/${bg} ${ratio(t.focus, t[bg]).toFixed(2)}`);
    }
  }
  eq(failures, []);
  return '9 text pairs, tape on mat and the focus ring: light, dark, and the graphite and black workspaces';
});

await test('migrate: old weapon parts become boxes', async () => {
  const { migrateContent } = await import('../js/editor/migrate.js');
  const P = (x, y, z) => ({ x, y, z });
  const content = {
    settings: { world: 'earth', terrain: 'arena', gridVisible: true },
    objects: [
      { id: 'S', type: 'weapon_spinner', name: 'Blade', color: '#e2e8f0', position: P(0, 0.06, 0.045), rotation: P(0, 0, 0), params: { r: 0.045 }, attach: { to: 'M' } },
      { id: 'C', type: 'weapon_cannon', name: 'Cannon', color: '#64748b', position: P(0.1, 0.02, 0), rotation: P(0, 0, 0), params: {} },
      newObject('motor_bo', { id: 'M', name: 'Left motor' }),
    ],
    electronics: { controller: null, connections: { S: { SPIN: 5 }, C: { FIRE: 7 }, M: { IN1: 3, IN2: 4 } },
      blocks: { blocks: { languageVersion: 0, blocks: [{ type: 'arduino_program', inputs: { LOOP: { block: {
        type: 'weapon_spin', fields: { C: 'S' }, next: { block: { type: 'weapon_fire', fields: { C: 'C' }, next: { block: { type: 'time_wait', id: 'W' } } } } } } } }] } } },
  };
  const motor = JSON.stringify(content.objects[2]);
  const out = migrateContent(content);
  const [s, c, m] = out.objects;
  eq([s.type, s.name, s.color, s.position, s.params, 'attach' in s], ['box', 'Blade', '#e2e8f0', P(0, 0.06, 0.045), { x: 0.09, y: 0.025, z: 0.09 }, false]);
  eq(s.mass, 0.08, 'a migrated part keeps its old weight');
  eq([c.type, c.params, c.mass], ['box', { x: 0.03, y: 0.03, z: 0.075 }, 0.05]);
  const odd = migrateContent({ objects: [{ id: 'Q', type: 'no_such_part', name: 'Q', position: P(0, 0, 0), rotation: P(0, 0, 0), params: {} }] }).objects[0];
  eq([odd.type, odd.params, odd.mass ?? null], ['box', { x: 0.04, y: 0.04, z: 0.04 }, null], 'an unknown type falls back to a 4 cm box');
  eq(JSON.stringify(m), motor, 'motor untouched');
  eq(out.settings.terrain, 'flat');
  eq(Object.keys(out.electronics.connections), ['M']);
  eq(out.electronics.blocks.blocks.blocks[0].inputs.LOOP.block, { type: 'time_wait', id: 'W' }, 'weapon blocks spliced out');
  const once = JSON.stringify(out);
  eq(JSON.stringify(migrateContent(JSON.parse(once))), once, 'idempotent');
});

await test('catalog: no weapons', async () => {
  const { CATALOG, CATEGORIES } = await import('../js/editor/catalog.js');
  eq(Object.keys(CATALOG).filter((k) => k.startsWith('weapon')), []);
  eq(CATEGORIES.map((c) => c.id).includes('weapons'), false);
  eq(Object.keys(EXAMPLES), ['lineFollower', 'avoider', 'blocksDemo']);
});

await test('parts list: line follower', async () => {
  const { partsList, partsListText } = await import('../js/editor/parts-list.js');
  const list = partsList(EXAMPLES.lineFollower().content);
  eq(list.buy.map((r) => `${r.count} × ${r.label}${r.detail ? ', ' + r.detail : ''}`),
    ['2 × Gear motor', '2 × Wheel, 66 mm', '1 × Ball caster', '2 × IR line sensor', '1 × Arduino Uno', '1 × Battery pack']);
  eq(list.make, [{ name: 'Chassis', dims: '120 × 6 × 140 mm' }]);
  const text = partsListText(list);
  if (!text.startsWith('2 × Gear motor\n2 × Wheel, 66 mm\n')) throw new Error(text);
  if (!/Parts to 3D print or cut\n  Chassis, 120 × 6 × 140 mm/.test(text)) throw new Error(text);
  return text.split('\n').length + ' lines';
});

await test('parts list: empty and shapes-only robots', async () => {
  const { partsList, partsListText } = await import('../js/editor/parts-list.js');
  const empty = partsList({ objects: [] });
  eq(empty, { buy: [], make: [] });
  eq(partsListText(empty), 'Nothing to buy yet.');
  const shapes = partsList({ objects: [newObject('box', { params: { x: 0.1, y: 0.02, z: 0.05 } })] });
  eq(shapes, { buy: [], make: [{ name: 'Box', dims: '100 × 20 × 50 mm' }] });
  if (!partsListText(shapes).includes('Parts to 3D print or cut')) throw new Error(partsListText(shapes));
  const old = partsList({ objects: [{ id: 'x', type: 'weapon_cannon', name: 'Cannon', position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, params: {} }] });
  eq(old.make, [{ name: 'Cannon', dims: '30 × 30 × 75 mm' }], 'old weapon parts are listed as boxes their old size');
});

await test('steps: ticks follow the robot', async () => {
  const { stepStatus } = await import('../js/editor/steps.js');
  const empty = { objects: [] }; ensureElectronics(empty);
  eq(stepStatus(empty, { codeSource: '' }), { build: false, wire: false, code: false });
  eq(stepStatus(empty, { codeSource: SKETCHES.blank.code }).code, false, 'the blank template is not "code done"');
  const lf = () => { const c = EXAMPLES.lineFollower().content; ensureElectronics(c); return c; };
  const c = lf();
  eq(stepStatus(c, { codeSource: c.electronics.code }), { build: true, wire: true, code: true });
  const noAttach = lf(); for (const o of noAttach.objects) delete o.attach;
  eq(stepStatus(noAttach, { codeSource: noAttach.electronics.code }).build, false);
  const unwired = lf(); delete unwired.electronics.connections.lf_irl;
  if (validate(unwired).ok) throw new Error('validate should flag the unwired sensor');
  eq(stepStatus(unwired, { codeSource: unwired.electronics.code }).wire, false);
  eq(stepStatus(c, { codeSource: 'void loop( {' }).code, false);
});

await test('steps: an untouched Blocks program does not tick Code', async () => {
  const { stepStatus } = await import('../js/editor/steps.js');
  const c = EXAMPLES.lineFollower().content; ensureElectronics(c);
  // what the Blocks tab generates for its starter "program" block on a wired robot
  const starter = '// Generated from blocks. Switch to the C++ tab to edit by hand.\n\nvoid setup() {\n  Serial.begin(9600);\n  pinMode(5, OUTPUT); // Left motor IN1\n  pinMode(A0, INPUT); // Left IR\n\n}\n\nvoid loop() {\n\n}\n';
  eq(stepStatus(c, { codeSource: starter }).code, false, 'starter blocks');
  eq(stepStatus(c, { codeSource: 'void setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  // nothing yet\n}\n' }).code, false, 'comment only');
  eq(stepStatus(c, { codeSource: 'void setup() {\n  Serial.begin(9600);\n}\nvoid loop() {\n  digitalWrite(13, HIGH);\n}\n' }).code, true, 'one real line');
  eq(stepStatus(c, { codeSource: 'void setup() {\n  Serial.begin(9600);\n  Serial.println("hi");\n}\nvoid loop() {}\n' }).code, true, 'setup does something');
});

await test('popup menu: keyboard opens into it, arrows move, Escape returns focus', async () => {
  const { popupMenu } = await import('../js/ui/dom.js');
  const anchor = document.createElement('button'); anchor.textContent = 'Open'; document.body.append(anchor); anchor.focus();
  let picked = '';
  popupMenu(anchor, [{ label: 'One', onClick: () => { picked = 'one'; } }, 'sep', { label: 'Two', onClick: () => { picked = 'two'; } }]);
  await new Promise((r) => setTimeout(r, 20));
  const menu = document.querySelector('.menu');
  eq([menu?.getAttribute('role'), [...menu.querySelectorAll('button')].map((b) => b.getAttribute('role')), anchor.getAttribute('aria-expanded')], ['menu', ['menuitem', 'menuitem'], 'true']);
  if (document.activeElement?.textContent !== 'One') throw new Error(`focus on open: ${document.activeElement?.outerHTML.slice(0, 60)}`);
  const key = (k) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  key('ArrowDown'); eq(document.activeElement.textContent, 'Two', 'ArrowDown');
  key('ArrowDown'); eq(document.activeElement.textContent, 'One', 'ArrowDown wraps');
  key('Escape');
  if (document.querySelector('.menu')) throw new Error('Escape left the menu open');
  if (document.activeElement !== anchor) throw new Error('Escape did not return focus to the button');
  eq(anchor.getAttribute('aria-expanded'), 'false');
  popupMenu(anchor, [{ label: 'One', onClick: () => { picked = 'one'; } }]);
  await new Promise((r) => setTimeout(r, 20));
  document.activeElement.click();
  eq([picked, !!document.querySelector('.menu'), document.activeElement === anchor], ['one', false, true], 'click picks, closes, refocuses');
  anchor.remove();
});

await test('modal: opening focus skips hidden fields', async () => {
  const { modal, h } = await import('../js/ui/dom.js');
  let close;
  const p = modal((box, c) => { close = c; box.append(h('h2', null, 'Parts'), h('textarea', { hidden: true }), h('div', { class: 'foot' }, h('button', { class: 'btn' }, 'Copy list'), h('button', { class: 'btn primary' }, 'Done'))); });
  await new Promise((r) => setTimeout(r, 80));
  const f = document.activeElement;
  close(null); await p;
  eq(f?.textContent, 'Done', 'focused element');
});

await test('icons: every catalog icon exists', async () => {
  const { icon } = await import('../js/ui/icons.js');
  const { CATALOG } = await import('../js/editor/catalog.js');
  const bad = Object.values(CATALOG).filter((d) => { try { return !(icon(d.icon) instanceof SVGElement); } catch { return true; } }).map((d) => `${d.type}:${d.icon}`);
  eq(bad, []);
  let threw = false; try { icon('no-such-icon'); } catch { threw = true; }
  if (!threw) throw new Error('unknown icon name did not throw');
  const s = icon('wheel'), l = icon('trash', { label: 'Delete' });
  eq([s.getAttribute('aria-hidden'), l.getAttribute('role'), l.getAttribute('aria-label'), s.getAttribute('viewBox')], ['true', 'img', 'Delete', '0 0 20 20']);
  return `${Object.keys(CATALOG).length} parts drawn`;
});

await test('ui: no emoji or decorative symbols in UI source', async () => {
  const files = ['pages/landing.js', 'pages/auth.js', 'pages/dashboard.js', 'pages/editor-page.js', 'pages/share.js', 'pages/tutorials.js', 'pages/legal.js', 'pages/account.js', 'pages/moderation.js',
    'ui/chrome.js', 'ui/dom.js', 'ui/theme.js', 'ui/tour.js', 'ui/report.js', 'ui/errors.js', 'editor/editor.js', 'editor/catalog.js', 'editor/blocks.js', 'editor/parts-search.js',
    'editor/code-editor.js', 'editor/electronics.js', 'editor/importer.js', 'editor/parts-list.js', 'editor/steps.js', 'editor/migrate.js', 'editor/sketches.js'];
  const ALLOWED = new Set([...'−≥≤≈×©™…—–·’“”‘']);
  const BAD = /[\p{Extended_Pictographic}⁕-⁞℀-⯿]/gu;
  const found = [];
  for (const f of files) {
    const src = (await (await fetch(`../js/${f}`)).text()).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
    for (const m of src.matchAll(BAD)) if (!ALLOWED.has(m[0])) found.push(`${f} ${m[0]}`);
  }
  eq([...new Set(found)], []);
  return `${files.length} files clean`;
});

await test('webgl: closing a 3D view, or probing for WebGL, frees its context', async () => {
  // browsers keep ~16 live WebGL contexts and silently kill the oldest past that
  const host = document.createElement('div'); host.style.cssText = 'width:200px;height:150px'; document.body.append(host);
  const view = new Viewport(host, { onSelect() {}, onTransformEnd() {} });
  const gl = view.renderer.getContext();
  view.dispose(); host.remove();
  eq(gl.isContextLost(), true, 'viewport context after dispose');
  const { webglWorks } = await import('../js/pages/hero-sim.js');
  const made = [];
  const real = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (...a) { const c = real.apply(this, a); if (c && /webgl/.test(a[0])) made.push(c); return c; };
  try { eq(webglWorks(), true); } finally { HTMLCanvasElement.prototype.getContext = real; }
  eq(made.map((c) => c.isContextLost()), made.map(() => true), 'probe contexts');
});

await test('editor workspace colours: dark graphite by default, remembered, site theme restored on leaving', async () => {
  const ws = await import('../js/ui/workspace.js');
  const root = document.documentElement, before = root.getAttribute('data-theme');
  const saved = localStorage.getItem('sprocket.workspace');
  try {
    localStorage.removeItem('sprocket.workspace');
    root.setAttribute('data-theme', 'light'); // site is light
    eq(ws.getWorkspace(), 'graphite');
    let events = 0; const on = () => events++; window.addEventListener('themechange', on);
    const leave = ws.enterWorkspace();
    eq([root.dataset.workspace, root.getAttribute('data-theme')], ['graphite', 'dark'], 'editor defaults to dark graphite');
    const sheet = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '../css/app.css' });
    await new Promise((r) => { sheet.onload = sheet.onerror = r; document.head.append(sheet); });
    const bg = getComputedStyle(root).getPropertyValue('--scene-bg').trim();
    sheet.remove();
    eq(bg, '#1c1e21', 'graphite 3D background');
    ws.setWorkspace('light');
    eq([root.dataset.workspace, root.getAttribute('data-theme'), localStorage.getItem('sprocket.workspace')], ['light', 'light', 'light']);
    ws.setWorkspace('black');
    eq(root.getAttribute('data-theme'), 'dark');
    leave();
    window.removeEventListener('themechange', on);
    eq([root.hasAttribute('data-workspace'), root.getAttribute('data-theme')], [false, 'light'], 'site theme back after leaving');
    if (events < 3) throw new Error(`3D views and Blockly not told to recolour (${events} themechange events)`);
    eq(Object.keys(ws.WORKSPACES), ['graphite', 'black', 'light', 'green']);
    eq(ws.getWorkspace(), 'black', 'choice remembered');
  } finally {
    if (saved == null) localStorage.removeItem('sprocket.workspace'); else localStorage.setItem('sprocket.workspace', saved);
    root.removeAttribute('data-workspace'); if (before) root.setAttribute('data-theme', before);
  }
});

await test('home page asks for 3 community robots, not the whole list', async () => {
  const src = await (await fetch('../js/pages/landing.js')).text();
  if (!/listCommunity\(\{ limit: 3 \}\)/.test(src)) throw new Error('landing.js does not pass { limit: 3 }');
  const local = await import('../js/data/projects-local.js');
  const n = local.listCommunity().length;
  if (n > 1) eq(local.listCommunity({ limit: 1 }).length, 1, 'local backend honours limit');
});

await test('account button: first name and initial from any name', async () => {
  const { firstName, initialOf } = await import('../js/ui/chrome.js');
  eq([firstName(' Ada Lovelace'), firstName(''), firstName(undefined), firstName('Bo')], ['Ada', 'maker', 'maker', 'Bo']);
  eq([initialOf(' ada'), initialOf(''), initialOf('🤖 Robo'), initialOf('élodie')], ['A', 'M', '🤖', 'É']);
});

// ---------------------------------------------------------------- parts library
{
  const THREE = await import('three');
  const { CATALOG, massOf, newObject, buildObject, applyChoice } = await import('../js/editor/catalog.js');
  const { LIBRARY_GROUPS, LIBRARY_FILES, worksInTest } = await import('../js/editor/library/index.js');
  const { MATERIALS } = await import('../js/editor/library/materials.js');
  const { icon } = await import('../js/ui/icons.js');
  const PL = await import('../js/editor/parts-list.js');
  const { COVERAGE } = await import('./library-coverage.js');
  const sizeOf = (o) => new THREE.Box3().setFromObject(buildObject(o, null)).getSize(new THREE.Vector3());
  const lib = Object.values(CATALOG).filter((d) => d.library);
  const choice = (d, key) => (d.paramSchema || []).find((r) => r[0] === key && r[2] === 'choice');
  const pick = (o, key, value) => { applyChoice(o, key, value); return o; };

  await test('library: every part builds with a finite size, mass > 0, known icon and group', () => {
    if (lib.length < 90) throw new Error(`only ${lib.length} library parts`);
    const groups = new Set(LIBRARY_GROUPS.map((g) => g.id)), bad = [];
    for (const d of lib) {
      try {
        const s = sizeOf(newObject(d.type));
        if (![s.x, s.y, s.z].every((v) => Number.isFinite(v) && v > 0)) bad.push(`${d.type}: size`);
        if (!(massOf(newObject(d.type)) > 0)) bad.push(`${d.type}: mass`);
        icon(d.icon);
        if (!groups.has(d.group)) bad.push(`${d.type}: group ${d.group}`);
        if (!d.specs(newObject(d.type).params).length) bad.push(`${d.type}: no specs`);
      } catch (e) { bad.push(`${d.type}: ${e.message}`); }
    }
    if (bad.length) throw new Error(bad.slice(0, 8).join('; '));
    return `${lib.length} parts`;
  });
  await test('library: a choice never overwrites its own value, and every default is one of its options', () => {
    const bad = [];
    for (const d of lib) {
      const p = newObject(d.type).params;
      for (const [key, , kind, list] of d.paramSchema || []) {
        if (kind !== 'choice') continue;
        for (const [v, , patch] of list) if (patch && key in patch && String(patch[key]) !== String(v)) bad.push(`${d.type}.${key}=${v} patches ${key}=${patch[key]}`);
        if (!list.some(([v]) => String(v) === String(p[key]))) bad.push(`${d.type}.${key} default ${p[key]} not an option`);
      }
    }
    if (bad.length) throw new Error(bad.join('; '));
  });
  await test('library: a saved robot with unknown or missing choices still builds, lists and weighs', async () => {
    const { migrateContent } = await import('../js/editor/migrate.js');
    const { toolsFor, partsList } = await import('../js/editor/parts-list.js');
    const objs = [['cap_screw', { size: 'M99' }], ['hex_nut', { size: undefined }], ['spur_gear', { teeth: 999 }], ['extrusion', { length: 'abc' }], ['ball_bearing', { seal: 'gold' }]]
      .map(([t, bad], i) => { const o = newObject(t); o.id = `x${i}`; o.params = { ...o.params, ...bad }; if (bad.size === undefined && 'size' in bad) delete o.params.size; return o; });
    const content = migrateContent({ objects: objs, electronics: { connections: {} } });
    const bad = [];
    for (const o of content.objects) {
      try {
        if (o.type !== objs.find((x) => x.id === o.id).type) { bad.push(`${o.id} was replaced`); continue; }
        buildObject(o);
        CATALOG[o.type].specs(o.params);
        if (!Number.isFinite(massOf(o))) bad.push(`${o.type} mass`);
      } catch (e) { bad.push(`${o.type}: ${e.message}`); }
    }
    try { toolsFor(content); partsList(content); } catch (e) { bad.push(`parts list: ${e.message}`); }
    if (content.objects[0].params.size !== 'M3') bad.push(`cap_screw size ${content.objects[0].params.size}`);
    if (bad.length) throw new Error(bad.join('; '));
  });
  await test('library: weight is finite even for unmigrated junk params', () => {
    const o = newObject('extrusion'); o.params = { ...o.params, length: 'abc' };
    const m = massOf(o);
    if (!(Number.isFinite(m) && m > 0)) throw new Error(`mass ${m}`);
  });
  await test('library: every boat hull size weighs under 2 kg', () => {
    const d = CATALOG.hull, out = [];
    for (const [v] of d.paramSchema.find((r) => r[0] === 'size')[3]) { const m = massOf(pick(newObject('hull'), 'size', v)); if (!(m < 2)) out.push(`${v}: ${m.toFixed(1)} kg`); }
    if (out.length) throw new Error(out.join(', '));
  });
  // ---- Stage 4: simulated parts, pins only
  const V = (x, y, z) => ({ x, y, z });
  const rig = (objs, conns, loop, setup = '') => ({ objects: [newObject('arduino', { id: 'U', position: V(0.3, 0.01, 0.3), fixed: true }), ...objs],
    electronics: { controller: 'U', connections: conns, code: `void setup() { Serial.begin(9600); ${setup} }\nvoid loop() { ${loop} delay(50); }` } });
  const lastLine = (s) => s.trim().split('\n').pop().trim();
  await test('library sims: limit switch reads LOW when a part presses it', async () => {
    const out = [];
    for (const z of [0.015, 0.06]) {
      const r = await runSim(rig([newObject('limit_switch', { id: 'L', position: V(0, 0.05, 0), fixed: true }), newObject('box', { id: 'B', position: V(0, 0.05, z), params: { x: 0.01, y: 0.01, z: 0.01 }, fixed: true })],
        { L: { SIG: 4 } }, 'Serial.println(digitalRead(4));'), 0.5);
      out.push(lastLine(r.serial)); r.done();
    }
    if (out.join(',') !== '0,1') throw new Error(`pressed/free read ${out}`);
    return 'pressed 0, free 1';
  });
  await test('library sims: reed switch and Hall sensor close near a magnet', async () => {
    const out = [];
    for (const z of [0.02, 0.12]) {
      const r = await runSim(rig([newObject('reed_switch', { id: 'R', position: V(0, 0.05, 0), fixed: true }), newObject('hall_sensor', { id: 'H', position: V(0.05, 0.05, 0), fixed: true }),
        newObject('magnet', { id: 'M', position: V(0.025, 0.05, z), fixed: true })], { R: { SIG: 4 }, H: { SIG: 5 } }, 'Serial.print(digitalRead(4)); Serial.println(digitalRead(5));'), 0.5);
      out.push(lastLine(r.serial)); r.done();
    }
    if (out.join(',') !== '00,11') throw new Error(`near/far read ${out}`);
    return 'near 00, far 11';
  });
  await test('library sims: line array reports the line under eyes 2-3', async () => {
    const c = rig([newObject('line_array', { id: 'A', position: V(0.007, 0.02, 0), fixed: true })], { A: { S1: 4, S2: 5, S3: 6, S4: 7, S5: 8 } },
      'for (int i = 4; i <= 8; i++) Serial.print(digitalRead(i)); Serial.println();');
    c.settings = { terrain: 'line' };
    const r = await runSim(c, 0.5); const v = lastLine(r.serial); r.done();
    if (v !== "01100") throw new Error(`eyes read ${v}`);
    return v;
  });
  await test('library sims: break-beam goes LOW when something is in the beam', async () => {
    const out = [];
    for (const blocked of [true, false]) {
      const objs = [newObject('break_beam', { id: 'K', position: V(0, 0.05, 0), fixed: true })];
      if (blocked) objs.push(newObject('box', { id: 'B', position: V(0, 0.05, 0.1), params: { x: 0.02, y: 0.02, z: 0.02 }, fixed: true }));
      const r = await runSim(rig(objs, { K: { OUT: 4 } }, 'Serial.println(digitalRead(4));'), 0.5);
      out.push(lastLine(r.serial)); r.done();
    }
    if (out.join(',') !== '0,1') throw new Error(`blocked/clear ${out}`);
    return 'blocked 0, clear 1';
  });
  await test('library sims: tilt switch opens when tipped over (closed when upright, like the SW-520D)', async () => {
    const out = [];
    for (const deg of [60, 0]) {
      const r = await runSim(rig([newObject('tilt_switch', { id: 'T', position: V(0, 0.05, 0), rotation: V(0, 0, deg), fixed: true })], { T: { SIG: 4 } }, 'Serial.println(digitalRead(4));'), 0.5);
      out.push(lastLine(r.serial)); r.done();
    }
    if (out.join(',') !== '1,0') throw new Error(`tipped/level ${out}`);
    return 'tipped 1 (open), upright 0 (closed)';
  });
  await test('library sims: toggle switch, FSR and light sensor follow the Test panel', async () => {
    const r = await runSim(rig([newObject('toggle_switch', { id: 'S', position: V(0, 0.01, 0) }), newObject('fsr', { id: 'F', position: V(0.05, 0.01, 0) }), newObject('ldr', { id: 'L', position: V(-0.05, 0.01, 0) })],
      { S: { SIG: 4 }, F: { SIG: 14 }, L: { SIG: 15 } }, 'Serial.print(digitalRead(4)); Serial.print(" "); Serial.print(analogRead(A0)); Serial.print(" "); Serial.println(analogRead(A1));'), 0.3,
    (sim, t) => { if (t > 0.1) { sim.toggles.set('S', true); sim.potValues.set('F', 50); sim.potValues.set('L', 25); } });
    const v = lastLine(r.serial); const live = r.sim.pinStates().find((x) => x.label.includes('.SIG') && x.name === 'D4')?.value; r.done();
    if (live !== 'HIGH') throw new Error(`Live pins show the switch as ${live}`);
    const [s, f, l] = v.split(' ').map(Number);
    if (s !== 1 || Math.abs(f - 512) > 2 || Math.abs(l - 256) > 2) throw new Error(`read ${v}`);
    return v;
  });
  await test('library sims: FSR reads the weight of what presses on it', async () => {
    const out = [];
    for (const kg of [0, 0.5]) {
      const objs = [newObject('plate', { id: 'T', position: V(0, 0.003, 0), params: { x: 0.06, y: 0.006, z: 0.06 }, fixed: true }),
        newObject('fsr', { id: 'F', position: V(0, 0.0063, 0), fixed: true })];
      if (kg) objs.push(newObject('box', { id: 'B', position: V(0, 0.03, 0), params: { x: 0.012, y: 0.012, z: 0.012 }, mass: kg })); // dropped on: touching parts would be glued together
      const r = await runSim(rig(objs, { F: { SIG: 14 } }, 'Serial.println(analogRead(A0));'), 1);
      out.push(+lastLine(r.serial)); r.done();
    }
    if (out[0] !== 0 || out[1] < 300 || out[1] > 1000) throw new Error(`empty ${out[0]}, 0.5 kg ${out[1]}`);
    return `empty 0, 0.5 kg ${out[1]}`;
  });
  await test('library sims: light sensor reads darker in the shade', async () => {
    const out = [];
    for (const shade of [false, true]) {
      const objs = [newObject('ldr', { id: 'L', position: V(0, 0.01, 0), fixed: true })];
      if (shade) objs.push(newObject('plate', { id: 'S', position: V(0, 0.08, 0), params: { x: 0.1, y: 0.004, z: 0.1 }, fixed: true }));
      const r = await runSim(rig(objs, { L: { SIG: 14 } }, 'Serial.println(analogRead(A0));'), 0.3);
      out.push(+lastLine(r.serial)); r.done();
    }
    if (!(out[0] > 500 && out[1] < out[0] / 3)) throw new Error(`open ${out[0]}, shaded ${out[1]}`);
    return `open ${out[0]}, shaded ${out[1]}`;
  });
  await test('library sims: joystick analogRead follows the Test stick', async () => {
    const r = await runSim(rig([newObject('joystick', { id: 'J', position: V(0, 0.01, 0) })], { J: { VRX: 14, VRY: 15, SW: 4 } },
      'Serial.print(analogRead(A0)); Serial.print(" "); Serial.print(analogRead(A1)); Serial.print(" "); Serial.println(digitalRead(4));'), 0.3,
    (sim, t) => { if (t > 0.1) { sim.sticks.set('J', { x: 1, y: -1 }); sim.pressed.add('J'); } });
    const v = lastLine(r.serial); r.done();
    if (v !== '1023 0 0') throw new Error(`read ${v}`);
    return v;
  });
  await test('library sims: rotary encoder counts Test-panel clicks', async () => {
    const c = rig([newObject('rotary_encoder', { id: 'E', position: V(0, 0.01, 0) })], { E: { CLK: 2, DT: 3, SW: 4 } }, '');
    c.electronics.code = `int n = 0, last = HIGH;
void setup() { Serial.begin(9600); }
void loop() { int a = digitalRead(2); if (a != last && a == LOW) { if (digitalRead(3) != a) n++; else n--; } last = a; Serial.println(n); delay(5); }`;
    const r = await runSim(c, 1.2,
    (sim, t) => { const k = Math.min(3, Math.floor(t / 0.2)); sim.knobs.set('E', k); });
    const v = lastLine(r.serial); r.done();
    if (v !== "3") throw new Error(`count ${v}`);
    return 'three clicks clockwise -> 3';
  });
  await test('library sims: relay, solenoid, vibration motor and RGB LED respond to their pins', async () => {
    const r = await runSim(rig([newObject('relay', { id: 'R', position: V(0, 0.01, 0) }), newObject('solenoid', { id: 'S', position: V(0.06, 0.03, 0), fixed: true }),
      newObject('vibration_motor', { id: 'M', position: V(-0.06, 0.01, 0) }), newObject('rgb_led', { id: 'C', position: V(0, 0.01, 0.06) })],
      { R: { IN: 4 }, S: { SIG: 5 }, M: { SIG: 6 }, C: { R: 9, G: 10, B: 11 } }, '',
      'digitalWrite(4, HIGH); digitalWrite(5, HIGH); analogWrite(6, 255); analogWrite(9, 255); analogWrite(10, 0); analogWrite(11, 255);'), 0.5);
    const st = r.sim.outputState;
    r.done();
    const bad = [];
    if (!st?.R?.on) bad.push('relay off');
    if (!(st?.S?.extended > 0.5)) bad.push('solenoid not extended');
    if (!(st?.M?.shake > 0)) bad.push('vibration motor still');
    const col = st?.C?.rgb || [];
    if (!(col[0] > 0.9 && col[1] < 0.1 && col[2] > 0.9)) bad.push(`rgb ${col}`);
    if (bad.length) throw new Error(bad.join('; '));
    return 'relay on, solenoid out, motor buzzing, LED magenta';
  });
  await test('Blockly: Stage 4 blocks (triggered, reading, line eye, power, RGB) generate compiling code', async () => {
    const num = (n) => ({ shadow: { type: 'math_number', fields: { NUM: n } } });
    const content = { objects: [newObject('arduino', { id: 'U' }), newObject('limit_switch', { id: 'L', name: 'End' }), newObject('joystick', { id: 'J', name: 'Stick' }),
      newObject('line_array', { id: 'A', name: 'Eyes' }), newObject('relay', { id: 'R', name: 'Pump' }), newObject('rgb_led', { id: 'C', name: 'Glow' })],
    electronics: { controller: 'U', codeMode: 'blocks', connections: { L: { SIG: 4 }, J: { VRX: 14, VRY: 15, SW: 7 }, A: { S1: 8, S2: 12, S3: 13, S4: 2, S5: 3 }, R: { IN: 5 }, C: { R: 9, G: 10, B: 11 } },
      blocks: { blocks: { languageVersion: 0, blocks: [{ type: 'arduino_program', x: 10, y: 10, inputs: { LOOP: { block: {
        type: 'controls_if', inputs: { IF0: { block: { type: 'part_triggered', fields: { C: 'L' } } }, DO0: { block: { type: 'part_power', fields: { C: 'R', S: 'HIGH' } } } },
        next: { block: { type: 'rgb_set', fields: { C: 'C' }, inputs: { R: num(255), G: num(0), B: num(255) },
          next: { block: { type: 'serial_print', inputs: { V: { block: { type: 'part_reading', fields: { C: 'J|VRY' } } } },
            next: { block: { type: 'controls_if', inputs: { IF0: { block: { type: 'line_eye', fields: { E: 'S3', C: 'A' } } }, DO0: { block: { type: 'part_power', fields: { C: 'R', S: 'LOW' } } } } } } } } } } } } } }] } } } };
    ensureElectronics(content);
    const host = document.createElement('div'); host.style.cssText = 'width:600px;height:400px'; document.body.append(host);
    const { mountBlocks } = await import('../js/editor/blocks.js');
    const code = await new Promise((res) => { mountBlocks(host, { content, onChange: (c) => res(c) }); });
    host.remove();
    const e = check(code);
    if (e) throw new Error(`${e.message}\n${code}`);
    for (const want of ['pinMode(4, INPUT_PULLUP);', 'if ((digitalRead(4) == LOW)) {', 'digitalWrite(5, HIGH);', 'analogWrite(9, 255);', 'analogWrite(10, 0);', 'Serial.println(analogRead(15));', 'if ((digitalRead(13) == HIGH)) {', 'pinMode(7, INPUT_PULLUP);'])
      if (!code.includes(want)) throw new Error(`missing "${want}" in\n${code}`);
    return 'ok';
  });
  await test('library sims: the inputs example mixes the joystick colour and clicks the relay at the limit', async () => {
    const c = rig([newObject('joystick', { id: 'J', position: V(0, 0.01, 0) }), newObject('rgb_led', { id: 'C', position: V(0.05, 0.01, 0) }), newObject('relay', { id: 'R', position: V(-0.05, 0.01, 0) }),
      newObject('limit_switch', { id: 'L', position: V(0, 0.05, 0.1), fixed: true }), newObject('box', { id: 'B', position: V(0, 0.05, 0.115), params: { x: 0.01, y: 0.01, z: 0.01 }, fixed: true })],
    { J: { VRX: 14, VRY: 15, SW: 7 }, C: { R: 9, G: 10, B: 11 }, L: { SIG: 4 }, R: { IN: 5 } }, '');
    c.electronics.code = SKETCHES.inputs.code;
    const r = await runSim(c, 0.6, (sim) => sim.sticks.set('J', { x: 1, y: -1 }));
    const st = r.sim.outputState; r.done();
    const col = st.C?.rgb || [];
    if (!(col[0] > 0.95 && col[1] < 0.05 && col[2] < 0.05) || !st.R?.on) throw new Error(`rgb ${col} relay ${st.R?.on} ${r.serial.slice(-60).replace(/"/g, '')}`);
    return 'stick right+down = red, limit pressed = relay on';
  });
  // ---- Stage 5: motion parts
  // Four gear motors, one per corner, each with a library wheel; right-side motors face the other way (and are inverted).
  const fourWheeler = (wheel, hands = {}) => {
    const objs = [newObject('plate', { id: 'C', position: V(0, 0.044, 0), params: { x: 0.12, y: 0.006, z: 0.16 } }),
      newObject('arduino', { id: 'U', position: V(0, 0.0478, -0.02) })];
    const conns = {};
    const pins = { FL: [2, 3], FR: [4, 5], RL: [6, 7], RR: [8, 12] };
    for (const [k, x, z] of [['FL', 1, 1], ['FR', -1, 1], ['RL', 1, -1], ['RR', -1, -1]]) {
      objs.push(newObject('motor_bo', { id: `M${k}`, position: V(0.025 * x, 0.03, 0.055 * z), rotation: V(0, x > 0 ? 0 : 180, 0), props: { invert: x < 0 } }));
      const w = newObject(wheel, { id: `W${k}`, position: V((0.025 + 0.042 + 0.021) * x, 0.03, 0.055 * z), rotation: V(0, x > 0 ? 0 : 180, 0), attach: { to: `M${k}` } });
      Object.assign(w.params, CATALOG[wheel].params, { d: 60 }, hands[k] ? { hand: hands[k] } : {});
      objs.push(w);
      conns[`M${k}`] = { IN1: pins[k][0], IN2: pins[k][1] };
    }
    return { objects: objs, electronics: { controller: 'U', connections: conns, code: '' } };
  };
  const drive = (dirs) => `void setup() {\n${Object.entries(dirs).map(([k, s]) => {
    const p = { FL: [2, 3], FR: [4, 5], RL: [6, 7], RR: [8, 12] }[k];
    return `  digitalWrite(${p[0]}, ${s > 0 ? 'HIGH' : 'LOW'}); digitalWrite(${p[1]}, ${s < 0 ? 'HIGH' : 'LOW'});`;
  }).join('\n')}\n}\nvoid loop() { delay(100); }`;
  const travel = async (content, seconds, each) => {
    const r = await runSim(content, 0.4);
    const p0 = r.sim.parts.get('C').group.getWorldPosition(new THREE.Vector3());
    for (let i = 0; i < seconds * 60; i++) { r.sim.update(1 / 60); each?.(r.sim, i / 60); }
    const p1 = r.sim.parts.get('C').group.getWorldPosition(new THREE.Vector3());
    const out = { dx: p1.x - p0.x, dz: p1.z - p0.z, errors: r.errors, sim: r.sim };
    r.done();
    return out;
  };
  await test('library sims: mecanum robot strafes sideways', async () => {
    const c = fourWheeler('mecanum_wheel', { FL: 'left', RR: 'left', FR: 'right', RL: 'right' });
    c.electronics.code = drive({ FL: 1, FR: -1, RL: -1, RR: 1 });
    const s = await travel(c, 2);
    const f = fourWheeler('mecanum_wheel', { FL: 'left', RR: 'left', FR: 'right', RL: 'right' });
    f.electronics.code = drive({ FL: 1, FR: 1, RL: 1, RR: 1 });
    const g = await travel(f, 2);
    if (s.errors.length) throw new Error(s.errors.join('; '));
    if (!(Math.abs(s.dx) > 0.2 && Math.abs(s.dz) < Math.abs(s.dx) * 0.3)) throw new Error(`strafe dx ${s.dx.toFixed(3)} dz ${s.dz.toFixed(3)}`);
    if (!(g.dz > 0.2 && Math.abs(g.dx) < g.dz * 0.3)) throw new Error(`forward dx ${g.dx.toFixed(3)} dz ${g.dz.toFixed(3)}`);
    return `strafe ${s.dx.toFixed(2)} m sideways (dz ${s.dz.toFixed(2)}); forward ${g.dz.toFixed(2)} m`;
  });
  await test('library sims: omni wheel rolls freely sideways', async () => {
    const push = (sim, t) => { if (t < 1 / 60) for (const h of sim.robotBodies) sim.world.getRigidBody(h).setLinvel({ x: 0.5, y: 0, z: 0 }, true); };
    const c = fourWheeler('omni_wheel'); c.electronics.code = 'void setup() {} void loop() { delay(100); }';
    const omni = await travel(c, 0.8, push);
    const n = fourWheeler('solid_wheel'); n.electronics.code = c.electronics.code;
    const plain = await travel(n, 0.8, push);
    if (!(omni.dx > 0.15 && plain.dx < 0.06)) throw new Error(`pushed sideways: omni ${omni.dx.toFixed(3)} m, plain wheels ${plain.dx.toFixed(3)} m`);
    return `omni coasts ${omni.dx.toFixed(2)} m, plain wheels ${plain.dx.toFixed(3)} m`;
  });
  await test('library sims: A4988 STEP pulses turn NEMA 17 by 1.8° each', async () => {
    const c = rig([newObject('nema17', { id: 'N', position: V(0, 0.1, 0), fixed: true }), newObject('a4988', { id: 'D', position: V(0.1, 0.01, 0), props: { motor: 'N' } }),
      newObject('box', { id: 'A', position: V(0.045, 0.1, 0.02), params: { x: 0.006, y: 0.006, z: 0.05 }, attach: { to: 'N' } })],
    { D: { STEP: 3, DIR: 4, EN: 8 } }, '');
    c.electronics.code = `void setup() { pinMode(3, OUTPUT); pinMode(4, OUTPUT); pinMode(8, OUTPUT); digitalWrite(8, LOW); digitalWrite(4, HIGH);
  for (int i = 0; i < 50; i++) { digitalWrite(3, HIGH); delayMicroseconds(500); digitalWrite(3, LOW); delay(5); } }
void loop() { delay(100); }`;
    const r = await runSim(c, 2);
    const b = r.sim.bindings.find((x) => x.motorObj.id === 'N');
    const ang = b ? r.sim.shaftAngle(b) * 180 / Math.PI : NaN; r.done();
    if (!(Math.abs(ang - 90) < 4)) throw new Error(`50 pulses turned ${ang.toFixed(1)}°, want 90°`);
    return `50 pulses -> ${ang.toFixed(1)}°`;
  });
  await test('library sims: L298N ENA PWM sets wheel speed', async () => {
    const speed = async (ena) => {
      const c = rig([newObject('motor_bo', { id: 'M', position: V(0, 0.1, 0), fixed: true }), newObject('wheel', { id: 'W', position: V(0.056, 0.1, 0), attach: { to: 'M' } }),
        newObject('l298n', { id: 'D', position: V(0.1, 0.01, 0), props: { motorA: 'M' } })], { D: { ENA: 5, IN1: 7, IN2: 8 } }, '', `digitalWrite(7, HIGH); digitalWrite(8, LOW); analogWrite(5, ${ena});`);
      const r = await runSim(c, 1);
      const b = r.sim.bindings.find((x) => x.motorObj.id === 'M');
      const w = r.sim.shaftSpeed ? r.sim.shaftSpeed(b) : NaN; r.done();
      return w;
    };
    const full = await speed(255), half = await speed(128), off = await speed(0);
    if (!(full > 15 && Math.abs(half / full - 0.5) < 0.1 && Math.abs(off) < 0.5)) throw new Error(`full ${full?.toFixed(1)} half ${half?.toFixed(1)} off ${off?.toFixed(1)} rad/s`);
    return `ENA 255 -> ${full.toFixed(1)} rad/s, 128 -> ${half.toFixed(1)}, 0 -> ${off.toFixed(1)}`;
  });
  await test('library sims: TB6612 drives a motor only when STBY is HIGH', async () => {
    const speed = async (stby) => {
      const c = rig([newObject('motor_bo', { id: 'M', position: V(0, 0.1, 0), fixed: true }), newObject('wheel', { id: 'W', position: V(0.056, 0.1, 0), attach: { to: 'M' } }),
        newObject('tb6612', { id: 'D', position: V(0.1, 0.01, 0), props: { motorA: 'M' } })], { D: { PWMA: 5, AIN1: 7, AIN2: 8, STBY: 9 } }, '', `digitalWrite(7, HIGH); digitalWrite(8, LOW); analogWrite(5, 255); digitalWrite(9, ${stby});`);
      const r = await runSim(c, 1);
      const w = r.sim.shaftSpeed(r.sim.bindings.find((x) => x.motorObj.id === 'M')); r.done();
      return w;
    };
    const on = await speed('HIGH'), off = await speed('LOW');
    if (!(on > 15 && Math.abs(off) < 0.5)) throw new Error(`STBY high ${on.toFixed(1)}, low ${off.toFixed(1)} rad/s`);
    return `STBY HIGH ${on.toFixed(1)} rad/s, LOW ${off.toFixed(1)}`;
  });
  await test('library sims: ESC + prop pushes a boat forward', async () => {
    const run = async (throttle, prop = true) => {
      const objs = [newObject('hull', { id: 'C', position: V(0, 0.001, 0) }),
        newObject("box", { id: "K", position: V(-0.15, 0.1425, 0), params: { x: 0.02, y: 0.075, z: 0.02 } }),
        newObject("bldc_outrunner", { id: "M", position: V(-0.15, 0.194, 0) }),
        newObject("esc", { id: "E", position: V(0.05, 0.111, 0), props: { motor: 'M' } }), newObject("arduino", { id: "U", position: V(0.12, 0.1068, 0) })];
      if (prop) objs.push(newObject("propeller", { id: "P", position: V(-0.126, 0.194, 0), attach: { to: 'M' } }));
      const c = { objects: objs, electronics: { controller: 'U', connections: { E: { SIG: 9 } }, code: `#include <Servo.h>
Servo esc;
void setup() { esc.attach(9); esc.writeMicroseconds(1000); delay(500); esc.writeMicroseconds(${throttle}); }
void loop() { delay(100); }` } };
      return travel(c, 2);
    };
    const go = await run(1700), idle = await run(1000), bare = await run(1700, false);
    if (go.errors.length) throw new Error(go.errors.join('; '));
    if (!(go.dx > 0.3 && Math.abs(go.dz) < go.dx * 0.3)) throw new Error(`throttle 1700: dx ${go.dx.toFixed(3)} dz ${go.dz.toFixed(3)}`);
    if (Math.abs(idle.dx) > 0.02 || Math.abs(bare.dx) > 0.02) throw new Error(`idle moved ${idle.dx.toFixed(3)}, no prop moved ${bare.dx.toFixed(3)}`);
    return `throttle 1700 -> ${go.dx.toFixed(2)} m in 2 s; idle and prop-less stay put`;
  });
  await test('library sims: linear actuator extends at its rated speed and stops at the end', async () => {
    const pos = async (seconds) => {
      const c = rig([newObject('linear_actuator', { id: 'L', position: V(0, 0.1, 0), fixed: true }),
        newObject('box', { id: 'B', position: V(0.13, 0.1, 0), params: { x: 0.01, y: 0.01, z: 0.01 }, attach: { to: 'L' } })], { L: { IN1: 5, IN2: 6 } }, '', 'digitalWrite(5, HIGH); digitalWrite(6, LOW);');
      const r = await runSim(c, seconds);
      const x = r.sim.parts.get('B').group.getWorldPosition(new THREE.Vector3()).x; r.done();
      return (x - 0.13) * 1000;
    };
    const two = await pos(2), far = await pos(14);
    if (!(Math.abs(two - 20) < 4)) throw new Error(`2 s moved ${two.toFixed(1)} mm, want 20 (10 mm/s)`);
    if (!(Math.abs(far - 100) < 4)) throw new Error(`14 s moved ${far.toFixed(1)} mm, want the 100 mm stroke`);
    return `2 s -> ${two.toFixed(1)} mm; 14 s -> ${far.toFixed(1)} mm (stroke 100)`;
  });
  await test('library sims: lead-screw stage moves 8 mm per 200 steps', async () => {
    const c = rig([newObject('leadscrew_stage', { id: 'S', position: V(0, 0.1, 0), fixed: true }), newObject('a4988', { id: 'D', position: V(0.2, 0.01, 0), props: { motor: 'S' } }),
      newObject('box', { id: 'B', position: V(0, 0.13, 0), params: { x: 0.02, y: 0.01, z: 0.02 }, attach: { to: 'S' } })], { D: { STEP: 3, DIR: 4, EN: 8 } }, '');
    c.electronics.code = `void setup() { pinMode(3, OUTPUT); pinMode(4, OUTPUT); digitalWrite(4, HIGH);
  for (int i = 0; i < 400; i++) { digitalWrite(3, HIGH); delayMicroseconds(500); digitalWrite(3, LOW); delay(2); } }
void loop() { delay(100); }`;
    const r = await runSim(c, 3);
    const x = r.sim.parts.get('B').group.getWorldPosition(new THREE.Vector3()).x * 1000; r.done();
    if (!(Math.abs(x - 16) < 1)) throw new Error(`400 steps moved ${x.toFixed(2)} mm, want 16`);
    return `400 steps -> ${x.toFixed(2)} mm`;
  });
  await test('library sims: MG996R and SG90 servos turn an arm to the commanded angle', async () => {
    const out = [];
    for (const type of ['servo_mg996r', 'servo_sg90']) {
      const d = CATALOG[type];
      const m = new THREE.Vector3(...d.motor.mount);
      const c = rig([newObject(type, { id: 'S', position: V(0, 0.1, 0), fixed: true }),
        newObject('box', { id: 'A', position: V(m.x + 0.02, 0.1 + m.y + 0.004, 0), params: { x: 0.04, y: 0.004, z: 0.008 }, attach: { to: 'S' } })], { S: { SIG: 9 } }, '');
      c.electronics.code = '#include <Servo.h>\nServo s;\nvoid setup() { s.attach(9); s.write(150); }\nvoid loop() { delay(100); }';
      const r = await runSim(c, 1.5);
      const ang = r.sim.shaftAngle(r.sim.bindings[0]) * 180 / Math.PI; r.done();
      out.push(ang);
    }
    if (out.some((a) => Math.abs(a - 60) > 5)) throw new Error(`angles ${out.map((a) => a.toFixed(1))}, want 60 (150 - 90)`);
    if (!(CATALOG.servo_mg996r.motor.torque > CATALOG.servo_sg90.motor.torque * 4)) throw new Error('MG996R should be much stronger');
    return out.map((a) => a.toFixed(1)).join('°, ') + '°';
  });
  await test('library sims: a motor driven through an L298N needs no pins of its own; a driver with no motor warns', () => {
    const content = { objects: [newObject('arduino', { id: 'U' }), newObject('motor_bo', { id: 'M' }), newObject('l298n', { id: 'D', props: { motorA: 'M' } }), newObject('a4988', { id: 'S' })],
      electronics: { controller: 'U', connections: {} } };
    autoWire(content);
    const c = content.electronics.connections, v = validate(content);
    if (c.M && Object.keys(c.M).length) throw new Error(`auto-wire gave the driven motor pins ${JSON.stringify(c.M)}`);
    if (!c.D?.IN1 || !c.S?.STEP) throw new Error(`drivers not wired ${JSON.stringify(c)}`);
    if (v.issues.some((i) => i.level === 'error')) throw new Error(v.issues.map((i) => i.text).join('; '));
    if (!v.issues.some((i) => i.text.includes('choose the motor it drives'))) throw new Error('no warning for the A4988 that drives nothing');
    return v.issues.map((i) => i.text).join('; ');
  });
  await test('Blockly: motors through an L298N / TB6612, A4988 steppers and ESCs generate compiling code', async () => {
    const num = (n) => ({ shadow: { type: 'math_number', fields: { NUM: n } } });
    const content = { objects: [newObject('arduino', { id: 'U' }), newObject('motor_bo', { id: 'L', name: 'Left' }), newObject('motor_bo', { id: 'R', name: 'Right' }),
      newObject('l298n', { id: 'D', props: { motorA: 'L' } }), newObject('tb6612', { id: 'T', props: { motorB: 'R' } }), newObject('nema17', { id: 'N', name: 'Lift' }),
      newObject('a4988', { id: 'S', props: { motor: 'N' } }), newObject('bldc_outrunner', { id: 'B', name: 'Fan' }), newObject('esc', { id: 'E', props: { motor: 'B' } }), newObject('servo_mg996r', { id: 'V', name: 'Elbow' })],
    electronics: { controller: 'U', codeMode: 'blocks', connections: { D: { ENA: 5, IN1: 7, IN2: 8 }, T: { PWMB: 6, BIN1: 12, BIN2: 13, STBY: 4 }, S: { STEP: 2, DIR: 3 }, E: { SIG: 9 }, V: { SIG: 10 } },
      blocks: { blocks: { languageVersion: 0, blocks: [{ type: 'arduino_program', x: 10, y: 10, inputs: { LOOP: { block: {
        type: 'motor_set', fields: { C: 'L' }, inputs: { SPEED: num(200) }, next: { block: { type: 'motor_set', fields: { C: 'R' }, inputs: { SPEED: num(-150) },
          next: { block: { type: 'stepdir_move', fields: { C: 'N' }, inputs: { N: num(200) },
            next: { block: { type: 'esc_power', fields: { C: 'B' }, inputs: { P: num(40) },
              next: { block: { type: 'servo_write', fields: { C: 'V' }, inputs: { ANGLE: num(45) } } } } } } } } } } } } }] } } } };
    ensureElectronics(content);
    const host = document.createElement('div'); host.style.cssText = 'width:600px;height:400px'; document.body.append(host);
    const { mountBlocks } = await import('../js/editor/blocks.js');
    const code = await new Promise((res) => { mountBlocks(host, { content, onChange: (c) => res(c) }); });
    host.remove();
    const e = check(code);
    if (e) throw new Error(`${e.message}\n${code}`);
    for (const want of ['setDriver(5, 7, 8, 200);', 'setDriver(6, 12, 13, -150);', 'digitalWrite(4, HIGH);', 'stepDir(2, 3, 200);', 'servo_E.attach(9);', 'servo_E.writeMicroseconds(1000);', 'servo_E.writeMicroseconds(1000 + 10 * constrain(40, 0, 100));', 'servo_V.write(45);'])
      if (!code.includes(want)) throw new Error(`missing "${want}" in\n${code}`);
    return 'ok';
  });
  await test('library sims: the Stage 5 parts are in the catalog, wireable or attachable, with tips', () => {
    const ids = ['mecanum_wheel', 'omni_wheel', 'linear_actuator', 'leadscrew_stage', 'nema17', 'a4988', 'l298n', 'tb6612', 'bldc_outrunner', 'esc', 'propeller', 'servo_mg996r', 'servo_sg90'];
    const bad = ids.filter((id) => !(CATALOG[id] && worksInTest(CATALOG[id]) && CATALOG[id].tip));
    if (bad.length) throw new Error(bad.join(', '));
    return `${ids.length} parts`;
  });
  await test('library sims: the 16 Stage 4 parts are wireable, work in Test and have a tip', () => {
    const ids = ['relay', 'solenoid', 'vibration_motor', 'limit_switch', 'reed_switch', 'hall_sensor', 'break_beam', 'line_array', 'tilt_switch', 'toggle_switch', 'joystick', 'rotary_encoder', 'fsr', 'ldr', 'rgb_led'];
    const bad = ids.filter((id) => !(CATALOG[id]?.pins?.length && worksInTest(CATALOG[id]) && CATALOG[id].tip && (CATALOG[id].category === 'electronics' || id === 'solenoid')));
    if (!CATALOG.magnet || !CATALOG.magnet.tip?.includes('reed')) bad.push('magnet tip');
    if (bad.length) throw new Error(bad.join(', '));
    return `${ids.length} + magnet`;
  });
  await test('library: a size choice rebuilds the model and changes the mass', () => {
    const a = pick(pick(newObject('cap_screw'), 'size', 'M3'), 'length', 10), b = pick(pick(newObject('cap_screw'), 'size', 'M5'), 'length', 30);
    const sa = sizeOf(a), sb = sizeOf(b);
    if (!(sb.y > sa.y * 2 && sb.x > sa.x) || !(massOf(b) > massOf(a) * 3)) throw new Error(`${sa.y}→${sb.y}, ${massOf(a)}→${massOf(b)}`);
  });
  await test('library: material sets mass by density', () => {
    const p = pick(newObject('sheet'), 'material', 'acrylic'), al = pick(newObject('sheet'), 'material', 'aluminium');
    const want = MATERIALS.aluminium.density / MATERIALS.acrylic.density, got = massOf(al) / massOf(p);
    if (Math.abs(got - want) > 0.05 * want) throw new Error(`ratio ${got}, want ${want}`);
    if (al.color === p.color) throw new Error('material did not set colour');
  });
  await test('library: ids never collide with the built-in parts and labels are unique', () => {
    const seen = new Map(), dup = [];
    for (const d of Object.values(CATALOG)) { if (!d.label || !d.category) continue; const k = d.label.toLowerCase(); if (seen.has(k)) dup.push(`${d.type}/${seen.get(k)}`); seen.set(k, d.type); }
    for (const t of ['box', 'wheel', 'motor_bo', 'servo', 'arduino', 'gear', 'plate']) if (CATALOG[t].library) throw new Error(`${t} overwritten`);
    if (dup.length) throw new Error(`duplicate labels: ${dup.join(', ')}`);
  });
  // ---- Stage 6: parts that use an Arduino library
  const sim6 = async (objs, conns, code, seconds = 0.6, terrain = 'flat', each) => {
    const c = rig(objs, conns, '');
    c.electronics.code = code; c.settings = { terrain };
    const r = await runSim(c, seconds, each);
    const out = { serial: r.serial, lines: r.serial.trim().split('\n').map((s) => s.trim()), errors: r.errors, sim: r.sim };
    r.done();
    if (out.errors.length) throw new Error(out.errors.join('; '));
    return out;
  };
  const wall = () => newObject('box', { id: 'W', position: V(0, 0.05, 0.31), params: { x: 0.3, y: 0.1, z: 0.02 }, fixed: true }); // near face at z = 0.30
  const I2C = { SDA: 18, SCL: 19 };
  await test('library sims: VL53L0X readRangeSingleMillimeters matches the wall distance', async () => {
    const r = await sim6([newObject('vl53l0x', { id: 'T', position: V(0, 0.05, 0), fixed: true }), wall()], { T: I2C }, `#include <Wire.h>
#include <VL53L0X.h>
VL53L0X tof;
void setup() { Serial.begin(9600); Wire.begin(); tof.setTimeout(500); if (!tof.init()) { Serial.println("no sensor"); while (1) {} } }
void loop() { Serial.println(tof.readRangeSingleMillimeters()); delay(50); }`);
    const mm = +r.lines.at(-1);
    if (!(Math.abs(mm - 300) < 15)) throw new Error(`read ${r.lines.slice(-3)}`);
    return `${mm} mm (wall at 300)`;
  });
  await test('library sims: VL53L0X init fails when it is not on the I2C pins', async () => {
    const r = await sim6([newObject('vl53l0x', { id: 'T', position: V(0, 0.05, 0), fixed: true })], { T: { SDA: 2, SCL: 3 } }, `#include <VL53L0X.h>
VL53L0X tof;
void setup() { Serial.begin(9600); if (!tof.init()) Serial.println("no sensor"); }
void loop() { delay(50); }`, 0.2);
    if (!r.serial.includes('no sensor')) throw new Error(r.serial);
    return 'init() false';
  });
  await test('library sims: Sharp IR analog voltage gives the wall distance', async () => {
    const r = await sim6([newObject('sharp_ir', { id: 'S', position: V(0, 0.05, 0), fixed: true }), wall()], { S: { OUT: 14 } }, `void setup() { Serial.begin(9600); }
void loop() { float v = analogRead(A0) * 5.0 / 1023.0; Serial.println(29.988 * pow(v, -1.173)); delay(50); }`);
    const cm = +r.lines.at(-1);
    if (!(Math.abs(cm - 30) < 3)) throw new Error(`read ${r.lines.slice(-3)}`);
    return `${cm} cm (wall at 30)`;
  });
  await test('library sims: TF-Luna frames over SoftwareSerial give the distance', async () => {
    const r = await sim6([newObject('tf_luna', { id: 'L', position: V(0, 0.05, 0), fixed: true }), wall()], { L: { TX: 10, RX: 11 } }, `#include <SoftwareSerial.h>
SoftwareSerial lidar(10, 11);
void setup() { Serial.begin(9600); lidar.begin(115200); }
void loop() {
  if (lidar.available() >= 9) {
    if (lidar.read() == 0x59 && lidar.read() == 0x59) {
      int lo = lidar.read(), hi = lidar.read();
      for (int i = 0; i < 5; i++) lidar.read();
      Serial.println(lo + hi * 256);
    }
  }
}`);
    const cm = +r.lines.at(-1);
    if (!(Math.abs(cm - 30) < 2)) throw new Error(`read ${r.lines.slice(-3)}`);
    return `${cm} cm`;
  });
  await test('library sims: HX711 + load cell weighs what sits on it', async () => {
    const r = await sim6([newObject('plate', { id: 'T', position: V(0, 0.003, 0), params: { x: 0.1, y: 0.006, z: 0.06 }, fixed: true }),
      newObject('load_cell', { id: 'C', position: V(0, 0.0125, 0), fixed: true }), newObject('hx711', { id: 'H', position: V(0.1, 0.01, 0.1), props: { cell: 'C' } }),
      newObject('box', { id: 'B', position: V(0, 0.1, 0), params: { x: 0.02, y: 0.02, z: 0.02 }, mass: 0.5 })], { H: { DT: 2, SCK: 3 } }, `#include <HX711.h>
HX711 scale;
void setup() { Serial.begin(9600); scale.begin(2, 3); scale.set_scale(420.0); scale.tare(1); } // zeroed before the box lands
void loop() { Serial.println(scale.get_units(5), 0); delay(100); }`, 2.5);
    const g = +r.lines.at(-1);
    if (!(Math.abs(g - 500) < 25)) throw new Error(`read ${r.lines.slice(-3)}`);
    return `${g} g (0.5 kg on it)`;
  });
  await test('library sims: TCS34725 sees the colour of the part under it', async () => {
    const read = async (color) => {
      const r = await sim6([newObject('tcs34725', { id: 'S', position: V(0, 0.03, 0), rotation: V(90, 0, 0), fixed: true }),
        newObject('box', { id: 'P', position: V(0, 0.005, 0), params: { x: 0.05, y: 0.01, z: 0.05 }, color, fixed: true })], { S: I2C }, `#include <Wire.h>
#include <Adafruit_TCS34725.h>
Adafruit_TCS34725 tcs = Adafruit_TCS34725(TCS34725_INTEGRATIONTIME_50MS, TCS34725_GAIN_4X);
void setup() { Serial.begin(9600); if (!tcs.begin()) Serial.println("none"); }
void loop() { uint16_t r, g, b, c; tcs.getRawData(&r, &g, &b, &c); Serial.print(r); Serial.print(" "); Serial.print(g); Serial.print(" "); Serial.print(b); Serial.print(" "); Serial.println(c); delay(60); }`, 0.4);
      return r.lines.at(-1).split(' ').map(Number);
    };
    const red = await read('#dc2626'), blue = await read('#2563eb');
    if (!(red[0] > red[1] * 2 && red[0] > red[2] * 2 && blue[2] > blue[0] * 2 && blue[3] > 0)) throw new Error(`red ${red} blue ${blue}`);
    return `red ${red}, blue ${blue}`;
  });
  await test('library sims: TinyGPS++ location moves as the robot drives', async () => {
    const c = EXAMPLES.avoider().content;
    c.objects = c.objects.filter((o) => o.type !== 'ultrasonic');
    c.objects.push(newObject('neo6m', { id: 'G', position: V(0, 0.054, -0.05) }));
    c.electronics.connections = { ...c.electronics.connections, G: { TX: 4, RX: 3 } };
    delete c.electronics.connections.oa_us;
    c.settings = { terrain: 'flat' };
    c.electronics.code = `#include <TinyGPSPlus.h>
#include <SoftwareSerial.h>
TinyGPSPlus gps;
SoftwareSerial ss(4, 3);
void setup() { Serial.begin(9600); ss.begin(9600); analogWrite(5, 200); analogWrite(9, 200); }
void loop() {
  while (ss.available()) gps.encode(ss.read());
  if (gps.location.isUpdated()) { Serial.print(gps.location.lat(), 7); Serial.print(" "); Serial.print(gps.location.lng(), 7); Serial.print(" "); Serial.println(gps.satellites.value()); }
}`;
    const r = await runSim(c, 4.2);
    const lines = r.serial.trim().split('\n').map((s) => s.trim().split(' ').map(Number)); const errors = r.errors;
    const z = r.sim.parts.get('G').group.getWorldPosition(new THREE.Vector3()).z; r.done();
    if (errors.length) throw new Error(errors.join('; '));
    if (lines.length < 3) throw new Error(`only ${lines.length} fixes`);
    const dLat = lines.at(-1)[0] - lines[0][0];
    if (!(dLat < -0.000004 && lines.at(-1)[2] >= 4)) throw new Error(`lat moved ${dLat} (robot went ${z.toFixed(2)} m south), ${lines.map((l) => l.join(' ')).join(' | ')}`);
    return `${lines.length} fixes, lat ${lines[0][0]} -> ${lines.at(-1)[0]}`;
  });
  await test('library sims: QMC5883L azimuth follows which way the part faces', async () => {
    const az = async (deg) => +(await sim6([newObject('qmc5883l', { id: 'Q', position: V(0, 0.05, 0), rotation: V(0, deg, 0), fixed: true })], { Q: I2C }, `#include <QMC5883LCompass.h>
QMC5883LCompass compass;
void setup() { Serial.begin(9600); compass.init(); }
void loop() { compass.read(); Serial.println(compass.getAzimuth()); delay(50); }`, 0.3)).lines.at(-1);
    const south = await az(0), east = await az(90), north = await az(180);
    const near = (a, b) => Math.abs(((a - b + 540) % 360) - 180) < 4;
    if (!(near(south, 180) && near(east, 90) && near(north, 0))) throw new Error(`facing +Z ${south}, +X ${east}, -Z ${north}`);
    return `+Z (south) ${south}°, +X (east) ${east}°, -Z (north) ${north}°`;
  });
  await test('library sims: BMP280 pressure drops with height', async () => {
    const alt = async (y) => (await sim6([newObject('bmp280', { id: 'B', position: V(0, y, 0), fixed: true })], { B: I2C }, `#include <Adafruit_BMP280.h>
Adafruit_BMP280 bmp;
void setup() { Serial.begin(9600); if (!bmp.begin(0x76)) Serial.println("none"); }
void loop() { Serial.print(bmp.readPressure()); Serial.print(" "); Serial.print(bmp.readAltitude(1013.25)); Serial.print(" "); Serial.println(bmp.readTemperature()); delay(50); }`, 0.3)).lines.at(-1).split(' ').map(Number);
    const lo = await alt(0.05), hi = await alt(8);
    if (!(Math.abs(lo[0] - 101325) < 60 && Math.abs(hi[1] - lo[1] - 8) < 1 && lo[2] > 15 && lo[2] < 30)) throw new Error(`low ${lo}, high ${hi}`);
    return `${lo[0]} Pa at the floor, +${(hi[1] - lo[1]).toFixed(1)} m altitude 8 m up, ${lo[2]} °C`;
  });
  await test('library sims: DHT22 reads the room, nan when the pin is wrong', async () => {
    const code = (pin) => `#include <DHT.h>
DHT dht(${pin}, DHT22);
void setup() { Serial.begin(9600); dht.begin(); }
void loop() { float t = dht.readTemperature(), h = dht.readHumidity(); if (isnan(t)) Serial.println("fail"); else { Serial.print(t); Serial.print(" "); Serial.println(h); } delay(2100); }`;
    const ok = (await sim6([newObject('dht22', { id: 'D', position: V(0, 0.01, 0) })], { D: { DATA: 7 } }, code(7), 2.5)).lines.at(-1).split(' ').map(Number);
    const bad = (await sim6([newObject('dht22', { id: 'D', position: V(0, 0.01, 0) })], { D: { DATA: 7 } }, code(6), 2.5)).lines.at(-1);
    if (!(ok[0] > 15 && ok[0] < 30 && ok[1] > 20 && ok[1] < 80 && bad === 'fail')) throw new Error(`right pin ${ok}, wrong pin ${bad}`);
    return `${ok[0]} °C ${ok[1]} %; wrong pin -> nan`;
  });
  await test('library sims: LiquidCrystal_I2C print shows on the LCD model', async () => {
    const r = await sim6([newObject('lcd1602', { id: 'L', position: V(0, 0.01, 0) })], { L: I2C }, `#include <LiquidCrystal_I2C.h>
LiquidCrystal_I2C lcd(0x27, 16, 2);
void setup() { lcd.init(); lcd.backlight(); lcd.print("Hello"); lcd.setCursor(3, 1); lcd.print(42); lcd.print(" "); lcd.print(3.14159); }
void loop() { delay(100); }`, 0.2);
    const st = r.sim.hw.lcds.get('L');
    if (st?.rows[0] !== 'Hello           ' || st.rows[1] !== '   42 3.14      ' || !st.backlight) throw new Error(JSON.stringify(st?.rows));
    if (!r.sim.parts.get('L').lcd) throw new Error('nothing painted on the model');
    return st.rows.map((s) => `[${s}]`).join(' ');
  });
  await test('library sims: TM1637 shows numbers and the colon', async () => {
    const r = await sim6([newObject('tm1637', { id: 'T', position: V(0, 0.01, 0) })], { T: { CLK: 2, DIO: 3 } }, `#include <TM1637Display.h>
TM1637Display display(2, 3);
void setup() { display.setBrightness(7); display.showNumberDecEx(1230, 0b01000000, false); }
void loop() { delay(100); }`, 0.2);
    const st = r.sim.hw.tm1637s.get('T');
    if (st?.text !== '1230' || !st.colon) throw new Error(JSON.stringify(st));
    const r2 = await sim6([newObject('tm1637', { id: 'T', position: V(0, 0.01, 0) })], { T: { CLK: 2, DIO: 3 } }, `#include <TM1637Display.h>
TM1637Display display(2, 3);
void setup() { display.setBrightness(7); display.showNumberDec(7, true); }
void loop() { delay(100); }`, 0.2);
    if (r2.sim.hw.tm1637s.get('T')?.text !== '0007') throw new Error(JSON.stringify(r2.sim.hw.tm1637s.get('T')));
    return '12:30 and 0007';
  });
  await test('library sims: PCA9685 channel pulses move the servo it drives', async () => {
    const r = await sim6([newObject('pca9685', { id: 'P', position: V(0.1, 0.01, 0.1), props: { ch0: 'S' } }), newObject('servo_mg996r', { id: 'S', position: V(0, 0.1, 0), fixed: true })], { P: I2C }, `#include <Wire.h>
#include <Adafruit_PWMServoDriver.h>
Adafruit_PWMServoDriver pwm = Adafruit_PWMServoDriver();
void setup() { pwm.begin(); pwm.setPWMFreq(50); pwm.writeMicroseconds(0, 2000); }
void loop() { delay(100); }`, 1);
    const want = ((2000 - 544) * 180) / (2400 - 544);
    const got = r.sim.hw.servoAngle(r.sim.content.objects.find((o) => o.id === 'S'));
    if (!(Math.abs(got - want) < 1)) throw new Error(`servo at ${got}, want ${want.toFixed(1)}`);
    return `2000 µs on channel 0 -> ${got.toFixed(1)}°`;
  });
  await test('Blockly: sensor readings, LCD, 4-digit display and PCA9685 servos generate code that runs', async () => {
    const num = (n) => ({ shadow: { type: 'math_number', fields: { NUM: n } } });
    const meas = (v) => ({ block: { type: 'sensor_measure', fields: { C: v } } });
    const I2 = { SDA: 18, SCL: 19 };
    const objs = [newObject('arduino', { id: 'U', position: V(0.3, 0.01, 0.3), fixed: true }),
      newObject('vl53l0x', { id: 'T', name: 'ToF', position: V(0, 0.05, 0), fixed: true }), wall(),
      newObject('lcd1602', { id: 'L', name: 'Screen', position: V(-0.2, 0.01, -0.2) }), newObject('tm1637', { id: 'D', name: 'Digits', position: V(-0.3, 0.01, 0) }),
      newObject('pca9685', { id: 'P', position: V(0.2, 0.01, -0.2), props: { ch3: 'S' } }), newObject('servo_sg90', { id: 'S', name: 'Arm', position: V(0.2, 0.1, 0), fixed: true }),
      newObject('dht22', { id: 'H', name: 'Room', position: V(-0.3, 0.01, 0.2) }), newObject('sharp_ir', { id: 'R', name: 'IR', position: V(0.4, 0.05, -0.3) }),
      newObject('tf_luna', { id: 'F', name: 'Lidar', position: V(0.5, 0.05, -0.3) }), newObject('load_cell', { id: 'C', position: V(0.6, 0.02, 0) }),
      newObject('hx711', { id: 'X', name: 'Scale', position: V(0.6, 0.01, 0.2), props: { cell: 'C' } }), newObject('tcs34725', { id: 'K', name: 'Colour', position: V(-0.5, 0.05, 0) }),
      newObject('neo6m', { id: 'G', name: 'GPS', position: V(-0.5, 0.01, 0.3) }), newObject('qmc5883l', { id: 'Q', name: 'Compass', position: V(-0.5, 0.01, -0.3) }),
      newObject('bmp280', { id: 'B', name: 'Baro', position: V(0.5, 0.01, 0.4) })];
    const prints = ['R|cm', 'F|cm', 'X|g', 'K|red', 'G|north', 'G|east', 'G|sats', 'Q|heading', 'B|pressure', 'B|altitude', 'H|humidity'];
    let chain = { block: { type: 'servo_write', fields: { C: 'S' }, inputs: { ANGLE: num(45) } } };
    for (const p of prints.reverse()) chain = { block: { type: 'serial_print', inputs: { V: meas(p) }, next: chain } };
    const content = { objects: objs, settings: { terrain: 'flat' },
      electronics: { controller: 'U', codeMode: 'blocks', connections: { T: I2, L: I2, D: { CLK: 2, DIO: 3 }, P: I2, H: { DATA: 7 }, R: { OUT: 14 }, F: { TX: 10, RX: 11 }, X: { DT: 8, SCK: 9 }, K: I2, G: { TX: 4, RX: 5 }, Q: I2, B: I2 },
        blocks: { blocks: { languageVersion: 0, blocks: [{ type: 'arduino_program', x: 10, y: 10, inputs: { LOOP: { block: {
          type: 'lcd_show', fields: { C: 'L', ROW: '0' }, inputs: { V: meas('T|cm') },
          next: { block: { type: 'digits_show', fields: { C: 'D' }, inputs: { V: meas('H|temp') }, next: chain } } } } } }] } } } };
    ensureElectronics(content);
    const host = document.createElement('div'); host.style.cssText = 'width:600px;height:400px'; document.body.append(host);
    const { mountBlocks } = await import('../js/editor/blocks.js');
    const code = await new Promise((res) => { mountBlocks(host, { content, onChange: (c) => res(c) }); });
    host.remove();
    const e = check(code);
    if (e) throw new Error(`${e.message}\n${code}`);
    for (const want of ['#include <VL53L0X.h>', '#include <LiquidCrystal_I2C.h>', '#include <TM1637Display.h>', '#include <Adafruit_PWMServoDriver.h>', 'pwm_P.setPWMFreq(50);', 'pwm_P.writeMicroseconds(3, '])
      if (!code.includes(want)) throw new Error(`missing "${want}" in\n${code}`);
    content.electronics.code = code;
    const r = await runSim(content, 2.5);
    const lcd = r.sim.hw.lcds.get('L')?.rows[0].trim(), digits = r.sim.hw.tm1637s.get('D')?.text.trim(), arm = r.sim.hw.servoAngle(objs.find((o) => o.id === 'S')), errors = r.errors;
    r.done();
    if (errors.length) throw new Error(errors.join('; '));
    if (!(Math.abs(+lcd - 30) <= 1 && digits === "22" && Math.abs(arm - 45) < 1)) throw new Error(`LCD [${lcd}], digits [${digits}], servo ${arm}`);
    return `LCD ${lcd} cm, digits ${digits}, servo ${arm.toFixed(1)}°`;
  });
  await test('examples: the weather station fills the LCD from the BMP280 and DHT22', async () => {
    const r = await sim6([newObject('bmp280', { id: 'B', position: V(0, 0.01, 0) }), newObject('dht22', { id: 'H', position: V(0.1, 0.01, 0) }), newObject('lcd1602', { id: 'L', position: V(-0.1, 0.01, 0) })],
      { B: I2C, L: I2C, H: { DATA: 7 } }, SKETCHES.weather.code, 0.5);
    const rows = r.sim.hw.lcds.get('L').rows;
    if (!/^22\.\d C  45 %/.test(rows[0]) || !/^1013\.\d hPa/.test(rows[1])) throw new Error(rows.map((s) => `[${s}]`).join(' '));
    return rows.map((s) => `[${s}]`).join(' ');
  });
  await test('examples: the TF-Luna, GPS, compass, colour and servo-board sketches run', async () => {
    const out = [];
    const t = await sim6([newObject('tf_luna', { id: 'F', position: V(0, 0.05, 0), fixed: true }), wall()], { F: { TX: 10, RX: 11 } }, SKETCHES.lidar.code, 0.6);
    if (!/^(29|30|31) cm, strength \d+$/.test(t.lines.at(-1))) throw new Error(`lidar: ${t.lines.slice(-2)}`);
    out.push(t.lines.at(-1));
    const g = await sim6([newObject('neo6m', { id: 'G', position: V(0, 0.01, 0) })], { G: { TX: 4, RX: 3 } }, SKETCHES.gps.code, 2.2);
    if (!/^51\.47\d+, -0\.0015\d+  satellites 8  from start 0\.00 m$/.test(g.lines.at(-1))) throw new Error(`gps: ${g.lines.slice(-2)}`);
    out.push(g.lines.at(-1));
    const c = await sim6([newObject('qmc5883l', { id: 'Q', position: V(0, 0.05, 0), rotation: V(0, 90, 0), fixed: true })], { Q: I2C }, SKETCHES.compass.code, 0.6);
    if (!/^(8[6-9]|9[0-4]) degrees, facing east$/.test(c.lines.at(-1))) throw new Error(`compass: ${c.lines.slice(-2)}`);
    out.push(c.lines.at(-1));
    const k = await sim6([newObject('tcs34725', { id: 'S', position: V(0, 0.03, 0), rotation: V(90, 0, 0), fixed: true }),
      newObject('box', { id: 'P', position: V(0, 0.005, 0), params: { x: 0.05, y: 0.01, z: 0.05 }, color: '#16a34a', fixed: true })], { S: I2C }, SKETCHES.colour.code, 0.8);
    if (!k.lines.at(-1).endsWith('-> green')) throw new Error(`colour: ${k.lines.slice(-2)}`);
    out.push(k.lines.at(-1));
    const objs = [newObject('pca9685', { id: 'P', position: V(0.1, 0.01, 0.1), props: { ch0: 'A', ch1: 'B' } }),
      newObject('servo_sg90', { id: 'A', position: V(0, 0.1, 0), fixed: true }), newObject('servo_sg90', { id: 'B', position: V(0.1, 0.1, 0), fixed: true })];
    const s = await sim6(objs, { P: I2C }, SKETCHES.servoboard.code, 0.9);
    const a = s.sim.hw.servoAngle(objs[1]), b = s.sim.hw.servoAngle(objs[2]);
    if (!(a > 100 && Math.abs(a + b - 180) < 2)) throw new Error(`servos ${a} and ${b}`);
    out.push(`servos ${a.toFixed(0)} and ${b.toFixed(0)}`);
    return out.join(' | ');
  });
  await test('library sims: the Stage 6 parts are wireable, work in Test and have tips', () => {
    const ids = ['vl53l0x', 'sharp_ir', 'tf_luna', 'hx711', 'load_cell', 'tcs34725', 'neo6m', 'qmc5883l', 'bmp280', 'dht22', 'lcd1602', 'tm1637', 'pca9685'];
    const bad = ids.filter((id) => !(CATALOG[id] && worksInTest(CATALOG[id]) && CATALOG[id].tip));
    if (bad.length) throw new Error(bad.join(', '));
    return `${ids.length} parts`;
  });
  // ---- final review fixes
  const casterRun = async (rear) => {
    const c = EXAMPLES.avoider().content;
    c.objects = c.objects.filter((o) => o.type !== 'caster' && o.type !== 'ultrasonic').concat(rear ? [rear] : []);
    delete c.electronics.connections.oa_us;
    c.settings = { terrain: 'flat' };
    c.electronics.code = 'void setup() { analogWrite(5, 200); analogWrite(9, 200); }\nvoid loop() { delay(100); }';
    const r = await runSim(c, 2);
    const p = r.sim.parts.get('oa_plate').group.getWorldPosition(new THREE.Vector3());
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(r.sim.parts.get('oa_plate').group.getWorldQuaternion(new THREE.Quaternion()));
    r.done();
    return { z: p.z, x: p.x, tilt: THREE.MathUtils.radToDeg(Math.acos(Math.min(1, up.y))) };
  };
  await test('review fix: a loose omni wheel works as a caster (it rolls and slides freely)', async () => {
    const ball = await casterRun(newObject('caster', { id: 'cs', position: V(0, 0.022, -0.05), params: { r: 0.022 } }));
    const omni = newObject('omni_wheel', { id: 'ow', position: V(0, 0.024, -0.05) });
    const o = await casterRun(omni);
    if (!(o.z > 0.8 * ball.z && Math.abs(o.x) < 0.05)) throw new Error(`ball caster went ${ball.z.toFixed(3)} m, omni caster ${o.z.toFixed(3)} m forward and ${o.x.toFixed(3)} m sideways`);
    return `ball ${ball.z.toFixed(2)} m, omni ${o.z.toFixed(2)} m`;
  });
  await test('review fix: a swivel caster sits where it is drawn and does not claim to drive', async () => {
    const r = await runSim({ objects: [newObject('swivel_caster', { id: 'S', position: V(0, 0, 0) })] }, 1);
    const y = r.sim.parts.get('S').group.getWorldPosition(new THREE.Vector3()).y; r.done();
    if (Math.abs(y) > 0.002) throw new Error(`caster origin moved to y ${y.toFixed(4)}`);
    if (CATALOG.swivel_caster.collider === 'wheel' || worksInTest(CATALOG.swivel_caster)) throw new Error('caster still treated as a drive wheel');
    return `rests at y ${y.toFixed(4)}`;
  });
  await test('review fix: a part resting on a load cell is weighed, and the Test slider adds weight', async () => {
    const objs = [newObject('plate', { id: 'T', position: V(0, 0.003, 0), params: { x: 0.1, y: 0.006, z: 0.06 }, fixed: true }),
      newObject('load_cell', { id: 'C', position: V(0, 0.0125, 0), fixed: true }),
      newObject('box', { id: 'B', position: V(0, 0.029, 0), params: { x: 0.02, y: 0.02, z: 0.02 }, mass: 0.5 })];
    const r = await runSim({ objects: objs }, 1);
    const cell = objs[1], resting = r.sim.measure(cell, 'load'); r.done();
    if (!(Math.abs(resting - 500) < 25)) throw new Error(`box resting on the cell weighs ${resting} g`);
    const g = await sim6([newObject('load_cell', { id: 'C', position: V(0, 0.0065, 0) }), newObject('hx711', { id: 'H', position: V(0.1, 0.01, 0.1), props: { cell: 'C' } })],
      { H: { DT: 2, SCK: 3 } }, SKETCHES.scale.code, 2.4, 'flat', (sim, t) => { if (t > 1.05) sim.potValues.set('C', 25); });
    const grams = +g.lines.at(-1).replace(' g', '');
    if (!(Math.abs(grams - 250) < 10)) throw new Error(`slider at 25 % of 1 kg reads ${g.lines.slice(-2)}`);
    return `resting box ${resting.toFixed(0)} g, slider 25 % -> ${grams} g`;
  });
  await test('review fix: "stop all motors" stops motors on an L298N and linear actuators, and skips a driven motor\'s old pins', async () => {
    const content = { objects: [newObject('arduino', { id: 'U' }), newObject('motor_bo', { id: 'M', name: 'Left' }), newObject('l298n', { id: 'D', props: { motorA: 'M' } }),
      newObject('linear_actuator', { id: 'A', name: 'Lift' })],
    electronics: { controller: 'U', codeMode: 'blocks', connections: { M: { IN1: 10, IN2: 11 }, D: { ENA: 5, IN1: 7, IN2: 8 }, A: { IN1: 3, IN2: 4 } },
      blocks: { blocks: { languageVersion: 0, blocks: [{ type: 'arduino_program', x: 10, y: 10, inputs: { LOOP: { block: { type: 'motor_stop_all' } } } }] } } } };
    ensureElectronics(content);
    const host = document.createElement('div'); host.style.cssText = 'width:600px;height:400px'; document.body.append(host);
    const { mountBlocks } = await import('../js/editor/blocks.js');
    const code = await new Promise((res) => { mountBlocks(host, { content, onChange: (c) => res(c) }); });
    host.remove();
    if (!code.includes('setDriver(5, 7, 8, 0);') || !code.includes('setMotor(3, 4, 0);')) throw new Error(code);
    if (/setMotor\(10, 11|pinMode\(1[01],/.test(code)) throw new Error(`old motor pins used:\n${code}`);
    return 'ok';
  });
  await test('review fix: resizing a motor re-seats the wheel on its shaft', async () => {
    const { reseat } = await import('../js/editor/shaft.js');
    const motor = newObject('nema17', { id: 'N', position: V(0, 0.05, 0) }), wheel = newObject('solid_wheel', { id: 'W', attach: { to: 'N' } });
    const content = { objects: [motor, wheel] };
    reseat(content, wheel);
    const before = { ...wheel.position };
    const sizes = CATALOG.nema17.paramSchema.find((r) => r[0] === 'size')[3].map((c) => c[0]);
    applyChoice(motor, 'size', String(sizes.at(-1)));
    reseat(content, motor);
    const want = { ...wheel.position };
    const moved = Math.hypot(want.x - before.x, want.y - before.y, want.z - before.z);
    if (!(moved > 0.005)) throw new Error(`wheel did not move (${JSON.stringify(before)} -> ${JSON.stringify(want)})`);
    return `wheel moved ${(moved * 1000).toFixed(1)} mm to the bigger motor's shaft`;
  });
  await test('review fix: Popular lists the library parts that work in Test, and they keep their own group', async () => {
    const { inGroup } = await import('../js/editor/catalog.js');
    for (const t of ['l298n', 'vl53l0x', 'lcd1602', 'limit_switch', 'mecanum_wheel']) if (!inGroup(CATALOG[t], 'popular') || !inGroup(CATALOG[t], CATALOG[t].group)) throw new Error(t);
    if (inGroup(CATALOG.cap_screw, 'popular')) throw new Error('screw in Popular');
    return 'ok';
  });
  // ---- deferred minors, fixed
  await test('minor fix: characters print as characters, and a float named like a library constant prints as a float', () => {
    const { serial } = runSketch(prog(`char c = 'A'; Serial.print('A'); Serial.print(c); Serial.print((char)66); Serial.println(c + 1); float SEG_A = 1.5; Serial.println(SEG_A); char s[] = "hi"; Serial.println(s[0]);`));
    eq(serial, 'AAB66\n1.50\nh\n');
  });
  await test('minor fix: wiring check: optional enable pins, unused channels, PCA9685 wording, shared motors and I2C clashes', () => {
    const I2Cw = { SDA: 18, SCL: 19 };
    const content = { objects: [newObject('arduino', { id: 'U' }), newObject('motor_bo', { id: 'M', name: 'Left' }), newObject('l298n', { id: 'D', name: 'Driver 1', props: { motorA: 'M' } }),
      newObject('nema17', { id: 'N' }), newObject('a4988', { id: 'S', props: { motor: 'N' } })],
    electronics: { controller: 'U', connections: { D: { IN1: 7, IN2: 8 }, S: { STEP: 3, DIR: 4 } } } };
    const v = validate(content);
    if (v.issues.length) throw new Error(`clean build flagged: ${v.issues.map((i) => i.text).join('; ')}`);
    content.objects.push(newObject('pca9685', { id: 'P', name: 'Servo board' }), newObject('l298n', { id: 'D2', name: 'Driver 2', props: { motorB: 'M' } }),
      newObject('vl53l0x', { id: 'T', name: 'ToF' }), newObject('tcs34725', { id: 'K', name: 'Colour' }));
    Object.assign(content.electronics.connections, { P: I2Cw, D2: { IN3: 9, IN4: 10 }, T: I2Cw, K: I2Cw });
    const t = validate(content).issues.map((i) => i.text).join('; ');
    if (/Servo board: choose the motor/.test(t) || !/Servo board: choose the servos/.test(t)) throw new Error(`PCA9685: ${t}`);
    if (!/Left is chosen by both Driver 1 and Driver 2/.test(t)) throw new Error(`shared motor: ${t}`);
    if (!/ToF and Colour both answer at I2C address 0x29/.test(t)) throw new Error(`I2C clash: ${t}`);
    return t;
  });
  await test('minor fix: PWM on an L298N IN pin (ENA jumpered) sets the speed in proportion', async () => {
    const speed = async (v) => {
      const c = rig([newObject('motor_bo', { id: 'M', position: V(0, 0.1, 0), fixed: true }), newObject('wheel', { id: 'W', position: V(0.056, 0.1, 0), attach: { to: 'M' } }),
        newObject('l298n', { id: 'D', position: V(0.1, 0.01, 0), props: { motorA: 'M' } })], { D: { IN1: 7, IN2: 8 } }, '', `analogWrite(7, ${v}); digitalWrite(8, LOW);`);
      const r = await runSim(c, 1);
      const w = r.sim.shaftSpeed(r.sim.bindings.find((x) => x.motorObj.id === 'M')); r.done();
      return w;
    };
    const full = await speed(255), half = await speed(128);
    if (!(full > 15 && Math.abs(half / full - 0.5) < 0.1)) throw new Error(`IN1 255 -> ${full.toFixed(1)}, 128 -> ${half.toFixed(1)} rad/s`);
    return `IN1 255 -> ${full.toFixed(1)} rad/s, 128 -> ${half.toFixed(1)}`;
  });
  await test('minor fix: a reversible ESC stops at 1500 µs and runs backwards below it', async () => {
    const speed = async (kind, us) => {
      const esc = newObject('esc', { id: 'E', position: V(0.1, 0.01, 0), props: { motor: 'B' } }); applyChoice(esc, 'kind', kind);
      const c = rig([newObject('bldc_outrunner', { id: 'B', position: V(0, 0.1, 0), fixed: true }), esc, newObject('box', { id: 'A', position: V(0.024, 0.1, 0), params: { x: 0.004, y: 0.04, z: 0.004 }, attach: { to: 'B' } })], { E: { SIG: 9 } }, '');
      c.electronics.code = `#include <Servo.h>\nServo e;\nvoid setup() { e.attach(9); e.writeMicroseconds(${us}); }\nvoid loop() { delay(100); }`;
      const r = await runSim(c, 1);
      const w = r.sim.shaftSpeed(r.sim.bindings.find((x) => x.motorObj.id === 'B')); r.done();
      return w;
    };
    const stop = await speed('reversible', 1500), back = await speed('reversible', 1000), fwd = await speed('reversible', 2000), plain = await speed('fwd', 1500);
    if (!(Math.abs(stop) < 1 && back < -10 && fwd > 10 && plain > 5)) throw new Error(`reversible 1500 ${stop.toFixed(1)}, 1000 ${back.toFixed(1)}, 2000 ${fwd.toFixed(1)}; forward-only 1500 ${plain.toFixed(1)}`);
    return `reversible: 1500 -> ${stop.toFixed(1)}, 1000 -> ${back.toFixed(1)}, 2000 -> ${fwd.toFixed(1)} rad/s`;
  });
  await test('minor fix: an A4988 drives the closed-loop stepper', async () => {
    const c = rig([newObject('closed_loop_stepper', { id: 'N', position: V(0, 0.1, 0), fixed: true }), newObject('a4988', { id: 'D', position: V(0.1, 0.01, 0), props: { motor: 'N' } }),
      newObject('box', { id: 'A', position: V(0.045, 0.1, 0.02), params: { x: 0.006, y: 0.006, z: 0.05 }, attach: { to: 'N' } })],
      { D: { STEP: 3, DIR: 4 } }, '');
    c.electronics.code = `void setup() { pinMode(3, OUTPUT); pinMode(4, OUTPUT); digitalWrite(4, HIGH);
  for (int i = 0; i < 50; i++) { digitalWrite(3, HIGH); delayMicroseconds(500); digitalWrite(3, LOW); delay(5); } }
void loop() { delay(100); }`;
    const r = await runSim(c, 2);
    const b = r.sim.bindings.find((x) => x.motorObj.id === 'N');
    const ang = b ? r.sim.shaftAngle(b) * 180 / Math.PI : NaN; r.done();
    if (!(Math.abs(ang - 90) < 4)) throw new Error(`50 pulses turned ${ang.toFixed(1)}°`);
    return `50 pulses -> ${ang.toFixed(1)}°`;
  });
  await test('minor fix: LCD println shows the two odd characters; setCursor() without a column and row is an error', async () => {
    const lcd = (body) => `#include <Wire.h>\n#include <LiquidCrystal_I2C.h>\nLiquidCrystal_I2C lcd(0x27, 16, 2);\nvoid setup() { lcd.init(); ${body} }\nvoid loop() { delay(100); }`;
    const r = await sim6([newObject('lcd1602', { id: 'L', position: V(0, 0.01, 0) })], { L: I2C }, lcd('lcd.println("ab");'), 0.3);
    const row = r.sim.hw.lcds.get('L').rows[0];
    if (!row.startsWith('ab■■')) throw new Error(`[${row}]`);
    const e = await sim6([newObject('lcd1602', { id: 'L', position: V(0, 0.01, 0) })], { L: I2C }, lcd('lcd.setCursor();'), 0.3).then(() => 'no error', (x) => x.message);
    if (!/setCursor/.test(e)) throw new Error(e);
    return `[${row}] / ${e}`;
  });
  await test('minor fix: a library begun on the wrong pins leaves a note saying where the part really is', async () => {
    const r = await sim6([newObject('load_cell', { id: 'C', position: V(0, 0.0065, 0) }), newObject('hx711', { id: 'H', name: 'Scale amp', position: V(0.1, 0.01, 0.1), props: { cell: 'C' } })],
      { H: { DT: 2, SCK: 3 } }, `#include "HX711.h"\nHX711 s;\nvoid setup() { Serial.begin(9600); s.begin(5, 6); Serial.println(s.is_ready()); }\nvoid loop() { delay(100); }`, 0.3);
    const notes = r.sim.notes || [];
    if (!notes.some((n) => /Scale amp/.test(n) && /DT on 2/.test(n) && /SCK on 3/.test(n))) throw new Error(JSON.stringify(notes));
    return notes.join(' | ');
  });
  await test('minor fix: the joystick pad tells a screen reader where the stick is in words', async () => {
    const { stickWords } = await import('../js/editor/editor.js');
    eq([stickWords(0, 0), stickWords(0.5, 0), stickWords(-0.25, 1), stickWords(0, -0.75)].join(' | '), 'centred | right 50% | left 25%, up 100% | down 75%');
  });
  // ---- realistic surfaces
  await test('surfaces: sheets look like their material (wood grain, brushed metal, carbon weave, clear acrylic)', () => {
    const look = (m) => { const o = newObject('sheet', { id: 'S' }); applyChoice(o, 'material', m); const g = buildObject(o); let body; g.traverse((x) => { if (x.isMesh && !body) body = x.material; }); return body; };
    const ply = look('plywood'), al = look('aluminium'), cf = look('carbon'), ac = look('acrylic');
    const name = (t) => t?.image ? 'tex' : 'none';
    if (ply.userData.surface !== 'plywood' || name(ply.map) !== 'tex') throw new Error(`plywood ${ply.userData.surface} map ${name(ply.map)}`);
    if (!(al.metalness > 0.9 && al.roughnessMap)) throw new Error(`aluminium metalness ${al.metalness}, roughness map ${!!al.roughnessMap}`);
    if (!(cf.clearcoat > 0.5 && cf.map)) throw new Error(`carbon clearcoat ${cf.clearcoat}`);
    if (!(ac.transparent && ac.opacity < 0.7)) throw new Error(`acrylic opacity ${ac.opacity}`);
    if (ply.map !== look('plywood').map) throw new Error('wood texture not shared between parts');
    return 'plywood, aluminium, carbon, acrylic ok';
  });
  await test('surfaces: a printed box shows layer lines at real size (0.2 mm layers on a 6 cm box)', () => {
    const g = buildObject(newObject('box', { id: 'X', params: { x: 0.06, y: 0.06, z: 0.06 } }));
    const m = g.children[0];
    if (m.material.userData.surface !== 'pla' || !m.material.bumpMap) throw new Error(`surface ${m.material.userData.surface}`);
    const uv = m.geometry.getAttribute('uv'); let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < uv.count; i++) { lo = Math.min(lo, uv.getY(i)); hi = Math.max(hi, uv.getY(i)); }
    const layers = (hi - lo) * m.material.bumpMap.repeat.y * 40;
    if (!(Math.abs(layers - 300) < 5)) throw new Error(`${layers.toFixed(1)} layers across 6 cm, want 300`);
    return `${layers.toFixed(0)} layers`;
  });
  await test('surfaces: boards look like circuit boards, motor cans like metal, tyres like rubber', () => {
    const kinds = (type) => { const s = new Set(); buildObject(newObject(type, { id: 'Q' })).traverse((x) => { if (x.isMesh) s.add(x.material.userData.surface); }); return [...s]; };
    const b = kinds('bmp280'), w = kinds('wheel'), n = kinds('nema17');
    if (!b.includes('pcb')) throw new Error(`bmp280: ${b}`);
    if (!w.includes('rubber')) throw new Error(`wheel: ${w}`);
    if (!n.includes('metal_part')) throw new Error(`nema17: ${n}`);
    return `bmp280 ${b} | wheel ${w} | nema17 ${n}`;
  });
  await test('surfaces: on weak devices parts keep their finish but skip the textures', async () => {
    const { setSurfaceQuality, surfaceQuality } = await import('../js/editor/surfaces.js');
    const was = surfaceQuality(); setSurfaceQuality('low');
    try {
      const o = newObject('sheet', { id: 'S' }); applyChoice(o, 'material', 'plywood');
      const m = buildObject(o).children[0].material;
      if (m.map || m.bumpMap || m.userData.surface !== 'plywood') throw new Error('textures on a weak device');
    } finally { setSurfaceQuality(was); }
  });
  await test('surfaces: the 3D view lights parts with studio reflections', () => {
    const host = document.getElementById('host');
    const view = new Viewport(host, { onSelect() {}, onTransformEnd() {} });
    const env = view.scene.environment; view.dispose();
    if (!env) throw new Error('no environment map: metals reflect nothing');
  });
  await test('library: data files stay under 300 KB, 75 KB gzipped', async () => {
    const files = ['index', 'builders', 'materials', ...LIBRARY_FILES];
    let raw = '';
    for (const f of files) raw += await (await fetch(`../js/editor/library/${f}.js`)).text();
    const gz = (await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()).byteLength;
    if (raw.length > 300 * 1024 || gz > 75 * 1024) throw new Error(`${Math.round(raw.length / 1024)} KB raw, ${Math.round(gz / 1024)} KB gzipped`);
    return `${Math.round(raw.length / 1024)} KB raw, ${Math.round(gz / 1024)} KB gzipped`;
  });
  await test('library: existing parts sit in groups, and the working ones in Popular', () => {
    for (const t of ['motor_bo', 'servo', 'ultrasonic', 'arduino', 'led']) if (CATALOG[t].group !== 'popular' || !worksInTest(CATALOG[t])) throw new Error(t);
    for (const t of ['wheel', 'caster', 'plate', 'battery']) if (!LIBRARY_GROUPS.some((g) => g.id === CATALOG[t].group)) throw new Error(`${t} has no group`);
    if (worksInTest(CATALOG.cap_screw)) throw new Error('a screw does not work in Test');
  });
  for (const [section, items] of Object.entries(COVERAGE)) {
    await test(`library coverage: ${section}`, () => {
      const missing = [];
      for (const [name, ref] of items) {
        const [kind, rest] = ref.split(':');
        if (kind === 'material') { if (!MATERIALS[rest]) missing.push(name); continue; }
        if (kind === 'supply') { if (!PL.SUPPLIES[rest] && !PL.TOOLS[rest]) missing.push(name); continue; }
        const d = CATALOG[kind];
        if (!d) { missing.push(name); continue; }
        if (rest) { const [k, v] = rest.split('='); if (!choice(d, k)?.[3].some((c) => String(c[0]) === v)) missing.push(`${name} (${rest})`); }
      }
      if (missing.length) throw new Error(`${missing.length} missing: ${missing.slice(0, 12).join(', ')}`);
      return `${items.length} items`;
    });
  }
  await test('parts list: library parts are bought with their size; tools and supplies follow the parts', () => {
    const s1 = pick(pick(newObject('cap_screw'), 'size', 'M3'), 'length', 10), s2 = pick(pick(newObject('cap_screw'), 'size', 'M3'), 'length', 10);
    const content = { version: '1.1', objects: [s1, s2, newObject('arduino')] };
    const list = PL.partsList(content);
    const row = list.buy.find((r) => r.label === 'Socket-head cap screw');
    if (!row || row.count !== 2 || row.detail !== 'M3 × 10 mm') throw new Error(JSON.stringify(list.buy));
    const ts = PL.toolsFor(content);
    if (!ts.tools.includes('2.5 mm hex key')) throw new Error(`tools: ${ts.tools.join(', ')}`);
    if (!PL.partsListText(list, ts).includes('Tools and supplies')) throw new Error('no Tools and supplies section');
  });
}

// ---------------------------------------------------------------- report
const pass = results.filter((r) => r.ok).length;
out.innerHTML = `${pass}/${results.length} passed\n\n` + results.map((r) => `<span class="${r.ok ? 'pass' : 'fail'}">${r.ok ? 'PASS' : 'FAIL'}</span> ${r.name}${r.detail ? `  —  ${String(r.detail).replace(/</g, '&lt;')}` : ''}`).join('\n');
window.__results = results;
document.title = `${pass}/${results.length}`;
