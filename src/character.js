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
    const seat = new THREE.Vector3(0, 0.72, -0.12);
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

    this.root.add(
      makeTube(headTop, new THREE.Vector3(0, 0.82, 0.45), 0.025, white)
    );
    const bar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.34, 8),
      accent
    );
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.82, 0.45);
    this.root.add(bar);

    this.crank = new THREE.Group();
    this.crank.position.copy(crank);
    const arm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.18, 8),
      white
    );
    this.crank.add(arm);
    this.root.add(this.crank);
    // Human
    const body = new THREE.Group();
    this.root.add(body);

    // Torso (shoulders wider than waist)
    const torso = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.13, 0.46, 12),
      shirt
    );
    torso.position.set(0, 0.92, -0.06);
    body.add(torso);

    // Neck
    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.07, 0.08, 8),
      skin
    );
    neck.position.set(0, 1.18, -0.03);
    body.add(neck);

    // Head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 18), skin);
    head.position.set(0, 1.32, -0.01);
    body.add(head);

    // Hair
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.125, 18, 18),
      hair
    );
    hairCap.scale.set(1, 0.75, 1);
    hairCap.position.set(0, 1.36, -0.04);
    body.add(hairCap);

    // Eyes
    const eyeGeo = new THREE.SphereGeometry(0.02, 8, 8);
    const eyeL = new THREE.Mesh(eyeGeo, eye);
    eyeL.position.set(-0.045, 1.33, 0.1);
    const eyeR = new THREE.Mesh(eyeGeo, eye);
    eyeR.position.set(0.045, 1.33, 0.1);
    body.add(eyeL, eyeR);

    // Arms (shoulder -> elbow -> hand on the handlebar)
    const shoulderL = new THREE.Vector3(-0.16, 1.08, -0.04);
    const shoulderR = new THREE.Vector3(0.16, 1.08, -0.04);
    const elbowL = new THREE.Vector3(-0.2, 0.9, 0.2);
    const elbowR = new THREE.Vector3(0.2, 0.9, 0.2);
    const handL = new THREE.Vector3(-0.17, 0.82, 0.45);
    const handR = new THREE.Vector3(0.17, 0.82, 0.45);
    body.add(makeTube(shoulderL, elbowL, 0.05, shirt));
    body.add(makeTube(elbowL, handL, 0.04, shirt));
    body.add(makeTube(shoulderR, elbowR, 0.05, shirt));
    body.add(makeTube(elbowR, handR, 0.04, shirt));
    const handGeo = new THREE.SphereGeometry(0.05, 10, 10);
    const handLm = new THREE.Mesh(handGeo, skin);
    handLm.position.copy(handL);
    const handRm = new THREE.Mesh(handGeo, skin);
    handRm.position.copy(handR);
    body.add(handLm, handRm);

    // Legs (dynamic thigh/shin + foot, updated every frame)
    this.hipL = new THREE.Vector3(-0.09, 0.72, -0.12);
    this.hipR = new THREE.Vector3(0.09, 0.72, -0.12);
    const thighGeo = new THREE.CylinderGeometry(0.06, 0.05, 1, 8);
    const shinGeo = new THREE.CylinderGeometry(0.045, 0.035, 1, 8);
    this.thighL = new THREE.Mesh(thighGeo, pants);
    this.shinL = new THREE.Mesh(shinGeo, pants);
    this.thighR = new THREE.Mesh(thighGeo, pants);
    this.shinR = new THREE.Mesh(shinGeo, pants);
    const footGeo = new THREE.BoxGeometry(0.07, 0.06, 0.14);
    this.footL = new THREE.Mesh(footGeo, dark);
    this.footR = new THREE.Mesh(footGeo, dark);
    body.add(
      this.thighL,
      this.shinL,
      this.thighR,
      this.shinR,
      this.footL,
      this.footR
    );

    // Shadow (crisp flat ellipse — solid color, no gradient)
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.6, 28),
      new THREE.MeshBasicMaterial({ color: "#5b9c72" })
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
    const footL = new THREE.Vector3(-0.09, WHEEL_R + r * c, r * s);
    const footR = new THREE.Vector3(0.09, WHEEL_R - r * c, -r * s);
    this._placeLeg(this.hipL, footL, this.thighL, this.shinL, this.footL);
    this._placeLeg(this.hipR, footR, this.thighR, this.shinR, this.footR);
  }

  /** Two-bone IK: place thigh (hip->knee) and shin (knee->foot). */
  _placeLeg(hip, foot, thigh, shin, footMesh) {
    const L1 = 0.3;
    const L2 = 0.27;
    const fy = foot.y - hip.y;
    const fz = foot.z - hip.z;
    let d = Math.hypot(fy, fz);
    const maxD = L1 + L2 - 0.01;
    const minD = Math.abs(L1 - L2) + 0.01;
    d = Math.min(maxD, Math.max(minD, d));
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const uy = fy / d;
    const uz = fz / d;
    const k1y = hip.y + uy * a - uz * h;
    const k1z = hip.z + uz * a + uy * h;
    const k2y = hip.y + uy * a + uz * h;
    const k2z = hip.z + uz * a - uy * h;
    const knee =
      k1z >= k2z
        ? new THREE.Vector3(hip.x, k1y, k1z)
        : new THREE.Vector3(hip.x, k2y, k2z);
    placeTube(thigh, hip, knee);
    placeTube(shin, knee, foot);
    footMesh.position.copy(foot);
  }
}
