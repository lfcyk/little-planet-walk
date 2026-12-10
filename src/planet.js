import * as THREE from "three";
import { makeToon } from "./toon.js";

const R = 4;

// Road layout: a winding loop that starts at the spawn point (top of the
// planet) heading along +Z, and swings left and right as it circles the world.
const ROAD_HALF = 0.42; // half-width of the asphalt (world units)
const ROAD_SAMPLES = 720;
const UP = new THREE.Vector3(0, 1, 0);
const FWD = new THREE.Vector3(0, 0, 1);
const SIDE = new THREE.Vector3(1, 0, 0);

// Sea sits on the +X flank, away from the road's loop.
const SEA_DIR = new THREE.Vector3(1, 0.15, -0.1).normalize();
const SEA_SHORE = 0.5; // average angular radius of the water (radians)
const SEA_BEACH = 0.09; // angular width of the sand ring
const SEA_MAX = SEA_SHORE * 1.2 + SEA_BEACH * 1.3; // worst-case outer edge

/** Deterministic PRNG so the planet looks the same on every load. */
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random unit vector on the sphere (uniform distribution). */
function randomDirection(rng) {
  const u = rng() * 2 - 1;
  const theta = rng() * Math.PI * 2;
  const s = Math.sqrt(Math.max(0, 1 - u * u));
  return new THREE.Vector3(s * Math.cos(theta), u, s * Math.sin(theta)).normalize();
}

/** Rotate an object so its local +Y axis points along the given direction. */
function orientToSurface(obj, dir) {
  obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
}

/** Stand an object on the surface with local +Y = up and local +Z = forward. */
function orientUpForward(obj, up, forward) {
  const z = forward.clone().addScaledVector(up, -forward.dot(up)).normalize();
  const x = new THREE.Vector3().crossVectors(up, z).normalize();
  obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, z));
}

/** Move along the surface from `dir` by `dist` world units toward `tangent`. */
function offsetDir(dir, tangent, dist) {
  return dir.clone().addScaledVector(tangent, dist / R).normalize();
}

// ---------------------------------------------------------------------------
// Road
// ---------------------------------------------------------------------------

function roadCenter(t) {
  // Lateral wobble is 0 at t = 0 so the rider spawns right on the road.
  const w = 0.3 * Math.sin(3 * t) + 0.12 * Math.sin(5 * t);
  return new THREE.Vector3()
    .addScaledVector(UP, Math.cos(t))
    .addScaledVector(FWD, Math.sin(t))
    .addScaledVector(SIDE, w)
    .normalize();
}

/** Sample the closed road into center directions + left/right side vectors. */
function buildRoadFrames() {
  const dirs = [];
  for (let i = 0; i < ROAD_SAMPLES; i++) {
    dirs.push(roadCenter((i / ROAD_SAMPLES) * Math.PI * 2));
  }
  const sides = dirs.map((dir, i) => {
    const prev = dirs[(i - 1 + ROAD_SAMPLES) % ROAD_SAMPLES];
    const next = dirs[(i + 1) % ROAD_SAMPLES];
    const tan = next.clone().sub(prev);
    tan.addScaledVector(dir, -tan.dot(dir)).normalize();
    return new THREE.Vector3().crossVectors(dir, tan).normalize();
  });
  return { dirs, sides };
}

/**
 * A ribbon that follows the road between two lateral offsets.
 * `keep(i)` can skip segments (used for the dashed center line).
 */
function makeRoadStrip(frames, offA, offB, radius, color, keep = () => true) {
  const { dirs, sides } = frames;
  const n = dirs.length;
  const positions = [];
  for (let i = 0; i < n; i++) {
    const a = offsetDir(dirs[i], sides[i], offA).multiplyScalar(radius);
    const b = offsetDir(dirs[i], sides[i], offB).multiplyScalar(radius);
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
  }
  const indices = [];
  for (let i = 0; i < n; i++) {
    if (!keep(i)) continue;
    const j = (i + 1) % n;
    const a = i * 2, b = i * 2 + 1, c = j * 2, d = j * 2 + 1;
    indices.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(color), side: THREE.DoubleSide })
  );
}

function makeRoad(frames) {
  const g = new THREE.Group();
  // Soft verge / sidewalk under the road
  g.add(makeRoadStrip(frames, -ROAD_HALF - 0.12, ROAD_HALF + 0.12, R + 0.015, "#7d7ee8"));
  // Asphalt
  g.add(makeRoadStrip(frames, -ROAD_HALF, ROAD_HALF, R + 0.03, "#34357f"));
  // Edge lines
  const e = ROAD_HALF - 0.06;
  g.add(makeRoadStrip(frames, -e - 0.035, -e, R + 0.04, "#e6e2ff"));
  g.add(makeRoadStrip(frames, e, e + 0.035, R + 0.04, "#e6e2ff"));
  // Dashed center line
  g.add(
    makeRoadStrip(frames, -0.03, 0.03, R + 0.042, "#ffe0a3", (i) => Math.floor(i / 6) % 2 === 0)
  );
  return g;
}

/** Thin footpath from a house's front door to the road edge. */
function makeFootpath(from, to, width, color) {
  const tan = to.clone().sub(from);
  const mid = from.clone().add(to).normalize();
  tan.addScaledVector(mid, -tan.dot(mid)).normalize();
  const side = new THREE.Vector3().crossVectors(mid, tan).normalize();
  const pts = [
    offsetDir(from, side, -width / 2),
    offsetDir(from, side, width / 2),
    offsetDir(to, side, -width / 2),
    offsetDir(to, side, width / 2),
  ].map((d) => d.multiplyScalar(R + 0.022));
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  geo.setIndex([0, 1, 2, 1, 3, 2]);
  return new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(color), side: THREE.DoubleSide })
  );
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

function makeTree(rng) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.13, 0.7, 8),
    makeToon("#4a4bd0")
  );
  trunk.position.y = 0.35;
  g.add(trunk);

  if (rng() < 0.5) {
    const l1 = new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.8, 8), makeToon("#8d86ff"));
    l1.position.y = 0.85;
    const l2 = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.6, 8), makeToon("#a89dff"));
    l2.position.y = 1.25;
    g.add(l1, l2);
  } else {
    const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 0), makeToon("#a89dff"));
    blob.position.y = 0.95;
    blob.scale.set(1, 0.9, 1);
    g.add(blob);
  }
  const scale = 0.7 + rng() * 0.35;
  g.scale.setScalar(scale);
  g.userData.solidR = 0.18 * scale; // trunk plus a little leeway for the leaves
  return g;
}

function makeRock(rng) {
  const size = 0.15 + rng() * 0.2;
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(size, 0), makeToon("#6a6bd0"));
  rock.scale.y = 0.7 + rng() * 0.4;
  rock.userData.solidR = size * 0.9;
  return rock;
}

function makeFlower(color) {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.026, 0.42, 6),
    makeToon("#4a4bd0")
  );
  stem.position.y = 0.21;
  g.add(stem);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), makeToon(color));
  head.position.y = 0.47;
  g.add(head);
  g.scale.setScalar(0.8);
  return g;
}

/** Gabled-roof cottage. Local +Z is the front (door side). */
function makeHouse(rng) {
  const bodyColors = ["#f2e6ff", "#ffe9d6", "#dfe9ff", "#ffdfe9", "#e9ffef", "#fff4cc"];
  const roofColors = ["#ff8f8f", "#5d5ef8", "#ff9f5a", "#3f3f9e", "#7a5bff", "#e0607e"];
  const g = new THREE.Group();

  const W = 1.2, H = 0.85, D = 1.0;
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(W, H, D),
    makeToon(bodyColors[Math.floor(rng() * bodyColors.length)])
  );
  body.position.y = H / 2;
  g.add(body);

  // Gabled roof: a triangular prism running front-to-back with a small overhang.
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-W / 2 - 0.12, 0);
  roofShape.lineTo(W / 2 + 0.12, 0);
  roofShape.lineTo(0, 0.6);
  roofShape.closePath();
  const roofDepth = D + 0.2;
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: roofDepth, bevelEnabled: false });
  roofGeo.translate(0, 0, -roofDepth / 2);
  const roofMat = makeToon(roofColors[Math.floor(rng() * roofColors.length)]);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.y = H;
  g.add(roof);

  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 0.16), roofMat);
  chimney.position.set(W * 0.25, H + 0.38, -D * 0.2);
  g.add(chimney);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.46, 0.04), makeToon("#3f3f9e"));
  door.position.set(rng() < 0.5 ? -0.25 : 0.25, 0.23, D / 2 + 0.01);
  g.add(door);

  const step = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 0.14), makeToon("#c9c2ff"));
  step.position.set(door.position.x, 0.025, D / 2 + 0.07);
  g.add(step);

  const glass = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffe7a8") });
  const winGeo = new THREE.BoxGeometry(0.22, 0.22, 0.04);
  const frontWin = new THREE.Mesh(winGeo, glass);
  frontWin.position.set(-door.position.x, 0.5, D / 2 + 0.01);
  g.add(frontWin);
  for (const sx of [-1, 1]) {
    const sideWin = new THREE.Mesh(winGeo, glass);
    sideWin.rotation.y = Math.PI / 2;
    sideWin.position.set(sx * (W / 2 + 0.01), 0.5, 0);
    g.add(sideWin);
  }

  return g;
}

function makeLamp() {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.9, 6), makeToon("#2e3b8a"));
  post.position.y = 0.45;
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.075, 10, 10),
    new THREE.MeshBasicMaterial({ color: new THREE.Color("#fff0b8") })
  );
  bulb.position.y = 0.93;
  g.add(post, bulb);
  return g;
}

function makeBoat() {
  const g = new THREE.Group();
  // Simple hull: a squashed box with a pointed bow.
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-0.26, 0.1);
  hullShape.lineTo(0.26, 0.1);
  hullShape.lineTo(0.18, 0);
  hullShape.lineTo(-0.2, 0);
  hullShape.closePath();
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 0.2, bevelEnabled: false });
  hullGeo.translate(0, 0, -0.1);
  hullGeo.rotateY(-Math.PI / 2); // length along local Z (forward)
  const hullMesh = new THREE.Mesh(hullGeo, makeToon("#ff8f8f"));
  g.add(hullMesh);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 6), makeToon("#3f3f9e"));
  mast.position.y = 0.35;
  g.add(mast);

  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, 0);
  sailShape.lineTo(0, 0.42);
  sailShape.lineTo(-0.22, 0);
  sailShape.closePath();
  const sailGeo = new THREE.ShapeGeometry(sailShape);
  sailGeo.rotateY(Math.PI / 2);
  const sail = new THREE.Mesh(sailGeo, makeToon("#ffffff", { side: THREE.DoubleSide }));
  sail.position.y = 0.14;
  g.add(sail);
  return g;
}

function makeCloud() {
  const g = new THREE.Group();
  const mat = makeToon("#ffffff");
  const p1 = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 12), mat);
  const p2 = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 12), mat);
  p2.position.set(0.5, 0.04, 0.08);
  const p3 = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 12), mat);
  p3.position.set(-0.5, 0.04, 0.08);
  g.add(p1, p2, p3);
  g.scale.setScalar(0.9 + Math.random() * 0.7);
  return g;
}

function makeStars() {
  const count = 500;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const u = Math.random() * 2 - 1;
    const theta = Math.random() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    const r = 120 + Math.random() * 180;
    positions[i * 3 + 0] = s * Math.cos(theta) * r;
    positions[i * 3 + 1] = u * r;
    positions[i * 3 + 2] = s * Math.sin(theta) * r;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: "#ffffff",
    size: 0.6,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    fog: false,
  });
  return new THREE.Points(geo, mat);
}

// ---------------------------------------------------------------------------
// Sea: an animated spherical cap with a wavy shoreline, depth gradient,
// rolling ripple rings, breaking foam and a sandy beach.
// ---------------------------------------------------------------------------

function makeSea(rng) {
  const phases = new THREE.Vector3(rng() * 6.28, rng() * 6.28, rng() * 6.28);
  const geo = new THREE.SphereGeometry(R + 0.018, 128, 40, 0, Math.PI * 2, 0, SEA_MAX + 0.02);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uShore: { value: SEA_SHORE },
      uBeach: { value: SEA_BEACH },
      uPhase: { value: phases },
      uDeep: { value: new THREE.Color("#2f6be0") },
      uShallow: { value: new THREE.Color("#6fc8ff") },
      uFoam: { value: new THREE.Color("#ffffff") },
      uSand: { value: new THREE.Color("#f6dcb8") },
      uWetSand: { value: new THREE.Color("#d9b48f") },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      void main() {
        vLocal = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uShore, uBeach;
      uniform vec3 uPhase, uDeep, uShallow, uFoam, uSand, uWetSand;
      varying vec3 vLocal;

      float shoreAt(float az) {
        return uShore * (1.0
          + 0.10 * sin(2.0 * az + uPhase.x)
          + 0.06 * sin(3.0 * az + uPhase.y)
          + 0.03 * sin(7.0 * az + uPhase.z));
      }

      void main() {
        vec3 n = normalize(vLocal);
        float a = acos(clamp(n.y, -1.0, 1.0));
        float az = atan(n.z, n.x);

        float shore = shoreAt(az);
        float beach = shore + uBeach * (1.0 + 0.3 * sin(5.0 * az + uPhase.x));
        if (a > beach) discard;

        // Swash: the waterline slides up and down the beach.
        float swash = 0.014 * sin(uTime * 1.3 + az * 2.0);
        float edge = shore + swash;
        vec3 col;

        if (a > edge) {
          float wet = 1.0 - smoothstep(shore - 0.014, shore + 0.04, a);
          col = mix(uSand, uWetSand, wet);
        } else {
          float t = a / edge; // 0 at the middle of the sea, 1 at the shore
          col = mix(uDeep, uShallow, smoothstep(0.25, 0.95, t));

          // Ripple rings rolling toward the shore.
          float wob = sin(az * 3.0 + uTime * 0.5) * 0.8 + sin(az * 7.0 - uTime * 0.3) * 0.3;
          float ring = sin(t * 26.0 - uTime * 1.8 + wob);
          float ringMask = smoothstep(0.88, 0.98, ring)
            * smoothstep(0.1, 0.4, t) * (1.0 - smoothstep(0.78, 0.9, t));
          col = mix(col, vec3(1.0), ringMask * 0.35);

          // Breaking foam along the waterline (scalloped, animated).
          float foamW = 0.03 + 0.012 * sin(az * 13.0 + uTime * 2.2);
          float foam = smoothstep(edge - foamW, edge - foamW * 0.4, a);
          col = mix(col, uFoam, foam);
        }

        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const sea = new THREE.Mesh(geo, mat);
  orientToSurface(sea, SEA_DIR);
  // Same shoreline as the shader, for collisions (angle from the sea center).
  const shoreAt = (az) =>
    SEA_SHORE *
    (1 +
      0.1 * Math.sin(2 * az + phases.x) +
      0.06 * Math.sin(3 * az + phases.y) +
      0.03 * Math.sin(7 * az + phases.z));
  return { mesh: sea, material: mat, shoreAt };
}

// ---------------------------------------------------------------------------
// Planet
// ---------------------------------------------------------------------------

export function createPlanet() {
  const group = new THREE.Group();

  // Ground
  const ground = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 96), makeToon("#5D5EF8"));
  group.add(ground);

  // Atmosphere rim glow (fresnel)
  const atmosphere = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.05, 64, 64),
    new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color("#8d8aff") } },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPosition.xyz);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 color;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float fresnel = pow(1.0 - abs(dot(vNormal, vViewDir)), 2.5);
          gl_FragColor = vec4(color, fresnel * 0.7);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  group.add(atmosphere);

  const rng = mulberry32(20260112);

  // --- Placement bookkeeping: keep props off the road, the sea and each other.
  const frames = buildRoadFrames();
  const placed = []; // { dir, r }
  const roadDistance = (dir) => {
    let best = -1;
    let idx = 0;
    for (let i = 0; i < frames.dirs.length; i++) {
      const d = frames.dirs[i].dot(dir);
      if (d > best) { best = d; idx = i; }
    }
    return { dist: Math.acos(Math.min(1, best)) * R, idx };
  };
  const isFree = (dir, r, roadGap = 0.12, roadR = r) => {
    if (roadDistance(dir).dist < ROAD_HALF + roadGap + roadR) return false;
    if (dir.angleTo(SEA_DIR) * R < SEA_MAX * R + r) return false;
    for (const p of placed) {
      if (dir.angleTo(p.dir) * R < p.r + r) return false;
    }
    return true;
  };
  // Solid things the rider bumps into: circles (trees, lamps...) and boxes (houses).
  const circles = []; // { dir, r }
  const boxes = []; // { dir, x, z, hx, hz }
  const scatter = (count, r, make, tries = 400) => {
    const g = new THREE.Group();
    let made = 0;
    for (let k = 0; k < tries && made < count; k++) {
      const dir = randomDirection(rng);
      if (!isFree(dir, r)) continue;
      const obj = make();
      orientToSurface(obj, dir);
      obj.rotateY(rng() * Math.PI * 2);
      obj.position.copy(dir).multiplyScalar(R);
      g.add(obj);
      placed.push({ dir, r });
      if (obj.userData.solidR) circles.push({ dir, r: obj.userData.solidR });
      made++;
    }
    return g;
  };

  // Road
  group.add(makeRoad(frames));

  // Sea
  const sea = makeSea(rng);
  group.add(sea.mesh);

  // Houses lining both sides of the road, staggered left/right.
  const houses = new THREE.Group();
  const SLOTS = 16;
  const HOUSE_R = 0.5;
  for (let k = 0; k < SLOTS * 2; k++) {
    const sideSign = k % 2 === 0 ? 1 : -1;
    const t = (Math.floor(k / 2) + (sideSign > 0 ? 0 : 0.5) + (rng() - 0.5) * 0.3) / SLOTS;
    const i = Math.floor(((t % 1) + 1) % 1 * ROAD_SAMPLES);
    const roadDir = frames.dirs[i];
    const side = frames.sides[i];
    const scale = 0.55 + rng() * 0.12;
    const off = ROAD_HALF + 0.3 + 0.5 * scale + rng() * 0.1;
    // On the inside of a tight bend, nudge the house further back.
    let dir = null;
    for (const extra of [0, 0.2, 0.4]) {
      const d = offsetDir(roadDir, side, sideSign * (off + extra));
      if (isFree(d, HOUSE_R * scale * 1.6, 0.15, 0.5 * scale)) { dir = d; break; }
    }
    if (!dir) continue;

    // Face the nearest point of the road.
    const near = frames.dirs[roadDistance(dir).idx];
    const toRoad = near.clone().sub(dir);
    const house = makeHouse(rng);
    house.scale.setScalar(scale);
    orientUpForward(house, dir, toRoad);
    house.position.copy(dir).multiplyScalar(R);
    houses.add(house);
    placed.push({ dir, r: HOUSE_R * scale * 1.6 });
    const hz = new THREE.Vector3(0, 0, 1).applyQuaternion(house.quaternion);
    const hx = new THREE.Vector3(1, 0, 0).applyQuaternion(house.quaternion);
    boxes.push({ dir, x: hx, z: hz, hx: (0.6 + 0.12) * scale, hz: (0.5 + 0.12) * scale });

    // Footpath from the front door to the road's edge.
    const fwd = toRoad.addScaledVector(dir, -toRoad.dot(dir)).normalize();
    const door = offsetDir(dir, fwd, 0.5 * scale + 0.05);
    const gap = roadDistance(dir).dist - ROAD_HALF - 0.12;
    const kerb = offsetDir(dir, fwd, Math.max(gap, 0.5 * scale + 0.06));
    houses.add(makeFootpath(door, kerb, 0.16, "#c9c2ff"));
  }
  group.add(houses);

  // Street lamps on the verge, alternating sides.
  const lamps = new THREE.Group();
  for (let k = 0; k < 20; k++) {
    const i = Math.floor(((k + 0.25) / 20) * ROAD_SAMPLES);
    const sideSign = k % 2 === 0 ? -1 : 1;
    const dir = offsetDir(frames.dirs[i], frames.sides[i], sideSign * (ROAD_HALF + 0.18));
    if (!isFree(dir, 0.1, -1)) continue;
    const lamp = makeLamp();
    orientToSurface(lamp, dir);
    lamp.position.copy(dir).multiplyScalar(R);
    lamps.add(lamp);
    placed.push({ dir, r: 0.1 });
    circles.push({ dir, r: 0.05 });
  }
  group.add(lamps);

  // Gentle hills, then trees / rocks / flowers fill the gaps.
  const hillMat = makeToon("#6e6fff");
  group.add(
    scatter(5, 0.8, () => {
      const rad = 0.5 + rng() * 0.4;
      const hill = new THREE.Mesh(new THREE.SphereGeometry(rad, 16, 16), hillMat);
      hill.scale.y = 0.4;
      hill.position.y = -0.15;
      const g = new THREE.Group();
      g.add(hill);
      // Footprint where the squashed dome meets the ground.
      g.userData.solidR = Math.sqrt(rad * rad - (0.15 / 0.4) ** 2);
      return g;
    })
  );
  group.add(scatter(34, 0.32, () => makeTree(rng)));
  group.add(scatter(10, 0.25, () => makeRock(rng)));
  const flowerColors = ["#b18bff", "#7fc4ff", "#9bd0ff", "#ff9bd0", "#c8a0ff", "#ffe0a3"];
  let fi = 0;
  group.add(scatter(40, 0.08, () => makeFlower(flowerColors[fi++ % flowerColors.length])));

  // A little sailboat circling the sea.
  const boat = makeBoat();
  group.add(boat);
  const seaU = new THREE.Vector3().crossVectors(SEA_DIR, UP).normalize();
  const seaV = new THREE.Vector3().crossVectors(SEA_DIR, seaU).normalize();
  const boatRing = SEA_SHORE * 0.5;

  // Clouds (drift slowly around the planet)
  const clouds = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const dir = randomDirection(rng);
    const cloud = makeCloud();
    orientToSurface(cloud, dir);
    cloud.position.copy(dir).multiplyScalar(R + 2.2);
    clouds.add(cloud);
  }
  group.add(clouds);

  // Moons (orbit slowly)
  const moons = new THREE.Group();
  const moon1 = new THREE.Mesh(new THREE.SphereGeometry(0.9, 20, 20), makeToon("#c9c2ff"));
  moon1.position.set(18, 8, -4);
  const moon2 = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 16), makeToon("#a8b8e8"));
  moon2.position.set(-14, -6, 20);
  moons.add(moon1, moon2);
  group.add(moons);

  // Sun disc (flat, unlit)
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(14, 32, 32),
    new THREE.MeshBasicMaterial({ color: "#ffe4c4", fog: false })
  );
  sun.position.set(40, 42, 30);
  group.add(sun);

  group.add(makeStars());

  // Lighting (soft, even — flat design)
  group.add(new THREE.HemisphereLight("#ffffff", "#e8e2d8", 1.25));
  const sunLight = new THREE.DirectionalLight("#fff6e0", 0.75);
  sunLight.position.set(40, 30, 25);
  group.add(sunLight);

  /** Per-frame animation for the sea and the boat. */
  function update(time) {
    sea.material.uniforms.uTime.value = time;

    const phi = time * 0.15;
    const ringDir = seaU.clone().multiplyScalar(Math.cos(phi)).addScaledVector(seaV, Math.sin(phi));
    const dir = SEA_DIR.clone()
      .multiplyScalar(Math.cos(boatRing))
      .addScaledVector(ringDir, Math.sin(boatRing))
      .normalize();
    const heading = seaU.clone().multiplyScalar(-Math.sin(phi)).addScaledVector(seaV, Math.cos(phi));
    orientUpForward(boat, dir, heading);
    boat.rotateZ(Math.sin(time * 1.7) * 0.08);
    boat.rotateX(Math.sin(time * 1.3 + 1) * 0.05);
    boat.position.copy(dir).multiplyScalar(R + 0.02 + Math.sin(time * 2.1) * 0.012);
  }

  // Props cast real shadows (the rider's shadow light picks them up nearby).
  group.traverse((o) => {
    if (o.isMesh && o.material && o.material.isMeshToonMaterial) o.castShadow = true;
  });
  ground.castShadow = false;
  clouds.traverse((o) => (o.castShadow = false));
  moons.traverse((o) => (o.castShadow = false));

  // Invisible shell just above the ground/road/sea that only shows shadows.
  const shadowShell = new THREE.Mesh(
    new THREE.SphereGeometry(R + 0.045, 160, 120),
    new THREE.ShadowMaterial({ color: "#1b1c5e", opacity: 0.45, depthWrite: false })
  );
  shadowShell.receiveShadow = true;
  shadowShell.renderOrder = 1;
  group.add(shadowShell);

  const seaInv = sea.mesh.quaternion.clone().invert();
  const tmp = new THREE.Vector3();
  const axis = new THREE.Vector3();

  /**
   * Push `pos` (a point on the surface, length R) out of every solid thing it
   * overlaps, so the rider slides along walls instead of passing through.
   * Returns what was hit last ("circle" | "box" | "sea"), or false.
   */
  function collide(pos, riderR) {
    const dir = pos.clone().normalize();
    let hit = false;

    // A few relaxation passes so tight gaps (tree beside a house corner) settle.
    for (let pass = 0; pass < 4; pass++) {
      const before = hit;
      hit = false;
      for (const c of circles) {
        const min = (c.r + riderR) / R;
        const ang = dir.angleTo(c.dir);
        if (ang >= min) continue;
        hit = "circle";
        axis.crossVectors(c.dir, dir);
        if (axis.lengthSq() < 1e-12) axis.set(1, 0, 0).cross(c.dir);
        axis.normalize();
        dir.copy(c.dir).applyAxisAngle(axis, min);
      }

      for (const b of boxes) {
        if (dir.dot(b.dir) < 0.9) continue;
        // Gnomonic projection onto the house's tangent plane — the exact inverse
        // of how the pushed-out point is rebuilt below.
        const k = R / dir.dot(b.dir);
        const lx = dir.dot(b.x) * k;
        const lz = dir.dot(b.z) * k;
        const cx = THREE.MathUtils.clamp(lx, -b.hx, b.hx);
        const cz = THREE.MathUtils.clamp(lz, -b.hz, b.hz);
        const dx = lx - cx;
        const dz = lz - cz;
        const d = Math.hypot(dx, dz);
        if (d >= riderR) continue;
        hit = "box";
        let nx, nz;
        if (d > 1e-6) {
          nx = cx + (dx / d) * riderR;
          nz = cz + (dz / d) * riderR;
        } else if (b.hx - Math.abs(lx) < b.hz - Math.abs(lz)) {
          nx = Math.sign(lx || 1) * (b.hx + riderR);
          nz = lz;
        } else {
          nx = lx;
          nz = Math.sign(lz || 1) * (b.hz + riderR);
        }
        dir.copy(b.dir).addScaledVector(b.x, nx / R).addScaledVector(b.z, nz / R).normalize();
      }

      // Water: keep the rider on the beach side of the waterline.
      tmp.copy(dir).applyQuaternion(seaInv);
      const a = Math.acos(THREE.MathUtils.clamp(tmp.y, -1, 1));
      if (a < SEA_MAX) {
        const az = Math.atan2(tmp.z, tmp.x);
        const limit = sea.shoreAt(az) + (riderR * 0.5) / R;
        if (a < limit) {
          hit = "sea";
          tmp.set(Math.sin(limit) * Math.cos(az), Math.cos(limit), Math.sin(limit) * Math.sin(az));
          dir.copy(tmp).applyQuaternion(sea.mesh.quaternion);
        }
      }
      if (!hit) {
        hit = before;
        break;
      }
    }

    pos.copy(dir).multiplyScalar(R);
    return hit;
  }

  return { group, radius: R, clouds, moons, update, collide };
}
