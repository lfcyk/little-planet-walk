export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set(); // keys pressed since the last consumePress()
    this.wheelDelta = 0;
    // Analog values from the on-screen joystick (touch devices), -1..1.
    this.touchFwd = 0;
    this.touchTurn = 0;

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
