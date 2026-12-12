import * as THREE from "three";
import { makeToon } from "./toon.js";

// Landmark models for the themed areas along the road. Everything is built in
// world units with the origin on the ground, local +Y up and local +Z facing
// the road. Each builder returns:
//   { group, colliders: [{ type: "circle", x, z, r } | { type: "box", x, z, hx, hz }],
//     reserve: radius kept clear of houses/trees, update?: (time) => void }

const mats = new Map();
/** Shared toon material per color. */
function toon(color) {
  if (!mats.has(color)) mats.set(color, makeToon(color));
  return mats.get(color);
}
function basic(color) {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(color) });
}

function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

/** Tapered tube between two points. */
function tube(from, to, r1, r2, mat, seg = 8) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, dir.length(), seg), mat);
  m.position.copy(from).add(to).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}
const v = (x, y, z = 0) => new THREE.Vector3(x, y, z);

/** Square frustum / pyramid (4-sided cylinder turned so its sides face the axes). */
function squareFrustum(top, bottom, h, mat) {
  const g = new THREE.CylinderGeometry(top * Math.SQRT1_2, bottom * Math.SQRT1_2, h, 4, 1);
  g.rotateY(Math.PI / 4);
  return new THREE.Mesh(g, mat);
}

/** Hip roof: a square pyramid stretched to w x d. */
function hipRoof(w, d, h, mat) {
  const m = squareFrustum(0, 1, h, mat);
  m.scale.set(w, 1, d);
  return m;
}

// ---------------------------------------------------------------------------
// Signs
// ---------------------------------------------------------------------------

/** Road-side area sign. Text is drawn on a canvas (skipped outside a browser). */
export function makeSign(title, subtitle, bg = "#1f7a4d") {
  const g = new THREE.Group();
  const post = toon("#c9c2ff");
  // Posts stop at the bottom edge of the board (and sit just behind it).
  g.add(tube(v(-0.24, -0.1, -0.03), v(-0.24, 0.48, -0.03), 0.022, 0.022, post));
  g.add(tube(v(0.24, -0.1, -0.03), v(0.24, 0.48, -0.03), 0.022, 0.022, post));

  let faceMat = basic(bg);
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 220;
    const ctx = c.getContext("2d");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 220);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, 484, 192);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // Shrink long names so they fit inside the white border.
    let size = 76;
    do {
      ctx.font = `bold ${size}px 'Fredoka', 'Baloo 2', sans-serif`;
      size -= 2;
    } while (ctx.measureText(title).width > 440 && size > 30);
    ctx.fillText(title, 256, subtitle ? 90 : 110);
    if (subtitle) {
      ctx.font = "600 40px 'Fredoka', 'Baloo 2', sans-serif";
      ctx.fillText(subtitle, 256, 160);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    faceMat = new THREE.MeshBasicMaterial({ map: tex });
  }
  const board = mesh(new THREE.BoxGeometry(0.66, 0.29, 0.02), [
    basic(bg), basic(bg), basic(bg), basic(bg), faceMat, basic("#e8e6f5"),
  ], 0, 0.62, 0);
  g.add(board);
  return { group: g, colliders: [{ type: "box", x: 0, z: 0, hx: 0.3, hz: 0.05 }], reserve: 0.45 };
}

// ---------------------------------------------------------------------------
// 1. Kuningan, Jawa Barat — horse statue on a pedestal in a little plaza
// ---------------------------------------------------------------------------

function makeHorse(mat, dark) {
  // Side-on to the road (body along local X), front leg raised mid-prance.
  const h = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.2, 6, 12), mat);
  body.rotation.z = Math.PI / 2;
  body.position.set(0, 0.34, 0);
  h.add(body);
  h.add(mesh(new THREE.SphereGeometry(0.088, 12, 10), mat, 0.12, 0.35, 0));
  h.add(mesh(new THREE.SphereGeometry(0.09, 12, 10), mat, -0.12, 0.36, 0));
  // Neck + head
  h.add(tube(v(0.14, 0.38), v(0.25, 0.57), 0.065, 0.045, mat, 10));
  const head = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.1, 4, 10), mat);
  head.position.set(0.3, 0.53, 0);
  head.rotation.z = 0.95;
  h.add(head);
  for (const z of [-0.022, 0.022]) {
    const ear = mesh(new THREE.ConeGeometry(0.014, 0.05, 6), mat, 0.245, 0.63, z);
    ear.rotation.z = -0.3;
    h.add(ear);
  }
  // Mane along the neck
  const mane = tube(v(0.12, 0.43), v(0.235, 0.61), 0.02, 0.016, dark, 6);
  mane.position.x -= 0.025;
  h.add(mane);
  // Legs (front-left raised and bent)
  const legs = [
    [v(0.13, 0.28, 0.045), v(0.21, 0.22, 0.045), v(0.2, 0.13, 0.045)],
    [v(0.13, 0.28, -0.045), v(0.13, 0.14, -0.045), v(0.13, 0.0, -0.045)],
    [v(-0.13, 0.28, 0.045), v(-0.14, 0.14, 0.045), v(-0.13, 0.0, 0.045)],
    [v(-0.13, 0.28, -0.045), v(-0.12, 0.14, -0.045), v(-0.13, 0.0, -0.045)],
  ];
  for (const [a, b, c] of legs) {
    h.add(tube(a, b, 0.03, 0.022, mat));
    h.add(tube(b, c, 0.02, 0.017, mat));
    h.add(mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.03, 8), dark, c.x, c.y + 0.012, c.z));
  }
  // Tail
  h.add(tube(v(-0.2, 0.39), v(-0.29, 0.17), 0.028, 0.014, dark));
  return h;
}

export function makeKuningan() {
  const g = new THREE.Group();
  const stone = toon("#ece6f6");
  // Grey stone statue
  const bronze = toon("#a7aabb");
  const bronzeDark = toon("#7f8296");

  // Round plaza with a ring of flowers.
  g.add(mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.2, 32), toon("#b9b3dc"), 0, -0.07, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 32), toon("#8fd6a4"), 0, 0.04, 0));
  const flowerCols = ["#ff8fb8", "#ffe07a", "#ffffff", "#ff9f5a"];
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    g.add(mesh(new THREE.SphereGeometry(0.035, 8, 6), toon(flowerCols[i % 4]),
      Math.cos(a) * 0.45, 0.09, Math.sin(a) * 0.45));
  }
  // Stepped white pedestal
  g.add(mesh(new THREE.BoxGeometry(0.5, 0.08, 0.32), stone, 0, 0.11, 0));
  g.add(mesh(new THREE.BoxGeometry(0.4, 0.34, 0.24), stone, 0, 0.32, 0));
  g.add(mesh(new THREE.BoxGeometry(0.46, 0.05, 0.3), stone, 0, 0.51, 0));
  g.add(mesh(new THREE.BoxGeometry(0.2, 0.08, 0.01), toon("#8d90a4"), 0, 0.33, 0.125)); // plaque

  const horse = makeHorse(bronze, bronzeDark);
  horse.scale.setScalar(1.45);
  horse.position.y = 0.535;
  g.add(horse);

  return {
    group: g,
    colliders: [{ type: "circle", x: 0, z: 0, r: 0.6 }],
    reserve: 0.75,
  };
}

/** SMAN 2 Kuningan: two-storey school building, gate with name, flagpole. */
export function makeSchool() {
  const g = new THREE.Group();
  const wall = toon("#f3ead2");
  const trim = toon("#5fae7a");
  const roof = toon("#e0703c");
  const win = basic("#6f8fc8");
  const W = 2.0;
  const D = 0.5;

  // Schoolyard (lapangan upacara)
  g.add(mesh(new THREE.BoxGeometry(W + 0.2, 0.3, 1.25), toon("#cfc8e6"), 0, -0.14, 0.32));

  // Building: two floors with an open corridor (columns) along the front
  g.add(mesh(new THREE.BoxGeometry(W, 0.62, D), wall, 0, 0.31, -0.2));
  g.add(mesh(new THREE.BoxGeometry(W + 0.04, 0.04, D + 0.18), trim, 0, 0.31, -0.13)); // floor slab
  g.add(mesh(new THREE.BoxGeometry(W + 0.02, 0.05, 0.02), trim, 0, 0.42, 0.13)); // balcony rail
  for (let i = 0; i <= 10; i++) {
    const x = -W / 2 + (i / 10) * W;
    g.add(mesh(new THREE.BoxGeometry(0.03, 0.6, 0.03), wall, x, 0.3, 0.12));
  }
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 9; i++) {
      const x = -W / 2 + 0.16 + i * 0.21;
      g.add(mesh(new THREE.BoxGeometry(0.11, 0.11, 0.01), win, x, 0.16 + row * 0.3, 0.052));
      if (i % 3 === 1) g.add(mesh(new THREE.BoxGeometry(0.07, 0.16, 0.01), toon("#8a6a5a"), x + 0.1, 0.1 + row * 0.3, 0.052));
    }
  }
  const r = hipRoof(W + 0.2, D + 0.34, 0.24, roof);
  r.position.set(0, 0.74, -0.15);
  g.add(r);
  g.add(mesh(new THREE.BoxGeometry(W + 0.2, 0.04, D + 0.34), roof, 0, 0.63, -0.15));

  // Front gate
  const gateZ = 0.92;
  for (const sx of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(0.08, 0.48, 0.08), wall, sx * 0.34, 0.22, gateZ));
    g.add(mesh(new THREE.BoxGeometry(0.5, 0.14, 0.04), wall, sx * 0.62, 0.05, gateZ));
  }
  g.add(mesh(new THREE.BoxGeometry(0.78, 0.11, 0.05), toon("#2f7a4f"), 0, 0.48, gateZ));

  // Flagpole with the Indonesian flag in the yard
  g.add(tube(v(-0.55, 0.0, 0.45), v(-0.55, 0.95, 0.45), 0.013, 0.01, toon("#ffffff")));
  g.add(mesh(new THREE.BoxGeometry(0.24, 0.075, 0.01), toon("#e23b3b"), -0.43, 0.9, 0.45));
  g.add(mesh(new THREE.BoxGeometry(0.24, 0.075, 0.01), toon("#ffffff"), -0.43, 0.825, 0.45));
  g.add(mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.05, 12), toon("#b9b3dc"), -0.55, 0.0, 0.45));

  // Students shooting a short film in the schoolyard
  const film = makeFilmShoot();
  film.group.position.set(0.62, 0, 0.36);
  g.add(film.group);

  return {
    group: g,
    colliders: [
      { type: "box", x: 0, z: -0.15, hx: W / 2 + 0.05, hz: D / 2 + 0.12 },
      { type: "box", x: -0.62, z: gateZ, hx: 0.3, hz: 0.04 },
      { type: "box", x: 0.62, z: gateZ, hx: 0.3, hz: 0.04 },
      { type: "circle", x: -0.34, z: gateZ, r: 0.05 },
      { type: "circle", x: 0.34, z: gateZ, r: 0.05 },
      { type: "circle", x: -0.55, z: 0.45, r: 0.04 },
      { type: "box", x: 0.62, z: 0.48, hx: 0.3, hz: 0.24 }, // the film crew
    ],
    reserve: 1.4,
    update: film.update,
  };
}

// ---------------------------------------------------------------------------
// 2. Tokyo — Skytree, a thunder-gate lantern gate over the road, sakura, lanterns
// ---------------------------------------------------------------------------

export function makeSkytree() {
  const g = new THREE.Group();
  const white = toon("#eef3ff");
  const lattice = new THREE.MeshBasicMaterial({ color: "#8ea6dc", wireframe: true });
  const glass = basic("#7fd0ff");

  const parts = [
    // [radiusTop, radiusBottom, height, y, radialSegments]
    [0.15, 0.36, 1.3, 0.55, 3],
    [0.12, 0.15, 1.0, 1.7, 12],
    [0.085, 0.11, 0.8, 2.75, 12],
  ];
  for (const [rt, rb, h, y, seg] of parts) {
    const geo = new THREE.CylinderGeometry(rt, rb, h, seg, 10, true);
    g.add(mesh(geo, white, 0, y, 0));
    const lat = mesh(geo, lattice, 0, y, 0);
    lat.scale.set(1.04, 1, 1.04);
    g.add(lat);
  }
  // Foot that sinks into the ground
  g.add(mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.3, 3), white, 0, -0.1, 0));
  // Tembo deck
  g.add(mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.1, 20), white, 0, 2.28, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.1, 20), glass, 0, 2.38, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.2, 0.245, 0.08, 20), white, 0, 2.47, 0));
  // Galleria
  g.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 20), glass, 0, 3.17, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.05, 20), white, 0, 3.23, 0));
  // Antenna + blinking tip
  g.add(mesh(new THREE.CylinderGeometry(0.025, 0.06, 0.65, 8), white, 0, 3.58, 0));
  const tip = mesh(new THREE.SphereGeometry(0.04, 8, 8), basic("#ff4d6d"), 0, 3.93, 0);
  g.add(tip);

  return {
    group: g,
    colliders: [{ type: "circle", x: 0, z: 0, r: 0.36 }],
    reserve: 0.6,
    update(t) {
      tip.visible = Math.sin(t * 4) > -0.2;
    },
  };
}

/** Big red lantern gate spanning the road (place with "along" orientation). */
export function makeLanternGate(roadHalf) {
  const g = new THREE.Group();
  const red = toon("#d8323c");
  const roofMat = toon("#3a2f4a");
  const px = roadHalf + 0.12;
  for (const sx of [-1, 1]) {
    g.add(tube(v(sx * px, -0.15), v(sx * px, 1.42), 0.055, 0.055, red, 10));
    g.add(mesh(new THREE.BoxGeometry(0.16, 0.06, 0.16), toon("#2e2a3e"), sx * px, 0.0, 0));
  }
  g.add(mesh(new THREE.BoxGeometry(px * 2 + 0.2, 0.1, 0.14), red, 0, 1.32, 0));
  g.add(mesh(new THREE.BoxGeometry(px * 2 + 0.4, 0.05, 0.34), roofMat, 0, 1.44, 0));
  const roof = hipRoof(px * 2 + 0.2, 0.28, 0.16, roofMat);
  roof.position.y = 1.54;
  g.add(roof);
  // The giant red paper lantern, high enough to ride under.
  const lantern = mesh(new THREE.SphereGeometry(0.17, 18, 14), red, 0, 1.06, 0);
  lantern.scale.set(1, 1.15, 1);
  g.add(lantern);
  const band = toon("#2e2a3e");
  g.add(mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 16), band, 0, 1.27, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 16), band, 0, 0.86, 0));
  g.add(mesh(new THREE.BoxGeometry(0.06, 0.12, 0.01), toon("#ffffff"), 0, 1.06, 0.17));
  return {
    group: g,
    colliders: [
      { type: "circle", x: -px, z: 0, r: 0.07 },
      { type: "circle", x: px, z: 0, r: 0.07 },
    ],
    reserve: 0,
  };
}

export function makeSakura(rng) {
  const g = new THREE.Group();
  const trunk = toon("#6b4a6f");
  g.add(tube(v(0, -0.05), v(0, 0.5), 0.07, 0.05, trunk));
  g.add(tube(v(0, 0.4), v(0.16, 0.62), 0.04, 0.025, trunk));
  g.add(tube(v(0, 0.42), v(-0.14, 0.6), 0.04, 0.025, trunk));
  const pinks = ["#ffb7d5", "#ff9ec7", "#ffd1e3"];
  const blobs = [[0, 0.72, 0, 0.3], [0.2, 0.64, 0.05, 0.22], [-0.18, 0.62, -0.04, 0.22], [0.02, 0.62, 0.2, 0.2]];
  blobs.forEach(([x, y, z, r], i) => {
    g.add(mesh(new THREE.IcosahedronGeometry(r, 0), toon(pinks[i % 3]), x, y, z));
  });
  g.scale.setScalar(0.85 + rng() * 0.3);
  return { group: g, colliders: [{ type: "circle", x: 0, z: 0, r: 0.1 }], reserve: 0.35 };
}

export function makeChochinPost() {
  const g = new THREE.Group();
  g.add(tube(v(0, -0.05), v(0, 0.72), 0.022, 0.026, toon("#2e2a3e")));
  g.add(mesh(new THREE.BoxGeometry(0.2, 0.025, 0.025), toon("#2e2a3e"), 0.06, 0.72, 0));
  const lantern = mesh(new THREE.SphereGeometry(0.07, 12, 10), basic("#ff5a4f"), 0.13, 0.6, 0);
  lantern.scale.set(1, 1.3, 1);
  g.add(lantern);
  return { group: g, colliders: [{ type: "circle", x: 0, z: 0, r: 0.04 }], reserve: 0.15 };
}

// ---------------------------------------------------------------------------
// 3. Numazu — Byuo water-gate tower by the sea, Mt. Fuji, fishing boats, pines
// ---------------------------------------------------------------------------

export function makeByuo() {
  const g = new THREE.Group();
  const concrete = toon("#e4e7f4");
  const gate = toon("#8f9bc8");
  const glass = basic("#9fdcff");
  for (const sx of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(0.26, 1.6, 0.3), concrete, sx * 0.5, 0.65, 0));
  }
  // Raised gate slab — the road path runs under it.
  g.add(mesh(new THREE.BoxGeometry(0.76, 0.32, 0.1), gate, 0, 1.05, 0));
  for (let i = 0; i < 4; i++) {
    g.add(mesh(new THREE.BoxGeometry(0.74, 0.018, 0.11), toon("#6f7ab0"), 0, 0.93 + i * 0.08, 0));
  }
  // Observation deck spanning the top
  g.add(mesh(new THREE.BoxGeometry(1.36, 0.1, 0.4), concrete, 0, 1.47, 0));
  g.add(mesh(new THREE.BoxGeometry(1.3, 0.12, 0.36), glass, 0, 1.58, 0));
  g.add(mesh(new THREE.BoxGeometry(1.4, 0.04, 0.42), concrete, 0, 1.66, 0));
  return {
    group: g,
    colliders: [
      { type: "box", x: -0.5, z: 0, hx: 0.14, hz: 0.16 },
      { type: "box", x: 0.5, z: 0, hx: 0.14, hz: 0.16 },
    ],
    reserve: 0.7,
  };
}

export function makeFuji() {
  const g = new THREE.Group();
  const H = 1.5;
  const body = mesh(new THREE.ConeGeometry(1.0, H, 28, 1), toon("#6f7fe0"), 0, H / 2 - 0.2, 0);
  g.add(body);
  // Snow cap with a jagged lower edge (separate cone + a few drips)
  const capH = 0.5;
  const capR = 1.0 * (capH / H);
  g.add(mesh(new THREE.ConeGeometry(capR + 0.01, capH, 28, 1), toon("#ffffff"), 0, H - 0.2 - capH / 2 + 0.005, 0));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const drip = mesh(new THREE.ConeGeometry(0.05, 0.2, 6), toon("#ffffff"));
    const rr = capR * 0.92;
    drip.position.set(Math.cos(a) * rr, H - 0.2 - capH - 0.05, Math.sin(a) * rr);
    drip.rotation.x = Math.PI;
    // Lean the drip onto the slope
    drip.lookAt(0, H, 0);
    drip.rotateX(-Math.PI / 2 - 0.6);
    g.add(drip);
  }
  return { group: g, colliders: [{ type: "circle", x: 0, z: 0, r: 0.9 }], reserve: 1.05 };
}

export function makeFishingBoat(hullColor = "#4f7dff") {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-0.24, 0.1);
  shape.lineTo(0.28, 0.1);
  shape.lineTo(0.18, 0);
  shape.lineTo(-0.2, 0);
  shape.closePath();
  const hull = new THREE.ExtrudeGeometry(shape, { depth: 0.18, bevelEnabled: false });
  hull.translate(0, 0, -0.09);
  g.add(new THREE.Mesh(hull, toon(hullColor)));
  g.add(mesh(new THREE.BoxGeometry(0.4, 0.02, 0.17), toon("#ffffff"), 0.02, 0.1, 0));
  g.add(mesh(new THREE.BoxGeometry(0.14, 0.12, 0.13), toon("#ffffff"), -0.08, 0.17, 0));
  g.add(mesh(new THREE.BoxGeometry(0.1, 0.04, 0.135), basic("#9fdcff"), -0.06, 0.2, 0));
  g.add(tube(v(0.08, 0.1), v(0.08, 0.42), 0.01, 0.01, toon("#2e3b8a")));
  g.add(tube(v(0.08, 0.38), v(0.25, 0.2), 0.006, 0.006, toon("#2e3b8a")));
  return g;
}

/** Red-and-white harbour lighthouse with a blinking lamp. */
export function makeLighthouse() {
  const g = new THREE.Group();
  const red = toon("#e0475a");
  const white = toon("#ffffff");
  const bands = 5;
  const H = 0.95;
  for (let i = 0; i < bands; i++) {
    const r0 = THREE.MathUtils.lerp(0.16, 0.11, i / bands);
    const r1 = THREE.MathUtils.lerp(0.16, 0.11, (i + 1) / bands);
    g.add(mesh(new THREE.CylinderGeometry(r1, r0, H / bands, 16), i % 2 ? white : red, 0, (i + 0.5) * (H / bands), 0));
  }
  g.add(mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 16), toon("#3a3f66"), 0, H + 0.015, 0));
  const lamp = mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.12, 12), basic("#fff2b0"), 0, H + 0.09, 0);
  g.add(lamp);
  g.add(mesh(new THREE.ConeGeometry(0.11, 0.1, 12), red, 0, H + 0.2, 0));
  const glow = mesh(new THREE.SphereGeometry(0.13, 12, 10),
    new THREE.MeshBasicMaterial({ color: "#fff2b0", transparent: true, opacity: 0.35, depthWrite: false }),
    0, H + 0.09, 0);
  g.add(glow);
  return {
    group: g,
    update(t) {
      const on = Math.sin(t * 2.4) > 0.2;
      glow.visible = on;
      lamp.material.color.set(on ? "#fff2b0" : "#a89a6a");
    },
  };
}

/** Rack of horse mackerel drying in the sun (Numazu himono). */
export function makeFishRack() {
  const g = new THREE.Group();
  const wood = toon("#8a6a5a");
  const net = toon("#c9c2ff");
  const fish = toon("#e8b07a");
  const W = 0.8;
  const D = 0.36;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      g.add(tube(v(sx * W / 2, -0.05, sz * D / 2), v(sx * W / 2, 0.34, sz * D / 2), 0.018, 0.018, wood, 6));
    }
  }
  g.add(mesh(new THREE.BoxGeometry(W + 0.04, 0.015, D + 0.04), net, 0, 0.3, 0));
  // Rows of split, flattened fish
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 6; c++) {
      const f = mesh(new THREE.SphereGeometry(0.045, 8, 6), fish, -W / 2 + 0.08 + c * 0.128, 0.315, -D / 2 + 0.07 + r * 0.11);
      f.scale.set(1.5, 0.22, 0.75);
      g.add(f);
      const tail = mesh(new THREE.ConeGeometry(0.025, 0.04, 4), fish, f.position.x - 0.075, 0.315, f.position.z);
      tail.rotation.z = Math.PI / 2;
      tail.scale.y = 0.6;
      g.add(tail);
    }
  }
  return { group: g, colliders: [{ type: "box", x: 0, z: 0, hx: W / 2 + 0.03, hz: D / 2 + 0.03 }], reserve: 0.5 };
}

export function makePine(rng) {
  const g = new THREE.Group();
  g.add(tube(v(0.02, -0.05), v(-0.04, 0.55), 0.05, 0.035, toon("#5b4a7a")));
  const green = toon("#4f63c9");
  const a = mesh(new THREE.IcosahedronGeometry(0.2, 0), green, -0.06, 0.6, 0);
  a.scale.set(1.5, 0.5, 1.2);
  const b = mesh(new THREE.IcosahedronGeometry(0.16, 0), green, 0.1, 0.5, 0.04);
  b.scale.set(1.4, 0.45, 1.1);
  g.add(a, b);
  g.scale.setScalar(0.9 + rng() * 0.3);
  return { group: g, colliders: [{ type: "circle", x: 0, z: 0, r: 0.07 }], reserve: 0.25 };
}

// ---------------------------------------------------------------------------
// 4. Bandung — Gedung Sate
// ---------------------------------------------------------------------------

export function makeGedungSate() {
  const g = new THREE.Group();
  const white = toon("#f6f2e8");
  const roof = toon("#5b5470");
  const win = basic("#6f78b8");
  const gold = toon("#e2b13c");

  // Plinth (sinks into the ground so the long ends don't float on the curve)
  g.add(mesh(new THREE.BoxGeometry(2.3, 0.4, 0.78), toon("#cfcadf"), 0, -0.14, 0));
  // Front lawn
  g.add(mesh(new THREE.BoxGeometry(1.6, 0.04, 0.32), toon("#8fd6a4"), 0, 0.06, 0.52));

  // Long two-storey wings
  g.add(mesh(new THREE.BoxGeometry(2.1, 0.44, 0.56), white, 0, 0.28, 0));
  const wingRoof = hipRoof(2.16, 0.62, 0.2, roof);
  wingRoof.position.y = 0.6;
  g.add(wingRoof);
  // Rows of arched windows on the front
  for (let row = 0; row < 2; row++) {
    for (let i = -7; i <= 7; i++) {
      if (Math.abs(i) <= 1) continue;
      g.add(mesh(new THREE.BoxGeometry(0.055, 0.1, 0.01), win, i * 0.13, 0.17 + row * 0.18, 0.285));
    }
  }
  // End pavilions
  for (const sx of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(0.26, 0.5, 0.62), white, sx * 0.96, 0.3, 0));
    const r = hipRoof(0.3, 0.66, 0.2, roof);
    r.position.set(sx * 0.96, 0.65, 0);
    g.add(r);
  }

  // Central block with the porch
  g.add(mesh(new THREE.BoxGeometry(0.52, 0.66, 0.66), white, 0, 0.38, 0.02));
  g.add(mesh(new THREE.BoxGeometry(0.2, 0.28, 0.02), win, 0, 0.2, 0.36));
  for (const sx of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.05, 0.4, 0.05), white, sx * 0.17, 0.26, 0.38));
  // Stacked (tumpang) roof — three tiers
  const tiers = [[0.62, 0.22, 0.8], [0.46, 0.2, 0.97], [0.32, 0.18, 1.12]];
  for (const [w, h, y] of tiers) {
    const t = hipRoof(w, w, h, roof);
    t.position.y = y;
    g.add(t);
    g.add(mesh(new THREE.BoxGeometry(w * 0.55, 0.06, w * 0.55), white, 0, y - h / 2 - 0.02, 0));
  }
  // The famous "tusuk sate" spire: a rod with six ornaments.
  g.add(tube(v(0, 1.18), v(0, 1.58), 0.012, 0.008, gold));
  for (let i = 0; i < 6; i++) {
    g.add(mesh(new THREE.SphereGeometry(0.026 - i * 0.002, 10, 8), gold, 0, 1.24 + i * 0.055, 0));
  }

  // Indonesian flag on the lawn
  const pole = tube(v(0.7, 0.0, 0.55), v(0.7, 0.85, 0.55), 0.012, 0.01, toon("#ffffff"));
  g.add(pole);
  g.add(mesh(new THREE.BoxGeometry(0.22, 0.07, 0.01), toon("#e23b3b"), 0.81, 0.79, 0.55));
  g.add(mesh(new THREE.BoxGeometry(0.22, 0.07, 0.01), toon("#ffffff"), 0.81, 0.72, 0.55));

  return {
    group: g,
    colliders: [
      { type: "box", x: 0, z: 0, hx: 1.12, hz: 0.36 },
      { type: "circle", x: 0.7, z: 0.55, r: 0.04 },
    ],
    reserve: 1.25,
  };
}

// ---------------------------------------------------------------------------
// 5. Kariya — a castle turret on old stone walls (Kariya Castle ruins park)
// ---------------------------------------------------------------------------

export function makeKariyaTurret() {
  const g = new THREE.Group();
  const stone = toon("#a9a3c6");
  const wall = toon("#f8f6f0");
  const roofMat = toon("#4a4f78");
  const win = basic("#3f3f6e");

  // Sloped stone walls (ishigaki), sunk a little into the ground.
  const base = squareFrustum(0.66, 0.9, 0.38, stone);
  base.position.y = 0.04;
  g.add(base);

  // Two-storey corner turret (yagura) with dark tiled roofs.
  const floors = [0.56, 0.42];
  let y = 0.23;
  floors.forEach((w, i) => {
    const h = 0.2;
    g.add(mesh(new THREE.BoxGeometry(w, h, w * 0.86), wall, 0, y + h / 2, 0));
    for (let k = -1; k <= 1; k++) {
      g.add(mesh(new THREE.BoxGeometry(0.05, 0.05, 0.01), win, k * w * 0.28, y + h * 0.55, w * 0.43 + 0.002));
    }
    const skirt = squareFrustum(w * 0.86, w * 1.24, 0.08, roofMat);
    skirt.scale.z = 0.9;
    skirt.position.y = y + h + 0.03;
    g.add(skirt);
    if (i === 0) {
      const gable = hipRoof(w * 0.42, 0.12, 0.09, roofMat);
      gable.position.set(0, y + h + 0.09, w * 0.42);
      g.add(gable);
    }
    y += h + 0.06;
  });
  const top = hipRoof(0.42, 0.3, 0.18, roofMat);
  top.position.y = y + 0.06;
  g.add(top);
  g.add(mesh(new THREE.BoxGeometry(0.28, 0.03, 0.03), roofMat, 0, y + 0.15, 0));

  // A short stretch of white plastered wall beside it.
  g.add(mesh(new THREE.BoxGeometry(0.9, 0.16, 0.08), wall, 0.75, 0.08, -0.15));
  g.add(mesh(new THREE.BoxGeometry(0.94, 0.04, 0.14), roofMat, 0.75, 0.18, -0.15));

  return {
    group: g,
    colliders: [
      { type: "box", x: 0, z: 0, hx: 0.46, hz: 0.42 },
      { type: "box", x: 0.75, z: -0.15, hx: 0.47, hz: 0.07 },
    ],
    reserve: 0.9,
  };
}

// ---------------------------------------------------------------------------
// 6. Yokohama — Landmark Tower, Cosmo Clock ferris wheel, red brick warehouse
// ---------------------------------------------------------------------------

export function makeYokohama() {
  const g = new THREE.Group();
  const white = toon("#e4eaf8");
  const glassStripe = basic("#8fa6e0");

  // Landmark Tower: a tapering square skyscraper with a crown.
  const tower = new THREE.Group();
  tower.position.x = -0.62;
  const body = squareFrustum(0.36, 0.56, 2.3, white);
  body.position.y = 1.0;
  tower.add(body);
  for (let i = 0; i < 14; i++) {
    const t = i / 14;
    const w = THREE.MathUtils.lerp(0.565, 0.37, t + 0.03);
    const stripe = mesh(new THREE.BoxGeometry(w, 0.025, w), glassStripe, 0, -0.1 + 0.15 + t * 2.15, 0);
    tower.add(stripe);
  }
  const crown = squareFrustum(0.3, 0.36, 0.16, toon("#c8d2ee"));
  crown.position.y = 2.23;
  tower.add(crown);
  tower.add(mesh(new THREE.BoxGeometry(0.2, 0.08, 0.2), basic("#ffe7a8"), 0, 2.35, 0));
  g.add(tower);

  // Cosmo Clock 21: rotating ferris wheel with upright gondolas.
  const wheel = new THREE.Group();
  wheel.position.set(0.45, 0.82, -0.05);
  const steel = toon("#ffffff");
  const legs = toon("#c9c2ff");
  for (const sz of [-1, 1]) {
    g.add(tube(v(0.45 - 0.35, -0.1, -0.05 + sz * 0.12), v(0.45, 0.82, -0.05 + sz * 0.04), 0.025, 0.02, legs));
    g.add(tube(v(0.45 + 0.35, -0.1, -0.05 + sz * 0.12), v(0.45, 0.82, -0.05 + sz * 0.04), 0.025, 0.02, legs));
  }
  const rotor = new THREE.Group();
  wheel.add(rotor);
  const WR = 0.68;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(WR, 0.02, 8, 48), steel);
  rotor.add(rim);
  const rim2 = new THREE.Mesh(new THREE.TorusGeometry(WR * 0.96, 0.008, 6, 48), basic("#ff8fd0"));
  rotor.add(rim2);
  const gondolas = [];
  const gColors = ["#ff8f8f", "#7fd0ff", "#ffe07a", "#9be3b0", "#c9a0ff", "#ff9f5a"];
  const N = 18;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    rotor.add(tube(v(0, 0), v(Math.cos(a) * WR, Math.sin(a) * WR), 0.006, 0.006, steel, 4));
    const gon = mesh(new THREE.BoxGeometry(0.07, 0.08, 0.07), toon(gColors[i % gColors.length]));
    gon.userData.a = a;
    wheel.add(gon);
    gondolas.push(gon);
  }
  const hub = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 12), steel);
  hub.rotation.x = Math.PI / 2;
  rotor.add(hub);
  // Clock face at the hub
  const face = mesh(new THREE.CircleGeometry(0.12, 24), basic("#ffffff"), 0, 0, 0.04);
  wheel.add(face);
  g.add(wheel);

  // Red brick warehouse behind
  const brick = toon("#c2553f");
  g.add(mesh(new THREE.BoxGeometry(0.9, 0.36, 0.3), brick, 0.1, 0.12, -0.62));
  g.add(mesh(new THREE.BoxGeometry(0.94, 0.04, 0.34), toon("#6e6a86"), 0.1, 0.32, -0.62));
  for (let i = -3; i <= 3; i++) {
    g.add(mesh(new THREE.BoxGeometry(0.06, 0.09, 0.01), basic("#ffe7a8"), 0.1 + i * 0.12, 0.18, -0.465));
  }

  let angle = 0;
  return {
    group: g,
    colliders: [
      { type: "box", x: -0.62, z: 0, hx: 0.29, hz: 0.29 },
      { type: "circle", x: 0.1, z: -0.05, r: 0.05 },
      { type: "circle", x: 0.8, z: -0.05, r: 0.05 },
      { type: "box", x: 0.1, z: -0.62, hx: 0.47, hz: 0.17 },
    ],
    reserve: 1.2,
    update(t) {
      angle = t * 0.25;
      rotor.rotation.z = angle;
      for (const gon of gondolas) {
        const a = gon.userData.a + angle;
        gon.position.set(Math.cos(a) * WR, Math.sin(a) * WR - 0.05, 0);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Shared: a flat label (canvas text); plain color outside a browser.
// ---------------------------------------------------------------------------

export function labelMaterial(text, { bg = "#1f2a5c", fg = "#ffffff", w = 512, h = 128, weight = "bold" } = {}) {
  if (typeof document === "undefined") return basic(bg);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let size = Math.floor(h * 0.62);
  do {
    ctx.font = `${weight} ${size}px 'Fredoka', 'Baloo 2', sans-serif`;
    size -= 2;
  } while (ctx.measureText(text).width > w * 0.9 && size > 10);
  ctx.fillText(text, w / 2, h / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map: tex });
}

// ---------------------------------------------------------------------------
// Tokyo — Yamanote line: an elevated loop with a silver + yellow-green train
// ---------------------------------------------------------------------------

export function makeYamanoteLoop() {
  const g = new THREE.Group();
  const LR = 1.15; // loop radius
  const H = 0.86; // track height (high enough to ride underneath)
  const concrete = toon("#c9cbe0");
  const rail = toon("#6e7091");

  // Viaduct deck + rails
  const deck = new THREE.Mesh(new THREE.TorusGeometry(LR, 0.09, 6, 72), concrete);
  deck.rotation.x = Math.PI / 2;
  deck.scale.set(1, 1, 0.35);
  deck.position.y = H;
  g.add(deck);
  for (const off of [-0.045, 0.045]) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(LR + off, 0.008, 4, 96), rail);
    r.rotation.x = Math.PI / 2;
    r.position.y = H + 0.035;
    g.add(r);
  }
  // Pillars
  const colliders = [];
  const PILLARS = 12;
  for (let i = 0; i < PILLARS; i++) {
    const a = (i / PILLARS) * Math.PI * 2;
    const x = Math.cos(a) * LR;
    const z = Math.sin(a) * LR;
    g.add(mesh(new THREE.CylinderGeometry(0.045, 0.055, H + 0.3, 8), concrete, x, (H - 0.3) / 2, z));
    colliders.push({ type: "circle", x, z, r: 0.06 });
  }

  // E235-style train: stainless body, yellow-green stripe, dark window band.
  const silver = toon("#dfe3ec");
  const green = toon("#8fd14f");
  const glass = basic("#2c3354");
  const CAR_L = 0.4;
  const cars = [];
  const N = 4;
  for (let i = 0; i < N; i++) {
    const car = new THREE.Group();
    car.add(mesh(new THREE.BoxGeometry(0.15, 0.15, CAR_L), silver, 0, 0.085, 0));
    car.add(mesh(new THREE.BoxGeometry(0.152, 0.025, CAR_L - 0.02), green, 0, 0.12, 0));
    car.add(mesh(new THREE.BoxGeometry(0.153, 0.04, CAR_L - 0.06), glass, 0, 0.09, 0));
    car.add(mesh(new THREE.BoxGeometry(0.13, 0.01, CAR_L - 0.04), toon("#9ea3bd"), 0, 0.165, 0));
    if (i === 0) {
      // Front face: black with a green band and headlights
      car.add(mesh(new THREE.BoxGeometry(0.14, 0.1, 0.01), basic("#1c1f30"), 0, 0.1, CAR_L / 2 + 0.005));
      car.add(mesh(new THREE.BoxGeometry(0.15, 0.02, 0.012), green, 0, 0.045, CAR_L / 2 + 0.006));
      for (const sx of [-1, 1]) {
        car.add(mesh(new THREE.BoxGeometry(0.025, 0.012, 0.012), basic("#fff4c8"), sx * 0.05, 0.06, CAR_L / 2 + 0.008));
      }
    }
    g.add(car);
    cars.push(car);
  }

  // Little station platform with the line color
  g.add(mesh(new THREE.BoxGeometry(0.5, 0.04, 0.16), concrete, LR + 0.2, H + 0.01, 0));
  g.add(mesh(new THREE.BoxGeometry(0.5, 0.02, 0.01), green, LR + 0.2, H + 0.04, -0.08));

  const gap = (CAR_L + 0.03) / LR;
  return {
    group: g,
    colliders,
    reserve: LR + 0.25,
    update(t) {
      const a0 = t * 0.32;
      cars.forEach((car, i) => {
        const a = a0 - i * gap;
        car.position.set(Math.cos(a) * LR, H + 0.03, Math.sin(a) * LR);
        // Heading along the circle (counter-clockwise seen from above)
        car.rotation.y = -a;
      });
    },
  };
}

// ---------------------------------------------------------------------------
// Numazu — deep sea aquarium with a coelacanth on the roof
// ---------------------------------------------------------------------------

function makeCoelacanth() {
  const f = new THREE.Group();
  const body = toon("#4a5d9a");
  const spot = toon("#e6ecff");
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), body);
  b.scale.set(2.2, 0.85, 0.6);
  f.add(b);
  // White speckles
  const spots = [[0.12, 0.06], [-0.05, 0.08], [0.2, -0.03], [-0.15, 0.0], [0.02, -0.05], [-0.22, 0.05]];
  for (const [x, y] of spots) {
    for (const sz of [-1, 1]) f.add(mesh(new THREE.SphereGeometry(0.018, 6, 5), spot, x, y, sz * 0.09));
  }
  // Lobed fins (the coelacanth's "legs")
  for (const [x, y] of [[0.12, -0.1], [-0.08, -0.11], [-0.02, 0.12]]) {
    for (const sz of [-1, 1]) {
      const fin = mesh(new THREE.SphereGeometry(0.05, 8, 6), body, x, y, sz * 0.07);
      fin.scale.set(1.4, 0.5, 0.4);
      fin.rotation.z = y > 0 ? 0.5 : -0.5;
      f.add(fin);
    }
  }
  // Three-lobed tail
  f.add(mesh(new THREE.SphereGeometry(0.05, 8, 6), body, -0.4, 0, 0));
  for (const [y, rz] of [[0.07, 0.7], [-0.07, -0.7], [0, 0]]) {
    const lobe = mesh(new THREE.ConeGeometry(0.05, 0.14, 6), body, -0.46, y, 0);
    lobe.rotation.z = Math.PI / 2 + rz;
    lobe.scale.z = 0.4;
    f.add(lobe);
  }
  // Eye
  for (const sz of [-1, 1]) f.add(mesh(new THREE.SphereGeometry(0.022, 8, 6), basic("#f2f4ff"), 0.29, 0.03, sz * 0.07));
  return f;
}

export function makeDeepSeaAquarium() {
  const g = new THREE.Group();
  const navy = toon("#27346e");
  const deep = toon("#1c2556");
  const glass = basic("#3d7fd6");
  const W = 1.2;
  const D = 0.7;
  g.add(mesh(new THREE.BoxGeometry(W + 0.1, 0.3, D + 0.1), toon("#b9b3dc"), 0, -0.1, 0));
  g.add(mesh(new THREE.BoxGeometry(W, 0.62, D), navy, 0, 0.31, 0));
  g.add(mesh(new THREE.BoxGeometry(W + 0.06, 0.05, D + 0.06), deep, 0, 0.64, 0));
  // Glass front with a deep-blue gradient feel (two bands) and a door
  g.add(mesh(new THREE.BoxGeometry(W * 0.82, 0.22, 0.01), glass, 0, 0.42, D / 2 + 0.005));
  g.add(mesh(new THREE.BoxGeometry(W * 0.82, 0.1, 0.01), basic("#2a5cb0"), 0, 0.25, D / 2 + 0.005));
  g.add(mesh(new THREE.BoxGeometry(0.2, 0.2, 0.012), basic("#9fdcff"), 0, 0.1, D / 2 + 0.007));
  // Bubbles up the facade
  for (let i = 0; i < 7; i++) {
    g.add(mesh(new THREE.SphereGeometry(0.018 + (i % 3) * 0.008, 8, 6), basic("#bfe6ff"),
      -0.45 + (i % 2) * 0.05, 0.2 + i * 0.06, D / 2 + 0.02));
  }
  // The coelacanth on the roof
  const fish = makeCoelacanth();
  fish.position.set(0, 0.86, 0);
  fish.rotation.z = 0.12;
  fish.scale.setScalar(1.25);
  g.add(fish);
  return {
    group: g,
    colliders: [{ type: "box", x: 0, z: 0, hx: W / 2 + 0.05, hz: D / 2 + 0.05 }],
    reserve: 0.85,
    update(t) {
      fish.position.y = 0.86 + Math.sin(t * 1.3) * 0.03;
      fish.rotation.y = Math.sin(t * 0.6) * 0.25;
    },
  };
}

// ---------------------------------------------------------------------------
// Bandung — Bosscha Observatory: big white dome plus two small domes
// ---------------------------------------------------------------------------

function makeDome(radius, wallH, white, dark, slitAngle = 0) {
  const d = new THREE.Group();
  d.add(mesh(new THREE.CylinderGeometry(radius, radius * 1.04, wallH, 24), white, 0, wallH / 2 - 0.1, 0));
  d.add(mesh(new THREE.CylinderGeometry(radius * 1.06, radius * 1.06, 0.03, 24), dark, 0, wallH - 0.1, 0));
  const dome = mesh(new THREE.SphereGeometry(radius, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), toon("#eef1f8"), 0, wallH - 0.08, 0);
  d.add(dome);
  // Observing slit
  const slit = mesh(
    new THREE.SphereGeometry(radius * 1.01, 4, 10, slitAngle - 0.14, 0.28, 0, Math.PI / 2),
    basic("#2c3354"),
    0, wallH - 0.08, 0
  );
  d.add(slit);
  return d;
}

export function makeBosscha() {
  const g = new THREE.Group();
  const white = toon("#f6f6fa");
  const dark = toon("#8d90a4");

  // Main building with the big dome (the Zeiss refractor)
  const main = makeDome(0.42, 0.5, white, dark, -Math.PI / 2);
  g.add(main);
  // Telescope tube peeking out of the slit
  g.add(tube(v(0, 0.6, 0), v(0, 0.92, 0.26), 0.045, 0.04, toon("#3a3f66")));
  // Front porch and steps
  g.add(mesh(new THREE.BoxGeometry(0.26, 0.28, 0.16), white, 0, 0.1, 0.45));
  g.add(mesh(new THREE.BoxGeometry(0.12, 0.18, 0.01), basic("#3f3f6e"), 0, 0.1, 0.535));
  g.add(mesh(new THREE.BoxGeometry(0.34, 0.04, 0.12), dark, 0, 0.0, 0.58));

  // Two small domes beside it
  const s1 = makeDome(0.17, 0.3, white, dark, -Math.PI / 3);
  s1.position.set(-0.72, 0, -0.05);
  g.add(s1);
  const s2 = makeDome(0.14, 0.26, white, dark, -2.2);
  s2.position.set(0.68, 0, 0.05);
  g.add(s2);

  return {
    group: g,
    colliders: [
      { type: "circle", x: 0, z: 0, r: 0.45 },
      { type: "box", x: 0, z: 0.47, hx: 0.17, hz: 0.12 },
      { type: "circle", x: -0.72, z: -0.05, r: 0.19 },
      { type: "circle", x: 0.68, z: 0.05, r: 0.16 },
    ],
    reserve: 1.0,
  };
}

// ---------------------------------------------------------------------------
// Aichi — board game meetup under a canopy
// ---------------------------------------------------------------------------

function makeSeatedPerson(shirtColor, skinColor, hairColor) {
  const p = new THREE.Group();
  const shirt = toon(shirtColor);
  const skin = toon(skinColor);
  // Stool
  p.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 10), toon("#8a6a5a"), 0, 0.17, 0));
  p.add(tube(v(0, 0, 0), v(0, 0.17, 0), 0.012, 0.012, toon("#5b4a5a"), 6));
  // Body, legs tucked under the table, arms forward, head
  const torso = mesh(new THREE.CapsuleGeometry(0.045, 0.1, 4, 8), shirt, 0, 0.27, 0);
  torso.rotation.x = 0.15;
  p.add(torso);
  p.add(tube(v(-0.025, 0.19, 0.0), v(-0.025, 0.19, 0.1), 0.022, 0.02, toon("#3f4a7a"), 6));
  p.add(tube(v(0.025, 0.19, 0.0), v(0.025, 0.19, 0.1), 0.022, 0.02, toon("#3f4a7a"), 6));
  p.add(tube(v(-0.05, 0.31, 0.01), v(-0.04, 0.26, 0.11), 0.014, 0.012, shirt, 6));
  p.add(tube(v(0.05, 0.31, 0.01), v(0.04, 0.26, 0.11), 0.014, 0.012, shirt, 6));
  const head = mesh(new THREE.SphereGeometry(0.045, 10, 8), skin, 0, 0.4, 0.01);
  p.add(head);
  const hair = mesh(new THREE.SphereGeometry(0.047, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), toon(hairColor), 0, 0.005, -0.01);
  hair.rotation.x = -0.4;
  head.add(hair);
  p.userData.head = head;
  return p;
}

function makeGameTable(rng, boardColors) {
  const t = new THREE.Group();
  const wood = toon("#c89b74");
  t.add(mesh(new THREE.BoxGeometry(0.42, 0.025, 0.32), wood, 0, 0.24, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    t.add(tube(v(sx * 0.18, 0, sz * 0.13), v(sx * 0.18, 0.235, sz * 0.13), 0.01, 0.01, toon("#8a6a5a"), 6));
  }
  // Game board: a grid of colored tiles
  const cols = 6;
  const rows = 4;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const c = boardColors[(i + j * 2) % boardColors.length];
      t.add(mesh(new THREE.BoxGeometry(0.04, 0.006, 0.04), toon(c), -0.1 + i * 0.041, 0.256, -0.06 + j * 0.041));
    }
  }
  // Meeples + dice + cards
  const meepleCols = ["#ff5a5a", "#4f7dff", "#ffd23f", "#5ccf7a"];
  for (let k = 0; k < 4; k++) {
    const m = new THREE.Group();
    m.add(mesh(new THREE.ConeGeometry(0.012, 0.025, 6), toon(meepleCols[k]), 0, 0.012, 0));
    m.add(mesh(new THREE.SphereGeometry(0.008, 6, 5), toon(meepleCols[k]), 0, 0.03, 0));
    m.position.set(-0.08 + rng() * 0.2, 0.259, -0.05 + rng() * 0.12);
    t.add(m);
  }
  for (let k = 0; k < 2; k++) {
    const die = mesh(new THREE.BoxGeometry(0.018, 0.018, 0.018), toon("#ffffff"), 0.15, 0.262, -0.05 + k * 0.03);
    die.rotation.y = rng() * 2;
    t.add(die);
  }
  t.add(mesh(new THREE.BoxGeometry(0.05, 0.012, 0.07), toon("#ffe7a8"), -0.17, 0.258, 0.09));
  return t;
}

export function makeBoardGameMeetup(rng) {
  const g = new THREE.Group();
  const W = 1.5;
  const D = 1.0;
  const H = 0.72;

  // Canopy tent: poles + striped roof
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(tube(v(sx * W / 2, -0.05, sz * D / 2), v(sx * W / 2, H, sz * D / 2), 0.016, 0.016, toon("#e6e2ff"), 6));
  }
  const stripes = 6;
  for (let i = 0; i < stripes; i++) {
    const w = W / stripes;
    const panel = mesh(new THREE.BoxGeometry(w, 0.02, D + 0.1), toon(i % 2 ? "#ffffff" : "#ff8f5a"), -W / 2 + w * (i + 0.5), H + 0.02, 0);
    g.add(panel);
  }
  const roof = hipRoof(W + 0.06, D + 0.12, 0.22, toon("#ff8f5a"));
  roof.position.y = H + 0.14;
  g.add(roof);
  // String lights along the front
  const bulbs = [];
  for (let i = 0; i <= 10; i++) {
    const x = -W / 2 + (i / 10) * W;
    const sag = 0.05 * Math.sin((i / 10) * Math.PI);
    const b = mesh(new THREE.SphereGeometry(0.018, 6, 5), basic(i % 2 ? "#ffe07a" : "#ff9fd0"), x, H - 0.17 - sag, D / 2 + 0.03);
    g.add(b);
    bulbs.push(b);
  }
  // Floor mat
  g.add(mesh(new THREE.BoxGeometry(W - 0.05, 0.01, D - 0.05), toon("#b9b3dc"), 0, 0.005, 0));

  // Two tables of players
  const shirts = ["#ff8f8f", "#7fd0ff", "#ffe07a", "#9be3b0", "#c9a0ff", "#ff9f5a", "#ffffff", "#5d5ef8"];
  const skins = ["#f7d6b8", "#e8b896", "#c98e68", "#a8714e"];
  const hairs = ["#3a2f2a", "#6b4a2f", "#b98a6a", "#1f1f2a"];
  const heads = [];
  const tables = [
    [-0.36, ["#ffffff", "#2e3b8a", "#ff8f8f", "#9be3b0"]],
    [0.36, ["#ffe07a", "#c9a0ff", "#7fd0ff", "#ffffff"]],
  ];
  let n = 0;
  for (const [x, boardCols] of tables) {
    const table = makeGameTable(rng, boardCols);
    table.position.set(x, 0, 0);
    g.add(table);
    // Seats around the table, facing it
    for (const [sx, sz, ry] of [[0, -0.27, 0], [0, 0.27, Math.PI], [-0.3, 0, Math.PI / 2], [0.3, 0, -Math.PI / 2]]) {
      if (n % 5 === 4) { n++; continue; } // leave the odd seat free
      const p = makeSeatedPerson(shirts[n % shirts.length], skins[n % skins.length], hairs[(n * 3) % hairs.length]);
      p.position.set(x + sx, 0, sz);
      p.rotation.y = ry;
      p.userData.phase = n * 1.3;
      g.add(p);
      heads.push(p);
      n++;
    }
  }

  return {
    group: g,
    colliders: [{ type: "box", x: 0, z: 0, hx: W / 2 + 0.04, hz: D / 2 + 0.04 }],
    reserve: 1.1,
    update(t) {
      for (const p of heads) {
        // Little nods and leans while thinking about their next move
        const h = p.userData.head;
        h.position.y = 0.4 + Math.max(0, Math.sin(t * 1.6 + p.userData.phase)) * 0.012;
        h.rotation.y = Math.sin(t * 0.7 + p.userData.phase) * 0.3;
      }
      bulbs.forEach((b, i) => (b.visible = Math.sin(t * 3 + i) > -0.6));
    },
  };
}

// ---------------------------------------------------------------------------
// People and sports scenes
// ---------------------------------------------------------------------------

const SKINS = ["#f7d6b8", "#e8b896", "#c98e68", "#a8714e"];
const HAIRS = ["#3a2f2a", "#1f1f2a", "#6b4a2f", "#2a2230"];

/**
 * A small standing person, facing local +Z. `arms.l` / `arms.r` are shoulder
 * pivots: rotate .x to swing an arm forward/up, .z to raise it sideways.
 */
function makeStandingPerson({ shirt = "#7fd0ff", pants = "#3f4a7a", skin = 0, hair = 0, hijab = null } = {}) {
  const p = new THREE.Group();
  const shirtMat = toon(shirt);
  const pantsMat = toon(pants);
  const skinMat = toon(typeof skin === "number" ? SKINS[skin % SKINS.length] : skin);
  for (const sx of [-1, 1]) {
    p.add(tube(v(sx * 0.03, 0.02, 0), v(sx * 0.03, 0.24, 0), 0.02, 0.024, pantsMat, 6));
    p.add(mesh(new THREE.BoxGeometry(0.04, 0.025, 0.07), toon("#2a2a3a"), sx * 0.03, 0.012, 0.012));
  }
  const torso = mesh(new THREE.CapsuleGeometry(0.055, 0.12, 4, 8), shirtMat, 0, 0.34, 0);
  p.add(torso);
  const head = new THREE.Group();
  head.position.set(0, 0.5, 0);
  head.add(mesh(new THREE.SphereGeometry(0.058, 12, 10), skinMat));
  if (hijab) {
    const h = mesh(new THREE.SphereGeometry(0.066, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), toon(hijab), 0, 0.004, -0.006);
    h.rotation.x = -0.5;
    head.add(h);
    head.add(mesh(new THREE.ConeGeometry(0.07, 0.08, 12), toon(hijab), 0, -0.06, 0));
  } else {
    const h = mesh(new THREE.SphereGeometry(0.061, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), toon(HAIRS[hair % HAIRS.length]), 0, 0.006, -0.008);
    h.rotation.x = -0.35;
    head.add(h);
  }
  for (const sx of [-1, 1]) head.add(mesh(new THREE.SphereGeometry(0.008, 6, 5), basic("#1c1f30"), sx * 0.02, 0.005, 0.054));
  p.add(head);
  const arms = {};
  for (const [k, sx] of [["l", 1], ["r", -1]]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.075, 0.43, 0);
    pivot.add(tube(v(0, 0, 0), v(0, -0.17, 0), 0.018, 0.016, shirtMat, 6));
    pivot.add(mesh(new THREE.SphereGeometry(0.02, 6, 5), skinMat, 0, -0.18, 0));
    p.add(pivot);
    arms[k] = pivot;
  }
  p.userData.arms = arms;
  p.userData.head = head;
  return p;
}

/** Flat court with white lines. `lines` are [x1, z1, x2, z2] segments. */
function makeCourt(W, D, color, lines, border = "#e8e6f5") {
  const c = new THREE.Group();
  c.add(mesh(new THREE.BoxGeometry(W + 0.08, 0.02, D + 0.08), toon(border), 0, 0.005, 0));
  c.add(mesh(new THREE.BoxGeometry(W, 0.02, D), toon(color), 0, 0.012, 0));
  const white = basic("#ffffff");
  for (const [x1, z1, x2, z2] of lines) {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const m = mesh(new THREE.BoxGeometry(len, 0.004, 0.012), white, (x1 + x2) / 2, 0.023, (z1 + z2) / 2);
    m.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    c.add(m);
  }
  return c;
}

const rect = (w, d) => [[-w, -d, w, -d], [w, -d, w, d], [w, d, -w, d], [-w, d, -w, -d]];

/** Students shooting a short film in the schoolyard (added to makeSchool). */
function makeFilmShoot() {
  const g = new THREE.Group();
  const black = toon("#2a2a3a");
  const uniform = { shirt: "#f4f4f8", pants: "#6e7d9c" }; // white shirt, grey trousers (SMA uniform)
  // Two actors facing each other
  const a1 = makeStandingPerson({ ...uniform, skin: 1, hair: 0 });
  a1.position.set(-0.17, 0, 0);
  a1.rotation.y = Math.PI / 2;
  const a2 = makeStandingPerson({ shirt: "#f4f4f8", pants: "#6e7d9c", skin: 0, hijab: "#f4f4f8" });
  a2.position.set(0.17, 0, 0);
  a2.rotation.y = -Math.PI / 2;
  g.add(a1, a2);
  // Camera on a tripod, and the camera operator behind it
  const cam = new THREE.Group();
  for (const a of [0, 2.1, 4.2]) cam.add(tube(v(0, 0.34, 0), v(Math.cos(a) * 0.07, 0, Math.sin(a) * 0.07), 0.006, 0.006, black, 5));
  cam.add(mesh(new THREE.BoxGeometry(0.06, 0.06, 0.1), black, 0, 0.37, 0));
  cam.add(tube(v(0, 0.37, -0.05), v(0, 0.37, -0.1), 0.022, 0.026, black, 10));
  const rec = mesh(new THREE.SphereGeometry(0.008, 6, 5), basic("#ff3b3b"), 0.02, 0.405, 0.03);
  cam.add(rec);
  cam.position.set(0, 0, 0.42);
  g.add(cam);
  const op = makeStandingPerson({ shirt: "#2f7a4f", pants: "#2a2a3a", skin: 2, hair: 1 });
  op.position.set(0, 0, 0.56);
  op.rotation.y = Math.PI;
  op.userData.arms.l.rotation.x = -1.2;
  op.userData.arms.r.rotation.x = -1.2;
  g.add(op);
  // Boom mic held over the actors
  const boomGuy = makeStandingPerson({ shirt: "#ffb36b", pants: "#3f4a7a", skin: 3, hair: 2 });
  boomGuy.position.set(0.42, 0, 0.22);
  boomGuy.rotation.y = -2.2;
  boomGuy.userData.arms.l.rotation.x = -2.6;
  boomGuy.userData.arms.r.rotation.x = -2.6;
  g.add(boomGuy);
  g.add(tube(v(0.42, 0.66, 0.2), v(0.0, 0.72, 0.02), 0.006, 0.006, toon("#9ea3bd"), 5));
  const mic = mesh(new THREE.CapsuleGeometry(0.016, 0.05, 4, 8), toon("#5a5a6e"), 0, 0.69, 0.02);
  mic.rotation.z = Math.PI / 2;
  g.add(mic);
  // Clapperboard kid
  const clap = makeStandingPerson({ shirt: "#f4f4f8", pants: "#6e7d9c", skin: 0, hijab: "#5fae7a" });
  clap.position.set(-0.3, 0, 0.3);
  clap.rotation.y = 0.9;
  g.add(clap);
  const board = new THREE.Group();
  board.add(mesh(new THREE.BoxGeometry(0.08, 0.06, 0.008), black, 0, 0, 0));
  const hinge = new THREE.Group();
  hinge.position.set(-0.04, 0.037, 0);
  const st = mesh(new THREE.BoxGeometry(0.08, 0.014, 0.01), toon("#ffffff"), 0.04, 0, 0);
  hinge.add(st);
  board.add(hinge);
  board.position.set(0, -0.2, 0.05);
  clap.userData.arms.r.add(board);
  clap.userData.arms.r.rotation.x = -1.3;
  return {
    group: g,
    update(t) {
      // Actors talk with their hands; the clapper snaps every few seconds.
      a1.userData.arms.l.rotation.x = -0.4 - Math.max(0, Math.sin(t * 2.3)) * 0.6;
      a2.userData.arms.r.rotation.x = -0.4 - Math.max(0, Math.sin(t * 2.3 + 2)) * 0.6;
      a1.userData.head.rotation.x = Math.sin(t * 3) * 0.08;
      a2.userData.head.rotation.x = Math.sin(t * 3 + 1) * 0.08;
      const c = (t % 4) / 4;
      hinge.rotation.z = c < 0.85 ? 0.5 : 0.5 * (1 - (c - 0.85) / 0.05) * (c < 0.9 ? 1 : 0);
      rec.visible = Math.sin(t * 6) > 0;
    },
  };
}

// --- Tokyo: ping pong ---
export function makePingPong() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(1.0, 0.02, 0.6), toon("#b9b3dc"), 0, 0.005, 0));
  const top = toon("#2f5fb0");
  g.add(mesh(new THREE.BoxGeometry(0.56, 0.02, 0.32), top, 0, 0.2, 0));
  g.add(mesh(new THREE.BoxGeometry(0.56, 0.004, 0.006), basic("#ffffff"), 0, 0.211, 0));
  for (const [x, z] of [[-0.28, -0.16], [0.28, -0.16], [-0.28, 0.16], [0.28, 0.16]]) {
    g.add(mesh(new THREE.BoxGeometry(0.004, 0.004, 0.32), basic("#ffffff"), x * 0.99, 0.211, 0));
    g.add(mesh(new THREE.BoxGeometry(0.56, 0.004, 0.004), basic("#ffffff"), 0, 0.211, z * 0.99));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(tube(v(sx * 0.24, 0, sz * 0.13), v(sx * 0.24, 0.19, sz * 0.13), 0.01, 0.01, toon("#5a5a6e"), 6));
  }
  g.add(mesh(new THREE.BoxGeometry(0.008, 0.05, 0.36), toon("#f4f4f8"), 0, 0.235, 0));
  const players = [];
  for (const [sx, shirt, skin, hair] of [[-1, "#ff8f8f", 0, 1], [1, "#ffe07a", 1, 0]]) {
    const p = makeStandingPerson({ shirt, pants: "#2a2a3a", skin, hair });
    p.position.set(sx * 0.42, 0, 0);
    p.rotation.y = -sx * Math.PI / 2;
    const paddle = new THREE.Group();
    paddle.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.008, 12), toon("#e23b3b"), 0, -0.21, 0.02));
    paddle.children[0].rotation.x = Math.PI / 2;
    p.userData.arms.r.add(paddle);
    g.add(p);
    players.push(p);
  }
  const ball = mesh(new THREE.SphereGeometry(0.014, 8, 6), basic("#ffffff"), 0, 0.3, 0);
  g.add(ball);
  return {
    group: g,
    colliders: [
      { type: "box", x: 0, z: 0, hx: 0.3, hz: 0.18 },
      { type: "circle", x: -0.42, z: 0, r: 0.07 },
      { type: "circle", x: 0.42, z: 0, r: 0.07 },
    ],
    reserve: 0.6,
    update(t) {
      const period = 0.9;
      const ph = (t / period) % 2; // 0..1 left→right, 1..2 right→left
      const dirSign = ph < 1 ? 1 : -1;
      const u = ph % 1;
      const x = dirSign * (-0.36 + 0.72 * u);
      // Bounce once on the far half of the table
      const bounceAt = 0.7;
      const y = u < bounceAt
        ? 0.21 + 0.12 * Math.sin((u / bounceAt) * Math.PI) + (1 - u / bounceAt) * 0.04
        : 0.21 + 0.1 * Math.sin(((u - bounceAt) / (1 - bounceAt)) * Math.PI * 0.6);
      ball.position.set(x, y, Math.sin(t * 1.3) * 0.08);
      players.forEach((p, i) => {
        const hitting = (i === 0 ? dirSign < 0 : dirSign > 0) && u > 0.75;
        p.userData.arms.r.rotation.x = -0.9 - (hitting ? (u - 0.75) * 4 : 0);
        p.userData.arms.r.rotation.z = 0.3;
      });
    },
  };
}

// --- Bandung: badminton ---
export function makeBadminton() {
  const g = new THREE.Group();
  const W = 0.7;
  const D = 0.32;
  g.add(makeCourt(W * 2, D * 2, "#3f9f6f", [...rect(W, D), ...rect(W, D * 0.8), [0, -D, 0, D], [-W * 0.3, 0, -W, 0], [W * 0.3, 0, W, 0]]));
  const netMat = toon("#f4f4f8");
  for (const sz of [-1, 1]) g.add(tube(v(0, 0, sz * (D + 0.04)), v(0, 0.32, sz * (D + 0.04)), 0.008, 0.008, toon("#5a5a6e"), 6));
  g.add(mesh(new THREE.BoxGeometry(0.004, 0.1, D * 2 + 0.08), new THREE.MeshBasicMaterial({ color: "#2a2a3a", transparent: true, opacity: 0.45 }), 0, 0.26, 0));
  g.add(mesh(new THREE.BoxGeometry(0.008, 0.012, D * 2 + 0.08), netMat, 0, 0.31, 0));
  const players = [];
  for (const [sx, shirt, skin, extra] of [[-1, "#5d5ef8", 2, { hair: 0 }], [1, "#ff6b9a", 0, { hijab: "#2a2a3a" }]]) {
    const p = makeStandingPerson({ shirt, pants: "#2a2a3a", skin, ...extra });
    p.rotation.y = -sx * Math.PI / 2;
    const racket = new THREE.Group();
    racket.add(tube(v(0, -0.18, 0), v(0, -0.18, 0.12), 0.004, 0.004, toon("#2a2a3a"), 4));
    const head = mesh(new THREE.TorusGeometry(0.035, 0.005, 4, 14), toon("#2a2a3a"), 0, -0.18, 0.16);
    racket.add(head);
    p.userData.arms.r.add(racket);
    g.add(p);
    players.push({ p, sx });
  }
  const shuttle = new THREE.Group();
  shuttle.add(mesh(new THREE.SphereGeometry(0.01, 8, 6), basic("#ffffff")));
  const skirt = mesh(new THREE.ConeGeometry(0.018, 0.035, 8, 1, true), basic("#ffffff"), 0, 0, 0);
  skirt.geometry.translate(0, 0.02, 0);
  shuttle.add(skirt);
  g.add(shuttle);
  return {
    group: g,
    colliders: [
      { type: "box", x: 0, z: 0, hx: 0.03, hz: D + 0.06 },
    ],
    reserve: 0.85,
    update(t) {
      const period = 1.4;
      const ph = (t / period) % 2;
      const dir = ph < 1 ? 1 : -1;
      const u = ph % 1;
      const x0 = -0.5 * dir;
      const x = x0 + dir * u;
      const z = Math.sin(t * 0.9) * 0.12;
      const y = 0.42 + 0.35 * Math.sin(u * Math.PI);
      shuttle.position.set(x, y, z);
      // Cork leads: point the skirt back along the flight
      shuttle.rotation.z = dir * (Math.PI / 2 - (u - 0.5) * 2.2);
      for (const { p, sx } of players) {
        // Shuffle to where the shuttle will land and swing overhead
        const comingToMe = (dir > 0) === (sx > 0);
        p.position.set(sx * 0.5, 0, THREE.MathUtils.lerp(p.position.z, comingToMe ? z : 0, 0.05));
        const swing = comingToMe && u > 0.8 ? (u - 0.8) * 5 : 0;
        p.userData.arms.r.rotation.x = -2.4 + swing * 1.6;
        p.userData.arms.l.rotation.x = -0.6;
      }
    },
  };
}

// --- Aichi: futsal ---
export function makeFutsal() {
  const g = new THREE.Group();
  const W = 0.85;
  const D = 0.5;
  const lines = [...rect(W, D), [0, -D, 0, D]];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const b = ((i + 1) / 16) * Math.PI * 2;
    lines.push([Math.cos(a) * 0.14, Math.sin(a) * 0.14, Math.cos(b) * 0.14, Math.sin(b) * 0.14]);
  }
  for (const sx of [-1, 1]) lines.push(...[[sx * W, -0.2, sx * (W - 0.22), -0.12], [sx * (W - 0.22), -0.12, sx * (W - 0.22), 0.12], [sx * (W - 0.22), 0.12, sx * W, 0.2]]);
  g.add(makeCourt(W * 2, D * 2, "#3f6fbf", lines, "#ff9f5a"));
  // Goals
  const white = toon("#ffffff");
  for (const sx of [-1, 1]) {
    const x = sx * (W + 0.01);
    g.add(tube(v(x, 0, -0.13), v(x, 0.17, -0.13), 0.008, 0.008, white, 6));
    g.add(tube(v(x, 0, 0.13), v(x, 0.17, 0.13), 0.008, 0.008, white, 6));
    g.add(tube(v(x, 0.17, -0.13), v(x, 0.17, 0.13), 0.008, 0.008, white, 6));
    g.add(mesh(new THREE.BoxGeometry(0.08, 0.16, 0.26), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.3 }), x + sx * 0.04, 0.085, 0));
  }
  // Two teams of three (plus keepers)
  const players = [];
  const team = (shirt, sx) => [[0.65, 0], [0.3, -0.22], [0.25, 0.2], [0.05, 0.02]].forEach(([hx, hz], i) => {
    const keeperShirt = sx > 0 ? "#ffe07a" : "#9be3b0";
    const p = makeStandingPerson({
      shirt: i === 0 ? keeperShirt : shirt,
      pants: i === 0 ? "#2a2a3a" : "#ffffff",
      skin: i + (sx > 0 ? 1 : 0),
      hair: i,
    });
    p.userData.home = new THREE.Vector2(sx * hx, hz);
    p.userData.sx = sx;
    p.userData.keeper = i === 0;
    g.add(p);
    players.push(p);
  });
  team("#e23b3b", -1);
  team("#f4f4f8", 1);
  const ball = mesh(new THREE.IcosahedronGeometry(0.025, 1), toon("#ffffff"), 0, 0.03, 0);
  g.add(ball);
  const target = new THREE.Vector2();
  return {
    group: g,
    colliders: [-1, 1].map((sx) => ({ type: "box", x: sx * (W + 0.05), z: 0, hx: 0.05, hz: 0.15 })),
    reserve: 1.1,
    update(t) {
      // The ball wanders around the pitch; players drift toward it from their
      // positions, keepers stay on their line.
      const bx = Math.sin(t * 0.55) * 0.62 + Math.sin(t * 1.7) * 0.1;
      const bz = Math.sin(t * 0.83 + 1) * 0.3;
      ball.position.set(bx, 0.03, bz);
      ball.rotation.z = -t * 6;
      for (const p of players) {
        const h = p.userData.home;
        if (p.userData.keeper) target.set(h.x, THREE.MathUtils.clamp(bz, -0.12, 0.12));
        else target.set(h.x * 0.6 + bx * 0.4, h.y * 0.6 + bz * 0.4);
        p.position.x += (target.x - p.position.x) * 0.06;
        p.position.z += (target.y - p.position.z) * 0.06;
        p.rotation.y = Math.atan2(bx - p.position.x, bz - p.position.z);
        const run = Math.sin(t * 9 + h.x * 10);
        p.userData.arms.l.rotation.x = run * 0.6;
        p.userData.arms.r.rotation.x = -run * 0.6;
      }
    },
  };
}

// ---------------------------------------------------------------------------
// A friend waiting by the road: an original character with a pink wolf cut, a
// mauve hoodie and denim trousers, with a black backpack and a little grey cat. She waves
// at passers-by and the cat's tail flicks.
// ---------------------------------------------------------------------------

export function makeWaitingFriend() {
  const g = new THREE.Group();
  const p = new THREE.Group();
  p.scale.setScalar(1.35);
  g.add(p);

  const skin = toon("#f2c9a6");
  const hair = toon("#f48fbf");
  const jacket = toon("#b98aa6"); // oversized dusty-mauve hoodie
  const purple = toon("#4b2a6b");
  const denim = toon("#4f6fa8");
  const magenta = toon("#d6338f");
  const black = toon("#17151c");

  // Wide denim trousers and magenta sneakers with white soles
  for (const sx of [-1, 1]) {
    p.add(tube(v(sx * 0.032, 0.035, 0), v(sx * 0.03, 0.27, 0), 0.03, 0.026, denim, 8));
    p.add(mesh(new THREE.BoxGeometry(0.048, 0.035, 0.08), magenta, sx * 0.032, 0.022, 0.014));
    p.add(mesh(new THREE.BoxGeometry(0.05, 0.012, 0.084), toon("#f4f4f8"), sx * 0.032, 0.006, 0.014));
  }
  // Oversized hoodie: a roomy body, a deep purple kangaroo pocket and
  // drawstrings, and the hood bunched at the back of the neck
  p.add(mesh(new THREE.CapsuleGeometry(0.064, 0.11, 4, 10), jacket, 0, 0.35, 0));
  p.add(mesh(new THREE.BoxGeometry(0.07, 0.035, 0.01), purple, 0, 0.3, 0.064));
  for (const sx of [-1, 1]) p.add(mesh(new THREE.BoxGeometry(0.005, 0.05, 0.005), purple, sx * 0.014, 0.4, 0.062));
  const hood = mesh(new THREE.SphereGeometry(0.045, 10, 8), jacket, 0, 0.43, -0.04);
  hood.scale.set(1.2, 0.6, 0.8);
  p.add(hood);
  // Glossy black backpack with a purple strap buckle
  p.add(mesh(new THREE.BoxGeometry(0.09, 0.11, 0.05), black, 0, 0.36, -0.08));
  p.add(mesh(new THREE.BoxGeometry(0.07, 0.04, 0.015), purple, 0, 0.33, -0.108));

  // Head: a shaggy pink wolf cut. A full crown, a choppy fringe, and layered
  // spikes that flick out at the sides and run longer down the nape.
  const head = new THREE.Group();
  head.position.set(0, 0.5, 0);
  head.add(mesh(new THREE.SphereGeometry(0.058, 12, 10), skin));
  const crown = mesh(new THREE.SphereGeometry(0.068, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, 0, 0.006, -0.012);
  crown.rotation.x = -0.4;
  head.add(crown);
  const shag = (len, r, x, y, z, tiltX, tiltZ) => {
    const c = mesh(new THREE.ConeGeometry(r, len, 5), hair, x, y, z);
    c.rotation.set(Math.PI + tiltX, 0, tiltZ);
    head.add(c);
  };
  // Choppy fringe across the forehead
  for (const [x, len] of [[-0.036, 0.04], [-0.013, 0.048], [0.012, 0.042], [0.035, 0.046]]) {
    shag(len, 0.016, x, 0.035, 0.05, -0.35, x * 4);
  }
  // Layers around the sides and back, flicking outward and longest at the nape
  for (let i = 0; i < 11; i++) {
    const a = Math.PI * 0.32 + (i / 10) * Math.PI * 1.36; // around from one cheek to the other via the back
    const back = -Math.cos(a); // 1 at the back of the head
    const len = 0.06 + back * 0.05;
    const r = 0.062;
    shag(len, 0.02, Math.sin(a) * r, 0.0 - back * 0.03, Math.cos(a) * r - 0.006,
      -Math.cos(a) * 0.35, Math.sin(a) * 0.45);
  }
  for (const sx of [-1, 1]) {
    head.add(mesh(new THREE.SphereGeometry(0.008, 6, 5), basic("#1c1f30"), sx * 0.02, 0.0, 0.054));
    head.add(mesh(new THREE.SphereGeometry(0.009, 6, 5), toon("#f29a8a"), sx * 0.034, -0.016, 0.046));
  }
  p.add(head);

  // Arms: the left one hangs, the right one waves
  const arm = (sx) => {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.07, 0.43, 0);
    pivot.add(tube(v(0, 0, 0), v(0, -0.16, 0), 0.021, 0.02, jacket, 6));
    pivot.add(mesh(new THREE.SphereGeometry(0.02, 6, 5), skin, 0, -0.175, 0));
    p.add(pivot);
    return pivot;
  };
  const armL = arm(1);
  armL.rotation.z = 0.1;
  const armR = arm(-1);

  // A small grey cat sitting at her feet
  const cat = new THREE.Group();
  cat.position.set(0.17, 0, 0.08);
  cat.rotation.y = -0.5;
  const fur = toon("#9a98a8");
  cat.add(mesh(new THREE.SphereGeometry(0.045, 10, 8), fur, 0, 0.04, 0));
  const catHead = mesh(new THREE.SphereGeometry(0.032, 10, 8), fur, 0, 0.1, 0.012);
  cat.add(catHead);
  for (const sx of [-1, 1]) {
    const ear = mesh(new THREE.ConeGeometry(0.012, 0.025, 4), fur, sx * 0.018, 0.13, 0.01);
    ear.rotation.z = -sx * 0.3;
    cat.add(ear);
    cat.add(mesh(new THREE.SphereGeometry(0.005, 5, 4), basic("#1c1f30"), sx * 0.012, 0.104, 0.04));
  }
  const tail = new THREE.Group();
  tail.position.set(0, 0.02, -0.04);
  tail.add(tube(v(0, 0, 0), v(0.02, 0.08, -0.03), 0.009, 0.007, fur, 6));
  cat.add(tail);
  g.add(cat);

  return {
    group: g,
    colliders: [{ type: "circle", x: 0.05, z: 0, r: 0.18 }],
    reserve: 0.45,
    update(t) {
      armR.rotation.z = -2.4 + Math.sin(t * 5) * 0.35;
      head.rotation.z = Math.sin(t * 1.3) * 0.08;
      tail.rotation.z = Math.sin(t * 2.2) * 0.4;
      catHead.rotation.y = Math.sin(t * 0.7) * 0.5;
    },
  };
}
