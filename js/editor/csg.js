// Non-destructive CSG ("Boolean" tool: Union / A − B / Intersect).
// A csg object stores its operands as children in its own local frame, so it can
// be rebuilt at load time and split back apart.

import * as THREE from 'three';
import { Brush, Evaluator, ADDITION, SUBTRACTION, INTERSECTION } from 'three-bvh-csg';
import { primitiveGeometry, CATALOG } from './catalog.js';

const evaluator = new Evaluator();
evaluator.attributes = ['position', 'normal'];
evaluator.useGroups = false;
const OPS = { union: ADDITION, subtract: SUBTRACTION, intersect: INTERSECTION };
const cache = new Map();

function brushFor(o) {
  let geo;
  if (o.type === 'csg') geo = csgGeometry(o).clone();
  else {
    const d = CATALOG[o.type];
    geo = d?.geometry ? d.geometry(o.params) : primitiveGeometry(o.type === 'plate' ? 'box' : o.type, o.params);
    geo ||= new THREE.BoxGeometry(0.03, 0.03, 0.03); // imported mesh missing on this device
  }
  geo = geo.index ? geo.toNonIndexed() : geo;
  geo.deleteAttribute('uv');
  const b = new Brush(geo);
  b.position.set(o.position.x, o.position.y, o.position.z);
  b.rotation.set(...['x', 'y', 'z'].map((k) => THREE.MathUtils.degToRad(o.rotation[k])), 'XYZ');
  b.updateMatrixWorld(true);
  return b;
}

export function csgGeometry(o) {
  const key = JSON.stringify([o.op, o.children]);
  if (cache.has(key)) return cache.get(key);
  const [first, ...rest] = o.children;
  let acc = brushFor(first);
  for (const c of rest) acc = evaluator.evaluate(acc, brushFor(c), OPS[o.op]);
  const geo = acc.geometry;
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.userData.shared = true; // cached: viewport must not dispose it
  if (cache.size > 200) cache.clear();
  cache.set(key, geo);
  return geo;
}

export function buildCsgMesh(o) {
  const m = new THREE.Mesh(csgGeometry(o), new THREE.MeshStandardMaterial({ color: o.color, roughness: 0.55 }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

export const canCsg = (o) => !!CATALOG[o.type]?.csgable;

// Combine objects (already in world space, no parents) into one csg object.
export function combine(objs, op, idFn) {
  const c = new THREE.Vector3();
  objs.forEach((o) => c.add(new THREE.Vector3(o.position.x, o.position.y, o.position.z)));
  c.divideScalar(objs.length);
  const children = objs.map((o) => ({ ...structuredClone(o), position: { x: o.position.x - c.x, y: o.position.y - c.y, z: o.position.z - c.z } }));
  const labels = { union: 'Union', subtract: 'Cut', intersect: 'Intersect' };
  return {
    id: idFn(), type: 'csg', op, name: `${labels[op]} shape`, children,
    position: { x: c.x, y: c.y, z: c.z }, rotation: { x: 0, y: 0, z: 0 },
    color: objs[0].color, params: {}, mass: null, fixed: false, props: {},
  };
}

// Split a csg object back into world-space parts. Only exact when the csg
// object itself hasn't been rotated; otherwise we bake its rotation into the
// children's positions (and rotations via quaternion composition).
export function split(o) {
  const parentQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(...['x', 'y', 'z'].map((k) => THREE.MathUtils.degToRad(o.rotation[k])), 'XYZ'));
  const parentP = new THREE.Vector3(o.position.x, o.position.y, o.position.z);
  return o.children.map((c) => {
    const p = new THREE.Vector3(c.position.x, c.position.y, c.position.z).applyQuaternion(parentQ).add(parentP);
    const q = parentQ.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...['x', 'y', 'z'].map((k) => THREE.MathUtils.degToRad(c.rotation[k])), 'XYZ')));
    const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
    return { ...c, position: { x: p.x, y: p.y, z: p.z }, rotation: { x: THREE.MathUtils.radToDeg(e.x), y: THREE.MathUtils.radToDeg(e.y), z: THREE.MathUtils.radToDeg(e.z) } };
  });
}
