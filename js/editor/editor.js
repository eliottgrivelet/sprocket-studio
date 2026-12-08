// The workshop editor. Four steps: Build (CAD), Wire, Code, Test (the simulator).

import * as THREE from 'three';
import { WORKSPACES, getWorkspace, setWorkspace, enterWorkspace } from '../ui/workspace.js';
import { icon } from '../ui/icons.js';
import { editorTour, tourSeen } from '../ui/tour.js';
import { h, clear, toast, download, popupMenu, pressable, modal } from '../ui/dom.js';
import { partsList, partsListText, toolsFor } from './parts-list.js';
import { stepStatus } from './steps.js';
import { CATALOG, CATEGORIES, CONTROLLERS, newObject, massOf, customScale, applyChoice, worksInTest, motorOf, isWheel, wheelDims, inGroup } from './catalog.js';
import { LIBRARY_GROUPS } from './library/index.js';

// Words a part can be found by: name, id, tags, group, and every size/material choice
const searchCache = new WeakMap();
function searchText(d) {
  if (!searchCache.has(d)) {
    const group = LIBRARY_GROUPS.find((g) => g.id === d.group)?.label || '';
    const choices = (d.paramSchema || []).filter((r) => r[2] === 'choice').flatMap((r) => r[3].flatMap((c) => [c[0], c[1]]));
    searchCache.set(d, [d.label, d.type.replace(/_/g, ' '), group, ...(d.tags || []), ...choices].join(' ').toLowerCase());
  }
  return searchCache.get(d);
}
import { getCached, preloadAssets, listAssets, deleteAsset, exportAssets } from '../data/assets.js';
import { ACCEPT, UNITS, SAMPLES, importMesh, importFromUrl } from './importer.js';
import { currentUser, isCloud } from '../data/db.js';
import { openPartsSearch, parseModelUrl } from './parts-search.js';
import { Viewport } from './viewport.js';
import { combine, split, canCsg } from './csg.js';
import { migrateContent } from './migrate.js';
import { ensureElectronics, validate, autoWire, wireables, boardOf, controllerOf, pinName } from './electronics.js';
import { codeEditor } from './code-editor.js';
import { SKETCHES } from './sketches.js';
import { placeOnShaft, reseat } from './shaft.js';
import { check } from './interpreter.js';
import { WORLDS, TERRAINS } from './physics.js';

const r1 = (v) => Math.round(v * 10) / 10;
const toCm = (m) => r1(m * 100);
// The joystick pad's position read aloud: "centred", or e.g. "left 25%, up 100%".
export const stickWords = (x, y) => [x && `${x > 0 ? 'right' : 'left'} ${Math.round(Math.abs(x) * 100)}%`, y && `${y > 0 ? 'up' : 'down'} ${Math.round(Math.abs(y) * 100)}%`].filter(Boolean).join(', ') || 'centred';
const fmtMm = (m) => (Math.round(m * 10000) / 10).toString();
const deg = THREE.MathUtils.radToDeg, rad = THREE.MathUtils.degToRad;

// Common 17-key NEC remote (the one in most Arduino kits)
const IR_BUTTONS = [['', 0], ['up', 0x18], ['', 0], ['back', 0x08], ['OK', 0x1C], ['forward', 0x5A], ['', 0], ['down', 0x52], ['', 0],
  ['1', 0x45], ['2', 0x46], ['3', 0x47], ['4', 0x44], ['5', 0x40], ['6', 0x43], ['7', 0x07], ['8', 0x15], ['9', 0x09], ['*', 0x16], ['0', 0x19], ['#', 0x0D]];
const IR_KEYS = { ArrowUp: 0x18, ArrowDown: 0x52, ArrowLeft: 0x08, ArrowRight: 0x5A, Enter: 0x1C,
  1: 0x45, 2: 0x46, 3: 0x47, 4: 0x44, 5: 0x40, 6: 0x43, 7: 0x07, 8: 0x15, 9: 0x09, 0: 0x19, '*': 0x16, '#': 0x0D };

export async function mountEditor(root, { project, readOnly = false, save, onExit, onFork, onReport, authorLine }) {
  const leaveWorkspace = enterWorkspace(); // the editor's own colours (dark graphite unless changed)
  // ------------------------------------------------------------------ state
  const content = structuredClone(project.content || { version: '1.1', objects: [] });
  content.version = '1.1';
  content.objects ||= [];
  content.settings = { gridVisible: true, axesVisible: false, world: 'earth', terrain: 'flat', ...(content.settings || {}) };
  migrateContent(content);
  ensureElectronics(content);
  const missingAssets = await preloadAssets(content).catch(() => []);
  if (!content.electronics.code) content.electronics.code = SKETCHES.blank.code;
  const byId = () => new Map(content.objects.map((o) => [o.id, o]));
  let sel = [];
  let mode = 'build';
  let sim = null;
  let simPaused = false;
  let follow = true;
  let dirty = false;
  let saveTimer = null;
  let lastThumb = 0;
  let catTab = 'shapes';
  let partQuery = '';
  let printOpen = false;
  const openGroups = new Set(['mechanical:popular', 'electronics:popular']);
  let codeTab = content.electronics.codeMode || 'code';
  let blocksApi = null;
  const history = [JSON.stringify(snapshot())];
  let hIndex = 0;

  function snapshot() { return { objects: content.objects, electronics: content.electronics, settings: content.settings }; }

  // ------------------------------------------------------------------ layout
  const statusEl = h('span', { class: 'ed-status' }, readOnly ? 'View only' : 'Saved');
  const titleInput = h('input', { class: 'title-input', value: project.title, maxLength: 200, readOnly, title: 'Rename' });
  titleInput.addEventListener('change', () => {
    const t = titleInput.value.trim() || 'Untitled robot';
    titleInput.value = t; project.title = t;
    if (!readOnly) Promise.resolve(save({ title: t })).then(() => toast('Renamed'), (e) => toast(e.message, 'error'));
  });
  const modeBtns = {};
  const STEPS = [['build', 'Build', 'build'], ['wiring', 'Wire', 'wire'], ['code', 'Code', 'code'], ['sim', 'Test', null]];
  const modes = h('div', { class: 'modes' }, ...STEPS.map(([id, label], i) =>
    (modeBtns[id] = h('button', { onclick: () => setMode(id) }, h('span', { class: 'dot' }, String(i + 1)), h('span', { class: 'lbl' }, label)))));
  const realBtn = h('button', { class: 'btn sm tape real-btn', title: 'What to buy and make to build this robot', onclick: () => openPartsList() }, icon('print'), h('span', { class: 'lbl' }, 'Build it for real'));
  const undoBtn = h('button', { class: 'btn sm ghost', title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo', onclick: () => undo() }, icon('undo'));
  const redoBtn = h('button', { class: 'btn sm ghost', title: 'Redo (Ctrl+Y)', 'aria-label': 'Redo', onclick: () => redo() }, icon('redo'));
  const workspaceBtn = h('button', { class: 'btn sm ghost', title: 'Workspace colours', 'aria-label': 'Workspace colours', 'aria-haspopup': 'dialog', onclick: () => pickWorkspace() }, icon('palette'));
  // Choose the editor's colours; each choice applies straight away and is remembered.
  function pickWorkspace() {
    modal((box, close) => {
      const current = getWorkspace();
      const options = Object.entries(WORKSPACES).map(([key, w]) => {
        const input = h('input', { type: 'radio', name: 'workspace', value: key, checked: key === current, onchange: () => setWorkspace(key) });
        return h('label', { class: 'ws-option' }, input,
          h('span', { class: 'ws-swatch', 'aria-hidden': 'true' }, ...w.swatch.map((c) => h('i', { style: { background: c } }))),
          h('span', null, h('b', null, w.label), h('span', { class: 'tiny' }, w.note)));
      });
      box.append(h('h2', null, 'Workspace colours'),
        h('p', { class: 'muted' }, 'How the editor looks on this device. The rest of the site keeps its own light or dark setting.'),
        h('div', { class: 'ws-options', role: 'radiogroup', 'aria-label': 'Workspace colours' }, ...options),
        h('div', { class: 'foot' }, h('button', { class: 'btn primary', onclick: () => close() }, 'Done')));
    });
  }
  const moreBtn = h('button', { class: 'btn sm ghost', title: 'More', 'aria-label': 'More', 'aria-haspopup': 'menu' }, icon('more'));
  moreBtn.onclick = () => popupMenu(moreBtn, [
    { label: 'Export STL for 3D printing', onClick: exportSTL },
    { label: 'Download project file (.json)', onClick: async () => download(`${slug(project.title)}.json`, JSON.stringify({ title: project.title, description: project.description, content, assets: await exportAssets(content) }, null, 2)) },
    { label: content.settings.axesVisible ? 'Hide axes' : 'Show axes', onClick: () => { content.settings.axesVisible = !content.settings.axesVisible; view.axes.visible = content.settings.axesVisible; } },
    'sep',
    { label: 'Take the tour', onClick: () => { tour = editorTour((sel) => shell.querySelector(sel)); } },
    { label: 'Keyboard shortcuts', onClick: () => toast('W move · E rotate · F frame · Del delete · Ctrl+D duplicate · Ctrl+Z/Y undo/redo · Shift-click multi-select', 'info', 7000) },
    readOnly && onReport ? 'sep' : null,
    readOnly && onReport ? { label: 'Report this build', onClick: () => onReport() } : null,
  ]);

  // narrow screens: the side panels are drawers opened from these buttons
  const toggleDrawer = (side) => {
    const other = side === 'left' ? 'right' : 'left';
    main.classList.remove(`show-${other}`);
    main.classList.toggle(`show-${side}`);
  };
  const top = h('div', { class: 'ed-top' },
    h('button', { class: 'btn sm ghost back-btn', onclick: () => exit() }, icon('back'), h('span', { class: 'lbl' }, readOnly ? 'Back' : 'My robots')),
    h('button', { class: 'btn sm drawer-btn', title: 'Parts and tools', 'aria-label': 'Show parts panel', onclick: () => toggleDrawer('left') }, icon('menu')),
    h('button', { class: 'btn sm drawer-btn', title: 'Properties', 'aria-label': 'Show properties panel', onclick: () => toggleDrawer('right') }, icon('sliders')),
    titleInput,
    statusEl,
    h('div', { class: 'steps' }, modes, realBtn),
    readOnly ? h('span', { class: 'tiny author-line' }, authorLine || '') : null,
    readOnly && onFork ? h('button', { class: 'btn sm primary', onclick: () => onFork() }, 'Build your own') : null,
    readOnly ? null : undoBtn, readOnly ? null : redoBtn, workspaceBtn, moreBtn,
  );
  const left = h('div', { class: 'ed-left' });
  const right = h('div', { class: 'ed-right' });
  const viewHost = h('div', { class: 'ed-view' });
  const main = h('div', { class: 'ed-main' }, left, viewHost, right);
  viewHost.addEventListener('pointerdown', () => main.classList.remove('show-left', 'show-right'));
  const shell = h('div', { class: 'ed' }, top, main);
  root.append(shell);

  // floating tools
  const floatBar = h('div', { class: 'toolbar-float' });
  const selBar = h('div', { class: 'sel-bar', role: 'toolbar', 'aria-label': 'Selected parts' });
  const hint = h('div', { class: 'view-hint' });
  viewHost.append(floatBar, hint);

  // ------------------------------------------------------------------ viewport
  const view = new Viewport(viewHost, {
    onSelect: (id, additive) => {
      if (mode === 'sim') return;
      if (!id) { setSelection([]); return; }
      if (additive) setSelection(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
      else setSelection([id]);
    },
    onTransforming: (g) => { const o = byId().get(g.userData.id); if (o) { readTransform(o, g); livePropUpdate?.(o); } },
    onTransformEnd: (g) => {
      const o = byId().get(g.userData.id);
      if (!o) return;
      readTransform(o, g);
      snapAttachedTo(o);
      changed();
    },
  });
  view.pickEnabled = true;
  view.grid.visible = content.settings.gridVisible;
  view.axes.visible = content.settings.axesVisible;
  for (const o of content.objects) view.add(o);
  view.frame(content.objects);

  function readTransform(o, g) {
    o.position = { x: Math.round(g.position.x * 10000) / 10000, y: Math.round(g.position.y * 10000) / 10000, z: Math.round(g.position.z * 10000) / 10000 };
    const e = new THREE.Euler().setFromQuaternion(g.quaternion, 'XYZ');
    o.rotation = { x: r1(deg(e.x)), y: r1(deg(e.y)), z: r1(deg(e.z)) };
  }
  // When a motor moves, carry its attached wheels along.
  function snapAttachedTo(motor) {
    for (const o of content.objects) if (o.attach?.to === motor.id && isWheel(o)) { placeOnShaft(o, motor); view.setTransform(o); }
  }

  // ------------------------------------------------------------------ change tracking / save
  function changed({ rebuild = false } = {}) {
    if (readOnly) return;
    ensureElectronics(content);
    refreshSteps();
    const snap = JSON.stringify(snapshot());
    if (snap === history[hIndex]) return;
    history.splice(hIndex + 1);
    history.push(snap);
    if (history.length > 80) history.shift();
    hIndex = history.length - 1;
    if (rebuild) rebuildAll();
    scheduleSave();
    refreshUndo();
    if (mode === 'wiring') drawWires();
  }
  function rebuildAll() {
    view.clearAll();
    for (const o of content.objects) view.add(o);
    view.select(sel.filter((id) => byId().has(id)), { gizmo: mode === 'build' && !readOnly });
  }
  function restore(snap) {
    const s = JSON.parse(snap);
    content.objects = s.objects; content.electronics = s.electronics; content.settings = s.settings;
    sel = sel.filter((id) => content.objects.some((o) => o.id === id));
    rebuildAll(); renderPanels(); scheduleSave(); refreshUndo();
    if (mode === 'code') syncCodeFromContent();
  }
  const undo = () => { if (hIndex > 0 && mode !== 'sim') restore(history[--hIndex]); };
  const redo = () => { if (hIndex < history.length - 1 && mode !== 'sim') restore(history[++hIndex]); };
  // step dots: a number, or a tick once that step is done
  function refreshSteps() {
    const done = stepStatus(content, { codeSource: content.electronics?.code || '' });
    STEPS.forEach(([id, label, key], i) => {
      const ok = !!(key && done[key]);
      const btn = modeBtns[id], dot = btn.querySelector('.dot');
      if (dot.classList.contains('done') !== ok) { dot.classList.toggle('done', ok); dot.replaceChildren(ok ? icon('check', { size: 12 }) : String(i + 1)); }
      btn.setAttribute('aria-label', ok ? `${label}, done` : label);
    });
  }

  function openPartsList() {
    const list = partsList(content), ts = toolsFor(content);
    const text = partsListText(list, ts);
    modal((box, close) => {
      box.classList.add('parts-dlg');
      const ta = h('textarea', { class: 'input mono', readOnly: true, rows: 8, 'aria-label': 'Parts list as text', style: { display: 'none' } });
      ta.value = text;
      const copy = h('button', { class: 'btn', onclick: async () => {
        try { await navigator.clipboard.writeText(text); toast('Parts list copied'); }
        catch { ta.style.display = ''; ta.focus(); ta.select(); toast('Select the list and copy it', 'info'); }
      } }, icon('copy'), 'Copy list');
      const stl = h('button', { class: 'btn', onclick: () => exportSTL() }, icon('download'), 'Export STL');
      box.append(
        h('span', { class: 'tape-label' }, 'Build it for real'),
        h('h2', null, 'You’ll need'),
        list.buy.length
          ? h('ul', { class: 'plist' }, ...list.buy.map((r) => h('li', null, h('b', { class: 'n' }, `${r.count} ×`), h('span', null, r.label), r.detail ? h('span', { class: 'muted mono' }, r.detail) : null)))
          : h('p', { class: 'muted' }, 'Nothing to buy yet. Add motors, wheels, sensors or a board in Build.'),
        ...(list.make.length ? [h('h3', null, 'Parts to 3D print or cut'),
          h('ul', { class: 'plist make' }, ...list.make.map((m) => h('li', null, h('span', null, m.name), m.dims ? h('span', { class: 'muted mono' }, m.dims) : null)))] : []),
        ...(list.buy.length || list.make.length ? [h('h3', null, 'Tools and supplies'),
          h('ul', { class: 'plist tools' }, ...[...ts.tools, ...ts.supplies].map((t) => h('li', null, h('span', null, t))))] : []),
        ta,
        h('div', { class: 'foot' }, copy, stl, h('button', { class: 'btn primary', onclick: () => close() }, 'Done')));
    });
  }

  function refreshUndo() { undoBtn.disabled = hIndex <= 0; redoBtn.disabled = hIndex >= history.length - 1; }
  refreshUndo();

  function setStatus(s, cls = '') { statusEl.textContent = s; statusEl.className = `ed-status ${cls}`; }
  function scheduleSave() {
    if (readOnly) return;
    dirty = true; setStatus('Unsaved');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(doSave, 1200);
  }
  // One save at a time; edits made while a save is in flight are saved right after.
  let saving = null;
  function doSave() {
    if (readOnly || !dirty) return saving;
    clearTimeout(saveTimer);
    if (saving) { saving.then(() => { if (dirty) doSave(); }); return saving; }
    // Never overwrite a project that has parts with an empty scene.
    const prevCount = project.content?.objects?.length || 0;
    if (!content.objects.length && prevCount > 3 && !confirm('Your robot is empty. Save anyway?')) { setStatus('Not saved', 'error'); return null; }
    setStatus('Saving…');
    const patch = { content: structuredClone(content) };
    if (Date.now() - lastThumb > 8000 && mode !== 'sim') { patch.thumbnail = content.objects.length ? view.snapshot() : null; lastThumb = Date.now(); }
    dirty = false;
    let pending;
    try { pending = Promise.resolve(save(patch)); } catch (e) { pending = Promise.reject(e); } // local backend commits synchronously here
    saving = pending.then(() => {
      project.content = patch.content;
      setStatus(dirty ? 'Unsaved changes' : 'Saved');
    }, (e) => {
      console.error(e);
      dirty = true; // try again on the next change or on exit
      setStatus('Save failed', 'error'); toast(e.message, 'error', 5000);
    }).finally(() => { saving = null; });
    return saving;
  }

  // ------------------------------------------------------------------ selection
  let livePropUpdate = null;
  function setSelection(ids) {
    sel = ids;
    view.select(sel, { gizmo: mode === 'build' && !readOnly });
    renderPanels();
  }

  // ------------------------------------------------------------------ object ops
  function addPart(type, overrides) {
    if (readOnly) return;
    const o = newObject(type, overrides);
    const count = content.objects.filter((x) => x.type === type).length;
    if (count && !overrides?.name) o.name = `${CATALOG[type].label} ${count + 1}`;
    const t = view.orbit.target;
    o.position = { x: Math.round(t.x * 1000) / 1000, y: 0, z: Math.round(t.z * 1000) / 1000 };
    if (CATALOG[type].controller && !content.electronics.controller) content.electronics.controller = o.id;
    content.objects.push(o);
    const g = view.add(o);
    dropToFloor(o, g);
    if (CATALOG[type].collider === 'wheel') {
      // auto-attach to the nearest motor without a wheel
      const taken = new Set(content.objects.filter((x) => x.attach?.to).map((x) => x.attach.to));
      const motors = content.objects.filter((m) => ['dc', 'stepper', 'servo_cr'].includes(motorOf(m)?.kind) && !taken.has(m.id));
      if (motors.length) {
        motors.sort((a, b) => dist(a, o) - dist(b, o));
        o.attach = { to: motors[0].id };
        placeOnShaft(o, motors[0]);
        view.setTransform(o);
        toast(`Wheel attached to ${motors[0].name}`);
      }
    }
    setSelection([o.id]);
    changed();
  }
  const dist = (a, b) => Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y, a.position.z - b.position.z);

  function dropToFloor(o, g = view.groups.get(o.id)) {
    g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g);
    o.position.y = Math.round((o.position.y - box.min.y) * 10000) / 10000;
    view.setTransform(o);
  }

  function deleteSelected() {
    if (readOnly || !sel.length) return;
    const gone = new Set(sel);
    content.objects = content.objects.filter((o) => !gone.has(o.id));
    for (const o of content.objects) if (o.attach && gone.has(o.attach.to)) delete o.attach;
    for (const id of gone) { view.remove(id); delete content.electronics.connections[id]; }
    if (gone.has(content.electronics.controller)) content.electronics.controller = null;
    setSelection([]);
    changed();
  }

  // Rest each selected part on the floor (its real lowest point, rotation included); wheels follow their motor.
  function dropSelected() {
    for (const id of sel) { const o = byId().get(id); if (!o || o.attach?.to) continue; dropToFloor(o); snapAttachedTo(o); }
    changed(); renderPanels();
  }

  function duplicateSelected() {
    if (readOnly || !sel.length) return;
    const ids = [];
    for (const id of sel) {
      const src = byId().get(id);
      const c = structuredClone(src);
      c.id = newObject(src.type).id;
      c.name = `${src.name} copy`;
      c.position.x += 0.03;
      delete c.attach;
      content.objects.push(c);
      view.add(c);
      ids.push(c.id);
    }
    setSelection(ids);
    changed();
  }

  function doCsg(op) {
    const objs = sel.map((id) => byId().get(id));
    if (objs.length < 2 || !objs.every(canCsg)) { toast('Select two or more shapes (Shift-click). The first one is A.', 'error'); return; }
    let c;
    try { c = combine(objs, op, () => newObject('csg').id); }
    catch (e) { console.error(e); toast("Couldn't combine those shapes.", 'error'); return; }
    const gone = new Set(sel);
    content.objects = content.objects.filter((o) => !gone.has(o.id));
    gone.forEach((id) => view.remove(id));
    content.objects.push(c);
    try { view.add(c); } catch (e) { console.error(e); toast('Boolean operation failed for these shapes.', 'error'); content.objects.pop(); content.objects.push(...objs); objs.forEach((o) => view.add(o)); return; }
    setSelection([c.id]);
    changed();
  }
  function doSplit() {
    const o = byId().get(sel[0]);
    if (!o || o.type !== 'csg') return;
    const parts = split(o);
    content.objects = content.objects.filter((x) => x.id !== o.id);
    view.remove(o.id);
    for (const p of parts) { content.objects.push(p); view.add(p); }
    setSelection(parts.map((p) => p.id));
    changed();
  }

  async function exportSTL() {
    const { STLExporter } = await import('three/addons/exporters/STLExporter.js');
    const grp = new THREE.Group();
    for (const g of view.groups.values()) grp.add(g.clone());
    // slicers expect Z-up millimetres
    grp.rotation.x = Math.PI / 2; grp.scale.setScalar(1000); grp.updateMatrixWorld(true);
    const data = new STLExporter().parse(grp, { binary: true });
    const a = h('a', { href: URL.createObjectURL(new Blob([data], { type: 'model/stl' })), download: `${slug(project.title)}.stl` });
    document.body.append(a); a.click(); a.remove();
  }

  // ------------------------------------------------------------------ panels
  function renderPanels() {
    if (main.querySelector('.code-pane')) leaveCode();
    clear(left); clear(right); clear(floatBar); clear(selBar); selBar.remove(); livePropUpdate = null;
    main.classList.toggle('code-mode', mode === 'code');
    Object.entries(modeBtns).forEach(([k, b]) => { b.classList.toggle('on', k === mode); if (k === mode) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    refreshSteps();
    if (mode === 'build') renderBuild();
    else if (mode === 'wiring') renderWiring();
    else if (mode === 'code') renderCode();
    else renderSim();
  }

  // ----- BUILD
  function renderBuild() {
    hint.textContent = readOnly ? 'Drag to orbit · scroll to zoom' : 'Click to select · Shift-click multi-select · W move · E rotate · F frame';
    if (readOnly) {
      left.append(h('div', { class: 'sec' }, h('h4', null, 'About this robot'),
        h('h3', { style: { margin: '0 0 6px' } }, project.title),
        h('div', { class: 'tiny', style: { marginBottom: '8px' } }, authorLine || ''),
        project.description ? h('p', { class: 'muted', style: { margin: '0 0 10px', lineHeight: 1.5 } }, project.description) : null,
        h('div', { class: 'tiny', style: { lineHeight: 1.6 } }, 'Explore the Wire and Code steps, or press Test to watch it run. ',
          onFork ? 'Click “Build your own” to copy it into your workshop and change anything.' : '')));
    }
    if (!readOnly) {
      const tile = (d, groupName) => pressable(h('div', { class: 'part', title: d.tip ? `Add ${d.label}. ${d.tip}` : `Add ${d.label}`, onclick: () => addPart(d.type) },
        h('span', { class: 'pi' }, icon(d.icon, { size: 36 })),
        h('span', { class: 'pl' }, d.label, groupName ? h('span', { class: 'pg' }, groupName) : null),
        worksInTest(d) ? h('span', { class: 'works-tag', title: 'Works in Test' }, icon('play', { size: 11 }), h('span', { class: 'sr-only' }, 'Works in Test')) : null), `Add ${d.label}`);
      const tabs = h('div', { class: 'cat-tabs' }, ...CATEGORIES.filter((c) => c.id !== 'print').map((c) =>
        h('button', { class: c.id === catTab ? 'on' : '', 'aria-pressed': String(c.id === catTab), onclick: () => { catTab = c.id; partQuery = ''; renderPanels(); } }, c.label)));
      const grid = h('div', { class: 'parts-main' });
      const groupLabel = (d) => LIBRARY_GROUPS.find((g) => g.id === d.group && g.category === d.category)?.label || (d.category === 'print' ? '3D printing' : 'Shapes');
      // Mechanical and Electronics: drop-down groups (Popular open); Shapes: one grid
      const groupedTab = () => {
        const wrap = [];
        for (const g of LIBRARY_GROUPS.filter((x) => x.category === catTab)) {
          const defs = Object.values(CATALOG).filter((d) => d.category === catTab && inGroup(d, g.id));
          if (!defs.length) continue;
          const key = `${catTab}:${g.id}`, open = openGroups.has(key);
          const body = open ? h('div', { class: 'parts' }, ...defs.map((d) => tile(d))) : null;
          wrap.push(h('div', { class: `part-group${open ? ' open' : ''}` },
            h('button', { class: 'group-toggle', type: 'button', 'aria-expanded': String(open),
              onclick: () => { if (openGroups.has(key)) openGroups.delete(key); else openGroups.add(key); fillGrid(); } },
            h('span', { class: 'grow' }, g.label), h('span', { class: 'tiny' }, `${defs.length} parts`), h('span', { class: 'chev' }, icon('down'))), body));
        }
        return wrap;
      };
      // "Find a part" searches every tab: names, sizes, materials, tags (robot types too), group names
      const MAX_HITS = 60;
      const fillGrid = () => {
        const q = partQuery.trim().toLowerCase();
        tabs.classList.toggle('dim', !!q);
        if (!q) {
          grid.className = catTab === 'shapes' ? 'parts parts-main' : 'parts-main grouped';
          grid.replaceChildren(...(catTab === 'shapes' ? Object.values(CATALOG).filter((d) => d.category === 'shapes').map((d) => tile(d)) : groupedTab()));
          return;
        }
        grid.className = 'parts parts-main';
        const words = q.split(/\s+/);
        const hits = Object.values(CATALOG).filter((d) => d.category && words.every((w) => searchText(d).includes(w)))
          .map((d) => [d, d.label.toLowerCase().startsWith(q) ? 0 : d.label.toLowerCase().includes(q) ? 1 : 2]).sort((a, b) => a[1] - b[1]).map(([d]) => d);
        grid.replaceChildren(...hits.slice(0, MAX_HITS).map((d) => tile(d, groupLabel(d))));
        if (!hits.length) grid.append(h('div', { class: 'tiny parts-none' }, `No parts match “${partQuery.trim()}”.`));
        else if (hits.length > MAX_HITS) grid.append(h('div', { class: 'tiny parts-none' }, `${hits.length - MAX_HITS} more. Type more to narrow it down.`));
      };
      const search = h('input', { class: 'input part-search', type: 'search', placeholder: 'Find a part', 'aria-label': 'Find a part', value: partQuery });
      search.addEventListener('input', () => { partQuery = search.value; fillGrid(); });
      search.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { search.value = ''; partQuery = ''; fillGrid(); } });
      fillGrid();
      left.append(h('div', { class: 'sec' }, h('h4', null, 'Parts'), search, tabs, grid));
      left.append(renderUploads(Object.values(CATALOG).filter((d) => d.category === 'print').map(tile)));

      const csgOk = sel.length >= 2 && sel.every((id) => canCsg(byId().get(id) || {}));
      const isCsg = sel.length === 1 && byId().get(sel[0])?.type === 'csg';
      left.append(h('div', { class: 'sec' }, h('h4', null, 'Combine shapes'),
        h('div', { class: 'row', style: { flexWrap: 'wrap' } },
          h('button', { class: 'btn sm', disabled: !csgOk, onclick: () => doCsg('union') }, 'Union'),
          h('button', { class: 'btn sm', disabled: !csgOk, onclick: () => doCsg('subtract') }, 'A − B'),
          h('button', { class: 'btn sm', disabled: !csgOk, onclick: () => doCsg('intersect') }, 'Intersect'),
          h('button', { class: 'btn sm', disabled: !isCsg, onclick: doSplit }, 'Split')),
        h('div', { class: 'tiny', style: { marginTop: '6px' } }, 'Shift-click shapes. The first selected is A.')));

      const gm = view.gizmo.mode;
      const toggle = (on, label, title, ico, onclick) => h('button', { class: `btn ${on ? 'active' : ''}`, 'aria-pressed': String(on), 'aria-label': label, title, onclick }, icon(ico), h('span', { class: 'tl' }, label));
      const viewBtn = (name, text) => h('button', { class: `btn view-btn ${view.view === name ? 'active' : ''}`, 'aria-pressed': String(view.view === name), 'aria-label': `${text} view`, title: `${text} view`,
        onclick: () => { view.viewFrom(name); renderPanels(); } }, text);
      floatBar.append(
        h('button', { class: `btn ${gm === 'translate' ? 'active' : ''}`, 'aria-pressed': String(gm === 'translate'), title: 'Move (W)', onclick: () => { view.setMode('translate'); renderPanels(); } }, icon('move'), 'Move'),
        h('button', { class: `btn ${gm === 'rotate' ? 'active' : ''}`, 'aria-pressed': String(gm === 'rotate'), title: 'Rotate (E)', onclick: () => { view.setMode('rotate'); renderPanels(); } }, icon('restart'), 'Rotate'),
        h('span', { class: 'tb-sep', 'aria-hidden': 'true' }),
        toggle(view.snap, 'Snap', view.snap ? 'Snap is on: 5 mm steps and 15° turns' : 'Snap is off: move freely', 'magnet', () => { view.setSnap(!view.snap); renderPanels(); }),
        toggle(content.settings.gridVisible, 'Grid', 'Show or hide the floor grid', 'grid', () => {
          content.settings.gridVisible = !content.settings.gridVisible; view.grid.visible = content.settings.gridVisible; changed(); renderPanels(); }),
        h('span', { class: 'tb-sep', 'aria-hidden': 'true' }),
        viewBtn('top', 'Top'), viewBtn('front', 'Front'), viewBtn('side', 'Side'), viewBtn('3d', '3D'),
        h('button', { class: 'btn', title: 'Frame (F)', 'aria-label': 'Frame the view', onclick: () => view.frame(sel.length ? sel.map((id) => byId().get(id)) : content.objects) }, icon('frame')),
      );
      // what you can do with the selected parts, right where they are
      if (sel.length) {
        viewHost.append(selBar);
        selBar.append(
          h('span', { class: 'tiny' }, sel.length === 1 ? byId().get(sel[0])?.name || '1 part' : `${sel.length} parts`),
          h('button', { class: 'btn sm', onclick: duplicateSelected }, icon('copy'), 'Duplicate'),
          h('button', { class: 'btn sm', onclick: dropSelected }, icon('down'), 'Drop to floor'),
          h('button', { class: 'btn sm danger', onclick: deleteSelected }, icon('trash'), 'Delete'));
      }
    }
    renderProps();
    renderOverview();
  }

  // ----- 3D-print files: upload / link / my uploads
  function addCustom(meta) {
    addPart('custom', { name: meta.name, params: { asset: meta.id, unit: meta.unit, scale: 1 } });
  }
  async function importFiles(files) {
    for (const f of files) {
      const t = toast(`Reading ${f.name}…`);
      try {
        const meta = await importMesh(f.name, await f.arrayBuffer(), { owner: currentUser()?.id });
        addCustom(meta);
        toast(`Added “${meta.name}” (${meta.triangles.toLocaleString()} triangles)`);
      } catch (e) { toast(e.message, 'error'); }
      t?.remove?.();
    }
    if (mode === 'build') renderPanels();
  }
  function openSearch(site, initialThing = null) {
    return openPartsSearch({
      site, initialThing,
      onImport: async ({ bytes, name, attribution }) => {
        const meta = await importMesh(name, bytes, { owner: currentUser()?.id, source: attribution.url, attribution });
        addCustom(meta);
        toast(`Added “${meta.name}” from ${attribution.site}`);
        if (mode === 'build') renderPanels();
      },
    });
  }
  async function importLink(url) {
    const model = parseModelUrl(url);
    if (model) { openSearch(model.site, model.id); return; }
    try {
      toast('Downloading…');
      const meta = await importFromUrl(url, { owner: currentUser()?.id });
      addCustom(meta);
      toast(`Added “${meta.name}”`);
      renderPanels();
    } catch (e) { toast(e.message, 'error'); }
  }
  // 3D printing is a drop-down: closed it's one header row; open it shows printable parts and your files
  function printToggle(count) {
    return h('button', { class: 'print-toggle', type: 'button', 'aria-expanded': String(printOpen), onclick: () => { printOpen = !printOpen; renderPanels(); } },
      icon('print', { size: 20 }), h('span', { class: 'grow' }, '3D printing'), h('span', { class: 'tiny' }, `${count} parts`), h('span', { class: 'chev' }, icon('down')));
  }
  function renderUploads(printTiles) {
    if (!printOpen) return h('div', { class: 'sec print-sec' }, printToggle(printTiles.length));
    const fileIn = h('input', { type: 'file', accept: ACCEPT, multiple: true, style: { display: 'none' } });
    fileIn.addEventListener('change', () => { importFiles([...fileIn.files]); fileIn.value = ''; });
    const drop = h('div', { class: 'dropzone', onclick: () => fileIn.click() },
      h('div', null, icon('upload', { size: 24 })),
      h('div', null, h('b', null, 'Upload a 3D-print file')),
      h('div', { class: 'tiny' }, 'STL, 3MF, OBJ, PLY or GLB. Or drop it anywhere on the 3D view.'), fileIn);
    const urlIn = h('input', { class: 'input', placeholder: 'Link to an .stl or .3mf', 'aria-label': 'Link to a 3D-print file' });
    urlIn.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && urlIn.value.trim()) importLink(urlIn.value); });
    const samples = h('div', { class: 'tiny', style: { lineHeight: 1.7 } }, 'Try: ',
      ...SAMPLES.flatMap((s, i) => [i ? ' · ' : '', h('a', { href: '#', onclick: (e) => { e.preventDefault(); importLink(s.url); } }, s.name)]));
    const mine = h('div', { class: 'ulist' }, h('div', { class: 'tiny' }, 'Loading…'));
    listAssets(currentUser()?.id).then((list) => {
      clear(mine);
      if (!list.length) { mine.append(h('div', { class: 'tiny' }, 'Nothing uploaded yet.')); return; }
      for (const a of list) {
        const del = h('button', { class: 'btn sm ghost', title: 'Delete file', onclick: async (e) => {
          e.stopPropagation();
          const used = content.objects.some((o) => o.params?.asset === a.id);
          if (used) { toast('That file is used in this robot. Delete those parts first.', 'error'); return; }
          if (!confirm(`Delete “${a.name}”? Robots that use it will show a red placeholder.`)) return;
          await deleteAsset(a.id); renderPanels();
        } }, icon('cross'));
        mine.append(h('div', { title: `Add ${a.name}`, onclick: () => addCustom(a) },
          icon('mesh'), h('span', { class: 'grow' }, a.name), h('span', { class: 'tiny' }, `${a.format.toUpperCase()}`), del));
      }
    }).catch(() => { clear(mine); mine.append(h('div', { class: 'tiny' }, 'File storage is unavailable in this browser.')); });
    const tvBtn = h('button', { class: 'btn tv-open', style: { width: '100%', marginBottom: '8px' }, onclick: () => openSearch() }, icon('search'), 'Find parts online');
    // Its own section, not a parts tab: printable parts, then files from you or the web.
    return h('div', { class: 'sec print-sec open' }, printToggle(printTiles.length),
      h('p', { class: 'tiny', style: { margin: '0 0 8px' } }, 'Parts you print yourself. Each one exports as an STL from the Design panel.'),
      h('div', { class: 'parts' }, ...printTiles),
      h('h5', null, 'Your own files'), tvBtn, drop,
      h('div', { class: 'row', style: { margin: '8px 0 4px' } }, urlIn, h('button', { class: 'btn sm', onclick: () => urlIn.value.trim() && importLink(urlIn.value) }, 'Import')),
      samples,
      h('div', { class: 'tiny', style: { margin: '6px 0' } }, 'Searches Thingiverse, and opens Printables and MakerWorld in a new tab. You can also paste a model link above.'),
      h('h5', null, 'My uploads'), mine);
  }

  async function exportPartSTL(o) {
    const { STLExporter } = await import('three/addons/exporters/STLExporter.js');
    const g = view.groups.get(o.id).clone();
    g.position.set(0, 0, 0);
    // print files are Z-up and in millimetres
    const wrap = new THREE.Group(); wrap.add(g); wrap.rotation.x = Math.PI / 2; wrap.scale.setScalar(1000);
    wrap.updateMatrixWorld(true);
    const data = new STLExporter().parse(wrap, { binary: true });
    const a = h('a', { href: URL.createObjectURL(new Blob([data], { type: 'model/stl' })), download: `${slug(o.name)}.stl` });
    document.body.append(a); a.click(); a.remove();
  }

  function renderProps() {
    const sec = h('div', { class: 'sec' });
    right.append(sec);
    if (sel.length !== 1) {
      sec.append(h('h4', null, 'Design'), h('div', { class: 'tiny' }, sel.length ? `${sel.length} parts selected` : 'Select a part to edit it.'));
      if (sel.length > 1 && !readOnly) sec.append(h('div', { class: 'row', style: { marginTop: '8px' } },
        h('button', { class: 'btn sm', onclick: duplicateSelected }, 'Duplicate'), h('button', { class: 'btn sm danger', onclick: deleteSelected }, 'Delete')));
      return;
    }
    const o = byId().get(sel[0]);
    const d = CATALOG[o.type];
    const ro = readOnly;
    const num = (val, onset, step = 0.1) => {
      const i = h('input', { type: 'number', value: val, step, disabled: ro });
      i.addEventListener('change', () => { const v = parseFloat(i.value); if (Number.isFinite(v)) onset(v); });
      i.addEventListener('keydown', (e) => e.stopPropagation());
      return i;
    };
    const xyz = (key, toUi, fromUi) => {
      const ins = ['x', 'y', 'z'].map((k) => num(toUi(o[key][k]), (v) => { o[key][k] = fromUi(v); view.setTransform(o); if (key === 'position' || key === 'rotation') snapAttachedTo(o); changed(); }));
      return { el: h('div', { class: 'xyz' }, ...ins), ins };
    };
    const pos = xyz('position', toCm, (v) => v / 100);
    const rot = xyz('rotation', (v) => r1(v), (v) => v);
    livePropUpdate = (obj) => {
      if (obj.id !== o.id) return;
      ['x', 'y', 'z'].forEach((k, i) => { pos.ins[i].value = toCm(obj.position[k]); rot.ins[i].value = r1(obj.rotation[k]); });
    };
    const nameIn = h('input', { value: o.name, disabled: ro, maxLength: 60 });
    nameIn.addEventListener('change', () => { o.name = nameIn.value.trim() || d.label; changed(); renderOverview(true); });
    nameIn.addEventListener('keydown', (e) => e.stopPropagation());
    sec.append(h('h4', null, 'Design', h('span', { class: 'badge' }, d.label)),
      h('div', { class: 'prop' }, 'Name', nameIn),
      h('div', { class: 'prop' }, 'Pos (cm)', pos.el),
      h('div', { class: 'prop' }, 'Rot (°)', rot.el));
    if (d.tip) sec.append(h('div', { class: 'tiny', style: { margin: '2px 0 6px', lineHeight: 1.5 } }, d.tip));
    if (o.type === 'custom') {
      const meta = getCached(o.params.asset)?.meta;
      const us = h('select', { disabled: ro, 'aria-label': 'File units' }, ...Object.keys(UNITS).map((u) => h('option', { value: u, selected: o.params.unit === u }, u)));
      us.addEventListener('change', () => { o.params.unit = us.value; view.rebuild(o); dropToFloor(o); view.select(sel, { gizmo: !ro }); changed(); renderPanels(); });
      sec.append(h('div', { class: 'prop', title: 'What one unit in the file means. Print files are almost always mm.' }, 'File units', us));
      if (meta) {
        const s = customScale(o.params);
        sec.append(h('div', { class: 'tiny', style: { margin: '2px 0 6px' } },
          `${fmtMm(meta.size.x * s)} × ${fmtMm(meta.size.y * s)} × ${fmtMm(meta.size.z * s)} mm · ${meta.triangles.toLocaleString()} triangles · ${meta.format.toUpperCase()}`));
        const at = meta.attribution;
        if (at) sec.append(h('div', { class: 'tv-credit' }, `“${at.title}” by ${at.author} on ${at.site} · ${at.license} `,
          h('a', { href: at.url, target: '_blank', rel: 'noopener' }, 'Source', icon('external', { size: 14 }))));
      } else sec.append(h('div', { class: 'tiny', style: { color: 'var(--wire, #f87171)' } }, 'Mesh file not on this device. Re-import it to see this part.'));
    }
    const UI = { cm: [100, 'cm', 0.1], mm: [1000, 'mm', 0.5], count: [1, '', 1], pct: [100, '%', 5] };
    for (const [key, label, unit = 'cm', choices] of d.paramSchema || []) {
      if (unit === 'choice') { // size, length, material…: a list, and the model rebuilds to match
        const cur = String(o.params[key] ?? choices[0][0]);
        const s = h('select', { disabled: ro, 'aria-label': label }, ...choices.map(([v, l]) => h('option', { value: String(v), selected: String(v) === cur }, l)));
        s.addEventListener('change', () => {
          if (!applyChoice(o, key, s.value)) return;
          view.rebuild(o);
          for (const w of reseat(content, o)) view.setTransform(w); // a resized wheel or motor: wheels back on the shaft
          view.select(sel, { gizmo: !ro }); changed(); renderPanels();
        });
        sec.append(h('div', { class: 'prop' }, label, s));
        continue;
      }
      const [k, suffix, step] = UI[unit];
      sec.append(h('div', { class: 'prop' }, suffix ? `${label} (${suffix})` : label, num(Math.round(o.params[key] * k * 100) / 100, (v) => {
        o.params[key] = unit === 'count' ? Math.max(1, Math.round(v)) : Math.max(unit === 'pct' ? 0.01 : 0.0002, v / k); view.rebuild(o);
        for (const w of reseat(content, o)) view.setTransform(w);
        view.select(sel, { gizmo: !ro }); changed();
      })));
    }
    if (d.specs) { // library parts: the numbers you'd check before buying (and whether it does anything in Test)
      const rows = d.specs(o.params);
      sec.append(h('div', { class: 'spec-sheet' }, h('h5', null, 'Spec sheet'),
        h('dl', null, ...rows.flatMap(([k, v]) => [h('dt', null, k), h('dd', null, String(v))])),
        h('p', { class: 'tiny' }, worksInTest(d) ? 'Works in Test.' : 'Looks and weight only: in Test it adds weight and can turn on a motor shaft, but it doesn’t sense, grip or drive anything.')));
    }
    const color = h('input', { type: 'color', value: o.color, disabled: ro });
    color.addEventListener('input', () => { o.color = color.value; view.rebuild(o); view.select(sel, { gizmo: !ro }); });
    color.addEventListener('change', () => changed());
    sec.append(h('div', { class: 'prop' }, 'Color', color));
    sec.append(h('div', { class: 'prop' }, 'Mass (g)', num(Math.round(massOf(o) * 1000 * 10) / 10, (v) => { o.mass = v > 0 ? v / 1000 : null; changed(); }, 1)));
    const fixed = h('input', { type: 'checkbox', checked: !!o.fixed, disabled: ro });
    fixed.addEventListener('change', () => { o.fixed = fixed.checked; changed(); });
    sec.append(h('div', { class: 'prop' }, 'Anchored', h('label', { class: 'row tiny' }, fixed, 'fixed in place')));
    for (const [key, label, kind, choices] of d.props || []) {
      if (kind === 'motor' || kind === 'part') { // driver boards: which motor this one drives; an HX711: which load cell it reads
        const ms = content.objects.filter((m) => (kind === 'motor' ? choices.includes(motorOf(m)?.kind) : choices.includes(m.type)));
        const what = kind === 'motor' ? (choices.includes('servo') ? 'servo' : 'motor') : CATALOG[choices[0]]?.label.toLowerCase() || 'part';
        const s = h('select', { disabled: ro, 'aria-label': label }, h('option', { value: '' }, ms.length ? `— choose a ${what} —` : `— add a ${what} first —`),
          ...ms.map((m) => h('option', { value: m.id, selected: o.props?.[key] === m.id }, m.name)));
        s.addEventListener('change', () => { o.props = { ...(o.props || {}), [key]: s.value || undefined }; changed(); renderPanels(); });
        sec.append(h('div', { class: 'prop' }, label, s));
      }
      if (kind === 'select') {
        const s = h('select', { disabled: ro, 'aria-label': label }, ...choices.map(([v, l]) => h('option', { value: v, selected: (o.props?.[key] || choices[0][0]) === v }, l)));
        s.addEventListener('change', () => { o.props = { ...(o.props || {}), [key]: s.value }; changed(); });
        sec.append(h('div', { class: 'prop' }, label, s));
      } else if (kind === 'number') {
        sec.append(h('div', { class: 'prop' }, label, num(o.props?.[key] ?? (typeof choices === 'number' ? choices : d.friction ?? 0.8), (v) => { o.props = { ...(o.props || {}), [key]: Math.max(0, v) }; changed(); })));
      }
      if (kind === 'bool') {
        const cb = h('input', { type: 'checkbox', checked: !!o.props?.[key], disabled: ro });
        cb.addEventListener('change', () => { o.props = { ...(o.props || {}), [key]: cb.checked }; changed(); });
        sec.append(h('div', { class: 'prop' }, label, h('label', { class: 'row tiny' }, cb, 'flip direction')));
      }
    }
    // attach to motor/servo (wheels, arms)
    if (!d.motor && !d.controller) {
      const motors = content.objects.filter((m) => CATALOG[m.type]?.motor);
      const selA = h('select', { disabled: ro, 'aria-label': 'Attach to motor' }, h('option', { value: '' }, '— not attached —'),
        ...motors.map((m) => h('option', { value: m.id, selected: o.attach?.to === m.id }, m.name)));
      selA.addEventListener('change', () => {
        if (selA.value) {
          o.attach = { to: selA.value };
          if (isWheel(o)) { placeOnShaft(o, byId().get(selA.value)); view.setTransform(o); }
        } else delete o.attach;
        changed(); renderPanels();
      });
      sec.append(h('div', { class: 'prop', title: 'Attached parts spin with the motor/servo shaft' }, 'Attach to', selA));
    }
    if (d.pins) {
      const conns = content.electronics.connections[o.id] || {};
      const board = boardOf(content);
      sec.append(h('div', { class: 'tiny', style: { marginTop: '6px' } }, 'Pins: ', d.pins.map((p) => `${p.name} to ${conns[p.name] != null ? pinName(board, conns[p.name]) : 'nothing'}`).join(', ')));
    }
    if (!ro) sec.append(h('div', { class: 'row', style: { marginTop: '10px', flexWrap: 'wrap' } },
      h('button', { class: 'btn sm', onclick: () => { dropToFloor(o); changed(); renderPanels(); } }, 'Drop to floor'),
      d.printable || o.type === 'custom' || o.type === 'csg' ? h('button', { class: 'btn sm', title: 'Download this part as a print-ready STL (mm)', onclick: () => exportPartSTL(o) }, icon('print'), 'STL') : null,
      h('button', { class: 'btn sm', onclick: duplicateSelected }, 'Duplicate'),
      h('button', { class: 'btn sm danger', onclick: deleteSelected }, 'Delete')));
  }

  let overviewEl = null;
  function renderOverview(replace = false) {
    const list = h('div', { class: 'olist' }, ...content.objects.map((o) =>
      pressable(h('div', { class: sel.includes(o.id) ? 'sel' : '', 'aria-pressed': String(sel.includes(o.id)), onclick: (e) => setSelection(e.shiftKey ? [...new Set([...sel, o.id])] : [o.id]) },
        icon(CATALOG[o.type]?.icon || 'box'), h('span', { class: 'grow' }, o.name), o.attach?.to ? h('span', { class: 'tiny', title: 'Attached to a motor' }, icon('link', { size: 14 })) : null), `Select ${o.name}${o.attach?.to ? ' (attached to a motor)' : ''}`)));
    const sec = h('div', { class: 'sec' }, h('h4', null, `Overview (${content.objects.length})`), content.objects.length ? list : h('div', { class: 'tiny' }, 'Empty. Add parts from the library.'));
    if (replace && overviewEl) overviewEl.replaceWith(sec); else right.append(sec);
    overviewEl = sec;
  }

  // ----- WIRING
  function drawWires() {
    const ctrl = controllerOf(content);
    const pairs = [];
    if (ctrl) for (const o of wireables(content)) for (const [pn, pin] of Object.entries(content.electronics.connections[o.id] || {})) if (pin != null) pairs.push([ctrl.id, o.id, pn]);
    view.drawWires(mode === 'wiring' || mode === 'code' ? pairs : []);
  }

  function renderWiring() {
    hint.textContent = 'Pick a pin for every connection. ~ = PWM (speed control)';
    const ctrl = controllerOf(content);
    const board = boardOf(content);
    const comps = wireables(content);
    const sec = h('div', { class: 'sec' }, h('h4', null, 'Wiring', readOnly ? null : h('button', { class: 'btn sm', onclick: () => { autoWire(content); changed(); renderPanels(); } }, icon('bolt'), 'Auto-wire')));
    left.append(sec);
    const controllers = content.objects.filter((o) => CATALOG[o.type]?.controller);
    if (controllers.length > 1) {
      const cs = h('select', { class: 'input', disabled: readOnly, 'aria-label': 'Controller board' }, ...controllers.map((c) => h('option', { value: c.id, selected: c.id === ctrl?.id }, c.name)));
      cs.addEventListener('change', () => { content.electronics.controller = cs.value; changed(); renderPanels(); });
      sec.append(h('label', { class: 'field', style: { marginBottom: '8px' } }, 'Controller', cs));
    }
    const v = validate(content);
    if (comps.length) sec.append(h('div', { class: `check ${v.ok ? 'ok' : 'bad'}` }, icon(v.ok ? 'check' : 'warning'), v.ok ? (v.issues.length ? 'Wired, with warnings' : 'Everything is wired correctly') : 'Some parts need wiring'));
    for (const i of v.issues.slice(0, 6)) sec.append(h('div', { class: 'tiny', style: { color: i.level === 'error' ? '#fda4af' : '#fcd34d', marginBottom: '4px' } }, i.text));
    if (!ctrl) { sec.append(h('div', { class: 'note' }, 'Add an Arduino Uno or ESP32 from the Electronics parts first.')); }
    if (!comps.length) sec.append(h('div', { class: 'tiny' }, 'No wireable parts yet: motors, servos, sensors, LEDs, buzzers and buttons have pins.'));
    const used = new Map();
    for (const o of comps) for (const [pn, pin] of Object.entries(content.electronics.connections[o.id] || {})) if (pin != null) used.set(pin, (used.get(pin) || 0) + 1);
    for (const o of comps) {
      const box = h('div', { class: 'wire-comp', onclick: () => { sel = [o.id]; view.select(sel, { gizmo: false }); } }, h('b', null, icon(CATALOG[o.type].icon), ' ', o.name));
      for (const p of CATALOG[o.type].pins) {
        const cur = content.electronics.connections[o.id]?.[p.name];
        const s = h('select', { disabled: readOnly || !ctrl, 'aria-label': `${o.name} ${p.label || p.name} pin`, class: cur != null && used.get(cur) > 1 ? 'bad' : '' },
          h('option', { value: '' }, '—'),
          ...board.pins.filter((bp) => !(bp.inputOnly && p.role !== 'in')).map((bp) => h('option', { value: bp.id, selected: cur === bp.id }, `${bp.name}${bp.pwm ? '~' : ''}`)));
        s.addEventListener('change', () => {
          const m = (content.electronics.connections[o.id] ||= {});
          if (s.value === '') delete m[p.name]; else m[p.name] = Number(s.value);
          changed(); renderPanels();
        });
        box.append(h('div', { class: 'wire-row' }, h('span', null, p.name, h('span', { class: 'tiny' }, ` ${p.role === 'pwm' ? '(PWM)' : p.role === 'in' ? '(input)' : '(output)'}`)), s));
      }
      sec.append(box);
    }
    // right: board pin map
    const tbl = h('table', { class: 'pins' });
    const who = new Map();
    for (const o of comps) for (const [pn, pin] of Object.entries(content.electronics.connections[o.id] || {})) if (pin != null) who.set(pin, [...(who.get(pin) || []), `${o.name} ${pn}`]);
    for (const bp of board.pins) tbl.append(h('tr', null, h('td', null, h('span', { class: `dot ${who.has(bp.id) ? 'on' : ''}` }), ` ${bp.name}${bp.pwm ? '~' : ''}`), h('td', { class: 'tiny' }, (who.get(bp.id) || []).join(', '))));
    right.append(h('div', { class: 'sec' }, h('h4', null, ctrl ? `${board.label} pins` : 'Board pins'),
      h('div', { class: 'tiny', style: { marginBottom: '6px' } }, 'VCC and GND are wired automatically from the battery.'), tbl));
    drawWires();
  }

  // ----- CODE
  let editor = null;
  function syncCodeFromContent() { editor?.setValue(content.electronics.code || ''); }
  function renderCode() {
    hint.textContent = 'Your code runs on the virtual board when you press Test.';
    // left: pin cheat sheet
    const board = boardOf(content);
    const sheet = h('div', { class: 'sec' }, h('h4', null, 'Pins'));
    const comps = wireables(content);
    if (!comps.length) sheet.append(h('div', { class: 'tiny' }, 'Nothing wired yet.'));
    for (const o of comps) {
      const m = content.electronics.connections[o.id] || {};
      sheet.append(h('div', { class: 'wire-comp' }, h('b', null, o.name),
        ...CATALOG[o.type].pins.map((p) => h('div', { class: 'tiny' }, `${p.name}: `, h('code', null, m[p.name] != null ? `${m[p.name]}  (${pinName(board, m[p.name])})` : 'not wired')))));
    }
    left.append(sheet, h('div', { class: 'sec' }, h('h4', null, 'Reference'), h('div', { class: 'tiny', html:
      'pinMode · digitalWrite · digitalRead · analogWrite · analogRead · delay · millis · pulseIn · tone · noTone · map · constrain · random · Serial.print/println · Servo.attach/write' })));

    // right: code pane replaces the right column
    right.remove();
    const pane = h('div', { class: 'code-pane' });
    main.append(pane);
    const tabs = h('div', { class: 'tabs' },
      h('button', { class: codeTab === 'blocks' ? 'on' : '', onclick: () => switchCodeTab('blocks') }, icon('blocks'), 'Blocks'),
      h('button', { class: codeTab === 'code' ? 'on' : '', onclick: () => switchCodeTab('code') }, icon('code'), 'C++'));
    const tools = h('div', { class: 'code-tools' }, tabs, h('span', { class: 'grow' }));
    pane.append(tools);
    if (codeTab === 'code') {
      if (!readOnly) {
        const tpl = h('select', { class: 'input', style: { width: 'auto' }, 'aria-label': 'Insert an example sketch' }, h('option', { value: '' }, 'Insert example…'), ...Object.entries(SKETCHES).map(([k, s]) => h('option', { value: k }, s.label)));
        tpl.addEventListener('change', () => {
          if (!tpl.value) return;
          if (content.electronics.code.trim() && !confirm('Replace your current code with this example?')) { tpl.value = ''; return; }
          content.electronics.code = SKETCHES[tpl.value].code; editor.setValue(content.electronics.code); lint(); changed(); tpl.value = '';
        });
        tools.append(tpl);
      }
      editor = codeEditor({ value: content.electronics.code || '', readOnly, onChange: (v) => { content.electronics.code = v; lintSoon(); scheduleChanged(); } });
      pane.append(editor.el);
      lint();
    } else {
      const host = h('div', { class: 'blockly-host' });
      const genPre = h('pre', { class: 'gen-code' }, 'Loading blocks…');
      const missing = h('div', { class: 'code-err', style: { display: 'none' } });
      pane.append(host, missing, genPre);
      import('./blocks.js').then(({ mountBlocks }) => mountBlocks(host, {
        content, readOnly,
        onChange: (code, json, miss) => {
          genPre.textContent = code;
          missing.style.display = miss.length ? 'block' : 'none';
          missing.textContent = miss.length ? `Not wired: ${miss.join(', ')}` : '';
          if (readOnly) return;
          content.electronics.code = code; content.electronics.blocks = json; content.electronics.codeMode = 'blocks';
          scheduleChanged();
        },
      })).then((api) => { if (mode === 'code' && codeTab === 'blocks') blocksApi = api; else api.dispose(); })
        .catch((e) => { genPre.textContent = `Couldn't load Blockly: ${e.message}`; });
    }
    drawWires();
  }
  let changedTimer = null;
  function scheduleChanged() { clearTimeout(changedTimer); changedTimer = setTimeout(() => changed(), 500); }
  let lintTimer = null;
  function lintSoon() { clearTimeout(lintTimer); lintTimer = setTimeout(lint, 300); }
  function lint() { editor?.setError(check(content.electronics.code || '')); }
  function switchCodeTab(t) {
    if (t === codeTab) return;
    if (t === 'code' && codeTab === 'blocks') toast('Showing the C++ generated from your blocks. Editing it here switches this robot to hand-written code.', 'info', 5000);
    if (t === 'blocks' && content.electronics.codeMode === 'code' && content.electronics.code.trim() && content.electronics.code !== SKETCHES.blank.code && !content.electronics.blocks) {
      if (!confirm('Blocks will replace your hand-written C++ with code generated from blocks. Continue?')) return;
    }
    codeTab = t;
    if (!readOnly) { content.electronics.codeMode = t; if (t === 'code') scheduleChanged(); }
    leaveCode(); renderPanels();
  }
  function leaveCode() {
    blocksApi?.dispose(); blocksApi = null; editor = null;
    main.querySelector('.code-pane')?.remove();
    if (!right.isConnected) main.append(right);
  }

  // ----- SIMULATE
  let serialEl = null, pinsEl = null, serialBuf = '', serialPending = '', serialFrame = 0;
  const potState = new Map(); // knob positions, kept across sim restarts
  const toggleState = new Map(), stickState = new Map(), knobState = new Map(); // Test-panel inputs for library parts, also kept
  const simIn = (o) => CATALOG[o.type]?.sim?.in;
  const clickToPress = (o) => o && (o.type === 'button' || ['contact', 'joystick', 'knob'].includes(simIn(o)));
  function renderSim() {
    hint.textContent = 'Click a push button, limit switch or joystick (or hold Space) to press it · drag to orbit';
    const worldSel = h('select', { class: 'input', 'aria-label': 'World' }, ...Object.entries(WORLDS).map(([k, w]) => h('option', { value: k, selected: k === content.settings.world }, w.label)));
    const terrSel = h('select', { class: 'input', 'aria-label': 'Terrain' }, ...Object.entries(TERRAINS).map(([k, l]) => h('option', { value: k, selected: k === content.settings.terrain }, l)));
    worldSel.onchange = () => { content.settings.world = worldSel.value; changed(); restartSim(); };
    terrSel.onchange = () => { content.settings.terrain = terrSel.value; changed(); restartSim(); };
    const playLabel = () => [icon(simPaused ? 'play' : 'pause'), simPaused ? 'Resume' : 'Pause'];
    const playBtn = h('button', { class: 'btn primary', onclick: () => { simPaused = !simPaused; playBtn.replaceChildren(...playLabel()); } }, ...playLabel());
    const followCb = h('input', { type: 'checkbox', checked: follow });
    followCb.onchange = () => { follow = followCb.checked; };
    pinsEl = h('table', { class: 'pins' });
    left.append(h('div', { class: 'sec' }, h('h4', null, 'Simulator'),
      h('div', { class: 'row', style: { marginBottom: '8px' } }, playBtn, h('button', { class: 'btn', onclick: restartSim }, icon('restart'), 'Restart')),
      h('label', { class: 'field', style: { marginBottom: '8px' } }, 'World', worldSel),
      h('label', { class: 'field', style: { marginBottom: '8px' } }, 'Terrain', terrSel),
      h('label', { class: 'row tiny' }, followCb, 'Camera follows robot')),
    h('div', { class: 'sec' }, h('h4', null, 'Live pins'), pinsEl));
    if (content.objects.some((o) => o.type === 'ir_receiver')) {
      const pad = h('div', { class: 'ir-remote' });
      for (const [label, code] of IR_BUTTONS) {
        if (!label) { pad.append(h('span')); continue; }
        const arrow = { up: 'Up', back: 'Left', forward: 'Right', down: 'Down' }[label];
        const b = h('button', { class: 'btn sm', title: `NEC 0x${code.toString(16).toUpperCase().padStart(2, '0')}`, 'aria-label': arrow ? `${arrow} key` : null }, arrow ? icon(label) : label);
        let timer = null;
        const stop = () => { clearInterval(timer); timer = null; };
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); sim?.hw?.irSend(code); stop(); timer = setInterval(() => sim?.hw?.irSend(code, true), 110); });
        b.addEventListener('pointerup', stop); b.addEventListener('pointerleave', stop);
        pad.append(b);
      }
      left.append(h('div', { class: 'sec' }, h('h4', null, 'IR remote'), pad, h('div', { class: 'tiny', style: { marginTop: '6px' } }, 'Or use the arrow keys, Enter (OK) and 0–9.')));
    }
    const sliders = content.objects.filter((o) => o.type === 'potentiometer' || simIn(o) === 'slider' || simIn(o) === 'load');
    if (sliders.length) left.append(h('div', { class: 'sec' }, h('h4', null, 'Knobs and sliders'), ...sliders.map((o) => {
      const val = h('span', { class: 'tiny' });
      const load = simIn(o) === 'load', kg = parseFloat(o.params?.size) || 1; // load cell: weight on it, as % of its capacity
      const start = potState.get(o.id) ?? (load ? 0 : o.props?.start ?? CATALOG[o.type].sim?.start ?? 50);
      const sl = h('input', { type: 'range', min: 0, max: 100, step: 1, value: start, style: { width: '100%' }, 'aria-label': load ? `${o.name} weight` : o.name });
      const upd = () => { potState.set(o.id, +sl.value); val.textContent = load ? ` ${Math.round(sl.value * kg * 10)} g on it` : ` ${sl.value}%`; refreshPins(); };
      sl.addEventListener('input', upd); upd();
      return h('label', { class: 'field', style: { marginBottom: '6px' } }, h('span', null, o.name, CATALOG[o.type].sim?.label ? ` (${CATALOG[o.type].sim.label.toLowerCase()})` : '', val), sl);
    })));
    const toggles = content.objects.filter((o) => simIn(o) === 'toggle');
    if (toggles.length) left.append(h('div', { class: 'sec' }, h('h4', null, 'Switches'), ...toggles.map((o) => {
      const cb = h('input', { type: 'checkbox', checked: !!toggleState.get(o.id) });
      cb.onchange = () => { toggleState.set(o.id, cb.checked); refreshPins(); };
      return h('label', { class: 'row tiny', style: { marginBottom: '4px' } }, cb, `${o.name} on`);
    })));
    const sticks = content.objects.filter((o) => simIn(o) === 'joystick');
    if (sticks.length) left.append(h('div', { class: 'sec' }, h('h4', null, 'Joysticks'), ...sticks.map((o) => {
      const s = stickState.get(o.id) || { x: 0, y: 0 };
      stickState.set(o.id, s);
      const dot = h('div', { class: 'stick-dot' });
      const pad = h('div', { class: 'stick-pad', role: 'slider', tabindex: 0, 'aria-label': `${o.name}: drag, or use the arrow keys; Home centres it`, 'aria-valuemin': -100, 'aria-valuemax': 100, 'aria-valuenow': 0, 'aria-valuetext': 'centred' });
      const show = () => { dot.style.left = `${50 + s.x * 40}%`; dot.style.top = `${50 - s.y * 40}%`; pad.setAttribute('aria-valuetext', stickWords(Math.round(s.x * 100) / 100, Math.round(s.y * 100) / 100)); pad.setAttribute('aria-valuenow', Math.round(s.x * 100)); };
      const move = (e) => {
        const r = pad.getBoundingClientRect();
        s.x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2.5));
        s.y = Math.max(-1, Math.min(1, -((e.clientY - r.top) / r.height - 0.5) * 2.5));
        show();
      };
      pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); move(e); });
      pad.addEventListener('pointermove', (e) => { if (pad.hasPointerCapture(e.pointerId)) move(e); });
      pad.addEventListener('pointerup', () => { s.x = 0; s.y = 0; show(); }); // springs back to the middle
      pad.addEventListener('keydown', (e) => {
        if (e.key === 'Home' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); s.x = 0; s.y = 0; show(); return; } // let go of the stick
        const d = { ArrowLeft: [-0.25, 0], ArrowRight: [0.25, 0], ArrowUp: [0, 0.25], ArrowDown: [0, -0.25] }[e.key];
        if (!d) return;
        e.preventDefault(); e.stopPropagation();
        s.x = Math.max(-1, Math.min(1, s.x + d[0])); s.y = Math.max(-1, Math.min(1, s.y + d[1])); show();
      });
      pad.append(dot); show();
      return h('div', { class: 'field', style: { marginBottom: '6px' } }, h('span', null, o.name), pad);
    })));
    const knobs = content.objects.filter((o) => simIn(o) === 'knob');
    if (knobs.length) left.append(h('div', { class: 'sec' }, h('h4', null, 'Rotary encoders'), ...knobs.map((o) => {
      const n = h('span', { class: 'tiny' });
      const show = () => { n.textContent = ` ${knobState.get(o.id) || 0} clicks`; };
      const turn = (d) => { knobState.set(o.id, (knobState.get(o.id) || 0) + d); show(); };
      show();
      return h('div', { class: 'row', style: { marginBottom: '6px', gap: '6px' } }, h('span', { class: 'tiny', style: { flex: 1 } }, o.name, n),
        h('button', { class: 'btn sm', 'aria-label': `Turn ${o.name} anticlockwise one click`, onclick: () => turn(-1) }, icon('back')),
        h('button', { class: 'btn sm', 'aria-label': `Turn ${o.name} clockwise one click`, onclick: () => turn(1) }, icon('forward')));
    })));
    serialEl = h('div', { class: 'serial' });
    const sendIn = h('input', { class: 'input', placeholder: 'Send…', 'aria-label': 'Text to send to the board over Serial', style: { flex: 1, minWidth: 0 } });
    const eolSel = h('select', { class: 'input', style: { width: 'auto', flex: 'none', padding: '6px 4px', fontSize: '12.5px' }, title: 'Line ending', 'aria-label': 'Line ending' },
      h('option', { value: '\n' }, 'Newline'), h('option', { value: '' }, 'No ending'), h('option', { value: '\r\n' }, 'CR+LF'));
    const send = () => {
      if (!sim?.hw) return;
      sim.hw.rx = (sim.hw.rx || '') + sendIn.value + eolSel.value;
      serialWrite(`> ${sendIn.value}`, 'sys');
      sendIn.value = '';
    };
    sendIn.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') send(); });
    sendIn.addEventListener('keyup', (e) => e.stopPropagation());
    const sendRow = h('div', { class: 'row', style: { marginTop: '6px', gap: '6px' } }, sendIn, eolSel, h('button', { class: 'btn sm', onclick: send }, 'Send'));
    right.append(h('div', { class: 'sec' }, h('h4', null, 'Serial monitor', h('button', { class: 'btn sm ghost', onclick: () => { serialBuf = ''; serialPending = ''; serialEl.textContent = ''; } }, 'Clear')), serialEl, sendRow),
      h('div', { class: 'sec' }, h('h4', null, 'Tips'), h('div', { class: 'tiny', html:
        'Wheels must be <b>attached</b> to a motor (Design panel) to spin.<br>Touching parts are glued into one rigid body.<br>Sensors look along the part\'s blue (+Z) axis; IR sensors look down.' })));
    serialEl.textContent = serialBuf;
  }

  // Every update re-lays out the whole monitor, so a sketch printing in a loop with no
  // delay() used to freeze the page. Printed text is collected and shown once per frame
  // (or after 100 ms if no frame comes), and the monitor keeps only the tail.
  function serialWrite(text, cls) {
    if (!serialEl) return;
    if (cls) { flushSerial(); serialEl.append(h('div', { class: cls }, text)); serialEl.scrollTop = serialEl.scrollHeight; return; }
    serialBuf += text;
    if (serialBuf.length > 20000) serialBuf = serialBuf.slice(-15000);
    serialPending += text;
    if (serialPending.length > 20000) serialPending = serialPending.slice(-15000);
    if (!serialFrame) serialFrame = [requestAnimationFrame(flushSerial), setTimeout(flushSerial, 100)];
  }
  function flushSerial() {
    if (serialFrame) { cancelAnimationFrame(serialFrame[0]); clearTimeout(serialFrame[1]); }
    serialFrame = 0;
    if (!serialPending || !serialEl) return;
    const text = serialPending;
    serialPending = '';
    const last = serialEl.lastChild;
    if (last && last.nodeType === 3) {
      const all = last.textContent + text;
      last.textContent = all.length > 20000 ? all.slice(-15000) : all;
    } else serialEl.append(document.createTextNode(text));
    if (serialEl.childNodes.length > 400) serialEl.firstChild.remove();
    serialEl.scrollTop = serialEl.scrollHeight;
  }

  async function startSim() {
    const { Simulation } = await import('./physics.js');
    // persist live transforms before sim moves meshes around
    const v = validate(content);
    sim = new Simulation({
      content, view,
      world: content.settings.world, terrain: content.settings.terrain,
      onSerial: (t) => serialWrite(t),
      onError: (e) => serialWrite(`Error: ${e.message}`, 'err'),
      onNote: (t) => serialWrite(`Note: ${t}`, 'err'),
    });
    sim.potValues = potState;
    sim.toggles = toggleState; sim.sticks = stickState; sim.knobs = knobState;
    try { await sim.start(); }
    catch (e) { console.error(e); toast(`Simulator failed to start: ${e.message}`, 'error', 6000); return; }
    if (mode !== 'sim') { sim.dispose(); sim = null; rebuildAll(); return; }
    serialWrite(`${WORLDS[content.settings.world].label}, ${(TERRAINS[content.settings.terrain] || 'Flat floor').toLowerCase()}`, 'sys');
    if (!content.objects.some((o) => CATALOG[o.type]?.controller)) serialWrite('No controller on this robot: physics only.', 'sys');
    else if (!sim.sketch) serialWrite('No code running.', 'sys');
    for (const i of v.issues) if (i.level === 'error') serialWrite(`Warning: ${i.text}`, 'sys');
  }
  function stopSim() {
    if (!sim) return;
    sim.dispose(); sim = null;
    // restore build-time transforms
    for (const o of content.objects) view.setTransform(o);
    rebuildAll();
  }
  async function restartSim() { stopSim(); serialBuf = ''; serialPending = ''; if (serialEl) serialEl.textContent = ''; simPaused = false; renderPanels(); await startSim(); }

  // per-frame sim hook
  let pinsT = 0;
  view.frameHooks.add((dt) => {
    if (!sim || simPaused) return;
    sim.update(dt);
    if (follow) {
      const p = sim.focusPoint();
      if (p) { const d = p.clone().sub(view.orbit.target).multiplyScalar(Math.min(1, dt * 3)); view.orbit.target.add(d); view.camera.position.add(d); }
    }
    pinsT += dt;
    if (pinsT > 0.15) refreshPins();
  });
  function refreshPins() { // also straight after a Test-panel input changes, so it shows even while paused
    if (!sim || !pinsEl) return;
    pinsT = 0;
    clear(pinsEl);
    const rows = sim.pinStates();
      if (!rows.length) pinsEl.append(h('tr', null, h('td', { class: 'tiny' }, 'No wired pins.')));
      for (const r of rows) pinsEl.append(h('tr', null, h('td', null, h('span', { class: `dot ${r.on ? 'on' : ''}` }), ` ${r.name}`, h('div', { class: 'tiny' }, r.label)), h('td', null, r.value)));
  }
  // pressing buttons
  view.onPointerDown = (e) => {
    if (!sim) return;
    const id = view.pick(e);
    if (id && clickToPress(content.objects.find((o) => o.id === id))) { sim.pressed.add(id); view.orbit.enabled = false; }
  };
  view.onPointerUp = () => { if (sim) { sim.pressed.clear(); view.orbit.enabled = true; } };

  // ------------------------------------------------------------------ modes
  async function setMode(m) {
    if (m === mode) return;
    const prev = mode;
    if (prev === 'code') leaveCode();
    if (prev === 'sim') stopSim();
    mode = m;
    view.pickEnabled = m !== 'sim';
    view.select(m === 'sim' ? [] : sel, { gizmo: m === 'build' && !readOnly });
    if (m !== 'wiring' && m !== 'code') view.drawWires([]);
    renderPanels();
    if (m === 'sim') { doSave(); serialBuf = ''; serialPending = ''; simPaused = false; await startSim(); }
  }

  // ------------------------------------------------------------------ keyboard
  const onKey = (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return;
    if (document.querySelector('.modal-bg')) return;
    if (e.code === 'Space' && sim) { e.preventDefault(); if (e.type === 'keydown') sim.pressed.add('*'); else sim.pressed.delete('*'); return; }
    if (sim?.hw && e.type === 'keydown' && content.objects.some((o) => o.type === 'ir_receiver')) {
      const code = IR_KEYS[e.key];
      if (code != null) { e.preventDefault(); sim.hw.irSend(code, e.repeat); return; }
    }
    if (e.type !== 'keydown') return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); return; }
    if ((e.ctrlKey || e.metaKey) && k === 's') { e.preventDefault(); doSave(); return; }
    if (mode !== 'build' || readOnly) { if (k === 'f') view.frame(content.objects); return; }
    if ((e.ctrlKey || e.metaKey) && k === 'd') { e.preventDefault(); duplicateSelected(); return; }
    if (k === 'delete' || k === 'backspace') { e.preventDefault(); deleteSelected(); }
    else if (k === 'w') { view.setMode('translate'); renderPanels(); }
    else if (k === 'e') { view.setMode('rotate'); renderPanels(); }
    else if (k === 'f') view.frame(sel.length ? sel.map((id) => byId().get(id)) : content.objects);
    else if (k === 'escape') setSelection([]);
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  // Start a last save; if it may not finish (cloud) the browser asks before leaving.
  const onUnload = (e) => { if (dirty) doSave(); if (isCloud && saving) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', onUnload);

  async function exit() { if (dirty) doSave(); if (saving) { setStatus('Saving…'); await saving; } if (dirty) { toast('Your last changes could not be saved.', 'error', 6000); return; } onExit(); }

  // drop 3D-print files (or a dragged link) onto the viewport
  if (!readOnly) {
    viewHost.addEventListener('dragover', (e) => { e.preventDefault(); viewHost.classList.add('dropping'); });
    viewHost.addEventListener('dragleave', () => viewHost.classList.remove('dropping'));
    viewHost.addEventListener('drop', (e) => {
      e.preventDefault(); viewHost.classList.remove('dropping');
      if (mode !== 'build') setMode('build');
      const files = [...(e.dataTransfer.files || [])];
      if (files.length) importFiles(files);
      else { const url = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain'); if (url) importLink(url.split('\n')[0]); }
    });
  }
  if (missingAssets.length) toast(`${missingAssets.length} imported part(s) are stored on another device and show as red boxes.`, 'error', 6000);

  renderPanels();
  modeBtns.build.classList.add('on');

  // first visit: a short tour of the editor
  let tour = null;
  const tourTimer = !readOnly && !tourSeen() ? setTimeout(() => { if (shell.isConnected) tour = editorTour((sel) => shell.querySelector(sel)); }, 700) : null;

  return function cleanup() {
    clearTimeout(tourTimer);
    if (document.querySelector('.tour')) tour?.end();
    if (dirty) doSave();
    clearTimeout(saveTimer);
    stopSim();
    blocksApi?.dispose();
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('keyup', onKey);
    window.removeEventListener('beforeunload', onUnload);
    view.dispose();
    shell.remove();
    leaveWorkspace();
  };
}

const slug = (s) => (s || 'robot').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'robot';
