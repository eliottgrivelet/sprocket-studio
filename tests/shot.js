// Screenshot helper: shot.html?title=Spinner&mode=sim&path=/community&wait=3000
const q = new URLSearchParams(location.search);
window.confirm = () => true;
await import('../js/main.js');
const P = await import('../js/data/projects.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(400);
if (q.get('path')) location.hash = '#' + q.get('path');
if (q.get('title')) {
  const p = (await P.listCommunity()).find((x) => x.title.includes(q.get('title')));
  location.hash = `#/view/${p.id}`;
  for (let i = 0; i < 100 && !document.querySelector('.ed canvas'); i++) await sleep(100);
  const mode = q.get('mode');
  if (mode) [...document.querySelectorAll('.modes button')].find((b) => b.textContent.toLowerCase().includes(mode))?.click();
  if (q.get('tab')) { await sleep(300); [...document.querySelectorAll('.tabs button')].find((b) => b.textContent.includes(q.get('tab')))?.click(); }
  if (q.get('select')) { await sleep(200); [...document.querySelectorAll('.olist > div')].find((d) => d.textContent.includes(q.get('select')))?.click(); }
}
if (q.get('print')) {
  // Print tab demo: every printable part + one imported sample file
  const { auth } = await import('../js/data/db.js');
  const { newObject, CATALOG } = await import('../js/editor/catalog.js');
  const { importFromUrl, SAMPLES } = await import('../js/editor/importer.js');
  await auth.signUp({ name: 'Shot', email: `shot${Date.now()}@x.io`, password: 'password123' }).catch(() => {});
  const meta = await importFromUrl(SAMPLES[+q.get('print')] ? SAMPLES[+q.get('print')].url : SAMPLES[1].url);
  const types = Object.values(CATALOG).filter((d) => d.printable).map((d) => d.type);
  const objects = types.map((t, i) => newObject(t, { id: `p${i}`, position: { x: ((i % 4) - 1.5) * 0.06, y: 0.012, z: Math.floor(i / 4) * 0.07 - 0.03 } }));
  objects.push(newObject('custom', { id: 'imp', name: meta.name, position: { x: 0.03, y: 0.03, z: -0.1 }, params: { asset: meta.id, unit: meta.unit, scale: 0.3 } }));
  const row = await P.createProject({ title: 'Print shop', content: { version: '1.1', objects } });
  location.hash = `#/project/${row.id}`;
  for (let i = 0; i < 100 && !document.querySelector('.ed canvas'); i++) await sleep(100);
  await sleep(300);
  document.querySelector('.print-toggle[aria-expanded="false"]')?.click(); // open the 3D printing drop-down
  await sleep(200);
  [...document.querySelectorAll('.olist > div')].find((d) => d.textContent.includes(q.get('select') || meta.name))?.click();
}
if (q.get('gadgets')) { // OLED + knob + encoder motor, running in the simulator
  const { auth } = await import('../js/data/db.js');
  const { newObject } = await import('../js/editor/catalog.js');
  const { SKETCHES } = await import('../js/editor/sketches.js');
  await auth.signUp({ name: 'Shot', email: `shot${Date.now()}@x.io`, password: 'password123' }).catch(() => {});
  const p = (x, y, z) => ({ x, y, z });
  const objects = [
    newObject('plate', { id: 'B', position: p(0, 0.003, 0), params: { x: 0.12, y: 0.006, z: 0.09 } }),
    newObject('arduino', { id: 'U', position: p(-0.025, 0.0068, 0.01) }),
    newObject('oled', { id: 'D', position: p(0.035, 0.0068, 0.02), rotation: p(-20, 0, 0) }),
    newObject('potentiometer', { id: 'P', position: p(0.035, 0.009, -0.02) }),
    newObject('motor_enc', { id: 'M', position: p(0.0, 0.019, -0.03) }),
  ];
  const electronics = { controller: 'U', connections: { D: { SDA: 18, SCL: 19 }, P: { SIG: 14 }, M: { IN1: 5, IN2: 6, A: 2, B: 4 } }, code: SKETCHES.oled.code, codeMode: 'code' };
  const row = await P.createProject({ title: 'Gadgets', content: { version: '1.1', objects, electronics } });
  location.hash = `#/project/${row.id}`;
  for (let i = 0; i < 100 && !document.querySelector('.ed canvas'); i++) await sleep(100);
  await sleep(300);
  [...document.querySelectorAll('.modes button')].find((b) => b.textContent.includes(q.get('mode') || 'SIMULATE'))?.click();
}
if (q.get('claw')) { // stepper + gripper demo
  const { auth } = await import('../js/data/db.js');
  const { newObject } = await import('../js/editor/catalog.js');
  await auth.signUp({ name: 'Shot', email: `shot${Date.now()}@x.io`, password: 'password123' }).catch(() => {});
  const p = (x, y, z) => ({ x, y, z });
  const objects = [
    newObject('plate', { id: 'B', position: p(0, 0.003, 0), params: { x: 0.14, y: 0.006, z: 0.1 } }),
    newObject('box', { id: 'post', name: 'Post', position: p(-0.012, 0.04, 0), params: { x: 0.01, y: 0.068, z: 0.03 }, color: '#94a3b8' }),
    newObject('stepper', { id: 'S', position: p(0, 0.08, 0) }),
    newObject('gripper', { id: 'G', position: p(0.04, 0.03, -0.026), attach: { to: 'S' } }),
    newObject('box', { id: 'X', name: 'Block', position: p(0.04, 0.016, 0), params: { x: 0.02, y: 0.02, z: 0.02 }, color: '#f59e0b' }),
    newObject('arduino', { id: 'U', position: p(-0.04, 0.0068, 0.02) }),
  ];
  const row = await P.createProject({ title: 'Claw', content: { version: '1.1', objects } });
  location.hash = `#/project/${row.id}`;
  for (let i = 0; i < 100 && !document.querySelector('.ed canvas'); i++) await sleep(100);
  await sleep(300);
  [...document.querySelectorAll('.olist > div')].find((d) => d.textContent.includes(q.get('select') || 'Gripper'))?.click();
}
if (q.get('tv')) { // Thingiverse window (run against the mock server on :5175)
  const click = (el) => el?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  click(document.querySelector('.print-toggle[aria-expanded="false"]')); await sleep(100);
  click([...document.querySelectorAll('.tv-open')][0]);
  for (let i = 0; i < 50 && !document.querySelector('.tv-body input[placeholder^="Search"]'); i++) await sleep(100);
  const s = document.querySelector('.tv-body input[placeholder^="Search"]');
  s.value = 'gear'; s.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  for (let i = 0; i < 50 && !document.querySelector('.tv-card'); i++) await sleep(100);
  if (q.get('tv') === 'thing') { click(document.querySelector('.tv-card')); await sleep(1500); }
}
await sleep(+(q.get('wait') || 1500));
document.title = 'READY';
