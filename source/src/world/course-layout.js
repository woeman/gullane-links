// Turns course data (tee/green end points + scorecard) into concrete hole geometry:
// tee boxes per tee set, path, fairway width profile, green shape/contours, pot bunkers, pin.
import { mulberry32, noise1, clamp, perlin2 } from './noise.js';
import { makeOutlineField, outlineBounds } from './shape-sdf.js';
import { greenSDF, greenSurfaceHeight, teeOutside, bunkerRadius, projectPath, POUT } from './features.js';

const YD = 0.9144;
const DEG = Math.PI / 180;

function pathCum(path) {
  const c = [0];
  for (let i = 1; i < path.length; i++) c.push(c[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z));
  return c;
}
export function pointAlong(path, cum, t) {
  t = clamp(t, 0, cum[cum.length - 1]);
  for (let i = 0; i < path.length - 1; i++) {
    if (t <= cum[i + 1] || i === path.length - 2) {
      const k = (t - cum[i]) / (cum[i + 1] - cum[i] || 1);
      const a = path[i], b = path[i + 1];
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, ux: (b.x - a.x) / (cum[i + 1] - cum[i]), uz: (b.z - a.z) / (cum[i + 1] - cum[i]) };
    }
  }
}
function segDist(px, pz, a, b) {
  const ex = b.x - a.x, ez = b.z - a.z;
  let t = ((px - a.x) * ex + (pz - a.z) * ez) / (ex * ex + ez * ez);
  t = clamp(t, 0, 1);
  return Math.hypot(a.x + ex * t - px, a.z + ez * t - pz);
}

// Generic hole builder. spec: { number, name, par, si, yards{set}, teeOsm{x,z}, green{x,z} }
// ctx: { baseHeight(x,z), teeSets:[...], others: [{tee,green}] for conflict checks, coastSD(x,z) }
export function layoutHoles(specs, ctx) {
  const holes = specs.map((s) => ({ ...s }));
  const sets = ctx.teeSets;
  // ---- pass 1: tees + path ----
  for (const h of holes) {
    const rng = mulberry32(1000 + h.number * 77);
    h.rng = rng;
    if (h.shapes) { mappedTeesAndPath(h, sets); continue; }
    const G = h.greenPt, T = h.teeOsm;
    const L = Math.hypot(T.x - G.x, T.z - G.z);
    const ux = (T.x - G.x) / L, uz = (T.z - G.z) / L; // green -> tee
    const maxLs = Math.max(...sets.map((s) => h.yards[s] * YD));
    let ext = { ux, uz };
    if (maxLs > L + 1 && !h.noBend) {
      const extLen = maxLs - L;
      const cands = [0, 10, -10, 18, -18, 26, -26, 35, -35, 45, -45, 55, -55];
      let bestScore = -1e9;
      for (const a of cands) {
        const c = Math.cos(a * DEG), s = Math.sin(a * DEG);
        const ex = ux * c - uz * s, ez = ux * s + uz * c;
        let minClear = 1e9;
        for (let k = 0.25; k <= 1.001; k += 0.25) {
          const px = T.x + ex * extLen * k, pz = T.z + ez * extLen * k;
          for (const o of holes) {
            if (o === h) continue;
            minClear = Math.min(minClear,
              Math.hypot(px - o.greenPt.x, pz - o.greenPt.z) - 40,
              Math.hypot(px - o.teeOsm.x, pz - o.teeOsm.z) - 18,
              segDist(px, pz, o.teeOsm, o.greenPt) - 26);
          }
          if (ctx.coastSD) minClear = Math.min(minClear, ctx.coastSD(px, pz) - 60);
        }
        const score = Math.min(minClear, 0) * 10 - Math.abs(a) * 0.05;
        if (score > bestScore + 1e-6) { bestScore = score; ext = { ux: ex, uz: ez, a }; }
        if (minClear >= 0) break;
      }
    }
    h.bent = !!ext.a;
    h.tees = {};
    for (const s of sets) {
      const Ls = h.yards[s] * YD;
      if (Ls <= L || !h.bent) {
        const d = Ls <= L || !h.bent ? Ls : L;
        h.tees[s] = { x: G.x + ux * d, z: G.z + uz * d };
      } else {
        h.tees[s] = { x: T.x + ext.ux * (Ls - L), z: T.z + ext.uz * (Ls - L) };
      }
      h.tees[s].dist = Ls;
    }
    const backSet = sets.reduce((a, b) => (h.yards[a] >= h.yards[b] ? a : b));
    h.backSet = backSet;
    const B = h.tees[backSet];
    h.path = h.bent && h.yards[backSet] * YD > L + 0.5 ? [{ x: B.x, z: B.z }, { x: T.x, z: T.z }, { x: G.x, z: G.z }] : [{ x: B.x, z: B.z }, { x: G.x, z: G.z }];
    h.pathCum = pathCum(h.path);
    h.length = h.pathCum[h.pathCum.length - 1];
    // tee path for each set (for length checks / caddie)
    h.teePaths = {};
    for (const s of sets) {
      const t = h.tees[s];
      h.teePaths[s] = h.bent && t.dist > L + 0.5 ? [{ x: t.x, z: t.z }, { x: T.x, z: T.z }, { x: G.x, z: G.z }] : [{ x: t.x, z: t.z }, { x: G.x, z: G.z }];
      t.tAlong = h.length - t.dist; // distance from back tee along the main path
    }
  }
  // ---- pass 2: tee boxes, green, fairway ----
  for (const h of holes) {
    if (h.shapes) { mappedFeatures(h, ctx); continue; }
    const rng = h.rng;
    const G = h.greenPt;
    // tee boxes: group sets that are close
    const list = sets.map((s) => ({ s, t: h.tees[s].tAlong })).sort((a, b) => a.t - b.t);
    const groups = [];
    for (const it of list) {
      const g = groups[groups.length - 1];
      if (g && it.t - g.t1 < 13) { g.t1 = it.t; g.sets.push(it.s); } else groups.push({ t0: it.t, t1: it.t, sets: [it.s] });
    }
    const par3 = h.par === 3;
    h.teeBoxes = groups.map((g) => {
      const tm = (g.t0 + g.t1) / 2;
      const p = pointAlong(h.path, h.pathCum, tm);
      const halfL = (g.t1 - g.t0) / 2 + (par3 ? 6 : 5);
      const halfW = par3 ? 5 : 4;
      const back = pointAlong(h.path, h.pathCum, tm - halfL), front = pointAlong(h.path, h.pathCum, tm + halfL);
      const hb = ctx.baseHeight(back.x, back.z), hf = ctx.baseHeight(front.x, front.z), hm = ctx.baseHeight(p.x, p.z);
      const slope = clamp((hf - hb) / (2 * halfL), -0.015, 0.015);
      return { x: p.x, z: p.z, ux: p.ux, uz: p.uz, halfL, halfW, h0: Math.max(hm, (hb + hf) / 2) + 0.45, slope, bevel: 3.2, sets: g.sets };
    });
    // green
    const last = h.path[h.path.length - 2];
    const gl = Math.hypot(G.x - last.x, G.z - last.z);
    const gux = (G.x - last.x) / gl, guz = (G.z - last.z) / gl;
    const R = (h.greenR || (par3 ? 12.5 + rng() * 2 : 13 + rng() * 3));
    const g = {
      x: G.x, z: G.z, ux: gux, uz: guz, R, elong: 1.1 + rng() * 0.18,
      h1: rng() * 0.07, p1: rng() * 6.283, h2: 0.05 + rng() * 0.08, p2: rng() * 6.283, h3: rng() * 0.05, p3: rng() * 6.283,
      fringe: 1.7, blendOut: 10, bumps: [],
    };
    if (h.greenOverride) Object.assign(g, h.greenOverride);
    // plane fit of base terrain
    let mean = 0; const samp = [];
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * Math.PI * 2, dx = Math.cos(a) * 14, dz = Math.sin(a) * 14;
      const hh = ctx.baseHeight(G.x + dx, G.z + dz); samp.push([dx, dz, hh]); mean += hh / 12;
    }
    let sx = 0, sz = 0, sxx = 0, szz = 0;
    for (const [dx, dz, hh] of samp) { sx += (hh - mean) * dx; sz += (hh - mean) * dz; sxx += dx * dx; szz += dz * dz; }
    let gx = sx / sxx, gz = sz / szz;
    const gm = Math.hypot(gx, gz), maxG = g.maxSlope ?? 0.021;
    if (gm > maxG) { gx *= maxG / gm; gz *= maxG / gm; }
    g.h0 = Math.max(mean, ctx.baseHeight(G.x, G.z)) + (g.raise ?? 0.25);
    g.gx = gx; g.gz = gz;
    if (!h.greenOverride || !h.greenOverride.bumps) {
      const nb = 2 + Math.floor(rng() * 2);
      for (let k = 0; k < nb; k++) {
        const a = rng() * 6.283, r = rng() * R * 0.6, s = 5 + rng() * 3.5;
        g.bumps.push({ x: G.x + Math.cos(a) * r, z: G.z + Math.sin(a) * r, a: (rng() < 0.5 ? -1 : 1) * (0.1 + rng() * 0.12), s2: 2 * s * s });
      }
    }
    h.green = g;
    // fairway
    const Lb = h.length;
    if (h.waistFrac) h.waist = { t: h.waistFrac * Lb, amt: h.waistAmt || 8 };
    if (h.gapFrac) h.gap = [h.gapFrac[0] * Lb, h.gapFrac[1] * Lb];
    const fwd = Math.min(...sets.map((s) => h.tees[s].tAlong));
    const white = h.tees[sets.includes('white') ? 'white' : sets[0]];
    if (!par3) {
      const dLand = h.par === 5 ? 225 : Math.min(212, h.yards[sets.includes('white') ? 'white' : sets[0]] * YD - 115);
      const tl = white.tAlong + dLand;
      h.tLand = tl;
      const tStart = clamp(Math.max(fwd + 30, Math.min(0.25 * Lb, 115)), 40, Lb - 160);
      const n = Math.ceil(Lb) + 2;
      const hwL = new Float32Array(n), hwR = new Float32Array(n);
      const gapT = h.gap ? h.gap : null;
      for (let t = 0; t < n; t++) {
        let w;
        if (t < tl) w = 15.5 + (19 - 15.5) * clamp((t - tStart) / Math.max(1, tl - tStart), 0, 1);
        else w = 19 + (12.5 - 19) * clamp((t - tl) / Math.max(1, Lb - 30 - tl), 0, 1);
        if (h.par === 5) { const t2 = Lb - 120; w += 3 * Math.exp(-((t - t2) * (t - t2)) / 1800); }
        if (h.waist) { const dw = t - h.waist.t; w -= h.waist.amt * Math.exp(-(dw * dw) / (2 * 14 * 14)); }
        // centre line sways and each edge wanders independently (links fairways are irregular)
        const off = 6.5 * noise1(t / 120, h.number + 77) * clamp((t - tStart) / 60, 0, 1) * clamp((Lb - 25 - t) / 60, 0, 1);
        let wl = w + off + 4.2 * noise1(t / 62, h.number) + 1.5 * noise1(t / 19, h.number + 5);
        let wr = w - off + 4.2 * noise1(t / 62, h.number + 40) + 1.5 * noise1(t / 19, h.number + 45);
        if (t < tStart || t > Lb) { wl = 0; wr = 0; }
        if (gapT && t > gapT[0] && t < gapT[1]) { wl = 0; wr = 0; }
        // rounded ends at the fairway start and around gaps
        let k = clamp((t - tStart) / 16, 0, 1);
        if (gapT) { if (t <= gapT[0]) k = Math.min(k, clamp((gapT[0] - t) / 12, 0, 1)); else if (t >= gapT[1]) k = Math.min(k, clamp((t - gapT[1]) / 12, 0, 1)); }
        const cap = Math.sqrt(1 - (1 - k) * (1 - k));
        hwL[t] = Math.max(0, wl) * cap; hwR[t] = Math.max(0, wr) * cap;
      }
      h.fairway = { tStart, tEnd: Lb, hwL, hwR };
      const lp = pointAlong(h.path, h.pathCum, tl);
      h.landing = { x: lp.x, z: lp.z };
    } else {
      // short apron in front of par-3 greens
      const n = Math.ceil(Lb) + 2;
      const hwL = new Float32Array(n), hwR = new Float32Array(n);
      const tStart = Lb - R * g.elong - 26;
      for (let t = 0; t < n; t++) {
        if (t < tStart || t > Lb) continue;
        const k = clamp((t - tStart) / 20, 0, 1);
        hwL[t] = (7 + 4 * k) + 1.5 * noise1(t / 20, h.number);
        hwR[t] = (7 + 4 * k) + 1.5 * noise1(t / 20, h.number + 9);
      }
      h.fairway = { tStart, tEnd: Lb, hwL, hwR };
      h.landing = null;
    }
  }
  // ---- pass 2b: open up the view from a hilltop tee (gently lower the crest in front of it) ----
  for (const h of holes) {
    if (!h.openView) continue;
    const box = h.teeBoxes[0];
    if (h.teeRaise) { box.h0 += h.teeRaise; box.bevel = 5.5; }
    const tm = Math.max(0, ((box.x - h.path[0].x) * box.ux + (box.z - h.path[0].z) * box.uz));
    const eye = box.h0 + 1.7;
    const gH = h.green.h0 + 0.6;
    const n = Math.ceil(h.length) + 2;
    const dep = new Float32Array(n);
    for (let t = 0; t < n; t++) {
      if (t < tm + 22 || t > h.length - 28) continue;
      const p = pointAlong(h.path, h.pathCum, t);
      const sight = eye + (gH - eye) * (t - tm) / (h.length - tm);
      dep[t] = clamp(ctx.baseHeight(p.x, p.z) + 1.4 - sight, 0, 7.5);
    }
    // smooth
    for (let pass = 0; pass < 3; pass++) {
      const c = dep.slice();
      for (let t = 0; t < n; t++) { let a = 0, k = 0; for (let d = -14; d <= 14; d++) { const q = t + d; if (q >= 0 && q < n) { a += c[q]; k++; } } dep[t] = Math.max(c[t] * 0.0, a / k); }
    }
    h.cut = { depth: dep, halfW: 30, fall: 50 };
  }
  // ---- pass 3: bunkers ----
  for (const h of holes) if (!h.shapes) placeBunkers(h, holes, ctx);
  // ---- pass 4: pins ----
  for (const h of holes) choosePin(h);
  return holes;
}

// ---- holes with mapped outlines (courses/gullane-shapes.js) ----
const toWorld = (p) => { const o = new Array(p.length); for (let i = 0; i < p.length; i += 2) { o[i] = p[i]; o[i + 1] = -p[i + 1]; } return o; };

// tee markers and line of play: tee -> middle of the fairway at each landing area -> green
function mappedTeesAndPath(h, sets) {
  const S = h.shapes, V = (p) => ({ x: p[0], z: -p[1] });
  const G = V(S.center), bends = S.bends.map(V);
  h.greenPt = { x: G.x, z: G.z };
  h.tees = {}; h.teePaths = {};
  for (const s of sets) {
    const t = V(S.tees[s]);
    h.teePaths[s] = [{ x: t.x, z: t.z }, ...bends.map((b) => ({ ...b })), { ...G }];
    const c = pathCum(h.teePaths[s]);
    t.dist = c[c.length - 1];
    h.tees[s] = t;
  }
  h.backSet = sets.reduce((a, b) => (h.tees[a].dist >= h.tees[b].dist ? a : b));
  h.path = h.teePaths[h.backSet].map((p) => ({ ...p }));
  h.pathCum = pathCum(h.path);
  h.length = h.pathCum[h.pathCum.length - 1];
  for (const s of sets) h.tees[s].tAlong = h.length - h.tees[s].dist;
  h.bent = bends.length > 0;
}

function mappedFeatures(h, ctx) {
  const S = h.shapes, G = h.greenPt;
  // tee boxes: level ground at the surveyed height
  h.teeBoxes = S.teeBoxes.map(([e, n, ue, un, halfL, halfW]) => {
    const x = e, z = -n, ux = ue, uz = -un;
    let m = 0; const hb = [];
    for (const s of [-0.7, 0, 0.7]) for (const l of [-0.6, 0, 0.6]) { const y = ctx.baseHeight(x + ux * s * halfL + uz * l * halfW, z + uz * s * halfL - ux * l * halfW); m += y / 9; hb.push(y); }
    const slope = clamp((hb[6] + hb[7] + hb[8] - hb[0] - hb[1] - hb[2]) / 3 / (1.4 * halfL), -0.015, 0.015);
    // the newest tees were built after the survey: where the ground still slopes, give the bank a longer run-out
    const bevel = clamp(1.6 + 3 * (Math.max(...hb) - Math.min(...hb) - 0.4), 1.6, 7);
    return { x, z, ux, uz, halfL, halfW, h0: m, slope, bevel, sets: [] };
  });
  for (const s of Object.keys(h.tees)) {
    const t = h.tees[s];
    h.teeBoxes.reduce((a, b) => (teeOutside(b, t.x, t.z) < teeOutside(a, t.x, t.z) ? b : a)).sets.push(s);
  }
  // back tee first: its box carries the hole sign and bench
  h.teeBoxes.sort((a, b) => b.sets.includes(h.backSet) - a.sets.includes(h.backSet));
  // green
  const last = h.path[h.path.length - 2], gl = Math.hypot(G.x - last.x, G.z - last.z);
  const outline = toWorld(S.green);
  let R = 0, area = 0;
  for (let i = 0, j = outline.length - 2; i < outline.length; j = i, i += 2) {
    R = Math.max(R, Math.hypot(outline[i] - G.x, outline[i + 1] - G.z));
    area += (outline[j] * outline[i + 1] - outline[i] * outline[j + 1]) / 2;
  }
  h.green = {
    x: G.x, z: G.z, ux: (G.x - last.x) / gl, uz: (G.z - last.z) / gl, R, elong: 1, radius: Math.sqrt(Math.abs(area) / Math.PI),
    field: makeOutlineField([outline], 1, 24), surveyed: ctx.baseHeight, h0: ctx.baseHeight(G.x, G.z), fringe: 1.7, blendOut: 10, bumps: [],
  };
  h.fairway = S.fairways.length ? { field: makeOutlineField(S.fairways.map(toWorld), 2, 24) } : null;
  h.landing = h.par > 3 && S.bends.length ? { x: S.bends[0][0], z: -S.bends[0][1] } : null;
  // bunkers: the steep face looks back down the line of play, or at the green when beside it
  h.bunkers = S.bunkers.map(([depth, ...pts]) => {
    const o = toWorld(pts), b = outlineBounds([o]);
    const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2;
    let fx = G.x - x, fz = G.z - z;
    if (h.green.field(x, z) > 22) { projectPath(h.path, h.pathCum, x, z); const p = pointAlong(h.path, h.pathCum, POUT[0]); fx = p.ux; fz = p.uz; }
    const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    let a = 0, w = 0, reach = 0;
    for (let i = 0; i < o.length; i += 2) {
      const dx = o[i] - x, dz = o[i + 1] - z;
      a = Math.max(a, Math.abs(dx * fx + dz * fz)); w = Math.max(w, Math.abs(-dx * fz + dz * fx)); reach = Math.max(reach, Math.hypot(dx, dz));
    }
    return { x, z, fx, fz, a: Math.max(a, 0.8), b: Math.max(w, 0.8), depth, outline: o, reach };
  });
}

export function fairwaySDF(h, x, z) {
  const fw = h.fairway;
  if (!fw) return 1e9;
  if (fw.field) {
    const d = fw.field(x, z);
    // the map draws long straight edges; a mower leaves them slightly ragged
    return d > 6 ? d : d + 0.6 * perlin2(x / 6.5, z / 6.5) + 0.4 * perlin2(x / 2.6 + 9, z / 2.6);
  }
  projectPath(h.path, h.pathCum, x, z);
  const t = POUT[0], l = POUT[1];
  const ti = Math.round(t);
  if (ti < 0 || ti >= fw.hwL.length) return 1e9;
  const hw = l > 0 ? fw.hwL[ti] : fw.hwR[ti];
  if (hw <= 0.01) {
    // distance to nearest fairway section along t (approx)
    return 6 + Math.abs(l);
  }
  const edge = 1.4 * perlin2(x / 6.5, z / 6.5) + 0.7 * perlin2(x / 2.6 + 9, z / 2.6);
  let d = Math.abs(l) - hw + edge;
  return d;
}

function placeBunkers(h, holes, ctx) {
  const rng = h.rng;
  const g = h.green;
  const out = [];
  const others = holes.filter((o) => o !== h);
  const ok = (b, allowFairway) => {
    const r = bunkerRadius(b);
    for (const o of out) if (Math.hypot(o.x - b.x, o.z - b.z) < r + bunkerRadius(o) - 1.5) return false;
    for (const hh of holes) {
      for (const t of hh.teeBoxes) if (teeOutside(t, b.x, b.z) < r + 3) return false;
      if (greenSDF(hh.green, b.x, b.z) < r + hh.green.fringe - 1.0) return false;
      if (hh.bunkers) for (const o of hh.bunkers) if (Math.hypot(o.x - b.x, o.z - b.z) < r + bunkerRadius(o)) return false;
    }
    if (!allowFairway) {
      for (const o of others) if (fairwaySDF(o, b.x, b.z) < r) return false;
    }
    if (ctx.coastSD && ctx.coastSD(b.x, b.z) < 40) return false;
    return true;
  };
  const mk = (x, z, fx, fz, size = 1) => {
    const fl = Math.hypot(fx, fz) || 1;
    return {
      x, z, fx: fx / fl, fz: fz / fl,
      a: (1.9 + rng() * 1.3) * size, b: (2.0 + rng() * 1.6) * size,
      depth: 1.0 + rng() * 0.5, w1: (rng() - 0.5) * 0.16, p1: rng() * 6.283, w2: (rng() - 0.5) * 0.08, p2: rng() * 6.283,
    };
  };
  if (h.noBunkers) { h.bunkers = out; return; }
  // optional thinning (a sparser bunker style); its own RNG so courses without it are unchanged
  const dens = h.bunkerDensity ?? 1;
  const brng = dens < 1 ? mulberry32(911 + h.number * 31) : null;
  const keepB = () => !brng || brng() < dens;
  // greenside
  let nG = h.par === 3 ? 4 + Math.floor(rng() * 3) : 2 + Math.floor(rng() * 3);
  if (dens < 1) nG = Math.max(h.par === 3 ? 2 : 1, Math.round(nG * dens));
  const angs = [];
  let tries = 0;
  while (angs.length < nG && tries++ < 60) {
    const front = rng() < 0.72;
    const side = rng() < 0.5 ? -1 : 1;
    const a = side * (front ? 30 + rng() * 55 : 95 + rng() * 60) * DEG;
    if (angs.some((o) => Math.abs(o - a) < 38 * DEG)) continue;
    // toward tee direction = -(g.ux, g.uz)
    const bx = -g.ux, bz = -g.uz;
    const c = Math.cos(a), s = Math.sin(a);
    const dx = bx * c - bz * s, dz = bx * s + bz * c;
    let r = 0;
    while (r < 60 && greenSDF(g, g.x + dx * r, g.z + dz * r) < g.fringe) r += 0.5;
    const b = mk(0, 0, -dx, -dz);
    const off = r + Math.min(b.a, b.b) + 0.6 + rng() * 1.6;
    b.x = g.x + dx * off; b.z = g.z + dz * off;
    if (ok(b, true)) { out.push(b); angs.push(a); }
  }
  // drive bunkers at 220-260 yds from the back tee
  if (h.par >= 4 && h.fairway) {
    let nD = 2 + Math.floor(rng() * 2);
    if (dens < 1) nD = Math.round(nD * dens);
    let sideFlip = rng() < 0.5 ? 1 : -1;
    let placed = 0;
    for (let k = 0; k < 12 && placed < nD; k++) {
      const t = (220 + rng() * 40) * YD;
      if (t > h.length - 70) break;
      const p = pointAlong(h.path, h.pathCum, t);
      const ti = Math.round(t);
      const hw = sideFlip > 0 ? h.fairway.hwL[ti] : h.fairway.hwR[ti];
      const lat = sideFlip * (Math.max(hw, 8) + (rng() * 5 - 3.5));
      const b = mk(0, 0, p.ux, p.uz);
      // left vector = (uz, -ux) for direction u
      b.x = p.x + p.uz * lat; b.z = p.z - p.ux * lat;
      if (ok(b, true)) { out.push(b); placed++; sideFlip = -sideFlip; }
    }
    // cross bunkers in a gap or waist
    const cross = h.gap ? (h.gap[0] + h.gap[1]) / 2 : h.waist ? h.waist.t : null;
    if (cross) {
      const p = pointAlong(h.path, h.pathCum, cross);
      const n = 2 + Math.floor(rng() * 2);
      for (let k = 0; k < n; k++) {
        const lat = (k - (n - 1) / 2) * 9 + (rng() - 0.5) * 3;
        const b = mk(p.x + p.uz * lat, p.z - p.ux * lat, p.ux, p.uz, 0.95);
        b.x += p.ux * (rng() - 0.5) * 6; b.z += p.uz * (rng() - 0.5) * 6;
        if (ok(b, true) && keepB()) out.push(b);
      }
    }
    // par 5 lay-up bunkers
    if (h.par === 5) {
      const t = h.length - 105 - rng() * 30;
      const p = pointAlong(h.path, h.pathCum, t);
      for (const sd of [-1, 1]) {
        if (rng() < 0.35) continue;
        const ti = Math.round(t);
        const hw = sd > 0 ? h.fairway.hwL[ti] : h.fairway.hwR[ti];
        const lat = sd * (hw - 2 + rng() * 3);
        const b = mk(p.x + p.uz * lat, p.z - p.ux * lat, p.ux, p.uz);
        if (ok(b, true) && keepB()) out.push(b);
      }
    }
    // occasional mid-fairway pot short of the green
    if (rng() < 0.5) {
      const t = h.length - 30 - rng() * 30;
      const p = pointAlong(h.path, h.pathCum, t);
      const lat = (rng() - 0.5) * 14;
      const b = mk(p.x + p.uz * lat, p.z - p.ux * lat, p.ux, p.uz, 0.85);
      if (ok(b, true) && keepB()) out.push(b);
    }
  }
  h.bunkers = out;
}

function choosePin(h) {
  const g = h.green, rng = mulberry32(5000 + h.number * 31);
  let best = null, bestScore = 1e9;
  for (let k = 0; k < 80; k++) {
    const a = rng() * 6.283, r = Math.sqrt(rng()) * g.R * 0.85;
    const x = g.x + Math.cos(a) * r * g.elong, z = g.z + Math.sin(a) * r;
    const sd = greenSDF(g, x, z);
    if (sd > -4.5) continue;
    const e = 0.5;
    const sx = (greenSurfaceHeight(g, x + e, z) - greenSurfaceHeight(g, x - e, z)) / (2 * e);
    const sz = (greenSurfaceHeight(g, x, z + e) - greenSurfaceHeight(g, x, z - e)) / (2 * e);
    const sl = Math.hypot(sx, sz);
    const score = Math.max(0, sl - 0.018) * 100 + rng() * 0.6;
    if (score < bestScore) { bestScore = score; best = { x, z }; }
  }
  h.pin = best || { x: g.x, z: g.z };
}
