// STUB world implementing the src/world contract (buildCourseWorld + practice worlds).
// Uses the real Gullane heightmap with a simple procedural layout of tees, fairways, greens,
// bunkers and gorse along each hole's centre line. The terrain agent's module replaces this.
import * as THREE from 'three';
import { SURF } from './surfaces.js';

const YD = 0.9144;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function hash(x, z) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, z) => vnoise(x, z) * 0.6 + vnoise(x * 2.1 + 5, z * 2.1 + 9) * 0.3 + vnoise(x * 4.3 + 1, z * 4.3 + 3) * 0.1;

function decodeHeightmap(hm) {
  const bin = atob(hm.b64); const n = bin.length >> 1; const arr = new Float32Array(n);
  for (let i = 0; i < n; i++) { let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (v & 0x8000) v -= 0x10000; arr[i] = v * hm.scale; }
  return (x, z) => {
    const e = x, nn = -z;
    const gx = (e - hm.east0) / hm.step, gy = (nn - hm.north0) / hm.step;
    const ix = Math.max(0, Math.min(hm.nx - 2, Math.floor(gx))), iy = Math.max(0, Math.min(hm.ny - 2, Math.floor(gy)));
    const fx = Math.min(1, Math.max(0, gx - ix)), fy = Math.min(1, Math.max(0, gy - iy));
    const i0 = iy * hm.nx + ix;
    const a = arr[i0], b = arr[i0 + 1], c = arr[i0 + hm.nx], d = arr[i0 + hm.nx + 1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

const COLORS = {
  tee: [86, 160, 70], fairway: [92, 158, 62], fringe: [84, 170, 74], green: [96, 184, 82], rough: [70, 124, 52],
  deep_rough: [112, 128, 70], bunker: [226, 206, 150], gorse: [70, 88, 40], dune: [176, 168, 112], beach: [222, 204, 160],
  water: [52, 100, 130], path: [180, 170, 150], oob: [96, 110, 70],
};

// Generic world builder shared by course / range / putting stubs.
async function makeWorld(scene, { quality = 'medium', onProgress, bounds, heightFn, surfaceFn, holes, sea = false }) {
  const group = new THREE.Group(); group.name = 'stub-world'; scene.add(group);
  const res = quality === 'low' ? 9 : quality === 'high' ? 4 : 6;
  const [x0, z0, x1, z1] = bounds; const w = x1 - x0, d = z1 - z0;
  const nx = Math.ceil(w / res), nz = Math.ceil(d / res);
  const geo = new THREE.PlaneGeometry(w, d, nx, nz); geo.rotateX(-Math.PI / 2); geo.translate(x0 + w / 2, 0, z0 + d / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightFn(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  onProgress?.(0.3); await new Promise((r) => setTimeout(r, 0));
  // surface texture
  const tpx = quality === 'low' ? 2.2 : quality === 'high' ? 1.0 : 1.5;
  const cw = Math.min(2048, Math.ceil(w / tpx)), ch = Math.min(2048, Math.ceil(d / tpx));
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
  const ctx = cv.getContext('2d'); const img = ctx.createImageData(cw, ch);
  for (let j = 0; j < ch; j++) {
    const z = z0 + (j + 0.5) / ch * d;
    for (let i = 0; i < cw; i++) {
      const x = x0 + (i + 0.5) / cw * w; const s = surfaceFn(x, z); const c = COLORS[s] || COLORS.rough;
      let k = 0.9 + fbm(x * 0.08, z * 0.08) * 0.2;
      if (s === SURF.FAIRWAY || s === SURF.GREEN) k *= (Math.floor((x + z) / 6) % 2 ? 1.04 : 0.97); // mowing stripes
      const o = (j * cw + i) * 4; img.data[o] = c[0] * k; img.data[o + 1] = c[1] * k; img.data[o + 2] = c[2] * k; img.data[o + 3] = 255;
    }
    if (j % 200 === 0) { onProgress?.(0.3 + 0.5 * j / ch); await new Promise((r) => setTimeout(r, 0)); }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - x0) / w, 1 - (pos.getZ(i) - z0) / d);
  const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex }));
  ground.receiveShadow = true; ground.name = 'ground'; group.add(ground);
  if (sea) {
    const seaMesh = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshLambertMaterial({ color: 0x3f7896 }));
    seaMesh.rotation.x = -Math.PI / 2; seaMesh.position.set(x0 + w / 2, 0.25, z0 + d / 2); group.add(seaMesh);
  }
  // gorse bushes (instanced)
  const bushes = []; let tries = 0;
  while (bushes.length < (quality === 'low' ? 250 : 700) && tries < 40000) {
    tries++; const x = x0 + Math.random() * w, z = z0 + Math.random() * d;
    if (surfaceFn(x, z) === SURF.GORSE) bushes.push([x, z]);
  }
  if (bushes.length) {
    const bg = new THREE.IcosahedronGeometry(1.4, 0); bg.scale(1, 0.7, 1);
    const inst = new THREE.InstancedMesh(bg, new THREE.MeshLambertMaterial({ color: 0x4b5e22, flatShading: true }), bushes.length);
    const m = new THREE.Matrix4(); const col = new THREE.Color();
    bushes.forEach(([x, z], i) => {
      const s = 0.7 + hash(x, z) * 0.9; m.makeScale(s, s, s); m.setPosition(x, heightFn(x, z) + 0.3 * s, z); inst.setMatrixAt(i, m);
      inst.setColorAt(i, col.setHSL(0.2 - hash(z, x) * 0.08, 0.55, 0.2 + (hash(x * 2, z) > 0.7 ? 0.2 : 0)));
    });
    inst.castShadow = true; group.add(inst);
  }
  // flag
  const pinFlag = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.2, 6), new THREE.MeshLambertMaterial({ color: 0xf4f0e0 }));
  pole.position.y = 1.1; pole.castShadow = true; pinFlag.add(pole);
  const flagGeo = new THREE.PlaneGeometry(0.7, 0.45, 6, 1); flagGeo.translate(0.35, 0, 0);
  const flag = new THREE.Mesh(flagGeo, new THREE.MeshLambertMaterial({ color: 0xd6262f, side: THREE.DoubleSide }));
  flag.position.y = 1.95; pinFlag.add(flag);
  const cup = new THREE.Mesh(new THREE.CircleGeometry(0.06, 16), new THREE.MeshBasicMaterial({ color: 0x111111 }));
  cup.rotation.x = -Math.PI / 2; cup.position.y = 0.012; pinFlag.add(cup);
  group.add(pinFlag);
  const flagBase = flagGeo.attributes.position.array.slice();
  onProgress?.(1);

  const world = {
    stub: true, holes, pinFlag, _activeHole: 0, group,
    heightAt: heightFn,
    normalAt(x, z, out = new THREE.Vector3()) {
      const e = 0.5; const hx = heightFn(x + e, z) - heightFn(x - e, z), hz = heightFn(x, z + e) - heightFn(x, z - e);
      return out.set(-hx, 2 * e, -hz).normalize();
    },
    surfaceAt: surfaceFn,
    isPenalty: (s) => s === SURF.WATER || s === SURF.BEACH || s === SURF.OOB,
    windExposureAt: () => 1,
    setActiveHole(i) { this._activeHole = i; const h = holes[i]; if (h) pinFlag.position.copy(h.pin); },
    dropPointFor(p, lastPos) {
      const from = lastPos || (holes[this._activeHole].tees.yellow || holes[this._activeHole].backTee);
      const len = Math.hypot(p.x - from.x, p.z - from.z);
      for (let s = 0; s <= len; s += 2) {
        const t = s / Math.max(1, len); const x = p.x + (from.x - p.x) * t, z = p.z + (from.z - p.z) * t;
        const surf = surfaceFn(x, z);
        if (!this.isPenalty(surf) && surf !== SURF.GORSE) {
          const k = Math.min(1, (s + 3) / Math.max(1, len)); const xx = p.x + (from.x - p.x) * k, zz = p.z + (from.z - p.z) * k;
          return new THREE.Vector3(xx, heightFn(xx, zz), zz);
        }
      }
      return from.clone();
    },
    update(dt, wind) {
      this._t = (this._t || 0) + dt; const a = flagGeo.attributes.position.array; const spd = wind?.speed ?? 3;
      for (let i = 0; i < a.length; i += 3) { const x = flagBase[i]; a[i + 2] = Math.sin(this._t * (4 + spd * 0.5) - x * 8) * 0.06 * x * (0.5 + spd / 8); }
      flagGeo.attributes.position.needsUpdate = true;
      if (wind) flag.rotation.y = -(wind.dir - Math.PI / 2);
    },
    miniMap: { drawHole: (ctx, i, W, H, o) => drawMiniMap(world, ctx, i, W, H, o) },
    dispose() { scene.remove(group); group.traverse((o) => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } }); },
  };
  world.setActiveHole(0);
  return world;
}

const mmCache = new Map();
function drawMiniMap(world, ctx, i, W, H, { ball, pin, aim, players } = {}) {
  const h = world.holes[i]; if (!h) return;
  const tee = h.tees.yellow || Object.values(h.tees)[0]; const g = h.green.center;
  const ang = Math.atan2(g.x - tee.x, -(g.z - tee.z)); // yaw tee->green
  const len = Math.hypot(g.x - tee.x, g.z - tee.z) + 80;
  const scale = Math.min(H / len, W / 140);
  const mid = { x: (tee.x + g.x) / 2, z: (tee.z + g.z) / 2 };
  const toScreen = (x, z) => { const dx = x - mid.x, dz = z - mid.z; const c = Math.cos(-ang), s = Math.sin(-ang);
    const rx = dx * c - dz * s, rz = dx * s + dz * c; return [W / 2 + rx * scale, H / 2 + rz * scale]; };
  const key = `${world.group.uuid}:${i}:${W}x${H}`;
  let bg = mmCache.get(key);
  if (!bg) {
    bg = document.createElement('canvas'); bg.width = W; bg.height = H; const c2 = bg.getContext('2d'); const img = c2.createImageData(W, H);
    const c = Math.cos(ang), s = Math.sin(ang); const step = 2;
    for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
      const rx = (x - W / 2) / scale, rz = (y - H / 2) / scale; const wx = mid.x + rx * c - rz * s, wz = mid.z + rx * s + rz * c;
      const col = COLORS[world.surfaceAt(wx, wz)] || COLORS.rough;
      for (let yy = 0; yy < step; yy++) for (let xx = 0; xx < step; xx++) { const o = ((y + yy) * W + x + xx) * 4; if (o < img.data.length) { img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255; } }
    }
    c2.putImageData(img, 0, 0); mmCache.set(key, bg);
  }
  ctx.drawImage(bg, 0, 0);
  const dot = (p, r, fill, stroke) => { const [x, y] = toScreen(p.x, p.z); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); } };
  if (ball && aim) { const [bx, by] = toScreen(ball.x, ball.z); const [ax, ay] = toScreen(aim.x, aim.z); ctx.setLineDash([6, 5]); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ax, ay); ctx.stroke(); ctx.setLineDash([]); dot(aim, 5, 'rgba(255,255,255,.5)', '#fff'); }
  const pp = pin || h.pin; const [px, py] = toScreen(pp.x, pp.z);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, py - 16); ctx.stroke(); ctx.fillStyle = '#d6262f'; ctx.fillRect(px, py - 16, 9, 6);
  (players || []).forEach((p) => p.pos && dot(p.pos, 4, p.color || '#ccc', '#222'));
  if (ball) dot(ball, 5, '#fff', '#222');
}

function segDist(px, pz, a, b) {
  const vx = b.x - a.x, vz = b.z - a.z; const L2 = vx * vx + vz * vz || 1;
  let t = ((px - a.x) * vx + (pz - a.z) * vz) / L2; t = Math.max(0, Math.min(1, t));
  const dx = px - (a.x + vx * t), dz = pz - (a.z + vz * t); return { d: Math.hypot(dx, dz), t, side: Math.sign(vx * (pz - a.z) - vz * (px - a.x)) };
}

export async function buildCourseWorld(courseData, scene, { quality = 'medium', onProgress } = {}) {
  const rawH = decodeHeightmap(courseData.heightmap);
  const V = (e, n, y = 0) => new THREE.Vector3(e, y, -n);
  // hole skeletons
  const holes = courseData.holes.map((hd, i) => {
    const g = V(hd.green.e, hd.green.n); const osmTee = V(hd.tee.e, hd.tee.n);
    const dir = osmTee.clone().sub(g).setY(0).normalize();
    const tees = {}; for (const k of Object.keys(hd.yards)) tees[k] = g.clone().addScaledVector(dir, hd.yards[k] * YD);
    const r = 12 + (hash(i, 3) * 4);
    const back = Object.entries(tees).sort((a, b) => (hd.yards[b[0]] || 0) - (hd.yards[a[0]] || 0))[0][1];
    return { ...hd, index: i, tees, backTee: back, green: { center: g, radius: r }, _dir: dir.clone().negate(),
      bunkers: [0, 1, 2].slice(0, hd.par === 3 ? 3 : 2).map((k) => { const a = (k === 0 ? 1.9 : k === 1 ? -1.9 : 2.8) + hash(i, k) * 0.6;
        const ca = Math.cos(a), sa = Math.sin(a); const f = dir.clone().negate();
        return { x: g.x + (f.x * ca - f.z * sa) * (r + 4), z: g.z + (f.x * sa + f.z * ca) * (r + 4), r: 3.2 + hash(k, i) * 1.5 }; }) };
  });
  // fairway bunkers near landing zones
  holes.forEach((h, i) => { if (h.par >= 4) { const tee = h.tees.white || h.backTee; const lz = tee.clone().addScaledVector(h._dir, 225 * YD);
    const side = hash(i, 9) > 0.5 ? 1 : -1; const perp = new THREE.Vector3(-h._dir.z, 0, h._dir.x);
    h.bunkers.push({ x: lz.x + perp.x * 16 * side, z: lz.z + perp.z * 16 * side, r: 3.5 }); h._lz = lz; } });
  // greens: smoothed planes with gentle tilt
  holes.forEach((h, i) => { const c = h.green.center; let s = 0; for (let k = 0; k < 9; k++) s += rawH(c.x + (k % 3 - 1) * 6, c.z + (Math.floor(k / 3) - 1) * 6);
    h._gh = s / 9; h._tilt = { x: (hash(i, 1) - 0.5) * 0.04, z: (hash(i, 2) - 0.5) * 0.04 };
    h._teeH = {}; for (const k in h.tees) h._teeH[k] = rawH(h.tees[k].x, h.tees[k].z) + 0.3; });
  const heightFn = (x, z) => {
    let y = rawH(x, z);
    for (const h of holes) {
      const c = h.green.center; const dd = Math.hypot(x - c.x, z - c.z);
      if (dd < h.green.radius + 10) { const w = 1 - smooth(h.green.radius, h.green.radius + 10, dd);
        const gy = h._gh + h._tilt.x * (x - c.x) + h._tilt.z * (z - c.z) + Math.sin((x - c.x) * 0.22) * Math.cos((z - c.z) * 0.19) * 0.12;
        y = y * (1 - w) + gy * w; }
      for (const k in h.tees) { const t = h.tees[k]; const dt = Math.hypot(x - t.x, z - t.z); if (dt < 9) { const w = 1 - smooth(5, 9, dt); y = y * (1 - w) + h._teeH[k] * w; } }
      for (const b of h.bunkers) { const db = Math.hypot(x - b.x, z - b.z); if (db < b.r) y -= 0.5 * (1 - (db / b.r) ** 2); }
    }
    return y;
  };
  const surfaceFn = (x, z) => {
    let best = 1e9, bestH = null, bestSeg = null;
    for (const h of holes) {
      const c = h.green.center; const dg = Math.hypot(x - c.x, z - c.z);
      if (dg < h.green.radius) return SURF.GREEN;
      for (const b of h.bunkers) if (Math.hypot(x - b.x, z - b.z) < b.r) return SURF.BUNKER;
      if (dg < h.green.radius + 2.2) return SURF.FRINGE;
      for (const k in h.tees) { const t = h.tees[k]; if (Math.abs(x - t.x) < 5 && Math.abs(z - t.z) < 5) return SURF.TEE; }
      const sd = segDist(x, z, h.backTee, c);
      if (sd.d < best) { best = sd.d; bestH = h; bestSeg = sd; }
    }
    const rh = rawH(x, z);
    if (rh < 0.6) return SURF.WATER;
    if (rh < 2.2 && best > 30) return SURF.BEACH;
    if (best > 115) return SURF.OOB;
    const L = Math.hypot(bestH.backTee.x - bestH.green.center.x, bestH.backTee.z - bestH.green.center.z);
    const wob = (fbm(x * 0.02, z * 0.02) - 0.5) * 12;
    const fwStart = bestH.par === 3 ? 1 : Math.min(0.6, 120 / L);
    if (bestSeg.t > fwStart && best < 17 + wob) return SURF.FAIRWAY;
    if (best < 40 + wob * 1.5) return SURF.ROUGH;
    const n = fbm(x * 0.03 + 7, z * 0.03 + 3);
    if (best < 75 && n > 0.56) return SURF.GORSE;
    if (rh < 6 || n < 0.35) return SURF.DUNE;
    return SURF.DEEP_ROUGH;
  };
  holes.forEach((h) => {
    for (const k in h.tees) h.tees[k].y = heightFn(h.tees[k].x, h.tees[k].z);
    const g = h.green.center; g.y = heightFn(g.x, g.z);
    const off = new THREE.Vector3((hash(h.number, 5) - 0.5) * h.green.radius * 0.9, 0, (hash(h.number, 6) - 0.5) * h.green.radius * 0.9);
    h.pin = g.clone().add(off); h.pin.y = heightFn(h.pin.x, h.pin.z);
    const tee = h.tees.white; h.teeYaw = Math.atan2(g.x - tee.x, -(g.z - tee.z));
    h.landingZone = h._lz ? h._lz.clone().setY(heightFn(h._lz.x, h._lz.z)) : null;
    const mid = tee.clone().lerp(g, 0.5); mid.y = heightFn(mid.x, mid.z);
    h.pathPoints = [tee.clone(), mid, g.clone()];
  });
  // bounds
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  holes.forEach((h) => [h.backTee, h.green.center, ...Object.values(h.tees)].forEach((p) => { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }));
  const m = 220;
  return makeWorld(scene, { quality, onProgress, bounds: [x0 - m, z0 - m, x1 + m, z1 + m], heightFn, surfaceFn, holes, sea: true });
}

export async function buildRangeWorld(scene, { quality = 'medium', onProgress } = {}) {
  const tee = new THREE.Vector3(0, 0, 0);
  const heightFn = (x, z) => (z < -10 ? Math.sin(x * 0.03) * 0.6 + Math.cos(z * 0.02) * 0.8 - 0.8 : 0) + Math.max(0, Math.abs(x) - 60) * 0.12;
  const targets = [50, 100, 150, 200, 250].map((y, i) => ({ x: (i % 2 ? 12 : -10), z: -y * YD, r: 8 + i }));
  const surfaceFn = (x, z) => {
    if (Math.abs(x) < 3 && Math.abs(z) < 3) return SURF.TEE;
    for (const t of targets) if (Math.hypot(x - t.x, z - t.z) < t.r) return SURF.GREEN;
    if (Math.abs(x) > 110 || z > 30 || z < -330) return SURF.OOB;
    if (Math.abs(x) < 30 + z * -0.05) return SURF.FAIRWAY;
    return SURF.ROUGH;
  };
  const pin = new THREE.Vector3(targets[2].x, heightFn(targets[2].x, targets[2].z), targets[2].z);
  const holes = [{ number: 1, name: 'Driving range', par: 0, si: 0, yards: { yellow: 150, white: 150, red: 150, championship: 150 },
    tees: { championship: tee.clone(), white: tee.clone(), yellow: tee.clone(), red: tee.clone() }, teeYaw: 0,
    green: { center: pin.clone(), radius: 10 }, pin, pathPoints: [tee.clone(), pin.clone()], landingZone: null,
    targets: targets.map((t) => new THREE.Vector3(t.x, heightFn(t.x, t.z), t.z)) }];
  const w = await makeWorld(scene, { quality, onProgress, bounds: [-160, -360, 160, 60], heightFn, surfaceFn, holes });
  // distance flags
  targets.forEach((t, i) => { const f = w.pinFlag.clone(); f.position.set(t.x, heightFn(t.x, t.z), t.z); f.children[1].material = new THREE.MeshLambertMaterial({ color: [0xffd23f, 0x3fa7ff, 0xd6262f, 0xffffff, 0x9b59b6][i], side: THREE.DoubleSide }); w.group.add(f); });
  return w;
}

export async function buildPuttingGreenWorld(scene, { quality = 'medium', onProgress } = {}) {
  const R = 32;
  const heightFn = (x, z) => 0.5 + Math.sin(x * 0.11) * 0.25 + Math.cos(z * 0.09 + 1) * 0.3 + Math.sin((x + z) * 0.07) * 0.2;
  const surfaceFn = (x, z) => { const d = Math.hypot(x, z); return d < R ? SURF.GREEN : d < R + 2.5 ? SURF.FRINGE : SURF.ROUGH; };
  const pins = [[-14, -10], [12, -16], [18, 8], [-4, 14], [-20, 6], [4, -2]];
  const starts = [[-4, 0], [4, -4], [6, 0], [-14, 6], [-10, -6], [16, -8]];
  const holes = pins.map(([px, pz], i) => {
    const pin = new THREE.Vector3(px, heightFn(px, pz), pz); const [sx, sz] = starts[i]; const s = new THREE.Vector3(sx, heightFn(sx, sz), sz);
    const yd = Math.round(Math.hypot(px - sx, pz - sz) / YD);
    return { number: i + 1, name: `Pin ${i + 1}`, par: 2, si: 0, yards: { yellow: yd, white: yd, red: yd, championship: yd },
      tees: { championship: s.clone(), white: s.clone(), yellow: s.clone(), red: s.clone() }, teeYaw: Math.atan2(px - sx, -(pz - sz)),
      green: { center: new THREE.Vector3(0, heightFn(0, 0), 0), radius: R }, pin, pathPoints: [s.clone(), pin.clone()], landingZone: null };
  });
  return makeWorld(scene, { quality, onProgress, bounds: [-70, -70, 70, 70], heightFn, surfaceFn, holes });
}

export function configureRenderer() {}
