// The home page's live picture: the Line Follower example really running on the line
// track, camera following, no panels and no input. The still <img> already in `host`
// stays put (and shows) on phones, with reduced motion, or when WebGL is unavailable.
const NOOP = () => {};

// Probe, then give the context straight back: browsers keep only ~16 alive.
export function webglWorks() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch { return false; }
}

export function mountHeroSim(host, content) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return NOOP;
  if (window.innerWidth < 700) return NOOP;
  if (!webglWorks()) return NOOP;

  let disposed = false, view = null, sim = null;
  const stage = document.createElement('div');
  stage.className = 'hero-stage';
  stage.setAttribute('aria-hidden', 'true');
  host.append(stage);

  const cleanup = () => {
    disposed = true;
    try { sim?.dispose(); } catch {}
    try { view?.dispose(); } catch {}
    stage.remove();
    host.classList.remove('live');
  };

  (async () => {
    const [{ Viewport }, { Simulation }, { ensureElectronics }] = await Promise.all([
      import('../editor/viewport.js'), import('../editor/physics.js'), import('../editor/electronics.js')]);
    if (disposed) return;
    const c = structuredClone(content);
    ensureElectronics(c);
    view = new Viewport(stage, { onSelect: NOOP, onTransforming: NOOP, onTransformEnd: NOOP });
    view.pickEnabled = false;
    view.orbit.enabled = false;
    view.renderer.domElement.tabIndex = -1;
    view.grid.visible = false;
    for (const o of c.objects) view.add(o);
    // behind and to the right of the robot, looking along the track
    const offset = { x: 0.3, y: 0.21, z: -0.28 };
    view.camera.position.set(offset.x, offset.y, offset.z);
    view.orbit.target.set(0, 0.03, 0.08);
    sim = new Simulation({ content: c, view, world: 'earth', terrain: 'line' });
    await sim.start();
    if (disposed) { cleanup(); return; }
    view.frameHooks.add((dt) => {
      sim.update(dt);
      const p = sim.focusPoint();
      if (!p) return;
      const k = Math.min(1, dt * 2.5);
      view.orbit.target.x += (p.x - view.orbit.target.x) * k;
      view.orbit.target.z += (p.z - view.orbit.target.z) * k;
      view.camera.position.set(view.orbit.target.x + offset.x, offset.y, view.orbit.target.z + offset.z);
    });
    host.classList.add('live');
  })().catch((e) => { console.warn('hero sim', e); cleanup(); });

  return cleanup;
}
