import * as THREE from "three";
import { makeToon } from "./toon.js";
import { labelMaterial } from "./landmarks.js";

/**
 * Sci-fi and fantasy set pieces: a giant sandworm in a desert, a snowy
 * northern castle, a black hole in the sky (with a spacecraft frozen at its
 * edge by time dilation), a pair of original garden robots, and an original
 * long-haul ship with spinning crew pods and a red-glowing fuel trail.
 *
 * Builders return { group, colliders, reserve, update? } in local units,
 * local +Z facing the road, like the town landmarks.
 */

const cache = new Map();
const toon = (c) => {
  if (!cache.has(c)) cache.set(c, makeToon(c));
  return cache.get(c);
};
const basic = (c) => new THREE.MeshBasicMaterial({ color: c });
function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}
function tube(from, to, r1, r2, mat, seg = 8) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, dir.length(), seg), mat);
  m.position.copy(from).add(to).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}
const v = (x, y, z = 0) => new THREE.Vector3(x, y, z);
/** Add `child` to `parent` and return the child (so it can be transformed). */
const put = (parent, child) => (parent.add(child), child);
const hasDOM = typeof document !== "undefined";

// ---------------------------------------------------------------------------
// Desert: a giant sandworm that bursts up out of the dunes facing the
// rider, holds there with its mouth wide open, then arches over and dives
// back into the sand head first
// ---------------------------------------------------------------------------

function makeWormHead(bodyMat, darkMat) {
  // Built pointing along +X. A round, gaping maw: a thick fleshy lip, rings
  // of hooked teeth pointing in toward the throat, and a ribbed gullet that
  // runs deep into the body. Closing puckers the lip and folds the teeth in.
  const h = new THREE.Group();
  const RIM = 0.44; // mouth radius (a little wider than the body)
  const lipMat = toon("#c9a073");
  const flesh = toon("#b0605a");
  const fleshDeep = toon("#7a343a");
  const toothMat = toon("#f4ead2");
  // Neck flaring out to the rim (open-ended, so the mouth stays hollow)
  const neck = put(h, mesh(new THREE.CylinderGeometry(RIM, 0.37, 0.5, 28, 1, true), bodyMat, -0.25, 0, 0));
  neck.rotation.z = -Math.PI / 2;

  const mouth = new THREE.Group(); // scaled to pucker / gape
  h.add(mouth);
  // Thick lip around the opening, with a fleshy inner rim
  put(mouth, mesh(new THREE.TorusGeometry(RIM, 0.075, 10, 36), lipMat)).rotation.y = Math.PI / 2;
  put(mouth, mesh(new THREE.TorusGeometry(RIM - 0.08, 0.04, 8, 36), flesh, -0.03, 0, 0)).rotation.y = Math.PI / 2;
  // Ribbed gullet: rings stepping back and narrowing into the dark
  const gullet = put(mouth, mesh(new THREE.CylinderGeometry(RIM - 0.06, 0.13, 0.34, 28, 1, true), fleshDeep, -0.19, 0, 0));
  gullet.rotation.z = -Math.PI / 2;
  gullet.material = fleshDeep.clone();
  gullet.material.side = THREE.BackSide;
  for (let k = 0; k < 6; k++) {
    const f = k / 6;
    const r = (RIM - 0.08) * (1 - f * 0.65);
    put(mouth, mesh(new THREE.TorusGeometry(r, 0.02, 6, 28), k % 2 ? flesh : fleshDeep, -0.06 - f * 0.28, 0, 0)).rotation.y = Math.PI / 2;
  }
  put(mouth, mesh(new THREE.CircleGeometry(0.15, 16), darkMat, -0.355, 0, 0)).rotation.y = Math.PI / 2;

  // Rings of hooked teeth, big at the lip and smaller deeper in. Each tooth
  // sits on a pivot so it can fold in when the mouth closes.
  const teeth = [];
  for (const [ring, count, len, x, rad] of [
    [RIM - 0.09, 22, 0.17, -0.02, 0.032],
    [RIM - 0.16, 18, 0.12, -0.13, 0.025],
    [RIM - 0.24, 14, 0.08, -0.25, 0.018],
  ]) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + ring;
      const pivot = new THREE.Group();
      pivot.position.set(x, Math.cos(a) * ring, Math.sin(a) * ring);
      // Point inward (toward the axis) and back down the throat
      pivot.userData.inward = v(0, -Math.cos(a), -Math.sin(a));
      const tooth = mesh(new THREE.ConeGeometry(rad, len, 5), toothMat, 0, len / 2, 0);
      pivot.add(tooth);
      mouth.add(pivot);
      teeth.push(pivot);
    }
  }
  const dir = new THREE.Vector3();
  h.userData.setOpen = (k) => {
    // Gape wide when open; pucker to a smaller opening when closed
    const s = 0.62 + 0.38 * k;
    mouth.scale.set(1, s, s);
    for (const p of teeth) {
      dir.copy(p.userData.inward).multiplyScalar(1).add(v(-0.25 - (1 - k) * 0.6, 0, 0)).normalize();
      p.quaternion.setFromUnitVectors(Y_AXIS, dir);
    }
  };
  h.userData.setOpen(0);
  return h;
}
const Y_AXIS = new THREE.Vector3(0, 1, 0);

const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

export function makeSandworm() {
  const g = new THREE.Group();
  const sand = toon("#e8c98a");
  const sandDark = toon("#d4ad6a");
  const body = toon("#b98a5e");
  const bodyRing = toon("#9c7049");
  const dark = basic("#3a1f1a");

  // Dunes around the spot it surfaces in
  for (const [x, z, s] of [[-1.9, 1.3, 1.0], [2.0, -1.3, 0.9], [0.4, -2.2, 0.8], [-1.6, -1.7, 0.9], [2.2, 1.2, 0.7]]) {
    const dune = mesh(new THREE.SphereGeometry(s, 16, 8), sand, x, -s * 0.78, z);
    dune.scale.set(1.6, 1, 0.9);
    dune.rotation.y = x * 0.7;
    g.add(dune);
  }
  // Two low humps of churned sand where it surfaces and where it dives
  const humps = [0, 1].map(() => {
    const m = mesh(new THREE.SphereGeometry(0.85, 18, 8), sandDark, 0, -0.62, 0);
    m.scale.set(1, 0.75, 1);
    g.add(m);
    return m;
  });

  const THICK = 1.6;
  const SEGS = 20;
  const SPACING = 0.27;
  const segs = [];
  for (let i = 0; i < SEGS; i++) {
    const taper = 1 - (i / SEGS) * 0.3;
    const seg = mesh(new THREE.CylinderGeometry(0.37 * THICK * taper, 0.37 * THICK * taper, SPACING * 0.92, 20), i % 2 ? bodyRing : body);
    g.add(seg);
    segs.push(seg);
  }
  const head = makeWormHead(body, dark);
  head.scale.setScalar(THICK);
  g.add(head);

  // Sand thrown up where it breaks the surface
  const grains = [];
  for (let i = 0; i < 14; i++) {
    const gr = mesh(new THREE.DodecahedronGeometry(0.05 + (i % 3) * 0.02), sand);
    gr.userData.a = (i / 14) * Math.PI * 2;
    gr.userData.k = 0.6 + ((i * 7) % 5) * 0.12;
    g.add(gr);
    grains.push(gr);
  }

  // The path, in a vertical plane along `aim` (toward the rider): one long,
  // low sine arch. It comes up out of the sand at u = -HALF at a slant,
  // peaks at u = 0, and dives back in at u = +HALF. Past the ends it levels
  // off under the sand, so the rest of the body can follow it down.
  const HALF = 2.0; // half the distance between surfacing and diving
  const PEAK = 1.5; // height of the arch above the sand
  const DEEP = -PEAK; // where it levels off underground
  const yOf = (u) => (Math.abs(u) >= 2 * HALF ? DEEP : PEAK * Math.cos((Math.PI * u) / (2 * HALF)));
  // Arc-length table so the body moves along the curve at an even pace
  const U0 = -2 * HALF - 1, U1 = 2 * HALF + SEGS * SPACING + 1.5, N = 800;
  const us = [], ss = [];
  for (let i = 0, acc = 0; i <= N; i++) {
    const u = U0 + ((U1 - U0) * i) / N;
    if (i > 0) acc += Math.hypot(u - us[i - 1], yOf(u) - yOf(us[i - 1]));
    us.push(u);
    ss.push(acc);
  }
  const sOfU = (u) => ss[Math.round(((u - U0) / (U1 - U0)) * N)];
  const uOfS = (s) => {
    let lo = 0, hi = N;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (ss[mid] < s) lo = mid;
      else hi = mid;
    }
    const f = (s - ss[lo]) / Math.max(1e-6, ss[hi] - ss[lo]);
    return us[lo] + (us[hi] - us[lo]) * Math.min(1, Math.max(0, f));
  };
  const at = (s) => {
    const u = uOfS(s);
    const e = 0.01;
    const du = 2 * e, dy = yOf(u + e) - yOf(u - e);
    const l = Math.hypot(du, dy);
    return [u, yOf(u), du / l, dy / l];
  };
  const S_START = sOfU(-2 * HALF + 0.3); // head waiting under the sand
  const S_HOLD = sOfU(0); // halfway along the arch: head level, facing the rider
  const S_DIVE = sOfU(HALF); // head meets the sand again
  const S_END = S_DIVE + SEGS * SPACING + 1.0; // tail fully under

  // Timeline (seconds)
  const T_RISE = 2.0, T_UP = 3.8, T_DIVE = 8.1, T_GONE = 11.6, CYCLE = 15;
  const aim = new THREE.Vector3(0, 0, 1); // frozen each time it surfaces
  const riderLocal = new THREE.Vector3();
  let aimedCycle = -1;
  const X = v(1, 0, 0);
  const Y = v(0, 1, 0);
  const tan = new THREE.Vector3();
  const roll = new THREE.Quaternion();

  const place = (obj, s, upAxis) => {
    const [u, y, du, dy] = at(s);
    obj.position.set(aim.x * u, y, aim.z * u);
    tan.set(aim.x * du, dy, aim.z * du).normalize();
    obj.quaternion.setFromUnitVectors(upAxis, tan);
    return y;
  };

  return {
    group: g,
    colliders: [{ type: "circle", x: 0, z: 0, r: 2.3 }],
    reserve: 3.0,
    update(t, riderPos) {
      const cycle = Math.floor(t / CYCLE);
      const c = t - cycle * CYCLE;
      // Turn toward the rider just as it surfaces, then keep that line
      if (cycle !== aimedCycle && c >= T_RISE - 0.6) {
        aimedCycle = cycle;
        if (riderPos) {
          g.updateWorldMatrix(true, false);
          g.worldToLocal(riderLocal.copy(riderPos));
          riderLocal.y = 0;
          if (riderLocal.lengthSq() > 1e-4) aim.copy(riderLocal.normalize());
        }
        humps[0].position.set(-aim.x * HALF, -0.62, -aim.z * HALF);
        humps[1].position.set(aim.x * HALF, -0.62, aim.z * HALF);
      }

      let s;
      if (c < T_RISE) s = S_START;
      else if (c < T_UP) s = S_START + (S_HOLD - S_START) * (1 - (1 - (c - T_RISE) / (T_UP - T_RISE)) ** 3);
      else if (c < T_DIVE) s = S_HOLD;
      else if (c < T_GONE) s = S_HOLD + (S_END - S_HOLD) * ((c - T_DIVE) / (T_GONE - T_DIVE)) ** 1.6;
      else s = S_END;

      // The mouth stays wide open; the lip just flexes a little, like breathing
      head.userData.setOpen(0.9 + 0.1 * Math.sin(t * 2.4));

      const holding = c >= T_UP && c < T_DIVE;
      const hy = place(head, s, X);
      if (holding) head.quaternion.multiply(roll.setFromAxisAngle(X, Math.sin(t * 2.2) * 0.15));
      head.visible = hy > -0.25 && c >= T_RISE;
      segs.forEach((seg, i) => {
        const sSeg = s - 0.75 - i * SPACING;
        if (sSeg <= 0 || c < T_RISE) return void (seg.visible = false);
        const y = place(seg, sSeg, Y);
        seg.visible = y > -0.35;
        const k = 1 + Math.sin(t * 3 - i * 0.6) * 0.04;
        seg.scale.set(k, 1, k);
      });

      // Sand bursts where it surfaces, and where it dives back in
      let burst = -1, bu = 0;
      if (c >= T_RISE && c < T_RISE + 1.2) (burst = (c - T_RISE) / 1.2), (bu = -HALF);
      const tDive = T_DIVE + (T_GONE - T_DIVE) * ((S_DIVE - S_HOLD) / (S_END - S_HOLD)) ** (1 / 1.6);
      if (c >= tDive && c < tDive + 1.2) (burst = (c - tDive) / 1.2), (bu = HALF);
      grains.forEach((gr) => {
        gr.visible = burst >= 0;
        if (!gr.visible) return;
        const r = 0.7 + burst * 1.0 * gr.userData.k;
        gr.position.set(aim.x * bu + Math.cos(gr.userData.a) * r, burst * (1 - burst) * 2.4 * gr.userData.k, aim.z * bu + Math.sin(gr.userData.a) * r);
        gr.rotation.set(t * 5, t * 3, 0);
      });
      // The surfacing hump swells just before it breaks out
      const swell = c > T_RISE - 1 && c < T_RISE + 0.3 ? Math.sin(((c - (T_RISE - 1)) / 1.3) * Math.PI) * 0.15 : 0;
      humps[0].scale.set(1 + swell * 0.5, 0.75 + swell, 1 + swell * 0.5);
    },
  };
}

// ---------------------------------------------------------------------------
// Snow: a grey stone castle of the far north
// ---------------------------------------------------------------------------

function snowyPine(rng) {
  const p = new THREE.Group();
  const green = toon("#2f5f5a");
  const snow = toon("#f4f6ff");
  p.add(mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.2, 6), toon("#5b4a5a"), 0, 0.1, 0));
  const s = 0.8 + rng() * 0.5;
  for (let i = 0; i < 3; i++) {
    const r = (0.26 - i * 0.06) * s;
    p.add(mesh(new THREE.ConeGeometry(r, 0.3 * s, 7), green, 0, (0.25 + i * 0.17) * s, 0));
    p.add(mesh(new THREE.ConeGeometry(r * 0.6, 0.12 * s, 7), snow, 0, (0.33 + i * 0.17) * s, 0));
  }
  return p;
}

export function makeNorthernCastle(rng, planetRadius = 8) {
  const g = new THREE.Group();
  const stone = toon("#8f93a8");
  const stoneDark = toon("#6f7388");
  const snow = toon("#f4f6ff");
  const wood = toon("#5b4636");
  const W = 2.6; // along X
  const D = 2.0; // along Z (front = +Z)
  const H = 0.55;
  const T = 0.14;
  const colliders = [];

  // The snowfield itself is painted onto the ground (see planet.js biomes).
  const FOUND = 0.45; // foundations run this far below ground, for the curve

  const wall = (x, z, len, alongX) => {
    const w = mesh(new THREE.BoxGeometry(alongX ? len : T, H + FOUND, alongX ? T : len), stone, x, (H - FOUND) / 2, z);
    g.add(w);
    g.add(mesh(new THREE.BoxGeometry(alongX ? len : T + 0.02, 0.04, alongX ? T + 0.02 : len), snow, x, H + 0.02, z));
    // Crenellations
    const n = Math.floor(len / 0.16);
    for (let i = 0; i < n; i += 2) {
      const o = -len / 2 + 0.08 + i * 0.16;
      g.add(mesh(new THREE.BoxGeometry(alongX ? 0.09 : T, 0.08, alongX ? T : 0.09), stone, alongX ? x + o : x, H + 0.08, alongX ? z : z + o));
    }
    colliders.push({ type: "box", x, z, hx: (alongX ? len : T) / 2, hz: (alongX ? T : len) / 2 });
  };
  // Back and side walls, and a front wall with an open gate in the middle
  wall(0, -D / 2, W, true);
  wall(-W / 2, 0, D, false);
  wall(W / 2, 0, D, false);
  const GATE = 0.42;
  const seg = (W - GATE) / 2;
  wall(-(GATE + seg) / 2, D / 2, seg, true);
  wall((GATE + seg) / 2, D / 2, seg, true);
  // Gatehouse arch over the opening, with a raised portcullis
  g.add(mesh(new THREE.BoxGeometry(GATE + 0.2, 0.22, T + 0.06), stoneDark, 0, H + 0.04, D / 2));
  for (let i = 0; i < 4; i++) g.add(mesh(new THREE.BoxGeometry(0.015, 0.14, 0.015), toon("#3a3a46"), -0.15 + i * 0.1, H - 0.05, D / 2 + 0.04));

  // Round corner towers with snowy caps
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = (sx * W) / 2;
    const z = (sz * D) / 2;
    g.add(mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.95 + FOUND, 14), stone, x, (0.95 - FOUND) / 2, z));
    g.add(mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.08, 14), stoneDark, x, 0.97, z));
    g.add(mesh(new THREE.ConeGeometry(0.27, 0.32, 14), snow, x, 1.17, z));
    colliders.push({ type: "circle", x, z, r: 0.26 });
  }

  // Great keep at the back of the courtyard, with a steep snowy roof
  g.add(mesh(new THREE.BoxGeometry(1.0, 1.1 + FOUND, 0.6), stone, 0, (1.1 - FOUND) / 2, -0.45));
  const roof = mesh(new THREE.CylinderGeometry(0.01, 0.62, 0.42, 4), snow, 0, 1.31, -0.45);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.1, 1, 0.7);
  g.add(roof);
  for (let i = 0; i < 3; i++) {
    g.add(mesh(new THREE.BoxGeometry(0.1, 0.16, 0.01), basic("#ffd27a"), -0.3 + i * 0.3, 0.75, -0.145));
  }
  g.add(mesh(new THREE.BoxGeometry(0.22, 0.32, 0.02), wood, 0, 0.16, -0.14));
  // A tall square tower beside the keep
  g.add(mesh(new THREE.BoxGeometry(0.34, 1.6 + FOUND, 0.34), stoneDark, 0.68, (1.6 - FOUND) / 2, -0.55));
  put(g, mesh(new THREE.ConeGeometry(0.3, 0.4, 4), snow, 0.68, 1.8, -0.55)).rotation.y = Math.PI / 4;
  // Grey-and-white banners on the walls
  for (const x of [-0.75, 0.75]) {
    g.add(mesh(new THREE.BoxGeometry(0.16, 0.28, 0.01), toon("#d9dbe6"), x, H - 0.12, D / 2 + 0.08));
    g.add(mesh(new THREE.BoxGeometry(0.16, 0.06, 0.012), toon("#5d6078"), x, H - 0.05, D / 2 + 0.085));
  }
  // Snowy pines around the walls
  for (const [x, z] of [[-1.9, 1.3], [-2.1, -0.4], [1.95, 1.2], [2.1, -0.6], [-1.0, -1.7], [1.2, -1.75], [-1.7, -1.4]]) {
    const p = snowyPine(rng);
    p.position.set(x, 0, z);
    g.add(p);
    colliders.push({ type: "circle", x, z, r: 0.12 });
  }

  // The planet is small, so the ground falls away noticeably across the
  // castle: drop each piece to the ground height under it.
  for (const child of g.children) {
    const r2 = child.position.x ** 2 + child.position.z ** 2;
    child.position.y -= planetRadius - Math.sqrt(planetRadius ** 2 - r2);
  }

  return { group: g, colliders, reserve: 2.7 };
}

// ---------------------------------------------------------------------------
// Garden robots (original): a round gardener on one wheel and a little drone
// ---------------------------------------------------------------------------

export function makeGardenBots(rng) {
  const g = new THREE.Group();
  // Garden bed with flowers
  g.add(mesh(new THREE.BoxGeometry(1.0, 0.08, 0.6), toon("#8a6a5a"), 0, 0.04, -0.15));
  g.add(mesh(new THREE.BoxGeometry(0.94, 0.03, 0.54), toon("#5b4636"), 0, 0.085, -0.15));
  const petals = ["#ff8fb8", "#ffe07a", "#9fdcff", "#c9a0ff", "#ff9f5a"];
  for (let i = 0; i < 14; i++) {
    const x = -0.4 + (i % 7) * 0.13 + (rng() - 0.5) * 0.04;
    const z = -0.3 + Math.floor(i / 7) * 0.26 + (rng() - 0.5) * 0.04;
    g.add(tube(v(x, 0.09, z), v(x, 0.2, z), 0.006, 0.006, toon("#4f9a5a"), 4));
    g.add(mesh(new THREE.SphereGeometry(0.035, 8, 6), toon(petals[i % petals.length]), x, 0.22, z));
  }

  // "Pip": mint-green gardener balanced on a single ball wheel
  const pip = new THREE.Group();
  const mint = toon("#7fe0c0");
  const cream = toon("#fff6e6");
  pip.add(mesh(new THREE.SphereGeometry(0.09, 14, 10), toon("#3d3b4a"), 0, 0.09, 0));
  const torso = new THREE.Group();
  torso.position.y = 0.17;
  put(torso, mesh(new THREE.SphereGeometry(0.17, 18, 14), mint, 0, 0.15, 0)).scale.set(1, 0.95, 0.9);
  torso.add(mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 18), cream, 0, 0.1, 0));
  // Wide face screen with two smiling eyes
  torso.add(mesh(new THREE.SphereGeometry(0.13, 16, 10, -0.9, 1.8, 0.9, 0.9), basic("#203040"), 0, 0.17, 0.035));
  for (const sx of [-1, 1]) {
    const eye = mesh(new THREE.TorusGeometry(0.022, 0.007, 6, 10, Math.PI), basic("#7fffd0"), sx * 0.045, 0.2, 0.158);
    torso.add(eye);
  }
  // Leaf antenna
  torso.add(tube(v(0, 0.31, 0), v(0.03, 0.42, 0), 0.006, 0.006, toon("#4f9a5a"), 4));
  const leaf = mesh(new THREE.SphereGeometry(0.04, 8, 6), toon("#6fcf7a"), 0.05, 0.44, 0);
  leaf.scale.set(1.5, 0.5, 0.8);
  torso.add(leaf);
  // Arm holding a watering can over the bed
  const arm = new THREE.Group();
  arm.position.set(0.16, 0.17, 0);
  arm.add(tube(v(0, 0, 0), v(0.12, 0.02, -0.12), 0.015, 0.015, cream, 6));
  const can = new THREE.Group();
  can.position.set(0.14, 0.02, -0.15);
  can.add(mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.08, 12), toon("#ff9f5a"), 0, 0, 0));
  can.add(tube(v(0, 0, -0.04), v(0, 0.04, -0.13), 0.01, 0.007, toon("#ff9f5a"), 6));
  arm.add(can);
  torso.add(arm);
  pip.add(torso);
  pip.position.set(0.15, 0, 0.32);
  pip.rotation.y = Math.PI * 0.85;
  g.add(pip);

  // Water drops falling from the spout
  const drops = [];
  for (let i = 0; i < 4; i++) {
    const d = mesh(new THREE.SphereGeometry(0.012, 6, 5), basic("#9fdcff"));
    g.add(d);
    drops.push(d);
  }

  // "Zumi": a small orange drone with a ring rotor, looping over the garden
  const zumi = new THREE.Group();
  put(zumi, mesh(new THREE.SphereGeometry(0.08, 14, 10), toon("#ff9f5a"))).scale.set(1, 0.8, 1);
  put(zumi, mesh(new THREE.TorusGeometry(0.11, 0.012, 6, 20), toon("#fff6e6"), 0, 0.02, 0)).rotation.x = Math.PI / 2;
  const light = mesh(new THREE.SphereGeometry(0.018, 8, 6), basic("#7fffd0"), 0, 0.0, 0.075);
  zumi.add(light);
  g.add(zumi);

  const spout = new THREE.Vector3();
  return {
    group: g,
    colliders: [
      { type: "box", x: 0, z: -0.15, hx: 0.52, hz: 0.32 },
      { type: "circle", x: 0.15, z: 0.32, r: 0.17 },
    ],
    reserve: 1.0,
    update(t) {
      torso.rotation.z = Math.sin(t * 1.6) * 0.06;
      torso.position.y = 0.17 + Math.abs(Math.sin(t * 3.2)) * 0.01;
      can.rotation.x = 0.5 + Math.sin(t * 1.6) * 0.15;
      // Drops fall from the spout to the bed
      pip.updateMatrixWorld();
      spout.set(0, 0.04, -0.13);
      can.localToWorld(spout);
      g.worldToLocal(spout);
      drops.forEach((d, i) => {
        const f = (t * 1.5 + i / drops.length) % 1;
        d.position.set(spout.x, spout.y - f * (spout.y - 0.1), spout.z);
      });
      const a = t * 0.8;
      zumi.position.set(Math.cos(a) * 0.55, 0.65 + Math.sin(t * 2) * 0.06, -0.15 + Math.sin(a) * 0.4);
      zumi.rotation.y = -a;
      light.visible = Math.sin(t * 5) > 0;
    },
  };
}

// ---------------------------------------------------------------------------
// Sky: a black hole with a glowing disk and a spacecraft frozen at its edge
// ---------------------------------------------------------------------------

function ringSpriteMaterial(stops) {
  if (!hasDOM) return new THREE.SpriteMaterial({ color: "#ffb36b", transparent: true, opacity: 0 });
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d");
  const grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
}

function makeFrozenCraft() {
  // An original little two-seat explorer, tinted deep red: from far away its
  // light is stretched (redshifted) and it seems to hang motionless.
  const s = new THREE.Group();
  const hull = new THREE.MeshBasicMaterial({ color: "#7a3a3a" });
  const trim = new THREE.MeshBasicMaterial({ color: "#a85a4a" });
  const glow = new THREE.MeshBasicMaterial({ color: "#ff7a4a" });
  const body = mesh(new THREE.CapsuleGeometry(0.16, 0.5, 4, 10), hull);
  body.rotation.z = Math.PI / 2;
  s.add(body);
  s.add(mesh(new THREE.BoxGeometry(0.22, 0.05, 0.12), new THREE.MeshBasicMaterial({ color: "#3a1a22" }), 0.22, 0.08, 0));
  for (const sz of [-1, 1]) {
    const wing = mesh(new THREE.BoxGeometry(0.34, 0.03, 0.28), trim, -0.05, -0.02, sz * 0.26);
    wing.rotation.y = sz * 0.25;
    s.add(wing);
    put(s, mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.2, 10), hull, -0.3, -0.02, sz * 0.36)).rotation.z = Math.PI / 2;
    put(s, mesh(new THREE.CircleGeometry(0.05, 10), glow, -0.405, -0.02, sz * 0.36)).rotation.y = -Math.PI / 2;
  }
  return s;
}

export function makeBlackHole() {
  const g = new THREE.Group();
  const HORIZON = 2.4;

  // Accretion disk: hot white near the hole, through gold and orange to a
  // faint red edge. Streaks make its spin readable.
  const inner = HORIZON * 1.25;
  const outer = HORIZON * 3.3;
  const diskGeo = new THREE.RingGeometry(inner, outer, 180, 14);
  const pos = diskGeo.attributes.position;
  const cols = new Float32Array(pos.count * 4);
  const hot = new THREE.Color("#fff6e0");
  const mid = new THREE.Color("#ffb347");
  const cool = new THREE.Color("#c2412b");
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const u = (Math.hypot(x, y) - inner) / (outer - inner);
    const a = Math.atan2(y, x);
    c.copy(hot).lerp(mid, Math.min(1, u * 2)).lerp(cool, Math.max(0, u * 2 - 1));
    const streak = 0.75 + 0.25 * Math.sin(a * 9 + u * 14) * Math.sin(a * 4 - u * 7);
    cols.set([c.r * streak, c.g * streak, c.b * streak, (1 - u) ** 1.3], i * 4);
  }
  diskGeo.setAttribute("color", new THREE.BufferAttribute(cols, 4));
  const disk = new THREE.Mesh(
    diskGeo,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  disk.rotation.x = -Math.PI / 2;
  const diskTilt = new THREE.Group();
  diskTilt.add(disk);
  g.add(diskTilt);

  // Light from the far side of the disk bent up over and under the hole
  // (gravitational lensing), drawn as a halo that always faces the viewer.
  const halo = new THREE.Sprite(
    ringSpriteMaterial([
      [0.0, "rgba(0,0,0,0)"],
      [0.33, "rgba(0,0,0,0)"],
      [0.37, "rgba(255,246,224,0.95)"],
      [0.43, "rgba(255,179,71,0.75)"],
      [0.6, "rgba(194,65,43,0.25)"],
      [1.0, "rgba(0,0,0,0)"],
    ])
  );
  halo.scale.setScalar(HORIZON * 6.4);
  g.add(halo);

  // The event horizon itself: pure black.
  g.add(mesh(new THREE.SphereGeometry(HORIZON, 40, 30), basic("#000000")));

  // A spacecraft caught right at the edge. It is never animated: to anyone
  // watching from outside, time there has all but stopped.
  const craft = makeFrozenCraft();
  craft.scale.setScalar(1.6);
  g.add(craft);

  return {
    group: g,
    /** Put the frozen craft on the side facing `viewDir` (from the hole). */
    aimCraft(viewDir) {
      const side = new THREE.Vector3(0, 1, 0).cross(viewDir).normalize();
      // Turn the disk nearly edge-on to the viewer, so its near side is a thin
      // bright band across the hole and its far side bends up into the halo.
      const n = new THREE.Vector3(0, 1, 0).addScaledVector(viewDir, -viewDir.y).normalize();
      n.applyAxisAngle(side, 0.12);
      diskTilt.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
      craft.position.copy(viewDir).multiplyScalar(HORIZON * 0.9).addScaledVector(side, HORIZON * 1.05);
      craft.position.y += HORIZON * 0.35;
      craft.lookAt(craft.position.clone().add(side.clone().negate()));
      craft.rotateY(-Math.PI / 2);
      craft.rotateZ(0.35);
    },
    update(t) {
      disk.rotation.z = -t * 0.25; // the disk swirls; the craft does not
      halo.material.rotation = t * 0.05;
    },
  };
}

// ---------------------------------------------------------------------------
// Orbit: an original long-haul ship with spinning crew pods and a trail of
// red-glowing fuel dust
// ---------------------------------------------------------------------------

export function makeOrbitalShip() {
  const g = new THREE.Group();
  const white = toon("#eef0f8");
  const grey = toon("#9aa0b8");
  const gold = toon("#e8c06a");
  // Spine along +Z (forward)
  put(g, mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.6, 12), grey, 0, 0, 0)).rotation.x = Math.PI / 2;
  // Command module at the front
  put(g, mesh(new THREE.SphereGeometry(0.22, 16, 12), white, 0, 0, 0.85)).scale.set(1, 1, 1.4);
  g.add(mesh(new THREE.BoxGeometry(0.2, 0.05, 0.02), basic("#4f7dff"), 0, 0.08, 1.15));
  // Fuel tanks wrapped in gold foil
  for (const z of [-0.15, 0.15]) {
    put(g, mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.26, 16), gold, 0, 0, z)).rotation.x = Math.PI / 2;
  }
  // Engine bell with a red glow
  put(g, mesh(new THREE.CylinderGeometry(0.12, 0.24, 0.3, 16), grey, 0, 0, -0.9)).rotation.x = Math.PI / 2;
  const flame = mesh(new THREE.ConeGeometry(0.2, 0.7, 14), new THREE.MeshBasicMaterial({ color: "#ff4a3a", transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0, -1.38);
  flame.rotation.x = -Math.PI / 2;
  g.add(flame);
  // Spinning crew pods on long arms (artificial gravity)
  const spin = new THREE.Group();
  spin.position.z = 0.45;
  for (const sy of [-1, 1]) {
    spin.add(tube(v(0, 0, 0), v(0, sy * 0.7, 0), 0.025, 0.025, grey, 6));
    put(spin, mesh(new THREE.CapsuleGeometry(0.1, 0.18, 4, 10), white, 0, sy * 0.78, 0)).rotation.x = Math.PI / 2;
  }
  g.add(spin);

  // Trail of red-glowing dust behind the engine
  const N = 160;
  const pts = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const back = 1.5 + Math.random() * 4.5;
    const spread = 0.05 + (back - 1.5) * 0.08;
    pts[i * 3] = (Math.random() - 0.5) * spread;
    pts[i * 3 + 1] = (Math.random() - 0.5) * spread;
    pts[i * 3 + 2] = -back;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(pts, 3));
  const dust = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({ color: "#ff5a3a", size: 0.09, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  g.add(dust);

  return {
    group: g,
    update(t) {
      spin.rotation.z = t * 1.2;
      flame.scale.set(1, 1 + Math.sin(t * 20) * 0.08, 1);
    },
  };
}

// ---------------------------------------------------------------------------
// Tokyo: a round time machine crashed into the roof of an Akihabara
// electronics building, and a rewired microwave-and-flip-phone gadget
// sparking on a table out front
// ---------------------------------------------------------------------------

export function makeTimeMachine() {
  const g = new THREE.Group();
  const concrete = toon("#b8b6c8");
  const concreteDark = toon("#8f8da3");
  const glass = basic("#3a4a7a");
  const lit = basic("#ffe9a8");

  // Electronics building: three storeys, facing the road (+Z)
  const BW = 1.1, BD = 0.8, BH = 1.35;
  g.add(mesh(new THREE.BoxGeometry(BW, BH, BD), concrete, 0, BH / 2, -0.25));
  g.add(mesh(new THREE.BoxGeometry(BW + 0.04, 0.05, BD + 0.04), concreteDark, 0, BH + 0.02, -0.25));
  // Window bands, a few lit
  for (let f = 0; f < 3; f++) {
    for (let i = 0; i < 4; i++) {
      const on = (f * 4 + i) % 3 === 0;
      g.add(mesh(new THREE.BoxGeometry(0.2, 0.18, 0.01), on ? lit : glass, -0.39 + i * 0.26, 0.3 + f * 0.36, 0.156));
    }
  }
  // Shopfront at street level, and bright vertical shop signs on the corners
  g.add(mesh(new THREE.BoxGeometry(0.9, 0.16, 0.01), basic("#ffd04f"), 0, 0.09, 0.157));
  const signColors = [["#e8344e", "#ffffff"], ["#2f6fe0", "#ffffff"], ["#ffd04f", "#2a2140"]];
  signColors.forEach(([bg], i) => {
    const sx = i === 1 ? 1 : -1;
    g.add(mesh(new THREE.BoxGeometry(0.1, 0.38, 0.05), basic(bg), sx * 0.6, 0.45 + i * 0.32, 0.12));
  });
  // Name board across the top
  const board = mesh(new THREE.PlaneGeometry(0.95, 0.2), labelMaterial("ラジオ会館", { bg: "#1b1b2e", fg: "#ffd04f", w: 512, h: 108 }), 0, BH - 0.12, 0.158);
  g.add(board);

  // The time machine: a dented silver sphere half buried in the roof,
  // tilted from the crash, with a ring of panels and an open hatch
  const pod = new THREE.Group();
  pod.position.set(-0.12, BH + 0.18, -0.3);
  pod.rotation.set(0.35, 0.4, -0.5);
  const silver = toon("#d6d9e6");
  pod.add(mesh(new THREE.SphereGeometry(0.42, 24, 18), silver));
  put(pod, mesh(new THREE.TorusGeometry(0.42, 0.035, 8, 32), toon("#8f93a8"))).rotation.x = Math.PI / 2;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const port = mesh(new THREE.CircleGeometry(0.045, 12), basic("#2a3048"), Math.cos(a) * 0.41, 0.12, Math.sin(a) * 0.41);
    port.lookAt(Math.cos(a) * 2, 0.12 * 4, Math.sin(a) * 2);
    pod.add(port);
  }
  const hatch = mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.03, 18), toon("#8f93a8"), 0, 0.44, 0.1);
  hatch.rotation.x = -0.9;
  pod.add(hatch);
  put(pod, mesh(new THREE.CircleGeometry(0.12, 18), basic("#0f1222"), 0, 0.415, 0.02)).rotation.x = -Math.PI / 2;
  g.add(pod);
  // Rubble where it hit the roof
  for (const [x, z, s] of [[0.28, -0.05, 0.07], [-0.42, 0.0, 0.06], [0.2, -0.55, 0.08], [-0.35, -0.5, 0.05]]) {
    g.add(mesh(new THREE.DodecahedronGeometry(s), concreteDark, x, BH + 0.06, z));
  }
  // Smoke puffs drifting up from the crash
  const smokeMat = new THREE.MeshBasicMaterial({ color: "#d8d6e6", transparent: true, opacity: 0.6, depthWrite: false });
  const smoke = [];
  for (let i = 0; i < 5; i++) {
    const p = mesh(new THREE.SphereGeometry(0.1, 10, 8), smokeMat.clone());
    g.add(p);
    smoke.push(p);
  }

  // Out front: a folding table with a microwave wired to a flip phone
  const table = new THREE.Group();
  table.position.set(0.42, 0, 0.42);
  table.rotation.y = -0.35;
  table.add(mesh(new THREE.BoxGeometry(0.42, 0.02, 0.26), toon("#e6e2f0"), 0, 0.26, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    table.add(tube(v(sx * 0.18, 0, sz * 0.1), v(sx * 0.18, 0.25, sz * 0.1), 0.008, 0.008, toon("#5a5a6e"), 5));
  }
  const micro = new THREE.Group();
  micro.position.set(-0.05, 0.27, 0);
  micro.add(mesh(new THREE.BoxGeometry(0.24, 0.14, 0.16), toon("#f2f0f6"), 0, 0.07, 0));
  const window_ = mesh(new THREE.PlaneGeometry(0.13, 0.09), new THREE.MeshBasicMaterial({ color: "#ffd27a" }), -0.03, 0.075, 0.081);
  micro.add(window_);
  micro.add(mesh(new THREE.BoxGeometry(0.05, 0.1, 0.005), basic("#2a2140"), 0.08, 0.075, 0.082));
  table.add(micro);
  // Flip phone, open, lying beside it, with a cable into the microwave
  const phone = new THREE.Group();
  phone.position.set(0.14, 0.275, 0.03);
  phone.rotation.y = 0.4;
  phone.add(mesh(new THREE.BoxGeometry(0.04, 0.008, 0.07), toon("#c9a0ff"), 0, 0, 0.035));
  const lid = mesh(new THREE.BoxGeometry(0.04, 0.008, 0.07), toon("#c9a0ff"), 0, 0.03, -0.022);
  lid.rotation.x = 1.0;
  phone.add(lid);
  table.add(phone);
  table.add(tube(v(0.07, 0.3, 0.02), v(0.13, 0.28, 0.03), 0.004, 0.004, basic("#2a2140"), 4));
  // Lightning sparks that crackle around the gadget now and then
  const sparkMat = new THREE.MeshBasicMaterial({ color: "#b8f0ff", transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const sparks = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const pts = [];
    let p = v(Math.cos(a) * 0.08, 0.07, Math.sin(a) * 0.06);
    for (let k = 0; k < 4; k++) {
      pts.push(p.clone());
      p = p.clone().add(v(Math.cos(a) * 0.05 + (Math.sin(i * 7 + k * 3) * 0.03), 0.03 + Math.cos(i * 5 + k) * 0.02, Math.sin(a) * 0.04));
    }
    for (let k = 0; k < pts.length - 1; k++) sparks.add(tube(pts[k], pts[k + 1], 0.005, 0.005, sparkMat, 4));
  }
  micro.add(sparks);
  // A ripple that rings out when the gadget fires
  const ripple = mesh(new THREE.TorusGeometry(0.2, 0.012, 6, 32), new THREE.MeshBasicMaterial({ color: "#7fffd0", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0.07, 0);
  ripple.rotation.x = Math.PI / 2;
  micro.add(ripple);
  g.add(table);

  return {
    group: g,
    colliders: [
      { type: "box", x: 0, z: -0.25, hx: BW / 2 + 0.02, hz: BD / 2 + 0.02 },
      { type: "circle", x: 0.42, z: 0.42, r: 0.2 },
    ],
    reserve: 1.1,
    update(t) {
      smoke.forEach((p, i) => {
        const f = (t * 0.25 + i / smoke.length) % 1;
        p.position.set(-0.12 + Math.sin(t * 0.7 + i) * 0.08 + f * 0.25, BH + 0.5 + f * 1.1, -0.3);
        p.scale.setScalar(0.6 + f * 1.6);
        p.material.opacity = 0.55 * (1 - f);
      });
      // Every 6 s the gadget fires: a second of crackling sparks, a glow and a ripple
      const c = t % 6;
      const firing = c > 4.8;
      sparks.visible = firing && Math.sin(t * 60) > -0.2;
      sparks.rotation.y = t * 9;
      window_.material.color.set(firing ? "#d6fff4" : "#ffd27a");
      const r = firing ? (c - 4.8) / 1.2 : 0;
      ripple.scale.setScalar(0.5 + r * 3);
      ripple.material.opacity = firing ? 0.8 * (1 - r) : 0;
    },
  };
}
