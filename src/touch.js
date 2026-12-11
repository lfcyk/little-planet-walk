/**
 * On-screen controls for phones and tablets: a joystick to steer in free
 * roam, action buttons that mirror the F / R keys, and pinch to zoom.
 */
export const isTouchDevice =
  typeof window !== "undefined" &&
  // Primary pointer is a finger (phones/tablets), not a touchscreen laptop with a mouse.
  window.matchMedia("(pointer: coarse)").matches;

export function setupTouchControls(input) {
  const root = document.getElementById("touch");
  if (!isTouchDevice) return { setActions() {}, setJoystick() {} };
  document.body.classList.add("touch");

  // --- Joystick: touch anywhere in the lower-left zone and the stick
  // appears under your thumb, so you never miss it while watching the road.
  const zone = root.querySelector(".stick-zone");
  const stick = root.querySelector(".stick");
  const knob = root.querySelector(".knob");
  const RADIUS = 56;
  const DEAD = 0.12;
  let stickId = null;
  let origin = null;
  // Dead zone, then a curve: small pushes are gentle, a full push is full speed.
  const shape = (v) => {
    const a = Math.abs(v);
    if (a < DEAD) return 0;
    const t = (a - DEAD) / (1 - DEAD);
    return Math.sign(v) * t * t * (0.4 + 0.6 * t);
  };
  const moveKnob = (dx, dy) => {
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      dx *= RADIUS / len;
      dy *= RADIUS / len;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    input.touchTurn = shape(dx / RADIUS);
    input.touchFwd = shape(-dy / RADIUS);
  };
  const release = () => {
    stickId = null;
    knob.style.transform = "";
    stick.style.left = "";
    stick.style.top = "";
    stick.classList.remove("active");
    input.touchTurn = 0;
    input.touchFwd = 0;
  };
  zone.addEventListener("pointerdown", (e) => {
    if (stickId !== null) return;
    stickId = e.pointerId;
    const z = zone.getBoundingClientRect();
    const half = stick.offsetWidth / 2;
    // Centre the stick on the thumb, kept fully inside the zone.
    const x = Math.min(Math.max(e.clientX, z.left + half), z.right - half);
    const y = Math.min(Math.max(e.clientY, z.top + half), z.bottom - half);
    stick.style.left = `${x - z.left - half}px`;
    stick.style.top = `${y - z.top - half}px`;
    stick.classList.add("active");
    origin = { x, y };
    try {
      zone.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic or already-released pointer: fine, we still track it.
    }
    moveKnob(e.clientX - origin.x, e.clientY - origin.y);
    e.preventDefault();
  });
  zone.addEventListener("pointermove", (e) => {
    if (e.pointerId === stickId) moveKnob(e.clientX - origin.x, e.clientY - origin.y);
  });
  const end = (e) => {
    if (e.pointerId === stickId) release();
  };
  zone.addEventListener("pointerup", end);
  zone.addEventListener("pointercancel", end);

  // --- Action buttons (labels set every frame from the game state)
  const buttons = [...root.querySelectorAll(".action")];
  for (const b of buttons) {
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      if (b.dataset.code) input.press(b.dataset.code);
    });
  }

  // --- Pinch to zoom on the canvas
  const app = document.getElementById("app");
  const touches = new Map();
  let lastPinch = null;
  app.addEventListener("pointerdown", (e) => touches.set(e.pointerId, e));
  app.addEventListener("pointermove", (e) => {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, e);
    if (touches.size === 2) {
      const [a, b] = [...touches.values()];
      const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (lastPinch !== null) input.addZoom((lastPinch - d) * 4);
      lastPinch = d;
    }
  });
  const endPinch = (e) => {
    touches.delete(e.pointerId);
    if (touches.size < 2) lastPinch = null;
  };
  app.addEventListener("pointerup", endPinch);
  app.addEventListener("pointercancel", endPinch);

  let lastKey = "";
  return {
    /** actions: [{ code, label }], at most two. */
    setActions(actions) {
      const key = actions.map((a) => a.code + a.label).join("|");
      if (key === lastKey) return;
      lastKey = key;
      buttons.forEach((b, i) => {
        const a = actions[i];
        b.classList.toggle("show", !!a);
        if (a) {
          b.dataset.code = a.code;
          b.textContent = a.label;
        } else {
          delete b.dataset.code;
        }
      });
    },
    /** The joystick only matters when you steer yourself. */
    setJoystick(visible) {
      zone.classList.toggle("show", visible);
      if (!visible && stickId !== null) release();
    },
  };
}
