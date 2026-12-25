// The golfer's sculpted parts: painterly materials, loft builders, body, head, hands and clubs. No textures.
// golfer.js rigs and animates them; golfer-swing.js and golfer-reactions.js hold the movement.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Faithful Scottish links player identities (navy, bottle green, oxblood/claret, heather;
// stone & charcoal tailored trousers; herringbone tweed flat caps), calibrated so clothes
// read richly from behind rather than crushing into a dark silhouette.
export const JUMPERS  = [0x344d78, 0x346447, 0x7b3a40, 0x786e8f];
export const TROUSERS = [0xb9ae93, 0x555c66, 0xae9f85, 0x4f5662];
export const CAPS     = [0x8b7b61, 0x6c6b62, 0x917c5f, 0x606572];
export const COLLARS  = [0xebe5d6, 0xede8da, 0xf0e8d8, 0xe8e4da];

// ------------------------------------------------------------------ painterly material
// Custom MeshLambertMaterial shader: continuous analytic wool cable-knit, herringbone tweed,
// trouser twill, saddle leather, warm skin, and tartan collar (zero pixel textures), plus
// sky-tinted shadow bounce and warm backlit rim so clothes never crush to a black silhouette.
export function makePainterlyMat(hex, kind = 'plain', opts = {}) {
  const mat = new THREE.MeshLambertMaterial({ color: hex, vertexColors: !!opts.vertexColors });
  const kId = { plain: 0, knit: 1, tweed: 2, trouser: 3, leather: 4, skin: 5, club: 6, collar: 7, glove: 8 }[kind] ?? 0;
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGuv;\nvarying vec3 vLP;\nvarying vec3 vWN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vGuv = uv;
        vLP = position;
        vWN = normalize(mat3(modelMatrix) * objectNormal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec2 vGuv;
varying vec3 vLP;
varying vec3 vWN;
float gh2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gn2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gh2(i), gh2(i + vec2(1.0, 0.0)), f.x), mix(gh2(i + vec2(0.0, 1.0)), gh2(i + vec2(1.0, 1.0)), f.x), f.y);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 c = diffuseColor.rgb;
  // Soft gouache brushwork modulation across all sculpted surfaces
  float brush = gn2(vGuv * vec2(10.0, 13.0) + vLP.xy * 6.5) * 0.62 + gn2(vGuv * vec2(24.0, 20.0)) * 0.38;
  c *= 0.93 + 0.14 * brush;
  int kd = ${kId};
  if (kd == 1) {
    // Scottish cable-knit wool jumper: vertical knit ribs, braided cable ridges, soft wool nep & ribbed hem
    float rib = sin(vGuv.x * 132.0) * 0.5 + 0.5;
    float colPhase = vGuv.x * 37.699;
    float cable = sin(vGuv.y * 56.0 + sin(colPhase) * 2.1) * (0.5 + 0.5 * cos(colPhase * 2.0));
    float wool = gn2(vGuv * vec2(42.0, 48.0));
    float hem = 1.0 - smoothstep(0.0, 0.085, vGuv.y) * smoothstep(0.0, 0.075, 1.0 - vGuv.y);
    c *= 0.89 + 0.11 * rib + 0.10 * cable + (wool - 0.5) * 0.07;
    c *= 1.0 - hem * 0.12;
  } else if (kd == 2) {
    // Herringbone tweed flat cap: fine alternating diagonal twill + warm heather/ochre flecks
    float band = floor(vGuv.x * 28.0);
    float dir = mod(band, 2.0) * 2.0 - 1.0;
    float twill = sin(vGuv.x * 150.0 + dir * vGuv.y * 105.0) * 0.5 + 0.5;
    float fleck = gn2(vGuv * vec2(58.0, 58.0));
    c *= 0.88 + 0.18 * twill;
    c = mix(c, c * vec3(1.22, 1.10, 0.84), smoothstep(0.74, 0.91, fleck) * 0.48);
  } else if (kd == 3) {
    // Tailored links wool/cotton trousers: fine diagonal twill weave + subtle pressed side crease
    float twill = sin(vGuv.x * 145.0 + vGuv.y * 118.0) * 0.5 + 0.5;
    float seam = smoothstep(0.96, 1.0, abs(cos(vGuv.x * 6.28318)));
    c *= 0.94 + 0.08 * twill - seam * 0.05;
  } else if (kd == 4) {
    // Classic saddle leather golf shoes & belt: subtle supple grain
    float grain = gn2(vGuv * vec2(38.0, 38.0));
    c *= 0.92 + 0.14 * grain;
  } else if (kd == 5) {
    // Natural warm Scottish coastal skin: rosy warmth on cheeks/nose/ears, cooler earth-shadow in sockets & under jaw
    float warmth = 0.5 + 0.5 * clamp(vWN.y, -1.0, 1.0);
    float blush = smoothstep(0.35, 0.75, gn2(vGuv * vec2(8.0, 10.0) + vLP.xy * 12.0));
    vec3 coolShadow = c * vec3(0.86, 0.70, 0.65);
    vec3 warmLit = c * vec3(1.04, 0.99, 0.94);
    c = mix(coolShadow, warmLit, warmth);
    c = mix(c, c * vec3(1.06, 0.92, 0.87), blush * 0.22);
  } else if (kd == 7) {
    // Subtle Scottish tartan collar peek
    float sx = smoothstep(0.64, 0.82, sin(vGuv.x * 46.0) * 0.5 + 0.5);
    float sy = smoothstep(0.64, 0.82, sin(vGuv.y * 26.0) * 0.5 + 0.5);
    c = mix(c, vec3(0.14, 0.34, 0.24), max(sx, sy) * 0.45);
    c = mix(c, vec3(0.72, 0.22, 0.20), sx * sy * 0.45);
  }
  diffuseColor.rgb = c;
}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  // Painterly sky-bounce floor + warm links backlit rim so figure & clothes always read clearly from behind
  vec3 vn = normalize(normal);
  vec3 vd = normalize(vViewPosition);
  float ndv = clamp(abs(dot(vd, vn)), 0.0, 1.0);
  float rim = pow(1.0 - ndv, 2.1);
  float skyF = 0.5 + 0.5 * clamp(vWN.y, -1.0, 1.0);
  vec3 bounceTone = mix(vec3(0.38, 0.41, 0.47), vec3(0.66, 0.68, 0.72), skyF);
  float fillMul = ${kId === 6 ? '0.72' : kId === 5 ? '0.46' : '0.60'};
  reflectedLight.indirectDiffuse += diffuseColor.rgb * bounceTone * fillMul;
  vec3 rimCol = vec3(1.0, 0.94, 0.80);
  float rimAmt = ${kId === 6 ? '0.45' : kId === 4 ? '0.32' : '0.28'};
  reflectedLight.indirectDiffuse += diffuseColor.rgb * rimCol * rim * (rimAmt + 0.24 * skyF)
    + rimCol * rim * (0.045 + 0.055 * skyF);
  ${kId === 4 || kId === 6 ? 'float sheen = pow(clamp(dot(vn, normalize(vd + vec3(0.25, 0.85, 0.30))), 0.0, 1.0), 14.0); reflectedLight.directDiffuse += vec3(0.26, 0.24, 0.21) * sheen;' : ''}
}`);
  };
  mat.customProgramCacheKey = () => `gullane-golfer-v3-${kind}-${opts.vertexColors ? 'vc' : 'nc'}`;
  return mat;
}

// ------------------------------------------------------------------ smooth sculpted loft builders
// Lofts a watertight, strictly outward-wound anatomical mesh through ordered cross-section rings.
function loftMesh(stations, radialSegs = 16, { capBottom = true, capTop = true, shapeFn = null } = {}) {
  const S = stations.length;
  const R = radialSegs;
  const cols = R + 1;
  const pos = [], uv = [], col = [], idx = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();

  for (let i = 0; i < S; i++) {
    const st = stations[i];
    const vv = S > 1 ? i / (S - 1) : 0;
    const ao = st.ao ?? 1.0;
    e.set(st.pitch || 0, st.yaw || 0, st.roll || 0, 'YXZ');
    q.setFromEuler(e);
    for (let j = 0; j <= R; j++) {
      const u = j / R;
      const th = u * Math.PI * 2;
      const ct = Math.cos(th), sn = Math.sin(th); // ct = +X, sn = +Z (back)
      let lx = ct * st.rx;
      let lz = sn * st.rz;
      if (st.backPush && sn > 0) lz += st.backPush * sn * sn;
      if (st.frontPush && sn < 0) lz -= st.frontPush * sn * sn;
      if (st.sidePinch) lx *= 1 - st.sidePinch * Math.abs(sn);
      if (shapeFn) {
        const res = shapeFn(lx, lz, th, vv, i);
        lx = res[0]; lz = res[1];
      }
      v.set(lx, 0, lz).applyQuaternion(q);
      pos.push(st.cx + v.x, st.cy + v.y, st.cz + v.z);
      uv.push(u, vv);
      const sMod = st.shade ? st.shade(th, vv) : 1.0;
      if (Array.isArray(sMod)) {
        col.push(
          Math.max(0.42, Math.min(1.14, ao * sMod[0])),
          Math.max(0.34, Math.min(1.12, ao * sMod[1])),
          Math.max(0.30, Math.min(1.10, ao * sMod[2])),
        );
      } else {
        const sh = Math.max(0.54, Math.min(1.14, ao * sMod));
        col.push(sh, sh, sh);
      }
    }
  }

  // Verify outward winding automatically at mid-height
  const mi = Math.max(0, Math.min(S - 2, Math.floor((S - 1) / 2)));
  const a0 = mi * cols, b0 = a0 + 1, c0 = (mi + 1) * cols;
  const pA = new THREE.Vector3(pos[a0 * 3], pos[a0 * 3 + 1], pos[a0 * 3 + 2]);
  const pB = new THREE.Vector3(pos[b0 * 3], pos[b0 * 3 + 1], pos[b0 * 3 + 2]);
  const pC = new THREE.Vector3(pos[c0 * 3], pos[c0 * 3 + 1], pos[c0 * 3 + 2]);
  const rad = new THREE.Vector3(pA.x - stations[mi].cx, pA.y - stations[mi].cy, pA.z - stations[mi].cz);
  const faceN = new THREE.Vector3().subVectors(pB, pA).cross(new THREE.Vector3().subVectors(pC, pA));
  const flip = faceN.dot(rad) < 0;

  for (let i = 0; i < S - 1; i++) {
    for (let j = 0; j < R; j++) {
      const a = i * cols + j, b = a + 1, c = (i + 1) * cols + j, d = c + 1;
      if (flip) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
    }
  }
  if (capBottom) {
    const st = stations[0];
    const ci = pos.length / 3;
    const ao = (st.ao ?? 1.0) * 0.94;
    pos.push(st.cx, st.cy, st.cz); uv.push(0.5, 0); col.push(ao, ao, ao);
    for (let j = 0; j < R; j++) { if (flip) idx.push(ci, j, j + 1); else idx.push(ci, j + 1, j); }
  }
  if (capTop) {
    const st = stations[S - 1];
    const base = (S - 1) * cols;
    const ci = pos.length / 3;
    const ao = st.ao ?? 1.0;
    pos.push(st.cx, st.cy, st.cz); uv.push(0.5, 1); col.push(ao, ao, ao);
    for (let j = 0; j < R; j++) { if (flip) idx.push(ci, base + j + 1, base + j); else idx.push(ci, base + j, base + j + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function loftAlongCurve(pts, radii, radialSegs = 14, { aoFn = null, ovalFn = null, capStart = true, capEnd = true } = {}) {
  const dyn = createDynamicLoft(pts.length, radialSegs, { aoFn, ovalFn, capStart, capEnd });
  dyn.update(pts, radii);
  return dyn.geometry;
}

// Reusable zero-GC dynamic loft builder for continuously sculpted IK arms and trouser legs.
export function createDynamicLoft(numStations, radialSegs = 14, { aoFn = null, ovalFn = null, capStart = true, capEnd = true, refAxis = null } = {}) {
  const N = numStations;
  const R = radialSegs;
  const cols = R + 1;
  const vertCount = N * cols + (capStart ? 1 : 0) + (capEnd ? 1 : 0);
  const posArr = new Float32Array(vertCount * 3);
  const uvArr = new Float32Array(vertCount * 2);
  const colArr = new Float32Array(vertCount * 3);
  const cosT = new Float32Array(cols);
  const sinT = new Float32Array(cols);
  for (let j = 0; j <= R; j++) {
    const th = (j / R) * Math.PI * 2;
    cosT[j] = Math.cos(th);
    sinT[j] = Math.sin(th);
  }
  for (let i = 0; i < N; i++) {
    const vv = N > 1 ? i / (N - 1) : 0;
    const ao = aoFn ? aoFn(vv) : 1.0;
    for (let j = 0; j <= R; j++) {
      const vi = i * cols + j;
      uvArr[vi * 2] = j / R;
      uvArr[vi * 2 + 1] = vv;
      colArr[vi * 3] = ao; colArr[vi * 3 + 1] = ao; colArr[vi * 3 + 2] = ao;
    }
  }
  let capStartIdx = -1, capEndIdx = -1;
  let cursor = N * cols;
  if (capStart) {
    capStartIdx = cursor++;
    const ao = aoFn ? aoFn(0) * 0.92 : 0.92;
    uvArr[capStartIdx * 2] = 0.5; uvArr[capStartIdx * 2 + 1] = 0;
    colArr[capStartIdx * 3] = ao; colArr[capStartIdx * 3 + 1] = ao; colArr[capStartIdx * 3 + 2] = ao;
  }
  if (capEnd) {
    capEndIdx = cursor++;
    const ao = aoFn ? aoFn(1) : 1.0;
    uvArr[capEndIdx * 2] = 0.5; uvArr[capEndIdx * 2 + 1] = 1;
    colArr[capEndIdx * 3] = ao; colArr[capEndIdx * 3 + 1] = ao; colArr[capEndIdx * 3 + 2] = ao;
  }

  // Right-handed frame (n, b, t) with b = t × n: (+b) × (+t) = +n (strictly outward!)
  const idx = [];
  for (let i = 0; i < N - 1; i++) {
    for (let j = 0; j < R; j++) {
      const a = i * cols + j, b = a + 1, c = (i + 1) * cols + j, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  if (capStart) for (let j = 0; j < R; j++) idx.push(capStartIdx, j + 1, j);
  if (capEnd) { const base = (N - 1) * cols; for (let j = 0; j < R; j++) idx.push(capEndIdx, base + j, base + j + 1); }

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(posArr, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geometry.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  geometry.setIndex(idx);

  const tangents = Array.from({ length: N }, () => new THREE.Vector3());
  const normals = Array.from({ length: N }, () => new THREE.Vector3());
  const binormals = Array.from({ length: N }, () => new THREE.Vector3());
  const rotQ = new THREE.Quaternion();
  const refA = (refAxis || new THREE.Vector3(0, 0, 1)).clone().normalize();
  const refB = new THREE.Vector3(1, 0, 0);

  function update(pts, radii) {
    for (let i = 0; i < N; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(N - 1, i + 1)];
      tangents[i].subVectors(next, prev);
      if (tangents[i].lengthSq() < 1e-8) tangents[i].set(0, -1, 0);
      else tangents[i].normalize();
    }
    const r0 = Math.abs(tangents[0].dot(refA)) < 0.9 ? refA : refB;
    normals[0].crossVectors(tangents[0], r0).normalize();
    binormals[0].crossVectors(tangents[0], normals[0]).normalize();
    for (let i = 1; i < N; i++) {
      rotQ.setFromUnitVectors(tangents[i - 1], tangents[i]);
      normals[i].copy(normals[i - 1]).applyQuaternion(rotQ).normalize();
      binormals[i].crossVectors(tangents[i], normals[i]).normalize();
    }
    for (let i = 0; i < N; i++) {
      const p = pts[i], n = normals[i], b = binormals[i];
      const vv = N > 1 ? i / (N - 1) : 0;
      const rr = Array.isArray(radii[i]) ? radii[i] : [radii[i], radii[i]];
      for (let j = 0; j <= R; j++) {
        let cx = cosT[j] * rr[0];
        let cy = sinT[j] * rr[1];
        if (ovalFn) { const o = ovalFn(cx, cy, (j / R) * Math.PI * 2, vv); cx = o[0]; cy = o[1]; }
        const off = (i * cols + j) * 3;
        posArr[off]     = p.x + n.x * cx + b.x * cy;
        posArr[off + 1] = p.y + n.y * cx + b.y * cy;
        posArr[off + 2] = p.z + n.z * cx + b.z * cy;
      }
    }
    if (capStart) { const o = capStartIdx * 3; posArr[o] = pts[0].x; posArr[o + 1] = pts[0].y; posArr[o + 2] = pts[0].z; }
    if (capEnd)   { const o = capEndIdx * 3;   posArr[o] = pts[N - 1].x; posArr[o + 1] = pts[N - 1].y; posArr[o + 2] = pts[N - 1].z; }
    posAttr.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }

  return { geometry, update };
}

// Analytic 2-bone IK solver
const _ikDir = new THREE.Vector3();
const _ikPerp = new THREE.Vector3();
export function solveTwoBoneIK(S, W, L1, L2, pole, out) {
  _ikDir.subVectors(W, S);
  const rawD = _ikDir.length();
  const minD = Math.max(0.08, Math.abs(L1 - L2) + 0.02);
  const maxD = L1 + L2 - 0.008;
  const d = Math.max(minD, Math.min(maxD, rawD));
  if (rawD > 1e-5) _ikDir.multiplyScalar(1 / rawD);
  else _ikDir.set(0, -1, 0);
  const cosA = Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
  const along = L1 * cosA;
  const bend = L1 * Math.sqrt(Math.max(0, 1 - cosA * cosA));
  _ikPerp.copy(pole).addScaledVector(_ikDir, -pole.dot(_ikDir));
  if (_ikPerp.lengthSq() < 1e-6) _ikPerp.set(0, 0, -1);
  else _ikPerp.normalize();
  return out.copy(S).addScaledVector(_ikDir, along).addScaledVector(_ikPerp, bend);
}

// ------------------------------------------------------------------ sculpted anatomical parts

export function buildTorsoGeometry() {
  // Natural cable-knit wool jumper: drapes cleanly over the belt, tapers naturally at the waist,
  // broadens smoothly into athletic upper back/chest and sloped trapezius shoulders (zero shoulder-pad ledges).
  return loftMesh([
    { cx: 0, cy: -0.060, cz:  0.004, rx: 0.187, rz: 0.134, frontPush: 0.022, ao: 0.85 }, // ribbed jumper hem below waist
    { cx: 0, cy:  0.010, cz:  0.002, rx: 0.183, rz: 0.128, frontPush: 0.016, ao: 0.91 }, // waist hem band
    { cx: 0, cy:  0.105, cz:  0.008, rx: 0.158, rz: 0.110, ao: 0.96 }, // tapered waist
    { cx: 0, cy:  0.205, cz:  0.011, rx: 0.170, rz: 0.116, ao: 0.99 }, // lower ribcage
    { cx: 0, cy:  0.310, cz:  0.004, rx: 0.194, rz: 0.125, backPush: 0.012, frontPush: 0.012, ao: 1.03 }, // lats & chest
    { cx: 0, cy:  0.405, cz: -0.005, rx: 0.208, rz: 0.124, backPush: 0.014, frontPush: 0.014, ao: 1.05 }, // upper chest / deltoid blend
    { cx: 0, cy:  0.468, cz: -0.010, rx: 0.190, rz: 0.106, backPush: 0.008, ao: 1.06 }, // rounded natural shoulder crest
    { cx: 0, cy:  0.514, cz: -0.012, rx: 0.142, rz: 0.088, ao: 1.03 }, // trapezius slope
    { cx: 0, cy:  0.542, cz: -0.012, rx: 0.088, rz: 0.080, ao: 0.96 }, // ribbed crew neck
    { cx: 0, cy:  0.554, cz: -0.012, rx: 0.072, rz: 0.070, ao: 0.88 }, // neckline inner rim
  ], 22, {
    shapeFn: (lx, lz, th, v) => {
      const sn = Math.sin(th);
      if (sn > 0.35 && v > 0.16 && v < 0.84) {
        const dip = Math.pow(Math.max(0, sn - 0.52) / 0.48, 2) * 0.012 * Math.sin(v * Math.PI);
        lz -= dip;
      }
      return [lx, lz];
    },
  });
}

export function buildShirtCollarGeometry() {
  // Folded Scottish collared shirt peeking neatly above the knitted jumper neckline
  return loftMesh([
    { cx: 0, cy: 0.530, cz: -0.012, rx: 0.078, rz: 0.074, ao: 0.93 },
    { cx: 0, cy: 0.562, cz: -0.013, rx: 0.084, rz: 0.080, ao: 1.03 },
    { cx: 0, cy: 0.576, cz: -0.013, rx: 0.073, rz: 0.070, ao: 1.05 },
    { cx: 0, cy: 0.568, cz: -0.013, rx: 0.060, rz: 0.060, ao: 0.92 },
  ], 18);
}

export function buildPelvisGeometry() {
  // Sleek tailored trouser hips & seat blending smoothly into both upper thighs (no shelf or belt bleed!)
  return loftMesh([
    { cx: 0, cy: -0.148, cz: 0.004, rx: 0.138, rz: 0.088, ao: 0.86 }, // smooth lower trouser seat blend
    { cx: 0, cy: -0.098, cz: 0.008, rx: 0.166, rz: 0.106, backPush: 0.008, ao: 0.95 }, // tailored seat contour
    { cx: 0, cy: -0.036, cz: 0.006, rx: 0.166, rz: 0.108, backPush: 0.006, ao: 0.99 }, // mid-hip
    { cx: 0, cy:  0.016, cz: 0.003, rx: 0.146, rz: 0.096, ao: 0.95 }, // waistband (strictly inside jumper hem)
    { cx: 0, cy:  0.050, cz: 0.002, rx: 0.128, rz: 0.084, ao: 0.90 }, // inner tuck inside jumper
  ], 20);
}

export function buildBeltGeometry() {
  return loftMesh([
    { cx: 0, cy: -0.024, cz: 0.005, rx: 0.168, rz: 0.113, ao: 0.92 },
    { cx: 0, cy: -0.005, cz: 0.004, rx: 0.170, rz: 0.115, ao: 1.04 },
    { cx: 0, cy:  0.014, cz: 0.004, rx: 0.168, rz: 0.113, ao: 0.94 },
  ], 20, { capBottom: false, capTop: false });
}

export function buildGolfShoeGroup(mats) {
  // Classic sculpted Scottish links saddle golf shoe (zero boxes): curved sole, leather upper, saddle strap.
  const g = new THREE.Group();
  const upperGeo = loftMesh([
    { cx: 0, cy: 0.016, cz: -0.032, rx: 0.053, rz: 0.132, ao: 0.88 },
    { cx: 0, cy: 0.037, cz: -0.034, rx: 0.055, rz: 0.136, ao: 1.00 },
    { cx: 0, cy: 0.060, cz: -0.012, rx: 0.049, rz: 0.114, ao: 1.05 },
    { cx: 0, cy: 0.084, cz:  0.022, rx: 0.044, rz: 0.072, ao: 1.00 },
    { cx: 0, cy: 0.098, cz:  0.030, rx: 0.040, rz: 0.054, ao: 0.92 },
  ], 16, {
    shapeFn: (lx, lz, th) => {
      const sn = Math.sin(th);
      if (sn < 0) lx *= 0.84 + 0.16 * (1 + sn);
      return [lx, lz];
    },
  });
  const soleGeo = loftMesh([
    { cx: 0, cy: 0.002, cz: -0.032, rx: 0.057, rz: 0.138, ao: 0.88 },
    { cx: 0, cy: 0.019, cz: -0.032, rx: 0.058, rz: 0.140, ao: 1.03 },
  ], 16, {
    shapeFn: (lx, lz, th) => {
      const sn = Math.sin(th);
      if (sn < 0) lx *= 0.85 + 0.15 * (1 + sn);
      return [lx, lz];
    },
  });
  const saddleGeo = loftMesh([
    { cx: 0, cy: 0.019, cz: -0.008, rx: 0.057, rz: 0.042, ao: 0.94 },
    { cx: 0, cy: 0.065, cz: -0.002, rx: 0.051, rz: 0.038, ao: 1.04 },
    { cx: 0, cy: 0.082, cz:  0.005, rx: 0.044, rz: 0.030, ao: 0.96 },
  ], 14, { capBottom: false, capTop: false });

  g.add(new THREE.Mesh(soleGeo, mats.sole), new THREE.Mesh(upperGeo, mats.shoe), new THREE.Mesh(saddleGeo, mats.saddle));
  return g;
}

export function buildHeadGroup(mats) {
  // Natural adult head with clearly sculpted brow ridge, recessed shaded eye sockets, believable nose
  // bridge/tip/alae, cheekbones, subtle lip/mouth plane, defined jaw & chin, sculpted ears, nape hair,
  // and snug herringbone tweed flat cap. The movable features (eyes, brows, mouth) are in buildFace.
  const g = new THREE.Group();

  // Compact natural neck with subtle sternocleidomastoid taper & under-jaw shadow
  const neckGeo = loftMesh([
    { cx: 0, cy: -0.032, cz:  0.002, rx: 0.059, rz: 0.061, ao: 0.86 },
    { cx: 0, cy:  0.012, cz: -0.002, rx: 0.052, rz: 0.055, ao: 0.94 },
    { cx: 0, cy:  0.058, cz: -0.007, rx: 0.054, rz: 0.057, ao: 0.84 },
  ], 16);
  g.add(new THREE.Mesh(neckGeo, mats.skin));

  // Warm-sienna anatomical facial shading: deepens recessed eye sockets, under-nose, lip plane & jaw
  // underside in warm painterly portrait tones (not flat grey) so face reads clearly even at tee distance.
  const faceShade = (th, v) => {
    const sn = Math.sin(th); // -1 = front face (-Z), +1 = back of head (+Z)
    const ct = Math.cos(th);
    if (sn > -0.20) {
      const jawBack = v < 0.16 ? 0.16 * (1 - v / 0.16) : 0;
      return [1 - jawBack * 0.75, 1 - jawBack * 1.05, 1 - jawBack * 1.15];
    }
    const frontK = Math.min(1, (-sn - 0.20) / 0.42);
    let shade = 0.0; // > 0 darkens in warm umber-sienna; < 0 lifts in sunlit peach
    // Deepened natural eye sockets beneath the overhanging brow ridge
    const sockX = Math.exp(-Math.pow((Math.abs(ct) - 0.34) / 0.165, 2));
    const sockY = Math.exp(-Math.pow((v - 0.54) / 0.068, 2));
    shade += 0.38 * sockX * sockY * frontK;
    // Upper orbital crease accent (natural shadow fold, zero cartoon dots)
    const lidY = Math.exp(-Math.pow((v - 0.558) / 0.025, 2));
    shade += 0.14 * sockX * lidY * frontK;
    // Sunlit brow ridge catchlight right above the sockets
    const browY = Math.exp(-Math.pow((v - 0.64) / 0.045, 2));
    const browX = Math.exp(-Math.pow(Math.abs(ct) / 0.58, 2));
    shade -= 0.10 * browX * browY * frontK;
    // Nose bridge catchlight & rich under-nose shadow
    const noseMid = Math.exp(-Math.pow(ct / 0.135, 2));
    const noseBridge = Math.exp(-Math.pow((v - 0.495) / 0.088, 2));
    const underNose = Math.exp(-Math.pow((v - 0.352) / 0.044, 2)) * Math.exp(-Math.pow(ct / 0.21, 2));
    shade -= 0.10 * noseMid * noseBridge * frontK;
    shade += 0.30 * underNose * frontK;
    // Cheekbone warm highlight + sculpted sub-cheek hollow
    const cheekX = Math.exp(-Math.pow((Math.abs(ct) - 0.56) / 0.18, 2));
    const cheekHi = Math.exp(-Math.pow((v - 0.43) / 0.065, 2));
    const cheekHollow = Math.exp(-Math.pow((v - 0.275) / 0.075, 2));
    shade -= 0.08 * cheekX * cheekHi * frontK;
    shade += 0.14 * cheekX * cheekHollow * frontK;
    // Subtle sculpted mouth/lip shadow & chin cleft
    const mouthX = Math.exp(-Math.pow(ct / 0.25, 2));
    const lipLine = Math.exp(-Math.pow((v - 0.245) / 0.024, 2));
    const underLip = Math.exp(-Math.pow((v - 0.185) / 0.030, 2)) * Math.exp(-Math.pow(ct / 0.18, 2));
    shade += 0.23 * mouthX * lipLine * frontK;
    shade += 0.14 * underLip * frontK;
    // Crisp jaw underside shadow separating jaw clearly from neck
    if (v < 0.16) shade += 0.24 * (1 - v / 0.16);
    if (shade >= 0) {
      // Warm sienna-terracotta portrait shadow (R drops least, B drops most)
      return [1 - shade * 0.72, 1 - shade * 1.02, 1 - shade * 1.18];
    }
    const lift = -shade;
    return [1 + lift * 1.05, 1 + lift * 0.96, 1 + lift * 0.85];
  };

  // High-resolution sculpted adult head & face (28 radial × 12 vertical stations; occiput tucked inside hair/cap)
  const headGeo = loftMesh([
    { cx: 0, cy: 0.042, cz: -0.015, rx: 0.030, rz: 0.036, ao: 0.78, shade: faceShade }, // under-chin base
    { cx: 0, cy: 0.056, cz: -0.014, rx: 0.044, rz: 0.056, frontPush: 0.018, ao: 0.94, shade: faceShade }, // defined chin
    { cx: 0, cy: 0.074, cz: -0.010, rx: 0.059, rz: 0.071, frontPush: 0.012, ao: 0.98, shade: faceShade }, // sculpted jaw corner
    { cx: 0, cy: 0.092, cz: -0.007, rx: 0.066, rz: 0.077, frontPush: 0.011, ao: 1.00, shade: faceShade }, // lips & mouth plane
    { cx: 0, cy: 0.109, cz: -0.005, rx: 0.070, rz: 0.081, frontPush: 0.009, ao: 1.01, shade: faceShade }, // cheeks & philtrum
    { cx: 0, cy: 0.125, cz: -0.004, rx: 0.073, rz: 0.083, frontPush: 0.011, ao: 1.03, shade: faceShade }, // cheekbones & nose tip
    { cx: 0, cy: 0.141, cz: -0.004, rx: 0.071, rz: 0.082, frontPush: 0.005, ao: 1.01, shade: faceShade }, // eye sockets & nasal bridge
    { cx: 0, cy: 0.156, cz: -0.004, rx: 0.073, rz: 0.085, frontPush: 0.014, ao: 1.04, shade: faceShade }, // overhanging brow ridge
    { cx: 0, cy: 0.172, cz: -0.004, rx: 0.072, rz: 0.082, frontPush: 0.005, ao: 1.00, shade: faceShade }, // forehead
    { cx: 0, cy: 0.190, cz: -0.004, rx: 0.068, rz: 0.078, ao: 0.96 }, // upper forehead inside cap
    { cx: 0, cy: 0.212, cz: -0.002, rx: 0.054, rz: 0.063, ao: 0.92 }, // cranium inside cap
    { cx: 0, cy: 0.228, cz:  0.000, rx: 0.026, rz: 0.031, ao: 0.88 }, // crown top
  ], 28, {
    shapeFn: (lx, lz, th, v) => {
      const sn = Math.sin(th); // -1 = face (-Z), +1 = occiput (+Z)
      const ct = Math.cos(th);
      const act = Math.abs(ct);
      if (sn < -0.25) {
        const fk = Math.min(1, (-sn - 0.25) / 0.55);
        // Defined adult jawline & slight cheek taper
        if (v > 0.12 && v < 0.34 && act > 0.48 && act < 0.90) {
          const jaw = Math.sin(((v - 0.12) / 0.22) * Math.PI) * Math.exp(-Math.pow((act - 0.72) / 0.16, 2));
          lx += Math.sign(ct) * 0.007 * jaw;
          lz -= 0.004 * jaw;
        }
        // Zygomatic cheekbone shelf
        if (v > 0.34 && v < 0.54 && act > 0.34 && act < 0.82) {
          const ck = Math.sin(((v - 0.34) / 0.20) * Math.PI) * Math.exp(-Math.pow((act - 0.56) / 0.18, 2));
          lx += Math.sign(ct) * 0.005 * ck;
          lz -= 0.007 * ck * fk;
        }
        // Sculpted nose: bridge descending from glabella to prominent nasal tip & subtle nostrils
        if (sn < -0.72 && v > 0.34 && v < 0.67) {
          const bridgeK = Math.exp(-Math.pow((v - 0.455) / 0.115, 2));
          const tipK = Math.exp(-Math.pow((v - 0.422) / 0.055, 2));
          const narrowW = Math.exp(-Math.pow(ct / 0.145, 2));
          const flareW = Math.exp(-Math.pow((act - 0.14) / 0.075, 2)) * Math.exp(-Math.pow((v - 0.40) / 0.042, 2));
          lz -= (0.019 * bridgeK + 0.013 * tipK) * narrowW * fk;
          lz -= 0.008 * flareW * fk;
        }
        // Deepened orbital eye sockets beneath overhanging brow ridge
        if (sn < -0.52 && act > 0.12 && act < 0.64 && v > 0.47 && v < 0.63) {
          const sx = Math.exp(-Math.pow((act - 0.34) / 0.15, 2));
          const sy = Math.sin(((v - 0.47) / 0.16) * Math.PI);
          lz += 0.016 * sx * sy * fk;
        }
        // Prominent brow ridge arching cleanly over the sockets
        if (sn < -0.52 && act < 0.66 && v > 0.59 && v < 0.72) {
          const bx = Math.exp(-Math.pow(act / 0.52, 2));
          const by = Math.sin(((v - 0.59) / 0.13) * Math.PI);
          lz -= 0.008 * bx * by * fk;
        }
        // Subtle natural lips & chin cleft contour
        if (sn < -0.75 && act < 0.32 && v > 0.16 && v < 0.32) {
          const mx = Math.exp(-Math.pow(ct / 0.20, 2));
          const upperLip = Math.exp(-Math.pow((v - 0.275) / 0.028, 2));
          const mouthDip = Math.exp(-Math.pow((v - 0.245) / 0.018, 2));
          const lowerLip = Math.exp(-Math.pow((v - 0.215) / 0.025, 2));
          lz -= (0.005 * upperLip + 0.004 * lowerLip - 0.005 * mouthDip) * mx * fk;
        }
      }
      return [lx, lz];
    },
  });
  g.add(new THREE.Mesh(headGeo, mats.skin));

  // Curved human ears (helix + lobe)
  for (const side of [-1, 1]) {
    // Curved C-shaped outer ear helix & soft lobe tucked cleanly at side of head
    const earG = new THREE.Group();
    earG.position.set(side * 0.070, 0.130, 0.006);
    earG.rotation.y = side * -0.26;
    earG.rotation.z = side * -0.12;
    const helixPts = [
      new THREE.Vector3(0.000, -0.024, -0.004), // ear lobe
      new THREE.Vector3(side * 0.006, -0.016,  0.006), // lower rim
      new THREE.Vector3(side * 0.010,  0.002,  0.012), // back helix curve
      new THREE.Vector3(side * 0.008,  0.020,  0.007), // upper helix
      new THREE.Vector3(side * 0.002,  0.024, -0.005), // front ear root
    ];
    earG.add(new THREE.Mesh(loftAlongCurve(helixPts, [0.0065, 0.0060, 0.0058, 0.0055, 0.0045], 8, { aoFn: () => 0.96 }), mats.skin));
    // Soft recessed ear concha backing
    const conchaGeo = loftMesh([
      { cx: 0, cy: -0.020, cz: 0.001, rx: 0.004, rz: 0.008, ao: 0.76 },
      { cx: 0, cy:  0.000, cz: 0.003, rx: 0.006, rz: 0.012, ao: 0.72 },
      { cx: 0, cy:  0.019, cz: 0.001, rx: 0.004, rz: 0.009, ao: 0.78 },
    ], 8);
    earG.add(new THREE.Mesh(conchaGeo, mats.skin));
    g.add(earG);
  }

  // Full sculpted nape hair & sideburns enveloping the back of the head cleanly under the flat cap
  const hairGeo = loftMesh([
    { cx: 0, cy: 0.076, cz: 0.032, rx: 0.056, rz: 0.048, ao: 0.88 }, // neat nape hairline
    { cx: 0, cy: 0.118, cz: 0.018, rx: 0.075, rz: 0.080, ao: 0.95 }, // sides & back
    { cx: 0, cy: 0.162, cz: 0.010, rx: 0.080, rz: 0.095, ao: 0.99 }, // generous wrap behind ears & occiput
    { cx: 0, cy: 0.194, cz: 0.008, rx: 0.076, rz: 0.092, ao: 0.93 }, // tucked securely inside cap
  ], 18, {
    shapeFn: (lx, lz, th) => {
      const sn = Math.sin(th);
      if (sn < -0.10) {
        const pull = Math.min(1, (-sn - 0.10) / 0.55);
        lz += pull * 0.062;
        lx *= 1 - pull * 0.24;
      }
      return [lx, lz];
    },
  });
  g.add(new THREE.Mesh(hairGeo, mats.hair));

  // Classic Scottish Herringbone Tweed Flat Cap sitting naturally just above the sculpted brow
  const capGroup = new THREE.Group();
  capGroup.position.set(0, 0.183, 0.000);
  capGroup.rotation.x = 0.10; // set back a little so the eyes show from the front
  const crownGeo = loftMesh([
    { cx: 0, cy: -0.012, cz:  0.012, rx: 0.083, rz: 0.104, ao: 0.88 }, // snug rear band over hair
    { cx: 0, cy:  0.012, cz: -0.006, rx: 0.096, rz: 0.118, frontPush: 0.025, ao: 0.99 }, // soft tweed fullness
    { cx: 0, cy:  0.042, cz: -0.012, rx: 0.100, rz: 0.124, frontPush: 0.024, ao: 1.05 }, // broad flat-cap crown
    { cx: 0, cy:  0.066, cz: -0.006, rx: 0.076, rz: 0.095, ao: 1.06 }, // gentle dome
    { cx: 0, cy:  0.078, cz:  0.000, rx: 0.032, rz: 0.040, ao: 1.04 }, // soft top
  ], 20);
  capGroup.add(new THREE.Mesh(crownGeo, mats.cap));

  // Curved crescent peak/visor (zero BoxGeometry)
  const brimPts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const ang = -Math.PI * 0.42 + t * Math.PI * 0.84;
    brimPts.push(new THREE.Vector3(Math.sin(ang) * 0.083, -0.004 - Math.cos(ang) * 0.008, -0.074 - Math.cos(ang) * 0.062));
  }
  const brimGeo = loftAlongCurve(brimPts, brimPts.map((_, i) => {
    const k = Math.sin((i / 10) * Math.PI);
    return [0.007 + k * 0.004, 0.016 + k * 0.022];
  }), 10, { aoFn: () => 0.90 });
  capGroup.add(new THREE.Mesh(brimGeo, mats.capBrim));

  // Tiny covered top button
  const btnGeo = loftMesh([
    { cx: 0, cy: 0.076, cz: 0, rx: 0.011, rz: 0.011, ao: 0.92 },
    { cx: 0, cy: 0.083, cz: 0, rx: 0.009, rz: 0.009, ao: 1.06 },
  ], 10);
  capGroup.add(new THREE.Mesh(btnGeo, mats.capBrim));

  g.add(capGroup);
  return g;
}

// Movable features, simple and a little bold so an expression still reads on a phone.
// setMood('calm' | 'happy' | 'joy' | 'sad' | 'wince'); blink(0..1)
export function buildFace(mats) {
  const group = new THREE.Group();
  const eyes = []; const brows = [];
  const ball = new THREE.SphereGeometry(1, 12, 8); withColor(ball);
  for (const side of [-1, 1]) {
    const eye = new THREE.Group(); eye.position.set(side * 0.0270, 0.1405, -0.0745); eye.rotation.y = side * -0.26;
    const white = new THREE.Mesh(ball, mats.eye); white.scale.set(0.0125, 0.0078, 0.0070);
    const iris = new THREE.Mesh(ball, mats.iris); iris.scale.set(0.0056, 0.0062, 0.0030); iris.position.set(side * -0.0012, 0.0002, -0.0056);
    eye.add(white, iris); group.add(eye); eyes.push(eye);
    const brow = new THREE.Group(); brow.position.set(side * 0.028, 0.1560, -0.0905); brow.rotation.y = side * -0.28;
    brow.add(new THREE.Mesh(loftAlongCurve([
      new THREE.Vector3(side * -0.015, -0.0012, -0.001), new THREE.Vector3(0, 0.0022, -0.001), new THREE.Vector3(side * 0.018, -0.0022, 0.004),
    ], [0.0030, 0.0042, 0.0024], 6, { aoFn: () => 0.8 }), mats.hair));
    group.add(brow); brows.push(brow);
  }
  const lips = (halfW, bend, r) => {
    const pts = []; for (let i = 0; i <= 6; i++) { const u = i / 3 - 1; pts.push(new THREE.Vector3(u * halfW, bend * (u * u - 0.4), 0.016 * u * u)); }
    return loftAlongCurve(pts, pts.map((_, i) => r * (0.45 + 0.55 * Math.sin((i / 6) * Math.PI))), 6);
  };
  const mouths = {
    calm: new THREE.Mesh(lips(0.019, 0.0030, 0.0032), mats.lip), happy: new THREE.Mesh(lips(0.025, 0.0100, 0.0038), mats.lip),
    sad: new THREE.Mesh(lips(0.019, -0.0085, 0.0036), mats.lip), wince: new THREE.Group(), joy: new THREE.Group(),
  };
  const grin = (m, w, h) => { const d = new THREE.Mesh(ball, mats.lip); d.scale.set(w, h, 0.0060); const t = new THREE.Mesh(ball, mats.eye); t.scale.set(w * 0.82, h * 0.42, 0.0040); t.position.set(0, h * 0.34, -0.0030); m.add(d, t); };
  grin(mouths.joy, 0.0200, 0.0105); grin(mouths.wince, 0.0190, 0.0060);
  for (const m of Object.values(mouths)) { m.position.set(0, 0.0925, -0.0985); group.add(m); }
  const BROW = { calm: [0, 0], happy: [0.002, -0.05], joy: [0.005, -0.12], sad: [0.002, 0.42], wince: [-0.003, -0.34] }; // [lift, inner-end tilt]
  let mood = null;
  const face = {
    group,
    get mood() { return mood; },
    setMood(m) {
      if (m === mood || !mouths[m]) return; mood = m;
      for (const k in mouths) mouths[k].visible = k === m;
      brows.forEach((b, i) => { b.position.y = 0.156 + BROW[m][0]; b.rotation.z = (i ? 1 : -1) * -BROW[m][1]; });
    },
    blink(k) { const open = mood === 'wince' ? 0.35 : mood === 'joy' ? 0.75 : 1; eyes.forEach((e) => { e.scale.y = Math.max(0.08, open * (1 - k)); }); },
  };
  face.setMood('calm');
  return face;
}

// A closed hand around local Y (thumb side up). The same shape grips the club and makes the fist in a celebration.
export function buildHandGeometry(isLead) {
  const palm = loftMesh([
    { cx: 0, cy: -0.040, cz:  0.002, rx: 0.025, rz: 0.024, ao: 0.89 },
    { cx: 0, cy: -0.016, cz:  0.003, rx: 0.034, rz: 0.031, backPush: 0.006, ao: 1.00 },
    { cx: 0, cy:  0.014, cz:  0.003, rx: 0.035, rz: 0.031, backPush: 0.006, ao: 1.03 },
    { cx: 0, cy:  0.040, cz:  0.001, rx: 0.026, rz: 0.024, ao: 0.95 },
  ], 14, {
    // four soft knuckle ridges across the fingers
    shapeFn: (lx, lz, th, v) => { const k = 1 + 0.05 * Math.cos(v * Math.PI * 8) * Math.max(0, -Math.sin(th)); return [lx * k, lz * k]; },
  });
  const s = isLead ? -1 : 1;
  const thumb = loftAlongCurve([
    new THREE.Vector3(s * 0.022, 0.024, -0.012), new THREE.Vector3(s * 0.014, -0.004, -0.024), new THREE.Vector3(s * 0.005, -0.030, -0.022),
  ], [0.011, 0.010, 0.008], 8, { aoFn: () => 1.02 });
  return mergeGeometries([palm, thumb]);
}

// ------------------------------------------------------------------ clubs
// Clubhead frame at address: -Y down the shaft, -X towards the target, -Z out to the toe. The origin is the hosel.
// dist: ball to feet (m); ballFwd: how far forward the ball sits in the stance; hands: how far the hands lead at impact.
export const CLUB_SPECS = {
  driver: { dist: 0.76, ballFwd: 0.11, loft: 0.18, wood: 1.0,  hands: 0.00 },
  wood:   { dist: 0.72, ballFwd: 0.08, loft: 0.27, wood: 0.78, hands: 0.02 },
  hybrid: { dist: 0.68, ballFwd: 0.06, loft: 0.38, wood: 0.60, hands: 0.03 },
  iron:   { dist: 0.63, ballFwd: 0.03, loft: 0.55, blade: 1.0, hands: 0.045 },
  wedge:  { dist: 0.57, ballFwd: 0.00, loft: 0.92, blade: 1.12, hands: 0.05 },
  putter: { dist: 0.50, ballFwd: 0.04, loft: 0.05, hands: 0.0 },
};

function bladeGeometry(size, loft) {
  // Iron profile in the heel-to-toe plane: low heel, high rounded toe, slightly curved sole
  const sh = new THREE.Shape();
  const S = size;
  sh.moveTo(0.012, 0.012 * S);
  sh.lineTo(-0.006, 0.020 * S);
  sh.quadraticCurveTo(-0.045 * S, 0.040 * S, -0.066 * S, 0.044 * S);
  sh.quadraticCurveTo(-0.086 * S, 0.036 * S, -0.082 * S, 0.010 * S);
  sh.quadraticCurveTo(-0.076 * S, -0.014 * S, -0.050 * S, -0.016 * S);
  sh.quadraticCurveTo(-0.015 * S, -0.017 * S, 0.006, -0.010 * S);
  sh.quadraticCurveTo(0.016, 0.000, 0.012, 0.012 * S);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.007, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.0025, bevelSegments: 2, curveSegments: 6 });
  g.rotateY(-Math.PI / 2); // profile x -> heel/toe (z), extrusion -> target line (x)
  g.translate(0.004, 0, 0);
  g.rotateZ(-loft); // lay the face back, away from the target
  return withColor(g);
}

function withColor(g) {
  const out = g.index ? g : indexed(g);
  if (!out.attributes.color) out.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(out.attributes.position.count * 3).fill(1), 3));
  return out;
}
function indexed(g) { g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i)); return g; }

// Returns { group, setLength(len) }: the grip end sits just above the hands and the head at -len.
export function buildClub(mats, kind) {
  const spec = CLUB_SPECS[kind];
  const group = new THREE.Group();
  const grip = new THREE.Mesh(loftMesh([
    { cx: 0, cy: -0.150, cz: 0, rx: 0.0105, rz: 0.0105, ao: 0.92 },
    { cx: 0, cy:  0.000, cz: 0, rx: 0.0130, rz: 0.0130, ao: 0.98 },
    { cx: 0, cy:  0.110, cz: 0, rx: 0.0145, rz: 0.0145, ao: 1.02 },
    { cx: 0, cy:  0.122, cz: 0, rx: 0.0120, rz: 0.0120, ao: 0.90 },
  ], 10), mats.grip);
  // a touch thicker than life so the shaft does not shimmer away at phone resolution
  const shaft = new THREE.Mesh(loftMesh([
    { cx: 0, cy: -1, cz: 0, rx: 0.0056, rz: 0.0056, ao: 0.98 },
    { cx: 0, cy:  0, cz: 0, rx: 0.0082, rz: 0.0082, ao: 1.04 },
  ], 8), mats.shaft);
  const head = new THREE.Group();
  head.add(new THREE.Mesh(loftMesh([
    { cx: 0, cy: 0.000, cz: 0, rx: 0.0080, rz: 0.0080, ao: 0.96 },
    { cx: 0, cy: 0.052, cz: 0, rx: 0.0074, rz: 0.0074, ao: 1.02 },
    { cx: 0, cy: 0.082, cz: 0, rx: 0.0066, rz: 0.0066, ao: 0.92 },
  ], 8), mats.ferrule));
  if (spec.blade) head.add(new THREE.Mesh(bladeGeometry(spec.blade, spec.loft), mats.steel));
  else if (spec.wood) {
    const k = spec.wood;
    head.add(new THREE.Mesh(loftAlongCurve([
      new THREE.Vector3(0.004, 0.000, 0.010), new THREE.Vector3(0.024 * k, -0.002, -0.026 * k), new THREE.Vector3(0.034 * k, 0.000, -0.070 * k), new THREE.Vector3(0.022 * k, 0.003, -0.110 * k),
    ], [[0.012, 0.015], [0.027 * k, 0.040 * k], [0.030 * k, 0.050 * k], [0.014 * k, 0.026 * k]], 14, { aoFn: () => 1.05 }), mats.head));
  } else {
    head.add(new THREE.Mesh(loftAlongCurve([
      new THREE.Vector3(0.006, -0.004, 0.022), new THREE.Vector3(0.008, -0.005, -0.014), new THREE.Vector3(0.008, -0.005, -0.056), new THREE.Vector3(0.006, -0.004, -0.090),
    ], [[0.011, 0.014], [0.013, 0.018], [0.014, 0.019], [0.011, 0.015]], 12, { aoFn: () => 1.04 }), mats.steel));
  }
  group.add(grip, shaft, head);
  return { group, spec, setLength(len) { shaft.scale.y = len; head.position.y = -len; } };
}

// Bake each rigid part into one mesh per material. Fewer draw calls, and the shadow pass counts them again.
export function mergeRigid(group) {
  const byMat = new Map(); const inv = new THREE.Matrix4();
  group.updateMatrixWorld(true); inv.copy(group.matrixWorld).invert();
  group.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(g); o.geometry.dispose();
  });
  group.clear();
  byMat.forEach((list, mat) => group.add(new THREE.Mesh(list.length > 1 ? mergeGeometries(list) : list[0], mat)));
  return group;
}
