import * as THREE from "three";

/**
 * A third-person camera that follows behind and above the rider, tilting its
 * "up" vector to follow the curvature of the planet so the rider stays upright
 * on the surface. No manual controls.
 */
export class FollowCamera {
  constructor(camera, opts = {}) {
    this.camera = camera;
    this.distance = opts.distance ?? 5.5;
    this.pitch = opts.pitch ?? 0.55;
    this.lookHeight = opts.lookHeight ?? 0.9;
    this.positionSmooth = opts.positionSmooth ?? 10;
    this.upSmooth = opts.upSmooth ?? 8;
    this.planetRadius = opts.planetRadius ?? 6;
    this.surfaceMargin = opts.surfaceMargin ?? 1.0;
    this.minDistance = opts.minDistance ?? 4.0;
    this.maxDistance = opts.maxDistance ?? 17.0;
    this.zoomUp = opts.zoomUp ?? 2.8;
    this.initialized = false;
    this.look = new THREE.Vector3();
  }

  follow(charPos, charUp, facing, input, dt) {
    // Scroll to zoom: out to see the whole planet, in to the default distance.
    const wheel = input.consumeWheel();
    if (wheel !== 0) {
      this.distance = THREE.MathUtils.clamp(
        this.distance * (1 + wheel * 0.001),
        this.minDistance,
        this.maxDistance
      );
    }

    const back = facing.clone().negate();
    // Keep "behind" tangent to the surface so the camera never drifts inward.
    back.addScaledVector(charUp, -back.dot(charUp));
    if (back.lengthSq() < 1e-8) back.copy(facing);
    back.normalize();

    const offset = new THREE.Vector3()
      .copy(charUp)
      .multiplyScalar(Math.sin(this.pitch) * this.distance)
      .addScaledVector(back, Math.cos(this.pitch) * this.distance);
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

    // The aim rises above the rider as we zoom out, so the rider stays in the
    // bottom half while the whole planet remains in view (not cut off).
    const zoom = THREE.MathUtils.clamp(
      (this.distance - this.minDistance) / (this.maxDistance - this.minDistance),
      0,
      1
    );
    this.look
      .copy(charPos)
      .addScaledVector(charUp, this.lookHeight + zoom * this.zoomUp);
    this.camera.lookAt(this.look);
  }
}
