// Render meshes + stylised terrain material built from the terrain data grids.
import * as THREE from 'three';
import { SID } from './terrain-core.js';
import { mulberry32 } from './noise.js';

// ---------- textures ----------
// RGBA: R = mow level, G = sand, B = wildness (deep rough .45, dune .75, gorse 1, beach/water 1), A = stripe yaw
const MOW = [0.04, 0, 0, 0, 0, 0, 0.08, 0.42, 0.72, 0.75, 0.86, 1, 0, 0.1, 0.25];
const SAND = [0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0.55, 0];
const WILD = [0.45, 1, 1, 0.75, 0.45, 1, 0, 0, 0, 0, 0, 0, 0, 0.3, 0.12];

export function makeSurfaceTexture(data) {
  const { W, H, cls, ang } = data;
  const px = new Uint8Array(W * H * 4);
  for (let k = 0, n = W * H; k < n; k++) {
    const c = cls[k];
    px[k * 4] = MOW[c] * 255; px[k * 4 + 1] = SAND[c] * 255; px[k * 4 + 2] = WILD[c] * 255; px[k * 4 + 3] = ang[k];
  }
  const tex = new THREE.DataTexture(px, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function makeNoiseTexture(size = 256, anisotropy = 4) {
  const rng = mulberry32(77);
  const chans = [];
  const scales = [10, 4, 1, 22];
  for (let c = 0; c < 4; c++) {
    let a = new Float32Array(size * size);
    for (let i = 0; i < a.length; i++) a[i] = rng();
    const r = scales[c];
    if (r > 1) {
      const b = new Float32Array(size * size);
      for (let pass = 0; pass < 3; pass++) {
        for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
          let s = 0; for (let d = -r; d <= r; d++) s += a[j * size + ((i + d + size) % size)];
          b[j * size + i] = s / (2 * r + 1);
        }
        for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
          let s = 0; for (let d = -r; d <= r; d++) s += b[((j + d + size) % size) * size + i];
          a[j * size + i] = s / (2 * r + 1);
        }
      }
    }
    let mn = 1e9, mx = -1e9; for (const v of a) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
    chans.push(a.map((v) => (v - mn) / (mx - mn)));
  }
  const px = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) for (let c = 0; c < 4; c++) px[i * 4 + c] = chans[c][i] * 255;
  const tex = new THREE.DataTexture(px, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

// Central differences of the noise texture's R and G channels, one texel apart: (dR/dx, dR/dz, dG/dx, dG/dz),
// each stored as an exact integer + 128. One fetch replaces four in nGrad(), with the same result.
export function makeNoiseGradientTexture(noiseTex) {
  const { data: src, width: n } = noiseTex.image;
  const px = new Uint8Array(n * n * 4);
  const at = (i, j, c) => src[(((j + n) % n) * n + ((i + n) % n)) * 4 + c];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = (j * n + i) * 4;
    for (let c = 0; c < 2; c++) {
      px[k + c * 2] = Math.max(0, Math.min(255, at(i + 1, j, c) - at(i - 1, j, c) + 128));
      px[k + c * 2 + 1] = Math.max(0, Math.min(255, at(i, j + 1, c) - at(i, j - 1, c) + 128));
    }
  }
  const tex = new THREE.DataTexture(px, n, n, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  tex.anisotropy = noiseTex.anisotropy;
  tex.needsUpdate = true;
  return tex;
}

// coast signed distance -> 8 bit texture (0.5 = shoreline, +-200 m range)
export function makeCoastTexture(coast) {
  if (!coast) return { tex: null, rect: new THREE.Vector4(0, 0, 0, 0) };
  const { nx, ny, grid, cell, e0, n0 } = coast;
  // texture rows = world z ascending: z = -n. Row r corresponds to n = n0 + (ny-1-r)*cell
  const px = new Uint8Array(nx * ny);
  for (let r = 0; r < ny; r++) {
    const j = ny - 1 - r;
    for (let i = 0; i < nx; i++) px[r * nx + i] = Math.max(0, Math.min(255, Math.round((0.5 + grid[j * nx + i] / 400) * 255)));
  }
  const tex = new THREE.DataTexture(px, nx, ny, THREE.RedFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const x0 = e0, z0 = -(n0 + (ny - 1) * cell);
  return { tex, rect: new THREE.Vector4(x0, z0, 1 / ((nx - 1) * cell), 1 / ((ny - 1) * cell)), halfTexel: new THREE.Vector2(0.5 / nx, 0.5 / ny) };
}

// Baked ambient occlusion from heightfield curvature (multi-scale "cavity"): how far below its neighbourhood
// each point sits. R = small scale (bunkers, swales: ~2.5 m), G = medium (hollows, ~8 m), B = large (dune valleys, ~22 m).
// 0.5 = flat, >0.5 = hollow, <0.5 = crest. Built once (about 40-90 ms); costs one texture fetch in the shader.
export function makeAOTexture(data, quality = 'medium') {
  const r = quality === 'low' ? 2 : quality === 'high' ? 1 : 1.5;
  const { inner, heightAt } = data;
  const nx = Math.floor((inner.x1 - inner.x0) / r) + 1, nz = Math.floor((inner.z1 - inner.z0) / r) + 1;
  const H = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) H[j * nx + i] = heightAt(inner.x0 + i * r, inner.z0 + j * r);
  // summed-area table for O(1) box means
  const S = new Float64Array((nx + 1) * (nz + 1));
  for (let j = 0; j < nz; j++) { let row = 0; for (let i = 0; i < nx; i++) { row += H[j * nx + i]; S[(j + 1) * (nx + 1) + i + 1] = S[j * (nx + 1) + i + 1] + row; } }
  const mean = (i, j, R) => {
    const i0 = Math.max(0, i - R), i1 = Math.min(nx - 1, i + R), j0 = Math.max(0, j - R), j1 = Math.min(nz - 1, j + R);
    const W = nx + 1;
    const s = S[(j1 + 1) * W + i1 + 1] - S[j0 * W + i1 + 1] - S[(j1 + 1) * W + i0] + S[j0 * W + i0];
    return s / ((i1 - i0 + 1) * (j1 - j0 + 1));
  };
  const radii = [2.5, 8, 22].map((m) => Math.max(1, Math.round(m / r)));
  const scale = [0.9, 2.2, 5.0]; // metres of depth below the local mean that count as fully occluded
  const px = new Uint8Array(nx * nz * 4);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, h = H[k];
    for (let c = 0; c < 3; c++) {
      const v = (mean(i, j, radii[c]) - h) / scale[c];
      px[k * 4 + c] = Math.max(0, Math.min(255, Math.round((0.5 + 0.5 * Math.max(-1, Math.min(1, v))) * 255)));
    }
    px[k * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(px, nx, nz, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  const rect = new THREE.Vector4(inner.x0, inner.z0, 1 / ((nx - 1) * r), 1 / ((nz - 1) * r));
  return { tex, rect };
}
// Hook the AO texture into the terrain uniforms (call after makeTerrainUniforms).
export function attachAO(uniforms, data, quality) {
  const t0 = performance.now();
  const { tex, rect } = makeAOTexture(data, quality);
  uniforms.uAO.value = tex; uniforms.uAORect.value.copy(rect); uniforms.uHasAO.value = 1;
  return { tex, ms: performance.now() - t0 };
}

export const PALETTE = {
  green: '#6c9f48', fringe: '#76934a', fair: '#8a9752', semi: '#8d9156', rough: '#9a9862', rough2: '#b5a370',
  deep: '#c0aa74', dune: '#a5ab8c', gorse: '#52623a', sand: '#ead9a6', beach: '#eadcb6', wet: '#b9a983', turf: '#66763a',
  farm1: '#7c9b4a', farm2: '#a7a85e', farm3: '#5f8a3d',
};

export function makeTerrainUniforms(surfTex, inner, noiseTex, coastTex) {
  const c = (h) => new THREE.Color(h);
  return {
    uSurf: { value: surfTex },
    uSurfRect: { value: surfTex ? new THREE.Vector4(inner.x0, inner.z0, 1 / (inner.x1 - inner.x0), 1 / (inner.z1 - inner.z0)) : new THREE.Vector4(0, 0, 0, 0) },
    uNoise: { value: noiseTex }, uNoiseGrad: { value: makeNoiseGradientTexture(noiseTex) },
    uCoast: { value: coastTex.tex },
    uCoastRect: { value: coastTex.rect },
    uHasCoast: { value: coastTex.tex ? 1 : 0 },
    uCloudShadow: { value: 0.06 }, uShadowDrift: { value: new THREE.Vector2() },
    uTime: { value: 0 }, uWindDir: { value: new THREE.Vector2(1, 0) }, uWindStr: { value: 0.3 },
    uSunDirW: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color('#ffd9a8') }, uSkyCol: { value: new THREE.Color('#bcd3e6') },
    uHaze: { value: new THREE.Color('#a9c1d8') }, uHazeAmt: { value: 0.5 }, uDetail: { value: 1 },
    uGround: { value: new THREE.Vector4(1, 1, 1, 1) },
    uAO: { value: null }, uAORect: { value: new THREE.Vector4(0, 0, 0, 0) }, uHasAO: { value: 0 }, uAOAmt: { value: 1 },
    uShadowTint: { value: new THREE.Color('#5d6e9a') }, uDew: { value: 0 }, uMorningMist: { value: 0 }, uRimBoost: { value: 1 },
    cGreen: { value: c(PALETTE.green) }, cFringe: { value: c(PALETTE.fringe) }, cFair: { value: c(PALETTE.fair) }, cSemi: { value: c(PALETTE.semi) },
    cRough: { value: c(PALETTE.rough) }, cRough2: { value: c(PALETTE.rough2) }, cDeep: { value: c(PALETTE.deep) }, cDune: { value: c(PALETTE.dune) },
    cGorse: { value: c(PALETTE.gorse) }, cSand: { value: c(PALETTE.sand) }, cBeach: { value: c(PALETTE.beach) }, cWet: { value: c(PALETTE.wet) },
    cTurf: { value: c(PALETTE.turf) }, cFarm1: { value: c(PALETTE.farm1) }, cFarm2: { value: c(PALETTE.farm2) }, cFarm3: { value: c(PALETTE.farm3) },
  };
}

const TERRAIN_FRAG_PARS = /* glsl */`
uniform float uCloudShadow; uniform vec2 uShadowDrift;
uniform float uTime; uniform vec2 uWindDir; uniform float uWindStr; uniform vec3 uSunDirW; uniform vec3 uSunCol; uniform vec3 uSkyCol;
uniform vec3 uHaze; uniform float uHazeAmt; uniform float uDetail;
uniform sampler2D uSurf; uniform vec4 uSurfRect; uniform sampler2D uNoise; uniform sampler2D uNoiseGrad; uniform sampler2D uCoast; uniform vec4 uCoastRect; uniform float uHasCoast;
uniform vec3 cGreen, cFringe, cFair, cSemi, cRough, cRough2, cDeep, cDune, cGorse, cSand, cBeach, cWet, cTurf, cFarm1, cFarm2, cFarm3;
varying vec3 vWPos; varying vec3 vWNrm;
float gMow, gSand, gWild, gBeach, gCamD, gCd, gStripeLean; vec2 gDir; float gSheen; float gTurf = 0.0; vec3 gN = vec3(0.0, 1.0, 0.0);
uniform vec4 uGround;
uniform sampler2D uAO; uniform vec4 uAORect; uniform float uHasAO, uAOAmt, uDew, uMorningMist, uRimBoost; uniform vec3 uShadowTint;
float gWet = 0.0, gGreen = 0.0, gMownA = 0.0, gCav = 0.0, gCloudSh = 0.0;
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
             mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec3 terrainColor() {
  vec2 p = vWPos.xz;
  vec3 V = normalize(cameraPosition - vWPos);
  vec4 n1 = texture2D(uNoise, p * 0.0047);
  vec4 n2 = texture2D(uNoise, p * 0.031);
  vec4 n3 = texture2D(uNoise, p * 0.23);
  vec4 n0 = texture2D(uNoise, p * 0.0011 + 0.37);
  vec2 suv = (p - uSurfRect.xy) * uSurfRect.zw;
  vec4 s;
  float cd = 999.0;
  if (uHasCoast > 0.5) {
    vec2 cuv = (p - uCoastRect.xy) * uCoastRect.zw;
    cd = (texture2D(uCoast, vec2(cuv.x, cuv.y)).r - 0.5) * 400.0;
  }
  gCd = cd;
  bool inside = suv.x > 0.0 && suv.y > 0.0 && suv.x < 1.0 && suv.y < 1.0;
  if (inside) {
    vec2 jit = (texture2D(uNoise, p * 0.37).xy - 0.5) * 1.3 + (texture2D(uNoise, p * 1.3).zw - 0.5) * 0.5;
    s = texture2D(uSurf, suv + jit * uSurfRect.zw);
  } else {
    float beach = 1.0 - smoothstep(22.0, 30.0, cd + (n2.r - 0.5) * 10.0);
    float dune = 1.0 - smoothstep(130.0, 190.0, cd + (n1.g - 0.5) * 80.0);
    s = vec4(0.25 * (1.0 - dune), beach, max(beach, dune * 0.75), 0.0);
  }
  float mow = s.r, sand = s.g, wild = s.b, ang = s.a * 6.2831853;
  gMow = mow; gSand = sand; gWild = wild;
  float n4 = texture2D(uNoise, p * 1.9).b, n5 = texture2D(uNoise, p * 5.3).b;
  float camD = length(cameraPosition - vWPos);
  gCamD = camD;
  float near = 1.0 - smoothstep(25.0, 110.0, camD);
  // wind waves travelling through the long grass
  vec2 wq = p * 0.045 - uWindDir * uTime * (0.25 + 0.5 * uWindStr);
  float wave = texture2D(uNoise, vec2(dot(wq, uWindDir), dot(wq, vec2(-uWindDir.y, uWindDir.x)) * 0.35)).r;
  wave = smoothstep(0.3, 0.75, wave);
  // ---- rough: olive grass mottled with straw ----
  vec3 straw = vec3(0.62, 0.56, 0.32);
  vec3 col = mix(cRough, cRough2, smoothstep(0.3, 0.7, n1.r));
  col = mix(col, straw * 0.85, smoothstep(0.55, 0.8, n2.b) * 0.45);
  col *= 0.86 + 0.26 * n2.g;
  col = mix(col, cDeep, smoothstep(0.6, 0.85, n3.b) * 0.3);
  col *= 1.0 + near * (n4 * n5 - 0.25) * 0.5;
  // farmland / out of bounds (mow ~0.25, wild ~0.12)
  float oob = smoothstep(0.18, 0.24, mow) * (1.0 - smoothstep(0.3, 0.36, mow)) * (1.0 - smoothstep(0.2, 0.4, wild));
  if (!inside) {
    vec2 q = vec2(p.x * 0.866 + p.y * 0.5, -p.x * 0.5 + p.y * 0.866);
    vec2 cell = floor(q / vec2(190.0, 140.0));
    float hr = hash12(cell);
    vec3 farm = hr < 0.4 ? cFarm1 : (hr < 0.72 ? cFarm2 : cFarm3);
    farm *= 0.9 + 0.2 * n2.r;
    // hedgerow / dyke lines between fields
    vec2 fq = fract(q / vec2(190.0, 140.0));
    float edge = 1.0 - smoothstep(0.0, 0.025, min(min(fq.x, 1.0 - fq.x), min(fq.y, 1.0 - fq.y)));
    farm = mix(farm, cGorse * 0.9, edge * 0.7);
    col = mix(col, farm, oob);
  } else {
    // village ground: lawns, vegetable plots and gravel yards in garden-sized cells
    vec2 gc = floor((p + (n2.rg - 0.5) * 3.0) / vec2(14.0, 11.0));
    float gh = hash12(gc + 3.1);
    vec3 lawn = cFarm1 * (0.95 + 0.12 * n2.b) * (0.96 + 0.08 * step(0.5, fract(dot(p, vec2(0.7, 0.7)) / 1.6)) * near);
    vec3 garden = gh < 0.76 ? lawn : (gh < 0.91 ? vec3(0.3, 0.22, 0.13) * (0.85 + 0.3 * n3.r) : vec3(0.4, 0.38, 0.33) * (0.9 + 0.2 * n3.g));
    col = mix(col, garden, oob);
  }
  // ---- wild grasses ----
  float wDeep = smoothstep(0.25, 0.42, wild) * (1.0 - smoothstep(0.58, 0.68, wild));
  float wDune = smoothstep(0.58, 0.68, wild) * (1.0 - smoothstep(0.86, 0.94, wild));
  float wGorse = smoothstep(0.86, 0.94, wild) * (1.0 - step(0.5, sand));
  vec3 fescue = mix(cDeep, cRough2, n2.b * 0.7) * (0.82 + 0.34 * n3.r) * (1.0 + near * (n5 - 0.5) * 0.45);
  fescue = mix(fescue, straw * 1.08, smoothstep(0.5, 0.85, n1.b) * 0.5);
  // heather and dark tussock patches
  fescue = mix(fescue, vec3(0.36, 0.27, 0.33), smoothstep(0.74, 0.86, n1.a * 0.6 + n2.r * 0.4) * 0.65);
  fescue *= 0.9 + 0.22 * wave;
  col = mix(col, fescue, wDeep);
  vec3 marram = mix(cDune, vec3(0.5, 0.55, 0.32), n2.b * 0.6) * (0.85 + 0.3 * n3.r);
  marram *= 0.9 + 0.2 * wave;
  // sandy blow-outs among the marram
  float blow = smoothstep(0.62, 0.7, n2.a * 0.7 + n1.g * 0.3);
  marram = mix(marram, cBeach * (0.92 + 0.1 * n3.g), blow);
  col = mix(col, marram, wDune);
  // Soft mossy heather-olive earth under gorse beds (never dark black smudges on distant hillsides)
  vec3 gorseBed = mix(cGorse * (0.88 + 0.24 * n2.r), vec3(0.56, 0.58, 0.34), smoothstep(0.55, 0.85, n3.r) * 0.28);
  col = mix(col, gorseBed, wGorse * 0.78);
  // farmland beyond the boundary (out-of-bounds class: mow ~0.04, wild ~0.45): a patchwork of barley, stubble and
  // pasture on the same 190 x 140 m field grid as the dry-stone dykes and the far farmland
  if (inside) {
    float fieldK = smoothstep(0.018, 0.034, mow) * (1.0 - smoothstep(0.06, 0.1, mow)) * smoothstep(0.36, 0.42, wild) * (1.0 - smoothstep(0.5, 0.58, wild)) * (1.0 - step(0.3, sand));
    if (fieldK > 0.001) {
      vec2 q = vec2(p.x * 0.866 + p.y * 0.5, -p.x * 0.5 + p.y * 0.866);
      float hr = hash12(floor(q / vec2(190.0, 140.0)));
      vec3 farm = hr < 0.35 ? vec3(0.55, 0.4, 0.13) : (hr < 0.6 ? cFarm1 : (hr < 0.82 ? vec3(0.6, 0.5, 0.24) : cFarm3));
      // drill rows / tramlines, faded before they alias
      float rw = q.x * 1.3 + hr * 20.0;
      float rk = 1.0 - smoothstep(0.3, 0.8, fwidth(rw));
      farm *= 1.0 + (0.5 + 0.5 * sin(rw * 6.2832) - 0.5) * 0.12 * rk * step(hr, 0.82);
      farm *= (0.88 + 0.22 * n2.r) * (0.95 + 0.1 * n1.g);
      // a grassy margin along each dyke
      vec2 fq = fract(q / vec2(190.0, 140.0));
      float marg = 1.0 - smoothstep(0.0, 0.03, min(min(fq.x, 1.0 - fq.x), min(fq.y, 1.0 - fq.y)));
      farm = mix(farm, mix(cRough, cRough2, 0.5), marg * 0.8);
      col = mix(col, farm, fieldK);
    }
  }
  // wind sheen on all unmown grass
  float unmown = 1.0 - smoothstep(0.26, 0.4, mow);
  col *= 1.0 + unmown * (1.0 - wGorse) * (wave - 0.5) * (0.1 + 0.16 * clamp(uWindStr, 0.0, 1.0));
  gSheen = unmown * (1.0 - wGorse) * (1.0 - step(0.5, sand)) * (0.6 + 0.4 * wave);
  // ---- mown grass ----
  vec2 dir = vec2(sin(ang), -cos(ang));
  gDir = dir;
  float lat = dot(p, vec2(-dir.y, dir.x));
  float sw = fwidth(lat / 15.0) + 0.004;
  float stripeSign = smoothstep(0.25 - sw, 0.25 + sw, abs(fract(lat / 15.0) - 0.5)) * 2.0 - 1.0;
  // grass lean: a stripe looks light when mown away from you, dark when mown towards you
  float lean = dot(normalize(V.xz + 1e-4), dir);
  float stripe = 0.5 + 0.5 * stripeSign * (0.35 + 0.65 * lean);
  gStripeLean = stripeSign;
  float semiW = smoothstep(0.26, 0.4, mow);
  col = mix(col, cSemi * (0.9 + 0.16 * n2.r) * (1.0 + near * (n4 - 0.5) * 0.25), semiW);
  float fairW = smoothstep(0.56, 0.66, mow);
  vec3 fair = cFair * (0.86 + 0.24 * stripe) * (0.94 + 0.12 * n2.g) * (1.0 + near * (n4 - 0.5) * 0.16);
  // dry golden patches and the odd divot / sandy scrape
  fair = mix(fair, vec3(0.66, 0.66, 0.36), smoothstep(0.55, 0.85, n1.g) * 0.32);
  fair = mix(fair, cSand * 0.8, smoothstep(0.9, 0.95, n4 * n5 * 1.9) * near * 0.8);
  col = mix(col, fair, fairW);
  float fringeW = smoothstep(0.8, 0.84, mow);
  col = mix(col, cFringe * (0.92 + 0.08 * n2.r) * 0.94, fringeW);
  float greenW = smoothstep(0.93, 0.975, mow);
  float gw = fwidth(lat / 5.0) + 0.004;
  float gs = smoothstep(0.25 - gw, 0.25 + gw, abs(fract(lat / 5.0) - 0.5)) * 2.0 - 1.0;
  vec3 gcol = cGreen * (0.96 + 0.07 * gs * (0.3 + 0.7 * lean)) * (0.96 + 0.06 * n2.g) * (1.0 + near * (n5 - 0.5) * 0.05);
  col = mix(col, gcol, greenW);
  // ---- close-range turf (0-45 m): fine continuous anisotropic grass blades, hue variation, hollows ----
  {
    float mownAll = smoothstep(0.36, 0.5, mow) * (1.0 - smoothstep(0.42, 0.58, sand));
    float nearT = (1.0 - smoothstep(5.0, 48.0, camD)) * mownAll * uDetail;
    vec2 perp = vec2(-dir.y, dir.x);
    vec2 ap = vec2(dot(p, dir), dot(p, perp));
    float gsc = mix(1.0, 1.65, greenW);                       // greens: finer putting turf
    float g1 = texture2D(uNoise, ap * vec2(1.1, 2.6) * gsc).r;    // streaky cut lines
    float g2 = texture2D(uNoise, p * 0.9 * gsc + 0.31).g;        // mid-scale turf tufts
    float g3 = texture2D(uNoise, p * 0.17 + 0.73).r;              // clumps, ~20 cm
    float g4 = texture2D(uNoise, p * 0.045 + 0.19).a;             // patches, a few metres
    float grain = (g1 - 0.5) * 0.32 + (g2 - 0.5) * 0.38 + (g3 - 0.5) * 0.42;
    float amp = mix(0.42, 0.18, greenW);
    col *= 1.0 + nearT * grain * amp;
    // Continuous, resolution-independent fine grass blades (zero blocky pixel cells; fades smoothly with fwidth)
    float nearClose = (1.0 - smoothstep(3.5, 22.0, camD)) * uDetail;
    float grassMask = (1.0 - smoothstep(0.42, 0.58, sand)) * (1.0 - wGorse);
    if (nearClose * grassMask > 0.005) {
      vec2 rp = vec2(ap.x * 0.788 - ap.y * 0.616, ap.x * 0.616 + ap.y * 0.788);
      vec2 bc1 = ap * vec2(34.0, 128.0) * gsc;
      vec2 bc2 = rp * vec2(54.0, 152.0) * gsc;
      float fw1 = max(fwidth(bc1.x), fwidth(bc1.y));
      float bk1 = (1.0 - smoothstep(0.45, 1.45, fw1)) * nearClose * grassMask;
      float b1 = vnoise(bc1);
      float b2 = vnoise(bc2);
      // Extra ultra-fine blade micro-filaments right near the tee/ball (0-10 m)
      vec2 bc3 = ap * vec2(92.0, 240.0) * gsc;
      float fw3 = max(fwidth(bc3.x), fwidth(bc3.y));
      float bk3 = (1.0 - smoothstep(0.50, 1.50, fw3)) * (1.0 - smoothstep(2.0, 11.0, camD)) * grassMask * uDetail;
#ifdef TERRAIN_LQ
      float b3 = 0.5;
#else
      float b3 = bk3 > 0.01 ? vnoise(bc3) : 0.5;
#endif
      float blade = b1 * 0.50 + b2 * 0.34 + b3 * 0.16;
      float bladeAmp = mix(0.44, mix(0.32, 0.16, greenW), mownAll);
      col *= 1.0 + bk1 * (blade - 0.5) * bladeAmp;
      // Subtle sunlit golden-green blade tips & cool shaded root pockets between fine blades
      float tip = smoothstep(0.66, 0.86, b1 * 0.58 + b2 * 0.42);
      float rootSh = smoothstep(0.34, 0.14, b1 * 0.55 + b2 * 0.45);
      col = mix(col, col * vec3(1.13, 1.09, 0.84), bk1 * tip * mix(0.42, 0.22, greenW));
      col *= 1.0 - bk1 * rootSh * mix(0.16, 0.08, greenW);
    }
    // hue jitter: straw-tipped blades vs lush blue-green leaf
    col = mix(col, col * vec3(1.07, 1.03, 0.82), nearT * smoothstep(0.5, 0.85, g2 * 0.5 + g3 * 0.5) * 0.52 * (1.0 - greenW * 0.6));
    col = mix(col, col * vec3(0.82, 0.97, 0.9), nearT * smoothstep(0.62, 0.8, g4) * 0.35 * (1.0 - greenW));   // clover / lusher patches
    // faint shadowed micro-hollows
    col *= 1.0 - nearT * smoothstep(0.38, 0.12, g3) * 0.13;
    // anisotropic sheen: blades catch the light when looking along the cut
    float al = abs(dot(normalize(V.xz + 1e-4), dir));
    col *= 1.0 + nearT * pow(al, 6.0) * (g1 - 0.3) * 0.18;
    // tees: natural smooth sandy divot-mix patches (uses smooth channel .g, zero blocky texels)
    float teeW = smoothstep(0.73, 0.745, mow) * (1.0 - smoothstep(0.785, 0.8, mow));
    float dv = smoothstep(0.84, 0.93, texture2D(uNoise, p * 0.38 + 0.5).g * 0.6 + g4 * 0.4);
    col = mix(col, cSand * vec3(0.82, 0.78, 0.66) * (0.85 + 0.3 * g2), teeW * dv * 0.85 * (1.0 - smoothstep(10.0, 70.0, camD)));
    col = mix(col, col * vec3(1.05, 1.0, 0.82), teeW * smoothstep(0.55, 0.75, g4) * 0.5);
    // collar: slightly lusher ring right round the green
    col *= 1.0 + fringeW * (1.0 - greenW) * 0.05;
    gTurf = nearT;
    gMownA = mownAll * (1.0 - greenW * 0.5);
  }
  // ---- sand: bunkers (wild 0) and beach (wild 1) ----
  float sandW = smoothstep(0.42, 0.58, sand);
  float isBeach = step(0.5, wild);
  gBeach = isBeach * sandW;
  vec3 sandCol = mix(cSand, cBeach, isBeach) * (0.92 + 0.1 * n3.r) * (0.95 + 0.1 * n5);
  // darker, rougher sand towards the lip
  sandCol *= mix(0.82, 1.0, smoothstep(0.45, 0.85, sand + isBeach));
  // wet sand near the waterline + receding foam lines
  float wet = (1.0 - smoothstep(2.0, 10.0, cd + (n2.r - 0.5) * 4.0)) * isBeach;
  float sandW_pre = sandW;
  sandCol = mix(sandCol, cWet * 0.72, wet);
  gWet = wet * sandW_pre;
  float fres = pow(1.0 - max(V.y, 0.0), 3.0);
  sandCol = mix(sandCol, uSkyCol * 0.8, wet * fres * 0.28);
  float foamLine = smoothstep(0.96, 0.995, sin(cd * 0.9 - uTime * 0.7 + n2.r * 4.0)) * (1.0 - smoothstep(2.0, 12.0, cd)) * smoothstep(0.45, 0.7, n1.r);
  sandCol = mix(sandCol, vec3(0.92), foamLine * isBeach * 0.35);
  // revetted sod walls on steep bunker faces
  float steep = 1.0 - smoothstep(0.5, 0.78, vWNrm.y);
  float layer = fract(vWPos.y * 5.5 + n3.g * 0.25);
  vec3 turf = mix(cTurf * 0.55, cTurf * 1.05, smoothstep(0.12, 0.3, layer)) * (0.85 + 0.25 * n4);
  turf = mix(turf, vec3(0.35, 0.28, 0.18), (1.0 - smoothstep(0.0, 0.12, layer)) * 0.7);
  sandCol = mix(sandCol, turf, steep * (1.0 - isBeach));
  col = mix(col, sandCol, sandW);
  // steep non-sand slopes: exposed sandy dune faces
  col = mix(col, cDune * (0.9 + 0.15 * n2.g), (1.0 - smoothstep(0.55, 0.8, vWNrm.y)) * (1.0 - sandW) * 0.45);
  // drifting cloud shadows: billowy two-octave banks evaluated here and applied to direct sun light (keeping shadows cool blue-violet)
  float cshRaw = texture2D(uNoise, p * 0.00105 + uShadowDrift).a * 0.72 + texture2D(uNoise, p * 0.0026 + uShadowDrift * 1.18 + 0.31).r * 0.28;
  gCloudSh = smoothstep(0.45, 0.65, cshRaw);
  // gentle large-scale tonal variation so big areas never read flat
  col *= 0.9 + 0.2 * n0.r;
  // moisture and exposure: hollows stay greener and lusher, crests and ridges bleach to straw
  if (uHasAO > 0.5) {
    vec2 auv = (p - uAORect.xy) * uAORect.zw;
    if (auv.x > 0.0 && auv.y > 0.0 && auv.x < 1.0 && auv.y < 1.0) {
      vec3 a = texture2D(uAO, auv).rgb * 2.0 - 1.0;
      gCav = a.r * 0.45 + a.g * 0.35 + a.b * 0.3;
    }
    float wildK = unmown * (1.0 - wGorse) * (1.0 - sandW);
    float wet2 = smoothstep(0.05, 0.5, gCav + (n2.g - 0.5) * 0.3);
    float dry2 = smoothstep(0.05, 0.45, -gCav + (n1.b - 0.5) * 0.25);
    col = mix(col, col * vec3(0.78, 0.92, 0.66), wet2 * wildK * 0.55);
    col = mix(col, vec3(dot(col, vec3(0.333))) * vec3(1.18, 1.08, 0.86), dry2 * wildK * 0.45);
    // mown ground: faint green in the low spots, drier on humps
    float mownK = smoothstep(0.36, 0.5, mow) * (1.0 - sandW) * (1.0 - greenW);
    col = mix(col, col * vec3(0.92, 1.02, 0.88), wet2 * mownK * 0.4);
    col = mix(col, col * vec3(1.08, 1.04, 0.86), dry2 * mownK * 0.35);
  }
  // weather grade of the land: greyer when overcast, cooler when blustery
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(lum), col, uGround.a) * uGround.rgb;
  return col;
}
// height-noise gradient (metres of slope) from one noise channel
vec2 nGrad(float k, int ch) {
  // baked central differences one texel apart (makeNoiseGradientTexture; channels 0 and 1 only)
  vec4 t = texture2D(uNoiseGrad, vWPos.xz * k) - 128.0 / 255.0;
  return (ch == 0 ? t.xy : t.zw) * (k * 128.0);
}
vec3 detailNormalW(vec3 n) {
  float fade = 1.0 - smoothstep(70.0, 320.0, gCamD);
  float fadeN = 1.0 - smoothstep(10.0, 60.0, gCamD);
  vec2 g = vec2(0.0);
  float mown = smoothstep(0.5, 0.66, gMow);
  float green = smoothstep(0.93, 0.975, gMow);
  float sandW = smoothstep(0.42, 0.58, gSand);
  // swales and ripples (all ground)
  g += nGrad(0.012, 0) * mix(0.7, 0.22, mown) * (1.0 - green * 0.85) * (1.0 - sandW * 0.75);
  g += nGrad(0.045, 1) * mix(0.3, 0.06, mown) * (1.0 - green * 0.95) * (1.0 - sandW * 0.8) * fade;
  // tussocks / clumps in rough, dunes and fescue
  g += nGrad(0.33, 1) * 0.035 * (1.0 - mown) * (1.0 - sandW) * fade * uDetail;
#ifndef TERRAIN_LQ
  // blade-scale micro relief right in front of the camera (smooth analytic blades, zero texel blocks)
  float nearN = 1.0 - smoothstep(3.0, 22.0, gCamD);
  float mownA = smoothstep(0.36, 0.5, gMow) * (1.0 - sandW);
  g += nGrad(0.17, 0) * 0.018 * nearN * mownA * (1.0 - green * 0.6);
  g += nGrad(0.55, 1) * 0.008 * nearN * mownA * (1.0 - green * 0.7);
  if (nearN * (1.0 - sandW) > 0.02) {
    float gscN = mix(1.0, 1.6, green);
    vec2 bp = vWPos.xz * 42.0 * gscN;
    float fwN = max(fwidth(bp.x), fwidth(bp.y));
    float nk = (1.0 - smoothstep(0.45, 1.4, fwN)) * nearN * (1.0 - sandW) * mix(0.085, 0.028, green);
    if (nk > 0.002) {
      float b0 = vnoise(bp);
      float bx = vnoise(bp + vec2(0.35, 0.0)) - b0;
      float bz = vnoise(bp + vec2(0.0, 0.35)) - b0;
      g += vec2(bx, bz) * nk;
    }
  }
#endif
  // wind ripples in sand
  vec2 wd = uWindDir;
  float rip = dot(vWPos.xz, wd) * 3.2 + texture2D(uNoise, vWPos.xz * 0.05).r * 6.0;
  g += wd * cos(rip) * 0.035 * sandW * fadeN * (0.4 + 0.6 * gBeach) * smoothstep(0.3, 0.7, texture2D(uNoise, vWPos.xz * 0.02).g);
  // mowing lean shows as a faint normal tilt across stripes
  g += gDir * gStripeLean * 0.035 * mown * (1.0 - green) * fade;
  return normalize(n - vec3(g.x, 0.0, g.y) * uDetail);
}
`;

// lite (low quality, phones): leaves out the finest blade detail, which is too small to see at a phone's pixel ratio
export function makeTerrainMaterial(uniforms, { offset = false, lite = false } = {}) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  if (lite) mat.defines = { TERRAIN_LQ: 1 };
  if (offset) { mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -4; }
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNrm;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNrm = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + TERRAIN_FRAG_PARS)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( terrainColor(), opacity );')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 wn = detailNormalW(normalize(vWNrm));
          gN = wn;
          normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
        }`)
      .replace('#include <opaque_fragment>', `
        {
          vec3 Vw = normalize(cameraPosition - vWPos);
          // ---- baked cavity AO: hollows, bunker floors, dune valleys and the feet of slopes ----
          float cav = gCav;
          float hollow = clamp(cav, 0.0, 1.0), crest = clamp(-cav, 0.0, 1.0);
          float sandK = smoothstep(0.42, 0.58, gSand);
          float occ = 1.0 - smoothstep(0.0, 0.8, hollow) * mix(0.62, 0.3, sandK) * uAOAmt;
          // cool, blue-violet shadow side: tint the sky fill, keep its brightness (and deepen tint under drifting cloud shadows)
          float cloudMask = clamp(uCloudShadow * gCloudSh, 0.0, 0.85);
          vec3 tintN = uShadowTint / max(dot(uShadowTint, vec3(0.3333)), 1e-3);
          vec3 indirect = reflectedLight.indirectDiffuse * occ * mix(vec3(1.0), tintN, (0.34 + 0.26 * hollow + 0.28 * cloudMask) * (1.0 - sandK * 0.55));
          // warm bounce off sunlit sand into bunker shadows
          indirect += diffuseColor.rgb * uSunCol * sandK * 0.07 * (1.0 - cloudMask * 0.7);
          vec3 direct = reflectedLight.directDiffuse * mix(1.0, occ, 0.45) * (1.0 - cloudMask * 0.86);
          // shadow sides of humps fall off harder than Lambert alone (reads the relief under a low sun)
          float sk = clamp(length(uSunCol) * 0.7, 0.0, 1.0);
          float ndl = dot(gN, uSunDirW);
          direct *= mix(1.0, mix(0.7, 1.05, smoothstep(0.06, 0.6, ndl)), sk);
          outgoingLight = direct + indirect + totalEmissiveRadiance;
          // crests catch a little more sky and wind-bleach
          outgoingLight *= 1.0 + crest * 0.12;
          // back-lit grass glows when looking towards a low sun (stronger in golden evening and crisp morning)
          float bl = pow(max(dot(-Vw, uSunDirW), 0.0), 2.8) * gSheen * (1.0 - cloudMask * 0.8);
          outgoingLight += uSunCol * diffuseColor.rgb * bl * 0.62 * uRimBoost * (0.6 + 0.4 * occ);
          // wet sand mirrors the sun; morning dew glints silvery across mown grass and fescue
          vec3 Rw = reflect(-Vw, gN);
          float rs = max(dot(Rw, uSunDirW), 0.0);
          outgoingLight += uSunCol * (pow(rs, 90.0) * 2.2 + pow(rs, 12.0) * 0.08) * gWet * (1.0 - cloudMask * 0.7);
          float dewFade = 1.0 - smoothstep(18.0, 165.0, gCamD);
          float dewSheen = (pow(rs, 20.0) * 0.18 + pow(max(dot(-Vw, uSunDirW), 0.0), 4.0) * 0.08) * uDew * (gMownA + gSheen * 0.35) * dewFade * (1.0 - cloudMask * 0.7);
          outgoingLight += mix(uSunCol, vec3(0.92, 0.96, 1.0), 0.4) * dewSheen;
          // soft low-lying morning mist pooling in hollows and along the Firth shore
          if (uMorningMist > 0.01) {
            float lowPool = smoothstep(26.0, 3.0, vWPos.y) * (0.45 + 0.55 * hollow);
            float distM = smoothstep(65.0, 520.0, gCamD);
            float mistK = lowPool * distM * uMorningMist * 0.42;
            outgoingLight = mix(outgoingLight, mix(uHaze, vec3(0.92, 0.96, 1.0), 0.35), mistK);
          }
          // aerial perspective: distance turns blue and pale before the fog takes over
          float ha = (1.0 - exp(-gCamD / 1500.0)) * uHazeAmt;
          outgoingLight = mix(outgoingLight, uHaze, ha);
        }
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'gullane-terrain5' + (offset ? '-o' : '');
  return mat;
}

// ---------- geometry ----------
function gridGeometry(nx, nz, x0, z0, step, heights, pad, padNx, lowered, lowerBy) {
  const nv = nx * nz;
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    let y = heights(i, j);
    if (lowered && lowered(i, j)) y -= lowerBy;
    pos[k * 3] = x0 + i * step; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z0 + j * step;
    // normal from padded grid (indices +1)
    const pi = i + 1, pj = j + 1;
    const hl = pad[pj * padNx + pi - 1], hr = pad[pj * padNx + pi + 1], hu = pad[(pj - 1) * padNx + pi], hd = pad[(pj + 1) * padNx + pi];
    let ax = hl - hr, ay = 2 * step, az = hu - hd;
    const l = Math.hypot(ax, ay, az);
    nrm[k * 3] = ax / l; nrm[k * 3 + 1] = ay / l; nrm[k * 3 + 2] = az / l;
  }
  const nt = (nx - 1) * (nz - 1) * 6;
  const idx = nv > 65535 ? new Uint32Array(nt) : new Uint16Array(nt);
  let t = 0;
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    idx[t++] = a; idx[t++] = c; idx[t++] = d;
    idx[t++] = a; idx[t++] = d; idx[t++] = b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

function mergeSimple(geoms) {
  let nv = 0, ni = 0;
  for (const g of geoms) { nv += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0, io = 0;
  for (const g of geoms) {
    pos.set(g.attributes.position.array, vo * 3); nrm.set(g.attributes.normal.array, vo * 3);
    const src = g.index.array;
    for (let k = 0; k < src.length; k++) idx[io + k] = src[k] + vo;
    vo += g.attributes.position.count; io += src.length;
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}


// Subsampled grid (indices into a full-res grid), positions relative to (cx, cz), optional edge skirt.
function subGrid(ii, jj, x0, z0, step, getH, getN, isLow, lowerBy, cx, cz, skirt) {
  const nx = ii.length, nz = jj.length, nv = nx * nz;
  const ns = skirt ? 2 * (nx + nz) - 4 : 0;
  const pos = new Float32Array((nv + ns) * 3), nrm = new Float32Array((nv + ns) * 3);
  for (let b = 0; b < nz; b++) for (let a = 0; a < nx; a++) {
    const i = ii[a], j = jj[b], k = b * nx + a;
    let y = getH(i, j);
    if (isLow && isLow(i, j)) y -= lowerBy;
    pos[k * 3] = x0 + i * step - cx; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z0 + j * step - cz;
    const n = getN(i, j); nrm[k * 3] = n[0]; nrm[k * 3 + 1] = n[1]; nrm[k * 3 + 2] = n[2];
  }
  const idx = [];
  for (let b = 0; b < nz - 1; b++) for (let a = 0; a < nx - 1; a++) {
    const q = b * nx + a, r = q + 1, c = q + nx, d = c + 1;
    idx.push(q, c, d, q, d, r);
  }
  if (skirt) {
    const ring = [];
    for (let a = 0; a < nx; a++) ring.push(a);
    for (let b = 1; b < nz; b++) ring.push(b * nx + nx - 1);
    for (let a = nx - 2; a >= 0; a--) ring.push((nz - 1) * nx + a);
    for (let b = nz - 2; b >= 1; b--) ring.push(b * nx);
    ring.forEach((v, r) => {
      const k = nv + r;
      pos[k * 3] = pos[v * 3]; pos[k * 3 + 1] = pos[v * 3 + 1] - skirt; pos[k * 3 + 2] = pos[v * 3 + 2];
      nrm[k * 3] = nrm[v * 3]; nrm[k * 3 + 1] = nrm[v * 3 + 1]; nrm[k * 3 + 2] = nrm[v * 3 + 2];
    });
    for (let r = 0; r < ring.length; r++) {
      const a = ring[r], b = ring[(r + 1) % ring.length], a2 = nv + r, b2 = nv + (r + 1) % ring.length;
      idx.push(a, a2, b, b, a2, b2, a, b, a2, b, b2, a2); // both windings
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setIndex(new THREE.BufferAttribute((nv + ns) > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1));
  g.computeBoundingSphere();
  return g;
}
function subIdx(from, to, k) { const a = []; for (let i = from; i < to; i += k) a.push(i); a.push(to); return a; }

// Opaque draw order. The ground shader is by far the most expensive one, so everything standing on it goes first
// (renderOrder 0), then the fine patches, then the coarse ground hidden below them; sea and sky fill what is left.
export const DRAW_ORDER = { patch: 1, ground: 2, sea: 3, sky: 4 };

export function buildTerrainMeshes(data, mats, opts = {}) {
  const group = new THREE.Group();
  group.name = 'terrain';
  const { inner, cs, cnx, cnz, hC, cpad, patches } = data;
  const pnx = cnx + 2;
  // lowered coarse vertices (hidden under fine patches)
  const low = new Uint8Array(cnx * cnz);
  for (const p of patches) {
    const i0 = Math.ceil((p.x0 + cs - inner.x0) / cs - 1e-6), i1 = Math.floor((p.x1 - cs - inner.x0) / cs + 1e-6);
    const j0 = Math.ceil((p.z0 + cs - inner.z0) / cs - 1e-6), j1 = Math.floor((p.z1 - cs - inner.z0) / cs + 1e-6);
    for (let j = Math.max(0, j0); j <= Math.min(cnz - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(cnx - 1, i1); i++) low[j * cnx + i] = 1;
  }
  const C = Math.max(16, Math.round(240 / cs));
  const lodD = opts.lodDist || [0, 260, 650];
  const nCache = (i, j) => {
    const pi = i + 1, pj = j + 1;
    const ax = cpad[pj * pnx + pi - 1] - cpad[pj * pnx + pi + 1], ay = 2 * cs, az = cpad[(pj - 1) * pnx + pi] - cpad[(pj + 1) * pnx + pi];
    const l = Math.hypot(ax, ay, az); return [ax / l, ay / l, az / l];
  };
  const lowAt = (i, j) => low[Math.min(cnz - 1, Math.max(0, j)) * cnx + Math.min(cnx - 1, Math.max(0, i))];
  for (let cj = 0; cj < cnz - 1; cj += C) {
    for (let ci = 0; ci < cnx - 1; ci += C) {
      const ie = Math.min(ci + C, cnx - 1), je = Math.min(cj + C, cnz - 1);
      const cx = inner.x0 + (ci + ie) / 2 * cs, cz = inner.z0 + (cj + je) / 2 * cs;
      const lod = new THREE.LOD();
      lod.position.set(cx, 0, cz);
      [1, 2, 4].forEach((k, li) => {
        const r = k - 1;
        const isLow = k === 1 ? (i, j) => low[j * cnx + i]
          : (i, j) => lowAt(i, j) && lowAt(i - r, j - r) && lowAt(i + r, j - r) && lowAt(i - r, j + r) && lowAt(i + r, j + r);
        const g = subGrid(subIdx(ci, ie, k), subIdx(cj, je, k), inner.x0, inner.z0, cs, (i, j) => hC[j * cnx + i], nCache, isLow, 2.5, cx, cz, 3 + k);
        const m = new THREE.Mesh(g, mats.coarse);
        m.receiveShadow = true;
        m.castShadow = !!opts.castShadow && li < (opts.castShadowLevels || 1);
        lod.addLevel(m, lodD[li]);
      });
      lod.updateMatrixWorld(true);
      group.add(lod);
    }
  }
  // skirt around the coarse grid
  {
    const ring = [];
    for (let i = 0; i < cnx; i++) ring.push([i, 0]);
    for (let j = 1; j < cnz; j++) ring.push([cnx - 1, j]);
    for (let i = cnx - 2; i >= 0; i--) ring.push([i, cnz - 1]);
    for (let j = cnz - 2; j >= 0; j--) ring.push([0, j]);
    const n = ring.length;
    const pos = new Float32Array(n * 2 * 3), nrm = new Float32Array(n * 2 * 3);
    ring.forEach(([i, j], k) => {
      const x = inner.x0 + i * cs, z = inner.z0 + j * cs, y = hC[j * cnx + i];
      pos.set([x, y, z, x, y - 8, z], k * 6); nrm.set([0, 1, 0, 0, 1, 0], k * 6);
    });
    const idx = [];
    for (let k = 0; k < n - 1; k++) { const a = k * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, b, c, c, b, d, a, c, b, c, d, b); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setIndex(idx);
    group.add(new THREE.Mesh(g, mats.coarse));
  }
  // fine patches, merged per hole
  const byHole = new Map();
  for (const p of patches) {
    const g = gridGeometry(p.nx, p.nz, p.x0, p.z0, p.step, (i, j) => p.h[j * p.nx + i], p.pad, p.nx + 2, null, 0);
    // reduced version for distance (about 1.5 m spacing)
    const k = Math.max(1, Math.round(1.5 / p.step));
    const pn = (i, j) => {
      const ppx = p.nx + 2, pi = i + 1, pj = j + 1;
      const ax = p.pad[pj * ppx + pi - 1] - p.pad[pj * ppx + pi + 1], ay = 2 * p.step, az = p.pad[(pj - 1) * ppx + pi] - p.pad[(pj + 1) * ppx + pi];
      const l = Math.hypot(ax, ay, az); return [ax / l, ay / l, az / l];
    };
    const gr = k > 1 ? subGrid(subIdx(0, p.nx - 1, k), subIdx(0, p.nz - 1, k), p.x0, p.z0, p.step, (i, j) => p.h[j * p.nx + i], pn, null, 0, 0, 0, 0) : g.clone();
    if (!byHole.has(p.hole)) byHole.set(p.hole, { full: [], far: [] });
    byHole.get(p.hole).full.push(g); byHole.get(p.hole).far.push(gr);
  }
  const patchMeshes = [];
  for (const [hole, lists] of byHole) {
    const full = mergeSimple(lists.full), farG = mergeSimple(lists.far);
    const c = full.boundingSphere.center.clone();
    full.translate(-c.x, 0, -c.z); farG.translate(-c.x, 0, -c.z);
    full.computeBoundingSphere(); farG.computeBoundingSphere();
    const lod = new THREE.LOD(); lod.position.set(c.x, 0, c.z);
    const m = new THREE.Mesh(full, mats.patch), mf = new THREE.Mesh(farG, mats.patch);
    m.receiveShadow = mf.receiveShadow = true;
    m.castShadow = !!opts.castShadow;
    lod.addLevel(m, 0); lod.addLevel(mf, opts.patchLodDist || 200);
    lod.userData.hole = hole; lod.updateMatrixWorld(true);
    group.add(lod); patchMeshes.push(lod);
  }
  // far terrain
  if (data.def.outer) {
    const o = data.def.outer, st = 48; // inner bounds must be multiples of 48 from outer.x0/z0
    const nx = Math.round((o.x1 - o.x0) / st) + 1, nz = Math.round((o.z1 - o.z0) / st) + 1;
    const pad = new Float32Array((nx + 2) * (nz + 2));
    for (let j = 0; j < nz + 2; j++) for (let i = 0; i < nx + 2; i++) pad[j * (nx + 2) + i] = data.heightF(o.x0 + (i - 1) * st, o.z0 + (j - 1) * st);
    const h = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = pad[(j + 1) * (nx + 2) + i + 1];
    const lowered = (i, j) => {
      const x = o.x0 + i * st, z = o.z0 + j * st;
      return x - st >= inner.x0 - 0.01 && x + st <= inner.x1 + 0.01 && z - st >= inner.z0 - 0.01 && z + st <= inner.z1 + 0.01;
    };
    const g = gridGeometry(nx, nz, o.x0, o.z0, st, (i, j) => h[j * nx + i], pad, nx + 2, lowered, 10);
    const m = new THREE.Mesh(g, mats.coarse);
    m.receiveShadow = true; m.matrixAutoUpdate = false;
    group.add(m);
    data.setOuterGrid({ h, nx, nz, x0: o.x0, z0: o.z0, step: st });
  }
  group.traverse((o) => { if (o.isMesh) o.renderOrder = o.material === mats.patch ? DRAW_ORDER.patch : DRAW_ORDER.ground; });
  return { group, patchMeshes };
}
