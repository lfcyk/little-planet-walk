import * as THREE from "three";
import { makeToon } from "./toon.js";

const R = 4;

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
  return new THREE.Vector3(
    s * Math.cos(theta),
    u,
    s * Math.sin(theta)
  ).normalize();
}

/** Random unit direction that avoids the sea (keeps objects off the water). */
function randomDirectionAvoiding(rng, seaDir, minAngle) {
  for (let i = 0; i < 60; i++) {
    const d = randomDirection(rng);
    if (d.angleTo(seaDir) > minAngle) return d;
  }
  return randomDirection(rng);
}

/** Rotate an object so its local +Y axis points along the given direction. */
function orientToSurface(obj, dir) {
  obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
}

function makeTree(rng) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.13, 0.7, 8),
    makeToon("#4a4bd0")
  );
  trunk.position.y = 0.35;
  g.add(trunk);

  if (rng() < 0.5) {
    // Pine
    const l1 = new THREE.Mesh(
      new THREE.ConeGeometry(0.48, 0.8, 8),
      makeToon("#8d86ff")
    );
    l1.position.y = 0.85;
    const l2 = new THREE.Mesh(
      new THREE.ConeGeometry(0.34, 0.6, 8),
      makeToon("#a89dff")
    );
    l2.position.y = 1.25;
    g.add(l1, l2);
  } else {
    // Round leafy tree
    const blob = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.45, 0),
      makeToon("#a89dff")
    );
    blob.position.y = 0.95;
    blob.scale.set(1, 0.9, 1);
    g.add(blob);
  }
  return g;
}

function makeRock(rng) {
  const rock = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.2 + rng() * 0.35, 0),
    makeToon("#6a6bd0")
  );
  rock.scale.y = 0.7 + rng() * 0.4;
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
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 10, 10),
    makeToon(color)
  );
  head.position.y = 0.47;
  g.add(head);
  return g;
}

function makeHouse(rng) {
  const bodyColors = ["#9a8bff", "#7fb4ff", "#c9a0ff", "#8d7bff", "#6e7fff"];
  const roofColors = ["#3f3f9e", "#5d5ef8", "#4a6bd0", "#7a5bff", "#2e3b8a"];
  const g = new THREE.Group();

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 1.0, 1.1),
    makeToon(bodyColors[Math.floor(rng() * bodyColors.length)])
  );
  body.position.y = 0.5;
  g.add(body);

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(1.0, 0.85, 4),
    makeToon(roofColors[Math.floor(rng() * roofColors.length)])
  );
  roof.position.y = 1.3;
  roof.rotation.y = Math.PI / 4;
  g.add(roof);

  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 0.54, 0.05),
    makeToon("#2e3b8a")
  );
  door.position.set(0, 0.27, 0.56);
  g.add(door);

  const win = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.24, 0.05),
    makeToon("#9bd0ff")
  );
  win.position.set(0.36, 0.62, 0.56);
  g.add(win);

  g.scale.setScalar(0.9 + rng() * 0.35);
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

/** An irregular sea blob "draped" onto the planet's surface. */
function makeSeaBlob(baseR, color, phases, radius) {
  const shape = new THREE.Shape();
  const n = 48;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r =
      baseR *
      (0.9 +
        0.08 * Math.sin(2 * a + phases.p1) +
        0.05 * Math.sin(4 * a + phases.p2) +
        0.03 * Math.sin(7 * a + phases.p3));
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape, 64);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const v = new THREE.Vector3(x, y, R).normalize().multiplyScalar(radius);
    pos.setXYZ(i, v.x, v.y, v.z);
  }

  // Flat, unlit color so the water clearly differs from the shaded planet.
  return new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(color),
      side: THREE.DoubleSide,
    })
  );
}

function makeSea(seaDir, rng) {
  const g = new THREE.Group();
  const phases = {
    p1: rng() * Math.PI * 2,
    p2: rng() * Math.PI * 2,
    p3: rng() * Math.PI * 2,
  };

  const shore = makeSeaBlob(11.0, "#9fc4ff", phases, R + 0.015);
  const sea = makeSeaBlob(10.0, "#8DB4FF", phases, R + 0.025);
  shore.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), seaDir);
  sea.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), seaDir);
  g.add(shore, sea);

  return g;
}

function makeRoad(route) {
  const half = 0.4; // road half-width (units)
  const pts = route.map((d) => d.clone().multiplyScalar(R));
  const curve = new THREE.CatmullRomCurve3(pts);
  const dirs = curve.getPoints(route.length * 60).map((s) => s.clone().normalize());

  const positions = [];
  const indices = [];
  for (let i = 0; i < dirs.length; i++) {
    const dir = dirs[i];
    const prev = dirs[Math.max(i - 1, 0)];
    const next = dirs[Math.min(i + 1, dirs.length - 1)];

    const tan = next.clone().sub(prev);
    tan.addScaledVector(dir, -tan.dot(dir));
    if (tan.lengthSq() < 1e-10) {
      tan.crossVectors(dir, new THREE.Vector3(0, 1, 0));
      if (tan.lengthSq() < 1e-10) tan.crossVectors(dir, new THREE.Vector3(1, 0, 0));
    }
    tan.normalize();

    const side = new THREE.Vector3().crossVectors(dir, tan).normalize();
    const l = dir.clone().addScaledVector(side, -half / R).normalize().multiplyScalar(R + 0.02);
    const r = dir.clone().addScaledVector(side, half / R).normalize().multiplyScalar(R + 0.02);
    positions.push(l.x, l.y, l.z, r.x, r.y, r.z);
  }

  for (let i = 0; i < dirs.length - 1; i++) {
    const a = i * 2;
    const b = i * 2 + 1;
    const c = (i + 1) * 2;
    const d = (i + 1) * 2 + 1;
    indices.push(a, b, c, b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);

  return new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color("#8DB4FF"),
      side: THREE.DoubleSide,
    })
  );
}

function makeHills(rng, seaDir, seaExclude) {
  const g = new THREE.Group();
  const mat = makeToon("#6e6fff");
  for (let i = 0; i < 6; i++) {
    const dir = randomDirectionAvoiding(rng, seaDir, seaExclude);
    const hill = new THREE.Mesh(
      new THREE.SphereGeometry(0.5 + rng() * 0.5, 16, 16),
      mat
    );
    hill.scale.y = 0.4;
    orientToSurface(hill, dir);
    hill.position.copy(dir).multiplyScalar(R - 0.15);
    g.add(hill);
  }
  return g;
}

function makePathSegment(p0, p1, width, mat) {
  const mid = new THREE.Vector3().copy(p0).add(p1).normalize();
  const len = new THREE.Vector3().subVectors(p1, p0).length() * R;

  const tan = new THREE.Vector3().subVectors(p1, p0);
  tan.addScaledVector(mid, -tan.dot(mid));
  tan.normalize();
  const side = new THREE.Vector3().crossVectors(tan, mid).normalize();

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, len), mat);
  const m = new THREE.Matrix4().makeBasis(side, tan, mid);
  mesh.quaternion.setFromRotationMatrix(m);
  mesh.position.copy(mid).multiplyScalar(R + 0.02);
  return mesh;
}

export function createPlanet() {
  const group = new THREE.Group();

  // Ground
  const ground = new THREE.Mesh(
    new THREE.SphereGeometry(R, 64, 64),
    makeToon("#5D5EF8")
  );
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

  // Sea center (kept away from the spawn point at the top).
  const spawn = new THREE.Vector3(0, 1, 0);
  let seaDir;
  do {
    seaDir = randomDirection(rng);
  } while (seaDir.angleTo(spawn) < 1.4);
  const seaExclude = Math.atan((11.0 * 1.1) / R) + 0.08;

  // Trees
  const trees = new THREE.Group();
  for (let i = 0; i < 12; i++) {
    const dir = randomDirectionAvoiding(rng, seaDir, seaExclude);
    const tree = makeTree(rng);
    orientToSurface(tree, dir);
    tree.position.copy(dir).multiplyScalar(R);
    trees.add(tree);
  }
  group.add(trees);

  // Rocks
  const rocks = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const dir = randomDirectionAvoiding(rng, seaDir, seaExclude);
    const rock = makeRock(rng);
    orientToSurface(rock, dir);
    rock.position.copy(dir).multiplyScalar(R);
    rocks.add(rock);
  }
  group.add(rocks);

  // Flowers
  const flowerColors = ["#b18bff", "#7fc4ff", "#9bd0ff", "#ff9bd0", "#c8a0ff"];
  const flowers = new THREE.Group();
  for (let i = 0; i < 18; i++) {
    const dir = randomDirectionAvoiding(rng, seaDir, seaExclude);
    const flower = makeFlower(flowerColors[i % flowerColors.length]);
    orientToSurface(flower, dir);
    flower.position.copy(dir).multiplyScalar(R);
    flowers.add(flower);
  }
  group.add(flowers);

  // Houses (5 varied); the road crosses through each house.
  const roadWaypoints = [new THREE.Vector3(0, 1, 0)]; // spawn
  for (let i = 0; i < 5; i++) {
    const dir = randomDirectionAvoiding(rng, seaDir, seaExclude);
    roadWaypoints.push(dir.clone());
    const house = makeHouse(rng);
    orientToSurface(house, dir);
    house.position.copy(dir).multiplyScalar(R);
    group.add(house);
  }

  // Sea
  group.add(makeSea(seaDir, rng));

  // Terrain
  group.add(makeHills(rng, seaDir, seaExclude));

  // Road: one thick line through in front of every house
  group.add(makeRoad(roadWaypoints));

  // Clouds (drift slowly around the planet)
  const clouds = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const dir = randomDirection(rng);
    const cloud = makeCloud();
    orientToSurface(cloud, dir);
    cloud.position.copy(dir).multiplyScalar(R + 1.2);
    clouds.add(cloud);
  }
  group.add(clouds);

  // Moons (orbit slowly)
  const moons = new THREE.Group();
  const moon1 = new THREE.Mesh(
    new THREE.SphereGeometry(0.9, 20, 20),
    makeToon("#c9c2ff")
  );
  moon1.position.set(18, 8, -4);
  const moon2 = new THREE.Mesh(
    new THREE.SphereGeometry(0.5, 16, 16),
    makeToon("#a8b8e8")
  );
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

  // Stars
  group.add(makeStars());

  // Lighting (soft, even — flat design)
  const hemi = new THREE.HemisphereLight("#ffffff", "#e8e2d8", 1.25);
  group.add(hemi);
  const sunLight = new THREE.DirectionalLight("#fff6e0", 0.75);
  sunLight.position.set(40, 30, 25);
  group.add(sunLight);

  return { group, radius: R, clouds, moons };
}

