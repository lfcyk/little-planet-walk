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

  // --- Joystick
  const stick = root.querySelector(".stick");
  const knob = root.querySelector(".knob");
  const RADIUS = 48;
  let stickId = null;
  let origin = null;
  const moveKnob = (dx, dy) => {
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      dx *= RADIUS / len;
      dy *= RADIUS / len;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    // Small dead zone so a resting thumb doesn't creep.
    const dead = (v) => (Math.abs(v) < 0.15 ? 0 : v);
    input.touchTurn = dead(dx / RADIUS);
    input.touchFwd = dead(-dy / RADIUS);
  };
  const release = () => {
    stickId = null;
    knob.style.transform = "";
    input.touchTurn = 0;
    input.touchFwd = 0;
  };
  stick.addEventListener("pointerdown", (e) => {
    stickId = e.pointerId;
    const r = stick.getBoundingClientRect();
    origin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    try {
      stick.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic or already-released pointer: fine, we still track it.
    }
    moveKnob(e.clientX - origin.x, e.clientY - origin.y);
    e.preventDefault();
  });
  stick.addEventListener("pointermove", (e) => {
    if (e.pointerId === stickId) moveKnob(e.clientX - origin.x, e.clientY - origin.y);
  });
  stick.addEventListener("pointerup", release);
  stick.addEventListener("pointercancel", release);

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
  const end = (e) => {
    touches.delete(e.pointerId);
    if (touches.size < 2) lastPinch = null;
  };
  app.addEventListener("pointerup", end);
  app.addEventListener("pointercancel", end);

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
      stick.classList.toggle("show", visible);
      if (!visible && stickId !== null) release();
    },
  };
}
