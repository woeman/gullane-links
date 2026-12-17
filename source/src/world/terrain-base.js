// Base (pre-feature) terrain for a real course: decoded DEM, coastline, dunes, far land.
import { perlin2, fbm2, smoothstep, clamp } from './noise.js';

// Per-course tuning that is about the land around the holes, not the holes themselves.
// Coast polyline is in local {e, n} metres, ordered so that LAND is on the RIGHT-hand side.
export const COURSE_ENV = {
  'gullane-1': {
    coast: [
      [-2380, -4200], [-2330, -1600], [-2270, -900], [-2210, -420], [-2160, -60], [-2110, 110], [-2030, 190],
      [-1900, 222], [-1760, 230], [-1600, 240], [-1450, 255], [-1310, 280], [-1170, 308], [-1030, 330],
      [-900, 350], [-790, 378], [-690, 420], [-590, 480], [-505, 560], [-430, 680], [-340, 860], [-180, 1040],
      [150, 1180], [700, 1320], [1500, 1500], [3200, 1800],
    ],
    // East of this line is the village (out of bounds).
    villageE: -305,
    clubhouse: { e: -282, n: -288, yaw: 0.25 },
    // coarse/inner region (local e/n), multiples of 24 m
    inner: { e0: -2064, e1: -144, n0: -912, n1: 336 },
    outer: { e0: -4800, e1: 2400, n0: -3840, n1: 2880 },
    oobFar: 165, // metres from any hole corridor before it's out of bounds
    islet: { e: -1450, n: 2150 }, // generic lighthouse islet out in the Firth
    oobVillageMargin: 40, // OOB (white stakes) starts this far in front of the village houses
    bay: { x0: -1750, x1: -1350, extra: 130 }, // west bay: a wide strand, up to ~130 m more sand, reaching into play on the far-west holes
  },
};
// Gullane No. 2 shares the land: same coast, village and clubhouse. Its holes reach further south (n -1009) and west,
// and its 1st tee / 18th green sit south of the village, so the village stops at n -340 (z < 340).
COURSE_ENV['gullane-2'] = {
  ...COURSE_ENV['gullane-1'],
  inner: { e0: -2160, e1: -144, n0: -1200, n1: 336 },
  villageZ1: 340,
  oobEast: { x: -190, z0: 330 }, // road boundary east of the 1st tee and 18th green
};

export function decodeHeightmap(hm) {
  const bin = atob(hm.b64);
  const n = hm.nx * hm.ny;
  const raw = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const lo = bin.charCodeAt(2 * i), hi = bin.charCodeAt(2 * i + 1);
    let v = lo | (hi << 8);
    if (v & 0x8000) v -= 0x10000;
    raw[i] = v;
  }
  const f = new Float32Array(n);
  for (let i = 0; i < n; i++) f[i] = raw[i] * hm.scale;
  // light 3x3 blur to remove 4 m facets / quantisation steps
  const g = new Float32Array(n);
  const nx = hm.nx, ny = hm.ny;
  for (let pass = 0; pass < 2; pass++) {
    const src = pass === 0 ? f : g, dst = pass === 0 ? g : f;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        let s = 0, w = 0;
        for (let dj = -1; dj <= 1; dj++) {
          const jj = j + dj; if (jj < 0 || jj >= ny) continue;
          for (let di = -1; di <= 1; di++) {
            const ii = i + di; if (ii < 0 || ii >= nx) continue;
            const ww = (di === 0 ? 2 : 1) * (dj === 0 ? 2 : 1);
            s += src[jj * nx + ii] * ww; w += ww;
          }
        }
        dst[j * nx + i] = s / w;
      }
    }
  }
  return { data: f, nx, ny, step: hm.step, e0: hm.east0, n0: hm.north0 };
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

// Builds the base terrain functions for a real course with a DEM.
export function createCourseBase(courseData) {
  const env = COURSE_ENV[courseData.id] || COURSE_ENV['gullane-1'];
  const dem = decodeHeightmap(courseData.heightmap);
  const demSample = makeDemSampler(dem);
  const coast = makeCoastField(env.coast, env.outer, 8);
  const demE0 = dem.e0, demE1 = dem.e0 + (dem.nx - 1) * dem.step;
  const demN0 = dem.n0, demN1 = dem.n0 + (dem.ny - 1) * dem.step;

  // world x,z -> base height (no rumples, no features)
  function baseHeight(x, z) {
    const e = x, n = -z;
    const d = coast.sample(e, n);
    let hd = demSample(e, n);
    // outside the DEM: fade to rolling farmland around 25 m
    const out = Math.max(demE0 - e, e - demE1, demN0 - n, n - demN1, 0);
    if (out > 0) {
      const far = 22 + 18 * fbm2(e / 900, n / 900, 3);
      hd += (far - hd) * smoothstep(0, 600, out);
    }
    if (d < 0) {
      // sea bed
      return Math.max(-9, -0.25 + d * 0.035) + 0.3 * perlin2(e / 40, n / 40);
    }
    // beach rises from the waterline, dunes behind
    const beach = 0.05 + d * 0.05;
    const w = smoothstep(35, 210, d);
    const beachSide = beach + Math.max(0, hd - beach) * 0.15;
    return beachSide + (Math.max(hd, beach) - beachSide) * w;
  }

  // amplitude multiplier for the wild (unmown) rumples: big marram dunes near the shore
  function wildAmp(x, z) {
    const d = coast.sample(x, -z);
    if (d < 0) return 0;
    const dune = smoothstep(8, 45, d) * (1 - smoothstep(150, 260, d));
    return 1 + 4.2 * dune;
  }

  const inner = { x0: env.inner.e0, x1: env.inner.e1, z0: -env.inner.n1, z1: -env.inner.n0 };
  const outer = { x0: env.outer.e0, x1: env.outer.e1, z0: -env.outer.n1, z1: -env.outer.n0 };
  const coastSD = (x, z) => coast.sample(x, -z);
  return { env, dem, baseHeight, wildAmp, coastSD, coast, inner, outer };
}
