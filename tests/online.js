// "Find parts online" UI test (Thingiverse search; Printables + MakerWorld open in a new tab). Needs the mock API:
//   tests/mock-apis.ps1 -Port 5174
//   THINGIVERSE_API=http://localhost:5174 THINGIVERSE_TOKEN_FILE=<tmp> serve.ps1 -Port 5175
// then open http://localhost:5175/tests/online.html (wipes localStorage).
globalThis.__SPROCKET_MEMORY_ASSETS = true; // see js/data/assets.js
const results = [], errors = [];
window.addEventListener('error', (e) => errors.push(e.message));
window.addEventListener('unhandledrejection', (e) => errors.push(`unhandled: ${e.reason?.message || e.reason}`));
const log = (ok, name, detail = '') => { results.push({ ok, name }); console.log(`[V] ${ok ? 'PASS' : 'FAIL'} ${name} -- ${String(detail).slice(0, 300)}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, what = 'condition') {
  const t0 = performance.now();
  for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`); await sleep(50); }
}
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const byText = (sel, t) => $$(sel).find((el) => el.textContent.includes(t));
const click = async (el) => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); await sleep(120); };
const type = (input, v) => { input.value = v; input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); };
async function step(name, fn) {
  const n = errors.length;
  try { const d = await fn(); if (errors.length > n) throw new Error(errors.slice(n).join(' | ')); log(true, name, d ?? ''); }
  catch (e) { log(false, name, e.message); }
}

// start disconnected
await fetch('/api/thingiverse/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"token":""}' });
localStorage.clear();
await import('../js/main.js');
const { auth } = await import('../js/data/db.js');
const P = await import('../js/data/projects.js');
const TV = await import('../js/data/thingiverse.js');

await step('Thingiverse client: not connected, search refuses', async () => {
  const st = await TV.status();
  if (st.configured) throw new Error('expected not configured');
  let code = ''; try { await TV.search('gear'); } catch (e) { code = e.code; }
  if (code !== 'not_configured') throw new Error(`code ${code}`);
});

await step('open editor, 3D printing section, "Find parts online" opens on Thingiverse', async () => {
  await auth.signUp({ name: 'Tess', email: 'tess@example.com', password: 'password123' });
  const row = await P.createProject({ title: 'Online test', content: { version: '1.1', objects: [] } });
  location.hash = `#/project/${row.id}`;
  await until(() => $('.ed canvas'), 8000, 'editor');
  (await until(() => $('.print-toggle'), 3000, '3D printing section')).click();
  await click(await until(() => $('.tv-open'), 3000, 'find button'));
  await until(() => byText('.tv-sites button.on', 'Thingiverse'), 3000, 'thingiverse tab active');
});

await step('Printables tab: opens Printables search in a new tab, explains the download', async () => {
  await click(byText('.tv-sites button', 'Printables'));
  await until(() => byText('.tv-note', 'Printables opens in a new tab'), 3000, 'printables note');
  let opened = null; const orig = window.open; window.open = (u) => { opened = u; return null; };
  type($('.tv-body input[placeholder^="Search Printables"]'), 'robot arm');
  window.open = orig;
  if (opened !== 'https://www.printables.com/search/models?q=robot%20arm') throw new Error(`opened ${opened}`);
  await click(byText('.tv-sites button', 'Thingiverse'));
  return opened;
});

await step('Thingiverse tab: connect screen, bad then good token, search', async () => {
  await until(() => byText('.tv-body', 'App Token'), 5000, 'connect screen');
  type($('.tv-body input'), 'not-the-right-token');
  await until(() => byText('.tv-body .error-text', 'rejected'), 8000, 'rejection');
  type($('.tv-body input'), 'test-token');
  type(await until(() => $('.tv-body input[placeholder^="Search Thingiverse"]'), 8000, 'search box'), 'gear');
  await until(() => $$('.tv-card').length === 2, 8000, 'cards');
  if (!$$('.tv-card')[0].textContent.includes('Planetary gear')) throw new Error($$('.tv-card')[0].textContent);
});

await step('Thingiverse: Add to robot via redirecting download, credit says Thingiverse', async () => {
  await click($$('.tv-card')[0]);
  await until(() => $$('.tv-file').length === 1, 8000, 'files');
  await click(byText('.tv-file button', 'Add to robot'));
  await until(() => !$('.modal-bg'), 15000, 'modal closed');
  await until(() => byText('.olist > div', 'sun_gear'), 5000, 'part added').catch((e) => { throw new Error(e.message + ' :: olist=' + $$('.olist > div').map((x) => x.textContent).join('|') + ' toasts=' + $$('.toast').map((x) => x.textContent).join('|') + ' modal=' + !!$('.modal-bg')); });
  const credit = await until(() => byText('.tv-credit', 'Thingiverse'), 3000, 'credit');
  if (!byText('.ed-right .tiny', '25 × 25 × 25 mm')) throw new Error('size');
  await sleep(1500);
  const objs = (await P.getProject((await P.listMine())[0].id)).content.objects.filter((o) => o.type === 'custom');
  if (objs.length !== 1) throw new Error(`${objs.length} custom parts saved`);
  return credit.textContent;
});

await step('window remembers last site; MakerWorld tab explains + opens its search', async () => {
  await click($('.tv-open'));
  await until(() => byText('.tv-sites button.on', 'Thingiverse'), 3000, 'remembered thingiverse');
  await click(byText('.tv-sites button', 'MakerWorld'));
  await until(() => byText('.tv-note', 'Bambu Lab sign-in'), 3000, 'makerworld note');
  let opened = null; const orig = window.open; window.open = (u) => { opened = u; return null; };
  type($('.tv-body input'), 'rc car');
  window.open = orig;
  if (opened !== 'https://makerworld.com/en/search/models?keyword=rc%20car') throw new Error(`opened ${opened}`);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await until(() => !$('.modal-bg'), 3000, 'closed');
});

await step('pasted links open the right site and model', async () => {
  const input = $('.ed-left input[placeholder^="Link"]');
  type(input, 'https://www.printables.com/model/501-robot-arm');
  const btn = await until(() => byText('.tv-sites button.on', 'Printables') && byText('.tv-body button', 'Open this model on Printables'), 8000, 'printables model button');
  let opened = null; const orig = window.open; window.open = (u) => { opened = u; return null; };
  await click(btn);
  window.open = orig;
  if (opened !== 'https://www.printables.com/model/501') throw new Error(`opened ${opened}`);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await until(() => !$('.modal-bg'), 3000, 'closed');
  type($('.ed-left input[placeholder^="Link"]'), 'https://www.thingiverse.com/thing:101');
  await until(() => byText('.tv-sites button.on', 'Thingiverse') && byText('.tv-license', 'Attribution'), 8000, 'thing page');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await until(() => !$('.modal-bg'), 3000, 'closed');
});

const pass = results.filter((r) => r.ok).length;
document.title = `ONLINE ${pass}/${results.length}`;
