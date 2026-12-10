import * as THREE from "three";
import { createPlanet } from "./planet.js";
import { Character } from "./character.js";
import { Input } from "./input.js";
import { FollowCamera } from "./camera.js";

const container = document.getElementById("app");

const scene = new THREE.Scene();
scene.background = new THREE.Color("#0b1026");
scene.fog = new THREE.Fog("#0b1026", 45, 150);

const camera = new THREE.PerspectiveCamera(
  55,
  window.innerWidth / window.innerHeight,
  0.1,
  500
);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

// World
const {
  group: planet,
  radius: R,
  clouds,
  moons,
  update: updateWorld,
  collide,
} = createPlanet();
scene.add(planet);

// Player starts on foot at the top of the planet; the bike is parked on the
// road just ahead. Press F next to it to get on, F again to get off.
const character = new Character();
character.root.scale.setScalar(0.5);
const charPos = new THREE.Vector3(0, 1, 0).multiplyScalar(R);
character.setPosition(charPos);
scene.add(character.root);

const bikePos = new THREE.Vector3(0.15 / R, 1, 0.7 / R).normalize().multiplyScalar(R);
const bikeFacing = new THREE.Vector3(0, 0, 1);
character.parkBike(scene, bikePos, bikePos.clone().normalize(), bikeFacing);

const promptEl = document.getElementById("prompt");

// Shadow light: follows the rider with a tight shadow camera so the shadow is
// crisp. It contributes (almost) no light — the scene lighting stays the same —
// it only drives the shadows drawn on the planet's shadow shell.
const SUN_DIR = new THREE.Vector3(40, 30, 25).normalize();
const shadowLight = new THREE.DirectionalLight("#ffffff", 0.001);
shadowLight.castShadow = true;
shadowLight.shadow.mapSize.set(2048, 2048);
shadowLight.shadow.camera.left = -3;
shadowLight.shadow.camera.right = 3;
shadowLight.shadow.camera.top = 3;
shadowLight.shadow.camera.bottom = -3;
shadowLight.shadow.camera.near = 0.5;
shadowLight.shadow.camera.far = 14;
shadowLight.shadow.bias = -0.0004;
shadowLight.shadow.radius = 3;
scene.add(shadowLight, shadowLight.target);
const sunTangent = new THREE.Vector3();

const RIDER_RADIUS = 0.18;
const WALKER_RADIUS = 0.1;
const PARKED_BIKE_RADIUS = 0.14;
const MOUNT_DISTANCE = 0.6;

const input = new Input();
const followCam = new FollowCamera(camera, {
  distance: 4.0,
  lookHeight: 0.7,
  planetRadius: R,
  minDistance: 4.0,
  maxDistance: 12.0,
});

// Rider state
const charUp = new THREE.Vector3(0, 1, 0);
const facing = new THREE.Vector3(0, 0, 1);
const turnQ = new THREE.Quaternion();

const RIDE_SPEED = 5.0;
const RIDE_TURN = 2.6;
const WALK_SPEED = 1.3;
const WALK_TURN = 3.2;

/** Push `pos` out of a circle on the sphere (used for the parked bike). */
function pushOutOf(pos, center, minDist) {
  const a = pos.angleTo(center);
  const min = minDist / R;
  if (a >= min) return;
  const axis = new THREE.Vector3().crossVectors(center, pos);
  if (axis.lengthSq() < 1e-12) axis.set(1, 0, 0).cross(center);
  axis.normalize();
  pos.copy(center).normalize().applyAxisAngle(axis, min).multiplyScalar(R);
}

/** F: get on the bike when close to it, or get off when riding. */
function toggleBike() {
  if (character.riding) {
    // Park where we are and step off to the left of the bike.
    bikePos.copy(charPos);
    bikeFacing.copy(facing);
    character.parkBike(scene, bikePos, charUp, bikeFacing);
    const left = new THREE.Vector3().crossVectors(charUp, facing).normalize();
    charPos.addScaledVector(left, 0.3).setLength(R);
    collide(charPos, WALKER_RADIUS);
  } else if (charPos.distanceTo(bikePos) < MOUNT_DISTANCE) {
    charPos.copy(bikePos);
    facing.copy(bikeFacing);
    character.mountBike();
  }
}

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  const { fwd, turn } = input.movement();
  if (input.consumePress("KeyF")) toggleBike();
  const riding = character.riding;
  const SPEED = riding ? RIDE_SPEED : WALK_SPEED;
  const TURN = riding ? RIDE_TURN : WALK_TURN;

  charUp.copy(charPos).normalize();

  // Turn the rider's heading around its local up axis.
  // Negative sign: from the behind-the-rider camera, a "right" turn on screen
  // is a negative rotation around the up axis.
  if (turn !== 0) {
    // Reverse steering when backing up on the bike (fwd < 0).
    const steer = riding && fwd < 0 ? -1 : 1;
    turnQ.setFromAxisAngle(charUp, -turn * steer * TURN * dt);
    facing.applyQuaternion(turnQ);
    facing.addScaledVector(charUp, -facing.dot(charUp));
    if (facing.lengthSq() < 1e-8) facing.set(0, 0, 1);
    facing.normalize();
  }

  // Ride along the surface, re-projecting onto the sphere.
  if (fwd !== 0) {
    charPos.addScaledVector(facing, fwd * SPEED * dt);
    charPos.setLength(R);
  }
  // Solid world: slide along houses, trees, lamps, rocks, hills and the waterline.
  collide(charPos, riding ? RIDER_RADIUS : WALKER_RADIUS);
  if (!riding) pushOutOf(charPos, bikePos, PARKED_BIKE_RADIUS + WALKER_RADIUS);

  // "Press F" prompt when standing next to the bike.
  const nearBike = !riding && charPos.distanceTo(bikePos) < MOUNT_DISTANCE;
  promptEl.textContent = riding ? "F  get off bike" : nearBike ? "F  ride bike" : "";
  promptEl.classList.toggle("show", riding || nearBike);

  charUp.copy(charPos).normalize();

  // Keep the heading tangent to the surface — charUp changed while riding over
  // the curvature, so re-project to avoid radial drift (which would push the
  // camera into the planet).
  facing.addScaledVector(charUp, -facing.dot(charUp));
  if (facing.lengthSq() < 1e-8) {
    facing.crossVectors(charUp, new THREE.Vector3(0, 1, 0));
    if (facing.lengthSq() < 1e-8) {
      facing.crossVectors(charUp, new THREE.Vector3(1, 0, 0));
    }
  }
  facing.normalize();

  character.faceDirection(charUp, facing);
  character.setPosition(charPos);
  character.update(dt, fwd * SPEED);

  // Keep the shadow camera centered on the rider, lit from the sun's side.
  sunTangent.copy(SUN_DIR).addScaledVector(charUp, -SUN_DIR.dot(charUp));
  if (sunTangent.lengthSq() < 1e-6) sunTangent.copy(facing);
  sunTangent.normalize();
  shadowLight.target.position.copy(charPos);
  shadowLight.position
    .copy(charPos)
    .addScaledVector(charUp, 7)
    .addScaledVector(sunTangent, 3);
  shadowLight.target.updateMatrixWorld();

  followCam.follow(charPos, charUp, facing, input, dt);

  clouds.rotation.y += dt * 0.02;
  moons.rotation.y += dt * 0.04;
  updateWorld(clock.elapsedTime);

  renderer.render(scene, camera);
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener("resize", onResize);

animate();
