// Offscreen thumbnail renderer for project content (used for seeded examples).
import * as THREE from 'three';
import { buildObject } from './catalog.js';
import { studioEnvironment } from './surfaces.js';
import { migrateContent } from './migrate.js';

export function renderThumbnail(content, w = 400, h = 250) {
  content = migrateContent(structuredClone(content));
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  try {
    renderer.setSize(w, h, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#e6ece7');
    scene.environment = studioEnvironment(renderer); scene.environmentIntensity = 0.9;
    scene.add(new THREE.HemisphereLight('#dbeafe', '#1e293b', 0.8));
    const sun = new THREE.DirectionalLight('#fff', 2.2); sun.position.set(1.5, 3, 1.2); scene.add(sun);
    const group = new THREE.Group();
    for (const o of content.objects || []) if (o.type !== 'csg') group.add(buildObject(o));
    scene.add(group);
    const box = new THREE.Box3().setFromObject(group);
    if (box.isEmpty()) return null;
    const c = box.getCenter(new THREE.Vector3());
    const r = box.getSize(new THREE.Vector3()).length();
    const cam = new THREE.PerspectiveCamera(38, w / h, 0.005, 20);
    cam.position.copy(c).add(new THREE.Vector3(0.75, 0.6, 0.85).normalize().multiplyScalar(r * 1.45));
    cam.lookAt(c);
    renderer.render(scene, cam);
    return renderer.domElement.toDataURL('image/jpeg', 0.75);
  } catch {
    return null; // no WebGL: cards fall back to the placeholder
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
