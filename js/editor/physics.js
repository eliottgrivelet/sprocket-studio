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
import { CATALOG, massOf, JAW, jawX, motorOf, isWheel, wheelDims } from './catalog.js';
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

// how far the ranging parts reach (m)
const RANGE_MAX = { vl53l0x: 2.5, tf_luna: 8, sharp_ir: 1.5 };

export class Simulation {
  constructor({ content, view, world = 'earth', terrain = 'flat', onSerial, onError, onNote }) {
    this.content = content;
    this.view = view;
    this.worldName = world;
    this.terrainName = terrain;
    this.onSerial = onSerial || (() => {});
    this.onError = onError || (() => {});
    this.notes = []; this.onNote = onNote || (() => {}); // one-time hints (e.g. code using other pins than the wiring)
    this.time = 0;
    this.acc = 0;
    this.parts = new Map(); // id -> {obj, group, body, offPos, offQuat}
    this.bindings = [];
    this.pressed = new Set();
    this.potValues = new Map(); // potentiometer id -> 0..100 %, set from the Test panel
    this.toggles = new Map(); // toggle switch id -> on, from the Test panel
    this.sticks = new Map(); // joystick id -> { x, y } in -1..1
    this.knobs = new Map(); // rotary encoder id -> clicks turned (clockwise +)
    this.outputState = {}; // library outputs (relay, solenoid, vibration motor, RGB LED) by part id
    this.freeAngles = new Map(); // encoder motors with nothing on the shaft spin freely
    this.simGroup = new THREE.Group();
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
    if (t === 'obstacles') {
      const half = 1.5, wall = '#475569';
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
    const carriers = objs.filter((o) => isAttached(o) && !isWheel(o) && boxes.has(o.id));
    const riderOf = new Map();
    for (const o of objs) {
      if (isAttached(o) || !boxes.has(o.id) || o.fixed || CATALOG[o.type]?.motor || CATALOG[o.type]?.controller) continue;
      const c = carriers.find((a) => touches(o, a));
      if (!c) continue;
      const others = objs.some((x) => x !== o && !isAttached(x) && boxes.has(x.id) && !CATALOG[x.type]?.motor && touches(o, x));
      if (!others) riderOf.set(o.id, c.id);
    }
    const free = objs.filter((o) => !isAttached(o) && boxes.has(o.id) && !riderOf.has(o.id));
    // a part resting on a load cell or force sensor is not glued to it: it has to press on it to be weighed
    const weighs = (s, o) => { const d = CATALOG[s.type]?.sim; return (d?.in === 'load' || d?.from === 'force') && boxes.get(o.id).getCenter(new THREE.Vector3()).y > boxes.get(s.id).getCenter(new THREE.Vector3()).y; };
    for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) {
      if (weighs(free[i], free[j]) || weighs(free[j], free[i])) continue;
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
      const md = motorOf(motorObj);
      const mg = groups.get(motorObj.id), pg = groups.get(o.id);
      const bodyM = this.bodyOf.get(motorObj.id), bodyP = this.bodyOf.get(o.id);
      if (!bodyM || !bodyP || bodyM === bodyP) continue;
      mg.updateMatrixWorld(true);
      const axis = new THREE.Vector3(...md.axis).applyQuaternion(mg.getWorldQuaternion(tmpQ)).normalize();
      const anchor = isWheel(o) ? pg.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(...md.mount).applyMatrix4(mg.matrixWorld);
      const t1 = bodyM.translation(), t2 = bodyP.translation();
      const a1 = { x: anchor.x - t1.x, y: anchor.y - t1.y, z: anchor.z - t1.z }, a2 = { x: anchor.x - t2.x, y: anchor.y - t2.y, z: anchor.z - t2.z };
      // linear actuators and lead-screw stages slide the attached part along the axis; everything else turns it
      const slides = md.kind === 'linear' || md.kind === 'stage';
      const data = slides ? RAPIER.JointData.prismatic(a1, a2, { x: axis.x, y: axis.y, z: axis.z }) : RAPIER.JointData.revolute(a1, a2, { x: axis.x, y: axis.y, z: axis.z });
      if (slides) { data.limitsEnabled = true; data.limits = [0, md.stroke]; }
      const joint = this.world.createImpulseJoint(data, bodyM, bodyP, true);
      joint.setContactsEnabled(false);
      // Force-based: gains are real torques (N·m), independent of the wheel's tiny inertia.
      if (!slides) joint.configureMotorModel(RAPIER.MotorModel.ForceBased);
      const torque = md.torque || 0.1;
      this.bindings.push({ joint, motorObj, partObj: o, kind: md.kind, maxSpeed: md.maxSpeed || 0,
        damping: md.maxSpeed ? torque / md.maxSpeed : torque * 0.06, stiffness: torque * 3,
        // steppers/servos: closed loop on the measured shaft angle (bodies start unrotated, so
        // the world axis at build time is the axis in bodyM's frame)
        bodyM, bodyP, axisLocal: axis.clone(), anchorM: new THREE.Vector3(anchor.x - t1.x, anchor.y - t1.y, anchor.z - t1.z), angle: 0, halfSteps: md.halfSteps, torque,
        thrust: md.thrust, speed: md.speed, stroke: md.stroke, steps: md.steps, lead: md.lead, slide0: slides ? new THREE.Vector3(t2.x - t1.x, t2.y - t1.y, t2.z - t1.z).dot(axis) : 0 });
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
  // Turn rate of the attached part relative to the motor, about the shaft (rad/s)
  shaftSpeed(b) {
    const r = b.bodyM.rotation(), wm = b.bodyM.angvel(), wp = b.bodyP.angvel();
    const axis = b.axisLocal.clone().applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w));
    return (wp.x - wm.x) * axis.x + (wp.y - wm.y) * axis.y + (wp.z - wm.z) * axis.z;
  }
  // How far a slide joint has moved from where the part was built (m)
  slidePos(b) {
    const r = b.bodyM.rotation(), t1 = b.bodyM.translation(), t2 = b.bodyP.translation();
    const axis = b.axisLocal.clone().applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w));
    return new THREE.Vector3(t2.x - t1.x, t2.y - t1.y, t2.z - t1.z).dot(axis) - b.slide0;
  }

  // Omni and mecanum wheels: their colliders have no friction; instead the rollers grip along one
  // direction only (the rolling direction for omni, 45° to it for mecanum) and slide freely across it.
  applyGrip(dt) {
    if (this.gripWheels === undefined) {
      // only wheels a motor turns: a loose omni or mecanum wheel is fused to the chassis and works as a free caster
      this.gripWheels = [...this.parts.values()].filter((p) => CATALOG[p.obj.type]?.grip && p.body.isDynamic() && this.bindings.some((b) => b.partObj === p.obj));
      let m = 0;
      for (const h of this.robotBodies) { const b = this.world.getRigidBody(h); if (b?.isDynamic()) m += b.mass(); }
      this.robotMass = m;
    }
    if (!this.gripWheels.length) return;
    const g = WORLDS[this.worldName].g, up = new THREE.Vector3(0, 1, 0);
    const grounded = [];
    for (const p of this.gripWheels) {
      const b = p.body, r = b.rotation(), q = new THREE.Quaternion(r.x, r.y, r.z, r.w), t = b.translation();
      const c = p.offPos.clone().applyQuaternion(q).add(new THREE.Vector3(t.x, t.y, t.z));
      const { r: rad } = wheelDims(p.obj);
      const hit = this.world.castRay(new RAPIER.Ray(c, { x: 0, y: -1, z: 0 }), rad + 0.006, true, undefined, undefined, undefined, undefined,
        (col) => !this.robotBodies.has(col.parent()?.handle));
      if (hit) grounded.push({ p, q: q.multiply(p.offQuat), c, rad });
    }
    if (!grounded.length) return;
    const n = grounded.length, mEff = this.robotMass / n, maxImp = 1.0 * (this.robotMass * g / n) * dt;
    for (const { p, q, c, rad } of grounded) {
      const axle = new THREE.Vector3(1, 0, 0).applyQuaternion(q); axle.y = 0; axle.normalize();
      const roll = new THREE.Vector3().crossVectors(axle, up).normalize();
      const s = p.obj.params.hand === 'right' ? 1 : -1;
      const grip = CATALOG[p.obj.type].grip === 'mecanum' ? roll.clone().addScaledVector(axle, s).normalize() : roll;
      const cp = c.clone().addScaledVector(up, -rad), b = p.body, t = b.translation(), v = b.linvel(), w = b.angvel();
      const arm = cp.clone().sub(new THREE.Vector3(t.x, t.y, t.z));
      const vel = new THREE.Vector3(v.x, v.y, v.z).add(new THREE.Vector3(w.x, w.y, w.z).cross(arm));
      vel.y = 0;
      const slip = vel.dot(grip);
      const imp = grip.clone().multiplyScalar(-THREE.MathUtils.clamp(mEff * slip, -maxImp, maxImp));
      const side = vel.clone().addScaledVector(grip, -slip); // free rollers: a little rolling resistance only
      imp.addScaledVector(side, -mEff * 0.02);
      b.applyImpulseAtPoint({ x: imp.x, y: imp.y, z: imp.z }, { x: cp.x, y: cp.y, z: cp.z }, true);
    }
  }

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
    else if (kind === 'wheel') { const wd = wheelDims(o); desc = RAPIER.ColliderDesc.roundCylinder(wd.w / 2 - 0.002, wd.r - 0.002, 0.002); extraQ.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2); }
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
    (this.partCollider ||= new Map()).set(o.id, col);
    this.bodyOf.set(o.id, body);
    this.parts.set(o.id, { obj: o, group: gr, body, offPos: wp.clone().sub(bodyPos), offQuat: wq.clone() });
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
      simInput: (o, pin) => this.simInput(o, pin),
      measure: (o, what) => this.measure(o, what),
    };
    this.hw = new Hardware(this.content, sensors, { serial: (t) => this.onSerial(t), millis: () => this.time * 1000, note: (t) => { this.notes.push(t); this.onNote(t); } });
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

  // Ray from a point on a part (local offset), ignoring only that part's own collider:
  // touching parts share a rigid body, so a switch must still see what presses it.
  rayFromPart(o, offLocal, dirLocal, maxDist) {
    const p = this.parts.get(o.id);
    if (!p) return null;
    const q = p.group.getWorldQuaternion(new THREE.Quaternion());
    const origin = p.group.getWorldPosition(new THREE.Vector3()).add(offLocal.clone().applyQuaternion(q));
    const dir = dirLocal.clone().applyQuaternion(q).normalize();
    const hit = this.world.castRay(new RAPIER.Ray(origin, dir), maxDist, true, undefined, undefined, undefined, undefined,
      (c) => this.colliderPart.get(c.handle) !== o.id);
    if (!hit) return null;
    const toi = hit.timeOfImpact ?? hit.toi;
    return { dist: toi, point: origin.addScaledVector(dir, toi), collider: hit.collider };
  }

  // Total contact force (N) on a part from other bodies (parts glued into the same body don't count)
  contactForce(o) {
    const col = this.partCollider?.get(o.id);
    if (!col) return 0;
    let impulse = 0;
    this.world.contactPairsWith(col, (other) => {
      this.world.contactPair(col, other, (m) => { for (let i = 0; i < m.numContacts(); i++) impulse += m.contactImpulse(i); });
    });
    return this.impulseToForce(impulse);
  }
  // Rapier's summed contact impulse over a step comes out (1 + 1/N) times the true one with N solver
  // iterations (measured: 2x at 1, 1.25x at 4, 1.125x at 8, for any mass), so scale it back.
  impulseToForce(impulse) {
    const n = this.world.numSolverIterations;
    return (impulse / this.world.timestep) * (n / (n + 1));
  }

  // Library parts with sim.in: 0..1 (digital pins read HIGH at 0.5 and above)
  simInput(o, pin) {
    const sim = CATALOG[o.type]?.sim || {};
    const held = this.pressed.has(o.id) || this.pressed.has('*');
    switch (sim.in) {
      case 'contact': { // lever on +Z: LOW while something is within about 1 cm
        if (held) return 0;
        for (const [x, y] of [[0, 0], [0.004, 0], [-0.004, 0], [0, 0.003], [0, -0.003]])
          if (this.rayFromPart(o, new THREE.Vector3(x, y, 0), new THREE.Vector3(0, 0, 1), 0.02)) return 0;
        return 1;
      }
      case 'magnet': { // reed switch / Hall sensor: LOW with a magnet within 4 cm
        const me = this.parts.get(o.id)?.group.getWorldPosition(new THREE.Vector3());
        if (!me) return 1;
        for (const p of this.parts.values())
          if (p.obj.type === 'magnet' && p.group.getWorldPosition(new THREE.Vector3()).distanceTo(me) < 0.04) return 0;
        return 1;
      }
      case 'beam': return this.rayFromPart(o, new THREE.Vector3(), new THREE.Vector3(0, 0, 1), 0.25) ? 0 : 1;
      case 'line5': { // S1..S5 along -X..+X, 14 mm apart, looking down; HIGH over the dark line
        const i = +String(pin).replace(/\D/g, '') - 3;
        const h = this.rayFromPart(o, new THREE.Vector3(i * 0.014, 0, 0), new THREE.Vector3(0, -1, 0), 0.06);
        if (!h) return 1;
        if (this.terrainName === 'line' && h.collider.handle === this.groundHandle) return distToLine(h.point.x, h.point.z) < TRACK.width / 2 ? 1 : 0;
        return 0;
      }
      case 'tilt': { // SW-520D: ball closes it upright, opens past about 45°
        const p = this.parts.get(o.id);
        if (!p) return 0;
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(p.group.getWorldQuaternion(new THREE.Quaternion()));
        return up.y < Math.SQRT1_2 ? 1 : 0;
      }
      case 'toggle': return this.toggles.get(o.id) ? 1 : 0;
      case 'slider': {
        const set = (this.potValues.get(o.id) ?? o.props?.start ?? sim.start ?? 50) / 100;
        if (sim.from === 'force') { // FSR: about 0.2 N to 20 N, roughly logarithmic, or a press from the Test panel
          const f = this.contactForce(o);
          return Math.max(set, f > 0.2 ? Math.min(1, Math.log10(f / 0.2) / 2) : 0);
        }
        if (sim.from === 'light') { // room light from the Test panel, dimmed by anything overhead
          const shaded = [[0, 0], [0.02, 0], [-0.02, 0], [0, 0.02], [0, -0.02]].filter(([x, z]) => this.rayFromPart(o, new THREE.Vector3(x, 0.004, z), new THREE.Vector3(0, 1, 0), 0.5)).length; // from just above the board, which may sit a hair into the floor
          return set * (1 - 0.16 * shaded);
        }
        return set;
      }
      case 'joystick': {
        if (pin === 'SW') return held ? 0 : 1;
        const s = this.sticks.get(o.id) || { x: 0, y: 0 };
        return ((pin === 'VRX' ? s.x : s.y) + 1) / 2;
      }
      case 'knob': return pin === 'SW' ? (held ? 0 : 1) : null;
      case 'range': { // Sharp IR: output voltage falls with distance (10-80 cm), and rises again closer than 8 cm
        const d = this.measure(o, 'range'), cm = d == null ? 150 : d * 100, curve = (x) => Math.pow(x / 29.988, -1 / 1.173);
        return ((cm < 8 ? (curve(8) * cm) / 8 : curve(cm)) + (Math.random() - 0.5) * 0.01) / 5;
      }
      default: return null;
    }
  }

  updateLibraryOutput(p, out, dt) {
    const hw = this.hw, o = p.obj, st = (this.outputState[o.id] ||= {});
    const glow = (r, g, b, k) => p.group.traverse((m) => { if (m.isMesh && m.material.emissive) { m.material.emissive.setRGB(r, g, b); m.material.emissiveIntensity = k; } });
    if (out === 'relay') {
      const on = hw.level(o, 'IN') > 0.5;
      if (on !== !!st.on) { st.on = on; st.clicks = (st.clicks || 0) + 1; }
    } else if (out === 'solenoid') {
      const target = hw.level(o, 'SIG') > 0.5 ? 1 : 0;
      st.extended = THREE.MathUtils.clamp((st.extended || 0) + Math.sign(target - (st.extended || 0)) * dt / 0.05, 0, 1); // 50 ms stroke
    } else if (out === 'vibe') {
      st.shake = hw.level(o, 'SIG');
      if (st.shake > 0) p.group.rotation.z += (Math.random() - 0.5) * 0.15 * st.shake; // visible buzz only
    } else if (out === 'rgb') {
      st.rgb = ['R', 'G', 'B'].map((n) => hw.level(o, n));
      glow(st.rgb[0], st.rgb[1], st.rgb[2], 2.5 * Math.max(...st.rgb));
    }
  }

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

  // What the library-backed parts sense (js/editor/libs.js asks through the Hardware).
  // Ranging parts look along their +Z (the arrow on the board), like the ultrasonic.
  measure(o, what) {
    const p = this.parts.get(o.id);
    if (!p) return null;
    switch (what) {
      case 'range': { // metres to the first thing ahead, null past the sensor's reach
        const h = this.rayFromPart(o, new THREE.Vector3(), new THREE.Vector3(0, 0, 1), RANGE_MAX[o.type] ?? 2);
        return h ? h.dist : null;
      }
      case 'colour': { // linear RGB reflectance of what is just in front, lit by the sensor's own LED
        const h = this.rayFromPart(o, new THREE.Vector3(), new THREE.Vector3(0, 0, 1), 0.06);
        if (!h) return null;
        const id = this.colliderPart.get(h.collider.handle), ob = id && this.parts.get(id)?.obj;
        let hex = '#9ca3af';
        if (ob) hex = ob.color || CATALOG[ob.type]?.color || hex;
        else if (h.collider.handle === this.groundHandle) hex = this.terrainName === 'line' && distToLine(h.point.x, h.point.z) < TRACK.width / 2 ? '#111111' : '#d6d3d1';
        const c = new THREE.Color(hex), k = THREE.MathUtils.clamp((0.06 - h.dist) / 0.04, 0, 1); // fades from 2 cm to 6 cm away
        return { r: c.r * k, g: c.g * k, b: c.b * k };
      }
      case 'heading': { // compass: which way the board's +Z points; north is -Z, east +X
        const f = new THREE.Vector3(0, 0, 1).applyQuaternion(p.group.getWorldQuaternion(new THREE.Quaternion()));
        return (THREE.MathUtils.radToDeg(Math.atan2(f.x, -f.z)) + 360) % 360;
      }
      case 'air': { // barometer: standard atmosphere at the part's height
        const y = p.group.getWorldPosition(new THREE.Vector3()).y;
        return { p: 101325 * Math.pow(1 - 2.25577e-5 * y, 5.25588), t: 22.5 };
      }
      case 'room': return { t: 22.5, rh: 45 };
      case 'gps': {
        const w = p.group.getWorldPosition(new THREE.Vector3()), v = p.body.linvel(), speed = Math.hypot(v.x, v.z);
        return { x: w.x, y: w.y, z: w.z, speed, course: speed > 0.05 ? (THREE.MathUtils.radToDeg(Math.atan2(v.x, -v.z)) + 360) % 360 : 0 };
      }
      case 'load': { // grams pressing down on a load cell: contact force from things above it
        const col = this.partCollider?.get(o.id);
        if (!col) return 0;
        const y = col.translation().y;
        let impulse = 0;
        this.world.contactPairsWith(col, (other) => {
          if (other.translation().y <= y) return;
          this.world.contactPair(col, other, (m) => { for (let i = 0; i < m.numContacts(); i++) impulse += m.contactImpulse(i); });
        });
        const slider = (this.potValues.get(o.id) ?? 0) * (parseFloat(o.params?.size) || 1) * 10; // Test panel: % of the cell's capacity
        return (this.impulseToForce(impulse) / WORLDS[this.worldName].g) * 1000 + slider;
      }
    }
    return null;
  }

  // a canvas painted onto the part's 'screen' mesh (LCD, 4-digit display)
  screenCanvas(p, w, h) {
    if (p.screen) return p.screen;
    const mesh = p.group.getObjectByName('screen');
    if (!mesh) return null;
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    mesh.material.dispose();
    mesh.material = new THREE.MeshBasicMaterial({ map: tex });
    return (p.screen = { ctx: canvas.getContext('2d'), tex, ver: -1 });
  }
  // 16x2 LCD: white characters on the blue backlight, each in its 5x8 dot cell
  paintLcd(p) {
    const st = this.hw.lcds.get(p.obj.id), s = st && this.screenCanvas(p, 320, 72);
    if (!s || s.ver === st.version) return;
    s.ver = st.version; p.lcd = st;
    const { ctx } = s, lit = st.backlight;
    ctx.fillStyle = lit ? '#1d4ed8' : '#0b1736'; ctx.fillRect(0, 0, 320, 72);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 16; c++) {
      const x = c * 20 + 1, y = r * 36 + 2;
      ctx.fillStyle = lit ? '#2b5ce6' : '#0f1d40'; ctx.fillRect(x, y, 18, 32);
      if (!st.on) continue;
      const code = st.ddram[r * 40 + ((c + st.shift) % 40)];
      ctx.fillStyle = lit ? '#f8fafc' : '#3b4a6b';
      if (code < 8) { // custom character from createChar: 5x8 dots
        st.glyphs[code].forEach((row, j) => { for (let i = 0; i < 5; i++) if (row & (16 >> i)) ctx.fillRect(x + 1 + i * 3.3, y + j * 4, 3, 3.5); });
      } else if (code !== 32) {
        ctx.font = 'bold 26px ui-monospace, Consolas, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String.fromCharCode(code), x + 9, y + 17);
      }
    }
    s.tex.needsUpdate = true;
  }
  // TM1637: four red seven-segment digits and the colon
  paintDigits(p) {
    const st = this.hw.tm1637s.get(p.obj.id), s = st && this.screenCanvas(p, 240, 112);
    if (!s || s.ver === st.version) return;
    s.ver = st.version; p.digits = st;
    const { ctx } = s, k = st.lit?.on ? 0.35 + (0.65 * st.lit.level) / 7 : 0;
    ctx.fillStyle = '#0a0a0a'; ctx.fillRect(0, 0, 240, 112);
    const on = `rgba(255, 59, 48, ${k})`, off = '#2a0d0b';
    // segment rectangles a..g in a 40x80 digit box
    const SEG = [[6, 0, 28, 7], [33, 5, 7, 33], [33, 42, 7, 33], [6, 73, 28, 7], [0, 42, 7, 33], [0, 5, 7, 33], [6, 37, 28, 7]];
    st.segs.forEach((v, i) => {
      const x0 = 14 + i * 52 + (i >= 2 ? 14 : 0), y0 = 16;
      SEG.forEach(([x, y, w, h], b) => { ctx.fillStyle = v & (1 << b) ? on : off; ctx.fillRect(x0 + x, y0 + y, w, h); });
    });
    ctx.fillStyle = st.colon ? on : off;
    for (const y of [40, 72]) ctx.fillRect(117, y, 7, 7);
    s.tex.needsUpdate = true;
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
    // rotary encoders: walk one quadrature state per frame towards the clicks set in the Test panel (4 states a click)
    for (const [id, clicks] of this.knobs) {
      const enc = hw.encoders.get(id);
      if (enc) enc.q += Math.sign(clicks * 4 - enc.q);
    }
    // encoder motors with nothing on the shaft: the shaft spins freely at the commanded speed
    for (const [id, enc] of hw.encoders) {
      if (this.bindings.some((b) => b.motorObj.id === id)) continue;
      const d = CATALOG[enc.obj.type];
      if (!d.encoder) continue; // rotary encoder knobs are turned from the Test panel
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
      else if (b.kind === 'bldc') { // brushless + ESC: spins with the throttle; a propeller on it pushes along the shaft
        const th = hw.escThrottle(b.motorObj);
        b.joint.configureMotorVelocity(th * b.maxSpeed, b.damping * 4);
        if (th !== 0 && b.thrust && CATALOG[b.partObj.type]?.thrust) { // a reversible ESC pushes backwards below 1500 µs
          const r = b.bodyM.rotation(), q = new THREE.Quaternion(r.x, r.y, r.z, r.w), t = b.bodyM.translation();
          const dir = b.axisLocal.clone().applyQuaternion(q).multiplyScalar(b.thrust * th * Math.abs(th) * dt);
          const at = b.anchorM.clone().applyQuaternion(q).add(new THREE.Vector3(t.x, t.y, t.z));
          b.bodyM.applyImpulseAtPoint({ x: dir.x, y: dir.y, z: dir.z }, { x: at.x, y: at.y, z: at.z }, true);
        }
      }
      else if (b.kind === 'linear') b.joint.configureMotorVelocity(hw.motorSpeed(b.motorObj) * b.speed, 40);
      else if (b.kind === 'stage') { // lead screw: steps / 200 turns x lead, as fast as the motor allows
        const target = THREE.MathUtils.clamp((hw.stepperHalfSteps(b.motorObj) / b.steps) * b.lead, 0, b.stroke);
        b.joint.configureMotorVelocity(THREE.MathUtils.clamp((target - this.slidePos(b)) * 30, -b.maxSpeed, b.maxSpeed), 60);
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
      const out = CATALOG[t]?.sim?.out;
      if (out) { this.updateLibraryOutput(p, out, dt); continue; }
      if (t === 'led') {
        const lvl = hw.level(p.obj, 'SIG');
        p.group.traverse((m) => { if (m.isMesh) { m.material.emissive.set(p.obj.color); m.material.emissiveIntensity = lvl * 2.5; } });
      } else if (t === 'buzzer') this.setVoice(p.obj.id, hw.toneOf(p.obj));
      else if (t === 'potentiometer') {
        const knob = p.group.getObjectByName('knob');
        if (knob) knob.rotation.y = -((this.potValue(p.obj) / 100) - 0.5) * THREE.MathUtils.degToRad(270);
      } else if (t === 'oled') this.paintOled(p);
      else if (t === 'lcd1602') this.paintLcd(p);
      else if (t === 'tm1637') this.paintDigits(p);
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
      }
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
      this.applyGrip(dt);
      this.world.step();
    }
    this.sync();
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
