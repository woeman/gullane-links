// Analytic course features shared by the surface rasteriser and the height field.
// All functions are allocation-free; coordinates are world metres (x east, z south).

import { smoothstep, clamp } from './noise.js';
import { outlineDistance } from './shape-sdf.js';

// ---------- Greens ----------
// g: { x, z, ux, uz (unit, direction of play arriving at green), R, elong, h1,p1,h2,p2,h3,p3,
//      fringe, h0, gx, gz, bumps:[{x,z,a,s2}], blendOut }
export function greenSDF(g, x, z) {
  if (g.field) return g.field(x, z); // mapped outline
  const dx = x - g.x, dz = z - g.z;
  const s = dx * g.ux + dz * g.uz;
  const l = -dx * g.uz + dz * g.ux;
  const qs = s / g.elong;
  const r = Math.sqrt(qs * qs + l * l);
  if (r < 1e-6) return -g.R;
  const c = qs / r, sn = l / r;
  // cos(k*th - p) via angle; atan2 is acceptable here
  const th = Math.atan2(sn, c);
  const R = g.R * (1 + g.h1 * Math.cos(th - g.p1) + g.h2 * Math.cos(2 * th - g.p2) + g.h3 * Math.cos(3 * th - g.p3));
  const scale = Math.sqrt(c * c * g.elong * g.elong + sn * sn);
  return (r - R) * scale;
}

export function greenSurfaceHeight(g, x, z) {
  if (g.surveyed) return g.surveyed(x, z); // real contours
  let h = g.h0 + g.gx * (x - g.x) + g.gz * (z - g.z);
  const b = g.bumps;
  for (let i = 0; i < b.length; i++) {
    const dx = x - b[i].x, dz = z - b[i].z;
    h += b[i].a * Math.exp(-(dx * dx + dz * dz) / b[i].s2);
  }
  return h;
}

// ---------- Tee boxes ----------
// t: { x, z, ux, uz, halfL, halfW, h0, slope, bevel }
export function teeOutside(t, x, z) {
  const dx = x - t.x, dz = z - t.z;
  const s = dx * t.ux + dz * t.uz;
  const l = -dx * t.uz + dz * t.ux;
  const ox = Math.abs(s) - t.halfL, oz = Math.abs(l) - t.halfW;
  if (ox <= 0 && oz <= 0) return Math.max(ox, oz); // negative inside
  const ax = ox > 0 ? ox : 0, az = oz > 0 ? oz : 0;
  return Math.sqrt(ax * ax + az * az);
}
export function teeHeight(t, x, z) {
  const s = (x - t.x) * t.ux + (z - t.z) * t.uz;
  return t.h0 + t.slope * clamp(s, -t.halfL, t.halfL);
}

// ---------- Pot bunkers ----------
// b: { x, z, fx, fz (unit, towards the steep revetted face, usually the green), a (along f), b (lateral),
//      depth, w1, p1, w2, p2 }
// returns depth inside (m, >0 inside the sand), writes the depression into OUT[0], lip into OUT[1]
export const BOUT = new Float64Array(3);
export function bunkerEval(b, x, z) {
  const dx = x - b.x, dz = z - b.z;
  const s = dx * b.fx + dz * b.fz;
  const l = -dx * b.fz + dz * b.fx;
  const ns = s / b.a, nl = l / b.b;
  let din;
  if (b.outline) din = -outlineDistance(b.outline, x, z); // mapped outline
  else {
    let rho = Math.sqrt(ns * ns + nl * nl);
    const th = Math.atan2(nl, ns);
    rho /= 1 + b.w1 * Math.sin(3 * th + b.p1) + b.w2 * Math.sin(5 * th + b.p2);
    din = (1 - rho) * (b.a < b.b ? b.a : b.b);
  }
  BOUT[0] = 0; BOUT[1] = 0; BOUT[2] = din;
  const face = smoothstep(-0.5, 0.7, ns); // 1 on the face side
  if (din > 0) {
    const ww = 1.7 + (0.42 - 1.7) * face;
    let k = din / ww; k = k > 1 ? 1 : k;
    const prof = k * k * (3 - 2 * k);
    // floor rises gently towards the back (entry) side
    const floorF = 0.62 + 0.38 * clamp(ns * 0.5 + 0.5, 0, 1);
    BOUT[0] = b.depth * prof * floorF;
  } else if (din > -1.1) {
    // turf lip / raised collar around the face
    const q = 1 - Math.abs(din + 0.5) / 0.6;
    if (q > 0) BOUT[1] = 0.3 * face * q * q * (3 - 2 * q);
  }
  return din;
}
export function bunkerRadius(b) { return b.reach ? b.reach + 1.2 : Math.max(b.a, b.b) * (1 + Math.abs(b.w1) + Math.abs(b.w2)) + 1.2; }

// ---------- Fairway corridor along a polyline path ----------
// hole.path: [{x,z}], hole.pathCum: cumulative lengths. Returns t (along path) and signed lateral l (left +)
export const POUT = new Float64Array(2);
export function projectPath(path, cum, x, z) {
  let best = 1e18, bt = 0, bl = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    const ex = b.x - a.x, ez = b.z - a.z;
    const len = cum[i + 1] - cum[i];
    const ux = ex / len, uz = ez / len;
    const px = x - a.x, pz = z - a.z;
    let s = px * ux + pz * uz;
    const sc = s < 0 ? (i === 0 ? s : 0) : s > len ? (i === path.length - 2 ? s : len) : s;
    const qx = a.x + ux * sc - x, qz = a.z + uz * sc - z;
    const d2 = qx * qx + qz * qz;
    if (d2 < best) {
      best = d2; bt = cum[i] + sc;
      // left of direction (yaw convention: right = +x when facing -z). left vector = (uz, -ux)?
      // facing direction u, right-hand vector r = (-uz, ux)?? use cross: l>0 means left.
      bl = (ux * pz - uz * px);
      bl = -bl; // left positive
    }
  }
  POUT[0] = bt; POUT[1] = bl;
  return best;
}
