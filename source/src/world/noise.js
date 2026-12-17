// Small, fast deterministic noise helpers (no allocations in the hot paths).

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Integer hash -> [0,1)
export function hash2i(i, j, seed = 0) {
  let h = (Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// 2D gradient (Perlin) noise, output roughly in [-1, 1].
const PERM = new Uint8Array(512);
const GX = new Float32Array(256), GY = new Float32Array(256);
(function init() {
  const r = mulberry32(1913);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
  for (let i = 0; i < 256; i++) { const a = r() * Math.PI * 2; GX[i] = Math.cos(a); GY[i] = Math.sin(a); }
})();

export function perlin2(x, y) {
  const xf = Math.floor(x), yf = Math.floor(y);
  const xi = xf & 255, yi = yf & 255;
  const fx = x - xf, fy = y - yf;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const aa = PERM[PERM[xi] + yi], ab = PERM[PERM[xi] + yi + 1];
  const ba = PERM[PERM[xi + 1] + yi], bb = PERM[PERM[xi + 1] + yi + 1];
  const n00 = GX[aa] * fx + GY[aa] * fy;
  const n10 = GX[ba] * (fx - 1) + GY[ba] * fy;
  const n01 = GX[ab] * fx + GY[ab] * (fy - 1);
  const n11 = GX[bb] * (fx - 1) + GY[bb] * (fy - 1);
  const x1 = n00 + u * (n10 - n00);
  const x2 = n01 + u * (n11 - n01);
  return (x1 + v * (x2 - x1)) * 1.41;
}

export function fbm2(x, y, oct = 4, lac = 2.03, gain = 0.5) {
  let s = 0, a = 1, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    s += a * perlin2(x * f + i * 17.3, y * f - i * 9.1);
    norm += a; a *= gain; f *= lac;
  }
  return s / norm;
}

// 1D noise built from perlin2 along a line.
export const noise1 = (t, seed = 0) => perlin2(t, seed * 7.31 + 0.5);

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export function smoothstep(e0, e1, x) {
  let t = (x - e0) / (e1 - e0);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}
