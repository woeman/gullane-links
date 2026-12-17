// A tiny analytic world with the same query API as the contract world, for physics tests (Node) and tuning.
//   makeTestWorld({
//     slope: { x: 0, z: 0 }   // ground grade as rise/run: height = baseY + x*slope.x + z*slope.z
//     heightFn(x, z)          // optional: replaces the planar height entirely
//     surfaces: [ { surf, x0, x1, z0, z1 } | { surf, cx, cz, r } , ... ]  // first match wins
//     defaultSurface: 'fairway',
//     green: { center: {x,z}, radius } | null   // fake green (+ 1.5 m fringe ring) with the pin at its centre
//     pin: {x, z}              // optional pin position (defaults to the green centre)
//     baseY: 0
//   })
import * as THREE from 'three';
import { SURF } from './surf.js';

export function makeTestWorld({ slope = { x: 0, z: 0 }, heightFn = null, surfaces = [], defaultSurface = SURF.FAIRWAY,
  green = { center: { x: 0, z: -140 }, radius: 14 }, pin = null, baseY = 0 } = {}) {
  const sx = slope.x || 0, sz = slope.z || 0;
  const heightAt = heightFn || ((x, z) => baseY + x * sx + z * sz);
  const EPS = 0.05;
  const normalAt = (x, z, out = new THREE.Vector3()) => {
    if (!heightFn) return out.set(-sx, 1, -sz).normalize();
    const dhdx = (heightAt(x + EPS, z) - heightAt(x - EPS, z)) / (2 * EPS);
    const dhdz = (heightAt(x, z + EPS) - heightAt(x, z - EPS)) / (2 * EPS);
    return out.set(-dhdx, 1, -dhdz).normalize();
  };
  const surfaceAt = (x, z) => {
    for (const s of surfaces) {
      if (s.r != null) { if ((x - s.cx) ** 2 + (z - s.cz) ** 2 <= s.r * s.r) return s.surf; }
      else if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) return s.surf;
    }
    if (green) {
      const d = Math.hypot(x - green.center.x, z - green.center.z);
      if (d <= green.radius) return SURF.GREEN;
      if (d <= green.radius + 1.5) return SURF.FRINGE;
    }
    return defaultSurface;
  };
  // no green and no pin -> no flagstick/cup at all (pin is null)
  const pinXZ = pin || (green ? green.center : null);
  const pinV = pinXZ ? new THREE.Vector3(pinXZ.x, heightAt(pinXZ.x, pinXZ.z), pinXZ.z) : null;
  const greenC = green ? new THREE.Vector3(green.center.x, heightAt(green.center.x, green.center.z), green.center.z) : null;
  const hole = {
    number: 1, name: 'Test', par: 4, si: 1, yards: {},
    tees: { white: new THREE.Vector3(0, heightAt(0, 0), 0) }, teeYaw: 0,
    green: { center: greenC, radius: green ? green.radius : 10 }, pin: pinV, pathPoints: [], landingZone: null,
  };
  const pinFlag = pinV ? new THREE.Object3D() : null;
  if (pinFlag) pinFlag.position.copy(pinV);
  return {
    heightAt, normalAt, surfaceAt,
    holes: [hole], activeHoleIndex: pinV ? 0 : undefined, pinFlag,
    setActiveHole() {}, update() {}, dispose() {},
    windExposureAt: () => 1,
    isPenalty: (s) => s === SURF.WATER || s === SURF.BEACH || s === SURF.OOB,
    dropPointFor: (pos) => pos.clone(),
  };
}
