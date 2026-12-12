import * as THREE from "three";
import { makeToon } from "./toon.js";
import {
  makeSandworm,
  makeNorthernCastle,
  makeGardenBots,
  makeBlackHole,
  makeOrbitalShip,
  makeTimeMachine,
} from "./scifi.js";
import {
  makeSign,
  makeWaitingFriend,
  makeKuningan,
  makeSchool,
  makeSkytree,
  makeLanternGate,
  makeSakura,
  makeChochinPost,
  makeByuo,
  makeFuji,
  makeFishingBoat,
  makeLighthouse,
  makeFishRack,
  makePine,
  makeGedungSate,
  makeKariyaTurret,
  makeYamanoteLoop,
  makeDeepSeaAquarium,
  makeBosscha,
  makeBoardGameMeetup,
  makePingPong,
  makeBadminton,
  makeFutsal,
  makeYokohama,
} from "./landmarks.js";

const R = 8;
// Road-parameter offsets below were first tuned on a radius-4 planet; K keeps
// them the same size in world units now that the planet is bigger.
const K = 4 / R;

// Road layout: a winding loop that starts at the spawn point (top of the
// planet) heading along +Z, and swings left and right as it circles the world.
const ROAD_HALF = 0.42; // half-width of the asphalt (world units)
const ROAD_SAMPLES = 720;
const UP = new THREE.Vector3(0, 1, 0);
const FWD = new THREE.Vector3(0, 0, 1);
const SIDE = new THREE.Vector3(1, 0, 0);

// The sea sits beside the road at Numazu; its center is worked out in
// createPlanet() so the shoreline stays clear of the whole road loop.
const SEA_DIR = new THREE.Vector3(1, 0, 0);
const SEA_SHORE = 2.6 / R; // average angular radius of the water (radians)
const SEA_BEACH = 0.4 / R; // angular width of the sand ring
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

/** Smooth 3D value noise in [0, 1], seeded so the terrain is the same every load. */
function makeNoise(seed) {
  const rng = mulberry32(seed);
  const perm = new Uint8Array(512);
  for (let i = 0; i < 256; i++) perm[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
  const hash = (x, y, z) => perm[perm[perm[x & 255] + (y & 255)] + (z & 255)] / 255;
  const fade = (t) => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;
  return (x, y, z) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
    return lerp(
      lerp(
        lerp(hash(xi, yi, zi), hash(xi + 1, yi, zi), u),
        lerp(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u),
        v
      ),
      lerp(
        lerp(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u),
        lerp(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u),
        v
      ),
      w
    );
  };
}

/** Fractal (multi-octave) noise sampled on the unit sphere, in [0, 1]. */
function fbm(noise, dir, freq, octaves) {
  let sum = 0, amp = 1, norm = 0, f = freq;
  for (let o = 0; o < octaves; o++) {
    // Offset each octave so the lattice corners don't line up.
    sum += amp * noise(dir.x * f + o * 17.3, dir.y * f - o * 9.1, dir.z * f + o * 5.7);
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / norm;
}

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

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

/** Water's edge, as an angle from the sea center, at azimuth `az` (matches the shader). */
function seaShoreAt(az, ph) {
  return (
    SEA_SHORE *
    (1 + 0.1 * Math.sin(2 * az + ph.x) + 0.06 * Math.sin(3 * az + ph.y) + 0.03 * Math.sin(7 * az + ph.z))
  );
}
/** Outer edge of the sand (matches the shader). */
function seaBeachAt(az, ph) {
  return seaShoreAt(az, ph) + SEA_BEACH * (1 + 0.3 * Math.sin(5 * az + ph.x));
}

function makeSea(phases) {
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
  const shoreAt = (az) => seaShoreAt(az, phases);
  return { mesh: sea, material: mat, shoreAt };
}

// ---------------------------------------------------------------------------
// Planet
// ---------------------------------------------------------------------------

export function createPlanet() {
  const group = new THREE.Group();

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
      // Only the far half of the shell: the glow rims the planet's edge but
      // never lays over the rider, trees or peaks that rise through the shell.
      side: THREE.BackSide,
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
  const walkways = []; // boxes over the water you may stand on (the pier)

  const roadIndex = (t) =>
    Math.floor((((t / (Math.PI * 2)) % 1) + 1) % 1 * ROAD_SAMPLES) % ROAD_SAMPLES;
  const roadTangent = (i) =>
    new THREE.Vector3().crossVectors(frames.sides[i], frames.dirs[i]).normalize();

  // The areas, in the order the road visits them (spawn first).
  const AREAS = [
    { name: "Kuningan", color: "#1f5fa8" },
    { name: "Tokyo", color: "#1f7a4d" },
    { name: "Numazu", color: "#1f7a4d" },
    { name: "Bandung", color: "#1f5fa8" },
    { name: "Aichi", color: "#1f7a4d" },
    { name: "Yokohama", color: "#1f7a4d" },
  ].map((a, k) => ({ ...a, t: (k / 6) * Math.PI * 2 }));
  AREAS.forEach((a) => (a.dir = frames.dirs[roadIndex(a.t)].clone()));

  // Sea: right beside the road at Numazu. Uses the real wavy shoreline, so the
  // sand reaches the road's verge there without the beach covering any road.
  const seaPhases = new THREE.Vector3(rng() * 6.28, rng() * 6.28, rng() * 6.28);
  {
    const i = roadIndex(AREAS[2].t);
    const home = frames.dirs[i];
    const gap = (ROAD_HALF + 0.14) / R;
    const Y = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion();
    const local = new THREE.Vector3();
    const clear = (c) => {
      q.setFromUnitVectors(Y, c).invert();
      for (const d of frames.dirs) {
        const ang = d.angleTo(c);
        if (ang > SEA_MAX + gap) continue;
        local.copy(d).applyQuaternion(q);
        const az = Math.atan2(local.z, local.x);
        if (ang < seaBeachAt(az, seaPhases) + gap) return false;
      }
      return true;
    };
    // Evenly spread candidate centers; keep the clear one nearest Numazu.
    let best = null;
    const n = 6000;
    for (let k = 0; k < n; k++) {
      const y = 1 - (2 * (k + 0.5)) / n;
      const r = Math.sqrt(1 - y * y);
      const th = k * Math.PI * (3 - Math.sqrt(5));
      const c = new THREE.Vector3(r * Math.cos(th), y, r * Math.sin(th));
      const d = c.angleTo(home);
      if (best && d >= best.d) continue;
      if (clear(c)) best = { d, c };
    }
    SEA_DIR.copy(best.c);
    AREAS[2].seaSide = Math.sign(best.c.clone().sub(home).dot(frames.sides[i])) || 1;
  }

  // Road
  group.add(makeRoad(frames));

  // Sea
  const sea = makeSea(seaPhases);
  group.add(sea.mesh);

  // --- Landmarks -----------------------------------------------------------
  const zoneUpdates = [];
  const tangentAt = (axis, dir) => axis.clone().addScaledVector(dir, -axis.dot(dir)).normalize();
  /**
   * Stand a landmark beside the road at road parameter `t`, `lateral` units to
   * the side. mode "face" turns it toward the road, "along" lines it up with
   * the road (for gates over it), "back" faces riders coming up the road.
   */
  const placeLandmark = (item, t, lateral, mode = "face") => {
    const i = roadIndex(t);
    const base = frames.dirs[i];
    const side = frames.sides[i];
    const tan = roadTangent(i);
    const dir = offsetDir(base, side, lateral);
    let fwd;
    if (mode === "along") fwd = tan;
    else if (mode === "back") fwd = tan.clone().negate();
    else fwd = side.clone().multiplyScalar(lateral > 0 ? -1 : 1);
    orientUpForward(item.group, dir, fwd);
    item.group.position.copy(dir).multiplyScalar(R);
    group.add(item.group);

    const X = new THREE.Vector3(1, 0, 0).applyQuaternion(item.group.quaternion);
    const Z = new THREE.Vector3(0, 0, 1).applyQuaternion(item.group.quaternion);
    for (const c of item.colliders || []) {
      const cdir = dir.clone().addScaledVector(X, c.x / R).addScaledVector(Z, c.z / R).normalize();
      if (c.type === "circle") {
        circles.push({ dir: cdir, r: c.r });
        placed.push({ dir: cdir, r: c.r + 0.05 });
      } else {
        boxes.push({ dir: cdir, x: tangentAt(X, cdir), z: tangentAt(Z, cdir), hx: c.hx, hz: c.hz });
        placed.push({ dir: cdir, r: Math.hypot(c.hx, c.hz) + 0.05 });
      }
    }
    if (item.reserve) placed.push({ dir, r: item.reserve });
    if (item.update) zoneUpdates.push(item.update);
    return dir;
  };
  const verge = ROAD_HALF + 0.22;

  // 1. Kuningan — spawn plaza with the horse statue.
  const kT = AREAS[0].t;
  placeLandmark(makeKuningan(), kT + 0.1 * K, -(ROAD_HALF + 0.85));
  // SMAN 2 Kuningan across the road, just ahead of the spawn point.
  placeLandmark(makeSchool(), kT + 1.0 / R, ROAD_HALF + 1.25);

  // 2. Tokyo — lantern gate over the road, then the Skytree, sakura and lanterns.
  const tT = AREAS[1].t;
  placeLandmark(makeLanternGate(ROAD_HALF), tT - 0.24 * K, 0, "along");
  placeLandmark(makeSkytree(), tT + 0.05 * K, ROAD_HALF + 0.75);
  // The Yamanote line: an elevated loop set back from the road.
  placeLandmark(makeYamanoteLoop(), tT + 0.3 / R, -(ROAD_HALF + 2.55));
  placeLandmark(makePingPong(), tT + 2.4 / R, ROAD_HALF + 0.7);
  // A time machine crashed into an Akihabara rooftop, before the lantern gate.
  placeLandmark(makeTimeMachine(), tT - 2.3 / R, ROAD_HALF + 1.0);
  for (const [dt, lat] of [[-0.1, -0.85], [0.1, -0.9], [0.28, 0.85]]) {
    placeLandmark(makeSakura(rng), tT + dt * K, lat);
  }
  for (const dt of [-0.12, 0.0, 0.14, 0.24]) {
    placeLandmark(makeChochinPost(), tT + dt * K, -verge);
  }

  // 3. Numazu — a harbour town on the coast: Byuo water gate at the water's
  //    edge, a pier with a lighthouse, moored fishing boats, fish drying racks,
  //    beach pines, and Fuji across the road.
  const nT = AREAS[2].t;
  const seaSign = AREAS[2].seaSide;
  placeLandmark(makeByuo(), nT - 0.4 / R, seaSign * (ROAD_HALF + 0.5));
  placeLandmark(makeFuji(), nT + 0.6 / R, -seaSign * (ROAD_HALF + 1.4));
  for (const d of [-2.1, -1.6, 2.6, 3.1]) {
    placeLandmark(makePine(rng), nT + d / R, seaSign * (ROAD_HALF + 0.32));
  }
  for (const d of [-0.75, -0.1]) {
    placeLandmark(makeFishRack(), nT + d / R, -seaSign * (ROAD_HALF + 0.5));
  }
  // Deep sea aquarium on the landward side, past Fuji.
  placeLandmark(makeDeepSeaAquarium(), nT + 2.5 / R, -seaSign * (ROAD_HALF + 0.75));
  const fishingBoats = [];
  {
    // Pier: runs from the roadside straight out toward the middle of the sea.
    const i = roadIndex(nT + 1.6 / R);
    const base = frames.dirs[i];
    const out = tangentAt(SEA_DIR.clone().sub(base), base);
    const across = new THREE.Vector3().crossVectors(base, out).normalize();
    const start = ROAD_HALF + 0.14;
    const LEN = 1.9;
    const HALF_W = 0.3;
    const SEG = 10;
    const wood = makeToon("#b98a6a");
    const woodDark = makeToon("#7a5a4a");
    const plankGeo = new THREE.BoxGeometry(HALF_W * 2, 0.05, LEN / SEG + 0.01);
    const postGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.34, 6);
    const railGeo = new THREE.BoxGeometry(0.03, 0.03, LEN / SEG + 0.01);
    const pier = new THREE.Group();
    for (let j = 0; j < SEG; j++) {
      const dj = offsetDir(base, out, start + ((j + 0.5) / SEG) * LEN);
      const seg = new THREE.Group();
      orientUpForward(seg, dj, out);
      seg.position.copy(dj).multiplyScalar(R + 0.012);
      seg.add(new THREE.Mesh(plankGeo, wood));
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, woodDark);
        post.position.set(sx * HALF_W, 0.0, 0);
        seg.add(post);
        const rail = new THREE.Mesh(railGeo, woodDark);
        rail.position.set(sx * HALF_W, 0.16, 0);
        seg.add(rail);
      }
      pier.add(seg);
    }
    group.add(pier);

    // You can walk/ride out on the pier (the water is solid everywhere else);
    // the rails keep you from stepping off the sides.
    const mid = offsetDir(base, out, start + LEN / 2);
    const ax = tangentAt(across, mid);
    const az = tangentAt(out, mid);
    walkways.push({ dir: mid, x: ax, z: az, hx: HALF_W + 0.05, hz: LEN / 2 + 0.05 });
    for (const sx of [-1, 1]) {
      const rdir = mid.clone().addScaledVector(ax, (sx * HALF_W) / R).normalize();
      boxes.push({ dir: rdir, x: tangentAt(ax, rdir), z: tangentAt(az, rdir), hx: 0.03, hz: LEN / 2 - 0.15 });
    }

    // Lighthouse at the end of the pier.
    const lh = makeLighthouse();
    const ldir = offsetDir(base, out, start + LEN - 0.22);
    orientUpForward(lh.group, ldir, out);
    lh.group.position.copy(ldir).multiplyScalar(R + 0.03);
    group.add(lh.group);
    circles.push({ dir: ldir, r: 0.17 });
    zoneUpdates.push(lh.update);

    // Fishing boats moored on both sides of the pier.
    [["#4f7dff", 0.55, 1], ["#ff8f8f", 0.8, -1], ["#ffffff", 1.25, 1]].forEach(([color, f, sx], n) => {
      const b = makeFishingBoat(color);
      const dir = offsetDir(base, out, start + f * LEN);
      const bdir = dir.clone().addScaledVector(tangentAt(across, dir), (sx * 0.6) / R).normalize();
      orientUpForward(b, bdir, out);
      b.position.copy(bdir).multiplyScalar(R + 0.02);
      b.userData.dir = bdir;
      b.userData.phase = n * 1.7;
      group.add(b);
      fishingBoats.push(b);
    });
  }

  // 4. Bandung — Gedung Sate set back behind its lawn.
  const bT = AREAS[3].t;
  placeLandmark(makeGedungSate(), bT, ROAD_HALF + 1.25);
  // Bosscha Observatory across the road, a little further on.
  placeLandmark(makeBosscha(), bT + 2.1 / R, -(ROAD_HALF + 0.95));
  placeLandmark(makeBadminton(), bT - 1.9 / R, ROAD_HALF + 0.75, "along");

  // 5. Aichi — Kariya castle turret with sakura, and a board game meetup.
  const gT = AREAS[4].t;
  placeLandmark(makeKariyaTurret(), gT, -(ROAD_HALF + 0.8));
  placeLandmark(makeBoardGameMeetup(rng), gT + 2.1 / R, ROAD_HALF + 0.98);
  placeLandmark(makeFutsal(), gT - 2.1 / R, ROAD_HALF + 0.95, "along");
  for (const [dt, lat] of [[-0.2, -0.85], [0.18, -0.85], [0.05, 0.85], [-0.1, 0.9]]) {
    placeLandmark(makeSakura(rng), gT + dt * K, lat);
  }

  // 6. Yokohama — Landmark Tower, Cosmo Clock wheel, red brick warehouse.
  const yT = AREAS[5].t;
  placeLandmark(makeYokohama(), yT, ROAD_HALF + 0.95);
  // A friend waiting by the bay across the road, waving at passers-by.
  placeLandmark(makeWaitingFriend(), yT + 0.3 / R, -(ROAD_HALF + 0.55));

  // Area signs a little before each area, facing riders coming up the road.
  // Each sign gets a clear line of sight: we try spots along the approach (both
  // sides of the road) until the sign and the view toward it from the road are
  // free of landmarks, then reserve that view so houses, lamps and trees placed
  // later keep out of it too.
  const sightLine = (t, lateral) => {
    const pts = [];
    for (let s = 0.3; s <= 2.4; s += 0.3) {
      const i = roadIndex(t - s / R);
      pts.push(offsetDir(frames.dirs[i], frames.sides[i], lateral * (1 - s / 2.6)));
    }
    return pts;
  };
  const signSpots = [];
  const clearOfPlaced = (dir, r) => placed.every((p) => dir.angleTo(p.dir) * R >= p.r + r);
  AREAS.forEach((a, k) => {
    const sign = makeSign(a.name.toUpperCase(), null, a.color);
    const base = k === 0 ? 0.32 : -0.36;
    const prefer = k === 0 ? 1 : k % 2 === 0 ? 1 : -1;
    let spot = null;
    search: for (const extra of [0, 0.08, -0.08, 0.16, -0.16, 0.26, -0.26]) {
      for (const sideSign of [prefer, -prefer]) {
        const t = a.t + (base + extra) * K;
        const lateral = sideSign * (verge + 0.05);
        const i = roadIndex(t);
        const dir = offsetDir(frames.dirs[i], frames.sides[i], lateral);
        if (!isFree(dir, 0.4, -1) || !clearOfPlaced(dir, 0.4)) continue;
        if (!sightLine(t, lateral).every((d) => clearOfPlaced(d, 0.32))) continue;
        spot = { t, lateral };
        break search;
      }
    }
    if (!spot) spot = { t: a.t + base * K, lateral: prefer * (verge + 0.05) };
    placeLandmark(sign, spot.t, spot.lateral, "back");
    signSpots.push({ name: a.name, ...spot, group: sign.group });
    for (const d of sightLine(spot.t, spot.lateral)) placed.push({ dir: d, r: 0.2 });
  });

  // Houses lining both sides of the road, staggered left/right.
  const houses = new THREE.Group();
  const SLOTS = Math.round(16 / K);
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
    // Leave the themed areas open so their landmarks stand out.
    if (AREAS.some((a) => a.dir.angleTo(dir) * R < 2.1)) continue;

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
  const LAMPS = Math.round(20 / K);
  for (let k = 0; k < LAMPS; k++) {
    const i = Math.floor(((k + 0.25) / LAMPS) * ROAD_SAMPLES);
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

  // --- Off-road set pieces -------------------------------------------------
  // A desert with a giant sandworm, a snowy northern castle, and a pair of
  // garden robots, each on open ground away from the road and the towns.
  const placeAtDir = (item, dir, fwd) => {
    orientUpForward(item.group, dir, fwd);
    item.group.position.copy(dir).multiplyScalar(R);
    group.add(item.group);
    const X = new THREE.Vector3(1, 0, 0).applyQuaternion(item.group.quaternion);
    const Z = new THREE.Vector3(0, 0, 1).applyQuaternion(item.group.quaternion);
    for (const c of item.colliders || []) {
      const cdir = dir.clone().addScaledVector(X, c.x / R).addScaledVector(Z, c.z / R).normalize();
      if (c.type === "circle") {
        circles.push({ dir: cdir, r: c.r });
        placed.push({ dir: cdir, r: c.r + 0.05 });
      } else {
        boxes.push({ dir: cdir, x: tangentAt(X, cdir), z: tangentAt(Z, cdir), hx: c.hx, hz: c.hz });
        placed.push({ dir: cdir, r: Math.hypot(c.hx, c.hz) + 0.05 });
      }
    }
    if (item.reserve) placed.push({ dir, r: item.reserve });
    if (item.update) zoneUpdates.push(item.update);
  };
  /** Turn a spot to face the nearest point of the road. */
  const faceRoad = (dir) => {
    const toRoad = frames.dirs[roadDistance(dir).idx].clone().sub(dir);
    toRoad.addScaledVector(dir, -toRoad.dot(dir));
    return toRoad.lengthSq() > 1e-10 ? toRoad.normalize() : new THREE.Vector3(0, 0, 1);
  };
  const spotRng = mulberry32(4242); // own stream: keeps the rest of the world as it was
  const findSpot = ({ minRoad, maxRoad = Infinity, radius, minArea }) => {
    for (let k = 0; k < 4000; k++) {
      const dir = randomDirection(spotRng);
      const rd = roadDistance(dir).dist;
      if (rd < minRoad || rd > maxRoad) continue;
      if (dir.angleTo(SEA_DIR) * R < SEA_MAX * R + radius + 0.6) continue;
      if (AREAS.some((a) => a.dir.angleTo(dir) * R < minArea)) continue;
      if (placed.some((p) => p.dir.angleTo(dir) * R < p.r + radius)) continue;
      return dir;
    }
    return null;
  };
  const biomes = []; // ground tints: { dir, r, color }
  const setPieces = {}; // where each one ended up (unit directions)
  {
    const dir = findSpot({ minRoad: ROAD_HALF + 3.4, radius: 3.0, minArea: 3.6 });
    if (dir) {
      placeAtDir(makeSandworm(), dir, faceRoad(dir));
      setPieces.desert = dir;
      biomes.push({ dir, r: 3.4, color: new THREE.Color("#e8c98a") });
    }
  }
  {
    const dir = findSpot({ minRoad: ROAD_HALF + 3.2, radius: 2.8, minArea: 3.6 });
    if (dir) {
      placeAtDir(makeNorthernCastle(spotRng, R), dir, faceRoad(dir));
      setPieces.castle = dir;
      biomes.push({ dir, r: 3.1, color: new THREE.Color("#f4f6ff") });
    }
  }
  {
    const dir = findSpot({ minRoad: ROAD_HALF + 1.3, maxRoad: ROAD_HALF + 2.3, radius: 1.0, minArea: 2.8 });
    if (dir) {
      placeAtDir(makeGardenBots(spotRng), dir, faceRoad(dir));
      setPieces.garden = dir;
    }
  }

  // --- Terrain ---------------------------------------------------------------
  // Rolling hills and a few snow-capped peaks. The ground stays flat along the
  // road, around the sea, under every landmark, house, lamp and sign, and eases
  // up into the hills away from them, so the road and the towns read clearly.
  const terrainNoise = makeNoise(7342);
  const pads = placed.slice(); // flat spots: everything built so far
  const areaDirs = AREAS.map((a) => a.dir);
  const peaks = [];
  for (let k = 0; k < 2000 && peaks.length < 9; k++) {
    const dir = randomDirection(rng);
    if (roadDistance(dir).dist < ROAD_HALF + 3.4) continue;
    if (dir.angleTo(SEA_DIR) * R < SEA_MAX * R + 3.2) continue;
    if (areaDirs.some((a) => a.angleTo(dir) * R < 4.2)) continue;
    if (pads.some((p) => p.dir.angleTo(dir) * R < p.r + 3)) continue;
    if (peaks.some((p) => p.dir.angleTo(dir) * R < 4.0)) continue;
    peaks.push({ dir, h: 1.5 + rng() * 0.9, rad: 2.0 + rng() * 0.8 });
  }
  const HILL_MAX = 0.95; // highest you can ride / walk up to
  /** Terrain shape before the flattening mask (world units above R). */
  const rawHeight = (dir) => {
    const n = fbm(terrainNoise, dir, 2.1, 4);
    let h = smoothstep(0.36, 0.72, n) * 0.85;
    h += (fbm(terrainNoise, dir, 9.0, 2) - 0.5) * 0.12 * smoothstep(0.05, 0.3, h); // lumpy
    for (const p of peaks) {
      const d = dir.angleTo(p.dir) * R;
      if (d >= p.rad) continue;
      const t = 1 - d / p.rad;
      const ridge = 1 - Math.abs(terrainNoise(dir.x * 11, dir.y * 11, dir.z * 11) * 2 - 1);
      h = Math.max(h, p.h * Math.pow(t, 1.6) * (0.82 + 0.28 * ridge));
    }
    return Math.max(0, h);
  };
  /** 0 where the ground must stay flat, 1 where hills may rise freely. */
  const flatMask = (dir) => {
    let m = smoothstep(ROAD_HALF + 0.75, ROAD_HALF + 2.6, roadDistance(dir).dist);
    if (m === 0) return 0;
    m *= smoothstep(SEA_MAX * R + 0.4, SEA_MAX * R + 2.0, dir.angleTo(SEA_DIR) * R);
    for (const a of areaDirs) {
      if (m === 0) return 0;
      m *= 0.25 + 0.75 * smoothstep(1.6, 3.4, a.angleTo(dir) * R);
    }
    for (const p of pads) {
      if (m === 0) return 0;
      const d = dir.angleTo(p.dir) * R - p.r;
      if (d < 1.4) m *= smoothstep(0.3, 1.4, d);
    }
    return m;
  };
  /** Height of the ground above the base sphere, in the direction `dir` (unit). */
  const heightAt = (dir) => {
    const h = rawHeight(dir);
    return h > 0 ? h * flatMask(dir) : 0;
  };

  // Ground mesh, with the shadow-catching shell displaced the same way.
  const SEG_W = 288, SEG_H = 180;
  const groundGeo = new THREE.SphereGeometry(R, SEG_W, SEG_H);
  const shellGeo = new THREE.SphereGeometry(R + 0.045, SEG_W, SEG_H);
  {
    const gp = groundGeo.attributes.position;
    const sp = shellGeo.attributes.position;
    const colors = new Float32Array(gp.count * 3);
    const base = new THREE.Color("#5D5EF8");
    const hill = new THREE.Color("#7273ff");
    const high = new THREE.Color("#9592ff");
    const rock = new THREE.Color("#b7b2ff");
    const snow = new THREE.Color("#f4f1ff");
    const c = new THREE.Color();
    const d = new THREE.Vector3();
    for (let i = 0; i < gp.count; i++) {
      d.set(gp.getX(i), gp.getY(i), gp.getZ(i)).normalize();
      const h = heightAt(d);
      gp.setXYZ(i, d.x * (R + h), d.y * (R + h), d.z * (R + h));
      sp.setXYZ(i, d.x * (R + 0.045 + h), d.y * (R + 0.045 + h), d.z * (R + 0.045 + h));
      // Grass deepens into lighter uplands, bare rock, then snow on the peaks.
      const jitter = (terrainNoise(d.x * 23, d.y * 23, d.z * 23) - 0.5) * 0.12;
      const t = h + jitter;
      c.copy(base).lerp(hill, smoothstep(0.02, 0.5, t));
      c.lerp(high, smoothstep(0.55, 1.0, t));
      c.lerp(rock, smoothstep(1.05, 1.3, t));
      c.lerp(snow, smoothstep(1.3, 1.45, t));
      for (const b of biomes) {
        const bd = d.angleTo(b.dir) * R;
        if (bd < b.r) c.lerp(b.color, smoothstep(b.r, b.r - 0.7, bd));
      }
      colors.set([c.r, c.g, c.b], i * 3);
    }
    groundGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    groundGeo.computeVertexNormals();
  }
  const ground = new THREE.Mesh(groundGeo, makeToon("#ffffff", { vertexColors: true }));
  group.add(ground);

  // Peaks too steep to climb: solid, so you go around them.
  const blockedAt = (dir) => heightAt(dir) > HILL_MAX;

  // Trees, rocks and flowers fill the gaps, standing on the terrain. Trees
  // stop at the tree line; flowers keep to the low meadows.
  const scatterOnGround = (count, r, make, maxH) => {
    const g = new THREE.Group();
    let made = 0;
    for (let k = 0; k < 600 && made < count; k++) {
      const dir = randomDirection(rng);
      if (!isFree(dir, r)) continue;
      const h = heightAt(dir);
      if (h > maxH) continue;
      const obj = make();
      orientToSurface(obj, dir);
      obj.rotateY(rng() * Math.PI * 2);
      obj.position.copy(dir).multiplyScalar(R + h - (h > 0.02 ? 0.04 : 0));
      g.add(obj);
      placed.push({ dir, r });
      if (obj.userData.solidR && h <= HILL_MAX) circles.push({ dir, r: obj.userData.solidR });
      made++;
    }
    return g;
  };
  group.add(scatterOnGround(110, 0.32, () => makeTree(rng), 1.1));
  // Boulders on the high slopes, smaller rocks below.
  group.add(scatterOnGround(30, 0.25, () => makeRock(rng), 3));
  const flowerColors = ["#b18bff", "#7fc4ff", "#9bd0ff", "#ff9bd0", "#c8a0ff", "#ffe0a3"];
  let fi = 0;
  group.add(
    scatterOnGround(110, 0.08, () => makeFlower(flowerColors[fi++ % flowerColors.length]), 0.7)
  );

  // A little sailboat circling the sea.
  const boat = makeBoat();
  group.add(boat);
  const seaU = new THREE.Vector3().crossVectors(SEA_DIR, UP).normalize();
  const seaV = new THREE.Vector3().crossVectors(SEA_DIR, seaU).normalize();
  const boatRing = SEA_SHORE * 0.3;

  // Clouds (drift slowly around the planet)
  const clouds = new THREE.Group();
  for (let i = 0; i < 10; i++) {
    const dir = randomDirection(rng);
    const cloud = makeCloud();
    orientToSurface(cloud, dir);
    cloud.position.copy(dir).multiplyScalar(R + 3.4);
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

  // A black hole far out in the sky, and a ship on a slow orbit.
  const blackHole = makeBlackHole();
  blackHole.group.position.set(-26, 20, -22);
  blackHole.aimCraft(blackHole.group.position.clone().negate().normalize());
  group.add(blackHole.group);
  const orbiter = makeOrbitalShip();
  orbiter.group.scale.setScalar(0.8);
  group.add(orbiter.group);
  const orbitAxisU = new THREE.Vector3(1, 0.35, 0).normalize();
  const orbitAxisV = new THREE.Vector3(-0.2, 0.3, 1).normalize();
  orbitAxisV.addScaledVector(orbitAxisU, -orbitAxisV.dot(orbitAxisU)).normalize();
  const ORBIT_R = R + 11;

  // A banded yellow ring around the planet (like the favicon), between the
  // clouds and the moons, with little rocks drifting along it.
  const ringGroup = new THREE.Group(); // tilt
  const ringSpin = new THREE.Group(); // slow spin inside the tilted plane
  ringGroup.add(ringSpin);
  {
    const inner = R + 4.6;
    const outer = R + 8.2;
    const geo = new THREE.RingGeometry(inner, outer, 160, 8);
    const bands = ["#ffe07a", "#ffd04f", "#fff0b8", "#ffc86b", "#ffe07a", "#f5b85a", "#fff0b8", "#ffd04f"];
    const colors = [];
    const pos = geo.attributes.position;
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i));
      const u = (r - inner) / (outer - inner);
      c.set(bands[Math.min(bands.length - 1, Math.floor(u * bands.length))]);
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    const ring = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.7, // see-through when the camera swings near its plane
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2; // lie flat, then tilt the whole group
    ringSpin.add(ring);
    // Drifting rocks in the ring
    const rockMat = makeToon("#e8c98a");
    for (let i = 0; i < 70; i++) {
      const a = rng() * Math.PI * 2;
      const r = inner + 0.3 + rng() * (outer - inner - 0.6);
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(0.08 + rng() * 0.16, 0), rockMat);
      rock.position.set(Math.cos(a) * r, (rng() - 0.5) * 0.25, Math.sin(a) * r);
      rock.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      ringSpin.add(rock);
    }
  }
  ringGroup.rotation.set(0.42, 0, 0.22);
  group.add(ringGroup);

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

  /** Per-frame animation for the sea, boats and landmarks. */
  function update(time, riderPos) {
    sea.material.uniforms.uTime.value = time;
    for (const fn of zoneUpdates) fn(time, riderPos);
    blackHole.update(time);
    {
      const a = time * 0.05;
      const p = orbitAxisU.clone().multiplyScalar(Math.cos(a) * ORBIT_R).addScaledVector(orbitAxisV, Math.sin(a) * ORBIT_R);
      const ahead = orbitAxisU.clone().multiplyScalar(-Math.sin(a)).addScaledVector(orbitAxisV, Math.cos(a));
      orbiter.group.position.copy(p);
      orbiter.group.lookAt(p.clone().add(ahead));
      orbiter.update(time);
    }
    ringSpin.rotation.y = time * 0.015; // the rocks drift around the planet
    for (let i = 1; i < ringSpin.children.length; i++) {
      ringSpin.children[i].rotation.y = time * 0.3 + i;
    }
    for (const b of fishingBoats) {
      const p = b.userData.phase;
      b.position.copy(b.userData.dir).multiplyScalar(R + 0.02 + Math.sin(time * 1.9 + p) * 0.01);
    }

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
  ringGroup.traverse((o) => (o.castShadow = false));
  blackHole.group.traverse((o) => {
    o.castShadow = false;
    if (o.material) o.material.fog = false; // far out, but it should still glow
  });
  orbiter.group.traverse((o) => (o.castShadow = false));

  // Invisible shell just above the ground/road/sea that only shows shadows.
  const shadowShell = new THREE.Mesh(
    shellGeo,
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

      // Water: keep the rider on the beach side of the waterline (except on the pier).
      const onWalkway = walkways.some((w) => {
        const k = R / dir.dot(w.dir);
        return Math.abs(dir.dot(w.x) * k) < w.hx && Math.abs(dir.dot(w.z) * k) < w.hz;
      });
      tmp.copy(dir).applyQuaternion(seaInv);
      const a = Math.acos(THREE.MathUtils.clamp(tmp.y, -1, 1));
      if (a < SEA_MAX && !onWalkway) {
        const az = Math.atan2(tmp.z, tmp.x);
        const limit = sea.shoreAt(az) + (riderR * 0.5) / R;
        if (a < limit) {
          hit = "sea";
          tmp.set(Math.sin(limit) * Math.cos(az), Math.cos(limit), Math.sin(limit) * Math.sin(az));
          dir.copy(tmp).applyQuaternion(sea.mesh.quaternion);
        }
      }
      // Peaks: too steep to climb, so step back down the slope.
      if (blockedAt(dir)) {
        hit = "slope";
        const e = 0.12 / R;
        const t1 = new THREE.Vector3(1, 0, 0).cross(dir);
        if (t1.lengthSq() < 1e-6) t1.set(0, 0, 1).cross(dir);
        t1.normalize();
        const t2 = new THREE.Vector3().crossVectors(dir, t1);
        const h0 = heightAt(dir);
        const gx = heightAt(dir.clone().addScaledVector(t1, e).normalize()) - h0;
        const gz = heightAt(dir.clone().addScaledVector(t2, e).normalize()) - h0;
        const g = t1.multiplyScalar(gx).addScaledVector(t2, gz);
        if (g.lengthSq() > 1e-10) {
          const step = Math.min(0.15, (h0 - HILL_MAX) * 0.6 + 0.02) / R;
          dir.addScaledVector(g.normalize(), -step).normalize();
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

  // Where the player starts (Kuningan, already on the Vespa).
  const spawnI = roadIndex(0);
  const spawn = {
    pos: frames.dirs[spawnI].clone().multiplyScalar(R),
    forward: roadTangent(spawnI),
  };
  const areas = AREAS.map((a) => ({ name: a.name, dir: a.dir }));

  /** Ground normal (world space) at `dir`, from the height field. */
  function normalAt(dir, out = new THREE.Vector3()) {
    const e = 0.15;
    const t1 = new THREE.Vector3(0, 1, 0).cross(dir);
    if (t1.lengthSq() < 1e-6) t1.set(1, 0, 0).cross(dir);
    t1.normalize();
    const t2 = new THREE.Vector3().crossVectors(dir, t1);
    const h0 = heightAt(dir);
    const g1 = (heightAt(dir.clone().addScaledVector(t1, e / R).normalize()) - h0) / e;
    const g2 = (heightAt(dir.clone().addScaledVector(t2, e / R).normalize()) - h0) / e;
    return out.copy(dir).addScaledVector(t1, -g1).addScaledVector(t2, -g2).normalize();
  }

  return {
    group,
    radius: R,
    clouds,
    moons,
    update,
    collide,
    heightAt,
    normalAt,
    spawn,
    areas,
    road: frames,
    signs: signSpots,
    setPieces,
  };
}
