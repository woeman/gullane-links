// Practice worlds (driving range, putting green) built with the same terrain engine on synthetic land.
import * as THREE from 'three';
import { assembleWorld } from './world-assembly.js';
import { SID } from './terrain-core.js';
import { perlin2, fbm2, smoothstep, mulberry32 } from './noise.js';
import { greenSDF, greenSurfaceHeight } from './features.js';
import { makeFlag, PartBuilder, TEE_COLORS } from './props.js';

const YD = 0.9144;
const SETS = ['championship', 'white', 'yellow', 'red'];

function cumOf(path) { const c = [0]; for (let i = 1; i < path.length; i++) c.push(c[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z)); return c; }

function makeGreen(baseHeight, x, z, ux, uz, R, elong, rng, { bumps = 2, amp = 0.16, maxSlope = 0.018, raise = 0.2, shape = 1 } = {}) {
  const g = { x, z, ux, uz, R, elong, h1: rng() * 0.06 * shape, p1: rng() * 6.28, h2: (0.04 + rng() * 0.06) * shape, p2: rng() * 6.28, h3: rng() * 0.04 * shape, p3: rng() * 6.28, fringe: 1.7, blendOut: 10, bumps: [] };
  let mean = 0, sx = 0, sz = 0, sxx = 0, szz = 0; const samp = [];
  for (let k = 0; k < 12; k++) { const a = k / 12 * 6.283, dx = Math.cos(a) * R, dz = Math.sin(a) * R; const h = baseHeight(x + dx, z + dz); samp.push([dx, dz, h]); mean += h / 12; }
  for (const [dx, dz, h] of samp) { sx += (h - mean) * dx; sz += (h - mean) * dz; sxx += dx * dx; szz += dz * dz; }
  let gx = sx / sxx, gz = sz / szz; const gm = Math.hypot(gx, gz);
  if (gm > maxSlope) { gx *= maxSlope / gm; gz *= maxSlope / gm; }
  g.gx = gx; g.gz = gz; g.h0 = mean + raise;
  for (let k = 0; k < bumps; k++) {
    const a = rng() * 6.283, r = Math.sqrt(rng()) * R * 0.75, s = R * (0.22 + rng() * 0.16);
    g.bumps.push({ x: x + Math.cos(a) * r * elong, z: z + Math.sin(a) * r, a: (rng() < 0.5 ? -1 : 1) * amp * (0.5 + rng() * 0.5), s2: 2 * s * s });
  }
  return g;
}

function baseClassFlat(edge, rough = 8) {
  return (x, z, dp) => {
    if (dp > edge) return SID.OOB;
    if (dp < rough) return SID.ROUGH;
    const g = fbm2(x / 45 + 3, z / 45, 3);
    if (dp > 18 && g > 0.18) return SID.GORSE;
    if (dp > 22 || perlin2(x / 17, z / 17) > 0.45) return SID.DEEP;
    return SID.ROUGH;
  };
}

// ------------------------------------------------------------------ range
export async function buildRangeWorld(scene, opts = {}) {
  const rng = mulberry32(2024);
  const inner = { x0: -240, x1: 240, z0: -384, z1: 96 };
  const outer = { x0: -1680, x1: 1680, z0: -2016, z1: 1440 };
  const baseHeight = (x, z) => {
    const side = smoothstep(95, 200, Math.abs(x)) * 9;
    const back = smoothstep(-300, -420, z) * 8;
    return 8 + (-z) * 0.004 + 1.6 * fbm2(x / 180, z / 180, 3) + side + back + smoothstep(400, 1500, Math.hypot(x, z)) * 18 * fbm2(x / 700, z / 700, 2);
  };
  // the tee line: one wide box at z = 0, facing north (-z)
  const len = 300 * YD;
  const path = [{ x: 0, z: 0 }, { x: 0, z: -len }];
  const n = Math.ceil(len) + 20;
  const hwL = new Float32Array(n), hwR = new Float32Array(n);
  for (let t = 0; t < n; t++) { const k = Math.min(1, t / 20); const w = (38 + 12 * Math.min(1, t / 150)) * Math.sqrt(1 - (1 - k) * (1 - k)); hwL[t] = w + 4 * perlin2(t / 40, 1); hwR[t] = w + 4 * perlin2(t / 40, 7); }
  const teeBox = { x: 0, z: 4, ux: 0, uz: -1, halfL: 7, halfW: 30, h0: baseHeight(0, 4) + 0.35, slope: 0, bevel: 3, sets: SETS };
  const main = {
    number: 1, name: 'Driving Range', par: 3, si: 1, yards: Object.fromEntries(SETS.map((s) => [s, 150])),
    path, pathCum: cumOf(path), length: len, teeBoxes: [teeBox], bunkers: [],
    fairway: { tStart: 8, tEnd: len, hwL, hwR }, landing: null,
  };
  const targets = [];
  const dists = [50, 100, 150, 200, 250];
  const latOff = [-18, 14, -6, 20, -12];
  dists.forEach((d, i) => {
    const z = -d * YD, x = latOff[i];
    const g = makeGreen(baseHeight, x, z, 0, -1, 7 + d / 50, 1.1, rng, { bumps: 1, amp: 0.1 });
    targets.push({ d, g, pin: { x, z } });
  });
  main.green = targets[2].g; main.pin = targets[2].pin;
  // range bunkers near targets
  const bunk = [];
  targets.forEach((t, i) => {
    if (i === 0) return;
    for (const sd of [-1, 1]) {
      if (rng() < 0.4) continue;
      const r = t.g.R * t.g.elong + 4;
      bunk.push({ x: t.g.x + sd * r, z: t.g.z + 2, fx: -sd, fz: 0, a: 2.2 + rng(), b: 2.4 + rng(), depth: 1.0, w1: 0.05, p1: rng() * 6, w2: 0.03, p2: rng() * 6 });
    }
  });
  main.bunkers = bunk;
  main.tees = Object.fromEntries(SETS.map((s, i) => [s, { x: -12 + i * 8, z: 4, dist: 150 * YD, tAlong: 0 }]));
  main.teePaths = Object.fromEntries(SETS.map((s) => [s, [{ x: main.tees[s].x, z: 4 }, { x: main.pin.x, z: main.pin.z }]]));
  main.backSet = 'white';
  const holes = [main, ...targets.slice(0, 2).concat(targets.slice(3)).map((t, i) => ({
    number: 100 + i, name: 'target', par: 3, si: 1, yards: {}, hidden: true,
    path: [{ x: t.g.x, z: t.g.z + 20 }, { x: t.g.x, z: t.g.z }], pathCum: [0, 20], length: 20,
    teeBoxes: [], bunkers: [], fairway: null, green: t.g, pin: t.pin, landing: null,
  }))];
  const def = {
    id: 'range', inner, outer, baseHeight, wildAmp: () => 1, coastSD: null, coast: null, holes, teeSets: SETS,
    baseClass: baseClassFlat(150), env: null, sea: false, farCoast: true, holeFurniture: false, buildings: false, fogNear: 400, fogFar: 4200,
    makePublicHoles(data, V) {
      const tees = {}, teeYaws = {}, lengthYds = {};
      for (const s of SETS) { tees[s] = V(main.tees[s]); teeYaws[s] = 0; lengthYds[s] = 150; }
      return [{
        number: 1, name: 'Driving Range', par: 3, si: 1, yards: { ...main.yards }, tees, teeYaw: 0, teeYaws, lengthYds,
        green: { center: V(main.green), radius: main.green.R * 1.05 }, pin: V(main.pin), pathPoints: [V(path[0]), V(main.pin)], landingZone: null,
        bunkers: bunk.map((b) => ({ center: V(b), radius: (b.a + b.b) / 2 })),
        targets: targets.map((t) => ({ yards: t.d, center: V(t.g), pin: V(t.pin), radius: t.g.R * 1.05 })),
        _layout: { ...main, path: [{ x: 0, z: 4 }, { x: 0, z: -len }] },
      }];
    },
    extraProps(root, data, pubHoles, flagUniforms) {
      // flags on the other targets + distance boards
      const colors = ['#f2cf2b', '#ffffff', '#e8262c', '#2f5bd8', '#f08a24'];
      targets.forEach((t, i) => {
        if (i === 2) return;
        const f = makeFlag(flagUniforms, colors[i]);
        const y = data.heightAt(t.pin.x, t.pin.z);
        f.group.position.set(t.pin.x, y, t.pin.z); f.group.rotation.y = Math.PI / 2 - 0.8;
        root.add(f.group);
      });
      const pb = new PartBuilder();
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
      const c = cv.getContext('2d');
      dists.forEach((d, i) => {
        c.fillStyle = '#fbfaf3'; c.fillRect(i * 102, 0, 102, 128);
        c.fillStyle = '#1d3b28'; c.font = 'bold 54px Georgia, serif'; c.textAlign = 'center'; c.fillText(String(d), i * 102 + 51, 78);
        c.font = '20px Georgia, serif'; c.fillText('yds', i * 102 + 51, 108);
      });
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const pos = [], uv = [], idx = [];
      dists.forEach((d, i) => {
        for (const sd of [-1, 1]) {
          const x = sd * 62, z = -d * YD, y = data.heightAt(x, z);
          pb.add(new THREE.BoxGeometry(0.15, 2.2, 0.15), '#3b3b36', new THREE.Matrix4().makeTranslation(x - 1, y + 1.1, z));
          pb.add(new THREE.BoxGeometry(0.15, 2.2, 0.15), '#3b3b36', new THREE.Matrix4().makeTranslation(x + 1, y + 1.1, z));
          const v = pos.length / 3;
          const u0 = i * 102 / 512, u1 = (i + 1) * 102 / 512;
          pos.push(x - 1.2, y + 1.6, z + 0.09, x + 1.2, y + 1.6, z + 0.09, x + 1.2, y + 2.9, z + 0.09, x - 1.2, y + 2.9, z + 0.09);
          uv.push(u0, 0, u1, 0, u1, 1, u0, 1);
          idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
        }
      });
      // tee markers along the tee line
      for (const s of SETS) { const t = main.tees[s]; pb.add(new THREE.SphereGeometry(0.1, 8, 6), TEE_COLORS[s], new THREE.Matrix4().makeTranslation(t.x - 1.5, data.heightAt(t.x, t.z) + 0.08, t.z)); }
      const g = pb.build();
      root.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })));
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); sg.setIndex(idx); sg.computeVertexNormals();
      root.add(new THREE.Mesh(sg, new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide })));
    },
  };
  const w = await assembleWorld(def, scene, opts);
  w.course = { id: 'range', name: 'Practice Range' };
  return w;
}

// ------------------------------------------------------------------ putting green
export async function buildPuttingGreenWorld(scene, opts = {}) {
  const rng = mulberry32(77);
  const inner = { x0: -192, x1: 192, z0: -192, z1: 192 };
  const outer = { x0: -1200, x1: 1200, z0: -1200, z1: 1200 };
  const baseHeight = (x, z) => 12 + 1.2 * fbm2(x / 90, z / 90, 3) + smoothstep(300, 1100, Math.hypot(x, z)) * 20 * fbm2(x / 500 + 3, z / 500, 2);
  const g = makeGreen(baseHeight, 0, 0, 0, -1, 22, 1.3, rng, { bumps: 6, amp: 0.32, maxSlope: 0.015, shape: 0.8 });
  const n = 6 + Math.floor(rng() * 3); // 6..8 holes
  const pins = [], starts = [];
  for (let k = 0; k < 200 && pins.length < n; k++) {
    const a = rng() * 6.283, r = Math.sqrt(rng()) * 18;
    const p = { x: Math.cos(a) * r * 1.25, z: Math.sin(a) * r };
    if (greenSDF(g, p.x, p.z) > -3) continue;
    if (pins.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 6)) continue;
    // start 4..14 m away, on the green
    let s = null;
    for (let t = 0; t < 40 && !s; t++) {
      const b = rng() * 6.283, d = 4 + (pins.length / n) * 10 + rng() * 2;
      const q = { x: p.x + Math.cos(b) * d, z: p.z + Math.sin(b) * d };
      if (greenSDF(g, q.x, q.z) < -1.5) s = q;
    }
    if (!s) continue;
    pins.push(p); starts.push(s);
  }
  const hiddenGreen = { number: 1, name: 'Practice Green', par: 2, si: 1, yards: {}, path: [{ x: 0, z: 30 }, { x: 0, z: 0 }], pathCum: [0, 30], length: 30, teeBoxes: [], bunkers: [], fairway: null, green: g, pin: pins[0], landing: null };
  // a couple of practice bunkers by the green
  hiddenGreen.bunkers = [
    { x: 36, z: 8, fx: -1, fz: 0, a: 2.6, b: 3.2, depth: 1.1, w1: 0.06, p1: 1, w2: 0.03, p2: 2 },
    { x: -34, z: -12, fx: 1, fz: 0.2, a: 2.4, b: 2.9, depth: 1.0, w1: 0.05, p1: 3, w2: 0.03, p2: 1 },
  ];
  const def = {
    id: 'putting', inner, outer, baseHeight, wildAmp: () => 1, coastSD: null, coast: null, holes: [hiddenGreen], teeSets: SETS,
    baseClass: baseClassFlat(150, 26), env: null, sea: false, farCoast: true, holeFurniture: false, buildings: false, fogNear: 300, fogFar: 3800, rumpleScale: 0.8,
    makePublicHoles(data, V) {
      return pins.map((p, i) => {
        const s = starts[i];
        const tees = {}, teeYaws = {}, lengthYds = {};
        const yaw = Math.atan2(p.x - s.x, -(p.z - s.z));
        for (const set of SETS) { tees[set] = V(s); teeYaws[set] = yaw; lengthYds[set] = Math.hypot(p.x - s.x, p.z - s.z) / YD; }
        const yds = Math.round(lengthYds.white);
        return {
          number: i + 1, name: `Practice putt ${i + 1}`, par: 2, si: i + 1, yards: Object.fromEntries(SETS.map((k) => [k, yds])),
          tees, teeYaw: yaw, teeYaws, lengthYds,
          green: { center: V(g), radius: g.R * 1.15 }, pin: V(p), pathPoints: [V(s), V(p)], landingZone: null, bunkers: [],
          _layout: { ...hiddenGreen, path: [{ x: s.x, z: s.z }, { x: p.x, z: p.z }], pin: p },
        };
      });
    },
    extraProps(root, data, pubHoles, flagUniforms) {
      // small cup markers at every other hole so all targets are visible
      const ring = new THREE.RingGeometry(0.054, 0.07, 20); ring.rotateX(-Math.PI / 2);
      const disc = new THREE.CircleGeometry(0.054, 20); disc.rotateX(-Math.PI / 2);
      const pm = new THREE.MeshLambertMaterial({ color: '#f2f2ee', polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
      const dm = new THREE.MeshBasicMaterial({ color: '#141a10', polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
      pubHoles.forEach((h) => {
        const a = new THREE.Mesh(ring, pm), b = new THREE.Mesh(disc, dm);
        a.position.set(h.pin.x, h.pin.y + 0.006, h.pin.z); b.position.copy(a.position);
        root.add(a, b);
        // short practice-green pin (no flag) so every hole is visible
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.8, 6), new THREE.MeshLambertMaterial({ color: '#f5d33a' }));
        pole.position.set(h.pin.x, h.pin.y + 0.4, h.pin.z);
        root.add(pole);
      });
    },
  };
  const w = await assembleWorld(def, scene, opts);
  w.course = { id: 'putting', name: 'Putting Green' };
  return w;
}
