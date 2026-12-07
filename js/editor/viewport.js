// three.js viewport: camera/orbit, transform gizmo, picking, selection boxes, wires.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { buildObject, applyTransform } from './catalog.js';
import { buildCsgMesh } from './csg.js';
import { studioEnvironment } from './surfaces.js';
import { sceneColors } from '../ui/theme.js';

export class Viewport {
  constructor(host, { onSelect, onTransformEnd, onTransforming }) {
    this.host = host;
    this.onSelect = onSelect;
    this.onTransformEnd = onTransformEnd;
    this.onTransforming = onTransforming;
    this.groups = new Map();
    this.selHelpers = [];

    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }));
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    host.append(r.domElement);
    r.domElement.tabIndex = 0;

    const s = (this.scene = new THREE.Scene());
    const sc = sceneColors();
    s.background = new THREE.Color(sc.bg);
    s.fog = new THREE.Fog(sc.bg, 4, 14);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.005, 60);
    this.camera.position.set(0.45, 0.35, 0.55);

    s.environment = studioEnvironment(r); // soft studio reflections: metal looks like metal
    s.environmentIntensity = 0.9;
    s.add(new THREE.HemisphereLight('#dbeafe', '#1e293b', 0.7));
    const sun = (this.sun = new THREE.DirectionalLight('#ffffff', 2.4));
    sun.position.set(1.5, 3, 1.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -1.5, right: 1.5, top: 1.5, bottom: -1.5, near: 0.1, far: 8 });
    sun.shadow.bias = -0.0004;
    s.add(sun, sun.target);

    const ground = (this.ground = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: sc.ground, roughness: 1 })));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.name = 'ground';
    s.add(ground);
    this.grid = new THREE.GridHelper(2, 40, sc.grid1, sc.grid2);
    this.grid.position.y = 0.0004;
    s.add(this.grid);
    this.axes = new THREE.AxesHelper(0.15); this.axes.position.y = 0.001; this.axes.visible = false;
    s.add(this.axes);

    this.orbit = new OrbitControls(this.camera, r.domElement);
    this.orbit.target.set(0, 0.04, 0);
    this.orbit.enableDamping = true;
    this.orbit.minDistance = 0.08; this.orbit.maxDistance = 8;
    this.orbit.maxPolarAngle = Math.PI * 0.495;

    this.gizmo = new TransformControls(this.camera, r.domElement);
    this.gizmo.setSize(0.8);
    this.gizmo.setTranslationSnap(0.005);
    this.gizmo.setRotationSnap(THREE.MathUtils.degToRad(15));
    this.snap = true; this.view = '3d';
    this.gizmo.addEventListener('dragging-changed', (e) => {
      this.orbit.enabled = !e.value;
      if (!e.value && this.gizmo.object) this.onTransformEnd(this.gizmo.object);
    });
    this.gizmo.addEventListener('objectChange', () => { this.refreshSelectionBoxes(); this.onTransforming?.(this.gizmo.object); });
    s.add(this.gizmo.getHelper());

    // follow the light/dark toggle
    this.onTheme = () => {
      const c = sceneColors();
      s.background.set(c.bg); s.fog.color.set(c.bg); ground.material.color.set(c.ground);
      const old = this.grid, grid = new THREE.GridHelper(2, 40, c.grid1, c.grid2);
      grid.position.copy(old.position); grid.visible = old.visible;
      s.remove(old); old.geometry.dispose(); old.material.dispose();
      s.add(grid); this.grid = grid;
    };
    window.addEventListener('themechange', this.onTheme);

    this.wireGroup = new THREE.Group();
    s.add(this.wireGroup);

    // picking (click without drag)
    this.ray = new THREE.Raycaster();
    let down = null;
    r.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; this.onPointerDown?.(e); });
    r.domElement.addEventListener('pointerup', (e) => {
      this.onPointerUp?.(e);
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4 || this.gizmo.dragging) return;
      if (this.pickEnabled === false) return;
      const id = this.pick(e);
      this.onSelect(id, e.shiftKey || e.ctrlKey || e.metaKey);
    });

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    this.clock = new THREE.Clock();
    this.frameHooks = new Set();
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      const dt = this.clock.getDelta();
      for (const fn of this.frameHooks) fn(dt);
      this.orbit.update();
      r.render(s, this.camera);
    };
    loop();
  }

  resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  pointerNDC(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  }

  pick(e) {
    this.ray.setFromCamera(this.pointerNDC(e), this.camera);
    const hits = this.ray.intersectObjects([...this.groups.values()], true);
    for (const h of hits) {
      let o = h.object;
      while (o && !o.userData.id) o = o.parent;
      if (o) return o.userData.id;
    }
    return null;
  }

  // ---- object management
  add(obj) {
    const g = buildObject(obj, buildCsgMesh);
    this.scene.add(g);
    this.groups.set(obj.id, g);
    return g;
  }
  remove(id) {
    const g = this.groups.get(id);
    if (!g) return;
    if (this.gizmo.object === g) this.gizmo.detach();
    this.scene.remove(g);
    g.traverse((m) => { if (m.isMesh) { if (!m.geometry.userData.shared) m.geometry.dispose(); m.material.dispose(); } });
    this.groups.delete(id);
  }
  rebuild(obj) { const sel = this.gizmo.object?.userData.id === obj.id; this.remove(obj.id); const g = this.add(obj); if (sel) this.gizmo.attach(g); return g; }
  clearAll() { for (const id of [...this.groups.keys()]) this.remove(id); }
  setTransform(obj) { const g = this.groups.get(obj.id); if (g) applyTransform(g, obj); this.refreshSelectionBoxes(); }

  select(ids, { gizmo = true } = {}) {
    this.selected = ids;
    const last = ids[ids.length - 1];
    if (gizmo && last && this.groups.get(last)) this.gizmo.attach(this.groups.get(last));
    else this.gizmo.detach();
    this.refreshSelectionBoxes();
  }
  refreshSelectionBoxes() {
    for (const hlp of this.selHelpers) { this.scene.remove(hlp); hlp.geometry.dispose(); }
    this.selHelpers = [];
    for (const id of this.selected || []) {
      const g = this.groups.get(id);
      if (!g) continue;
      const b = new THREE.BoxHelper(g, id === this.selected[this.selected.length - 1] ? '#2dd4bf' : '#818cf8');
      this.scene.add(b); this.selHelpers.push(b);
    }
  }
  setMode(m) { this.gizmo.setMode(m); }

  // ---- wiring visualization: curved wires from controller to each component
  drawWires(pairs) {
    while (this.wireGroup.children.length) { const c = this.wireGroup.children.pop(); c.geometry.dispose(); c.material.dispose(); }
    const colors = ['#f87171', '#fbbf24', '#4ade80', '#60a5fa', '#c084fc', '#f472b6', '#2dd4bf', '#fb923c'];
    pairs.forEach(([fromId, toId, label], i) => {
      const a = this.groups.get(fromId), b = this.groups.get(toId);
      if (!a || !b) return;
      const pa = a.getWorldPosition(new THREE.Vector3()), pb = b.getWorldPosition(new THREE.Vector3());
      const mid = pa.clone().lerp(pb, 0.5); mid.y = Math.max(pa.y, pb.y) + 0.03 + pa.distanceTo(pb) * 0.25;
      const curve = new THREE.QuadraticBezierCurve3(pa.clone().add(new THREE.Vector3(0, 0.004 + i * 0.0015, 0)), mid, pb);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.0012, 6, false), new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.4 }));
      tube.userData.label = label;
      this.wireGroup.add(tube);
    });
  }

  // Snapping for the move/rotate handles: 5 mm steps and 15° turns, or free.
  setSnap(on) {
    this.snap = on;
    this.gizmo.setTranslationSnap(on ? 0.005 : null);
    this.gizmo.setRotationSnap(on ? THREE.MathUtils.degToRad(15) : null);
  }

  // Look at the orbit target from above, the front (+Z), the right side (+X), or the
  // usual three-quarter angle, keeping the current distance.
  viewFrom(name) {
    const t = this.orbit.target, d = Math.max(0.15, this.camera.position.distanceTo(t));
    const dirs = { top: [0, 1, 0.0001], front: [0, 0.12, 1], side: [1, 0.12, 0], '3d': [0.45, 0.35, 0.55] };
    const v = new THREE.Vector3(...(dirs[name] || dirs['3d'])).normalize();
    this.camera.position.copy(t).addScaledVector(v, d);
    this.camera.lookAt(t);
    this.view = name;
  }

  frame(objs) {
    const box = new THREE.Box3();
    for (const o of objs) { const g = this.groups.get(o.id); if (g) box.expandByObject(g); }
    if (box.isEmpty()) { this.orbit.target.set(0, 0.04, 0); return; }
    const c = box.getCenter(new THREE.Vector3());
    const r = Math.max(0.08, box.getSize(new THREE.Vector3()).length());
    const dir = this.camera.position.clone().sub(this.orbit.target).normalize();
    this.orbit.target.copy(c);
    this.camera.position.copy(c).addScaledVector(dir, r * 1.6);
  }

  snapshot(w = 400, h = 250) {
    const helpers = [this.gizmo.getHelper(), this.grid, this.axes, ...this.selHelpers];
    const vis = helpers.map((x) => x.visible);
    helpers.forEach((x) => (x.visible = false));
    this.renderer.render(this.scene, this.camera);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const src = this.renderer.domElement;
    const sr = src.width / src.height, dr = w / h;
    let sw = src.width, sh = src.height, sx = 0, sy = 0;
    if (sr > dr) { sw = sh * dr; sx = (src.width - sw) / 2; } else { sh = sw / dr; sy = (src.height - sh) / 2; }
    c.getContext('2d').drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
    helpers.forEach((x, i) => (x.visible = vis[i]));
    return c.toDataURL('image/jpeg', 0.72);
  }

  dispose() {
    window.removeEventListener('themechange', this.onTheme);
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.gizmo.dispose();
    this.orbit.dispose();
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // free the GPU context now: browsers cap how many stay alive
    this.renderer.domElement.remove();
  }
}
