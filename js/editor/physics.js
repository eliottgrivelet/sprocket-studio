// Rapier-backed simulator.
//
// How a build becomes physics (same idea as the original's rigid "bonds" +
// "joints" + wheel "attach {motorId}" blocks):
//   1. Parts that touch (AABB overlap) are fused into one rigid body (union-find).
//   2. A part with `attach.to = <motor/servo id>` gets its own body, joined to
//      the motor's body by a revolute joint around the motor shaft.
//   3. DC motors / 360° servos drive joint velocity; 180° servos drive joint position.
//   4. Sensors are raycasts; the sketch runs on simulated time.

import * as THREE from 'three';
import RAPIER from 'rapier';
import { CATALOG, massOf, JAW, jawX } from './catalog.js';
import { Hardware } from './electronics.js';
import { Sketch } from './interpreter.js';
import { boardOf } from './electronics.js';

let rapierReady = null;
export const loadRapier = () => (rapierReady ||= RAPIER.init());

export const WORLDS = {
  earth: { label: 'Earth', g: 9.81, sky: '#0b1220' },
  moon: { label: 'Moon', g: 1.62, sky: '#05070d' },
  mars: { label: 'Mars', g: 3.71, sky: '#1c0d08' },
  zero_g: { label: 'Zero-G', g: 0, sky: '#020617' },
};
export const TERRAINS = {
  flat: 'Flat floor',
  line: 'Line track',
  obstacles: 'Obstacle room',
  ramp: 'Ramp & stairs',
  arena: 'Battle arena',
};

// Line track: a stadium loop whose left straight runs along Z through the origin.
const TRACK = { cx: 0.5, half: 0.6, R: 0.5, width: 0.032 };
export function distToLine(x, z) {
  const lx = x - TRACK.cx;
  if (Math.abs(z) <= TRACK.half) return Math.abs(Math.abs(lx) - TRACK.R);
  const cz = Math.sign(z) * TRACK.half;
  return Math.abs(Math.hypot(lx, z - cz) - TRACK.R);
}

const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
const v3 = (v) => new THREE.Vector3(v.x, v.y, v.z);

function localGeometry(group) {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert();
  const box = new THREE.Box3();
  const pts = [];
  group.traverse((m) => {
    if (!m.isMesh) return;
    const mtx = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    m.geometry.computeBoundingBox();
    box.union(m.geometry.boundingBox.clone().applyMatrix4(mtx));
    const pos = m.geometry.attributes.position;
    const stride = Math.max(1, Math.floor(pos.count / 1500));
    for (let i = 0; i < pos.count; i += stride) { tmpV.fromBufferAttribute(pos, i).applyMatrix4(mtx); pts.push(tmpV.x, tmpV.y, tmpV.z); }
  });
  return { box, pts: new Float32Array(pts) };
}

export class Simulation {
  constructor({ content, view, world = 'earth', terrain = 'flat', onSerial, onBattle, onError }) {
    this.content = content;
    this.view = view;
    this.worldName = world;
    this.terrainName = terrain;
    this.onSerial = onSerial || (() => {});
    this.onBattle = onBattle || (() => {});
    this.onError = onError || (() => {});
    this.time = 0;
    this.acc = 0;
    this.parts = new Map(); // id -> {obj, group, body, offPos, offQuat}
    this.bindings = [];
    this.projectiles = [];
    this.pressed = new Set();
    this.potValues = new Map(); // potentiometer id -> 0..100 %, set from the Simulate panel
    this.freeAngles = new Map(); // encoder motors with nothing on the shaft spin freely
    this.simGroup = new THREE.Group();
    this.prevFire = new Map();
    this.lastFire = new Map();
    this.audio = null;
    this.voices = new Map();
  }

  async start() {
    await loadRapier();
    const g = WORLDS[this.worldName].g;
    this.world = new RAPIER.World({ x: 0, y: -g, z: 0 });
    this.world.timestep = 1 / 60;
    this.world.numSolverIterations = 8; // firmer joints and contacts for small, light parts (gripper fingers)
    this.world.lengthUnit = 0.05; // parts are a few cm: allow ~0.05 mm contact error, not the default 1 mm
    this.view.scene.add(this.simGroup);
    this.buildTerrain();
    this.buildRobot();
    if (this.terrainName === 'arena') this.buildOpponent();
    this.setupElectronics();
  }

  // ---------------------------------------------------------------- terrain
  fixedBox(hx, hy, hz, x, y, z, color, rotY = 0, rotX = 0, visible = true) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, 0));
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z).setRotation(q));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(0.9), body);
    if (visible) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
      m.position.set(x, y, z); m.quaternion.copy(q); m.castShadow = m.receiveShadow = true;
      this.simGroup.add(m);
    }
    return body;
  }

  buildTerrain() {
    const t = this.terrainName;
    this.groundBody = this.fixedBox(10, 0.05, 10, 0, -0.05, 0, '#1e293b', 0, 0, false);
    this.groundHandle = this.groundBody.collider(0).handle;
    if (t === 'line') {
      const S = 4, px = 1024;
      const c = document.createElement('canvas'); c.width = c.height = px;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#e8edf3'; ctx.fillRect(0, 0, px, px);
      const img = ctx.getImageData(0, 0, px, px);
      for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
        const x = (i / px - 0.5) * S + 0.5, z = (j / px - 0.5) * S;
        if (distToLine(x, z) < TRACK.width / 2) { const k = (j * px + i) * 4; img.data[k] = img.data[k + 1] = img.data[k + 2] = 18; }
      }
      ctx.putImageData(img, 0, 0);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(S, S), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
      m.rotation.x = -Math.PI / 2; m.position.set(0.5, 0.0006, 0); m.receiveShadow = true;
      this.simGroup.add(m);
    }
    if (t === 'obstacles' || t === 'arena') {
      const half = t === 'arena' ? 1.2 : 1.5, wall = '#475569';
      this.fixedBox(half, 0.08, 0.02, 0, 0.08, half, wall);
      this.fixedBox(half, 0.08, 0.02, 0, 0.08, -half, wall);
      this.fixedBox(0.02, 0.08, half, half, 0.08, 0, wall);
      this.fixedBox(0.02, 0.08, half, -half, 0.08, 0, wall);
    }
    if (t === 'obstacles') {
      this.fixedBox(0.12, 0.08, 0.05, 0.05, 0.08, 0.7, '#f59e0b');
      this.fixedBox(0.05, 0.08, 0.2, -0.6, 0.08, 0.2, '#ef4444', 0.4);
      this.fixedBox(0.25, 0.08, 0.05, 0.7, 0.08, -0.4, '#22c55e', -0.6);
      this.fixedBox(0.08, 0.08, 0.08, -0.3, 0.08, -0.9, '#a855f7');
      // a pushable crate
      const crate = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0.6, 0.04, 0.6));
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(0.04, 0.04, 0.04).setMass(0.15), crate);
      const cm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), new THREE.MeshStandardMaterial({ color: '#b45309' }));
      cm.castShadow = true; this.simGroup.add(cm);
      this.dynamicProps = [{ body: crate, mesh: cm }];
    }
    if (t === 'ramp') {
      this.fixedBox(0.25, 0.01, 0.3, 0, 0.06, 0.75, '#0ea5e9', 0, -0.2);
      this.fixedBox(0.25, 0.06, 0.25, 0, 0.06, 1.25, '#0284c7');
      for (let i = 0; i < 4; i++) this.fixedBox(0.25, 0.01 * (i + 1), 0.06, -0.8, 0.01 * (i + 1), 0.4 + i * 0.12, '#64748b');
    }
  }

  // ---------------------------------------------------------------- robot
  buildRobot() {
    const objs = this.content.objects;
    const groups = this.view.groups;
    const byId = new Map(objs.map((o) => [o.id, o]));
    const isAttached = (o) => o.attach?.to && byId.has(o.attach.to) && CATALOG[byId.get(o.attach.to).type]?.motor;

    // world AABBs + union-find over touching parts
    const boxes = new Map();
    for (const o of objs) {
      const gr = groups.get(o.id);
      if (!gr) continue;
      const cb = CATALOG[o.type]?.colliderBox; // e.g. gripper: only the base fuses, not whatever sits between the jaws
      let box;
      if (cb) {
        gr.updateMatrixWorld(true);
        const half = new THREE.Vector3(...cb.size).multiplyScalar(0.5), c = new THREE.Vector3(...cb.center);
        box = new THREE.Box3(c.clone().sub(half), c.clone().add(half)).applyMatrix4(gr.matrixWorld);
      } else box = new THREE.Box3().setFromObject(gr);
      boxes.set(o.id, box.expandByScalar(0.0025));
    }
    const parent = new Map(objs.map((o) => [o.id, o.id]));
    const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
    // Riders: a part sitting on an attached arm/turntable (and touching nothing else
    // except motors) moves with it, e.g. a sensor on a turntable.
    const touches = (a, b) => boxes.get(a.id).intersectsBox(boxes.get(b.id));
    const carriers = objs.filter((o) => isAttached(o) && o.type !== 'wheel' && boxes.has(o.id));
    const riderOf = new Map();
    for (const o of objs) {
      if (isAttached(o) || !boxes.has(o.id) || o.fixed || CATALOG[o.type]?.motor || CATALOG[o.type]?.controller) continue;
      const c = carriers.find((a) => touches(o, a));
      if (!c) continue;
      const others = objs.some((x) => x !== o && !isAttached(x) && boxes.has(x.id) && !CATALOG[x.type]?.motor && touches(o, x));
      if (!others) riderOf.set(o.id, c.id);
    }
    const free = objs.filter((o) => !isAttached(o) && boxes.has(o.id) && !riderOf.has(o.id));
    for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) {
      if (boxes.get(free[i].id).intersectsBox(boxes.get(free[j].id))) parent.set(find(free[i].id), find(free[j].id));
    }
    const clusters = new Map();
    for (const o of objs) {
      if (!boxes.has(o.id)) continue;
      const root = isAttached(o) ? `att:${o.id}` : riderOf.has(o.id) ? `att:${riderOf.get(o.id)}` : find(o.id);
      if (!clusters.has(root)) clusters.set(root, []);
      clusters.get(root).push(o);
    }

    this.bodyOf = new Map();
    this.colliderPart = new Map();
    this.robotBodies = new Set();
    for (const members of clusters.values()) {
      // mass-weighted center
      let m = 0; const c = new THREE.Vector3();
      for (const o of members) { const mo = massOf(o); m += mo; c.addScaledVector(groups.get(o.id).getWorldPosition(tmpV), mo); }
      c.divideScalar(m || 1);
      c.y += 0.002;
      const fixed = members.some((o) => o.fixed);
      const desc = (fixed ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic()).setTranslation(c.x, c.y, c.z).setCanSleep(false);
      if (this.worldName === 'zero_g') desc.setLinearDamping(0.02).setAngularDamping(0.05);
      desc.setCcdEnabled(true);
      const body = this.world.createRigidBody(desc);
      this.robotBodies.add(body.handle);
      for (const o of members) this.addPart(o, body, c);
    }

    // joints for attached parts
    for (const o of objs) {
      if (!isAttached(o)) continue;
      const motorObj = byId.get(o.attach.to);
      const md = CATALOG[motorObj.type].motor;
      const mg = groups.get(motorObj.id), pg = groups.get(o.id);
      const bodyM = this.bodyOf.get(motorObj.id), bodyP = this.bodyOf.get(o.id);
      if (!bodyM || !bodyP || bodyM === bodyP) continue;
      mg.updateMatrixWorld(true);
      const axis = new THREE.Vector3(...md.axis).applyQuaternion(mg.getWorldQuaternion(tmpQ)).normalize();
      const anchor = o.type === 'wheel' ? pg.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(...md.mount).applyMatrix4(mg.matrixWorld);
      const t1 = bodyM.translation(), t2 = bodyP.translation();
      const data = RAPIER.JointData.revolute(
        { x: anchor.x - t1.x, y: anchor.y - t1.y, z: anchor.z - t1.z },
        { x: anchor.x - t2.x, y: anchor.y - t2.y, z: anchor.z - t2.z },
        { x: axis.x, y: axis.y, z: axis.z });
      const joint = this.world.createImpulseJoint(data, bodyM, bodyP, true);
      joint.setContactsEnabled(false);
      // Force-based: gains are real torques (N·m), independent of the wheel's tiny inertia.
      joint.configureMotorModel(RAPIER.MotorModel.ForceBased);
      const torque = md.torque || 0.1;
      this.bindings.push({ joint, motorObj, kind: md.kind, maxSpeed: md.maxSpeed || 0,
        damping: md.maxSpeed ? torque / md.maxSpeed : torque * 0.06, stiffness: torque * 3,
        // steppers/servos: closed loop on the measured shaft angle (bodies start unrotated, so
        // the world axis at build time is the axis in bodyM's frame)
        bodyM, bodyP, axisLocal: axis.clone(), anchorM: new THREE.Vector3(anchor.x - t1.x, anchor.y - t1.y, anchor.z - t1.z), angle: 0, halfSteps: md.halfSteps, torque });
    }
    this.buildGrippers(objs);

    // main body = the one carrying the controller, else the heaviest
    const ctrl = objs.find((o) => CATALOG[o.type]?.controller);
    this.mainBody = ctrl ? this.bodyOf.get(ctrl.id) : null;
    if (!this.mainBody) {
      let best = 0;
      for (const p of this.parts.values()) { const mm = p.body.mass(); if (mm > best) { best = mm; this.mainBody = p.body; } }
    }
  }

  // Each gripper finger is its own small body on a prismatic joint, so it can
  // squeeze and carry objects with real contact forces.
  buildGrippers(objs) {
    this.grippers = [];
    for (const o of objs) {
      const d = CATALOG[o.type];
      if (!d?.gripper) continue;
      const base = this.bodyOf.get(o.id), gr = this.view.groups.get(o.id);
      if (!base || !gr) continue;
      gr.updateMatrixWorld(true);
      const q = gr.getWorldQuaternion(new THREE.Quaternion());
      const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
      const bt = base.translation();
      const g = { obj: o, group: gr, base, axis, jaws: [] };
      for (const [name, s] of [['jawL', 1], ['jawR', -1]]) {
        const x0 = s * jawX(o.params.open);
        const wp = new THREE.Vector3(x0, 0, JAW.z).applyMatrix4(gr.matrixWorld);
        const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(wp.x, wp.y, wp.z)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setCanSleep(false).setCcdEnabled(true));
        const col = this.world.createCollider(RAPIER.ColliderDesc.cuboid(JAW.t / 2, JAW.h / 2, JAW.len / 2)
          .setMass(0.012).setFriction(1.5).setRestitution(0), body);
        this.colliderPart.set(col.handle, o.id);
        this.robotBodies.add(body.handle);
        const data = RAPIER.JointData.prismatic({ x: wp.x - bt.x, y: wp.y - bt.y, z: wp.z - bt.z }, { x: 0, y: 0, z: 0 }, { x: axis.x, y: axis.y, z: axis.z });
        const joint = this.world.createImpulseJoint(data, base, body, true);
        joint.setContactsEnabled(false);
        joint.configureMotorModel(RAPIER.MotorModel.ForceBased);
        const travel = o.params.open / 2 + 0.001;
        joint.setLimits?.(s > 0 ? -travel : -0.001, s > 0 ? 0.001 : travel);
        g.jaws.push({ name, s, body, joint, x0, mesh: gr.getObjectByName(name) });
      }
      this.grippers.push(g);
    }
  }

  // A joint motor acts on the part's spin about its own centre of mass, so on a long
  // arm (say a gripper 7 cm out) it is almost cancelled by the anchor constraint and
  // the arm sags. Like gravity, an external torque doesn't have that problem, so the
  // holding torque of steppers and servos is applied that way: PD on the shaft error, gains scaled
  // to the load's inertia about the shaft, capped at the motor's torque.
  holdAssist(b, err) {
    const qm = b.bodyM.rotation(), tm = b.bodyM.translation();
    const qM = new THREE.Quaternion(qm.x, qm.y, qm.z, qm.w);
    const axis = b.axisLocal.clone().applyQuaternion(qM);
    const anchor = b.anchorM.clone().applyQuaternion(qM).add(new THREE.Vector3(tm.x, tm.y, tm.z));
    const tp = b.bodyP.translation();
    const r = new THREE.Vector3(tp.x, tp.y, tp.z).sub(anchor);
    const rPerp2 = r.lengthSq() - r.dot(axis) ** 2;
    const inertia = b.bodyP.mass() * (rPerp2 + 4e-4); // + rough own inertia (~2 cm radius)
    const wp = b.bodyP.angvel(), wm = b.bodyM.angvel();
    const wRel = (wp.x - wm.x) * axis.x + (wp.y - wm.y) * axis.y + (wp.z - wm.z) * axis.z;
    const wn = 25; // rad/s bandwidth, well under the 60 Hz step rate
    b.integ = THREE.MathUtils.clamp((b.integ || 0) + err * this.world.timestep, -0.05, 0.05); // removes steady droop under gravity
    const tau = THREE.MathUtils.clamp(inertia * (wn * wn * (err + 8 * b.integ) - 2 * wn * wRel), -b.torque, b.torque);
    const rPerp = Math.sqrt(Math.max(rPerp2, 0));
    if (rPerp < 0.005) { // load centred on the shaft (a wheel): the joint motor handles it
      const imp = axis.multiplyScalar(tau * this.world.timestep);
      b.bodyP.applyTorqueImpulse({ x: imp.x, y: imp.y, z: imp.z }, true);
      if (b.bodyM.isDynamic()) b.bodyM.applyTorqueImpulse({ x: -imp.x, y: -imp.y, z: -imp.z }, true);
      return;
    }
    // Off-centre load: push tangentially at its centre of mass (as gravity does), and
    // push the motor body back at the same point, so momentum is conserved.
    const rp = r.clone().addScaledVector(axis, -r.dot(axis));
    const imp = axis.clone().cross(rp).normalize().multiplyScalar((tau / rPerp) * this.world.timestep);
    b.bodyP.applyImpulse({ x: imp.x, y: imp.y, z: imp.z }, true);
    if (b.bodyM.isDynamic()) b.bodyM.applyImpulseAtPoint({ x: -imp.x, y: -imp.y, z: -imp.z }, tp, true);
  }

  // Shaft angle of a stepper binding: twist of bodyP relative to bodyM about the axis, unwrapped.
  shaftAngle(b) {
    const qm = b.bodyM.rotation(), qp = b.bodyP.rotation();
    const rel = new THREE.Quaternion(qm.x, qm.y, qm.z, qm.w).invert().multiply(new THREE.Quaternion(qp.x, qp.y, qp.z, qp.w));
    const twist = 2 * Math.atan2(rel.x * b.axisLocal.x + rel.y * b.axisLocal.y + rel.z * b.axisLocal.z, rel.w);
    let d = twist - (b.angle % (2 * Math.PI));
    d = ((d + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    b.angle += d;
    return b.angle;
  }

  addPart(o, body, bodyPos) {
    const d = CATALOG[o.type];
    const gr = this.view.groups.get(o.id);
    gr.updateMatrixWorld(true);
    const wp = gr.getWorldPosition(new THREE.Vector3());
    const wq = gr.getWorldQuaternion(new THREE.Quaternion());
    const { box, pts } = localGeometry(gr);
    const kind = o.props?.collider || d.collider;
    let desc, center = new THREE.Vector3(), extraQ = new THREE.Quaternion();
    const p = o.params;
    if (kind === 'ball') desc = RAPIER.ColliderDesc.ball(p.r);
    else if (kind === 'cylinder') desc = RAPIER.ColliderDesc.cylinder(p.h / 2, p.r);
    else if (kind === 'cone') desc = RAPIER.ColliderDesc.cone(p.h / 2, p.r);
    else if (kind === 'wheel') { desc = RAPIER.ColliderDesc.roundCylinder(p.w / 2 - 0.002, p.r - 0.002, 0.002); extraQ.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2); }
    else if (kind === 'hull' && pts.length >= 12) desc = RAPIER.ColliderDesc.convexHull(pts);
    else if (d.colliderBox) { // e.g. gripper: base only, the jaws get their own bodies
      const [sx, sy, sz] = d.colliderBox.size;
      desc = RAPIER.ColliderDesc.cuboid(sx / 2, sy / 2, sz / 2);
      center.set(...d.colliderBox.center);
    }
    if (!desc) { // box from local bounds
      const size = box.getSize(new THREE.Vector3());
      box.getCenter(center);
      desc = RAPIER.ColliderDesc.cuboid(Math.max(size.x / 2, 0.001), Math.max(size.y / 2, 0.001), Math.max(size.z / 2, 0.001));
    }
    const off = center.clone().applyQuaternion(wq).add(wp).sub(bodyPos);
    const rot = wq.clone().multiply(extraQ);
    desc.setTranslation(off.x, off.y, off.z).setRotation({ x: rot.x, y: rot.y, z: rot.z, w: rot.w })
      .setMass(massOf(o)).setFriction(o.props?.friction ?? d.friction ?? 0.8).setRestitution(0.05);
    if (d.friction === 0) desc.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
    const col = this.world.createCollider(desc, body);
    this.colliderPart.set(col.handle, o.id);
    this.bodyOf.set(o.id, body);
    this.parts.set(o.id, { obj: o, group: gr, body, offPos: wp.clone().sub(bodyPos), offQuat: wq.clone() });
  }

  // ---------------------------------------------------------------- opponent
  buildOpponent() {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0.05, 0.9).setCanSleep(false)
      .setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)));
    const col = this.world.createCollider(RAPIER.ColliderDesc.cuboid(0.08, 0.035, 0.09).setMass(0.5).setFriction(0.8), body);
    const g = new THREE.Group();
    const red = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.4, metalness: 0.3 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.18), red); base.position.y = -0.01;
    const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.08, 0); s.lineTo(0, 0.04); s.closePath();
    const wedgeGeo = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: false }).translate(0, 0, -0.08).rotateY(-Math.PI / 2);
    const wedge = new THREE.Mesh(wedgeGeo, new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.8, roughness: 0.3 }));
    wedge.position.set(0, -0.035, 0.09);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012), new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#facc15', emissiveIntensity: 1.5 }));
    eye.position.set(0, 0.02, 0.06);
    [base, wedge, eye].forEach((m) => { m.castShadow = true; g.add(m); });
    this.simGroup.add(g);
    this.opp = { body, col, mesh: g, hp: 100, flipTime: 0 };
    this.playerHp = 100;
    this.battleOver = false;
  }

  updateOpponent(dt) {
    const o = this.opp;
    if (!o || this.battleOver || !this.mainBody) return;
    const pos = o.body.translation(), rot = o.body.rotation();
    const q = new THREE.Quaternion(rot.x, rot.y, rot.z, rot.w);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const target = this.mainBody.translation();
    const flipped = up.y < 0.3;
    // contact damage; after ~1.2 s of grinding the red bot backs off and re-charges
    let touching = false;
    this.world.contactPairsWith(o.col, (other) => { if (this.colliderPart.has(other.handle)) touching = true; });
    if (touching) { this.playerHp -= 4 * dt; o.hp -= 2 * dt; }
    o.touchTime = touching ? (o.touchTime || 0) + dt : 0;
    if (o.touchTime > 1.2) { o.retreat = 0.7; o.touchTime = 0; }
    if (flipped) { o.flipTime += dt; if (o.flipTime > 1.5) o.hp -= 20 * dt; }
    else {
      o.flipTime = 0;
      const av = o.body.angvel(), lv = o.body.linvel();
      let speed, turn;
      if (o.retreat > 0) { o.retreat -= dt; speed = -0.35; turn = 0; }
      else {
        const want = Math.atan2(target.x - pos.x, target.z - pos.z);
        const have = Math.atan2(fwd.x, fwd.z);
        let err = want - have; while (err > Math.PI) err -= 2 * Math.PI; while (err < -Math.PI) err += 2 * Math.PI;
        turn = THREE.MathUtils.clamp(err * 5, -3.5, 3.5);
        speed = Math.abs(err) < 0.7 ? 0.42 : 0.08;
      }
      o.body.setAngvel({ x: av.x, y: turn, z: av.z }, true);
      if (pos.y < 0.12) o.body.setLinvel({ x: fwd.x * speed, y: lv.y, z: fwd.z * speed }, true);
    }
    // spinners
    for (const p of this.parts.values()) {
      if (CATALOG[p.obj.type].weapon !== 'spinner') continue;
      const speed = this.hw?.level(p.obj, 'SPIN') || 0;
      if (speed < 0.15) continue;
      const wp = p.group.getWorldPosition(tmpV);
      if (wp.distanceTo(v3(pos)) < (p.obj.params.r || 0.045) + 0.12) {
        o.hp -= 45 * dt * speed;
        const push = v3(pos).sub(wp).setY(0.6).normalize().multiplyScalar(0.02 * speed);
        o.body.applyImpulse(push, true);
      }
    }
    if (this.mainBody.translation().y < -0.4) this.playerHp = 0;
    if (pos.y < -0.4) o.hp = 0;
    o.hp = Math.max(0, o.hp); this.playerHp = Math.max(0, this.playerHp);
    let result = null;
    if (o.hp <= 0) result = 'win'; else if (this.playerHp <= 0) result = 'lose';
    if (result) this.battleOver = true;
    this.onBattle({ player: this.playerHp, enemy: o.hp, result });
  }

  fireCannon(p) {
    const now = this.time;
    if (now - (this.lastFire.get(p.obj.id) || -1) < 0.4) return;
    this.lastFire.set(p.obj.id, now);
    const q = p.group.getWorldQuaternion(new THREE.Quaternion());
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const start = p.group.getWorldPosition(new THREE.Vector3()).addScaledVector(fwd, 0.075).add(new THREE.Vector3(0, 0.008, 0));
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(start.x, start.y, start.z).setCcdEnabled(true)
      .setLinvel(fwd.x * 7, fwd.y * 7 + 0.4, fwd.z * 7));
    this.world.createCollider(RAPIER.ColliderDesc.ball(0.007).setMass(0.01), body);
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.007), new THREE.MeshStandardMaterial({ color: '#fb923c', emissive: '#f97316', emissiveIntensity: 2 }));
    this.simGroup.add(mesh);
    this.projectiles.push({ body, mesh, born: now });
    p.body.applyImpulse(fwd.multiplyScalar(-0.02), true);
    this.beep(220, 0.06);
  }

  updateProjectiles() {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      const t = pr.body.translation();
      pr.mesh.position.set(t.x, t.y, t.z);
      let hit = false;
      if (this.opp && !this.battleOver) {
        const op = this.opp.body.translation();
        if (Math.hypot(t.x - op.x, t.y - op.y, t.z - op.z) < 0.11) {
          hit = true; this.opp.hp -= 12;
          this.opp.body.applyImpulse(pr.body.linvel() && { x: pr.body.linvel().x * 0.01, y: 0.01, z: pr.body.linvel().z * 0.01 }, true);
        }
      }
      if (hit || this.time - pr.born > 2.5) {
        this.world.removeRigidBody(pr.body);
        this.simGroup.remove(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  // ---------------------------------------------------------------- electronics
  setupElectronics() {
    const el = this.content.electronics;
    const sensors = {
      ultrasonicCm: (o) => this.ultrasonicCm(o),
      irDark: (o) => this.irDark(o),
      irAnalog: (o) => (this.irDark(o) ? 880 : 90) + Math.floor(Math.random() * 25),
      buttonPressed: (o) => this.pressed.has(o.id) || this.pressed.has('*'),
      potValue: (o) => this.potValue(o),
      imu: (o) => this.imuState?.get(o.id),
    };
    this.hw = new Hardware(this.content, sensors, { serial: (t) => this.onSerial(t), millis: () => this.time * 1000 });
    this.sketch = null;
    if (el?.code?.trim() && this.content.objects.some((o) => CATALOG[o.type]?.controller)) {
      try {
        this.sketch = new Sketch(el.code, this.hw, boardOf(this.content));
      } catch (e) { this.onError(e); }
    }
  }

  rayFrom(o, dirLocal, maxDist) {
    const p = this.parts.get(o.id);
    if (!p) return null;
    const origin = p.group.getWorldPosition(new THREE.Vector3());
    const dir = dirLocal.clone().applyQuaternion(p.group.getWorldQuaternion(new THREE.Quaternion())).normalize();
    const ray = new RAPIER.Ray(origin, dir);
    const hit = this.world.castRay(ray, maxDist, true, undefined, undefined, undefined, p.body);
    if (!hit) return null;
    const toi = hit.timeOfImpact ?? hit.toi;
    return { dist: toi, point: origin.addScaledVector(dir, toi), collider: hit.collider };
  }

  ultrasonicCm(o) {
    let best = 4;
    for (const [ax, ay] of [[0, 0], [0.12, 0], [-0.12, 0], [0, 0.1], [0, -0.1]]) {
      const h = this.rayFrom(o, new THREE.Vector3(ax, ay, 1), 4);
      if (h && h.dist < best) best = h.dist;
    }
    return Math.max(2, best * 100 + (Math.random() - 0.5) * 0.6);
  }

  irDark(o) {
    const h = this.rayFrom(o, new THREE.Vector3(0, -1, 0), 0.06);
    if (!h) return true; // nothing reflects: reads as dark (e.g. table edge)
    if (this.terrainName === 'line' && h.collider.handle === this.groundHandle) return distToLine(h.point.x, h.point.z) < TRACK.width / 2;
    return false;
  }

  potValue(o) { return this.potValues.get(o.id) ?? o.props?.start ?? 50; }

  // MPU6050: specific force (what an accelerometer feels: acceleration minus gravity)
  // and angular rate, both in the chip frame X right, Y forward, Z up.
  updateImu(p, dt) {
    const b = p.body, r = b.rotation(), v = b.linvel(), w = b.angvel();
    const st = (this.imuState ||= new Map()).get(p.obj.id) || {};
    const vel = new THREE.Vector3(v.x, v.y, v.z);
    const acc = st.v ? vel.clone().sub(st.v).divideScalar(dt) : new THREE.Vector3();
    acc.y += WORLDS[this.worldName].g;
    const inv = new THREE.Quaternion(r.x, r.y, r.z, r.w).multiply(p.offQuat).invert();
    const la = acc.applyQuaternion(inv), lw = new THREE.Vector3(w.x, w.y, w.z).applyQuaternion(inv);
    const n = () => (Math.random() - 0.5) * 0.02; // a little sensor noise
    this.imuState.set(p.obj.id, {
      v: vel,
      acc: { x: -la.x + n(), y: la.z + n(), z: la.y + n() },
      gyro: { x: -lw.x + n() * 0.05, y: lw.z + n() * 0.05, z: lw.y + n() * 0.05 },
      temp: 24.5 + Math.random() * 0.2,
    });
  }

  // Flipper: on FIRE's rising edge the plate snaps up and throws whatever is on it.
  updateFlipper(p, hw, dt) {
    const fs = (p.flip ||= { angle: 0, prev: false, last: -10 });
    const fire = hw.level(p.obj, 'FIRE') > 0.5;
    if (fire && !fs.prev && this.time - fs.last > 1) { fs.last = this.time; fs.up = true; this.launch(p); }
    if (!fire) fs.up = false;
    fs.prev = fire;
    const target = fs.up ? 1.0 : 0;
    fs.angle += THREE.MathUtils.clamp(target - fs.angle, -dt * 4, dt * 14); // fast up, slow down
    const flap = p.group.getObjectByName('flap');
    if (flap) flap.rotation.x = -fs.angle;
  }
  // Flamethrower: flickering cone while FIRE is HIGH; burns the opponent inside it.
  updateFlame(p, hw, dt) {
    const on = hw.level(p.obj, 'FIRE') > 0.5;
    const flame = p.group.getObjectByName('flame');
    if (flame) {
      flame.visible = on;
      if (on) { const s = 0.85 + Math.random() * 0.3; flame.scale.set(s, s, 0.9 + Math.random() * 0.2); }
    }
    if (!on) { this.setVoice(`${p.obj.id}:flame`, 0); return; }
    this.setVoice(`${p.obj.id}:flame`, 90 + Math.random() * 40); // roar
    if (!this.opp || this.battleOver) return;
    const r = p.body.rotation(), t = p.body.translation();
    const bq = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    const q = bq.clone().multiply(p.offQuat);
    const nozzle = p.offPos.clone().applyQuaternion(bq).add(new THREE.Vector3(t.x, t.y, t.z)).add(new THREE.Vector3(0, 0.022, 0.033).applyQuaternion(q));
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const o = this.opp.body.translation();
    const d = new THREE.Vector3(o.x, o.y, o.z).sub(nozzle);
    const along = d.dot(fwd), across = d.clone().addScaledVector(fwd, -along).length();
    // the opponent is ~10 cm across: count it as inside if its hull overlaps the cone
    if (along > -0.02 && along < 0.18 + 0.05 && across < 0.035 + 0.06) {
      this.opp.hp -= 18 * dt;
      p.flameHits = (p.flameHits || 0) + dt;
    }
  }

  launch(p) {
    const r = p.body.rotation(), t = p.body.translation();
    const q = new THREE.Quaternion(r.x, r.y, r.z, r.w).multiply(p.offQuat);
    const origin = new THREE.Vector3(...p.offPos.toArray()).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w)).add(new THREE.Vector3(t.x, t.y, t.z));
    const inv = q.clone().invert();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q), fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const skip = new Set([p.body.handle]);
    for (const b of this.bindings) { skip.add(b.bodyM.handle); skip.add(b.bodyP.handle); }
    for (const g of this.grippers || []) for (const j of g.jaws) skip.add(j.body.handle);
    let hits = 0;
    this.world.bodies.forEach((b) => {
      if (!b.isDynamic() || skip.has(b.handle)) return;
      const bt = b.translation();
      const l = new THREE.Vector3(bt.x, bt.y, bt.z).sub(origin).applyQuaternion(inv);
      if (Math.abs(l.x) > 0.06 || l.z < -0.03 || l.z > 0.11 || l.y < -0.02 || l.y > 0.09) return;
      const m = b.mass();
      // up and a little forward, applied ahead of the centre so it tumbles over backwards
      const imp = up.clone().multiplyScalar(2.2 * m).addScaledVector(fwd, 0.7 * m);
      const at = new THREE.Vector3(bt.x, bt.y, bt.z).addScaledVector(fwd, 0.02);
      b.applyImpulseAtPoint({ x: imp.x, y: imp.y, z: imp.z }, { x: at.x, y: at.y, z: at.z }, true);
      p.body.applyImpulse({ x: -imp.x * 0.3, y: -imp.y * 0.3, z: -imp.z * 0.3 }, true);
      if (this.opp && b === this.opp.body) this.opp.hp -= 8;
      hits++;
    });
    this.beep(140, 0.08);
    return hits;
  }

  // OLED: copy the module's visible framebuffer onto the panel when display() changed it
  paintOled(p) {
    const dev = this.hw.oleds.get(p.obj.id);
    if (!dev) return;
    if (!p.oled) {
      const screen = p.group.getObjectByName('screen');
      if (!screen) return;
      const canvas = document.createElement('canvas');
      canvas.width = dev.w; canvas.height = dev.h;
      const tex = new THREE.CanvasTexture(canvas);
      tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.LinearFilter; tex.colorSpace = THREE.SRGBColorSpace;
      screen.material.dispose();
      screen.material = new THREE.MeshBasicMaterial({ map: tex, color: '#ffffff' });
      p.oled = { ctx: canvas.getContext('2d'), tex, ver: -1 };
    }
    if (p.oled.ver === dev.version) return;
    p.oled.ver = dev.version;
    dev.paint(p.oled.ctx);
    p.oled.tex.needsUpdate = true;
  }

  updateOutputs(dt) {
    const hw = this.hw;
    // encoder motors with nothing on the shaft: the shaft spins freely at the commanded speed
    for (const [id, enc] of hw.encoders) {
      if (this.bindings.some((b) => b.motorObj.id === id)) continue;
      const d = CATALOG[enc.obj.type];
      const a = (this.freeAngles.get(id) || 0) + hw.motorSpeed(enc.obj) * d.motor.maxSpeed * dt;
      this.freeAngles.set(id, a);
      hw.setEncoder(enc.obj, Math.round((a / (2 * Math.PI)) * d.encoder.ppr * 4));
    }
    for (const b of this.bindings) {
      // DC motor: torque = damping * (target - speed), i.e. stall torque at 0 rpm,
      // zero torque at no-load speed. Unpowered (0) acts as a brake, like a shorted H-bridge.
      if (b.kind === 'dc') {
        b.joint.configureMotorVelocity(hw.motorSpeed(b.motorObj) * b.maxSpeed, b.damping * 4);
        const enc = CATALOG[b.motorObj.type].encoder;
        if (enc) hw.setEncoder(b.motorObj, Math.round((this.shaftAngle(b) / (2 * Math.PI)) * enc.ppr * 4) * (b.motorObj.props?.invert ? -1 : 1));
      }
      else if (b.kind === 'servo_cr') b.joint.configureMotorVelocity(((hw.servoAngle(b.motorObj) - 90) / 90) * b.maxSpeed, b.damping * 4);
      else if (b.kind === 'servo') {
        const target = THREE.MathUtils.degToRad(hw.servoAngle(b.motorObj) - 90);
        b.joint.configureMotorPosition(target, b.stiffness, b.damping);
        this.holdAssist(b, target - this.shaftAngle(b));
      }
      else if (b.kind === 'stepper') {
        // Follows the commanded step count, limited by top speed and torque, so it
        // lags (and can be stalled) when stepped too fast or overloaded.
        const target = (hw.stepperHalfSteps(b.motorObj) / b.halfSteps) * Math.PI * 2;
        const cur = this.shaftAngle(b);
        // Coils off: the 64:1 gearbox is barely back-drivable, so it holds position either way.
        const v = THREE.MathUtils.clamp((target - cur) * 30, -b.maxSpeed, b.maxSpeed);
        b.joint.configureMotorVelocity(v, b.damping * 4);
        this.holdAssist(b, target - cur);
      }
    }
    for (const g of this.grippers || []) {
      const open = g.obj.params.open;
      const gap = open * (1 - THREE.MathUtils.clamp(hw.gripperAngle(g.obj), 0, 180) / 180);
      for (const j of g.jaws) {
        const target = j.s * (jawX(gap) - jawX(open)); // displacement from the open position
        // Servo-speed fingers (~0.25 s full travel): a fast-moving 6 g finger would tunnel into what it grabs.
        const step = 0.09 * dt;
        j.cmd = (j.cmd ?? 0) + THREE.MathUtils.clamp(target - (j.cmd ?? 0), -step, step);
        // Soft spring: Rapier contacts between light bodies are soft too, and a stiffer
        // finger would just push into what it holds.
        j.joint.configureMotorPosition(j.cmd, CATALOG.gripper.gripper.stiffness, 0.6);
      }
    }
    for (const p of this.parts.values()) {
      const t = p.obj.type;
      if (t === 'led') {
        const lvl = hw.level(p.obj, 'SIG');
        p.group.traverse((m) => { if (m.isMesh) { m.material.emissive.set(p.obj.color); m.material.emissiveIntensity = lvl * 2.5; } });
      } else if (t === 'weapon_spinner') {
        const s = hw.level(p.obj, 'SPIN');
        const disc = p.group.getObjectByName('spin');
        if (disc) disc.rotation.y += s * dt * 45;
      } else if (t === 'weapon_cannon') {
        const lvl = hw.level(p.obj, 'FIRE') > 0.5;
        if (lvl && !this.prevFire.get(p.obj.id)) this.fireCannon(p);
        this.prevFire.set(p.obj.id, lvl);
      } else if (t === 'buzzer') this.setVoice(p.obj.id, hw.toneOf(p.obj));
      else if (t === 'potentiometer') {
        const knob = p.group.getObjectByName('knob');
        if (knob) knob.rotation.y = -((this.potValue(p.obj) / 100) - 0.5) * THREE.MathUtils.degToRad(270);
      } else if (t === 'oled') this.paintOled(p);
      else if (t === 'imu') this.updateImu(p, dt);
      else if (t === 'neopixel') {
        const cols = hw.pixels.get(hw.pinOf(p.obj, 'DIN'));
        if (cols && p.pixVer !== hw.pixelVersion) {
          p.pixVer = hw.pixelVersion;
          const n = Math.max(1, Math.round(p.obj.params.count));
          for (let i = 0; i < n; i++) {
            const m = p.group.getObjectByName(`px${i}`);
            if (!m) continue;
            const [r, g, b] = cols[i] || [0, 0, 0];
            m.material.emissive.setRGB(r / 255, g / 255, b / 255);
            m.material.emissiveIntensity = 2.2;
            m.material.color.setRGB(0.4 + r / 425, 0.4 + g / 425, 0.4 + b / 425);
          }
        }
      } else if (t === 'weapon_flipper') this.updateFlipper(p, hw, dt);
      else if (t === 'weapon_flame') this.updateFlame(p, hw, dt);
    }
  }

  // ---------------------------------------------------------------- audio
  ensureAudio() {
    if (!this.audio) { try { this.audio = new AudioContext(); } catch { this.audio = false; } }
    return this.audio;
  }
  setVoice(id, freq) {
    const ac = this.ensureAudio(); if (!ac) return;
    let v = this.voices.get(id);
    if (!v) {
      const osc = ac.createOscillator(), gain = ac.createGain();
      osc.type = 'square'; gain.gain.value = 0; osc.connect(gain).connect(ac.destination); osc.start();
      v = { osc, gain }; this.voices.set(id, v);
    }
    if (freq > 0) v.osc.frequency.setTargetAtTime(freq, ac.currentTime, 0.005);
    v.gain.gain.setTargetAtTime(freq > 0 ? 0.04 : 0, ac.currentTime, 0.01);
  }
  beep(freq, dur) {
    const ac = this.ensureAudio(); if (!ac) return;
    const osc = ac.createOscillator(), gain = ac.createGain();
    osc.frequency.value = freq; gain.gain.value = 0.05;
    osc.connect(gain).connect(ac.destination); osc.start(); osc.stop(ac.currentTime + dur);
  }

  // ---------------------------------------------------------------- loop
  update(dtReal) {
    if (!this.world) return;
    this.acc += Math.min(dtReal, 0.1);
    const dt = this.world.timestep;
    let steps = 0;
    while (this.acc >= dt && steps < 4) {
      this.acc -= dt; steps++;
      this.time += dt;
      if (this.sketch && !this.sketch.done) {
        try { this.sketch.step(this.time * 1000); } catch (e) { this.onError(e); }
      }
      this.updateOutputs(dt);
      this.world.step();
      this.updateOpponent(dt);
    }
    this.sync();
    this.updateProjectiles();
  }

  sync() {
    for (const p of this.parts.values()) {
      const t = p.body.translation(), r = p.body.rotation();
      const bq = tmpQ.set(r.x, r.y, r.z, r.w);
      p.group.position.copy(p.offPos).applyQuaternion(bq).add(t);
      p.group.quaternion.copy(bq).multiply(p.offQuat);
    }
    for (const g of this.grippers || []) { // fingers: place the jaw meshes where their bodies are
      g.group.updateMatrixWorld(true);
      const inv = g.group.matrixWorld.clone().invert();
      for (const j of g.jaws) {
        if (!j.mesh) continue;
        const t = j.body.translation();
        j.mesh.position.set(t.x, t.y, t.z).applyMatrix4(inv);
        j.mesh.position.z -= JAW.z;
      }
    }
    if (this.opp) {
      const t = this.opp.body.translation(), r = this.opp.body.rotation();
      this.opp.mesh.position.set(t.x, t.y, t.z); this.opp.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
    for (const d of this.dynamicProps || []) {
      const t = d.body.translation(), r = d.body.rotation();
      d.mesh.position.set(t.x, t.y, t.z); d.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }

  focusPoint() { const t = this.mainBody?.translation(); return t ? new THREE.Vector3(t.x, t.y, t.z) : null; }

  pinStates() {
    const out = [];
    if (!this.hw) return out; // still starting (Rapier loading)
    const board = this.hw.board;
    for (const [pin, list] of this.hw.byPin) {
      const name = board.pins.find((p) => p.id === pin)?.name ?? pin;
      const v = this.hw.values.get(pin);
      const label = list.map((x) => `${x.obj.name}.${x.pin}`).join(', ');
      out.push({ name, label, value: v == null ? (this.hw.read(pin) ? 'HIGH' : 'LOW') : v === 255 ? 'HIGH' : v === 0 ? 'LOW' : `PWM ${v}`, on: v ? v > 0 : this.hw.read(pin) > 0 });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  }

  dispose() {
    for (const v of this.voices.values()) { try { v.osc.stop(); } catch {} }
    if (this.audio) this.audio.close().catch(() => {});
    this.view.scene.remove(this.simGroup);
    this.simGroup.traverse((m) => { if (m.isMesh) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); } });
    this.world?.free();
    this.world = null;
  }
}
