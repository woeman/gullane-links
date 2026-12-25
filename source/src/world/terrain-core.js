// Terrain data: surface raster, height field (coarse grid + fine patches), queries.
// The SAME grids are used to build the render meshes, so heightAt() matches what is drawn.
import { perlin2, smoothstep, clamp } from './noise.js';
import { SURF } from './surfaces.js';
import { greenSDF, greenSurfaceHeight, teeOutside, teeHeight, bunkerEval, bunkerRadius, BOUT, projectPath, POUT } from './features.js';
import { fairwaySDF } from './course-layout.js';
import { insideOutline, outlineBounds } from './shape-sdf.js';

// Internal surface ids (raster values)
export const SID = { OOB: 0, WATER: 1, BEACH: 2, DUNE: 3, DEEP: 4, GORSE: 5, ROUGH: 6, SEMI: 7, FAIRWAY: 8, TEE: 9, FRINGE: 10, GREEN: 11, BUNKER: 12, PATH: 13, VILLAGE: 14 };
export const SID_SURF = [SURF.OOB, SURF.WATER, SURF.BEACH, SURF.DUNE, SURF.DEEP_ROUGH, SURF.GORSE, SURF.ROUGH, SURF.ROUGH,
  SURF.FAIRWAY, SURF.TEE, SURF.FRINGE, SURF.GREEN, SURF.BUNKER, SURF.PATH, SURF.OOB];
const PRIO = [0, 0, 0, 0, 0, 0, 0, 2, 3, 4, 5, 6, 7, 1, 0];
const CALM = [0, 0, 0, 0, 0, 0, 0, 0.75, 1, 1, 1, 1, 1, 0.5, 0.6];
const UNSET = 255;

// mowing direction of an outline: its longest axis, as a 0-255 yaw
function outlineYaw(p) {
  let mx = 0, mz = 0, xx = 0, zz = 0, xz = 0; const n = p.length / 2;
  for (let i = 0; i < p.length; i += 2) { mx += p[i] / n; mz += p[i + 1] / n; }
  for (let i = 0; i < p.length; i += 2) { const a = p[i] - mx, b = p[i + 1] - mz; xx += a * a; zz += b * b; xz += a * b; }
  const t = 0.5 * Math.atan2(2 * xz, xx - zz);
  return Math.round((((Math.atan2(Math.cos(t), -Math.sin(t)) / (Math.PI * 2)) % 1 + 1) % 1) * 255);
}

const yieldFrame = () => new Promise((r) => setTimeout(r, 0));

// def: { inner{x0,x1,z0,z1}, outer?, baseHeight, wildAmp?, coastSD?, holes, baseClass(x,z,distProt,data) }
// steps: { coarse, green, bunker, tee }
export async function buildTerrainData(def, steps, progress = () => {}) {
  const T0 = performance.now();
  const timings = {};
  const { inner, holes } = def;
  const W = Math.round(inner.x1 - inner.x0), H = Math.round(inner.z1 - inner.z0); // 1 m raster
  const cls = new Uint8Array(W * H).fill(UNSET);
  const ang = new Uint8Array(W * H);
  const holeOf = new Uint8Array(W * H).fill(255);
  // protection mask on 2 m grid
  const PW = W / 2, PH = H / 2;
  const prot = new Uint8Array(PW * PH);

  // ---------- A. paint hole features ----------
  for (let hi = 0; hi < holes.length; hi++) {
    const h = holes[hi];
    let bx0 = 1e9, bz0 = 1e9, bx1 = -1e9, bz1 = -1e9;
    const grow = (x, z, r) => { bx0 = Math.min(bx0, x - r); bz0 = Math.min(bz0, z - r); bx1 = Math.max(bx1, x + r); bz1 = Math.max(bz1, z + r); };
    for (const p of h.path) grow(p.x, p.z, 45);
    grow(h.green.x, h.green.z, h.green.R * h.green.elong * 1.4 + 20);
    for (const b of h.bunkers) grow(b.x, b.z, bunkerRadius(b) + 2);
    for (const t of h.teeBoxes) grow(t.x, t.z, t.halfL + t.halfW + 10);
    if (h.fairway && h.fairway.field) { const f = h.fairway.field.bounds; grow(f.x0, f.z0, 12); grow(f.x1, f.z1, 12); }
    const i0 = clamp(Math.floor(bx0 - inner.x0), 0, W - 1), i1 = clamp(Math.ceil(bx1 - inner.x0), 0, W - 1);
    const j0 = clamp(Math.floor(bz0 - inner.z0), 0, H - 1), j1 = clamp(Math.ceil(bz1 - inner.z0), 0, H - 1);
    const g = h.green;
    const yawA = Math.round((((Math.atan2(g.ux, -g.uz) / (Math.PI * 2)) % 1 + 1) % 1) * 255);
    const L = h.length;
    for (let j = j0; j <= j1; j++) {
      const z = inner.z0 + j + 0.5;
      for (let i = i0; i <= i1; i++) {
        const x = inner.x0 + i + 0.5;
        let best = 0, bestId = UNSET;
        const gsd = greenSDF(g, x, z);
        if (gsd <= 0) { best = PRIO[SID.GREEN]; bestId = SID.GREEN; }
        else if (gsd <= g.fringe) { best = PRIO[SID.FRINGE]; bestId = SID.FRINGE; }
        else if (gsd <= g.fringe + 3.2) { best = PRIO[SID.SEMI]; bestId = SID.SEMI; }
        for (let k = 0; k < h.bunkers.length; k++) {
          const b = h.bunkers[k];
          const dx = x - b.x, dz = z - b.z;
          const br = b.reach ? b.reach + 1 : 10;
          if (dx * dx + dz * dz > br * br) continue;
          if (bunkerEval(b, x, z) > 0) { best = 99; bestId = SID.BUNKER; }
        }
        let tmin = 1e9;
        for (let k = 0; k < h.teeBoxes.length; k++) tmin = Math.min(tmin, teeOutside(h.teeBoxes[k], x, z));
        if (tmin <= 0 && PRIO[SID.TEE] > best) { best = PRIO[SID.TEE]; bestId = SID.TEE; }
        else if (tmin <= 2.4 && PRIO[SID.SEMI] > best) { best = PRIO[SID.SEMI]; bestId = SID.SEMI; }
        let fsd = 1e9;
        if (best < PRIO[SID.FAIRWAY]) {
          fsd = fairwaySDF(h, x, z);
          if (fsd <= 0) { best = PRIO[SID.FAIRWAY]; bestId = SID.FAIRWAY; }
          else if (fsd <= 2.4 && PRIO[SID.SEMI] > best) { best = PRIO[SID.SEMI]; bestId = SID.SEMI; }
        }
        const idx = j * W + i;
        if (bestId !== UNSET) {
          const cur = cls[idx];
          const cp = cur === UNSET ? -1 : (cur === SID.BUNKER ? 99 : PRIO[cur]);
          if (best > cp) { cls[idx] = bestId; ang[idx] = yawA; holeOf[idx] = hi; }
        }
        // protection (2 m grid)
        if ((i & 1) === 0 && (j & 1) === 0) {
          let p = gsd < 14 || tmin < 9;
          if (!p) {
            if (fsd === 1e9) fsd = fairwaySDF(h, x, z);
            p = fsd < 9;
            if (!p) { projectPath(h.path, h.pathCum, x, z); p = POUT[0] > -14 && POUT[0] < L + 18 && Math.abs(POUT[1]) < 19; }
          }
          if (p) prot[(j >> 1) * PW + (i >> 1)] = 1;
        }
      }
    }
  }
  timings.paint = performance.now() - T0;
  progress(0.12);
  await yieldFrame();

  // ---------- B. distance from protected corridors (2 m chamfer) ----------
  const distProt = new Float32Array(PW * PH);
  {
    const INF = 1e9, a = 2, b = 2 * Math.SQRT2;
    for (let k = 0; k < distProt.length; k++) distProt[k] = prot[k] ? 0 : INF;
    for (let j = 0; j < PH; j++) for (let i = 0; i < PW; i++) {
      const k = j * PW + i; let v = distProt[k];
      if (i > 0) v = Math.min(v, distProt[k - 1] + a);
      if (j > 0) { v = Math.min(v, distProt[k - PW] + a); if (i > 0) v = Math.min(v, distProt[k - PW - 1] + b); if (i < PW - 1) v = Math.min(v, distProt[k - PW + 1] + b); }
      distProt[k] = v;
    }
    for (let j = PH - 1; j >= 0; j--) for (let i = PW - 1; i >= 0; i--) {
      const k = j * PW + i; let v = distProt[k];
      if (i < PW - 1) v = Math.min(v, distProt[k + 1] + a);
      if (j < PH - 1) { v = Math.min(v, distProt[k + PW] + a); if (i < PW - 1) v = Math.min(v, distProt[k + PW + 1] + b); if (i > 0) v = Math.min(v, distProt[k + PW - 1] + b); }
      distProt[k] = v;
    }
  }
  const distProtAt = (x, z) => {
    const i = clamp(((x - inner.x0) / 2) | 0, 0, PW - 1), j = clamp(((z - inner.z0) / 2) | 0, 0, PH - 1);
    return distProt[j * PW + i];
  };

  // ---------- B2. neighbouring holes' mown ground and roads (scenery: this course's own features win) ----------
  if (def.scenery) {
    const span = (b, fn) => {
      const i0 = Math.max(0, Math.floor(b.x0 - inner.x0)), i1 = Math.min(W - 1, Math.ceil(b.x1 - inner.x0));
      const j0 = Math.max(0, Math.floor(b.z0 - inner.z0)), j1 = Math.min(H - 1, Math.ceil(b.z1 - inner.z0));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (cls[j * W + i] === UNSET) fn(j * W + i, inner.x0 + i + 0.5, inner.z0 + j + 0.5);
    };
    for (const [hw, ...p] of def.scenery.roads) for (let k = 0; k + 3 < p.length; k += 2) {
      const ax = p[k], az = -p[k + 1], ex = p[k + 2] - ax, ez = -p[k + 3] - az, l2 = ex * ex + ez * ez || 1;
      span({ x0: Math.min(ax, ax + ex) - hw, x1: Math.max(ax, ax + ex) + hw, z0: Math.min(az, az + ez) - hw, z1: Math.max(az, az + ez) + hw }, (idx, x, z) => {
        const t = clamp(((x - ax) * ex + (z - az) * ez) / l2, 0, 1);
        if (Math.hypot(ax + ex * t - x, az + ez * t - z) <= hw) cls[idx] = SID.PATH;
      });
    }
    for (const p of def.scenery.mown) {
      const yaw = outlineYaw(p);
      span(outlineBounds([p]), (idx, x, z) => { if (insideOutline(p, x, z)) { cls[idx] = SID.FAIRWAY; ang[idx] = yaw; } });
    }
  }

  // ---------- C. base classification ----------
  for (let j = 0; j < H; j++) {
    const z = inner.z0 + j + 0.5;
    for (let i = 0; i < W; i++) {
      const idx = j * W + i;
      if (cls[idx] !== UNSET) continue;
      const x = inner.x0 + i + 0.5;
      cls[idx] = def.baseClass(x, z, distProt[(j >> 1) * PW + (i >> 1)]);
    }
  }
  timings.classify = performance.now() - T0;
  progress(0.22);
  await yieldFrame();

  // ---------- D. calm field (4 m, blurred) ----------
  const CW = W / 4, CH = H / 4;
  let calm = new Float32Array(CW * CH);
  for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) {
    let s = 0;
    for (let dj = 0; dj < 4; dj++) for (let di = 0; di < 4; di++) s += CALM[cls[(j * 4 + dj) * W + i * 4 + di]];
    calm[j * CW + i] = s / 16;
  }
  {
    const tmp = new Float32Array(CW * CH), R = 2;
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) {
        let s = 0, n = 0;
        for (let d = -R; d <= R; d++) { const ii = i + d; if (ii >= 0 && ii < CW) { s += calm[j * CW + ii]; n++; } }
        tmp[j * CW + i] = s / n;
      }
      for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) {
        let s = 0, n = 0;
        for (let d = -R; d <= R; d++) { const jj = j + d; if (jj >= 0 && jj < CH) { s += tmp[jj * CW + i]; n++; } }
        calm[j * CW + i] = s / n;
      }
    }
  }
  const calmAt = (x, z) => {
    let fx = (x - inner.x0) / 4 - 0.5, fz = (z - inner.z0) / 4 - 0.5;
    if (fx < 0) fx = 0; if (fz < 0) fz = 0; if (fx > CW - 1.001) fx = CW - 1.001; if (fz > CH - 1.001) fz = CH - 1.001;
    const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, k = j * CW + i;
    const a = calm[k] + (calm[k + 1] - calm[k]) * tx, b = calm[k + CW] + (calm[k + CW + 1] - calm[k + CW]) * tx;
    return a + (b - a) * tz;
  };

  // ---------- E. feature buckets ----------
  const FB = 16;
  const FW = Math.ceil(W / FB), FH = Math.ceil(H / FB);
  const fbuckets = new Array(FW * FH).fill(null);
  const feats = [];
  const cutFeats = [];
  for (const h of holes) if (h.cut) cutFeats.push({ type: 3, f: h.cut, h });
  // launch corridors: in front of every tee the ground may rise at most ~8% for the first 35 m (then the limit
  // relaxes quickly), so a full drive never hits a bank. Same aim as world.holes[i].teeYaws.
  const launchFeats = [];
  const launchDirs = [];
  if (def.launchCorridors !== false) for (const h of holes) {
    if (!h.tees || !h.teePaths) continue;
    for (const set of Object.keys(h.tees)) {
      const t = h.tees[set], tp = h.teePaths[set];
      if (!t || !tp) continue;
      let tgt = tp[1];
      if (h.landing) {
        let len = 0; for (let i = 0; i < tp.length - 1; i++) len += Math.hypot(tp[i + 1].x - tp[i].x, tp[i + 1].z - tp[i].z);
        const dl = Math.hypot(h.landing.x - t.x, h.landing.z - t.z);
        if (dl > 80 && dl < len - 60) tgt = h.landing;
      }
      let ux = tgt.x - t.x, uz = tgt.z - t.z; const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
      const box = h.teeBoxes.find((b) => b.sets.includes(set)) || h.teeBoxes[0];
      launchDirs.push({ t, ux, uz, box });
    }
  }
  // a tee box standing in another tee's launch line (forward tees stacked up a slope) is lowered to the line
  for (let pass = 0; pass < 3; pass++) for (const L of launchDirs) {
    const y0 = teeHeight(L.box, L.t.x, L.t.z);
    for (const hh of holes) for (const b of hh.teeBoxes) {
      if (b === L.box) continue;
      const dx = b.x - L.t.x, dz = b.z - L.t.z;
      const sl = dx * L.ux + dz * L.uz, lat = Math.abs(-dx * L.uz + dz * L.ux);
      const reach = Math.max(b.halfL, b.halfW);
      if (sl + reach < 1 || sl - reach > 45 || lat - reach > 6 + 0.25 * sl) continue;
      const near = Math.max(1, sl - reach);
      const lim = y0 + 0.08 * near + (near > 35 ? (near - 35) * (near - 35) * 0.02 : 0);
      const top = b.h0 + Math.abs(b.slope) * b.halfL;
      if (top > lim) b.h0 -= top - lim;
    }
  }
  if (def.launchCorridors !== false) for (const h of holes) {
    if (!h.tees || !h.teePaths) continue;
    for (const set of Object.keys(h.tees)) {
      const t = h.tees[set], tp = h.teePaths[set];
      if (!t || !tp) continue;
      let tgt = tp[1];
      if (h.landing) {
        let len = 0; for (let i = 0; i < tp.length - 1; i++) len += Math.hypot(tp[i + 1].x - tp[i].x, tp[i + 1].z - tp[i].z);
        const dl = Math.hypot(h.landing.x - t.x, h.landing.z - t.z);
        if (dl > 80 && dl < len - 60) tgt = h.landing;
      }
      let ux = tgt.x - t.x, uz = tgt.z - t.z; const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
      const box = h.teeBoxes.find((b) => b.sets.includes(set)) || h.teeBoxes[0];
      launchFeats.push({ type: 4, f: { x: t.x, z: t.z, ux, uz, y0: teeHeight(box, t.x, t.z) }, h });
    }
  }
  const pointOnPath = (h, t) => {
    const a = h.path, cum = h.pathCum;
    for (let i = 0; i < a.length - 1; i++) if (t <= cum[i + 1] || i === a.length - 2) {
      const k = clamp((t - cum[i]) / (cum[i + 1] - cum[i]), 0, 1);
      return { x: a[i].x + (a[i + 1].x - a[i].x) * k, z: a[i].z + (a[i + 1].z - a[i].z) * k };
    }
    return a[0];
  };
  // crest caps (per-hole tweak): dune shoulders beside the line of play held to a height above the tee-green line
  for (const h of holes) if (h.crestCap) {
    const c = h.crestCap, hT = h.teeBoxes[0].h0, hG = h.green.h0;
    launchFeats.push({ type: 5, f: { ...c, hT, hG, L: h.length }, h, cap: true });
  }
  for (const ft of launchFeats) if (ft.cap) {
    const f = ft.f, r = f.halfW + 14;
    for (let t = f.t0 - 10; t <= f.t1 + 10; t += 8) {
      const pp = pointOnPath(ft.h, t);
      const i0 = clamp(Math.floor((pp.x - r - inner.x0) / FB), 0, FW - 1), i1 = clamp(Math.floor((pp.x + r - inner.x0) / FB), 0, FW - 1);
      const j0 = clamp(Math.floor((pp.z - r - inner.z0) / FB), 0, FH - 1), j1 = clamp(Math.floor((pp.z + r - inner.z0) / FB), 0, FH - 1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * FW + i; const Lb = fbuckets[k] || (fbuckets[k] = []);
        if (Lb[Lb.length - 1] !== ft) Lb.push(ft);
      }
    }
  }
  for (const ft of launchFeats) if (!ft.cap) {
    const f = ft.f;
    for (let d = 0; d <= 60; d += 8) {
      const px = f.x + f.ux * d, pz = f.z + f.uz * d, r = 6 + 0.25 * d + 14;
      const i0 = clamp(Math.floor((px - r - inner.x0) / FB), 0, FW - 1), i1 = clamp(Math.floor((px + r - inner.x0) / FB), 0, FW - 1);
      const j0 = clamp(Math.floor((pz - r - inner.z0) / FB), 0, FH - 1), j1 = clamp(Math.floor((pz + r - inner.z0) / FB), 0, FH - 1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * FW + i; const L = fbuckets[k] || (fbuckets[k] = []);
        if (L[L.length - 1] !== ft) L.push(ft);
      }
    }
  }
  for (const h of holes) for (const t of h.teeBoxes) feats.push({ type: 0, f: t, r: Math.hypot(t.halfL, t.halfW) + t.bevel + 0.5, x: t.x, z: t.z });
  for (const h of holes) { const g = h.green; feats.push({ type: 1, f: g, r: g.R * g.elong * 1.4 + g.fringe + g.blendOut + 1, x: g.x, z: g.z }); }
  for (const h of holes) for (const b of h.bunkers) feats.push({ type: 2, f: b, r: bunkerRadius(b) + 0.5, x: b.x, z: b.z });
  for (const ft of cutFeats) {
    const r = ft.f.halfW + ft.f.fall;
    for (let t = 0; t <= ft.h.length; t += 8) {
      const a = ft.h.path, pp = (() => { for (let i = 0; i < a.length - 1; i++) if (t <= ft.h.pathCum[i + 1] || i === a.length - 2) { const k = (t - ft.h.pathCum[i]) / (ft.h.pathCum[i + 1] - ft.h.pathCum[i]); return { x: a[i].x + (a[i + 1].x - a[i].x) * k, z: a[i].z + (a[i + 1].z - a[i].z) * k }; } })();
      const i0 = clamp(Math.floor((pp.x - r - inner.x0) / FB), 0, FW - 1), i1 = clamp(Math.floor((pp.x + r - inner.x0) / FB), 0, FW - 1);
      const j0 = clamp(Math.floor((pp.z - r - inner.z0) / FB), 0, FH - 1), j1 = clamp(Math.floor((pp.z + r - inner.z0) / FB), 0, FH - 1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * FW + i; const L = fbuckets[k] || (fbuckets[k] = []);
        if (L[L.length - 1] !== ft) L.push(ft);
      }
    }
  }
  for (const ft of feats) {
    const i0 = clamp(Math.floor((ft.x - ft.r - inner.x0) / FB), 0, FW - 1), i1 = clamp(Math.floor((ft.x + ft.r - inner.x0) / FB), 0, FW - 1);
    const j0 = clamp(Math.floor((ft.z - ft.r - inner.z0) / FB), 0, FH - 1), j1 = clamp(Math.floor((ft.z + ft.r - inner.z0) / FB), 0, FH - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * FW + i; (fbuckets[k] || (fbuckets[k] = [])).push(ft);
    }
  }

  // ---------- F. the height function ----------
  const baseHeight = def.baseHeight, wildAmp = def.wildAmp || (() => 1);
  const rumpleScale = def.rumpleScale ?? 1, hollows = def.hollows ?? 1;
  function heightF(x, z) {
    let h = baseHeight(x, z);
    const inside = x >= inner.x0 && x < inner.x1 && z >= inner.z0 && z < inner.z1;
    const c = inside ? calmAt(x, z) : 0;
    const nA = perlin2(x / 29, z / 29) * 0.65 + perlin2(x / 13.7 + 5.2, z / 13.7 - 1.3) * 0.35;
    const nB = perlin2(x / 5.3 + 3.1, z / 5.3 + 7.7);
    const nC = perlin2(x / 11.3 - 2.9, z / 11.3 + 6.1);
    // links humps: moderate on mown ground (fairway slopes stay under ~8%), bolder in the rough
    const mown = 0.5 * nA + 0.07 * nB + 0.1 * nC;
    const wa = wildAmp(x, z);
    let wild = 0.8 * nA + 0.24 * nB + 0.22 * nC;
    if (wa > 1.01) {
      // marram dune ridges: sharp crests (ridged noise cubed), long backs, 3-8 m high
      const rg = 1 - Math.abs(perlin2(x / 34 + 1.7, z / 27 - 4.2));
      const rg2 = 1 - Math.abs(perlin2(x / 19 - 6.3, z / 23 + 2.2));
      wild = wild * (1 + (wa - 1) * 0.7) + (wa - 1) * (1.25 * (rg * rg * rg - 0.3) + 0.45 * (rg2 * rg2 - 0.45));
    }
    const hv = perlin2(x / 61 + 11.3, z / 61 - 3.7);
    const hol = hollows && -1.25 * hollows * smoothstep(0.3, 0.72, hv);
    h += (wild + (mown - wild) * c + hol * (1 - 0.35 * c)) * rumpleScale;
    if (!inside) return h;
    const list = fbuckets[(((z - inner.z0) / FB) | 0) * FW + (((x - inner.x0) / FB) | 0)];
    if (list) {
      for (let k = 0; k < list.length; k++) {
        const ft = list[k];
        if (ft.type === 3) {
          projectPath(ft.h.path, ft.h.pathCum, x, z);
          const ti = Math.round(POUT[0]);
          if (ti >= 0 && ti < ft.f.depth.length) {
            const d = ft.f.depth[ti];
            if (d > 0) h -= d * (1 - smoothstep(ft.f.halfW, ft.f.halfW + ft.f.fall, Math.abs(POUT[1])));
          }
        } else if (ft.type === 5) {
          const f = ft.f;
          projectPath(ft.h.path, ft.h.pathCum, x, z);
          const t = POUT[0], l = Math.abs(POUT[1]);
          if (t > f.t0 - 15 && t < f.t1 + 15 && l < f.halfW + 12) {
            const lim = f.hT + (f.hG - f.hT) * clamp(t / f.L, 0, 1) + f.above;
            if (h > lim) h -= (h - lim) * smoothstep(f.t0 - 15, f.t0, t) * (1 - smoothstep(f.t1, f.t1 + 15, t)) * (1 - smoothstep(f.halfW, f.halfW + 12, l));
          }
        } else if (ft.type === 4) {
          const f = ft.f;
          const dx = x - f.x, dz = z - f.z;
          const sl = dx * f.ux + dz * f.uz;
          if (sl > 0.5 && sl < 62) {
            const lat = Math.abs(-dx * f.uz + dz * f.ux);
            const hw = 6 + 0.25 * sl;
            if (lat < hw + 12) {
              const e = sl - 35;
              const lim = f.y0 + 0.08 * sl + (e > 0 ? e * e * 0.02 : 0);
              if (h > lim) h -= (h - lim) * (1 - smoothstep(hw, hw + 12, lat)) * smoothstep(0.5, 3, sl);
            }
          }
        } else if (ft.type === 0) {
          const t = ft.f;
          const d = teeOutside(t, x, z);
          if (d < t.bevel) { const w = 1 - smoothstep(0, t.bevel, d); h += (teeHeight(t, x, z) - h) * w; }
        } else if (ft.type === 1) {
          const g = ft.f;
          const dx = x - g.x, dz = z - g.z;
          if (dx * dx + dz * dz > ft.r * ft.r) continue;
          const sd = greenSDF(g, x, z);
          if (sd < g.fringe + g.blendOut) {
            const w = 1 - smoothstep(g.fringe + 0.6, g.fringe + g.blendOut, sd);
            h += (greenSurfaceHeight(g, x, z) - h) * w;
          }
        } else {
          const b = ft.f;
          const dx = x - b.x, dz = z - b.z;
          if (dx * dx + dz * dz > ft.r * ft.r) continue;
          bunkerEval(b, x, z);
          h += BOUT[1] - BOUT[0];
        }
      }
    }
    return h;
  }

  // ---------- G. coarse grid ----------
  const cs = steps.coarse;
  const cnx = Math.round((inner.x1 - inner.x0) / cs) + 1, cnz = Math.round((inner.z1 - inner.z0) / cs) + 1;
  const pnx = cnx + 2;
  const cpad = new Float32Array((cnx + 2) * (cnz + 2));
  for (let j = 0; j < cnz + 2; j++) {
    const z = inner.z0 + (j - 1) * cs;
    for (let i = 0; i < pnx; i++) cpad[j * pnx + i] = heightF(inner.x0 + (i - 1) * cs, z);
    if ((j & 63) === 0) { progress(0.22 + 0.4 * j / (cnz + 2)); if ((j & 255) === 0) await yieldFrame(); }
  }
  const hC = new Float32Array(cnx * cnz);
  for (let j = 0; j < cnz; j++) for (let i = 0; i < cnx; i++) hC[j * cnx + i] = cpad[(j + 1) * pnx + i + 1];
  timings.coarse = performance.now() - T0;
  progress(0.62);
  await yieldFrame();

  // ---------- H. fine patches ----------
  const patches = [];
  const snap = (v, s, up) => (up ? Math.ceil(v / s) * s : Math.floor(v / s) * s);
  const margin = 2 * cs + 1.5;
  function addPatch(x0, z0, x1, z1, step, kind, hole) {
    x0 = snap(x0, step, false); z0 = snap(z0, step, false); x1 = snap(x1, step, true); z1 = snap(z1, step, true);
    x0 = Math.max(x0, inner.x0 + cs); z0 = Math.max(z0, inner.z0 + cs); x1 = Math.min(x1, inner.x1 - cs); z1 = Math.min(z1, inner.z1 - cs);
    if (x1 - x0 < step * 2 || z1 - z0 < step * 2) return;
    patches.push({ x0, z0, x1, z1, step, kind, hole, nx: Math.round((x1 - x0) / step) + 1, nz: Math.round((z1 - z0) / step) + 1 });
  }
  for (let hi = 0; hi < holes.length; hi++) {
    const h = holes[hi], g = h.green;
    // green bbox by sampling the sdf on a ring
    let gx0 = g.x, gx1 = g.x, gz0 = g.z, gz1 = g.z;
    for (let a = 0; a < 64; a++) {
      const dx = Math.cos(a / 64 * 6.283), dz = Math.sin(a / 64 * 6.283);
      let r = 0; while (r < 80 && greenSDF(g, g.x + dx * r, g.z + dz * r) < g.fringe + 3.5) r += 0.5;
      gx0 = Math.min(gx0, g.x + dx * r); gx1 = Math.max(gx1, g.x + dx * r); gz0 = Math.min(gz0, g.z + dz * r); gz1 = Math.max(gz1, g.z + dz * r);
    }
    gx0 -= margin; gz0 -= margin; gx1 += margin; gz1 += margin;
    const loose = [];
    for (const b of h.bunkers) {
      const r = bunkerRadius(b) + margin;
      const bx0 = b.x - r, bx1 = b.x + r, bz0 = b.z - r, bz1 = b.z + r;
      // merge greenside bunkers into the green patch
      if (bx1 > gx0 - 6 && bx0 < gx1 + 6 && bz1 > gz0 - 6 && bz0 < gz1 + 6) {
        gx0 = Math.min(gx0, bx0); gx1 = Math.max(gx1, bx1); gz0 = Math.min(gz0, bz0); gz1 = Math.max(gz1, bz1);
      } else loose.push([bx0, bz0, bx1, bz1]);
    }
    addPatch(gx0, gz0, gx1, gz1, steps.green, 'green', hi);
    for (const r of loose) addPatch(r[0], r[1], r[2], r[3], steps.bunker, 'bunker', hi);
    for (const t of h.teeBoxes) {
      const r = Math.hypot(t.halfL, t.halfW) + t.bevel + margin;
      addPatch(t.x - r, t.z - r, t.x + r, t.z + r, steps.tee, 'tee', hi);
    }
  }
  let pi = 0;
  for (const p of patches) {
    const nx = p.nx, nz = p.nz, ppx = nx + 2;
    const pad = new Float32Array((nx + 2) * (nz + 2));
    for (let j = 0; j < nz + 2; j++) {
      const z = p.z0 + (j - 1) * p.step;
      for (let i = 0; i < ppx; i++) pad[j * ppx + i] = heightF(p.x0 + (i - 1) * p.step, z);
    }
    const hh = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) hh[j * nx + i] = pad[(j + 1) * ppx + i + 1];
    p.h = hh; p.pad = pad;
    if ((++pi & 7) === 0) { progress(0.62 + 0.2 * pi / patches.length); await yieldFrame(); }
  }
  timings.patches = performance.now() - T0;

  // patch lookup buckets (8 m, up to 6 per cell)
  const PB = 8, PBW = Math.ceil(W / PB), PBH = Math.ceil(H / PB), PBK = 6;
  const pbuck = new Int16Array(PBW * PBH * PBK).fill(-1);
  // priority: green & bunker patches before tees
  const order = patches.map((p, i) => i).sort((a, b) => (patches[a].kind === 'tee') - (patches[b].kind === 'tee'));
  for (const id of order) {
    const p = patches[id];
    const i0 = clamp(Math.floor((p.x0 - inner.x0) / PB), 0, PBW - 1), i1 = clamp(Math.floor((p.x1 - inner.x0) / PB), 0, PBW - 1);
    const j0 = clamp(Math.floor((p.z0 - inner.z0) / PB), 0, PBH - 1), j1 = clamp(Math.floor((p.z1 - inner.z0) / PB), 0, PBH - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const base = (j * PBW + i) * PBK;
      for (let k = 0; k < PBK; k++) if (pbuck[base + k] < 0) { pbuck[base + k] = id; break; }
    }
  }

  // ---------- queries ----------
  function interpGrid(arr, nx, x0, z0, step, nzMax, x, z) {
    let fx = (x - x0) / step, fz = (z - z0) / step;
    if (fx < 0) fx = 0; if (fz < 0) fz = 0;
    if (fx > nx - 1.0001) fx = nx - 1.0001; if (fz > nzMax - 1.0001) fz = nzMax - 1.0001;
    const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j;
    const k = j * nx + i;
    const a = arr[k], b = arr[k + 1], c = arr[k + nx], d = arr[k + nx + 1];
    if (tz >= tx) return a + (d - c) * tx + (c - a) * tz;
    return a + (b - a) * tx + (d - b) * tz;
  }
  let outerGrid = null; // set by mesh builder (24 m far terrain)
  function heightAt(x, z) {
    if (x >= inner.x0 && x <= inner.x1 && z >= inner.z0 && z <= inner.z1) {
      const bi = clamp(((x - inner.x0) / PB) | 0, 0, PBW - 1), bj = clamp(((z - inner.z0) / PB) | 0, 0, PBH - 1);
      const base = (bj * PBW + bi) * PBK;
      for (let k = 0; k < PBK; k++) {
        const id = pbuck[base + k];
        if (id < 0) break;
        const p = patches[id];
        if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) return interpGrid(p.h, p.nx, p.x0, p.z0, p.step, p.nz, x, z);
      }
      return interpGrid(hC, cnx, inner.x0, inner.z0, cs, cnz, x, z);
    }
    if (outerGrid) return interpGrid(outerGrid.h, outerGrid.nx, outerGrid.x0, outerGrid.z0, outerGrid.step, outerGrid.nz, x, z);
    return heightF(x, z);
  }
  function patchAt(x, z) {
    if (!(x >= inner.x0 && x <= inner.x1 && z >= inner.z0 && z <= inner.z1)) return null;
    const bi = clamp(((x - inner.x0) / PB) | 0, 0, PBW - 1), bj = clamp(((z - inner.z0) / PB) | 0, 0, PBH - 1);
    const base = (bj * PBW + bi) * PBK;
    for (let k = 0; k < PBK; k++) {
      const id = pbuck[base + k]; if (id < 0) break;
      const p = patches[id]; if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) return p;
    }
    return null;
  }
  function normalAt(x, z, out) {
    const p = patchAt(x, z);
    const e = p ? Math.max(0.25, p.step * 0.5) : cs * 0.5;
    const hx = heightAt(x + e, z) - heightAt(x - e, z);
    const hz = heightAt(x, z + e) - heightAt(x, z - e);
    let nx = -hx, ny = 2 * e, nz = -hz;
    const l = Math.hypot(nx, ny, nz);
    nx /= l; ny /= l; nz /= l;
    if (out) { out.x = nx; out.y = ny; out.z = nz; return out; }
    return { x: nx, y: ny, z: nz };
  }
  function sidAt(x, z) {
    const i = Math.floor(x - inner.x0), j = Math.floor(z - inner.z0);
    if (i < 0 || j < 0 || i >= W || j >= H) return def.coastSD && def.coastSD(x, z) < 0 ? SID.WATER : SID.OOB;
    return cls[j * W + i];
  }
  function surfaceAt(x, z) { return SID_SURF[sidAt(x, z)]; }

  timings.total = performance.now() - T0;
  return {
    def, steps, inner, W, H, cls, ang, holeOf, distProt, distProtAt, PW, PH, calmAt,
    heightF, hC, cpad, cnx, cnz, cs, patches,
    heightAt, normalAt, surfaceAt, sidAt, patchAt,
    setOuterGrid(g) { outerGrid = g; },
    timings,
  };
}
