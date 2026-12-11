import * as THREE from "three";

/**
 * A third-person camera that follows behind and above the rider. Zooming out
 * (scroll) rises the camera away from the planet and aims forward along the
 * surface, so you can see objects ahead of the Vespa. Dragging swings the
 * camera around the rider (look around); it glides back behind the rider a
 * moment after you let go, or as soon as you steer yourself.
 */
export class FollowCamera {
  constructor(camera, opts = {}) {
    this.camera = camera;
    this.distance = opts.distance ?? 5.5;
    this.pitchNear = opts.pitchNear ?? 0.6;
    this.pitchFar = opts.pitchFar ?? 1.35;
    this.lookHeight = opts.lookHeight ?? 0.9;
    this.aimAngle = opts.aimAngle ?? 0.6;
    this.aimCenter = opts.aimCenter ?? 0.2;
    this.positionSmooth = opts.positionSmooth ?? 10;
    this.upSmooth = opts.upSmooth ?? 8;
    this.planetRadius = opts.planetRadius ?? 6;
    this.surfaceMargin = opts.surfaceMargin ?? 1.0;
    this.groundAt = opts.groundAt ?? (() => 0); // terrain height above the sphere
    this.minDistance = opts.minDistance ?? 4.0;
    this.maxDistance = opts.maxDistance ?? 12.0;
    this.initialized = false;
    // Look-around offsets from the default behind-the-rider view.
    this.yaw = 0;
    this.pitchOffset = 0;
    this.sinceLook = Infinity; // seconds since the last drag
    this.minPitch = opts.minPitch ?? 0.32; // low, but above most trees and houses
    this.maxPitch = opts.maxPitch ?? 1.45; // nearly overhead, never flipping
    this.look = new THREE.Vector3();
    this.lead = 0; // how far ahead of the rider we aim, grows with speed
  }

  /**
   * `steering`: the player is driving/turning themselves this frame, which
   * hands the view straight back to behind the rider.
   */
  follow(charPos, charUp, facing, input, dt, { steering = false, speed = 0 } = {}) {
    // Drag to look around.
    const look = input.consumeLook();
    if (look.dx !== 0 || look.dy !== 0 || look.active) this.sinceLook = 0;
    else this.sinceLook += dt;
    this.yaw -= look.dx;
    this.pitchOffset += look.dy;
    // Keep the yaw in (-π, π] so the glide back takes the short way round.
    this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));
    if (steering || (this.sinceLook > 1.0 && !look.active)) {
      const k = 1 - Math.exp(-3 * dt);
      this.yaw -= this.yaw * k;
      this.pitchOffset -= this.pitchOffset * k;
    }

    // Scroll to zoom: out to see the road ahead, in to the default distance.
    const wheel = input.consumeWheel();
    if (wheel !== 0) {
      this.distance = THREE.MathUtils.clamp(
        this.distance * (1 + wheel * 0.001),
        this.minDistance,
        this.maxDistance
      );
    }

    // How far zoomed out we are (0 = close, 1 = far).
    const zoom = THREE.MathUtils.clamp(
      (this.distance - this.minDistance) / (this.maxDistance - this.minDistance),
      0,
      1
    );

    // The direction we look along: the rider's heading, swung by the yaw.
    const view = facing.clone().applyAxisAngle(charUp, this.yaw);
    const back = view.clone().negate();
    // Keep "behind" tangent to the surface so the camera never drifts inward.
    back.addScaledVector(charUp, -back.dot(charUp));
    if (back.lengthSq() < 1e-8) back.copy(view);
    back.normalize();

    // Rise away from the planet as we zoom out (pitch from behind-and-above
    // toward nearly directly overhead).
    const basePitch = this.pitchNear + (this.pitchFar - this.pitchNear) * zoom;
    // Clamp the drag so the total stays between the ground and overhead.
    this.pitchOffset = THREE.MathUtils.clamp(
      this.pitchOffset,
      this.minPitch - basePitch,
      this.maxPitch - basePitch
    );
    const pitch = basePitch + this.pitchOffset;
    const offset = new THREE.Vector3()
      .copy(charUp)
      .multiplyScalar(Math.sin(pitch) * this.distance)
      .addScaledVector(back, Math.cos(pitch) * this.distance);
    const desired = charPos.clone().add(offset);

    if (!this.initialized) {
      this.camera.position.copy(desired);
      this.camera.up.copy(charUp);
      this.initialized = true;
    } else {
      const t = 1 - Math.exp(-this.positionSmooth * dt);
      this.camera.position.lerp(desired, t);
      const tu = 1 - Math.exp(-this.upSmooth * dt);
      this.camera.up.lerp(charUp, tu).normalize();
    }

    // Hard safety clamp: never let the camera inside the planet or a hill.
    const d = this.camera.position.length();
    const ground = this.groundAt(this.camera.position.clone().divideScalar(d));
    const minDist = this.planetRadius + this.surfaceMargin + ground;
    if (d < minDist) {
      this.camera.position.multiplyScalar(minDist / d);
    }

    // Aim at the rider when close; drift forward along the surface (following
    // the curvature) as we zoom out, pulled toward the center so the planet
    // stays centered on screen.
    const aimFar = new THREE.Vector3()
      .copy(charUp)
      .multiplyScalar(Math.cos(this.aimAngle) * this.planetRadius * this.aimCenter)
      .addScaledVector(view, Math.sin(this.aimAngle) * this.planetRadius * this.aimCenter);
    // Moving forward, aim a little ahead so what's coming is in view sooner.
    const leadTarget = THREE.MathUtils.clamp(speed * 0.18, 0, 0.9);
    this.lead += (leadTarget - this.lead) * (1 - Math.exp(-2 * dt));
    this.look
      .copy(charPos)
      .addScaledVector(charUp, this.lookHeight)
      .addScaledVector(facing, this.lead)
      .lerp(aimFar, zoom);
    this.camera.lookAt(this.look);
  }
}
