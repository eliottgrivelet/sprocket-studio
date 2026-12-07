// Wheels on motor shafts: where an attached wheel sits, and keeping it there when
// the wheel or its motor changes (moved, turned, resized).
import * as THREE from 'three';
import { motorOf, isWheel, wheelDims } from './catalog.js';

const rad = THREE.MathUtils.degToRad, deg = THREE.MathUtils.radToDeg;
const r1 = (v) => Math.round(v * 10) / 10;

// Put a wheel on the end of a motor's shaft, its axle (local +X) along the shaft.
export function placeOnShaft(wheel, motor) {
  const md = motorOf(motor);
  const mq = new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(motor.rotation.x), rad(motor.rotation.y), rad(motor.rotation.z), 'XYZ'));
  const axis = new THREE.Vector3(...md.axis).applyQuaternion(mq);
  const mount = new THREE.Vector3(...md.mount).applyQuaternion(mq).add(new THREE.Vector3(motor.position.x, motor.position.y, motor.position.z));
  const p = mount.addScaledVector(axis, (wheelDims(wheel).w || 0.02) / 2 + 0.001);
  wheel.position = { x: p.x, y: p.y, z: p.z };
  const wq = mq.clone();
  if (md.axis[1] === 1) wq.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2));
  const e = new THREE.Euler().setFromQuaternion(wq, 'XYZ');
  wheel.rotation = { x: r1(deg(e.x)), y: r1(deg(e.y)), z: r1(deg(e.z)) };
}

// After part o changed: if it is an attached wheel, put it back on its shaft; if it is a
// motor, put its wheels back on its (maybe moved or resized) shaft. Returns the wheels moved.
export function reseat(content, o) {
  const moved = [];
  const motor = o.attach?.to && content.objects.find((m) => m.id === o.attach.to);
  if (motor && isWheel(o) && motorOf(motor)) { placeOnShaft(o, motor); moved.push(o); }
  if (motorOf(o)) for (const w of content.objects) if (w.attach?.to === o.id && isWheel(w)) { placeOnShaft(w, o); moved.push(w); }
  return moved;
}
