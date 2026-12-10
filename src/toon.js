import * as THREE from "three";

let sharedGradientMap = null;

/**
 * A small 1D grayscale ramp used by MeshToonMaterial to produce the
 * stepped, cel-shaded "cartoon" look. NearestFilter keeps the bands crisp.
 */
export function getGradientMap() {
  if (!sharedGradientMap) {
    const steps = 4;
    const data = new Uint8Array(steps * 4);
    for (let i = 0; i < steps; i++) {
      const v = Math.round((i / (steps - 1)) * 255);
      data[i * 4 + 0] = v;
      data[i * 4 + 1] = v;
      data[i * 4 + 2] = v;
      data[i * 4 + 3] = 255;
    }
    sharedGradientMap = new THREE.DataTexture(data, steps, 1, THREE.RGBAFormat);
    sharedGradientMap.minFilter = THREE.NearestFilter;
    sharedGradientMap.magFilter = THREE.NearestFilter;
    sharedGradientMap.generateMipmaps = false;
    sharedGradientMap.needsUpdate = true;
  }
  return sharedGradientMap;
}

/** Create a toon-shaded material with the shared gradient ramp. */
export function makeToon(color, extra = {}) {
  return new THREE.MeshToonMaterial({
    color: new THREE.Color(color),
    gradientMap: getGradientMap(),
    ...extra,
  });
}
