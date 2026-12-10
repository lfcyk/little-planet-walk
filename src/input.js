export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set(); // keys pressed since the last consumePress()
    this.wheelDelta = 0;
    // Analog values from the on-screen joystick (touch devices), -1..1.
    this.touchFwd = 0;
    this.touchTurn = 0;
    // Drag-to-look (radians accumulated since the last consumeLook()).
    this.lookDX = 0;
    this.lookDY = 0;
    this.lookPointers = new Map(); // pointerId -> last {x, y}

    this.onKeyDown = (e) => {
      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(
          e.code
        )
      ) {
        e.preventDefault();
      }
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    };

    this.onKeyUp = (e) => this.keys.delete(e.code);

    this.onWheel = (e) => {
      this.wheelDelta += e.deltaY;
    };

    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("wheel", this.onWheel, { passive: true });
  }

  get forward() {
    return this.keys.has("KeyW") || this.keys.has("ArrowUp") ? 1 : 0;
  }
  get backward() {
    return this.keys.has("KeyS") || this.keys.has("ArrowDown") ? 1 : 0;
  }
  get turnLeft() {
    return this.keys.has("KeyA") || this.keys.has("ArrowLeft") ? 1 : 0;
  }
  get turnRight() {
    return this.keys.has("KeyD") || this.keys.has("ArrowRight") ? 1 : 0;
  }

  movement() {
    const clamp = (x) => Math.max(-1, Math.min(1, x));
    return {
      fwd: clamp(this.forward - this.backward + this.touchFwd),
      turn: clamp(this.turnRight - this.turnLeft + this.touchTurn),
    };
  }

  /** Simulate a single key press (used by the on-screen buttons). */
  press(code) {
    this.pressed.add(code);
  }

  /** Add zoom from a pinch gesture (same units as the mouse wheel). */
  addZoom(delta) {
    this.wheelDelta += delta;
  }

  /** True once per key press (not while held). */
  consumePress(code) {
    const hit = this.pressed.has(code);
    this.pressed.delete(code);
    return hit;
  }

  /**
   * Drag on `el` (the canvas) to look around: one pointer drags the view,
   * two pointers are a pinch (handled elsewhere) and don't look.
   */
  attachLook(el) {
    const MOUSE = 0.006;
    const TOUCH = 0.009;
    el.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      this.lookPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    el.addEventListener("pointermove", (e) => {
      const last = this.lookPointers.get(e.pointerId);
      if (!last) return;
      if (this.lookPointers.size === 1) {
        const s = e.pointerType === "mouse" ? MOUSE : TOUCH;
        this.lookDX += (e.clientX - last.x) * s;
        this.lookDY += (e.clientY - last.y) * s;
      }
      last.x = e.clientX;
      last.y = e.clientY;
    });
    const end = (e) => this.lookPointers.delete(e.pointerId);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "mouse") end(e);
    });
  }

  /** Look-around since last call; `active` while a finger/mouse is still down. */
  consumeLook() {
    const out = { dx: this.lookDX, dy: this.lookDY, active: this.lookPointers.size === 1 };
    this.lookDX = 0;
    this.lookDY = 0;
    return out;
  }

  consumeWheel() {
    const w = this.wheelDelta;
    this.wheelDelta = 0;
    return w;
  }

  dispose() {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("wheel", this.onWheel);
  }
}
