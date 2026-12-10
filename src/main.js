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
container.appendChild(renderer.domElement);

// World
const { group: planet, radius: R, clouds, moons, update: updateWorld } = createPlanet();
scene.add(planet);

// Rider (starts at the top of the planet).
const character = new Character();
character.root.scale.setScalar(0.5);
const charPos = new THREE.Vector3(0, 1, 0).multiplyScalar(R);
character.setPosition(charPos);
scene.add(character.root);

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

const SPEED = 5.0;
const TURN = 2.6;

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  const { fwd, turn } = input.movement();

  charUp.copy(charPos).normalize();

  // Turn the rider's heading around its local up axis.
  // Negative sign: from the behind-the-rider camera, a "right" turn on screen
  // is a negative rotation around the up axis.
  if (turn !== 0) {
    // Reverse steering when backing up (fwd < 0).
    const steer = fwd < 0 ? -1 : 1;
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
