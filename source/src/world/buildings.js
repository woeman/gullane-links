// Clubhouse, village, kirk, dry-stone dykes and village trees. All generic (not copies of real buildings).
// One merged mesh, one draw call. A world-space procedural material draws the masonry, harl, slate, pantile and
// wood on the plain box geometry (attribute aMat picks the pattern), so no textures are needed.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, perlin2 } from './noise.js';
import { SID } from './terrain-core.js';

export const MAT = { PLAIN: 0, RUBBLE: 1, ASHLAR: 2, HARL: 3, SLATE: 4, PANTILE: 5, WOOD: 6, GLASS: 7, LEAF: 8 };

export class ArtBuilder {
  constructor() { this.parts = []; }
  add(geo, color, matrix, matId = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3), mid = new Float32Array(n);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; mid[i] = matId; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aMat', new THREE.BufferAttribute(mid, 1));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'aMat'].includes(k)) g.deleteAttribute(k);
    this.parts.push(g);
    return this;
  }
  // raw triangles (positions only), flat normals
  tris(pos, color, matId = 0) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return this.add(g, color, null, matId);
  }
  build() {
    if (!this.parts.length) return null;
    const g = mergeGeometries(this.parts, false);
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    g.computeBoundingSphere();
    return g;
  }
}

const M4 = (x, y, z, yaw = 0, sx = 1, sy = 1, sz = 1, pitch = 0, roll = 0) => {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
};
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
const CYL6 = new THREE.CylinderGeometry(0.5, 0.5, 1, 6);

// gable roof prism: ridge along local X, width w (x), depth d (z), rise h; base at y = 0
function gableRoof(w, d, h, over = 0.3) {
  const hw = w / 2 + over, hd = d / 2 + over, ye = -h * over / (d / 2), t = 0.12;
  const v = [
    -hw, ye, hd, hw, ye, hd, hw, h, 0, -hw, ye, hd, hw, h, 0, -hw, h, 0,
    hw, ye, -hd, -hw, ye, -hd, -hw, h, 0, hw, ye, -hd, -hw, h, 0, hw, h, 0,
    // undersides of the eaves (so it never looks paper thin)
    -hw, ye - t, hd, hw, h - t, 0, hw, ye - t, hd, -hw, ye - t, hd, -hw, h - t, 0, hw, h - t, 0,
    hw, ye - t, -hd, -hw, h - t, 0, -hw, ye - t, -hd, hw, ye - t, -hd, hw, h - t, 0, -hw, h - t, 0,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}
// triangular gable wall infill, in the wall plane at local x = +-w/2
function gableEnds(w, d, h) {
  const hw = w / 2, hd = d / 2;
  const v = [-hw, 0, -hd, -hw, 0, hd, -hw, h, 0, hw, 0, hd, hw, 0, -hd, hw, h, 0];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}
// pyramid cap (tower roof)
function pyramid(w, h) {
  const a = w / 2;
  const v = [-a, 0, a, a, 0, a, 0, h, 0, a, 0, a, a, 0, -a, 0, h, 0, a, 0, -a, -a, 0, -a, 0, h, 0, -a, 0, -a, -a, 0, a, 0, h, 0];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

// ---------- the material ----------
export function makeArtMaterial() {
  const uniforms = { uEveningGlow: { value: 0 } };
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.userData.uniforms = uniforms;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uEveningGlow = uniforms.uEveningGlow;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aMat; varying float vMat; varying vec3 vBW; varying vec3 vBN;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvMat = aMat; vBW = (modelMatrix * vec4(transformed, 1.0)).xyz; vBN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uEveningGlow;
varying float vMat; varying vec3 vBW; varying vec3 vBN;
float bh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float bn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(bh(i), bh(i + vec2(1, 0)), f.x), mix(bh(i + vec2(0, 1)), bh(i + vec2(1, 1)), f.x), f.y); }
// running-bond courses: returns (joint 0..1, per-unit random) for course height ch and unit length ul
vec2 courses(vec2 uv, float ch, float ul, float jw, float jitter) {
  float row = floor(uv.y / ch);
  float rh = bh(vec2(row, 3.1));
  float x = uv.x / (ul * (0.8 + 0.4 * rh)) + rh * 7.0 + row * 0.5;
  float cell = floor(x);
  float u = fract(x), v = fract(uv.y / ch);
  float j = 1.0 - smoothstep(0.0, jw, min(min(u, 1.0 - u) * ul / ch, min(v, 1.0 - v)));
  return vec2(j, bh(vec2(cell, row)) * jitter);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  int m = int(vMat + 0.5);
  if (m > 0) {
    vec3 n = normalize(vBN);
    vec2 t = normalize(vec2(-n.z, n.x) + vec2(1e-4, 0.0));
    vec2 uv = abs(n.y) < 0.92 ? vec2(dot(vBW.xz, t), vBW.y) : vBW.xz;
    float dist = length(cameraPosition - vBW);
    float k = 1.0 - smoothstep(60.0, 260.0, dist);
    float grain = bn(vBW.xz * 3.1 + vBW.y * 2.3) * 0.5 + bn(vBW.xy * 9.0 + vBW.z) * 0.5;
    vec3 c = diffuseColor.rgb;
    if (m == 1) {          // rubble / dry-stone: irregular stones, deep dark gaps, lichen
      vec2 cs = courses(uv + vec2(0.0, bn(uv * 1.3) * 0.08), 0.22, 0.38, 0.22, 1.0);
      c *= (0.78 + 0.4 * cs.y) * (0.9 + 0.2 * grain);
      c = mix(c, c * vec3(1.15, 1.08, 0.75), step(0.82, cs.y) * 0.5);
      c = mix(c, vec3(0.62, 0.66, 0.42), smoothstep(0.72, 0.9, bn(uv * 2.0 + 9.0)) * 0.35);
      c = mix(c, c * 0.32, cs.x * k);
    } else if (m == 2) {   // dressed sandstone: neat courses, fine light joints
      vec2 cs = courses(uv, 0.31, 0.75, 0.06, 1.0);
      c *= (0.9 + 0.16 * cs.y) * (0.94 + 0.12 * grain);
      c = mix(c, c * 0.78, cs.x * k * 0.8);
      c *= 0.93 + 0.07 * smoothstep(0.0, 4.0, vBW.y - floor(vBW.y / 40.0) * 40.0);
    } else if (m == 3) {   // harl: roughcast render, a little weathering
      c *= 0.94 + 0.1 * grain + 0.05 * bn(uv * 0.6);
      c *= 1.0 - 0.08 * smoothstep(0.55, 0.85, bn(vec2(uv.x * 0.8, uv.y * 0.15) + 3.0));
    } else if (m == 4) {   // slate: small courses of blue-grey slates, staggered
      vec2 cs = courses(vec2(uv.x, vBW.y), 0.13, 0.28, 0.12, 1.0);
      c *= (0.82 + 0.3 * cs.y) * (0.95 + 0.1 * grain);
      c = mix(c, c * 0.45, cs.x * k);
      c = mix(c, vec3(0.55, 0.58, 0.42), smoothstep(0.8, 0.95, bn(uv * 1.5 + 4.0)) * 0.3);
    } else if (m == 5) {   // pantile: S-curved clay tiles in courses
      float wv = 0.5 + 0.5 * sin(uv.x / 0.33 * 6.2832);
      float row = fract(vBW.y / 0.3);
      c *= (0.72 + 0.4 * wv) * (0.9 + 0.2 * bh(vec2(floor(uv.x / 0.33), floor(vBW.y / 0.3))));
      c *= 1.0 - (1.0 - smoothstep(0.0, 0.14, row)) * 0.45 * k;
      c = mix(c, vec3(0.5, 0.52, 0.36), smoothstep(0.78, 0.95, bn(uv * 1.2)) * 0.35);
    } else if (m == 6) {   // weathered wood: grain along the length
      vec2 wu = abs(n.y) > 0.5 ? vBW.xz : uv;
      float g = bn(vec2(wu.x * 1.5 + wu.y * 1.5, (wu.y - wu.x) * 30.0));
      c *= 0.82 + 0.3 * g;
    } else if (m == 7) {   // glass: sky reflection by day, soft warm cottage/clubhouse glow at evening
      vec3 V = normalize(cameraPosition - vBW);
      float f = pow(1.0 - abs(dot(V, n)), 3.0);
      float pane = bh(floor(uv * vec2(1.4, 1.2)));
      c = mix(c, vec3(0.62, 0.72, 0.82), 0.25 + 0.55 * f) * (0.75 + 0.5 * pane);
      float lit = step(0.32, pane) * uEveningGlow;
      c = mix(c, vec3(1.15, 0.82, 0.42), lit * 0.78);
    } else if (m == 8) {   // leaves: clumpy light and dark
      c *= 0.75 + 0.5 * bn(vBW.xz * 1.6 + vBW.y * 1.3);
    }
    diffuseColor.rgb = c;
  }
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (int(vMat + 0.5) == 7 && uEveningGlow > 0.01) {
          vec3 en = normalize(vBN);
          vec2 et = normalize(vec2(-en.z, en.x) + vec2(1e-4, 0.0));
          vec2 euv = abs(en.y) < 0.92 ? vec2(dot(vBW.xz, et), vBW.y) : vBW.xz;
          float litP = step(0.35, bh(floor(euv * vec2(1.4, 1.2))));
          totalEmissiveRadiance += vec3(0.95, 0.62, 0.24) * litP * uEveningGlow * 0.55;
        }`);
  };
  mat.customProgramCacheKey = () => 'gullane-art2';
  return mat;
}

// ---------- building kit ----------
const PAL = {
  harl: ['#ece6d6', '#efe8d2', '#e9dcc0', '#e8d3c2', '#dde0dc', '#f1ede4'],
  stone: '#c6ae88', stone2: '#b89f7a', whin: '#8b8578', slate: '#4a525c', pantile: '#b0603e', trim: '#f2efe6',
  glass: '#26323c', doors: ['#2e4a3a', '#283c5c', '#7a2a26', '#1f2224', '#3b5f6a'], pot: '#b36a45', wood: '#7a5f43',
};

function makeKit(ab, heightAt) {
  // place a box in local building coordinates
  const kit = {};
  kit.house = (o) => {
    const { x, z, yaw = 0, w, d, storeys = 2, wall = 'harl', wallColor, roof = 'slate', crow = false, dormers = 0, porch = false, chimneys = 2, rng } = o;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const corners = [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [0, 0]].map(([lx, lz]) => heightAt(x + lx * c + lz * s, z - lx * s + lz * c));
    const y = Math.min(...corners) - 0.4, top = Math.max(...corners);
    const loc = (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
    const at = (lx, ly, lz, sx, sy, sz, col, m, ry = 0) => { const p = loc(lx, ly, lz); ab.add(BOX, col, M4(p[0], p[1], p[2], yaw + ry, sx, sy, sz), m); };
    const sh = 2.75, base = top - y + 0.15;
    const hh = base + storeys * sh;
    const wm = wall === 'harl' ? MAT.HARL : wall === 'ashlar' ? MAT.ASHLAR : MAT.RUBBLE;
    const wc = wallColor || (wall === 'harl' ? PAL.harl[0] : wall === 'ashlar' ? PAL.stone : PAL.whin);
    at(0, hh / 2, 0, w, hh, d, wc, wm);
    // plinth / base course
    at(0, base * 0.5, 0, w + 0.12, base, d + 0.12, wall === 'harl' ? '#9c968a' : PAL.stone2, MAT.ASHLAR);
    // roof
    const pitch = roof === 'pantile' ? 0.62 : 0.78;
    const rise = (d / 2) * Math.tan(pitch);
    const rm = roof === 'pantile' ? MAT.PANTILE : MAT.SLATE;
    const rc = roof === 'pantile' ? PAL.pantile : PAL.slate;
    let p = loc(0, hh, 0);
    ab.add(gableRoof(w, d, rise, crow ? 0.05 : 0.28), rc, M4(p[0], p[1], p[2], yaw), rm);
    ab.add(gableEnds(w, d, rise), wc, M4(p[0], p[1], p[2], yaw), wm);
    // ridge
    at(0, hh + rise + 0.05, 0, w + 0.4, 0.14, 0.24, roof === 'pantile' ? '#8f4a30' : '#3c434b', 0);
    // crow-stepped gables
    if (crow) for (const sd of [-1, 1]) {
      const n = 5;
      for (let k = 0; k < n; k++) {
        const fz = (k + 0.5) / n;
        const zz = (d / 2) * (1 - fz), yy = rise * fz;
        for (const sz of [-1, 1]) at(sd * (w / 2 - 0.12), hh + yy + 0.2, sz * zz, 0.36, 0.42, d / n * 0.55, PAL.stone, MAT.ASHLAR);
      }
      at(sd * (w / 2 - 0.12), hh + rise + 0.35, 0, 0.4, 0.5, 0.5, PAL.stone, MAT.ASHLAR);
    }
    // chimney stacks on the gables (with pots)
    const stacks = chimneys === 2 ? [-1, 1] : chimneys === 1 ? [1] : [];
    for (const sd of stacks) {
      const sx = sd * (w / 2 - 0.45);
      at(sx, hh + rise + 0.55, 0, 0.7, 1.5, 1.1, wall === 'harl' ? wc : PAL.stone2, wm);
      at(sx, hh + rise + 1.33, 0, 0.82, 0.12, 1.22, PAL.stone2, MAT.ASHLAR);
      const np = 2 + ((rng ? rng() : 0.5) * 2 | 0);
      for (let k = 0; k < np; k++) { const pp = loc(sx, hh + rise + 1.6, (k - (np - 1) / 2) * 0.32); ab.add(CYL6, PAL.pot, M4(pp[0], pp[1], pp[2], 0, 0.2, 0.42, 0.2), 0); }
    }
    // windows (sash, white frames, stone margins) on both long sides; door on the front
    const nw = Math.max(1, Math.floor(w / 2.6));
    const doorK = (nw / 2) | 0;
    for (const side of [-1, 1]) for (let st = 0; st < storeys; st++) for (let k = 0; k < nw; k++) {
      const lx = -w / 2 + (k + 0.5) * (w / nw);
      const wy = base + st * sh + 1.45;
      const isDoor = side === 1 && st === 0 && k === doorK;
      const zf = side * (d / 2);
      if (isDoor) {
        at(lx, base + 1.05, zf + side * 0.03, 1.2, 2.2, 0.06, wall === 'harl' ? '#cdc4b0' : PAL.stone, MAT.ASHLAR);
        at(lx, base + 1.0, zf + side * 0.06, 0.95, 2.0, 0.05, PAL.doors[(rng ? rng() : 0) * PAL.doors.length | 0], MAT.WOOD);
        if (porch) { at(lx, base + 2.6, zf + side * 0.6, 1.8, 0.14, 1.2, PAL.slate, MAT.SLATE); }
        continue;
      }
      at(lx, wy, zf + side * 0.03, 1.16, 1.62, 0.06, wall === 'harl' ? '#d9d0bc' : PAL.stone, MAT.ASHLAR);
      at(lx, wy, zf + side * 0.06, 0.92, 1.38, 0.05, PAL.trim, 0);
      at(lx, wy + 0.33, zf + side * 0.085, 0.78, 0.56, 0.04, PAL.glass, MAT.GLASS);
      at(lx, wy - 0.33, zf + side * 0.085, 0.78, 0.56, 0.04, PAL.glass, MAT.GLASS);
      at(lx, wy - 0.78, zf + side * 0.12, 1.2, 0.1, 0.16, PAL.stone2, MAT.ASHLAR);
    }
    // dormers on the front slope
    for (let k = 0; k < dormers; k++) {
      const lx = -w / 2 + (k + 0.5) * (w / dormers);
      const dz = d / 2 * 0.45, dy = hh + rise * 0.55 - 0.4;
      at(lx, dy + 0.6, dz + 0.2, 1.4, 1.5, 1.6, wc, wm);
      at(lx, dy + 0.65, dz + 1.02, 0.8, 0.95, 0.05, PAL.glass, MAT.GLASS);
      p = loc(lx, dy + 1.35, dz + 0.2);
      ab.add(gableRoof(1.6, 1.4, 0.6, 0.12), rc, M4(p[0], p[1], p[2], yaw + Math.PI / 2), rm);
    }
    return { y, hh, rise, loc, at };
  };
  return kit;
}

// ---------- dry-stone dyke along a polyline ----------
export function addDyke(ab, pts, heightAt, opts = {}) {
  const { h = 1.15, base = 0.72, topW = 0.42, color = '#a39b8c', seed = 3, step = 0.8, cheap = false } = opts;
  const rng = mulberry32(seed);
  // resample
  const P = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / step));
    for (let k = 0; k < n; k++) P.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n });
  }
  P.push(pts[pts.length - 1]);
  const pos = [], cope = [];
  const quad = (arr, a, b, c, d) => arr.push(...a, ...b, ...c, ...a, ...c, ...d);
  let prev = null;
  for (let i = 0; i < P.length; i++) {
    const p = P[i], q = P[Math.min(P.length - 1, i + 1)], o = P[Math.max(0, i - 1)];
    let tx = q.x - o.x, tz = q.z - o.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const nx = -tz, nz = tx;
    const wob = perlin2(p.x * 0.3 + seed, p.z * 0.3) * 0.08;
    const g = heightAt(p.x, p.z), hh = h * (0.92 + 0.12 * perlin2(p.x * 0.11, p.z * 0.11 + seed));
    const cur = {
      bl: [p.x + nx * (base / 2 + wob), g - 0.3, p.z + nz * (base / 2 + wob)], br: [p.x - nx * (base / 2 - wob), g - 0.3, p.z - nz * (base / 2 - wob)],
      tl: [p.x + nx * topW / 2, g + hh, p.z + nz * topW / 2], tr: [p.x - nx * topW / 2, g + hh, p.z - nz * topW / 2],
    };
    if (prev) {
      quad(pos, prev.bl, cur.bl, cur.tl, prev.tl);
      quad(pos, cur.br, prev.br, prev.tr, cur.tr);
      quad(pos, prev.tl, cur.tl, cur.tr, prev.tr);
      // cope stones: a jagged row of upright slabs along the top
      const segL = Math.hypot(p.x - prev.p.x, p.z - prev.p.z);
      const nC = Math.max(1, Math.round(segL / (cheap ? 0.7 : 0.26)));
      for (let k = 0; k < nC; k++) {
        if (cheap) {
          // saw-tooth silhouette of cope stones: one tall triangle each side, sharing the ridge
          const f0 = k / nC, fm = (k + 0.5) / nC, f1 = (k + 1) / nC;
          const lerp = (A, B, f) => [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f];
          const ch = 0.2 + rng() * 0.14;
          const m0 = lerp(prev.tl, cur.tl, fm), m1 = lerp(prev.tr, cur.tr, fm);
          const pk = [(m0[0] + m1[0]) / 2, m0[1] + ch, (m0[2] + m1[2]) / 2];
          cope.push(...lerp(prev.tl, cur.tl, f0), ...lerp(prev.tl, cur.tl, f1), ...pk);
          cope.push(...lerp(prev.tr, cur.tr, f1), ...lerp(prev.tr, cur.tr, f0), ...pk);
          continue;
        }
        const f0 = k / nC, f1 = (k + 0.85) / nC;
        const lerp = (A, B, f) => [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f];
        const a0 = lerp(prev.tl, cur.tl, f0), a1 = lerp(prev.tl, cur.tl, f1), b0 = lerp(prev.tr, cur.tr, f0), b1 = lerp(prev.tr, cur.tr, f1);
        const ch = 0.18 + rng() * 0.16, lean = (rng() - 0.5) * 0.08;
        const up = (A) => [A[0] + tx * lean, A[1] + ch, A[2] + tz * lean];
        quad(cope, a0, a1, up(a1), up(a0));
        quad(cope, b1, b0, up(b0), up(b1));
        quad(cope, up(a0), up(a1), up(b1), up(b0));
        quad(cope, b0, a0, up(a0), up(b0));
        quad(cope, a1, b1, up(b1), up(a1));
      }
    }
    prev = { ...cur, p };
  }
  ab.tris(pos, color, MAT.RUBBLE);
  ab.tris(cope, '#938c80', MAT.RUBBLE);
}

// ---------- trees (village sycamores and Scots pines) ----------
function addTree(ab, x, z, heightAt, rng, kind = 'broad') {
  const y = heightAt(x, z) - 0.2;
  const H = kind === 'pine' ? 9 + rng() * 5 : 7 + rng() * 4;
  ab.add(CYL6, kind === 'pine' ? '#6b4a36' : '#5d5147', M4(x, y + H * 0.35, z, 0, 0.35, H * 0.7, 0.35), MAT.WOOD);
  const blobs = kind === 'pine' ? 4 : 6;
  const leaf = kind === 'pine' ? '#3c5030' : '#56703a';
  const ico = new THREE.IcosahedronGeometry(1, 1);
  for (let k = 0; k < blobs; k++) {
    const a = rng() * 6.28, r = (kind === 'pine' ? 1.2 : 1.6) * rng();
    const yy = kind === 'pine' ? H * (0.72 + 0.28 * rng()) : H * (0.55 + 0.35 * rng());
    const s = kind === 'pine' ? 1.6 + rng() * 1.2 : 2.0 + rng() * 1.4;
    ab.add(ico, leaf, M4(x + Math.cos(a) * r, y + yy, z + Math.sin(a) * r, rng() * 6, s * 1.15, s * (kind === 'pine' ? 0.55 : 0.85), s), MAT.LEAF);
  }
}

// ---------- the whole set ----------
export function makeBuildings(env, heightAt, data = null, quality = 'medium') {
  const ab = new ArtBuilder();
  const low = quality === 'low';
  const dyke = (a, pts, h, o = {}) => addDyke(a, pts, h, low ? { ...o, cheap: true, step: Math.max(o.step || 0.8, 2) } : o);
  const kit = makeKit(ab, heightAt);
  const rng = mulberry32(77);
  const ch = env.clubhouse;
  if (ch) {
    const x = ch.e, z = -ch.n, yaw = ch.yaw || 0;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    // main block: two storeys of dressed sandstone, crow-stepped gables, tall stacks
    const main = kit.house({ x, z, yaw: yaw + Math.PI / 2, w: 28, d: 11, storeys: 2, wall: 'ashlar', crow: true, dormers: 4, porch: true, rng });
    // cross wing towards the course with a big gable and bay
    const wx = x - 9 * c, wz = z + 9 * s;
    kit.house({ x: wx, z: wz, yaw, w: 10, d: 9, storeys: 2, wall: 'ashlar', crow: true, chimneys: 1, rng });
    // single-storey lounge with long windows looking over the 18th
    const lounge = kit.house({ x: x - 7.5 * c + 6 * s, z: z + 7.5 * s - 6 * c + 0, yaw, w: 12, d: 6.5, storeys: 1, wall: 'ashlar', chimneys: 0, rng });
    // back wing (locker rooms) and the pro shop
    kit.house({ x: x + 14 * c, z: z - 14 * s + 2, yaw, w: 15, d: 9, storeys: 1, wall: 'harl', wallColor: '#ebe4d3', roof: 'slate', chimneys: 1, dormers: 2, rng });
    // flagpole with a saltire
    const fx = x - 12 * c, fz = z + 12 * s + 14, fy = heightAt(fx, fz);
    ab.add(CYL, '#f0f0ea', M4(fx, fy + 4.5, fz, 0, 0.12, 9, 0.12), 0);
    ab.add(BOX, '#1f4fb4', M4(fx + 0.6, fy + 8.4, fz, 0, 1.2, 0.8, 0.03), 0);
    ab.add(BOX, '#ffffff', M4(fx + 0.6, fy + 8.4, fz, 0, 1.4, 0.13, 0.04, 0, 0.59), 0);
    ab.add(BOX, '#ffffff', M4(fx + 0.6, fy + 8.4, fz, 0, 1.4, 0.13, 0.04, 0, -0.59), 0);
    // garden dyke round the clubhouse lawn (course side)
    const lp = (lx, lz) => ({ x: x + lx * c + lz * s, z: z - lx * s + lz * c });
    dyke(ab, [lp(-24, 26), lp(-24, -16), lp(-10, -30)], heightAt, { h: 0.9, seed: 11 });
    // a starter's hut (timber, felt roof) and a couple of benches by the first tee
    const hx = x - 30 * c - 4 * s, hz = z + 30 * s - 4 * c, hy = heightAt(hx, hz);
    ab.add(BOX, '#6d5641', M4(hx, hy + 1.2, hz, yaw, 2.6, 2.4, 2.2), MAT.WOOD);
    ab.add(gableRoof(2.6, 2.2, 0.8, 0.3), '#3d3f42', M4(hx, hy + 2.4, hz, yaw), MAT.SLATE);
    ab.add(BOX, PAL.glass, M4(hx - 1.31 * c * 0 + 0.0, hy + 1.5, hz, yaw, 1.6, 0.8, 2.25), MAT.GLASS);
  }
  if (env.villageE != null) {
    const z1 = env.villageZ1 ?? 520;
    const x0 = env.villageE + 40;
    // streets of houses running north-south, with terraces of cottages
    const lots = [];
    for (let k = 0; k < 40; k++) {
      const row = k % 4, col = Math.floor(k / 4);
      const x = x0 + row * 32 + rng() * 8 + (col % 2) * 6;
      const z = 120 + col * 40 + rng() * 8;
      if (ch && Math.hypot(x - ch.e, z + ch.n) < 48) continue;
      if (z > z1 - 14) continue;
      lots.push({ x, z, row, col });
    }
    for (const L of lots) {
      const r = rng();
      const yaw = (rng() - 0.5) * 0.12 + (L.row % 2 ? Math.PI / 2 : 0) * (rng() < 0.3 ? 1 : 0);
      if (r < 0.35) {
        // terrace of single-storey cottages, pantiles or slate
        const n = 2 + (rng() * 3 | 0), cw = 6.5 + rng() * 1.5;
        const roof = rng() < 0.6 ? 'pantile' : 'slate';
        for (let i = 0; i < n; i++) {
          const ox = (i - (n - 1) / 2) * cw;
          kit.house({ x: L.x + ox * Math.cos(yaw), z: L.z - ox * Math.sin(yaw), yaw, w: cw, d: 6, storeys: 1, wall: 'harl', wallColor: PAL.harl[(rng() * PAL.harl.length) | 0], roof, chimneys: i === n - 1 ? 2 : 1, dormers: rng() < 0.4 ? 1 : 0, rng });
        }
      } else if (r < 0.75) {
        // harled two-storey house
        kit.house({ x: L.x, z: L.z, yaw, w: 8.5 + rng() * 3, d: 7 + rng() * 1.5, storeys: 2, wall: 'harl', wallColor: PAL.harl[(rng() * PAL.harl.length) | 0], roof: rng() < 0.8 ? 'slate' : 'pantile', crow: rng() < 0.2, porch: rng() < 0.4, rng });
      } else {
        // stone villa
        kit.house({ x: L.x, z: L.z, yaw, w: 10 + rng() * 3, d: 8.5, storeys: 2, wall: rng() < 0.6 ? 'ashlar' : 'rubble', roof: 'slate', dormers: rng() < 0.5 ? 2 : 0, porch: true, rng });
      }
      // garden trees
      if (rng() < 0.45) addTree(ab, L.x + (rng() - 0.5) * 16, L.z + 10 + rng() * 6, heightAt, rng, rng() < 0.4 ? 'pine' : 'broad');
    }
    // the kirk: rubble nave with lancet windows, a square west tower with a pyramid cap, and its yard wall
    {
      const kx = x0 + 120, kz = Math.min(300, z1 - 40), kyaw = 0.1;
      const k = kit.house({ x: kx, z: kz, yaw: kyaw, w: 18, d: 8, storeys: 1, wall: 'rubble', roof: 'slate', chimneys: 0, rng });
      const tx = -9 - 2.4, tower = 4.8, th = 15;
      k.at(tx, th / 2, 0, tower, th, tower, PAL.whin, MAT.RUBBLE);
      k.at(tx, th + 0.2, 0, tower + 0.3, 0.4, tower + 0.3, PAL.stone2, MAT.ASHLAR);
      const tp = k.loc(tx, th + 0.4, 0);
      ab.add(pyramid(tower + 0.4, 4.2), PAL.slate, M4(tp[0], tp[1], tp[2], kyaw), MAT.SLATE);
      for (const sd of [-1, 1]) { k.at(tx, th - 2.0, sd * (tower / 2 + 0.03), 0.7, 1.4, 0.06, '#1e2226', 0); k.at(tx + sd * (tower / 2 + 0.03), th - 2.0, 0, 0.06, 1.4, 0.7, '#1e2226', 0); }
      for (let i = 0; i < 4; i++) for (const sd of [-1, 1]) k.at(-6 + i * 4, 2.6, sd * 4.04, 0.6, 2.4, 0.06, PAL.glass, MAT.GLASS);
      // yard wall and a few gravestones
      const lp = (lx, lz) => { const c = Math.cos(kyaw), s = Math.sin(kyaw); return { x: kx + lx * c + lz * s, z: kz - lx * s + lz * c }; };
      dyke(ab, [lp(-20, -14), lp(16, -14), lp(16, 14), lp(-20, 14), lp(-20, -14)], heightAt, { h: 1.0, seed: 21 });
      for (let i = 0; i < 18; i++) {
        const g = lp(-17 + (i % 6) * 5.5 + rng(), (i < 6 ? -10 : i < 12 ? 9 : 11.5) + rng());
        const gy = heightAt(g.x, g.z);
        ab.add(BOX, '#8e8a80', M4(g.x, gy + 0.45, g.z, kyaw + (rng() - 0.5) * 0.2, 0.55, 0.9 + rng() * 0.4, 0.12, (rng() - 0.5) * 0.15), MAT.ASHLAR);
      }
    }
    // dry-stone dyke along the village edge (both the course side and a lane behind it)
    const wx = env.villageE + 3;
    dyke(ab, [{ x: wx, z: 96 }, { x: wx + 1.5, z: 220 }, { x: wx - 0.5, z: 360 }, { x: wx + 1, z: z1 - 6 }], heightAt, { seed: 5 });
    dyke(ab, [{ x: wx + 9, z: 96 }, { x: wx + 9.5, z: z1 - 6 }], heightAt, { seed: 6, h: 1.0 });

    // Distant East Lothian coastal & inland hamlets + Scots pine shelterbelt copses (well outside play, 0 extra draw calls)
    const hamlets = [
      { cx: 520, cz: 360, n: low ? 5 : 9, spire: true },    // Dirleton-style hamlet east
      { cx: -650, cz: 1520, n: low ? 4 : 8, spire: false }, // Aberlady / inland farmstead south
      { cx: -2150, cz: 1480, n: low ? 4 : 7, spire: true }, // coastal bay hamlet south-west
    ];
    for (const hm of hamlets) {
      for (let i = 0; i < hm.n; i++) {
        const a = (i / hm.n) * Math.PI * 2 + rng() * 0.5;
        const rad = 18 + rng() * 82;
        const hx = hm.cx + Math.cos(a) * rad, hz = hm.cz + Math.sin(a) * rad;
        if (heightAt(hx, hz) < 2.5) continue;
        const hyaw = (rng() - 0.5) * 0.5;
        kit.house({
          x: hx, z: hz, yaw: hyaw, w: 8 + rng() * 5, d: 6.5 + rng() * 2, storeys: rng() < 0.45 ? 2 : 1,
          wall: rng() < 0.7 ? 'harl' : 'rubble', wallColor: PAL.harl[(rng() * PAL.harl.length) | 0],
          roof: rng() < 0.55 ? 'pantile' : 'slate', chimneys: 1, dormers: 0, rng,
        });
        const tx = hx + (rng() - 0.5) * 26, tz = hz + (rng() - 0.5) * 26;
        if (!low && rng() < 0.7 && heightAt(tx, tz) > 2.5) addTree(ab, tx, tz, heightAt, rng, rng() < 0.45 ? 'pine' : 'broad');
      }
      if (hm.spire && heightAt(hm.cx, hm.cz) > 2.5) {
        const k2 = kit.house({ x: hm.cx, z: hm.cz, yaw: 0.2, w: 16, d: 7.5, storeys: 1, wall: 'rubble', roof: 'slate', chimneys: 0, rng });
        k2.at(-9.5, 7, 0, 4.4, 14, 4.4, PAL.whin, MAT.RUBBLE);
        const tp2 = k2.loc(-9.5, 14, 0);
        ab.add(pyramid(4.8, 5.5), PAL.slate, M4(tp2[0], tp2[1], tp2[2], 0.2), MAT.SLATE);
      }
      // Shelterbelt trees framing each distant hamlet
      const nTrees = low ? 5 : 11;
      for (let t = 0; t < nTrees; t++) {
        const a = rng() * Math.PI * 2, r = 45 + rng() * 95;
        const tx = hm.cx + Math.cos(a) * r, tz = hm.cz + Math.sin(a) * r;
        if (heightAt(tx, tz) > 2.5) addTree(ab, tx, tz, heightAt, rng, rng() < 0.55 ? 'pine' : 'broad');
      }
    }
    // Scattered organic woodland shelterbelts along distant inland farmland well outside the course
    const copses = [
      { cx: 180, cz: 780, n: low ? 4 : 9 },
      { cx: -1240, cz: 1320, n: low ? 4 : 8 },
      { cx: 420, cz: -280, n: low ? 3 : 7 },
    ];
    for (const cp of copses) {
      for (let t = 0; t < cp.n; t++) {
        const tx = cp.cx + (rng() - 0.5) * 95, tz = cp.cz + (rng() - 0.5) * 60;
        if (heightAt(tx, tz) > 2.5) addTree(ab, tx, tz, heightAt, rng, rng() < 0.6 ? 'pine' : 'broad');
      }
    }
  }
  // field dykes on the farmland beyond the course boundary (out of bounds land), on a rotated field grid
  const mat = makeArtMaterial();
  const group = new THREE.Group();
  group.name = 'buildings';
  group.userData.uniforms = mat.userData.uniforms;
  const g = ab.build();
  if (g) { const mesh = new THREE.Mesh(g, mat); mesh.castShadow = !low; mesh.receiveShadow = true; mesh.name = 'village'; group.add(mesh); }
  // field dykes: a separate mesh (it spans the whole course, so it is never culled) that casts no shadow
  if (data && data.cls && !low) {
    const fb = new ArtBuilder();
    addFieldDykes(fb, data, heightAt);
    const fg = fb.build();
    if (fg) { const m = new THREE.Mesh(fg, mat); m.receiveShadow = true; m.name = 'fieldDykes'; group.add(m); }
  }
  return group.children.length ? group : null;
}

// Straight dykes along field boundaries, only where both sides are out-of-bounds farmland well away from play.
function addFieldDykes(ab, data, heightAt) {
  const { W, H, cls, inner } = data;
  const isOOB = (x, z) => {
    const i = Math.floor(x - inner.x0), j = Math.floor(z - inner.z0);
    if (i < 0 || j < 0 || i >= W || j >= H) return false;
    return cls[j * W + i] === SID.OOB;
  };
  // the same field grid as the terrain shader's farmland (190 x 140 m, rotated 30 degrees)
  const ca = Math.cos(Math.PI / 6), sa = Math.sin(Math.PI / 6);
  const toW = (u, v) => ({ x: u * ca - v * sa, z: u * sa + v * ca });
  const okAt = (p) => isOOB(p.x, p.z) && isOOB(p.x + 18, p.z) && isOOB(p.x - 18, p.z) && isOOB(p.x, p.z + 18) && isOOB(p.x, p.z - 18);
  const corners = [toW(0, 0)];
  // bounds of the inner box in field coordinates
  const us = [], vs = [];
  for (const [x, z] of [[inner.x0, inner.z0], [inner.x1, inner.z0], [inner.x0, inner.z1], [inner.x1, inner.z1]]) { us.push(x * ca + z * sa); vs.push(-x * sa + z * ca); }
  const u0 = Math.floor(Math.min(...us) / 190) * 190, u1 = Math.max(...us), v0 = Math.floor(Math.min(...vs) / 140) * 140, v1 = Math.max(...vs);
  let segs = 0;
  const run = (fixed, a0, a1, along, stepL) => {
    let cur = [];
    for (let a = a0; a <= a1; a += stepL) {
      const p = along === 'u' ? toW(a, fixed) : toW(fixed, a);
      if (okAt(p)) cur.push(p);
      else { if (cur.length > 4) { addDyke(ab, [cur[0], cur[cur.length - 1]], heightAt, { seed: segs++, h: 1.05, step: 4, cheap: true }); } cur = []; }
    }
    if (cur.length > 4) addDyke(ab, [cur[0], cur[cur.length - 1]], heightAt, { seed: segs++, h: 1.05, step: 4, cheap: true });
  };
  for (let v = v0; v <= v1; v += 140) run(v, u0, u1, 'u', 6);
  for (let u = u0; u <= u1; u += 190) run(u, v0, v1, 'v', 6);
  return corners;
}
