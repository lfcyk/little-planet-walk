import * as THREE from "three";
import { makeToon } from "./toon.js";

const WHEEL_R = 0.28;

/** Static tube (cylinder) between two points, with the length baked in. */
function makeTube(from, to, radius, material) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, len, 8),
    material
  );
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  if (len > 1e-6) {
    mesh.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.normalize()
    );
  }
  return mesh;
}

/** Re-orient a unit-height cylinder mesh between two points (for limbs). */
function placeTube(mesh, from, to) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  if (len > 1e-6) {
    mesh.scale.y = len;
    mesh.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.normalize()
    );
  }
}

/** Static tapered limb between two points (r1 at `from`, r2 at `to`). */
function makeLimb(from, to, r1, r2, material) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, 1, 10), material);
  placeTube(mesh, from, to);
  return mesh;
}

/**
 * Two-bone IK in 3D: returns the middle joint (elbow / knee) and the reachable
 * end point for a chain A -> B -> C, bending toward `pole`.
 */
function solveTwoBone(a, c, l1, l2, pole) {
  const dir = new THREE.Vector3().subVectors(c, a);
  const len = Math.max(dir.length(), 1e-6);
  const u = dir.divideScalar(len);
  const d = Math.min(l1 + l2 - 0.005, Math.max(Math.abs(l1 - l2) + 0.01, len));
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const p = pole.clone().addScaledVector(u, -pole.dot(u)).normalize();
  const mid = a.clone().addScaledVector(u, along).addScaledVector(p, h);
  const end = a.clone().addScaledVector(u, d);
  return { mid, end };
}

/**
 * A simple flat-design human riding a white bicycle.
 * Local convention: +Y is up, +Z is the direction of travel.
 */
export class Character {
  constructor() {
    this.root = new THREE.Group();
    this.wheelAngle = 0;
    this._build();
  }

  _build() {
    const white = makeToon("#ffffff");
    const tire = makeToon("#5a5a6e");
    const accent = makeToon("#e0705a");
    const dark = makeToon("#6b4a2f");
    const skin = makeToon("#f7d6b8");
    const hair = makeToon("#b98a6a");
    const shirt = makeToon("#f4a89b");
    const pants = makeToon("#8fb8d9");
    const eye = makeToon("#4a4a5a");

    const hubRear = new THREE.Vector3(0, WHEEL_R, -0.48);
    const hubFront = new THREE.Vector3(0, WHEEL_R, 0.48);

    this.wheelRear = this._makeWheel(tire, white);
    this.wheelRear.position.copy(hubRear);
    this.root.add(this.wheelRear);
    this.wheelFront = this._makeWheel(tire, white);
    this.wheelFront.position.copy(hubFront);
    this.root.add(this.wheelFront);

    const crank = new THREE.Vector3(0, WHEEL_R, 0);
    const seat = new THREE.Vector3(0, 0.76, -0.14);
    const headTop = new THREE.Vector3(0, 0.74, 0.42);
    const headBot = new THREE.Vector3(0, 0.55, 0.46);
    const frame = new THREE.Group();
    frame.add(makeTube(crank, seat, 0.03, white));
    frame.add(makeTube(crank, headBot, 0.03, white));
    frame.add(makeTube(seat, headTop, 0.03, white));
    frame.add(makeTube(crank, hubRear, 0.03, white));
    frame.add(makeTube(seat, hubRear, 0.025, white));
    frame.add(makeTube(headBot, hubFront, 0.03, white));
    frame.add(makeTube(headTop, headBot, 0.03, white));
    this.root.add(frame);

    const seatMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.13, 0.05, 12),
      accent
    );
    seatMesh.position.copy(seat).add(new THREE.Vector3(0, 0.03, 0));
    this.root.add(seatMesh);

    const barPos = new THREE.Vector3(0, 0.9, 0.44);
    this.root.add(makeTube(headTop, barPos, 0.025, white));
    const bar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.42, 8),
      accent
    );
    bar.rotation.z = Math.PI / 2;
    bar.position.copy(barPos);
    this.root.add(bar);

    this.crank = new THREE.Group();
    this.crank.position.copy(crank);
    const arm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.18, 8),
      white
    );
    this.crank.add(arm);
    this.root.add(this.crank);
    // ---------------------------------------------------------------- Human
    const body = new THREE.Group();
    this.root.add(body);
    const lip = makeToon("#d9867a");
    const sock = makeToon("#ffffff");

    // Spine: pivots at the hips and leans forward toward the handlebars.
    const hipCenter = new THREE.Vector3(0, 0.82, -0.12);
    const spine = new THREE.Group();
    spine.position.copy(hipCenter);
    spine.rotation.x = 0.38;
    body.add(spine);

    // Pelvis / hips (wider than deep), in trouser color.
    const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), pants);
    pelvis.scale.set(1.15, 0.72, 0.95);
    pelvis.position.y = 0.02;
    spine.add(pelvis);

    // Waist / abdomen, then a broader chest.
    const waist = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.1, 6, 14), shirt);
    waist.scale.set(1.1, 1, 0.82);
    waist.position.y = 0.15;
    spine.add(waist);
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.135, 18, 14), shirt);
    chest.scale.set(1.3, 1.05, 0.85);
    chest.position.set(0, 0.3, 0.005);
    spine.add(chest);

    // Shoulders (rounded deltoids).
    const shoulderLocal = [
      new THREE.Vector3(-0.165, 0.36, 0),
      new THREE.Vector3(0.165, 0.36, 0),
    ];
    for (const p of shoulderLocal) {
      const delt = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), shirt);
      delt.position.copy(p);
      spine.add(delt);
    }

    // Neck tilts back so the head looks up the road, not at the ground.
    const neck = new THREE.Group();
    neck.position.set(0, 0.4, 0.0);
    neck.rotation.x = -0.28;
    spine.add(neck);
    const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.08, 10), skin);
    neckMesh.position.y = 0.03;
    neck.add(neckMesh);

    // Head: slightly tall oval skull plus a jaw, facing +Z.
    const head = new THREE.Group();
    head.position.y = 0.045;
    head.rotation.x = -0.12;
    neck.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 16), skin);
    skull.scale.set(0.92, 1.08, 1.0);
    skull.position.y = 0.1;
    head.add(skull);
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.068, 16, 12), skin);
    jaw.scale.set(1.0, 0.85, 1.0);
    jaw.position.set(0, 0.045, 0.025);
    head.add(jaw);

    // Face
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), skin);
    nose.scale.set(0.9, 1.1, 1.2);
    nose.position.set(0, 0.085, 0.098);
    head.add(nose);
    const eyeGeo = new THREE.SphereGeometry(0.013, 8, 8);
    const browGeo = new THREE.BoxGeometry(0.032, 0.008, 0.01);
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(eyeGeo, eye);
      e.position.set(sx * 0.036, 0.112, 0.088);
      head.add(e);
      const brow = new THREE.Mesh(browGeo, hair);
      brow.position.set(sx * 0.037, 0.137, 0.09);
      brow.rotation.z = sx * -0.12;
      head.add(brow);
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), skin);
      ear.scale.set(0.45, 1, 0.75);
      ear.position.set(sx * 0.092, 0.1, -0.005);
      head.add(ear);
    }
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.007, 0.01), lip);
    mouth.position.set(0, 0.05, 0.088);
    head.add(mouth);

    // Hair: a cap tilted back (leaving the forehead free) plus the back of the head.
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.106, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
      hair
    );
    hairCap.scale.set(0.95, 1.08, 1.04);
    hairCap.position.set(0, 0.11, -0.008);
    hairCap.rotation.x = -0.45;
    head.add(hairCap);
    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), hair);
    hairBack.scale.set(1.0, 0.95, 0.75);
    hairBack.position.set(0, 0.1, -0.035);
    head.add(hairBack);

    // Arms: shoulder -> elbow -> hand on the grips, solved with two-bone IK.
    spine.updateMatrix();
    const grips = [new THREE.Vector3(-0.19, 0.9, 0.44), new THREE.Vector3(0.19, 0.9, 0.44)];
    const UPPER = 0.25;
    const FORE = 0.24;
    shoulderLocal.forEach((local, k) => {
      const sx = k === 0 ? -1 : 1;
      const shoulder = local.clone().applyMatrix4(spine.matrix);
      const { mid: elbow, end: wrist } = solveTwoBone(
        shoulder,
        grips[k],
        UPPER,
        FORE,
        new THREE.Vector3(sx * 0.5, -1, -0.2)
      );
      // Short T-shirt sleeve over the upper arm.
      const sleeveEnd = shoulder.clone().lerp(elbow, 0.55);
      body.add(makeLimb(shoulder, sleeveEnd, 0.047, 0.043, shirt));
      body.add(makeLimb(shoulder, elbow, 0.04, 0.034, skin));
      body.add(makeLimb(elbow, wrist, 0.033, 0.026, skin));
      const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), skin);
      elbowJoint.position.copy(elbow);
      body.add(elbowJoint);
      // Hand: a small mitten wrapped around the grip.
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), skin);
      hand.scale.set(0.85, 0.8, 1.2);
      hand.position.copy(wrist);
      body.add(hand);
    });

    // Legs (dynamic thigh/shin + shoe, updated every frame).
    this.hipL = new THREE.Vector3(-0.075, 0.82, -0.1);
    this.hipR = new THREE.Vector3(0.075, 0.82, -0.1);
    const thighGeo = new THREE.CylinderGeometry(0.046, 0.062, 1, 10);
    const shinGeo = new THREE.CylinderGeometry(0.032, 0.044, 1, 10);
    const kneeGeo = new THREE.SphereGeometry(0.046, 10, 8);
    const shoeGeo = new THREE.CapsuleGeometry(0.034, 0.08, 4, 10);
    shoeGeo.rotateX(Math.PI / 2);
    shoeGeo.translate(0, 0, 0.025);
    shoeGeo.scale(1, 0.8, 1);
    const ankleGeo = new THREE.CylinderGeometry(0.034, 0.034, 0.05, 10);
    this.legs = [this.hipL, this.hipR].map((hip) => {
      const leg = {
        hip,
        thigh: new THREE.Mesh(thighGeo, pants),
        shin: new THREE.Mesh(shinGeo, pants),
        knee: new THREE.Mesh(kneeGeo, pants),
        ankle: new THREE.Mesh(ankleGeo, sock),
        shoe: new THREE.Mesh(shoeGeo, dark),
      };
      body.add(leg.thigh, leg.shin, leg.knee, leg.ankle, leg.shoe);
      return leg;
    });

    // Shadow (crisp flat ellipse — solid color, no gradient)
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.6, 28),
      new THREE.MeshBasicMaterial({ color: "#3f3f9e" })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(0.85, 1.85, 1);
    shadow.position.y = 0.03;
    this.root.add(shadow);
  }

  _makeWheel(tireMat, whiteMat) {
    const g = new THREE.Group();
    const tire = new THREE.Mesh(
      new THREE.TorusGeometry(WHEEL_R, 0.03, 8, 24),
      tireMat
    );
    tire.rotation.y = Math.PI / 2;
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(WHEEL_R - 0.03, WHEEL_R - 0.03, 0.02, 24),
      whiteMat
    );
    disc.rotation.z = Math.PI / 2;
    g.add(tire, disc);
    return g;
  }
  setPosition(pos) {
    this.root.position.copy(pos);
  }

  /** Point the rider's +Y along `up` and +Z toward `forward`. */
  faceDirection(up, forward) {
    const u = up.clone().normalize();
    const f = forward.clone();
    f.addScaledVector(u, -f.dot(u));
    if (f.lengthSq() < 1e-8) {
      f.set(1, 0, 0);
      f.addScaledVector(u, -f.dot(u));
    }
    f.normalize();
    const right = new THREE.Vector3().crossVectors(u, f).normalize();
    const m = new THREE.Matrix4().makeBasis(right, u, f);
    this.root.quaternion.setFromRotationMatrix(m);
  }

  /** Advance wheels/pedals and update the legs. `speed` is signed units/s. */
  update(dt, speed) {
    this.wheelAngle += (speed / WHEEL_R) * dt;
    this.wheelRear.rotation.x = this.wheelAngle;
    this.wheelFront.rotation.x = this.wheelAngle;
    this.crank.rotation.x = this.wheelAngle;

    const r = 0.09;
    const c = Math.cos(this.wheelAngle);
    const s = Math.sin(this.wheelAngle);
    // Pedals sit just outside the frame; the ankle is a little above the pedal.
    const feet = [
      new THREE.Vector3(-0.095, WHEEL_R + r * c + 0.05, r * s),
      new THREE.Vector3(0.095, WHEEL_R - r * c + 0.05, -r * s),
    ];
    this.legs.forEach((leg, k) => this._placeLeg(leg, feet[k]));
  }

  /** Two-bone IK: thigh (hip->knee) and shin (knee->ankle), knee forward. */
  _placeLeg(leg, foot) {
    const sx = Math.sign(leg.hip.x);
    const { mid: knee, end: ankle } = solveTwoBone(
      leg.hip,
      foot,
      0.34,
      0.32,
      new THREE.Vector3(sx * 0.12, 0.15, 1)
    );
    placeTube(leg.thigh, leg.hip, knee);
    placeTube(leg.shin, knee, ankle);
    leg.knee.position.copy(knee);
    leg.ankle.position.copy(ankle).add(new THREE.Vector3(0, -0.01, 0));
    leg.shoe.position.copy(ankle).add(new THREE.Vector3(0, -0.04, 0));
  }
}
