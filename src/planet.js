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

/** Rotate an object so its local +Y axis points along the given direction. */
function orientToSurface(obj, dir) {
  obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
}

function makeTree(rng) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.13, 0.7, 8),
    makeToon("#c9986b")
  );
  trunk.position.y = 0.35;
  g.add(trunk);

  if (rng() < 0.5) {
    // Pine
    const l1 = new THREE.Mesh(
      new THREE.ConeGeometry(0.48, 0.8, 8),
      makeToon("#5fae80")
    );
    l1.position.y = 0.85;
    const l2 = new THREE.Mesh(
      new THREE.ConeGeometry(0.34, 0.6, 8),
      makeToon("#6fbf8f")
    );
    l2.position.y = 1.25;
    g.add(l1, l2);
  } else {
    // Round leafy tree
    const blob = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.45, 0),
      makeToon("#6fbf8f")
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
    makeToon("#c9c2d4")
  );
  rock.scale.y = 0.7 + rng() * 0.4;
  return rock;
}

function makeFlower(color) {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.026, 0.42, 6),
    makeToon("#6fbf8f")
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
  const bodyColors = ["#f7ead1", "#f6c9cf", "#cfe3f7", "#d8f0d0", "#f6e0c0"];
  const roofColors = ["#f0a08e", "#e07a5f", "#7f9fc0", "#e8b45f", "#c98aa0"];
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
    makeToon("#b98a6a")
  );
  door.position.set(0, 0.27, 0.56);
  g.add(door);

  const win = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.24, 0.05),
    makeToon("#cfe7f7")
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

export function createPlanet() {
  const group = new THREE.Group();

  // Ground
  const ground = new THREE.Mesh(
    new THREE.SphereGeometry(R, 64, 64),
    makeToon("#8fd6a6")
  );
  group.add(ground);

  // Atmosphere rim glow (fresnel)
  const atmosphere = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.05, 64, 64),
    new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color("#cfe9ff") } },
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

  // Trees
  const trees = new THREE.Group();
  for (let i = 0; i < 12; i++) {
    const dir = randomDirection(rng);
    const tree = makeTree(rng);
    orientToSurface(tree, dir);
    tree.position.copy(dir).multiplyScalar(R);
    trees.add(tree);
  }
  group.add(trees);

  // Rocks
  const rocks = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const dir = randomDirection(rng);
    const rock = makeRock(rng);
    orientToSurface(rock, dir);
    rock.position.copy(dir).multiplyScalar(R);
    rocks.add(rock);
  }
  group.add(rocks);

  // Flowers
  const flowerColors = ["#f6b8cf", "#f8d98a", "#f6c8a0", "#d9b8f0", "#ffffff"];
  const flowers = new THREE.Group();
  for (let i = 0; i < 18; i++) {
    const dir = randomDirection(rng);
    const flower = makeFlower(flowerColors[i % flowerColors.length]);
    orientToSurface(flower, dir);
    flower.position.copy(dir).multiplyScalar(R);
    flowers.add(flower);
  }
  group.add(flowers);

  // Houses (5 varied)
  for (let i = 0; i < 5; i++) {
    const dir = randomDirection(rng);
    const house = makeHouse(rng);
    orientToSurface(house, dir);
    house.position.copy(dir).multiplyScalar(R);
    group.add(house);
  }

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
    makeToon("#f2e3c4")
  );
  moon1.position.set(18, 8, -4);
  const moon2 = new THREE.Mesh(
    new THREE.SphereGeometry(0.5, 16, 16),
    makeToon("#e6d4f0")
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

