import * as THREE from 'three';
import { h } from '../ui/dom.js';
import { nav, footer } from '../ui/chrome.js';
import { currentUser } from '../data/db.js';
import { buildObject } from '../editor/catalog.js';
import { EXAMPLES } from '../data/seed.js';
import { sceneColors } from '../ui/theme.js';
import { icon } from '../ui/icons.js';
import { migrateContent } from '../editor/migrate.js';

export default function landing({ app }) {
  const u = currentUser();
  const canvasHost = h('div', { class: 'hero-canvas' });
  app.append(
    nav('/'),
    h('main', { class: 'page' },
      h('section', { class: 'hero' },
        h('div', null,
          h('span', { class: 'badge indigo' }, 'Free · runs in your browser'),
          h('h1', { style: { marginTop: '14px' } }, 'Build a robot. ', h('em', null, 'Code it. Test it.')),
          h('p', null, 'Sprocket Studio is a 3D robot workshop. Snap together motors, wheels and sensors, wire them to a virtual Arduino, program it with blocks or real C++, then watch it drive in a physics simulator.'),
          h('div', { class: 'row', style: { marginTop: '22px', gap: '10px' } },
            h('a', { class: 'btn lg primary', href: u ? '#/dashboard' : '#/signup' }, u ? 'Open my workshop' : 'Start building, free'),
            h('a', { class: 'btn lg', href: '#/community' }, 'See community builds'))),
        canvasHost),
      h('section', { class: 'features' },
        feature(icon('box', { size: 26 }), '3D CAD', 'Shapes, chassis plates and Boolean union / subtract / intersect.'),
        feature(icon('motor', { size: 26 }), 'Real mechanics', 'Gear motors, servos, wheels and casters on a Rapier physics engine.'),
        feature(icon('wire', { size: 26 }), 'Wiring & code', 'Pick a pin for every wire, then write Arduino C++ or snap blocks.'),
        feature(icon('play', { size: 26 }), 'Test before you build', 'Line tracks, obstacle rooms, ramps and Moon gravity.')),
      h('section', { class: 'steps' },
        step(1, 'Build', 'Drop parts on the grid, move and rotate them, attach wheels to motors.'),
        step(2, 'Wire & code', 'Connect sensors and motors to pins. Program the brain with blocks or C++.'),
        step(3, 'Run it', 'Press Simulate. Watch the Serial monitor, tweak, repeat, then share a link.')),
    ),
    footer(),
  );
  return turntable(canvasHost);
}

const feature = (ico, title, text) => h('div', { class: 'feature' }, h('div', { class: 'ico' }, ico), h('h2', { class: 'h3' }, title), h('p', null, text));
const step = (n, title, text) => h('div', { class: 'step' }, h('b', null, n), h('h2', { class: 'h3' }, title), h('p', { class: 'muted' }, text));

// Spinning preview of the line follower example.
function turntable(host) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  host.append(renderer.domElement);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(35, 4 / 3, 0.01, 10);
  cam.position.set(0.32, 0.22, 0.32); cam.lookAt(0, 0.04, 0);
  scene.add(new THREE.HemisphereLight('#e0f2fe', '#0f172a', 1.6));
  const sun = new THREE.DirectionalLight('#fff', 2.4); sun.position.set(1, 2, 1); scene.add(sun);
  const robot = new THREE.Group();
  for (const o of migrateContent(EXAMPLES.lineFollower().content).objects) robot.add(buildObject(o));
  scene.add(robot);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.004, 64), new THREE.MeshStandardMaterial({ color: sceneColors().accent, transparent: true, opacity: 0.22 }));
  disc.position.y = -0.002; scene.add(disc);
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let raf;
  const resize = () => { const w = host.clientWidth, hh = host.clientHeight; renderer.setSize(w, hh, false); cam.aspect = w / hh; cam.updateProjectionMatrix(); };
  const ro = new ResizeObserver(resize); ro.observe(host); resize();
  const tick = (t) => {
    raf = requestAnimationFrame(tick);
    robot.rotation.y = still ? 0.6 : t / 2600;
    robot.traverse((m) => { if (m.name === 'spin') m.rotation.y = t / 60; });
    renderer.render(scene, cam);
  };
  raf = requestAnimationFrame(tick);
  return { cleanup() { cancelAnimationFrame(raf); ro.disconnect(); renderer.dispose(); } };
}
