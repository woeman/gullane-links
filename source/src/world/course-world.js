// Gullane No. 1 (or any course shaped like it): builds the 3D world and returns the query API
// described in ARCHITECTURE.md. See src/world/README.md for tuning notes.
import * as THREE from 'three';
import { createCourseBase } from './terrain-base.js';
import { layoutHoles } from './course-layout.js';
import { assembleWorld } from './world-assembly.js';
import { SID } from './terrain-core.js';
import { perlin2 } from './noise.js';
import { insideOutline } from './shape-sdf.js';
import { COURSES } from '../courses/index.js';
import { OTHER_MOWN } from '../courses/gullane-shapes.js';

export { SURF } from './surfaces.js';

// Optional helper for the renderer owner: settings the world's look was tuned for.
export function configureRenderer(renderer, quality = 'medium') {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = quality !== 'low';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
}

// 4 m inside/outside mask for big outlines
function makeMask(inner, polys) {
  const c = 4, nx = Math.ceil((inner.x1 - inner.x0) / c), nz = Math.ceil((inner.z1 - inner.z0) / c);
  const m = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = inner.x0 + (i + 0.5) * c, z = inner.z0 + (j + 0.5) * c;
    for (const p of polys) if (insideOutline(p, x, z)) { m[j * nx + i] = 1; break; }
  }
  return (x, z) => {
    const i = Math.floor((x - inner.x0) / c), j = Math.floor((z - inner.z0) / c);
    return i >= 0 && j >= 0 && i < nx && j < nz && m[j * nx + i] === 1;
  };
}

function getOtherMown(id) {
  const flip = (p) => p.map((v, i) => (i & 1 ? -v : v));
  const out = OTHER_MOWN.map(flip);
  for (const c of COURSES) if (c.id !== id) for (const h of c.holes) if (h.shapes) out.push(flip(h.shapes.green), ...h.shapes.fairways.map(flip));
  return out;
}

export async function buildCourseWorld(courseData, scene, opts = {}) {
  const onProgress = opts.onProgress || (() => {});
  onProgress(0);
  const base = createCourseBase(courseData);
  const env = base.env;
  // hole.shapes: mapped outlines. A course without them gets generated ones from its tee and green points.
  const specs = courseData.holes.map((h) => ({
    number: h.number, name: h.name, par: h.par, si: h.si, yards: { ...h.yards }, shapes: h.shapes,
    teeOsm: { x: h.tee.e, z: -h.tee.n }, greenPt: { x: h.green.e, z: -h.green.n },
  }));
  const teeSets = courseData.teeSets || Object.keys(courseData.holes[0].yards);
  const holes = layoutHoles(specs, { baseHeight: base.baseHeight, teeSets, coastSD: base.coastSD });
  onProgress(0.04);

  const inClub = makeMask(base.inner, [env.clubBoundary]), inVillage = makeMask(base.inner, env.village);
  const T = env.thickets, tbits = atob(T.bits);
  const thicket = (x, z) => {
    const i = Math.floor((x - T.east0) / T.step), j = Math.floor((-z - T.north0) / T.step);
    if (i < 0 || j < 0 || i >= T.nx || j >= T.ny) return false;
    const k = j * T.nx + i;
    return ((tbits.charCodeAt(k >> 3) >> (k & 7)) & 1) === 1;
  };
  // dp = distance from the nearest mown ground or line of play on this course
  function baseClass(x, z, dp) {
    const d = base.coastSD(x, z);
    if (d < 0) return SID.WATER;
    const nb = perlin2(x / 23, z / 23);
    if (d < 260 && dp > 8 && (d < 16 + 7 * nb || base.baseHeight(x, z) < 2.9 + 0.5 * nb)) return SID.BEACH;
    if (dp > 4 && inVillage(x, z)) return SID.VILLAGE;
    // thickets where the survey saw them, with softened 4 m edges
    if (dp > 3 && thicket(x + 2.5 * perlin2(x / 5, z / 5), z + 2.5 * perlin2(x / 5 + 9, z / 5))) return SID.GORSE;
    const club = inClub(x, z);
    if (d < 170 + 45 * perlin2(x / 95 + 3, z / 95) && dp > 9 && !(club && base.baseHeight(x, z) > 24)) return SID.DUNE;
    if (!club && dp > 8) return SID.OOB;
    if (dp < 6) return SID.ROUGH;
    // a band of deep fescue beyond the first cut, with natural gaps
    const band = 12 + 6 * perlin2(x / 33 - 5, z / 33 + 8);
    if (dp < 6 + band && perlin2(x / 48 + 1.5, z / 48 - 6.2) > -0.32) return SID.DEEP;
    const w = perlin2(x / 19 - 4, z / 19 + 2);
    if (dp > 34 + 12 * w || w > 0.5) return SID.DEEP;
    return SID.ROUGH;
  }
  // mown ground of the neighbouring holes, so a ball that strays there finds real turf
  const other = getOtherMown(courseData.id);

  const def = {
    id: courseData.id,
    inner: base.inner, outer: base.outer,
    baseHeight: base.baseHeight, coastSD: base.coastSD, coast: base.coast,
    holes, baseClass, env, teeSets,
    scenery: { mown: other, roads: env.roads },
    rumpleScale: 0.22, hollows: 0, // the survey already carries the humps and hollows: only fine texture is added
    terrainShadow: opts.terrainShadow,
  };
  const world = await assembleWorld(def, scene, { ...opts, onProgress: (f) => onProgress(0.04 + f * 0.96) });
  world.course = { id: courseData.id, name: courseData.name };
  return world;
}
