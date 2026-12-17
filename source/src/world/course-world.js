// Gullane No. 1 (or any course shaped like it): builds the 3D world and returns the query API
// described in ARCHITECTURE.md. See src/world/README.md for tuning notes.
import * as THREE from 'three';
import { createCourseBase } from './terrain-base.js';
import { layoutHoles } from './course-layout.js';
import { assembleWorld } from './world-assembly.js';
import { SID } from './terrain-core.js';
import { projectPath, POUT } from './features.js';
import { smoothstep } from './noise.js';
import { perlin2, fbm2 } from './noise.js';
import { getCourse } from '../courses/index.js';

export { SURF } from './surfaces.js';

// Small per-hole shaping hints (fractions are of the hole length from the back tee).
// Course-wide style: a Park design has fewer bunkers than No. 1 (still pots).
const COURSE_STYLE = {
  'gullane-2': { bunkerDensity: 0.65, neighbour: 'gullane-1' },
};

const HOLE_TWEAKS = {
  'gullane-2': {},
  'gullane-1': {
    3: { waistFrac: 0.66, waistAmt: 9 },
    5: { waistFrac: 0.72, waistAmt: 6 },
    7: { openView: true, teeRaise: 1.0 },
    8: { gapFrac: [0.66, 0.7] },
    12: { waistFrac: 0.64, waistAmt: 8 },
    14: { waistFrac: 0.7, waistAmt: 7 },
    15: { gapFrac: [0.6, 0.635] },
    17: { waistFrac: 0.74, waistAmt: 6 },
    // a dune shoulder right of the approach blocked the flight camera: cap it 3.5 m above the tee-green line
    11: { crestCap: { t0: 330, t1: 445, above: 3.5, halfW: 48 } },
  },
};

// Optional helper for the renderer owner: settings the world's look was tuned for.
export function configureRenderer(renderer, quality = 'medium') {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = quality !== 'low';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
}

export async function buildCourseWorld(courseData, scene, opts = {}) {
  const onProgress = opts.onProgress || (() => {});
  onProgress(0);
  const base = createCourseBase(courseData);
  const env = base.env;
  const tweaks = HOLE_TWEAKS[courseData.id] || {};
  const style = COURSE_STYLE[courseData.id] || {};
  const specs = courseData.holes.map((h) => ({
    number: h.number, name: h.name, par: h.par, si: h.si, yards: { ...h.yards },
    teeOsm: { x: h.tee.e, z: -h.tee.n }, greenPt: { x: h.green.e, z: -h.green.n },
    ...(style.bunkerDensity != null ? { bunkerDensity: style.bunkerDensity } : {}),
    ...(tweaks[h.number] || {}),
  }));
  const teeSets = courseData.teeSets || Object.keys(courseData.holes[0].yards);
  const holes = layoutHoles(specs, { baseHeight: base.baseHeight, teeSets, coastSD: base.coastSD });
  onProgress(0.04);

  const villageE = env.villageE;
  const oobFar = env.oobFar || 165;
  // A course that shares its land: the neighbour's holes are still club land (unmown links, not out of bounds).
  // dp is replaced by min(dp, distance to a neighbour hole line + 26), so their lines read as rough strips.
  const nbSegs = [];
  if (style.neighbour) {
    const nc = getCourse(style.neighbour);
    if (nc && nc.id !== courseData.id) for (const h of nc.holes) nbSegs.push([h.tee.e, -h.tee.n, h.green.e, -h.green.n]);
  }
  // cached on an 8 m lattice (bilinear), so the per-cell cost stays small
  const NB = 8, nbx0 = base.inner.x0 - 64, nbz0 = base.inner.z0 - 64;
  const nbW = Math.ceil((base.inner.x1 - base.inner.x0 + 128) / NB) + 2, nbH = Math.ceil((base.inner.z1 - base.inner.z0 + 128) / NB) + 2;
  const nbGrid = nbSegs.length ? new Float32Array(nbW * nbH).fill(-1) : null;
  const nbAt = (i, j) => {
    i = Math.max(0, Math.min(nbW - 1, i)); j = Math.max(0, Math.min(nbH - 1, j));
    const k = j * nbW + i;
    if (nbGrid[k] < 0) nbGrid[k] = nbDistExact(nbx0 + i * NB, nbz0 + j * NB);
    return nbGrid[k];
  };
  const nbDist = (x, z) => {
    const fx = (x - nbx0) / NB, fz = (z - nbz0) / NB, i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const a = nbAt(i, j) + (nbAt(i + 1, j) - nbAt(i, j)) * tx, b = nbAt(i, j + 1) + (nbAt(i + 1, j + 1) - nbAt(i, j + 1)) * tx;
    return a + (b - a) * tz;
  };
  const nbDistExact = (x, z) => {
    let m = 1e9;
    for (const [ax, az, bx, bz] of nbSegs) {
      const vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
      const dx = x - ax - vx * t, dz = z - az - vz * t, d2 = dx * dx + dz * dz;
      if (d2 < m) m = d2;
    }
    return Math.sqrt(m);
  };
  // Drive zones (220-260 yds from the back tee, 35-70 m off the centre line) get gorse clumps and fescue so a
  // missed drive is punished. Cached on a 4 m lattice.
  const DZ = 4, dzx0 = base.inner.x0, dzz0 = base.inner.z0;
  const dzW = Math.ceil((base.inner.x1 - base.inner.x0) / DZ) + 2, dzH = Math.ceil((base.inner.z1 - base.inner.z0) / DZ) + 2;
  const dzGrid = new Float32Array(dzW * dzH).fill(-1);
  const zoneHoles = holes.filter((h) => h.par >= 4 && h.path && h.pathCum);
  const zoneExact = (x, z) => {
    let best = 0;
    for (const h of zoneHoles) {
      projectPath(h.path, h.pathCum, x, z);
      const t = POUT[0], l = Math.abs(POUT[1]);
      if (t < 170 || t > 275 || l < 28 || l > 78) continue;
      const wt = smoothstep(170, 195, t) * (1 - smoothstep(245, 275, t));
      const wl = smoothstep(28, 36, l) * (1 - smoothstep(66, 78, l));
      best = Math.max(best, wt * wl);
    }
    return best;
  };
  const dzAt = (i, j) => {
    i = Math.max(0, Math.min(dzW - 1, i)); j = Math.max(0, Math.min(dzH - 1, j));
    const k = j * dzW + i;
    if (dzGrid[k] < 0) dzGrid[k] = zoneExact(dzx0 + i * DZ, dzz0 + j * DZ);
    return dzGrid[k];
  };
  const zoneAt = (x, z) => {
    const fx = (x - dzx0) / DZ, fz = (z - dzz0) / DZ, i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const a = dzAt(i, j) + (dzAt(i + 1, j) - dzAt(i, j)) * tx, b = dzAt(i, j + 1) + (dzAt(i + 1, j + 1) - dzAt(i, j + 1)) * tx;
    return a + (b - a) * tz;
  };
  const oobMargin = env.oobVillageMargin || 0;
  function baseClass(x, z, dp) {
    if (nbSegs.length && dp > 30) dp = Math.min(dp, nbDist(x, z) + 26);
    const d = base.coastSD(x, z);
    if (d < 0) return SID.WATER;
    const nb = perlin2(x / 23, z / 23);
    // the wide west-bay beach: sand runs further in where the shore bends close to the seaside holes
    const bay = env.bay ? smoothstep(env.bay.x1, env.bay.x0, x) * (0.65 + 0.35 * perlin2(x / 70 + 2, z / 70)) * env.bay.extra : 0;
    if (d < 24 + 7 * nb + (dp > 16 ? bay : 0)) return SID.BEACH;
    if (villageE != null && x > villageE - oobMargin && (env.villageZ1 == null || z < env.villageZ1)) {
      if (x > villageE) return SID.VILLAGE;
      if (dp > 8) return SID.OOB; // garden strip in front of the houses, behind the white stakes
    }
    if (env.oobEast && x > env.oobEast.x && z > env.oobEast.z0 && dp > 8) return SID.OOB;
    if (dp > oobFar + 25 * perlin2(x / 140, z / 140)) return SID.OOB;
    const nDune = perlin2(x / 95 + 3, z / 95);
    if (d < 160 + 55 * nDune && dp > 5) {
      // sandy blow-outs among the marram are still "dune"
      return SID.DUNE;
    }
    if (dp < 6) return SID.ROUGH;
    // gorse clumps in the drive zones, denser up on the hill holes
    const zw = zoneAt(x, z);
    if (zw > 0.02) {
      const hill = 1 + 0.7 * smoothstep(26, 46, base.baseHeight(x, z));
      const cn = perlin2(x / 15 + 3.3, z / 15 - 1.1) * 0.7 + perlin2(x / 5.5, z / 5.5) * 0.3;
      if (cn > 0.5 - 0.32 * zw * hill) return SID.GORSE;
    }
    // a band of deep fescue beyond the first cut, with natural gaps
    const band = 12 + 6 * perlin2(x / 33 - 5, z / 33 + 8);
    if (dp < 6 + band && perlin2(x / 48 + 1.5, z / 48 - 6.2) > -0.32) return SID.DEEP;
    const g = fbm2(x / 60 + 7.7, z / 60 - 2.1, 3) + 0.12 * perlin2(x / 7, z / 7);
    if (dp > 20 && g > 0.3 - Math.min(0.08, (dp - 20) * 0.002)) return SID.GORSE;
    const w = perlin2(x / 19 - 4, z / 19 + 2);
    if (dp > 34 + 12 * w || w > 0.5) return SID.DEEP;
    return SID.ROUGH;
  }

  const def = {
    id: courseData.id,
    inner: base.inner, outer: base.outer,
    baseHeight: base.baseHeight, wildAmp: base.wildAmp, coastSD: base.coastSD, coast: base.coast,
    holes, baseClass, env, teeSets,
    terrainShadow: opts.terrainShadow,
  };
  const world = await assembleWorld(def, scene, { ...opts, onProgress: (f) => onProgress(0.04 + f * 0.96) });
  world.course = { id: courseData.id, name: courseData.name };
  return world;
}
