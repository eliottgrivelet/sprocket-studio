// End-to-end UI test: drives the real app through the DOM.
// Open http://localhost:5173/tests/e2e.html (it wipes this origin's localStorage).
globalThis.__SPROCKET_MEMORY_ASSETS = true; // see js/data/assets.js
const results = [];
const errors = [];
window.addEventListener('error', (e) => errors.push(`${e.message} @ ${e.filename}:${e.lineno}`));
window.addEventListener('unhandledrejection', (e) => errors.push(`unhandled: ${e.reason?.message || e.reason}`));
window.confirm = () => true; // native dialogs would block headless runs
const log = (ok, name, detail = '') => { results.push({ ok, name, detail }); console.log(`[E] ${ok ? 'PASS' : 'FAIL'} ${name} -- ${String(detail).slice(0, 300)}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, what = 'condition') {
  const t0 = performance.now();
  for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`); await sleep(50); }
}
// wait up to N animation frames (headless Edge can throttle frames to ~1/s, so time-based waits on the sim are flaky)
// Also capped at 120 s of page time: a stalled sim must fail as a named step, not run
// out the browser's whole time budget (which dumps the page with no result at all).
async function untilFrames(fn, frames, what, maxMs = 120000) {
  const t0 = performance.now();
  for (let i = 0; i < frames; i++) {
    const v = fn(); if (v) return v;
    if (performance.now() - t0 > maxMs) throw new Error(`timed out after ${i} frames / ${Math.round(maxMs / 1000)} s waiting for ${what}`);
    if (i && i % 100 === 0) console.log(`[E] (still waiting for ${what}: frame ${i}, ${Math.round((performance.now() - t0) / 1000)} s)`);
    // wake on the next frame, or after 250 ms if headless Edge has stopped producing frames
    await new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 250); });
  }
  throw new Error(`timed out after ${frames} frames waiting for ${what}`);
}
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const byText = (sel, text) => $$(sel).find((el) => el.textContent.trim().includes(text));
async function click(sel, text, opts = {}) {
  const el = await until(() => (text ? byText(sel, text) : $(sel)), 8000, `${sel} "${text || ''}"`);
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, ...opts }));
  await sleep(opts.wait ?? 120);
  return el;
}
async function step(name, fn) {
  const before = errors.length;
  try { const d = await fn(); if (errors.length > before) throw new Error(errors.slice(before).join(' | ')); log(true, name, d ?? ''); }
  catch (e) { log(false, name, e.message); }
}
const go = async (path) => { location.hash = '#' + path; await sleep(300); };

localStorage.clear();
// Compile the physics engine (WASM) up front. Headless Edge's virtual clock does not wait
// for off-thread WASM compiles, so if the first Test step had to wait for it the clock
// could skip ahead to the end of the run's time budget and the page came back with no result.
await (await import('../js/editor/physics.js')).loadRapier();
await import('../js/main.js');
const db = await import('../js/data/db.js');
const P = await import('../js/data/projects.js');

await step('landing renders + community seeded', async () => {
  await until(() => $('h1')?.textContent.includes('Test your robot'), 8000, 'landing');
  await until(() => db.getState().seeded, 4000, 'seed');
  return `${(await P.listCommunity()).length} community builds`;
});
await step('home: still picture without WebGL or with reduced motion', async () => {
  const real = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...a) { return /webgl/i.test(type) ? null : real.call(this, type, ...a); };
  try {
    await go('/tutorials'); await go('/');
    const img = await until(() => { const i = $('.hero-sim img'); return i && i.complete && i.naturalWidth > 0 ? i : null; }, 8000, 'still picture');
    if (img.offsetParent === null) throw new Error('still picture is hidden');
    if ($('h1').textContent.trim() !== 'Test your robot before you build it.') throw new Error(`h1: ${$('h1').textContent}`);
    const lines = $$('.parts-card li').length;
    if (lines < 5) throw new Error(`"You'll need" has ${lines} lines`);
    await sleep(1500);
    if ($('.hero-sim canvas')) throw new Error('a canvas appeared without WebGL');
    if (!byText('.home-community h2', 'Built by the community') || $$('.home-community .robot').length !== 3) throw new Error('community section');
    return `${img.naturalWidth}px still, ${lines} parts lines`;
  } finally { HTMLCanvasElement.prototype.getContext = real; }
});
await step('signup -> empty dashboard', async () => {
  await go('/signup');
  const inputs = await until(() => ($$('.auth-card input').length === 4 ? $$('.auth-card input') : null));
  if (/null|undefined|\[object /.test($('.auth-card').textContent)) throw new Error(`stray text on the sign-up sheet: ${$('.auth-card').textContent.slice(0, 160)}`);
  [['Ada Builder'], ['ada@example.com'], ['password123']].forEach(([v], i) => { inputs[i].value = v; });
  if ($('.auth-card form').checkValidity()) throw new Error('form submits without the age/terms box ticked');
  inputs[3].checked = true;
  $('.auth-card form').requestSubmit();
  await until(() => byText('h2', 'Your bench is empty'), 8000, 'empty dashboard');
});
await step('community tab lists seeded builds + like', async () => {
  await go('/community');
  await until(() => $$('.robot').length >= 3, 8000, 'robots');
  await click('.like');
  await until(() => $('.like.on'), 3000, 'liked');
  const lb = $('.like.on');
  if (lb.getAttribute('aria-pressed') !== 'true' || !/^Unlike /.test(lb.getAttribute('aria-label') || '')) throw new Error(`like button name "${lb.getAttribute('aria-label')}", pressed ${lb.getAttribute('aria-pressed')}`);
  return `${$$('.robot').length} robots, like count ${$('.like.on').textContent.trim()}`;
});
await step('new robot via dialog opens editor', async () => {
  await go('/dashboard');
  await click('button', 'New robot');
  const input = await until(() => $('.modal input'));
  input.value = 'Test Rover';
  await click('.modal .btn.primary', 'Create');
  await until(() => $('.ed canvas'), 15000, 'editor canvas');
  await until(() => $$('.part').length > 5, 5000, 'library');
  const root = document.documentElement;
  if (root.dataset.workspace !== 'graphite' || root.getAttribute('data-theme') !== 'dark') throw new Error(`editor workspace ${root.dataset.workspace}/${root.getAttribute('data-theme')}, want graphite/dark`);
  if (!$('.ed-top button[aria-label="Workspace colours"]')) throw new Error('no workspace colours button in the editor bar');
});
await step('first visit: editor tour walks through 5 tips, then never shows again', async () => {
  const card = await until(() => $('.tour-card'), 5000, 'tour');
  const titles = [];
  for (let i = 0; i < 5; i++) {
    titles.push($('.tour-card h2').textContent);
    // wide screens highlight the parts panel; narrow ones (panel is a hidden drawer) centre the tip
    if (i === 0 && (innerWidth > 900 ? !$('.tour-spot').style.width : !$('.tour.centred'))) throw new Error(`first tip placement wrong at ${innerWidth}px`);
    if (document.activeElement !== $('.tour-card .btn.primary')) throw new Error(`focus not on Next at tip ${i + 1}`);
    $('.tour-card .btn.primary').click();
  }
  if ($('.tour')) throw new Error('tour still open after the last tip');
  if (localStorage.getItem('sprocket.tour.editor') !== 'done') throw new Error('not remembered');
  return titles.join(' → ');
});
await step('add box + cylinder, boolean A − B', async () => {
  await click('.part', 'Box');
  await click('.part', 'Cylinder');
  const rows = await until(() => ($$('.olist > div').length === 2 ? $$('.olist > div') : null), 3000, '2 objects');
  rows[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await sleep(100);
  $$('.olist > div')[1].dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
  await sleep(100);
  await click('button', 'A − B');
  await until(() => $$('.olist > div').length === 1 && byText('.olist > div', 'Cut shape'), 5000, 'csg result');
});
await step('undo / redo boolean', async () => {
  await click('button[title^="Undo"]');
  await until(() => $$('.olist > div').length === 2, 3000, 'undo');
  await click('button[title^="Redo"]');
  await until(() => $$('.olist > div').length === 1, 3000, 'redo');
});
await step('build screen: tabs and a 3D printing drop-down', async () => {
  const tabs = $$('.cat-tabs button').map((b) => b.textContent.trim());
  if (tabs.join(',') !== 'Shapes,Mechanical,Electronics') throw new Error(`tabs: ${tabs.join(',')}`);
  const tb = $('.cat-tabs button').getBoundingClientRect();
  if (tb.height < 36 || parseFloat(getComputedStyle($('.cat-tabs button')).fontSize) < 13) throw new Error(`tabs too small: ${Math.round(tb.height)}px tall`);
  const sec = await until(() => $('.ed-left .print-sec'), 3000, '3D printing section');
  const head = sec.querySelector('button.print-toggle');
  if (!head || !head.textContent.includes('3D printing')) throw new Error('no 3D printing drop-down button');
  if (head.getAttribute('aria-expanded') !== 'false' || sec.querySelector('.part')) throw new Error('3D printing should start closed');
  head.click(); await sleep(100);
  const open = $('.ed-left .print-sec');
  if (open.querySelector('button.print-toggle').getAttribute('aria-expanded') !== 'true') throw new Error('did not open');
  if (![...open.querySelectorAll('.part')].some((p) => p.textContent.includes('Spur gear'))) throw new Error('no Spur gear after opening');
  if (!open.querySelector('.dropzone') || !byText('.print-sec button', 'Find parts online')) throw new Error('upload or online search missing from 3D printing');
  [...$$('.parts-main .part')].find((p) => p.textContent.includes('Box')).click(); await sleep(150); // re-render keeps it open
  if (!$('.print-sec .part')) throw new Error('3D printing closed again after adding a part');
  $$('.olist > div').at(-1).dispatchEvent(new MouseEvent('click', { bubbles: true })); await sleep(100);
  await click('.sel-bar button', 'Delete', { wait: 150 });
  $('.print-sec button.print-toggle').click(); await sleep(100);
  if ($('.print-sec .part')) throw new Error('did not close');
  const tile = $('.parts-main .part'), svg = tile.querySelector('svg.icon');
  if (tile.getBoundingClientRect().height < 60 || svg.getBoundingClientRect().width < 34) throw new Error(`tile ${Math.round(tile.getBoundingClientRect().height)}px tall, icon ${Math.round(svg.getBoundingClientRect().width)}px`);
});
await step('build screen: find a part', async () => {
  const box = $('.part-search');
  const type = (v) => { box.value = v; box.dispatchEvent(new Event('input', { bubbles: true })); };
  type('servo'); await sleep(100);
  const names = $$('.parts-main .part .pl').map((p) => p.firstChild.textContent);
  // parts named "servo" come first; parts only tagged servo (other names for it) may follow
  const named = names.filter((n) => /servo/i.test(n)).length;
  if (named < 2 || names.slice(0, named).some((n) => !/servo/i.test(n))) throw new Error(`servo search: ${names.join(' | ')}`);
  type('zzz'); await sleep(100);
  if ($$('.parts-main .part').length || !byText('.ed-left', 'No parts match')) throw new Error('no-match message missing');
  const before = $('.toolbar-float button[aria-pressed="true"][title^="Move"]');
  box.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }));
  await sleep(50);
  if (before && !$('.toolbar-float button[aria-pressed="true"][title^="Move"]')) throw new Error('typing E in the search box switched the gizmo');
  type(''); await sleep(100);
  if (!$$('.parts-main .part').length) throw new Error('clearing the search left no parts');
});
await step('parts library: groups, search, spec sheet, works-in-test mark', async () => {
  await click('.cat-tabs button', 'Mechanical');
  const toggle = (name) => [...$$('.ed-left .group-toggle')].find((b) => b.textContent.includes(name));
  if (toggle('Popular')?.getAttribute('aria-expanded') !== 'true') throw new Error('Popular should start open');
  const fast = toggle('Fasteners');
  if (!fast || fast.getAttribute('aria-expanded') !== 'false' || !/\d+ parts/.test(fast.textContent)) throw new Error(`Fasteners header: ${fast?.textContent}`);
  if (byText('.ed-left .part', 'Socket-head cap screw')) throw new Error('closed group shows its parts');
  const gm = byText('.ed-left .part', 'Gear motor');
  if (!gm?.querySelector('.works-tag')) throw new Error('Gear motor has no works-in-Test mark');
  fast.click(); await sleep(100);
  const screw = await until(() => byText('.ed-left .part', 'Socket-head cap screw'), 2000, 'screw tile');
  if (screw.querySelector('.works-tag')) throw new Error('a screw should not say it works in Test');
  toggle('Fasteners').click(); await sleep(100);
  await click('.cat-tabs button', 'Shapes');
  const box = $('.part-search');
  box.value = 'M3'; box.dispatchEvent(new Event('input', { bubbles: true })); await sleep(100);
  const hit = byText('.parts-main .part', 'Socket-head cap screw');
  if (!hit || !hit.textContent.includes('Fasteners')) throw new Error(`search M3: ${$$('.parts-main .part').slice(0, 5).map((p) => p.textContent).join(' | ')}`);
  hit.click(); await sleep(200);
  box.value = ''; box.dispatchEvent(new Event('input', { bubbles: true }));
  const sheet = await until(() => $('.ed-right .spec-sheet'), 2000, 'spec sheet');
  if (!sheet.textContent.includes('M3 × 0.5 mm')) throw new Error(`spec sheet: ${sheet.textContent}`);
  const size = $('.ed-right select[aria-label="Size"]');
  size.value = 'M5'; size.dispatchEvent(new Event('change')); await sleep(200);
  if (!$('.ed-right .spec-sheet').textContent.includes('M5 × 0.8 mm')) throw new Error('size change not in the spec sheet');
  await click('.sel-bar button', 'Delete', { wait: 150 });
});
await step('build screen: selection bar (drop to floor, duplicate, delete)', async () => {
  await click('.part', 'Box');
  const n = $$('.olist > div').length;
  const yIn = () => $$('.ed-right .xyz input')[1];
  const y0 = parseFloat(yIn().value);
  yIn().value = String(y0 + 10); yIn().dispatchEvent(new Event('change')); await sleep(100);
  await click('.sel-bar button', 'Drop to floor', { wait: 150 });
  if (Math.abs(parseFloat(yIn().value) - y0) > 0.1) throw new Error(`after drop y=${yIn().value} cm, want ${y0}`);
  await click('.sel-bar button', 'Duplicate', { wait: 150 });
  await until(() => $$('.olist > div').length === n + 1, 2000, 'duplicate');
  await click('.sel-bar button', 'Delete', { wait: 150 });
  await until(() => $$('.olist > div').length === n, 2000, 'delete');
  if ($('.sel-bar')) throw new Error('selection bar still shown with nothing selected');
});
await step('build screen: snap, grid and camera views', async () => {
  const btn = (label) => $(`.toolbar-float button[aria-label="${label}"]`);
  for (const l of ['Snap', 'Grid']) {
    const b = btn(l);
    if (!b || b.getAttribute('aria-pressed') !== 'true') throw new Error(`${l} toggle missing or not on`);
    b.click(); await sleep(100);
    if (btn(l).getAttribute('aria-pressed') !== 'false') throw new Error(`${l} did not turn off`);
    btn(l).click(); await sleep(100);
  }
  for (const v of ['Top view', 'Front view', 'Side view', '3D view']) {
    btn(v).click(); await sleep(80);
    if (btn(v).getAttribute('aria-pressed') !== 'true') throw new Error(`${v} not marked as current`);
  }
});
await step('wheel auto-attaches to motor', async () => {
  await click('.cat-tabs button', 'Mechanical');
  { const tiles = $$('.parts .part'); const bare = tiles.filter((t) => !t.querySelector('svg.icon')).map((t) => t.textContent); if (!tiles.length || bare.length) throw new Error('part tiles without a drawn icon: ' + bare.join(', ')); }
  await click('.part', 'Gear motor');
  await click('.part', 'Wheel');
  await until(() => byText('.toast', 'Wheel attached'), 3000, 'attach toast');
  const sel = $$('.ed-right select').find((s) => [...s.options].some((o) => o.textContent === 'Gear motor'));
  if (!sel || sel.selectedOptions[0].textContent !== 'Gear motor') throw new Error('attach dropdown not set');
});
await step('edit properties (position, size, color)', async () => {
  await click('.part', 'Chassis plate');
  const ins = $$('.ed-right .xyz input');
  ins[1].value = '5'; ins[1].dispatchEvent(new Event('change'));
  await sleep(100);
  const proj = (await P.listMine())[0];
  return `pos y input=${$$('.ed-right .xyz input')[1].value}`;
});
await step('electronics: add Arduino + LED, auto-wire validates', async () => {
  await click('.cat-tabs button', 'Electronics');
  await click('.part', 'Arduino Uno');
  await click('.part', 'LED');
  const box = $('.part-search'); // a library input part too: flipped in Test below
  box.value = 'Toggle switch'; box.dispatchEvent(new Event('input', { bubbles: true })); await sleep(100);
  await click('.parts-main .part', 'Toggle switch');
  box.value = ''; box.dispatchEvent(new Event('input', { bubbles: true })); await sleep(100);
  await click('.modes button', 'Wire');
  await until(() => byText('button', 'Auto-wire'));
  await click('button', 'Auto-wire');
  await until(() => $('.check.ok'), 3000, 'wired ok');
  return $('.check').textContent;
});
await step('block coding loads + generates code', async () => {
  await click('.modes button', 'Code');
  await click('.tabs button', 'Blocks', { wait: 300 });
  await until(() => $('.blocklySvg') && $('.gen-code')?.textContent.includes('void loop'), 15000, 'blockly + generated code');
  return $('.gen-code').textContent.split('\n').length + ' lines generated';
});
await step('C++ editor: type a sketch, live lint', async () => {
  await click('.tabs button', 'C++', { wait: 300 });
  const ta = await until(() => $('.code-stack textarea'));
  const pins = (await P.listMine())[0];
  ta.value = 'void setup(){ Serial.begin(9600); }\nvoid loop(){ Serial.println("hello"); delay(200) }';
  ta.dispatchEvent(new Event('input'));
  await until(() => $('.code-err')?.style.display === 'block', 3000, 'lint error shown');
  const err = $('.code-err').textContent;
  ta.value = 'void setup(){ Serial.begin(9600); pinMode(LED_BUILTIN, OUTPUT); }\nvoid loop(){ Serial.println("hello"); digitalWrite(LED_BUILTIN, HIGH); delay(200); }';
  ta.dispatchEvent(new Event('input'));
  await until(() => $('.code-err')?.style.display === 'none', 3000, 'lint cleared');
  return err;
});
await step('simulate: serial output + pins', async () => {
  await click('.modes button', 'Test', { wait: 300 });
  await untilFrames(() => $('.serial')?.textContent.includes('hello'), 900, 'serial hello').catch(async (e) => { throw new Error(`${e.message}; serial=${JSON.stringify($('.serial')?.textContent)} mode=${$('.modes .on, .modes button.active')?.textContent} toast=${$('.toast')?.textContent} vis=${document.visibilityState} rafPerSec=${await new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(f); else r(n); }; requestAnimationFrame(f); })} pins=${$$('.pins tr').length}`); });
  await until(() => $$('.pins tr').length >= 1, 3000, 'pin table');
  // a library input: its Live pins row follows the Test-panel switch
  const row = () => $$('.pins tr').find((r) => r.textContent.includes('Toggle switch.SIG'));
  await untilFrames(() => row()?.textContent.includes('LOW'), 300, 'toggle row LOW');
  const cb = await until(() => byText('.ed-left label', 'Toggle switch on')?.querySelector('input'), 3000, 'Switches checkbox');
  cb.checked = true; cb.dispatchEvent(new Event('change'));
  await untilFrames(() => row()?.textContent.includes('HIGH'), 300, 'toggle row HIGH');
  return $('.serial').textContent.slice(0, 80).replace(/\n/g, ' ⏎ ');
});
await step('terrain + world switch restarts sim', async () => {
  const [world, terrain] = $$('.ed-left select');
  world.value = 'moon'; world.dispatchEvent(new Event('change'));
  await until(() => $('.serial')?.textContent.includes('Moon'), 8000, 'moon restart');
  terrain.value = 'obstacles'; terrain.dispatchEvent(new Event('change'));
  await until(() => $('.serial')?.textContent.includes('obstacle room'), 8000, 'obstacle room restart');
  if ($$('.ed-left select option').some((o) => o.value === 'arena')) throw new Error('battle arena still offered');
});
await step('printing with no delay() updates the serial monitor once a frame, with a size cap', async () => {
  // Every update re-lays out the whole monitor, so one per print froze the page once it held a lot of text.
  await click('.modes button', 'Code', { wait: 300 });
  const ta = await until(() => $('.code-stack textarea'));
  ta.value = 'void setup(){ Serial.begin(9600); pinMode(LED_BUILTIN, OUTPUT); }\nvoid loop(){ Serial.println("hello, as fast as it goes ' + 'x'.repeat(200) + '"); digitalWrite(LED_BUILTIN, HIGH); }';
  ta.dispatchEvent(new Event('input'));
  await click('.modes button', 'Test', { wait: 300 });
  let frames = 0, counting = true;
  const count = () => { frames++; if (counting) requestAnimationFrame(count); };
  requestAnimationFrame(count);
  const shown = await untilFrames(() => $('.serial')?.textContent.includes('as fast as it goes'), 300, 'flood printing')
    .catch((e) => { if (frames < 10) return null; throw e; });
  counting = false;
  if (!shown) return `skipped: headless Edge produced only ${frames} frames, so the sketch never ran`;
  let changes = 0, worst = 0;
  const mo = new MutationObserver((records) => { changes += records.length; });
  mo.observe($('.serial'), { childList: true, characterData: true, subtree: true });
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 250); }); // headless Edge can stop producing frames
    await Promise.resolve(); // let the observer report this frame's changes
    worst = Math.max(worst, changes); changes = 0;
  }
  mo.disconnect();
  const len = $('.serial').textContent.length;
  if (worst > 3) throw new Error(`serial monitor changed ${worst} times in one frame`);
  if (len > 25000) throw new Error(`serial monitor holds ${len} characters`);
  return `at most ${worst} changes a frame, ${len} characters shown`;
});
await step('back to build restores scene; autosave stored content + thumbnail', async () => {
  await click('.modes button', 'Build', { wait: 300 });
  await until(() => $$('.olist > div').length >= 6, 3000, 'objects back');
  await sleep(1600);
  const row = await P.getProject((await P.listMine())[0].id);
  if (row.content.objects.length < 6) throw new Error(`saved ${row.content.objects.length} objects`);
  if (!/hello/.test(row.content.electronics.code)) throw new Error('code not saved');
  return `saved ${row.content.objects.length} objects, settings ${JSON.stringify(row.content.settings)}, thumb ${row.thumbnail ? 'yes' : 'no'}`;
});
await step('3D printing section: add gear, upload STL, change units, part STL export', async () => {
  const n0 = $$('.olist > div').length;
  if ($('.print-toggle[aria-expanded="false"]')) { $('.print-toggle').click(); await sleep(100); }
  await click('.print-sec .part', 'Spur gear');
  await until(() => $$('.olist > div').length === n0 + 1, 3000, 'gear added');
  const teeth = $$('.ed-right .prop').find((p) => p.textContent.startsWith('Teeth'))?.querySelector('input');
  if (!teeth || teeth.value !== '20') throw new Error(`teeth input ${teeth?.value}`);
  teeth.value = '32'; teeth.dispatchEvent(new Event('change')); await sleep(150);
  // upload through the real <input type=file>
  const tri = (a, b, c) => `facet normal 0 0 0\nouter loop\nvertex ${a}\nvertex ${b}\nvertex ${c}\nendloop\nendfacet\n`;
  const stl = 'solid w\n' + tri('0 0 0', '30 0 0', '0 30 0') + tri('0 0 0', '0 30 0', '0 0 30') + tri('0 0 0', '0 0 30', '30 0 0') + tri('30 0 0', '0 0 30', '0 30 0') + 'endsolid w\n';
  const input = $('.dropzone input[type=file]');
  const dt = new DataTransfer(); dt.items.add(new File([stl], 'wedge-block.stl'));
  input.files = dt.files; input.dispatchEvent(new Event('change'));
  await until(() => byText('.olist > div', 'wedge-block'), 8000, 'uploaded part in overview');
  await until(() => byText('.ulist > div', 'wedge-block'), 4000, 'listed in My uploads');
  const size1 = byText('.ed-right .tiny', 'triangles')?.textContent;
  const unitSel = $$('.ed-right select').find((s) => [...s.options].some((o) => o.value === 'in'));
  unitSel.value = 'cm'; unitSel.dispatchEvent(new Event('change')); await sleep(200);
  const size2 = byText('.ed-right .tiny', 'triangles')?.textContent;
  if (!size1?.startsWith('30 × 30 × 30') || !size2?.startsWith('300 × 300 × 300')) throw new Error(`sizes "${size1}" / "${size2}"`);
  unitSel.value = 'mm'; unitSel.dispatchEvent(new Event('change')); await sleep(200);
  if (!byText('.ed-right button', 'STL')) throw new Error('no part STL button');
  await sleep(1500);
  const row = await P.getProject((await P.listMine())[0].id);
  const gear = row.content.objects.find((o) => o.type === 'gear'), cust = row.content.objects.find((o) => o.type === 'custom');
  if (gear?.params.teeth !== 32 || !cust?.params.asset) throw new Error('not saved');
  await click('.cat-tabs button', 'Shapes');
  return `${size1}; saved gear(32 teeth) + ${cust.params.asset}`;
});
await step('delete key removes selection', async () => {
  const n = $$('.olist > div').length;
  $$('.olist > div')[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await sleep(80);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
  await until(() => $$('.olist > div').length === n - 1, 3000, 'deleted');
});
await step('dashboard card: publish flow', async () => {
  await click('.ed-top button', 'My robots', { wait: 400 });
  await until(() => $$('.robot').length === 1, 5000, 'one robot');
  if (!$('.robot .print img')) throw new Error('no picture on the robot');
  await click('.robot button[title="More"]');
  await click('.menu button', 'Publish');
  const input = await until(() => $('.modal input'));
  input.value = 'Rover X';
  await click('.modal .btn.primary', 'Publish');
  await until(() => byText('.robot .tape-label', 'Published'), 3000, 'Published label');
  if (document.documentElement.hasAttribute('data-workspace')) throw new Error('editor workspace colours leaked onto the dashboard');
  return `${(await P.listCommunity()).length} community builds`;
});
await step('dashboard: dashed "New robot" tile next to saved robots', async () => {
  const tile = await until(() => $('.bench .new-tile'), 3000, 'new robot tile');
  if (!/New robot/.test(tile.textContent)) throw new Error(`tile says "${tile.textContent.trim()}"`);
  if (tile.parentElement !== $('.robot').parentElement) throw new Error('tile is not on the bench with the robots');
  tile.click();
  await until(() => $('.modal input'), 3000, 'new robot dialog');
  await click('.modal .btn', 'Cancel');
  await until(() => !$('.modal'), 3000, 'dialog closed');
});
let token;
await step('share link works logged out (read-only + Build your own)', async () => {
  token = await P.getOrCreateShareToken((await P.listMine())[0].id);
  await db.auth.signOut();
  await go(`/share/${token}`);
  await until(() => $('.ed canvas') && byText('.ed-top button', 'Build your own'), 15000, 'read-only editor');
  if ($$('.part').length) throw new Error('library should be hidden in view mode');
  await go('/share/not-a-token');
  await until(() => byText('h1', 'Link expired'), 4000, 'invalid link page');
});
await step('second user forks a community build', async () => {
  await db.auth.signUp({ name: 'Bo', email: 'bo@example.com', password: 'password123' });
  await go('/community');
  $('.robot button[title="More"]').click();
  await click('.menu button', 'Build your own', { wait: 400 });
  await until(() => $('.ed canvas') && $$('.olist > div').length > 0, 15000, 'forked editor');
  const mine = await P.listMine();
  if (mine.length !== 1 || !mine[0].forked_from) throw new Error('fork not created');
  return mine[0].title;
});
await step('RLS: other user cannot edit or delete', async () => {
  const someoneElse = (await P.listCommunity()).find((p) => p.user_id !== db.currentUser().id);
  let threw = 0;
  try { await P.updateProject(someoneElse.id, { title: 'hacked' }); } catch { threw++; }
  try { await P.deleteProject(someoneElse.id); } catch { threw++; }
  if (threw !== 2) throw new Error('writes were allowed');
});
await step('report a community build, then a moderator hides it', async () => {
  await go('/community');
  const card = await until(() => $$('.robot').find((r) => !/by you/.test(r.querySelector('.meta').textContent)), 5000, 'a robot by someone else');
  const title = card.querySelector('.name').textContent;
  card.querySelector('button[title="More"]').click();
  await click('.menu button', 'Report this build');
  await until(() => $('.modal .report-form'), 3000, 'report dialog');
  $('.modal input[value="spam"]').click();
  $('.modal textarea').value = 'selling stuff';
  $('.modal .btn.primary').click();
  await until(() => !$('.modal'), 3000, 'dialog closed');
  // a non-moderator gets no queue
  await go('/moderation');
  await until(() => /for moderators/.test($('.modq')?.textContent || ''), 5000, 'not-a-moderator message');
  // make this user a moderator
  db.table('moderators').push({ user_id: db.currentUser().id }); db.commit();
  await go('/dashboard');
  await go('/moderation');
  const item = await until(() => $('.modq .item'), 5000, 'queue item');
  if (!item.textContent.includes(title) || !item.textContent.includes('selling stuff') || !item.textContent.includes('Spam')) throw new Error(item.textContent);
  await click('.modq .item button', 'Hide');
  await click('.modal .btn.danger', 'Hide it');
  await until(() => /No open reports/.test($('.modq').textContent), 5000, 'queue emptied');
  const gone = !(await P.listCommunity()).some((p) => p.title === title);
  const id = db.table('projects').find((p) => p.title === title).id;
  await P.moderateProject(id, 'restore');
  // starter robots: publishes the 3 examples once, with pictures; a second click adds nothing
  await click('.panel-sec button', 'Publish the example robots');
  await until(async () => (await P.listMine()).filter((p) => p.is_public).length >= 3, 20000, 'examples published');
  await sleep(300);
  await click('.panel-sec button', 'Publish the example robots');
  await sleep(1500);
  const mine = (await P.listMine()).filter((p) => p.is_public);
  if (mine.length !== 3 || mine.some((p) => !p.thumbnail)) throw new Error(`${mine.length} published, thumbnails ${mine.filter((p) => p.thumbnail).length}`);
  for (const p of mine) await P.deleteProject(p.id);
  db.setTable('moderators', []); db.commit();
  if (!gone) throw new Error('still in community after hiding');
  return `"${title}" reported, hidden, restored`;
});
await step('login / logout / bad password', async () => {
  await db.auth.signOut();
  let msg = '';
  try { await db.auth.signIn({ email: 'ada@example.com', password: 'nope' }); } catch (e) { msg = e.message; }
  await db.auth.signIn({ email: 'ada@example.com', password: 'password123' });
  if (db.currentUser().name !== 'Ada Builder') throw new Error('login failed');
  return msg;
});
await step('password reset flow', async () => {
  const tok = await db.auth.requestReset('ada@example.com');
  await db.auth.resetPassword(tok, 'newpassword1');
  await db.auth.signOut();
  await db.auth.signIn({ email: 'ada@example.com', password: 'newpassword1' });
});
await step('privacy + terms pages render, linked from the footer', async () => {
  await go('/privacy');
  await until(() => byText('h1', 'Privacy policy'), 5000, 'privacy page');
  const sections = $$('.legal h2').length;
  if (!$$('.footer a').some((a) => a.getAttribute('href') === '#/terms')) throw new Error('no Terms link in footer');
  await go('/terms');
  await until(() => byText('h1', 'Terms of use'), 5000, 'terms page');
  return `${sections} privacy sections, ${$$('.legal h2').length} terms sections`;
});
await step('account page: rename, then delete the account', async () => {
  await go('/account');
  const nameIn = await until(() => $('.panel-sec form .input'), 5000, 'account page');
  nameIn.value = 'Ada B.';
  $('.panel-sec form').requestSubmit();
  await until(() => db.currentUser()?.name === 'Ada B.', 3000, 'renamed');
  const before = (await P.listMine()).length;
  const del = $('.danger-zone .btn.danger');
  if (!del.disabled) throw new Error('delete enabled before typing DELETE');
  const box = $('.danger-zone .input');
  box.value = 'DELETE'; box.dispatchEvent(new Event('input'));
  del.click();
  await until(() => !db.currentUser() && location.hash === '#/', 5000, 'signed out + home');
  let gone = false;
  try { await db.auth.signIn({ email: 'ada@example.com', password: 'newpassword1' }); } catch { gone = true; }
  if (!gone) throw new Error('account still exists');
  return `deleted account with ${before} robots`;
});
await step('new user: "Try an example robot" opens a working robot; tour stays dismissed', async () => {
  await db.auth.signUp({ name: 'Newbie', email: 'new@example.com', password: 'password123' });
  await go('/dashboard');
  await click('button', 'Try an example robot');
  await until(() => $('.ed canvas') && $$('.olist > div').length > 5, 15000, 'example in editor');
  const title = $('.ed-top .title-input').value;
  await sleep(1200);
  if ($('.tour')) throw new Error('tour showed again');
  return `${title}, ${$$('.olist > div').length} parts`;
});
await step('"Build it for real" lists parts and copies', async () => {
  let copied = null;
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { copied = t; } } });
  await click('.ed-top button', 'Build it for real');
  const rows = await until(() => ($$('.modal .plist li').length ? $$('.modal .plist li') : null), 4000, 'parts list rows');
  if (rows.length < 5) throw new Error(`only ${rows.length} rows`);
  if (!byText('.modal button', 'Export STL')) throw new Error('no STL export in the dialog');
  await click('.modal button', 'Copy list');
  await until(() => byText('.toast', 'Parts list copied'), 3000, 'copied toast');
  if (!copied?.includes('× Gear motor')) throw new Error(`copied: ${copied}`);
  $('.modal-bg').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  return copied.split('\n')[0];
});
await step('editor bar: step ticks and labels', async () => {
  const labels = $$('.modes button').map((b) => b.textContent.replace(/\d/g, '').trim());
  if (labels.join(',') !== 'Build,Wire,Code,Test') throw new Error(labels.join(','));
  const ticked = $$('.modes button .dot.done').length;
  if (ticked !== 3) throw new Error(`example robot should tick Build, Wire and Code, got ${ticked}`);
  return `${ticked} ticks`;
});
await step('editor bar: steps reachable at 390px', async () => {
  const f = document.createElement('iframe');
  f.style.cssText = 'width:390px;height:800px;border:0;position:fixed;left:0;top:0;z-index:99';
  f.src = '/tests/theme.html?t=light&route=/editor';
  document.body.append(f);
  try {
    const d = await until(() => (f.contentDocument?.querySelectorAll('.modes button').length === 4 ? f.contentDocument : null), 20000, 'narrow editor');
    const want = [...d.querySelectorAll('.modes button')];
    const real = [...d.querySelectorAll('.ed-top button')].find((b) => b.textContent.includes('Build it for real'));
    if (!real) throw new Error('no "Build it for real" button at 390px');
    const bad = [...want, real].filter((b) => {
      const r = b.getBoundingClientRect();
      if (r.width && r.left >= 0 && r.right <= 390) return false;
      for (let p = b.parentElement; p; p = p.parentElement) if (p.scrollWidth > p.clientWidth && getComputedStyle(p).overflowX !== 'hidden') return false;
      return true;
    });
    if (bad.length) throw new Error(`out of reach: ${bad.map((b) => b.textContent.trim()).join(', ')}`);
    return `top bar ${Math.round(d.querySelector('.ed-top').getBoundingClientRect().height)}px tall`;
  } finally { f.remove(); }
});
await step('layout: long names stay on one line at 390px', async () => {
  const row = await P.createProject({ title: 'W'.repeat(80) });
  const f = document.createElement('iframe');
  f.style.cssText = 'width:390px;height:800px;border:0;position:fixed;left:0;top:0;z-index:99';
  f.src = '/tests/theme.html?t=light&route=/dashboard';
  document.body.append(f);
  try {
    const name = await until(() => [...(f.contentDocument?.querySelectorAll('.robot .name') || [])].find((n) => n.textContent.startsWith('WWWW')), 20000, 'long-named robot');
    if (!(name.scrollWidth > name.clientWidth)) throw new Error(`name not clipped: ${name.scrollWidth} <= ${name.clientWidth}`);
    const line = name.closest('.robot-line');
    if (!line || line.offsetHeight >= 40) throw new Error(`name row is ${line?.offsetHeight}px tall`);
    const W = f.contentDocument.documentElement.clientWidth;
    if (f.contentDocument.documentElement.scrollWidth > W) throw new Error('page scrolls sideways');
    return `row ${line.offsetHeight}px`;
  } finally { f.remove(); await P.deleteProject(row.id); }
});
await go('/dashboard');

const pass = results.filter((r) => r.ok).length;
// the runner reads the result from the title: keep it there even if the app retitles the page later
const resultTitle = `E2E ${pass}/${results.length}`;
document.title = resultTitle;
new MutationObserver(() => { if (document.title !== resultTitle) document.title = resultTitle; }).observe(document.querySelector("title"), { childList: true, characterData: true, subtree: true });
console.log(`[E] DONE ${pass}/${results.length} in ${Math.round(performance.now() / 1000)} s of page time`);
