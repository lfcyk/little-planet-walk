import * as THREE from "three";

/**
 * A third-person camera that follows behind and above the rider. Zooming out
 * (scroll) rises the camera away from the planet and aims forward along the
 * surface, so you can see objects ahead of the bicycle. No manual controls.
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
    this.minDistance = opts.minDistance ?? 4.0;
    this.maxDistance = opts.maxDistance ?? 12.0;
    this.initialized = false;
    this.look = new THREE.Vector3();
  }

  follow(charPos, charUp, facing, input, dt) {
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

    const back = facing.clone().negate();
    // Keep "behind" tangent to the surface so the camera never drifts inward.
    back.addScaledVector(charUp, -back.dot(charUp));
    if (back.lengthSq() < 1e-8) back.copy(facing);
    back.normalize();

    // Rise away from the planet as we zoom out (pitch from behind-and-above
    // toward nearly directly overhead).
    const pitch = this.pitchNear + (this.pitchFar - this.pitchNear) * zoom;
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

    // Hard safety clamp: never let the camera inside the planet sphere.
    const minDist = this.planetRadius + this.surfaceMargin;
    const d = this.camera.position.length();
    if (d < minDist) {
      this.camera.position.multiplyScalar(minDist / d);
    }

    // Aim at the rider when close; drift forward along the surface (following
    // the curvature) as we zoom out, pulled toward the center so the planet
    // stays centered on screen.
    const aimFar = new THREE.Vector3()
      .copy(charUp)
      .multiplyScalar(Math.cos(this.aimAngle) * this.planetRadius * this.aimCenter)
      .addScaledVector(facing, Math.sin(this.aimAngle) * this.planetRadius * this.aimCenter);
    this.look
      .copy(charPos)
      .addScaledVector(charUp, this.lookHeight)
      .lerp(aimFar, zoom);
    this.camera.lookAt(this.look);
  }
}
