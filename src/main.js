import * as THREE from "three";
import { createPlanet } from "./planet.js";
import { Character } from "./character.js";
import { Input } from "./input.js";
import { FollowCamera } from "./camera.js";
import { JOURNEY } from "./journey.js";
import { isTouchDevice, setupTouchControls } from "./touch.js";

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
// Phones: cap the resolution a bit lower to keep the frame rate up.
renderer.setPixelRatio(Math.min(window.devicePixelRatio, isTouchDevice ? 1.5 : 2));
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
  heightAt,
  normalAt,
  spawn,
  areas,
  road,
} = createPlanet();
scene.add(planet);

// Player starts in Kuningan already riding the white Vespa. F gets off (the
// Vespa stays parked there) and F next to it gets back on.
const character = new Character();
character.root.scale.setScalar(0.5);
const charPos = spawn.pos.clone();
character.setPosition(charPos);
scene.add(character.root);

const bikePos = charPos.clone();
const bikeFacing = spawn.forward.clone();
character.mountBike();

const promptEl = document.getElementById("prompt");

// H (or the button) hides every overlay for a clean view; remembered between visits.
const HUD_KEY = "lpw-hud-hidden";
const hudToggle = document.getElementById("hud-toggle");
function setHudHidden(hidden) {
  document.body.classList.toggle("hud-hidden", hidden);
  hudToggle.textContent = hidden ? "Show HUD" : "Hide HUD";
  hudToggle.setAttribute("aria-label", hidden ? "Show HUD" : "Hide HUD");
  hudToggle.title = hidden ? "Show HUD (H)" : "Hide HUD (H)";
  localStorage.setItem(HUD_KEY, hidden ? "1" : "0");
}
setHudHidden(localStorage.getItem(HUD_KEY) === "1");
hudToggle.addEventListener("click", () => {
  setHudHidden(!document.body.classList.contains("hud-hidden"));
  hudToggle.blur();
});
hudToggle.addEventListener("pointerdown", (e) => e.stopPropagation());
const areaEl = document.getElementById("area");
let currentArea = null;

// Life-journey chapters: a card for the area you're in, and a progress strip.
const chaptersEl = document.getElementById("chapters");
const chapterDots = areas.map((a, k) => {
  if (k > 0) {
    const arrow = document.createElement("span");
    arrow.className = "arrow";
    arrow.textContent = "›";
    chaptersEl.appendChild(arrow);
  }
  const dot = document.createElement("span");
  dot.className = "dot";
  dot.textContent = a.name;
  chaptersEl.appendChild(dot);
  return dot;
});
const showChapter = (name) => {
  const k = areas.findIndex((a) => a.name === name);
  const story = JOURNEY[name];
  areaEl.querySelector(".chapter").textContent = `Chapter ${k + 1} of ${areas.length}`;
  areaEl.querySelector(".place").textContent = name;
  areaEl.querySelector(".years").textContent = story?.years ?? "";
  areaEl.querySelector(".story-title").textContent = story?.title ?? "";
  const ul = areaEl.querySelector(".lines");
  ul.replaceChildren(
    ...(story?.lines ?? []).map((line) => {
      const li = document.createElement("li");
      li.textContent = line;
      return li;
    })
  );
  chapterDots.forEach((d, i) => d.classList.toggle("here", i === k));
  chapterDots[k].classList.add("seen");
};

// Shadow light: follows the rider with a tight shadow camera so the shadow is
// crisp. It contributes (almost) no light — the scene lighting stays the same —
// it only drives the shadows drawn on the planet's shadow shell.
const SUN_DIR = new THREE.Vector3(40, 30, 25).normalize();
const shadowLight = new THREE.DirectionalLight("#ffffff", 0.001);
shadowLight.castShadow = true;
shadowLight.shadow.mapSize.setScalar(isTouchDevice ? 1024 : 2048);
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
const touch = setupTouchControls(input);
input.attachLook(document.getElementById("app"));
const followCam = new FollowCamera(camera, {
  groundAt: (dir) => heightAt(dir),
  distance: 4.0,
  lookHeight: 0.7,
  planetRadius: R,
  minDistance: 4.0,
  maxDistance: 12.0,
});

// Rider state
const charUp = spawn.pos.clone().normalize();
const facing = spawn.forward.clone();
const turnQ = new THREE.Quaternion();

const RIDE_SPEED = 4.2;
const RIDE_TURN = 2.9;
const WALK_SPEED = 1.3;
const WALK_TURN = 3.2;

// Smoothed controls: speed and turning ease in and out instead of snapping,
// so a quick tap of a key (or a small nudge of the stick) is a small change.
let ctrlFwd = 0;
let ctrlTurn = 0;
const approach = (cur, target, rate, dt) => {
  const d = target - cur;
  const step = rate * dt;
  return Math.abs(d) <= step ? target : cur + Math.sign(d) * step;
};

// Steer assist: look a little way ahead and, if the way is blocked, ease the
// heading toward the nearest clear gap (unless you're steering the other way).
const ASSIST_ANGLES = [0.18, 0.36, 0.55, 0.8, 1.1];
const _probe = new THREE.Vector3();
const _heading = new THREE.Vector3();
function blockedAlong(heading, dist, r) {
  for (const k of [0.5, 1]) {
    _probe.copy(charPos).addScaledVector(heading, dist * k).setLength(R);
    if (collide(_probe, r)) return true;
  }
  return false;
}
/** Angle (around charUp) to the nearest clear heading: 0 if straight is clear, null if boxed in. */
function clearHeading(dist, r, prefer) {
  if (!blockedAlong(facing, dist, r)) return 0;
  for (const a of ASSIST_ANGLES) {
    for (const sgn of prefer >= 0 ? [1, -1] : [-1, 1]) {
      _heading.copy(facing).applyAxisAngle(charUp, a * sgn);
      if (!blockedAlong(_heading, dist, r)) return a * sgn;
    }
  }
  return null;
}
const _prevPos = new THREE.Vector3();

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

/** A surface point (length R) lifted onto the terrain. */
function onGround(pos, out = new THREE.Vector3()) {
  const dir = out.copy(pos).normalize();
  return dir.multiplyScalar(R + heightAt(dir));
}
const groundPos = new THREE.Vector3();
const groundUp = spawn.pos.clone().normalize(); // smoothed terrain normal, for tilting
const _n = new THREE.Vector3();
const _f = new THREE.Vector3();

/** F: get on the bike when close to it, or get off when riding. */
function toggleBike() {
  if (character.riding) {
    // Park where we are and step off to the left of the bike.
    bikePos.copy(charPos);
    bikeFacing.copy(facing);
    const bikeUp = normalAt(charUp);
    const bikeFwd = bikeFacing.clone().addScaledVector(bikeUp, -bikeFacing.dot(bikeUp)).normalize();
    character.parkBike(scene, onGround(bikePos), bikeUp, bikeFwd);
    const left = new THREE.Vector3().crossVectors(charUp, facing).normalize();
    charPos.addScaledVector(left, 0.3).setLength(R);
    collide(charPos, WALKER_RADIUS);
  } else if (charPos.distanceTo(bikePos) < MOUNT_DISTANCE) {
    charPos.copy(bikePos);
    facing.copy(bikeFacing);
    character.mountBike();
  }
}

// Autopilot: at the start the Vespa rides the road by itself at a steady,
// unhurried pace (time to read each chapter). F takes over (free roam),
// R hands control back to the autopilot from the nearest point of the road.
// Slow down through each city so there's time to read its chapter card and
// look around, then pick up a little speed on the road to the next one.
const AUTO_SPEED_CITY = 0.65;
const AUTO_SPEED_ROAD = 1.6;
let autoSpeed = 0;
// A brief beat at the start before setting off (the Kuningan card stays up
// until Tokyo anyway, so there's plenty of time to read it on the way).
let autoStartDelay = 1;
const AUTO_LANE = 0.2; // keep to the left lane (Indonesia and Japan drive on the left)
const ROAD_N = road.dirs.length;
let autopilot = true;
let roadS = 0; // position along the road, in road samples
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
function roadPoint(s, out) {
  const w = ((s % ROAD_N) + ROAD_N) % ROAD_N;
  const i0 = Math.floor(w);
  const i1 = (i0 + 1) % ROAD_N;
  const f = w - i0;
  _a.copy(road.dirs[i0]).lerp(road.dirs[i1], f).normalize();
  _b.copy(road.sides[i0]).lerp(road.sides[i1], f).normalize();
  return out.copy(_a).addScaledVector(_b, AUTO_LANE / R).normalize().multiplyScalar(R);
}
function nearestRoadS(pos) {
  let best = -2;
  let idx = 0;
  const d = pos.clone().normalize();
  for (let i = 0; i < ROAD_N; i++) {
    const c = road.dirs[i].dot(d);
    if (c > best) { best = c; idx = i; }
  }
  return idx;
}
const autoTarget = new THREE.Vector3();
const autoAhead = new THREE.Vector3();

// End card: rolling out of Yokohama finishes the journey (so far).
const finaleEl = document.getElementById("finale");
const finaleOpen = () => finaleEl.classList.contains("show");
let finaleShown = false;
function openFinale() {
  finaleShown = true;
  finaleEl.querySelector(".visited").replaceChildren(
    ...areas.map((a, k) => {
      const span = document.createElement("span");
      const seen = chapterDots[k].classList.contains("seen");
      span.className = seen ? "yes" : "";
      span.textContent = `${seen ? "★" : "☆"} ${a.name}`;
      return span;
    })
  );
  finaleEl.classList.add("show");
}
function rideAgain() {
  finaleEl.classList.remove("show");
  if (!autopilot && character.riding) {
    autopilot = true;
    roadS = nearestRoadS(charPos);
  }
  // Show it again at the end of the next lap, not straight away.
  setTimeout(() => (finaleShown = false), 20000);
}
function exploreFreely() {
  finaleEl.classList.remove("show");
  autopilot = false;
  setTimeout(() => (finaleShown = false), 20000);
}
finaleEl.querySelector(".again").addEventListener("click", rideAgain);
finaleEl.querySelector(".explore").addEventListener("click", exploreFreely);
finaleEl.addEventListener("pointerdown", (e) => e.stopPropagation());
window.addEventListener("keydown", (e) => {
  if (!finaleOpen() || e.repeat) return;
  if (e.code === "Enter" || e.code === "Escape" || e.code === "KeyR") rideAgain();
  else if (e.code === "KeyF") exploreFreely();
  else return;
  // Don't let the same key also act in the game (F would get off the Vespa).
  input.pressed.delete(e.code);
});

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  // Nothing moves while the end card is up.
  const blocked = finaleOpen();
  let { fwd, turn } = blocked ? { fwd: 0, turn: 0 } : input.movement();
  if (blocked) input.pressed.clear();
  // Steering yourself snaps the camera back behind the rider.
  const steering = !autopilot && (fwd !== 0 || turn !== 0);
  if (input.consumePress("KeyF")) {
    if (autopilot) autopilot = false; // take the handlebars, still on the Vespa
    else toggleBike();
  }
  if (input.consumePress("KeyH")) setHudHidden(!document.body.classList.contains("hud-hidden"));
  if (input.consumePress("KeyR") && character.riding && !autopilot) {
    autopilot = true;
    roadS = nearestRoadS(charPos);
  }
  const riding = character.riding;
  if (autopilot) {
    // Advance along the road at a constant speed and steer toward a point ahead.
    const segLen = road.dirs[Math.floor(roadS) % ROAD_N].angleTo(road.dirs[(Math.floor(roadS) + 1) % ROAD_N]) * R;
    autoStartDelay = Math.max(0, autoStartDelay - dt);
    const targetSpeed =
      blocked || autoStartDelay > 0 ? 0 : currentArea ? AUTO_SPEED_CITY : AUTO_SPEED_ROAD;
    autoSpeed += (targetSpeed - autoSpeed) * (1 - Math.exp(-2.5 * dt));
    roadS = (roadS + (autoSpeed * dt) / segLen) % ROAD_N;
    roadPoint(roadS, autoTarget);
    // Glide onto the lane (smoothly, in case we were just handed back control).
    charPos.lerp(autoTarget, 1 - Math.exp(-6 * dt)).setLength(R);
    roadPoint(roadS + 3, autoAhead);
    autoAhead.sub(charPos);
    charUp.copy(charPos).normalize();
    autoAhead.addScaledVector(charUp, -autoAhead.dot(charUp)).normalize();
    facing.lerp(autoAhead, 1 - Math.exp(-8 * dt)).normalize();
    fwd = autoSpeed / RIDE_SPEED;
    turn = 0;
  }
  const SPEED = riding ? RIDE_SPEED : WALK_SPEED;
  const TURN = riding ? RIDE_TURN : WALK_TURN;

  charUp.copy(charPos).normalize();

  if (autopilot) {
    ctrlFwd = fwd;
    ctrlTurn = 0;
  } else {
    // The Vespa gathers speed gently and brakes quicker; walking is snappier.
    const speedingUp = Math.abs(fwd) > Math.abs(ctrlFwd) && Math.sign(fwd) !== -Math.sign(ctrlFwd);
    const rate = riding ? (speedingUp ? 1.6 : 3.5) : speedingUp ? 5 : 8;
    ctrlFwd = approach(ctrlFwd, fwd, rate, dt);
    ctrlTurn = approach(ctrlTurn, turn, turn === 0 ? 9 : 5, dt);
    fwd = ctrlFwd;
    turn = ctrlTurn;

    // Steer assist when heading forward into something.
    if (fwd > 0.05) {
      const r = riding ? RIDER_RADIUS : WALKER_RADIUS;
      const lookahead = riding ? 0.35 + fwd * SPEED * 0.22 : 0.4;
      // Turning right is a negative angle around charUp.
      const prefer = turn !== 0 ? -turn : 0;
      const gap = clearHeading(lookahead, r, prefer);
      if (gap === null) {
        // Boxed in ahead: ease off rather than ram it.
        ctrlFwd = approach(ctrlFwd, 0.25, 4, dt);
        fwd = ctrlFwd;
      } else if (gap !== 0 && !(Math.abs(turn) > 0.5 && Math.sign(gap) === Math.sign(turn))) {
        const step = Math.sign(gap) * Math.min(Math.abs(gap), (riding ? 2.0 : 3.0) * dt);
        facing.applyAxisAngle(charUp, step);
      }
    }
  }
  _prevPos.copy(charPos);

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
  if (fwd !== 0 && !autopilot) {
    charPos.addScaledVector(facing, fwd * SPEED * dt);
    charPos.setLength(R);
  }
  // Solid world: slide along houses, trees, lamps, rocks, hills and the waterline.
  if (!autopilot && collide(charPos, riding ? RIDER_RADIUS : WALKER_RADIUS) && fwd !== 0) {
    // Lose the speed you couldn't use, so pushing into a wall doesn't keep
    // you at full throttle (and launch you off when you slip past it).
    const wanted = Math.abs(fwd) * SPEED * dt;
    const got = charPos.distanceTo(_prevPos);
    const keep = THREE.MathUtils.clamp(got / wanted, 0.3, 1);
    ctrlFwd *= keep;
    fwd = ctrlFwd;
  }
  if (!riding) pushOutOf(charPos, bikePos, PARKED_BIKE_RADIUS + WALKER_RADIUS);

  // "Press F" prompt when standing next to the bike.
  const nearBike = !riding && charPos.distanceTo(bikePos) < MOUNT_DISTANCE;
  promptEl.textContent = autopilot
    ? "Autopilot  ·  F  free roam"
    : riding
      ? "F  get off Vespa  ·  R  autopilot"
      : nearBike
        ? "F  ride Vespa"
        : "";
  // Touch: the same actions as on-screen buttons, joystick only in free roam.
  touch.setActions(
    autopilot
      ? [{ code: "KeyF", label: "Free roam" }]
      : riding
        ? [{ code: "KeyF", label: "Get off" }, { code: "KeyR", label: "Autopilot" }]
        : nearBike
          ? [{ code: "KeyF", label: "Ride Vespa" }]
          : []
  );
  touch.setJoystick(!autopilot && !blocked);
  promptEl.classList.toggle("show", riding || nearBike);

  // Area banner: the name of the area you're in, if any.
  let area = null;
  for (const a of areas) {
    if (charPos.angleTo(a.dir) * R < 2.6) area = a.name;
  }
  // The card stays up after you leave a city, until the next city replaces it,
  // so there's the whole ride in between to finish reading.
  if (area !== currentArea) {
    if (currentArea === "Yokohama" && !area && !finaleShown) openFinale();
    currentArea = area;
    if (area) {
      showChapter(area);
      areaEl.classList.add("show");
    }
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

  // Stand on the terrain, leaning with the slope (smoothed so bumps don't jitter).
  onGround(charPos, groundPos);
  normalAt(charUp, _n).lerp(charUp, 0.35).normalize();
  groundUp.lerp(_n, 1 - Math.exp(-10 * dt)).normalize();
  _f.copy(facing).addScaledVector(groundUp, -facing.dot(groundUp)).normalize();
  character.faceDirection(groundUp, _f);
  character.setPosition(groundPos);
  character.update(dt, fwd * SPEED);

  // Keep the shadow camera centered on the rider, lit from the sun's side.
  sunTangent.copy(SUN_DIR).addScaledVector(charUp, -SUN_DIR.dot(charUp));
  if (sunTangent.lengthSq() < 1e-6) sunTangent.copy(facing);
  sunTangent.normalize();
  shadowLight.target.position.copy(groundPos);
  shadowLight.position
    .copy(groundPos)
    .addScaledVector(charUp, 7)
    .addScaledVector(sunTangent, 3);
  shadowLight.target.updateMatrixWorld();

  followCam.follow(groundPos, charUp, facing, input, dt, { steering, speed: fwd * SPEED });

  clouds.rotation.y += dt * 0.02;
  moons.rotation.y += dt * 0.04;
  updateWorld(clock.elapsedTime, groundPos);

  renderer.render(scene, camera);
}

// On tall (portrait) screens widen the vertical FOV so the sides of the road
// stay in view, as if the screen were at least 3:4.
const BASE_FOV = camera.fov;
function fitFov() {
  const minAspect = 0.75;
  if (camera.aspect >= minAspect) {
    camera.fov = BASE_FOV;
    return;
  }
  const halfH = Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2)) * (minAspect / camera.aspect);
  camera.fov = Math.min(95, THREE.MathUtils.radToDeg(2 * Math.atan(halfH)));
}
fitFov();
camera.updateProjectionMatrix();

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  fitFov();
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener("resize", onResize);

animate();






