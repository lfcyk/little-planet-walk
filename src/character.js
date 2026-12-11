import * as THREE from "three";
import { makeToon } from "./toon.js";

const WHEEL_R = 0.17;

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

/** Orientation with local +Y = `up` and local +Z = `forward` (made tangent). */
function surfaceQuaternion(up, forward) {
  const u = up.clone().normalize();
  const f = forward.clone().addScaledVector(u, -forward.dot(u));
  if (f.lengthSq() < 1e-8) f.set(1, 0, 0).addScaledVector(u, -u.x);
  f.normalize();
  const right = new THREE.Vector3().crossVectors(u, f).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, u, f));
}

// Gait / pose constants (character-local units, before the 0.5 root scale).
const THIGH = 0.34;
const SHIN = 0.32;
const UPPER_ARM = 0.25;
const FOREARM = 0.24;
const STRIDE = 0.22; // how far each foot swings forward/back while walking
const STEP_LENGTH = STRIDE * 4; // body travel per full walk cycle

const POSE = {
  // Sitting upright on the Vespa seat.
  ride: { hip: new THREE.Vector3(0, 0.6, -0.17), lean: 0.2, neck: -0.12 },
  walk: { hip: new THREE.Vector3(0, 0.68, 0), lean: 0.07, neck: -0.06 },
};
const GRIPS = [new THREE.Vector3(-0.2, 0.84, 0.28), new THREE.Vector3(0.2, 0.84, 0.28)];
// Feet resting on the floorboard while riding.
const FOOTREST = [new THREE.Vector3(-0.08, 0.29, 0.12), new THREE.Vector3(0.08, 0.29, 0.12)];
const SHOULDERS = [new THREE.Vector3(-0.165, 0.36, 0), new THREE.Vector3(0.165, 0.36, 0)];

/**
 * A flat-design human who can walk, or ride a white Vespa.
 * Local convention: +Y is up, +Z is the direction of travel.
 * `root` is the person; `bike` is either attached to `root` (riding) or parked
 * on its own in the scene.
 */
export class Character {
  constructor() {
    this.root = new THREE.Group();
    this.bike = new THREE.Group();
    this.wheelAngle = 0;
    this.walkPhase = 0;
    this.moving = 0; // 0 = standing still, 1 = walking (smoothed)
    this.rideBlend = 0; // 0 = walking pose, 1 = riding pose (smoothed)
    this.riding = false;
    this._build();
  }

  _build() {
    const white = makeToon("#ffffff");
    const tire = makeToon("#5a5a6e");
    const dark = makeToon("#6b4a2f");
    const shoes = makeToon("#8fb39a"); // sage green
    const skin = makeToon("#f7d6b8");
    const hair = makeToon("#b98a6a");
    const shirt = makeToon("#f1f1ec"); // light tee
    const cardigan = makeToon("#fbf4d6", { side: THREE.DoubleSide }); // soft cream cardigan, open at the front
    const helmetMat = makeToon("#dcc6a2"); // beige helmet
    const pants = makeToon("#a8743f"); // caramel-brown trousers
    const eye = makeToon("#4a4a5a");

    // ------------------------------------------------------- White Vespa
    const chrome = makeToon("#cfd3e2");
    const seatMat = makeToon("#3a3440");
    const hubRear = new THREE.Vector3(0, WHEEL_R, -0.36);
    const hubFront = new THREE.Vector3(0, WHEEL_R, 0.42);

    this.wheelRear = this._makeWheel(tire, chrome);
    this.wheelRear.position.copy(hubRear);
    this.bike.add(this.wheelRear);
    this.wheelFront = this._makeWheel(tire, chrome);
    this.wheelFront.position.copy(hubFront);
    this.bike.add(this.wheelFront);

    // Floorboard
    const floor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.46), white);
    floor.position.set(0, 0.2, 0.06);
    this.bike.add(floor);
    const mat = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.012, 0.38), makeToon("#5a5a6e"));
    mat.position.set(0, 0.228, 0.06);
    this.bike.add(mat);

    // Curved leg shield at the front
    const shield = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.15, 0.5, 20, 1, true, -1.15, 2.3),
      makeToon("#ffffff", { side: THREE.DoubleSide })
    );
    shield.position.set(0, 0.45, 0.16);
    shield.rotation.x = -0.18;
    this.bike.add(shield);

    // Steering column, front fork + fender
    // A tapered neck rising out of the top of the leg shield into the
    // handlebar cowl, so the head sits on the body instead of a thin pole.
    {
      const from = new THREE.Vector3(0, 0.58, 0.25); // inside the shield top
      const to = new THREE.Vector3(0, 0.85, 0.285); // inside the cowl, right above the shield
      const dir = new THREE.Vector3().subVectors(to, from);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.075, dir.length(), 14), white);
      neck.position.copy(from).add(to).multiplyScalar(0.5);
      neck.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      neck.scale.set(1, 1, 0.75);
      this.bike.add(neck);
      // Collar where the neck meets the shield
      const collar = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10), white);
      collar.scale.set(1.15, 0.55, 0.75);
      collar.position.set(0, 0.665, 0.285);
      this.bike.add(collar);
    }
    this.bike.add(makeTube(new THREE.Vector3(0, 0.45, 0.33), new THREE.Vector3(0, WHEEL_R, 0.42), 0.022, chrome));
    const fender = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_R + 0.04, 0.05, 6, 16, Math.PI * 0.75), white);
    fender.rotation.y = Math.PI / 2;
    fender.rotation.x = 0.3;
    fender.position.copy(hubFront);
    fender.scale.set(1, 1, 0.8);
    this.bike.add(fender);

    // Handlebar cowl with headlight, grips and mirrors
    const cowl = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.2, 4, 10), white);
    cowl.rotation.z = Math.PI / 2;
    cowl.position.set(0, 0.84, 0.29);
    this.bike.add(cowl);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), new THREE.MeshBasicMaterial({ color: "#fff4c8" }));
    lamp.position.set(0, 0.85, 0.34);
    this.bike.add(lamp);
    for (const sx of [-1, 1]) {
      this.bike.add(makeTube(new THREE.Vector3(sx * 0.14, 0.84, 0.29), new THREE.Vector3(sx * 0.21, 0.84, 0.28), 0.02, seatMat));
      this.bike.add(makeTube(new THREE.Vector3(sx * 0.1, 0.87, 0.29), new THREE.Vector3(sx * 0.16, 1.0, 0.27), 0.008, chrome));
      const mirror = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 12), chrome);
      mirror.rotation.x = Math.PI / 2;
      mirror.position.set(sx * 0.165, 1.01, 0.27);
      this.bike.add(mirror);
    }
    // Front badge
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.015, 0.01), chrome);
    badge.position.set(0, 0.58, 0.31);
    badge.rotation.x = -0.18;
    this.bike.add(badge);

    // Rounded rear body (the classic Vespa hips) + seat + tail light
    const rear = new THREE.Mesh(new THREE.SphereGeometry(0.19, 18, 14), white);
    rear.scale.set(0.95, 0.85, 1.55);
    rear.position.set(0, 0.34, -0.26);
    this.bike.add(rear);
    const seatTop = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.26, 4, 10), seatMat);
    seatTop.rotation.x = Math.PI / 2;
    seatTop.scale.set(1.15, 1, 0.55);
    seatTop.position.set(0, 0.52, -0.2);
    this.bike.add(seatTop);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.035, 0.02), new THREE.MeshBasicMaterial({ color: "#ff5a5a" }));
    tail.position.set(0, 0.42, -0.55);
    this.bike.add(tail);
    // Little rear rack
    this.bike.add(makeTube(new THREE.Vector3(-0.08, 0.5, -0.4), new THREE.Vector3(-0.08, 0.5, -0.54), 0.008, chrome));
    this.bike.add(makeTube(new THREE.Vector3(0.08, 0.5, -0.4), new THREE.Vector3(0.08, 0.5, -0.54), 0.008, chrome));
    this.root.add(this.bike);

    // ---------------------------------------------------------------- Human
    const body = new THREE.Group();
    this.root.add(body);
    const lip = makeToon("#d9867a");
    const sock = makeToon("#ffffff");

    // Spine: pivots at the hips and leans forward toward the handlebars.
    const spine = new THREE.Group();
    body.add(spine);
    this.spine = spine;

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

    // White cardigan over the tee, open down the front so the cyan shows.
    const OPEN = 0.42; // half-width of the front opening (radians)
    const cardiChest = new THREE.Mesh(
      new THREE.SphereGeometry(0.142, 22, 14, Math.PI / 2 + OPEN, Math.PI * 2 - OPEN * 2, 0.35, Math.PI - 0.35),
      cardigan
    );
    cardiChest.scale.copy(chest.scale);
    cardiChest.position.copy(chest.position);
    spine.add(cardiChest);
    // The loose lower half, down past the hips: it flaps in the wind (see
    // _blowCardigan). Wider at the hem, like an oversized cardigan.
    const HEM_TOP = 0.27, HEM_BOTTOM = -0.06;
    const hemGeo = new THREE.CylinderGeometry(
      0.11, 0.14, HEM_TOP - HEM_BOTTOM, 26, 8, true, OPEN, Math.PI * 2 - OPEN * 2
    );
    hemGeo.translate(0, (HEM_TOP + HEM_BOTTOM) / 2, 0);
    const cardiHem = new THREE.Mesh(hemGeo, cardigan);
    cardiHem.scale.set(waist.scale.x, 1, 0.9);
    spine.add(cardiHem);
    this.cardigan = {
      geo: hemGeo,
      base: hemGeo.attributes.position.array.slice(),
      top: HEM_TOP,
      height: HEM_TOP - HEM_BOTTOM,
      wind: 0,
      time: 0,
    };

    // Shoulders (rounded deltoids), under the cardigan.
    for (const p of SHOULDERS) {
      const delt = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), cardigan);
      delt.position.copy(p);
      spine.add(delt);
    }

    // Neck tilts back so the head looks up the road, not at the ground.
    const neck = new THREE.Group();
    neck.position.set(0, 0.4, 0.0);
    spine.add(neck);
    this.neck = neck;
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

    // Beige open-face helmet: a rounded shell tilted back off the face, ear
    // covers, a short snap peak and a brown chin strap.
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(0.126, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.54),
      helmetMat
    );
    shell.scale.set(0.96, 0.92, 1.04);
    shell.position.set(0, 0.112, -0.012);
    shell.rotation.x = -0.32;
    head.add(shell);
    for (const sx of [-1, 1]) {
      const earCover = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 10), helmetMat);
      earCover.scale.set(0.45, 1.05, 0.95);
      earCover.position.set(sx * 0.098, 0.092, -0.018);
      head.add(earCover);
      head.add(
        makeTube(
          new THREE.Vector3(sx * 0.094, 0.06, 0.0),
          new THREE.Vector3(sx * 0.02, -0.006, 0.05),
          0.006,
          dark
        )
      );
    }
    const peak = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.075, 0.009, 20, 1, false, -Math.PI / 2, Math.PI),
      helmetMat
    );
    peak.scale.set(1.05, 1, 0.7);
    peak.position.set(0, 0.162, 0.07);
    peak.rotation.x = 0.28;
    head.add(peak);
    // Hair peeks out under the back of the helmet.
    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), hair);
    hairBack.scale.set(1.0, 0.95, 0.75);
    hairBack.position.set(0, 0.1, -0.035);
    head.add(hairBack);

    // Arms (dynamic): sleeve, upper arm, forearm, elbow and hand per side.
    const sleeveGeo = new THREE.CylinderGeometry(0.043, 0.047, 1, 10);
    const upperGeo = new THREE.CylinderGeometry(0.034, 0.04, 1, 10);
    const foreGeo = new THREE.CylinderGeometry(0.026, 0.033, 1, 10);
    const elbowGeo = new THREE.SphereGeometry(0.034, 10, 8);
    const handGeo = new THREE.SphereGeometry(0.036, 10, 8);
    this.arms = SHOULDERS.map(() => {
      const arm = {
        // Long cardigan sleeves down to the wrists.
        sleeve: new THREE.Mesh(sleeveGeo, cardigan),
        upper: new THREE.Mesh(upperGeo, cardigan),
        fore: new THREE.Mesh(foreGeo, cardigan),
        elbow: new THREE.Mesh(elbowGeo, cardigan),
        hand: new THREE.Mesh(handGeo, skin),
      };
      arm.hand.scale.set(0.85, 0.8, 1.2);
      body.add(arm.sleeve, arm.upper, arm.fore, arm.elbow, arm.hand);
      return arm;
    });
    // A watch on the left wrist (+X is the rider's left).
    {
      const watch = new THREE.Group();
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.024, 12), makeToon("#3a3440"));
      const face = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 14), makeToon("#cfd3e2"));
      face.rotation.x = Math.PI / 2;
      face.position.z = 0.036;
      watch.add(band, face);
      body.add(watch);
      this.arms[1].watch = watch;
    }

    // Legs (dynamic thigh/shin + shoe, updated every frame).
    this.hipL = new THREE.Vector3();
    this.hipR = new THREE.Vector3();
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
        shoe: new THREE.Mesh(shoeGeo, shoes),
      };
      body.add(leg.thigh, leg.shin, leg.knee, leg.ankle, leg.shoe);
      return leg;
    });

    // Every part of the person and bike casts a real shadow.
    this.root.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    this.update(0, 0);
  }

  _makeWheel(tireMat, whiteMat) {
    const g = new THREE.Group();
    const tire = new THREE.Mesh(
      new THREE.TorusGeometry(WHEEL_R - 0.03, 0.045, 8, 24),
      tireMat
    );
    tire.rotation.y = Math.PI / 2;
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(WHEEL_R - 0.07, WHEEL_R - 0.07, 0.05, 16),
      whiteMat
    );
    disc.rotation.z = Math.PI / 2;
    g.add(tire, disc);
    return g;
  }
  setPosition(pos) {
    this.root.position.copy(pos);
  }

  /** Point the person's +Y along `up` and +Z toward `forward`. */
  faceDirection(up, forward) {
    this.root.quaternion.copy(surfaceQuaternion(up, forward));
  }

  /** Leave the bike standing on its kickstand at `pos`, facing `forward`. */
  parkBike(scene, pos, up, forward) {
    this.riding = false;
    scene.add(this.bike);
    this.bike.scale.copy(this.root.scale);
    this.bike.quaternion.copy(surfaceQuaternion(up, forward));
    this.bike.rotateZ(0.06); // lean on the side stand
    this.bike.position.copy(pos);
  }

  /** Climb on: the bike becomes part of the character again. */
  mountBike() {
    this.riding = true;
    this.root.add(this.bike);
    this.bike.position.set(0, 0, 0);
    this.bike.quaternion.identity();
    this.bike.scale.set(1, 1, 1);
  }

  /**
   * Animate for one frame. `speed` is signed world units/s along the heading.
   * Blends between the walking and riding poses so getting on/off is smooth.
   */
  update(dt, speed) {
    const scale = this.root.scale.x || 1;
    const k = Math.min(1, dt * 8);
    this.rideBlend += ((this.riding ? 1 : 0) - this.rideBlend) * k;
    this.moving += ((Math.abs(speed) > 0.01 ? 1 : 0) - this.moving) * k;
    const b = this.rideBlend;

    if (this.riding) {
      this.wheelAngle += (speed / scale / WHEEL_R) * dt;
      this.wheelRear.rotation.x = this.wheelAngle;
      this.wheelFront.rotation.x = this.wheelAngle;
    } else {
      this.walkPhase += ((speed / scale) / STEP_LENGTH) * Math.PI * 2 * dt;
    }

    // Walk cycle values (left leg leads with sin, right with -sin).
    const ph = this.walkPhase;
    const m = this.moving * (1 - b);
    const bob = 0.012 * Math.cos(2 * ph) * m;

    // Spine pose.
    const hip = POSE.walk.hip.clone().lerp(POSE.ride.hip, b);
    hip.y += bob;
    this.spine.position.copy(hip);
    this.spine.rotation.x = THREE.MathUtils.lerp(POSE.walk.lean, POSE.ride.lean, b);
    this.spine.rotation.y = 0.06 * Math.sin(ph) * m; // hips twist with the stride
    this.neck.rotation.x = THREE.MathUtils.lerp(POSE.walk.neck, POSE.ride.neck, b);
    this.neck.rotation.y = -this.spine.rotation.y;
    this.spine.updateMatrix();
    this._blowCardigan(dt, speed);

    // Legs: feet on the floorboard when riding, stepping feet when walking.
    [this.hipL, this.hipR].forEach((h, i) => {
      const sx = i === 0 ? -1 : 1;
      h.set(sx * 0.075, hip.y, hip.z + 0.02);
      const sw = i === 0 ? Math.sin(ph) : -Math.sin(ph);
      const swing = i === 0 ? Math.cos(ph) : -Math.cos(ph); // >0 while moving forward
      const step = new THREE.Vector3(
        sx * 0.08,
        0.07 + 0.07 * Math.max(0, swing) * m,
        hip.z + STRIDE * sw * m
      );
      this._placeLeg(this.legs[i], step.lerp(FOOTREST[i], b));
    });

    // Arms: swing opposite to the legs when walking, hold the grips when riding.
    SHOULDERS.forEach((local, i) => {
      const sx = i === 0 ? -1 : 1;
      const shoulder = local.clone().applyMatrix4(this.spine.matrix);
      const sw = i === 0 ? -Math.sin(ph) : Math.sin(ph);
      const hang = new THREE.Vector3(sx * 0.05, -0.44, 0.03 + 0.14 * sw * m).add(shoulder);
      const target = hang.lerp(GRIPS[i], b);
      const pole = new THREE.Vector3(sx * 0.4, 0, -1).lerp(new THREE.Vector3(sx * 0.5, -1, -0.2), b);
      const { mid: elbow, end: wrist } = solveTwoBone(shoulder, target, UPPER_ARM, FOREARM, pole);
      const a = this.arms[i];
      placeTube(a.sleeve, shoulder, shoulder.clone().lerp(elbow, 0.55));
      placeTube(a.upper, shoulder, elbow);
      placeTube(a.fore, elbow, wrist);
      a.elbow.position.copy(elbow);
      a.hand.position.copy(wrist);
      if (a.watch) {
        a.watch.position.copy(wrist).lerp(elbow, 0.14);
        a.watch.quaternion.copy(a.fore.quaternion);
      }
      a.hand.quaternion.copy(a.fore.quaternion);
      a.hand.rotateX(Math.PI / 2);
    });
  }

  /**
   * Wind in the cardigan: the hem and the open front edges blow back (and lift
   * a little) with speed, and flutter. A light breeze keeps it alive at rest.
   */
  _blowCardigan(dt, speed) {
    const c = this.cardigan;
    if (!c) return;
    c.time += dt;
    const scale = this.root.scale.x || 1;
    const target = 0.12 + Math.min(1, Math.abs(speed) / scale / 4.5);
    c.wind += (target - c.wind) * Math.min(1, dt * 3);
    const w = c.wind;
    const t = c.time;
    const pos = c.geo.attributes.position;
    const base = c.base;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3], y = base[i * 3 + 1], z = base[i * 3 + 2];
      const down = (c.top - y) / c.height; // 0 at the chest, 1 at the hem
      if (down <= 0.001) {
        pos.setXYZ(i, x, y, z);
        continue;
      }
      const theta = Math.atan2(x, z); // 0 = straight ahead
      const front = 0.5 + 0.5 * Math.cos(theta); // 1 at the open front edges
      const reach = Math.pow(down, 1.6);
      const flutter =
        Math.sin(t * 13 + theta * 3 + down * 5) * 0.6 + Math.sin(t * 21 - theta * 5) * 0.4;
      const back = w * reach * (0.05 + 0.09 * front) + flutter * 0.012 * w * reach;
      const lift = w * reach * reach * (0.025 + 0.03 * front);
      const out = w * reach * front * 0.035 * Math.sign(x);
      pos.setXYZ(i, x + out, y + lift, z - back);
    }
    pos.needsUpdate = true;
    c.geo.computeVertexNormals();
  }

  /** Two-bone IK: thigh (hip->knee) and shin (knee->ankle), knee forward. */
  _placeLeg(leg, foot) {
    const sx = Math.sign(leg.hip.x);
    const { mid: knee, end: ankle } = solveTwoBone(
      leg.hip,
      foot,
      THIGH,
      SHIN,
      new THREE.Vector3(sx * 0.12, 0.15, 1)
    );
    placeTube(leg.thigh, leg.hip, knee);
    placeTube(leg.shin, knee, ankle);
    leg.knee.position.copy(knee);
    leg.ankle.position.copy(ankle).add(new THREE.Vector3(0, -0.01, 0));
    leg.shoe.position.copy(ankle).add(new THREE.Vector3(0, -0.04, 0));
  }
}
