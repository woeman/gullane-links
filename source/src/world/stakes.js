// White out-of-bounds stakes along the OOB line wherever it comes within reach of play.
import * as THREE from 'three';
import { SID } from './terrain-core.js';

export function makeOobStakes(data, { spacing = 22, reach = 130, max = 600 } = {}) {
  const { inner, sidAt, heightAt, distProtAt } = data;
  const oob = (c) => c === SID.OOB || c === SID.VILLAGE;
  const play = (c) => !oob(c) && c !== SID.WATER && c !== SID.BEACH;
  const pts = [];
  const S = 3, cell = new Map();
  const near = (x, z) => {
    const ci = Math.floor(x / spacing), cj = Math.floor(z / spacing);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const L = cell.get((ci + di) + ',' + (cj + dj)); if (!L) continue;
      for (const p of L) if (Math.hypot(p[0] - x, p[1] - z) < spacing) return true;
    }
    return false;
  };
  for (let z = inner.z0 + S; z < inner.z1 - S && pts.length < max; z += S) {
    for (let x = inner.x0 + S; x < inner.x1 - S && pts.length < max; x += S) {
      if (!oob(sidAt(x, z))) continue;
      if (!(play(sidAt(x + S, z)) || play(sidAt(x - S, z)) || play(sidAt(x, z + S)) || play(sidAt(x, z - S)))) continue;
      if (distProtAt && distProtAt(x, z) > reach) continue;
      if (near(x, z)) continue;
      pts.push([x, z]);
      const key = Math.floor(x / spacing) + ',' + Math.floor(z / spacing);
      (cell.get(key) || cell.set(key, []).get(key)).push([x, z]);
    }
  }
  if (!pts.length) return null;
  const geo = new THREE.BoxGeometry(0.07, 1.0, 0.07); geo.translate(0, 0.5, 0);
  const mat = new THREE.MeshLambertMaterial({ color: '#f3f2ec' });
  const im = new THREE.InstancedMesh(geo, mat, pts.length);
  const m = new THREE.Matrix4();
  pts.forEach(([x, z], i) => { m.makeTranslation(x, heightAt(x, z) - 0.05, z); im.setMatrixAt(i, m); });
  im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
  im.castShadow = true; im.name = 'oobStakes';
  im.userData.points = pts;
  return im;
}
