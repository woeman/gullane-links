// Coastal scenery: shoreline rocks, a lighthouse islet offshore, gull flocks,
// and near-camera wildflowers. All procedural and instanced.
import * as THREE from 'three';
import { mulberry32, perlin2, fbm2 } from './noise.js';
import { SID } from './terrain-core.js';

const P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler();

// ---------- shoreline rocks / skerries ----------
function rockGeometry(detail, seed) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const top = new THREE.Color('#8a8478'), mid = new THREE.Color('#5d5a54'), weed = new THREE.Color('#3a3a26'), lichen = new THREE.Color('#b8a46a');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = perlin2(x * 1.7 + seed, z * 1.7 + y) * 0.3 + perlin2(x * 4 + y * 3, z * 4 - seed) * 0.1;
    // layered sandstone: stepped tops
    let yy = y * (1 + n);
    yy = Math.round(yy * 4) / 4 * 0.55 + yy * 0.45;
    pos.setXYZ(i, x * (1 + n), Math.max(-0.6, yy), z * (1 + n * 0.8));
    const k = (yy + 0.6) / 1.6;
    c.copy(weed).lerp(mid, Math.min(1, k * 2)).lerp(top, Math.max(0, k * 1.5 - 0.6));
    const h = Math.abs(Math.sin(x * 91.7 + z * 47.3 + y * 13.1) * 43758.5) % 1;
    if (k > 0.7 && h < 0.18) c.lerp(lichen, 0.6);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

export function makeRocks(data, coastSD, quality) {
  if (!coastSD) return null;
  const max = { low: 140, medium: 520, high: 950 }[quality] ?? 520;
  const rng = mulberry32(77);
  const inner = data.inner;
  const cands = [];
  const sp = 5;
  for (let z = inner.z0 - 500; z < inner.z1 + 300; z += sp) for (let x = inner.x0 - 900; x < inner.x1 + 200; x += sp) {
    const jx = x + (rng() - 0.5) * sp, jz = z + (rng() - 0.5) * sp;
    const d = coastSD(jx, jz);
    if (d < -45 || d > 6) continue;
    // rocky outcrops come in clusters (points and scars), sand between
    const cl = fbm2(jx / 160, jz / 160, 3) + 0.25 * perlin2(jx / 35, jz / 35);
    if (cl < 0.18) continue;
    const w = (cl - 0.18) * 2.2;
    if (rng() > w) continue;
    cands.push(jx, jz, d, cl);
  }
  const total = cands.length / 4;
  const keep = Math.min(1, max / Math.max(1, total));
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const geo = rockGeometry(quality === 'low' ? 0 : 1, 3.1);
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, Math.min(max, total)));
  let n = 0;
  const m = new THREE.Matrix4();
  for (let k = 0; k < total && n < im.count; k++) {
    if (rng() > keep) continue;
    const x = cands[k * 4], z = cands[k * 4 + 1], d = cands[k * 4 + 2];
    const big = rng() < 0.12 ? 2.2 : 1;
    const s = (0.5 + rng() * 1.4) * big * (0.8 + Math.min(1, -d / 30) * 0.6);
    const ground = data.heightAt(x, z);
    const y = Math.max(ground, -0.8) - 0.25 * s;
    // strata dip: tilt rocks consistently, like the slabs at Gullane Point
    m.compose(P.set(x, y, z), Q.setFromEuler(E.set((rng() - 0.5) * 0.25 + 0.12, rng() * 6.28, (rng() - 0.5) * 0.25)), S.set(s * (1.2 + rng()), s * (0.45 + rng() * 0.4), s * (0.9 + rng() * 0.7)));
    im.setMatrixAt(n++, m);
  }
  im.count = n;
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  im.castShadow = quality !== 'low'; im.receiveShadow = true;
  im.name = 'rocks';
  return im;
}

// ---------- offshore islet with a lighthouse ----------
export function makeIslet(x, z) {
  const g = new THREE.Group();
  g.name = 'islet';
  const rockMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const geo = rockGeometry(2, 9.4);
  const base = new THREE.Mesh(geo, rockMat);
  base.scale.set(190, 34, 75); base.position.set(0, -3, 0); base.rotation.y = 0.35;
  const hump = new THREE.Mesh(geo, rockMat);
  hump.scale.set(70, 40, 45); hump.position.set(-60, 2, 5); hump.rotation.y = 1.2;
  const knob = new THREE.Mesh(geo, rockMat);
  knob.scale.set(40, 14, 28); knob.position.set(95, -3, -10);
  const grassM = new THREE.MeshLambertMaterial({ color: '#7d8a4c' });
  const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), grassM);
  cap.scale.set(95, 9, 34); cap.position.set(-10, 12, 0); cap.rotation.y = 0.35;
  const white = new THREE.MeshLambertMaterial({ color: '#f1efe8' });
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.1, 17, 14), white);
  tower.position.set(-50, 38, 4);
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 0.8, 14), new THREE.MeshLambertMaterial({ color: '#2b2f33' }));
  gallery.position.set(-50, 47, 4);
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 3, 12), new THREE.MeshBasicMaterial({ color: '#fff2c8' }));
  lamp.position.set(-50, 49, 4);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2.3, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#2b2f33' }));
  dome.position.set(-50, 50.5, 4);
  const cott = new THREE.Mesh(new THREE.BoxGeometry(16, 5, 7), white);
  cott.position.set(-36, 31.5, 6); cott.rotation.y = 0.35;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(16.5, 1.2, 7.6), new THREE.MeshLambertMaterial({ color: '#555a5f' }));
  roof.position.set(-36, 34.5, 6); roof.rotation.y = 0.35;
  g.add(base, hump, knob, cap, tower, gallery, lamp, dome, cott, roof);
  // a couple of yachts and a distant coaster out on the Firth, for scale
  const sailM = new THREE.MeshLambertMaterial({ color: '#f4f2ea', side: THREE.DoubleSide });
  const hullM = new THREE.MeshLambertMaterial({ color: '#2d3a48' });
  const yacht = (ox, oz, yaw, s) => {
    const y = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 9), hullM); hull.position.y = 0.3;
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, -2.5, 0, 12, -1.5, 0, 1, 2.8, 0, 1, -3.2, 0, 9.5, -2.0, 0, 1, -4.4], 3));
    sg.computeVertexNormals();
    const sail = new THREE.Mesh(sg, sailM);
    y.add(hull, sail); y.rotation.y = yaw; y.scale.setScalar(s); y.position.set(ox, 0, oz);
    return y;
  };
  g.add(yacht(-620, 520, 0.6, 1.4), yacht(-480, 610, 0.9, 1.2), yacht(900, -300, -0.4, 1.3));
  const ship = new THREE.Group();
  const sh1 = new THREE.Mesh(new THREE.BoxGeometry(90, 9, 14), new THREE.MeshLambertMaterial({ color: '#5a3a33' })); sh1.position.y = 3;
  const sh2 = new THREE.Mesh(new THREE.BoxGeometry(16, 12, 12), new THREE.MeshLambertMaterial({ color: '#e8e6e0' })); sh2.position.set(-32, 13, 0);
  const sh3 = new THREE.Mesh(new THREE.BoxGeometry(3, 7, 3), new THREE.MeshLambertMaterial({ color: '#2b2f33' })); sh3.position.set(-34, 22, 0);
  ship.add(sh1, sh2, sh3); ship.position.set(2600, 0, -2400); ship.rotation.y = 0.15;
  g.add(ship);
  g.position.set(x, 0, z);
  return g;
}

// ---------- gull flocks ----------
export function makeGulls(quality) {
  const N = quality === 'low' ? 5 : quality === 'high' ? 14 : 9;
  // chevron: body + two wing panels, wingtips flagged by uv.x for flapping
  const pos = [
    0, 0, -0.35, 0, 0.03, 0.4, 0.09, 0, 0.05, // body
    0, 0, -0.35, -0.09, 0, 0.05, 0, 0.03, 0.4,
    0.06, 0, -0.05, 0.85, 0.05, 0.2, 0.06, 0, 0.18, // right wing
    -0.06, 0, -0.05, -0.06, 0, 0.18, -0.85, 0.05, 0.2,
  ];
  const tip = [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1];
  const col = [];
  for (let i = 0; i < 12; i++) { const k = tip[i]; col.push(0.8 - k * 0.5, 0.82 - k * 0.5, 0.84 - k * 0.5); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('tip', new THREE.Float32BufferAttribute(tip, 1));
  g.computeVertexNormals();
  const uniforms = { uTime: { value: 0 } };
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; attribute float tip;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = float(gl_InstanceID) * 1.37;
        float flap = sin(uTime * 7.0 + ph) * smoothstep(-0.2, 0.6, sin(uTime * 0.6 + ph * 2.0));
        transformed.y += (abs(transformed.x) * 0.55 + tip * 0.25) * flap;`);
  };
  const im = new THREE.InstancedMesh(g, mat, N);
  im.frustumCulled = false; im.name = 'gulls';
  const rng = mulberry32(19);
  const offs = [];
  for (let i = 0; i < N; i++) offs.push(new THREE.Vector3((rng() - 0.5) * 18, (rng() - 0.5) * 5, (rng() - 0.5) * 14 + i * 1.5));
  const origin = new THREE.Vector3(), vel = new THREE.Vector3();
  let cycle = -1;
  const m = new THREE.Matrix4();
  const fwd = new THREE.Vector3();
  function update(time, camera) {
    uniforms.uTime.value = time;
    if (!camera) return;
    const T = 75, c = Math.floor(time / T), ph = time - c * T;
    if (c !== cycle) {
      cycle = c;
      camera.getWorldDirection(fwd); fwd.y = 0;
      if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1); fwd.normalize();
      const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
      const side = (c % 2 ? 1 : -1);
      const dist = 70 + (c * 37 % 60);
      origin.copy(camera.position).addScaledVector(fwd, dist).addScaledVector(right, -side * 120);
      origin.y = camera.position.y + 16 + (c * 13 % 18);
      vel.copy(right).multiplyScalar(side * 9).addScaledVector(fwd, 1.5);
    }
    const visible = ph < 50;
    im.visible = visible;
    if (!visible) return;
    const yaw = Math.atan2(vel.x, vel.z);
    for (let i = 0; i < N; i++) {
      const o = offs[i];
      const wob = Math.sin(time * 0.7 + i) * 1.5;
      P.copy(origin).addScaledVector(vel, ph);
      P.x += o.x * Math.cos(yaw) + o.z * Math.sin(yaw); P.z += -o.x * Math.sin(yaw) + o.z * Math.cos(yaw); P.y += o.y + wob;
      const s = 1.15 + (i % 3) * 0.12;
      m.compose(P, Q.setFromEuler(E.set(0, yaw, Math.sin(time * 0.5 + i) * 0.25)), S.set(s, s, s));
      im.setMatrixAt(i, m);
    }
    im.instanceMatrix.needsUpdate = true;
  }
  return { mesh: im, update };
}

// ---------- wildflowers (near camera) ----------
export function flowerGeometry() {
  // five tiny star-shaped heads on short stems, scattered over ~0.5 m
  const pos = [], col = [], rng = mulberry32(31);
  const stem = [0.35, 0.45, 0.22];
  for (let k = 0; k < 5; k++) {
    const cx = (rng() - 0.5) * 0.5, cz = (rng() - 0.5) * 0.5, h = 0.1 + rng() * 0.18, r = 0.035 + rng() * 0.02;
    // stem
    pos.push(cx - 0.006, 0, cz, cx + 0.006, 0, cz, cx, h, cz);
    col.push(...stem, ...stem, ...stem);
    // head: two crossed triangles (white vertex colours: tinted by instanceColor)
    for (let a = 0; a < 2; a++) {
      const an = a * Math.PI / 2 + rng();
      const dx = Math.cos(an) * r, dz = Math.sin(an) * r;
      pos.push(cx - dx, h, cz - dz, cx + dx, h, cz + dz, cx - dz * 0.6, h + r * 0.6, cz + dx * 0.6);
      pos.push(cx - dx, h, cz - dz, cx + dz * 0.6, h - r * 0.3, cz - dx * 0.6, cx + dx, h, cz + dz);
      for (let q = 0; q < 6; q++) col.push(1, 1, 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((v, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

export const FLOWER_COLORS = {
  trefoil: new THREE.Color('#f2cc2e'), daisy: new THREE.Color('#f6f3ea'), thrift: new THREE.Color('#e795b5'),
  harebell: new THREE.Color('#8b8ee0'), heather: new THREE.Color('#a463a8'), ragwort: new THREE.Color('#f5b81c'),
};
export { SID };
