// Base (pre-feature) terrain for a real course: decoded DEM, coastline, dunes, far land.
import { perlin2, fbm2, smoothstep } from './noise.js';
import { COAST, CLUB_BOUNDARY, VILLAGE, HOUSES, ROADS, THICKETS } from '../courses/gullane-shapes.js';

// Per-course tuning that is about the land around the holes, not the holes themselves.
// Coast polyline is in local {e, n} metres, ordered so that LAND is on the RIGHT-hand side.
export const COURSE_ENV = {
  'gullane-1': {
    coast: COAST, // 1 m contour of the laser survey: roughly the waterline at half tide
    clubBoundary: toWorld(CLUB_BOUNDARY), // out of bounds outside this, except the dunes and beach
    village: VILLAGE.map(toWorld),
    houses: HOUSES, // real footprints within sight of the holes
    roads: ROADS,
    thickets: THICKETS,
    kirk: { e: -393, n: -47, yaw: 0.4 }, // St Adrian's
    clubhouse: { e: -266, n: -339, yaw: 0.6 }, // the visitors' clubhouse by the 18th greens
    // coarse/inner region (local e/n), multiples of 24 m
    inner: { e0: -2064, e1: -144, n0: -912, n1: 336 },
    outer: { e0: -4800, e1: 2400, n0: -3840, n1: 2880 },
    islet: { e: -1450, n: 2150 }, // generic lighthouse islet out in the Firth
  },
};
// Gullane No. 2 shares the land. Its holes reach further south (n -1040) and west.
COURSE_ENV['gullane-2'] = {
  ...COURSE_ENV['gullane-1'],
  inner: { e0: -2160, e1: -144, n0: -1200, n1: 336 },
};

function toWorld(p) { const o = new Array(p.length); for (let i = 0; i < p.length; i += 2) { o[i] = p[i]; o[i + 1] = -p[i + 1]; } return o; }

// Undo the 2D-delta + zigzag byte coding written by tools/course-data/bake.py (255 introduces a 16-bit value).
export function decodeGrid(g) {
  const bin = atob(g.b64), { nx, ny } = g;
  const v = new Int32Array(nx * ny);
  let c = 0;
  for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
    let z = bin.charCodeAt(c++);
    if (z === 255) { z = bin.charCodeAt(c) | (bin.charCodeAt(c + 1) << 8); c += 2; }
    const r = z & 1 ? -(z + 1) / 2 : z / 2;
    const L = i ? v[k - 1] : 0, D = j ? v[k - nx] : 0;
    v[k] = r + (i && j ? L + D - v[k - nx - 1] : L + D);
  }
  const data = new Float32Array(nx * ny);
  for (let k = 0; k < data.length; k++) data[k] = v[k] * g.scale;
  return { data, nx, ny, step: g.step, e0: g.east0, n0: g.north0 };
}

// Catmull-Rom bicubic sample with edge clamping. (e, n) local metres.
export function makeDemSampler(dem) {
  const { data, nx, ny, step, e0, n0 } = dem;
  const inv = 1 / step;
  const at = (i, j) => {
    i = i < 0 ? 0 : i >= nx ? nx - 1 : i;
    j = j < 0 ? 0 : j >= ny ? ny - 1 : j;
    return data[j * nx + i];
  };
  const cr = (p0, p1, p2, p3, t) => p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  return function sample(e, n) {
    const fx = (e - e0) * inv, fy = (n - n0) * inv;
    const i = Math.floor(fx), j = Math.floor(fy);
    const tx = fx - i, ty = fy - j;
    const r0 = cr(at(i - 1, j - 1), at(i, j - 1), at(i + 1, j - 1), at(i + 2, j - 1), tx);
    const r1 = cr(at(i - 1, j), at(i, j), at(i + 1, j), at(i + 2, j), tx);
    const r2 = cr(at(i - 1, j + 1), at(i, j + 1), at(i + 1, j + 1), at(i + 2, j + 1), tx);
    const r3 = cr(at(i - 1, j + 2), at(i, j + 2), at(i + 1, j + 2), at(i + 2, j + 2), tx);
    return cr(r0, r1, r2, r3, ty);
  };
}

// Signed distance to a coast polyline on a grid (positive = land), bilinear sampled.
export function makeCoastField(coast, ext, cell = 8) {
  const nx = Math.ceil((ext.e1 - ext.e0) / cell) + 1, ny = Math.ceil((ext.n1 - ext.n0) / cell) + 1;
  const d = new Float32Array(nx * ny);
  // land polygon = polyline closed through far south-east corner
  const poly = coast.slice();
  const last = coast[coast.length - 1], first = coast[0];
  poly.push([last[0] + 20000, last[1]], [last[0] + 20000, first[1] - 20000], [first[0], first[1] - 20000]);
  const segs = coast;
  for (let j = 0; j < ny; j++) {
    const n = ext.n0 + j * cell;
    for (let i = 0; i < nx; i++) {
      const e = ext.e0 + i * cell;
      let best = 1e18;
      for (let k = 0; k < segs.length - 1; k++) {
        const ax = segs[k][0], ay = segs[k][1], bx = segs[k + 1][0], by = segs[k + 1][1];
        const ex = bx - ax, ey = by - ay;
        let t = ((e - ax) * ex + (n - ay) * ey) / (ex * ex + ey * ey);
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = ax + ex * t - e, qy = ay + ey * t - n;
        const dd = qx * qx + qy * qy;
        if (dd < best) best = dd;
      }
      // point in polygon (land)
      let inside = false;
      for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
        const ya = poly[a][1], yb = poly[b][1];
        if ((ya > n) !== (yb > n)) {
          const xc = poly[b][0] + (n - yb) / (ya - yb) * (poly[a][0] - poly[b][0]);
          if (e < xc) inside = !inside;
        }
      }
      d[j * nx + i] = inside ? Math.sqrt(best) : -Math.sqrt(best);
    }
  }
  const inv = 1 / cell;
  function sample(e, n) {
    let fx = (e - ext.e0) * inv, fy = (n - ext.n0) * inv;
    if (fx < 0) fx = 0; if (fy < 0) fy = 0;
    if (fx > nx - 1.001) fx = nx - 1.001; if (fy > ny - 1.001) fy = ny - 1.001;
    const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j;
    const k = j * nx + i;
    const a = d[k] + (d[k + 1] - d[k]) * tx;
    const b = d[k + nx] + (d[k + nx + 1] - d[k + nx]) * tx;
    return a + (b - a) * ty;
  }
  return { sample, grid: d, nx, ny, cell, e0: ext.e0, n0: ext.n0 };
}

// Builds the base terrain functions for a real course from the survey grids.
export function createCourseBase(courseData) {
  const env = COURSE_ENV[courseData.id] || COURSE_ENV['gullane-1'];
  const near = decodeGrid(courseData.heightmap.near), far = decodeGrid(courseData.heightmap.far);
  const nearSample = makeDemSampler(near), farSample = makeDemSampler(far);
  const coast = makeCoastField(env.coast, env.outer, 8);
  const box = (g) => { const e1 = g.e0 + (g.nx - 1) * g.step, n1 = g.n0 + (g.ny - 1) * g.step; return (e, n) => Math.min(e - g.e0, e1 - e, n - g.n0, n1 - n); };
  const inNear = box(near), inFar = box(far);

  // world x,z -> surveyed height (no added texture, no features)
  function baseHeight(x, z) {
    const e = x, n = -z;
    const a = inNear(e, n);
    let hd = a >= 40 ? nearSample(e, n) : farSample(e, n);
    if (a > 0 && a < 40) hd += (nearSample(e, n) - hd) * smoothstep(0, 40, a);
    // outside the survey: fade to rolling farmland around 25 m
    const out = -inFar(e, n);
    if (out > 0) {
      const farm = 22 + 18 * fbm2(e / 900, n / 900, 3);
      hd += (farm - hd) * smoothstep(0, 600, out);
    }
    if (a >= 40 && hd > 8) return hd; // well above the shore
    const d = coast.sample(e, n);
    if (d < 0) {
      // sea bed
      return Math.max(-9, -0.25 + d * 0.035) + 0.3 * perlin2(e / 40, n / 40);
    }
    if (d > 60) return Math.max(hd, 0.6);
    // the strand rises from the waterline to meet the survey
    const beach = 0.05 + d * 0.05;
    return beach + (Math.max(hd, beach) - beach) * smoothstep(4, 60, d);
  }

  const inner = { x0: env.inner.e0, x1: env.inner.e1, z0: -env.inner.n1, z1: -env.inner.n0 };
  const outer = { x0: env.outer.e0, x1: env.outer.e1, z0: -env.outer.n1, z1: -env.outer.n0 };
  const coastSD = (x, z) => coast.sample(x, -z);
  return { env, baseHeight, coastSD, coast, inner, outer };
}
