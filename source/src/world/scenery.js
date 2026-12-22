// Coastal scenery: shoreline rocks, lighthouse islet with rotating beacon, animated Firth sailing boats & ferry,
// soaring gull flocks & V-skeins, sculpted dune & heather hummocks, distant beach walkers & golfers, and wildflowers.
// Organic sculpted forms only (no cubes/boxes), instanced/merged for smooth phone performance, strictly outside play.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, perlin2, fbm2 } from './noise.js';
import { SID } from './terrain-core.js';

const P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler();

function mergeColored(parts) {
  const clean = parts.map(({ geo, color, matrix }) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    return g;
  });
  const merged = mergeGeometries(clean, false);
  clean.forEach((g) => g.dispose());
  merged.computeBoundingSphere();
  return merged;
}

function mat4(x, y, z, yaw = 0, sx = 1, sy = 1, sz = 1, pitch = 0, roll = 0) {
  E.set(pitch, yaw, roll, 'YXZ'); Q.setFromEuler(E); P.set(x, y, z); S.set(sx, sy, sz);
  return new THREE.Matrix4().compose(P, Q, S);
}

// Smooth parametric lofted hull (canoe-bow, curved bilge, tapered transom, sheer line; zero boxes).
// Local +Z = aft, -Z = bow, +Y = up.
function loftedHullGeometry(len, beam, depth, { stations = 10, transom = 0.42, bowFlare = 1.15, sheerRise = 0.25 } = {}) {
  const pos = [], idx = [];
  const profile = [
    [0.0, 0.0],    // keel
    [0.42, 0.14],  // lower bilge
    [0.82, 0.45],  // upper bilge
    [1.0, 1.0],    // sheer
    [0.0, 1.04],   // deck crown
  ];
  const ringPts = 9; // port deck->keel->stbd deck + crown
  const rings = [];
  for (let i = 0; i <= stations; i++) {
    const t = i / stations; // 0 = bow, 1 = stern
    const z = -len * 0.5 + t * len;
    // beam envelope: fine pointed bow, fuller midships, gently tapered stern
    let bw;
    if (t < 0.5) bw = Math.sin((t / 0.5) * Math.PI * 0.5) ** 0.85;
    else bw = transom + (1 - transom) * Math.cos(((t - 0.5) / 0.5) * Math.PI * 0.5) ** 0.75;
    const hw = beam * 0.5 * bw;
    const sheer = depth * (1 + sheerRise * ((2 * t - 1) ** 2));
    const flare = t < 0.35 ? bowFlare : 1.0;
    const pts = [];
    // port sheer down to keel, then starboard up to sheer, then deck center
    for (let k = 3; k >= 1; k--) pts.push([-hw * profile[k][0] * (k === 3 ? flare : 1), -depth * 0.35 + sheer * profile[k][1], z]);
    pts.push([0, -depth * 0.35, z]);
    for (let k = 1; k <= 3; k++) pts.push([hw * profile[k][0] * (k === 3 ? flare : 1), -depth * 0.35 + sheer * profile[k][1], z]);
    pts.push([0, -depth * 0.35 + sheer * 1.04, z]); // deck centerline (index 7)
    pts.push([0, -depth * 0.35 + sheer * 1.04, z]); // duplicate for clean loop closure (index 8)
    rings.push(pts);
  }
  for (let i = 0; i <= stations; i++) for (let j = 0; j < ringPts; j++) pos.push(...rings[i][j]);
  for (let i = 0; i < stations; i++) {
    for (let j = 0; j < 7; j++) {
      const a = i * ringPts + j, b = a + 1, c = (i + 1) * ringPts + j, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    // deck triangles (port sheer -> deck center -> stbd sheer)
    const ps0 = i * ringPts + 0, ss0 = i * ringPts + 6, dc0 = i * ringPts + 7;
    const ps1 = (i + 1) * ringPts + 0, ss1 = (i + 1) * ringPts + 6, dc1 = (i + 1) * ringPts + 7;
    idx.push(ps0, dc0, ps1, ps1, dc0, dc1, dc0, ss0, dc1, dc1, ss0, ss1);
  }
  // close transom stern
  const base = stations * ringPts;
  for (let j = 0; j < 6; j++) idx.push(base + 7, base + j, base + j + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Gently billowed cambered triangular sail (multi-segment, catches raking sun cleanly).
function camberedSailGeometry(tack, head, clew, camber = 0.65, segs = 5) {
  const pos = [], idx = [];
  const rows = [];
  for (let i = 0; i <= segs; i++) {
    const v = i / segs; // 0 = foot, 1 = head
    const nCols = Math.max(1, segs - i);
    const luff = [tack[0] + (head[0] - tack[0]) * v, tack[1] + (head[1] - tack[1]) * v, tack[2] + (head[2] - tack[2]) * v];
    const leech = [clew[0] + (head[0] - clew[0]) * v, clew[1] + (head[1] - clew[1]) * v, clew[2] + (head[2] - clew[2]) * v];
    const row = [];
    for (let j = 0; j <= nCols; j++) {
      const u = i === segs ? 0 : j / nCols;
      const belly = Math.sin(u * Math.PI) * Math.sin((1 - v) * Math.PI * 0.85 + 0.15) * camber;
      row.push(pos.length / 3);
      pos.push(luff[0] + (leech[0] - luff[0]) * u + belly, luff[1] + (leech[1] - luff[1]) * u, luff[2] + (leech[2] - luff[2]) * u);
    }
    rows.push(row);
  }
  for (let i = 0; i < segs; i++) {
    const r0 = rows[i], r1 = rows[i + 1];
    for (let j = 0; j < r1.length; j++) {
      idx.push(r0[j], r0[j + 1], r1[j]);
      if (j + 1 < r1.length) idx.push(r0[j + 1], r1[j + 1], r1[j]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Rounded stadium prism (for ferry superstructure decks — smooth curved bow/stern, never a boxy cube).
function stadiumDeckGeometry(len, wid, h, segs = 10, topScale = 0.94) {
  const halfStraight = Math.max(0.1, (len - wid) * 0.5);
  const r = wid * 0.5;
  const ring = [];
  for (let i = 0; i <= segs; i++) { const a = (i / segs) * Math.PI; ring.push([Math.sin(a) * r, -halfStraight - Math.cos(a) * r]); }
  for (let i = 0; i <= segs; i++) { const a = (i / segs) * Math.PI; ring.push([-Math.sin(a) * r, halfStraight + Math.cos(a) * r]); }
  const N = ring.length;
  const pos = [], idx = [];
  for (let i = 0; i < N; i++) pos.push(ring[i][0], 0, ring[i][1]);
  for (let i = 0; i < N; i++) pos.push(ring[i][0] * topScale, h, ring[i][1] * topScale);
  const topCenter = pos.length / 3;
  pos.push(0, h + 0.08, 0);
  for (let i = 0; i < N; i++) {
    const ni = (i + 1) % N;
    const a = i, b = ni, c = N + i, d = N + ni;
    idx.push(a, b, c, b, d, c);
    idx.push(topCenter, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Simple pitched gable cottage (for the lighthouse islet — zero flat box roofs).
function gableCottageGeometry(w, d, wallH, roofH) {
  const hw = w / 2, hd = d / 2, ov = 0.45;
  const wallGeo = new THREE.BufferGeometry();
  const wv = [
    // front & back walls
    -hw, 0, hd, hw, 0, hd, hw, wallH, hd, -hw, 0, hd, hw, wallH, hd, -hw, wallH, hd,
    hw, 0, -hd, -hw, 0, -hd, -hw, wallH, -hd, hw, 0, -hd, -hw, wallH, -hd, hw, wallH, -hd,
    // left & right walls + gable triangles
    -hw, 0, -hd, -hw, 0, hd, -hw, wallH, hd, -hw, 0, -hd, -hw, wallH, hd, -hw, wallH, -hd,
    -hw, wallH, -hd, -hw, wallH, hd, -hw, wallH + roofH, 0,
    hw, 0, hd, hw, 0, -hd, hw, wallH, -hd, hw, 0, hd, hw, wallH, -hd, hw, wallH, hd,
    hw, wallH, hd, hw, wallH, -hd, hw, wallH + roofH, 0,
  ];
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wv, 3));
  wallGeo.computeVertexNormals();
  const roofGeo = new THREE.BufferGeometry();
  const rv = [
    -hw - ov, wallH - 0.25, hd + ov, hw + ov, wallH - 0.25, hd + ov, hw + ov, wallH + roofH, 0,
    -hw - ov, wallH - 0.25, hd + ov, hw + ov, wallH + roofH, 0, -hw - ov, wallH + roofH, 0,
    hw + ov, wallH - 0.25, -hd - ov, -hw - ov, wallH - 0.25, -hd - ov, -hw - ov, wallH + roofH, 0,
    hw + ov, wallH - 0.25, -hd - ov, -hw - ov, wallH + roofH, 0, hw + ov, wallH + roofH, 0,
  ];
  roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(rv, 3));
  roofGeo.computeVertexNormals();
  return { wallGeo, roofGeo };
}

// ---------- shoreline rocks / skerries ----------
function rockGeometry(detail, seed) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const top = new THREE.Color('#8a8478'), mid = new THREE.Color('#5d5a54'), weed = new THREE.Color('#3a3a26'), lichen = new THREE.Color('#b8a46a');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = perlin2(x * 1.7 + seed, z * 1.7 + y) * 0.3 + perlin2(x * 4 + y * 3, z * 4 - seed) * 0.1;
    let yy = y * (1 + n);
    yy = Math.round(yy * 4) / 4 * 0.55 + yy * 0.45;
    pos.setXYZ(i, x * (1 + n), Math.max(-0.6, yy), z * (1 + n * 0.8));
    const k = (yy + 0.6) / 1.6;
    c.copy(weed).lerp(mid, Math.min(1, k * 2)).lerp(top, Math.max(0, k * 1.5 - 0.6));
    const h = Math.abs(Math.sin(x * 91.7 + z * 47.3 + y * 13.1) * 43758.5) % 1;
    if (k > 0.7 && h < 0.18) c.lerp(lichen, 0.6);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

export function makeRocks(data, coastSD, quality) {
  if (!coastSD) return null;
  const max = { low: 140, medium: 520, high: 950 }[quality] ?? 520;
  const rng = mulberry32(77);
  const inner = data.inner;
  const cands = [];
  const sp = 5;
  for (let z = inner.z0 - 500; z < inner.z1 + 300; z += sp) for (let x = inner.x0 - 900; x < inner.x1 + 200; x += sp) {
    const jx = x + (rng() - 0.5) * sp, jz = z + (rng() - 0.5) * sp;
    const d = coastSD(jx, jz);
    if (d < -45 || d > 6) continue;
    const cl = fbm2(jx / 160, jz / 160, 3) + 0.25 * perlin2(jx / 35, jz / 35);
    if (cl < 0.18) continue;
    const w = (cl - 0.18) * 2.2;
    if (rng() > w) continue;
    cands.push(jx, jz, d, cl);
  }
  const total = cands.length / 4;
  const keep = Math.min(1, max / Math.max(1, total));
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const geo = rockGeometry(quality === 'low' ? 0 : 1, 3.1);
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, Math.min(max, total)));
  let n = 0;
  const m = new THREE.Matrix4();
  for (let k = 0; k < total && n < im.count; k++) {
    if (rng() > keep) continue;
    const x = cands[k * 4], z = cands[k * 4 + 1], d = cands[k * 4 + 2];
    const big = rng() < 0.12 ? 2.2 : 1;
    const s = (0.5 + rng() * 1.4) * big * (0.8 + Math.min(1, -d / 30) * 0.6);
    const ground = data.heightAt(x, z);
    const y = Math.max(ground, -0.8) - 0.25 * s;
    m.compose(P.set(x, y, z), Q.setFromEuler(E.set((rng() - 0.5) * 0.25 + 0.12, rng() * 6.28, (rng() - 0.5) * 0.25)), S.set(s * (1.2 + rng()), s * (0.45 + rng() * 0.4), s * (0.9 + rng() * 0.7)));
    im.setMatrixAt(n++, m);
  }
  im.count = n;
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  im.castShadow = quality !== 'low'; im.receiveShadow = true;
  im.name = 'rocks';
  return im;
}

// ---------- offshore islet with lighthouse & rotating evening beacon ----------
export function makeIslet(x, z) {
  const g = new THREE.Group();
  g.name = 'islet';
  const rockMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const geo = rockGeometry(2, 9.4);
  const base = new THREE.Mesh(geo, rockMat);
  base.scale.set(190, 34, 75); base.position.set(0, -3, 0); base.rotation.y = 0.35;
  const hump = new THREE.Mesh(geo, rockMat);
  hump.scale.set(70, 40, 45); hump.position.set(-60, 2, 5); hump.rotation.y = 1.2;
  const knob = new THREE.Mesh(geo, rockMat);
  knob.scale.set(42, 16, 30); knob.position.set(95, -3, -10);
  const grassM = new THREE.MeshLambertMaterial({ color: '#7d8a4c' });
  const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), grassM);
  cap.scale.set(95, 9, 34); cap.position.set(-10, 12, 0); cap.rotation.y = 0.35;
  const white = new THREE.MeshLambertMaterial({ color: '#f1efe8' });
  const darkIron = new THREE.MeshLambertMaterial({ color: '#2b2f33' });
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 3.3, 18, 14), white);
  tower.position.set(-50, 38.5, 4);
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 3.5, 0.9, 14), darkIron);
  gallery.position.set(-50, 47.6, 4);
  const lampMat = new THREE.MeshBasicMaterial({ color: '#fff3c8' });
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 3.0, 12), lampMat);
  lamp.position.set(-50, 49.6, 4);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2.35, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), darkIron);
  dome.position.set(-50, 51.1, 4);
  // Pitched-roof keeper's cottage (non-blocky)
  const { wallGeo, roofGeo } = gableCottageGeometry(15, 7, 4.4, 2.6);
  const cott = new THREE.Mesh(wallGeo, white);
  cott.position.set(-34, 29.2, 6); cott.rotation.y = 0.35;
  const roof = new THREE.Mesh(roofGeo, new THREE.MeshLambertMaterial({ color: '#47505b', side: THREE.DoubleSide }));
  roof.position.set(-34, 29.2, 6); roof.rotation.y = 0.35;
  // Soft rotating lighthouse beam (most visible in golden evening / dusk)
  const beamGroup = new THREE.Group();
  beamGroup.position.set(-50, 49.6, 4);
  const beamMat = new THREE.MeshBasicMaterial({ color: '#ffe5a8', transparent: true, opacity: 0.08, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const coneGeo = new THREE.ConeGeometry(16, 170, 10, 1, true);
  coneGeo.translate(0, -85, 0); coneGeo.rotateZ(Math.PI / 2);
  const beamA = new THREE.Mesh(coneGeo, beamMat);
  const beamB = new THREE.Mesh(coneGeo, beamMat); beamB.rotation.y = Math.PI;
  beamGroup.add(beamA, beamB);
  g.add(base, hump, knob, cap, tower, gallery, lamp, dome, cott, roof, beamGroup);
  g.position.set(x, 0, z);
  g.userData.update = (time, eveningGlow = 0) => {
    beamGroup.rotation.y = time * 0.42;
    beamMat.opacity = 0.03 + eveningGlow * 0.16;
  };
  return g;
}

// ---------- animated sailing boats & Firth of Forth ferry ----------
export function makeSeaTraffic(env, coastSD, quality = 'medium') {
  if (!coastSD) return null;
  const group = new THREE.Group();
  group.name = 'seaTraffic';
  const rng = mulberry32(409);

  // 1) Sculpted sailing yacht geometry (1 merged draw call instanced across the Firth)
  const hullG = loftedHullGeometry(11.5, 3.1, 1.35, { stations: 8, transom: 0.45, sheerRise: 0.28 });
  const mastG = new THREE.CylinderGeometry(0.08, 0.14, 13.5, 6);
  const boomG = new THREE.CylinderGeometry(0.06, 0.07, 4.4, 5);
  const mainSailG = camberedSailGeometry([0, 2.0, -0.4], [0, 14.5, -0.2], [0, 2.1, 4.1], 0.72, 4);
  const jibSailG = camberedSailGeometry([0, 1.8, -5.0], [0, 13.2, -0.5], [0, 2.0, -0.9], 0.46, 3);
  const yachtGeo = mergeColored([
    { geo: hullG, color: '#eef0ec', matrix: mat4(0, 0.2, 0) },
    { geo: mastG, color: '#d8d4c8', matrix: mat4(0, 7.6, -0.4) },
    { geo: boomG, color: '#c4baa8', matrix: mat4(0, 2.0, 1.8, 0, 1, 1, 1, Math.PI / 2) },
    { geo: mainSailG, color: '#f7f3e8' },
    { geo: jibSailG, color: '#f2ece0' },
  ]);
  hullG.dispose(); mastG.dispose(); boomG.dispose(); mainSailG.dispose(); jibSailG.dispose();

  const boatCount = quality === 'low' ? 6 : quality === 'high' ? 13 : 9;
  const boatMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const boatsIM = new THREE.InstancedMesh(yachtGeo, boatMat, boatCount);
  boatsIM.name = 'sailboats';
  boatsIM.frustumCulled = false;

  // Soft translucent V-wake geometry for boats
  const wakeG = new THREE.BufferGeometry();
  wakeG.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0.12, 4.5, -3.4, 0.12, 20, -1.6, 0.12, 20,
    0, 0.12, 4.5, 1.6, 0.12, 20, 3.4, 0.12, 20,
  ], 3));
  wakeG.computeVertexNormals();
  const wakeMat = new THREE.MeshBasicMaterial({ color: '#eef4f2', transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
  const wakesIM = new THREE.InstancedMesh(wakeG, wakeMat, boatCount);
  wakesIM.frustumCulled = false;

  // Subtle muted maritime tints per boat (cream, pale silver-blue, warm ivory, muted tanbark-cream)
  const boatTints = ['#ffffff', '#f5eee0', '#e4ebf0', '#f0dfc8', '#ecebe4', '#e8dfd4'];
  const boats = [];
  const isletX = env?.islet?.e ?? -1450, isletZ = -(env?.islet?.n ?? 2150);
  for (let tries = 0; tries < 200 && boats.length < boatCount; tries++) {
    const bx = -3300 + rng() * 4400;
    const bz = -2700 + rng() * 2050;
    if (coastSD(bx, bz) > -260) continue;
    if (Math.hypot(bx - isletX, bz - isletZ) < 340) continue;
    // Check endpoints of its cruising leg stay well offshore too
    const heading = (rng() < 0.5 ? Math.PI * 0.48 : -Math.PI * 0.52) + (rng() - 0.5) * 0.55;
    const leg = 380 + rng() * 520;
    const ex = bx + Math.sin(heading) * leg, ez = bz - Math.cos(heading) * leg;
    if (coastSD(ex, ez) > -240 || coastSD((bx + ex) * 0.5, (bz + ez) * 0.5) > -240) continue;
    const scale = 1.05 + rng() * 0.65;
    boats.push({ x0: bx, z0: bz, dx: Math.sin(heading), dz: -Math.cos(heading), leg, speed: 3.4 + rng() * 2.8, phase: rng() * 100, scale, yaw: heading });
    boatsIM.setColorAt(boats.length - 1, new THREE.Color(boatTints[boats.length % boatTints.length]));
  }
  boatsIM.count = boats.length;
  wakesIM.count = boats.length;
  if (boatsIM.instanceColor) boatsIM.instanceColor.needsUpdate = true;
  group.add(boatsIM, wakesIM);

  // 2) Sculpted Firth of Forth Ferry (smooth curved hull + stadium decks + tapered funnel + wake)
  const fHull = loftedHullGeometry(116, 18.5, 7.6, { stations: 12, transom: 0.62, bowFlare: 1.18, sheerRise: 0.22 });
  const fStripe = stadiumDeckGeometry(102, 17.6, 1.3, 10, 0.99);
  const fDeck1 = stadiumDeckGeometry(78, 15.6, 4.4, 10, 0.96);
  const fDeck2 = stadiumDeckGeometry(54, 13.0, 3.6, 10, 0.94);
  const fBridge = stadiumDeckGeometry(18, 12.2, 2.9, 8, 0.88);
  const fGlass = stadiumDeckGeometry(16, 12.5, 1.25, 8, 0.94);
  const fFunnelBase = new THREE.CylinderGeometry(2.5, 3.3, 6.2, 12);
  const fFunnelTop = new THREE.CylinderGeometry(2.4, 2.55, 1.7, 12);
  const fMast = new THREE.CylinderGeometry(0.18, 0.35, 9.5, 6);
  const fDome = new THREE.SphereGeometry(1.05, 10, 8);
  const fBoat = new THREE.CapsuleGeometry(0.7, 3.2, 3, 6);
  const ferryGeo = mergeColored([
    { geo: fHull, color: '#1f3142', matrix: mat4(0, 1.2, 0) },
    { geo: fStripe, color: '#ebe6da', matrix: mat4(0, 5.4, 2) },
    { geo: fDeck1, color: '#f0ece2', matrix: mat4(0, 6.5, 6) },
    { geo: fDeck2, color: '#e8e3d6', matrix: mat4(0, 10.7, 4) },
    { geo: fBridge, color: '#f2eee4', matrix: mat4(0, 14.1, -13) },
    { geo: fGlass, color: '#273846', matrix: mat4(0, 15.1, -14.2) },
    { geo: fFunnelBase, color: '#b44838', matrix: mat4(0, 16.8, 11, 0, 0.72, 1, 1.35, 0.14) },
    { geo: fFunnelTop, color: '#283038', matrix: mat4(0, 20.4, 11.5, 0, 0.72, 1, 1.35, 0.14) },
    { geo: fMast, color: '#dcd8cc', matrix: mat4(0, 20.5, -13) },
    { geo: fDome, color: '#f4f2ec', matrix: mat4(0, 17.6, -6) },
    { geo: fBoat, color: '#d46b32', matrix: mat4(-7.5, 11.8, 8, 0, 1, 1, 1, Math.PI / 2) },
    { geo: fBoat, color: '#d46b32', matrix: mat4(7.5, 11.8, 8, 0, 1, 1, 1, Math.PI / 2) },
  ]);
  [fHull, fStripe, fDeck1, fDeck2, fBridge, fGlass, fFunnelBase, fFunnelTop, fMast, fDome, fBoat].forEach((g) => g.dispose());

  const ferryGroup = new THREE.Group();
  ferryGroup.name = 'ferry';
  const ferryMesh = new THREE.Mesh(ferryGeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  ferryGroup.add(ferryMesh);

  // Soft ferry wake ribbon
  const fwG = new THREE.BufferGeometry();
  fwG.setAttribute('position', new THREE.Float32BufferAttribute([
    -6, 0.25, 56, -24, 0.25, 290, 24, 0.25, 290,
    -6, 0.25, 56, 24, 0.25, 290, 6, 0.25, 56,
  ], 3));
  fwG.computeVertexNormals();
  const ferryWake = new THREE.Mesh(fwG, new THREE.MeshBasicMaterial({ color: '#eef5f3', transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide }));
  ferryGroup.add(ferryWake);

  // Gentle wispy smoke puffs drifting aft from the funnel
  const puffs = [];
  const puffGeo = new THREE.IcosahedronGeometry(1, 1);
  for (let i = 0; i < 4; i++) {
    const pm = new THREE.MeshBasicMaterial({ color: '#d8dee4', transparent: true, opacity: 0.18, depthWrite: false });
    const mesh = new THREE.Mesh(puffGeo, pm);
    ferryGroup.add(mesh);
    puffs.push({ mesh, mat: pm, phase: i / 4 });
  }
  group.add(ferryGroup);

  const m = new THREE.Matrix4();
  const ferryCenterZ = -2550;
  function update(time, wx, wz, windSpeed) {
    const heelBase = Math.min(0.24, 0.05 + windSpeed * 0.015);
    for (let i = 0; i < boats.length; i++) {
      const b = boats[i];
      // Smooth back-and-forth tack along its channel leg so boats stay continuously visible on the Firth
      const u = ((time * b.speed + b.phase * 15) % (b.leg * 2));
      const fwd = u <= b.leg;
      const dist = fwd ? u : b.leg * 2 - u;
      const yaw = fwd ? b.yaw : b.yaw + Math.PI;
      const bx = b.x0 + b.dx * dist, bz = b.z0 + b.dz * dist;
      const bob = Math.sin(time * 1.15 + b.phase) * 0.14;
      const pitch = Math.sin(time * 0.9 + b.phase * 1.7) * 0.04;
      const roll = (fwd ? 1 : -1) * heelBase + Math.cos(time * 1.05 + b.phase) * 0.05;
      m.compose(P.set(bx, bob, bz), Q.setFromEuler(E.set(pitch, -yaw, roll, 'YXZ')), S.setScalar(b.scale));
      boatsIM.setMatrixAt(i, m);
      m.compose(P.set(bx, 0, bz), Q.setFromEuler(E.set(0, -yaw, 0)), S.setScalar(b.scale));
      wakesIM.setMatrixAt(i, m);
    }
    boatsIM.instanceMatrix.needsUpdate = true;
    wakesIM.instanceMatrix.needsUpdate = true;

    // Ferry glides steadily along the Firth shipping lane (looping smoothly across 6.4 km)
    const span = 6400;
    const fx = -3400 + ((time * 9.5 + 1600) % span);
    const fz = ferryCenterZ + Math.sin(fx * 0.0007) * 140;
    const dyaw = Math.atan2(1, -Math.cos(fx * 0.0007) * 0.098);
    ferryGroup.position.set(fx, Math.sin(time * 0.55) * 0.22, fz);
    ferryGroup.rotation.set(Math.sin(time * 0.45) * 0.008, -dyaw, Math.cos(time * 0.6) * 0.012);
    for (const pf of puffs) {
      const a = (time * 0.18 + pf.phase) % 1;
      pf.mesh.position.set(a * 6, 21.5 + a * 11, 11.5 + a * 44);
      const sc = 2.2 + a * 7.5;
      pf.mesh.scale.set(sc * 1.1, sc * 0.72, sc * 1.4);
      pf.mat.opacity = Math.sin(a * Math.PI) * 0.22;
    }
  }
  update(0, 1, 0, 4);
  return { group, update };
}

// ---------- sculpted dune & heather hummocks (outside play, organic domes only) ----------
export function makeDuneHummocks(data, coastSD, quality = 'medium') {
  if (!coastSD) return null;
  const max = { low: 70, medium: 170, high: 280 }[quality] ?? 170;
  const rng = mulberry32(311);
  const { W, H, cls, inner, heightAt } = data;
  const safeOutsidePlay = (x, z) => {
    const i0 = Math.floor(x - inner.x0), j0 = Math.floor(z - inner.z0);
    if (i0 < 24 || j0 < 24 || i0 >= W - 24 || j0 >= H - 24) return false;
    const c = cls[j0 * W + i0];
    if (c !== SID.DUNE && c !== SID.OOB && c !== SID.DEEP) return false;
    // Keep at least 22 m clear of mown play (fairway, green, fringe, tee, semi, bunker)
    for (const [dx, dz] of [[0, -22], [0, 22], [-22, 0], [22, 0], [-16, -16], [16, -16], [-16, 16], [16, 16]]) {
      const k = (j0 + dz) * W + (i0 + dx);
      const nc = cls[k];
      if (nc >= SID.SEMI && nc <= SID.BUNKER) return false;
    }
    return true;
  };

  // Sculpted organic dome geometry (smoothly flattened, zero blocky edges)
  const geo = new THREE.IcosahedronGeometry(1, quality === 'low' ? 1 : 2);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const baseC = new THREE.Color('#d8c89c'), topC = new THREE.Color('#aeb28e');
  const tmpC = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
    const n = perlin2(vx * 1.9 + 2.1, vz * 1.9 - 1.4) * 0.22;
    vy = vy < 0 ? vy * 0.25 : Math.pow(vy, 0.88) * (0.72 + n);
    pos.setXYZ(i, vx * (1.1 + n * 0.6), vy, vz * (0.85 + n * 0.5));
    tmpC.copy(baseC).lerp(topC, Math.max(0, Math.min(1, vy * 1.4)));
    col[i * 3] = tmpC.r; col[i * 3 + 1] = tmpC.g; col[i * 3 + 2] = tmpC.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();

  const cands = [];
  const sp = 18;
  for (let z = inner.z0 + 28; z < inner.z1 - 28; z += sp) {
    for (let x = inner.x0 + 28; x < inner.x1 - 28; x += sp) {
      const jx = x + (rng() - 0.5) * sp, jz = z + (rng() - 0.5) * sp;
      if (!safeOutsidePlay(jx, jz)) continue;
      const cd = coastSD(jx, jz);
      const isCoastDune = cd > 14 && cd < 175;
      if (!isCoastDune && rng() > 0.35) continue;
      cands.push(jx, jz, isCoastDune ? 1 : 0);
    }
  }
  const total = cands.length / 3;
  if (!total) { geo.dispose(); return null; }
  const keep = Math.min(1, max / total);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const im = new THREE.InstancedMesh(geo, mat, Math.min(max, total));
  im.name = 'duneHummocks';
  const tints = {
    dune: [new THREE.Color('#ece4ce'), new THREE.Color('#dce0cc'), new THREE.Color('#e6d9b6')],
    heather: [new THREE.Color('#c2a5c8'), new THREE.Color('#d8c89c'), new THREE.Color('#b6b28c')],
  };
  let n = 0;
  const m = new THREE.Matrix4();
  for (let k = 0; k < total && n < im.count; k++) {
    if (rng() > keep) continue;
    const x = cands[k * 3], z = cands[k * 3 + 1], isDune = cands[k * 3 + 2] === 1;
    const y = heightAt(x, z) - 0.25;
    const rx = isDune ? 3.2 + rng() * 5.2 : 1.8 + rng() * 2.8;
    const ry = isDune ? 0.9 + rng() * 1.9 : 0.45 + rng() * 0.75;
    const rz = isDune ? 2.4 + rng() * 4.0 : 1.6 + rng() * 2.4;
    m.compose(P.set(x, y, z), Q.setFromEuler(E.set(0, rng() * 6.28, 0)), S.set(rx, ry, rz));
    im.setMatrixAt(n, m);
    const pal = isDune ? tints.dune : tints.heather;
    im.setColorAt(n, pal[(rng() * pal.length) | 0]);
    n++;
  }
  im.count = n;
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.computeBoundingSphere();
  im.receiveShadow = true;
  im.castShadow = quality === 'high';
  return im;
}

// ---------- coastal birdlife: continuous soaring gulls + high V-skein ----------
export function makeGulls(quality) {
  const nGulls = quality === 'low' ? 10 : quality === 'high' ? 24 : 16;
  const nSkein = quality === 'low' ? 7 : quality === 'high' ? 15 : 11;
  // Curved gull silhouette: tapered body + inner & outer bent wing panels (zero boxy primitives)
  const pos = [
    // body
    0, 0.02, -0.38,  0, 0.05, 0.42,  0.09, 0, 0.04,
    0, 0.02, -0.38, -0.09, 0, 0.04,  0, 0.05, 0.42,
    // right inner wing (rises gently)
    0.06, 0.02, -0.08,  0.48, 0.14, 0.04,  0.06, 0.01, 0.18,
    0.48, 0.14, 0.04,   0.48, 0.12, 0.19,  0.06, 0.01, 0.18,
    // right outer wing (sweeps gracefully back and tapers)
    0.48, 0.14, 0.04,   0.98, 0.06, 0.28,  0.48, 0.12, 0.19,
    // left inner wing
    -0.06, 0.02, -0.08, -0.06, 0.01, 0.18, -0.48, 0.14, 0.04,
    -0.48, 0.14, 0.04,  -0.06, 0.01, 0.18, -0.48, 0.12, 0.19,
    // left outer wing
    -0.48, 0.14, 0.04,  -0.48, 0.12, 0.19, -0.98, 0.06, 0.28,
  ];
  const tip = [
    0, 0, 0, 0, 0, 0,
    0, 0.45, 0, 0.45, 0.45, 0,
    0.45, 1, 0.45,
    0, 0, 0.45, 0.45, 0, 0.45,
    0.45, 0.45, 1,
  ];
  const col = [];
  for (let i = 0; i < tip.length; i++) {
    const k = tip[i];
    // crisp pale mantle, dark charcoal-slate wingtips (herring gull)
    col.push(0.88 - k * 0.58, 0.89 - k * 0.58, 0.90 - k * 0.54);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('tip', new THREE.Float32BufferAttribute(tip, 1));
  g.computeVertexNormals();

  const uniforms = { uTime: { value: 0 } };
  const makeBirdMat = (tint = '#ffffff', speed = 6.5) => {
    const mat = new THREE.MeshBasicMaterial({ color: tint, vertexColors: true, side: THREE.DoubleSide, fog: true });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uniforms.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; attribute float tip;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float ph = float(gl_InstanceID) * 1.43;
          float glide = smoothstep(-0.15, 0.55, sin(uTime * 0.55 + ph * 1.7));
          float flap = sin(uTime * ${speed.toFixed(1)} + ph) * (0.25 + 0.75 * glide);
          transformed.y += (abs(transformed.x) * 0.42 + tip * 0.24) * flap;`);
    };
    return mat;
  };

  const group = new THREE.Group();
  group.name = 'birdlife';
  const gullsIM = new THREE.InstancedMesh(g, makeBirdMat('#ffffff', 6.4), nGulls);
  gullsIM.frustumCulled = false; gullsIM.name = 'gulls';
  const skeinIM = new THREE.InstancedMesh(g, makeBirdMat('#4a5360', 7.8), nSkein);
  skeinIM.frustumCulled = false; skeinIM.name = 'skein';
  group.add(gullsIM, skeinIM);

  const rng = mulberry32(19);
  const wheelCount = Math.floor(nGulls * 0.55);
  const wheelers = [];
  for (let i = 0; i < wheelCount; i++) {
    wheelers.push({
      radius: 36 + rng() * 58,
      ang0: rng() * Math.PI * 2,
      omega: (0.14 + rng() * 0.12) * (rng() < 0.5 ? 1 : -1),
      alt: 22 + rng() * 28,
      scale: 1.05 + rng() * 0.35,
      ox: (rng() - 0.5) * 90,
      oz: (rng() - 0.5) * 90,
    });
  }
  const passOffs = [];
  for (let i = wheelCount; i < nGulls; i++) {
    passOffs.push(new THREE.Vector3((rng() - 0.5) * 20, (rng() - 0.5) * 6, (rng() - 0.5) * 16 + (i - wheelCount) * 2.2));
  }

  const origin = new THREE.Vector3(), vel = new THREE.Vector3();
  const anchor = new THREE.Vector3();
  let hasAnchor = false, cycle = -1;
  const skOrigin = new THREE.Vector3(), skVel = new THREE.Vector3();
  let skCycle = -1;
  const m = new THREE.Matrix4(), fwd = new THREE.Vector3(), right = new THREE.Vector3();

  function update(time, camera) {
    uniforms.uTime.value = time;
    if (!camera) return;
    camera.getWorldDirection(fwd); fwd.y = 0;
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
    fwd.normalize();
    right.set(-fwd.z, 0, fwd.x);

    // Keep soaring coastal wheelers anchored ~130 m ahead-and-seaward of the player (re-anchors smoothly on hole change)
    if (!hasAnchor || anchor.distanceTo(camera.position) > 260) {
      anchor.copy(camera.position).addScaledVector(fwd, 130);
      anchor.y = Math.max(26, camera.position.y + 12);
      hasAnchor = true;
    }
    for (let i = 0; i < wheelCount; i++) {
      const w = wheelers[i];
      const a = w.ang0 + time * w.omega;
      const cx = anchor.x + w.ox + Math.cos(a) * w.radius;
      const cz = anchor.z + w.oz + Math.sin(a) * w.radius;
      const cy = anchor.y + w.alt + Math.sin(time * 0.45 + i) * 3.5;
      const vx = -Math.sin(a) * w.omega, vz = Math.cos(a) * w.omega;
      const yaw = Math.atan2(-vx, -vz);
      const bank = (w.omega > 0 ? -0.34 : 0.34) + Math.sin(time * 0.6 + i) * 0.08;
      m.compose(P.set(cx, cy, cz), Q.setFromEuler(E.set(0, yaw, bank)), S.setScalar(w.scale));
      gullsIM.setMatrixAt(i, m);
    }

    // Passing links flock (new pass every 44 s)
    const T = 44, c = Math.floor(time / T), ph = time - c * T;
    if (c !== cycle) {
      cycle = c;
      const side = c % 2 ? 1 : -1;
      const dist = 85 + (c * 37 % 70);
      origin.copy(camera.position).addScaledVector(fwd, dist).addScaledVector(right, -side * 145);
      origin.y = camera.position.y + 20 + (c * 13 % 20);
      vel.copy(right).multiplyScalar(side * 9.5).addScaledVector(fwd, 1.8);
    }
    const pYaw = Math.atan2(-vel.x, -vel.z);
    for (let k = 0; k < passOffs.length; k++) {
      const i = wheelCount + k;
      const o = passOffs[k];
      if (ph > 38) { m.makeScale(0, 0, 0); gullsIM.setMatrixAt(i, m); continue; }
      const wob = Math.sin(time * 0.75 + i) * 1.4;
      P.copy(origin).addScaledVector(vel, ph);
      P.x += o.x * Math.cos(pYaw) + o.z * Math.sin(pYaw);
      P.z += -o.x * Math.sin(pYaw) + o.z * Math.cos(pYaw);
      P.y += o.y + wob;
      const s = 1.15 + (k % 3) * 0.14;
      m.compose(P, Q.setFromEuler(E.set(0, pYaw, Math.sin(time * 0.55 + i) * 0.22)), S.setScalar(s));
      gullsIM.setMatrixAt(i, m);
    }
    gullsIM.instanceMatrix.needsUpdate = true;

    // High distant V-formation skein crossing the sky every 68 s
    const ST = 68, sc = Math.floor((time + 22) / ST), sph = (time + 22) - sc * ST;
    if (sc !== skCycle) {
      skCycle = sc;
      const side = sc % 2 ? -1 : 1;
      skOrigin.copy(camera.position).addScaledVector(fwd, 320 + (sc * 53 % 160)).addScaledVector(right, -side * 340);
      skOrigin.y = camera.position.y + 78 + (sc * 19 % 34);
      skVel.copy(right).multiplyScalar(side * 15).addScaledVector(fwd, -1.5);
    }
    const skVis = sph < 52;
    skeinIM.visible = skVis;
    if (skVis) {
      const syaw = Math.atan2(-skVel.x, -skVel.z);
      const cs = Math.cos(syaw), sn = Math.sin(syaw);
      for (let i = 0; i < nSkein; i++) {
        const rank = Math.ceil(i / 2);
        const wing = i === 0 ? 0 : (i % 2 ? 1 : -1);
        const lx = wing * rank * 5.2 + Math.sin(time * 0.6 + i) * 0.8;
        const lz = rank * 4.4; // trail behind leader (+z is aft)
        P.copy(skOrigin).addScaledVector(skVel, sph);
        P.x += lx * cs + lz * sn; P.z += -lx * sn + lz * cs;
        P.y += Math.sin(time * 0.8 + i * 0.7) * 0.6;
        m.compose(P, Q.setFromEuler(E.set(0, syaw, 0)), S.setScalar(1.65));
        skeinIM.setMatrixAt(i, m);
      }
      skeinIM.instanceMatrix.needsUpdate = true;
    }
  }
  return { mesh: group, update };
}

// ---------- distant walkers (beach & village) & golfers on other holes (never blocks active shot) ----------
function makePersonGeometry() {
  // Smooth organic silhouette: tapered capsules & spheres (zero cubes/boxes)
  const legL = new THREE.CapsuleGeometry(0.068, 0.72, 2, 6);
  const legR = new THREE.CapsuleGeometry(0.068, 0.72, 2, 6);
  const torso = new THREE.CapsuleGeometry(0.165, 0.42, 3, 8);
  const armL = new THREE.CapsuleGeometry(0.052, 0.48, 2, 6);
  const armR = new THREE.CapsuleGeometry(0.052, 0.48, 2, 6);
  const head = new THREE.SphereGeometry(0.115, 8, 6);
  const cap = new THREE.CylinderGeometry(0.12, 0.125, 0.055, 8);
  const g = mergeColored([
    { geo: legL, color: '#8f8874', matrix: mat4(-0.10, 0.42, 0.03, 0, 1, 1, 1, 0.08) },
    { geo: legR, color: '#8f8874', matrix: mat4(0.10, 0.42, -0.03, 0, 1, 1, 1, -0.08) },
    { geo: torso, color: '#ffffff', matrix: mat4(0, 1.12, 0, 0, 1.15, 1, 0.78) },
    { geo: armL, color: '#ffffff', matrix: mat4(-0.22, 1.06, -0.03, 0, 1, 1, 1, -0.14, 0.1) },
    { geo: armR, color: '#ffffff', matrix: mat4(0.22, 1.06, 0.03, 0, 1, 1, 1, 0.14, -0.1) },
    { geo: head, color: '#dfb896', matrix: mat4(0, 1.62, 0) },
    { geo: cap, color: '#555248', matrix: mat4(0, 1.71, -0.01, 0, 1, 1, 1.12) },
  ]);
  [legL, legR, torso, armL, armR, head, cap].forEach((x) => x.dispose());
  return g;
}

function makeBagGeometry() {
  const body = new THREE.CylinderGeometry(0.11, 0.095, 0.88, 7);
  const clubs = new THREE.CylinderGeometry(0.09, 0.06, 0.24, 6);
  const g = mergeColored([
    { geo: body, color: '#2b3b4c', matrix: mat4(0, 0.5, 0, 0, 1, 1, 1, 0.28) },
    { geo: clubs, color: '#c4c7cc', matrix: mat4(0, 1.0, 0.13, 0, 1, 1, 1, 0.28) },
  ]);
  body.dispose(); clubs.dispose();
  return g;
}

function makeDogGeometry() {
  const body = new THREE.CapsuleGeometry(0.13, 0.36, 2, 6);
  const head = new THREE.SphereGeometry(0.11, 7, 6);
  const tail = new THREE.CapsuleGeometry(0.035, 0.22, 2, 5);
  const leg = new THREE.CapsuleGeometry(0.038, 0.22, 2, 5);
  const g = mergeColored([
    { geo: body, color: '#7a5c3c', matrix: mat4(0, 0.34, 0, 0, 1, 1, 1, Math.PI / 2) },
    { geo: head, color: '#6b4e32', matrix: mat4(0, 0.44, -0.3) },
    { geo: tail, color: '#7a5c3c', matrix: mat4(0, 0.44, 0.3, 0, 1, 1, 1, -0.7) },
    { geo: leg, color: '#6b4e32', matrix: mat4(-0.08, 0.15, -0.16) },
    { geo: leg, color: '#6b4e32', matrix: mat4(0.08, 0.15, -0.16) },
    { geo: leg, color: '#6b4e32', matrix: mat4(-0.08, 0.15, 0.16) },
    { geo: leg, color: '#6b4e32', matrix: mat4(0.08, 0.15, 0.16) },
  ]);
  [body, head, tail, leg].forEach((x) => x.dispose());
  return g;
}

export function makeDistantPeople(data, holes, coastSD, env, quality = 'medium') {
  if (!holes || holes.length < 2) return null;
  const rng = mulberry32(823);
  const { heightAt } = data;
  const actors = []; // { kind: 'walker'|'golfer', holeIdx, x0, z0, x1, z1, speed, phase, pauseFrac, color, hasBag, dogOffset }
  const palette = ['#2a3b56', '#2e4d3a', '#643238', '#6e607b', '#8f7444', '#445562', '#7e4a38', '#3c4a48'];

  const distToHole = (x, z, h) => {
    let best = 1e9;
    const pts = h.pathPoints || [];
    for (let i = 0; i < pts.length; i++) best = Math.min(best, Math.hypot(x - pts[i].x, z - pts[i].z));
    if (h.green?.center) best = Math.min(best, Math.hypot(x - h.green.center.x, z - h.green.center.z));
    return best;
  };
  const farFromAllHoles = (x, z, minD) => holes.every((h) => distToHole(x, z, h) > minD);

  // 1) Beach walkers strolling leisurely along the wide coastal strand (strictly far from every hole)
  if (coastSD) {
    const nBeach = quality === 'low' ? 3 : quality === 'high' ? 7 : 5;
    for (let tries = 0; tries < 240 && actors.length < nBeach; tries++) {
      const bx = data.inner.x0 - 200 + rng() * (data.inner.x1 - data.inner.x0 + 300);
      const bz = data.inner.z0 - 180 + rng() * 680;
      const cd = coastSD(bx, bz);
      if (cd < 6 || cd > 22) continue;
      if (!farFromAllHoles(bx, bz, 72)) continue;
      // Tangent along coastline via gradient
      const gx = coastSD(bx + 6, bz) - coastSD(bx - 6, bz);
      const gz = coastSD(bx, bz + 6) - coastSD(bx, bz - 6);
      const gl = Math.hypot(gx, gz) || 1;
      const tx = -gz / gl, tz = gx / gl;
      const leg = 55 + rng() * 65;
      const ex = bx + tx * leg, ez = bz + tz * leg;
      const cd2 = coastSD(ex, ez);
      if (cd2 < 5 || cd2 > 26 || !farFromAllHoles(ex, ez, 72)) continue;
      const col = palette[(rng() * palette.length) | 0];
      actors.push({ kind: 'walker', holeIdx: -1, x0: bx, z0: bz, x1: ex, z1: ez, speed: 0.95 + rng() * 0.35, phase: rng() * 100, pauseFrac: 0.08, color: col, hasBag: false, hasDog: actors.length < (quality === 'low' ? 1 : 2) });
      // Add a walking companion on half of them
      if (actors.length < nBeach && rng() < 0.55) {
        actors.push({ kind: 'walker', holeIdx: -1, x0: bx + (gx / gl) * 1.4, z0: bz + (gz / gl) * 1.4, x1: ex + (gx / gl) * 1.4, z1: ez + (gz / gl) * 1.4, speed: actors[actors.length - 1].speed, phase: actors[actors.length - 1].phase + 0.4, pauseFrac: 0.08, color: palette[(rng() * palette.length) | 0], hasBag: false, hasDog: false });
      }
    }
  }

  // 2) Village lane walkers (east of the village dry-stone dyke, outside OOB)
  if (env?.villageE != null && quality !== 'low') {
    const vx = env.villageE + 11.5;
    const zMax = Math.min(440, (env.villageZ1 ?? 500) - 30);
    if (zMax > 180) {
      actors.push({ kind: 'walker', holeIdx: -1, x0: vx, z0: 150, x1: vx + 1, z1: Math.min(265, zMax), speed: 1.05, phase: 12, pauseFrac: 0.1, color: palette[2], hasBag: false, hasDog: false });
      if (zMax > 330) actors.push({ kind: 'walker', holeIdx: -1, x0: vx + 0.5, z0: 270, x1: vx - 0.5, z1: zMax, speed: 0.95, phase: 47, pauseFrac: 0.1, color: palette[5], hasBag: false, hasDog: false });
    }
  }

  // 3) Distant golfers strolling along other holes (automatically hidden when near the active hole!)
  const nGolfers = quality === 'low' ? 4 : quality === 'high' ? 10 : 8;
  let addedG = 0;
  for (let hi = 0; hi < holes.length && addedG < nGolfers; hi++) {
    if (hi % 2 !== 1 && holes.length > 6) continue;
    const h = holes[hi];
    const pts = h.pathPoints;
    if (!pts || pts.length < 2) continue;
    const a = pts[0], b = pts[pts.length - 1];
    const p0x = a.x + (b.x - a.x) * 0.38, p0z = a.z + (b.z - a.z) * 0.38;
    const p1x = a.x + (b.x - a.x) * 0.72, p1z = a.z + (b.z - a.z) * 0.72;
    const col1 = palette[(hi * 3) % palette.length];
    const phase = rng() * 100;
    actors.push({ kind: 'golfer', holeIdx: hi, x0: p0x, z0: p0z, x1: p1x, z1: p1z, speed: 1.05 + rng() * 0.25, phase, pauseFrac: 0.28, color: col1, hasBag: true, hasDog: false });
    addedG++;
    if (addedG < nGolfers) {
      actors.push({ kind: 'golfer', holeIdx: hi, x0: p0x + 3.2, z0: p0z - 2.6, x1: p1x + 2.8, z1: p1z - 2.2, speed: 1.05, phase: phase + 1.2, pauseFrac: 0.28, color: palette[(hi * 3 + 2) % palette.length], hasBag: true, hasDog: false });
      addedG++;
    }
  }

  if (!actors.length) return null;
  const group = new THREE.Group();
  group.name = 'distantPeople';
  const personGeo = makePersonGeometry();
  const personMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const peopleIM = new THREE.InstancedMesh(personGeo, personMat, actors.length);
  peopleIM.frustumCulled = false;
  peopleIM.castShadow = quality === 'high';
  peopleIM.receiveShadow = true;
  actors.forEach((a, i) => peopleIM.setColorAt(i, new THREE.Color(a.color)));
  if (peopleIM.instanceColor) peopleIM.instanceColor.needsUpdate = true;
  group.add(peopleIM);

  const bagActors = actors.map((a, i) => (a.hasBag ? i : -1)).filter((i) => i >= 0);
  const dogActors = actors.map((a, i) => (a.hasDog ? i : -1)).filter((i) => i >= 0);
  const bagsIM = bagActors.length ? new THREE.InstancedMesh(makeBagGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true }), bagActors.length) : null;
  const dogsIM = dogActors.length ? new THREE.InstancedMesh(makeDogGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true }), dogActors.length) : null;
  if (bagsIM) { bagsIM.frustumCulled = false; group.add(bagsIM); }
  if (dogsIM) { dogsIM.frustumCulled = false; group.add(dogsIM); }

  let activeHoleIdx = 0;
  const hidden = new Uint8Array(actors.length);
  function refreshVisibility() {
    const ah = holes[activeHoleIdx];
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      if (a.kind === 'golfer') {
        const mx = (a.x0 + a.x1) * 0.5, mz = (a.z0 + a.z1) * 0.5;
        hidden[i] = (a.holeIdx === activeHoleIdx || !ah || distToHole(mx, mz, ah) < 115 || distToHole(a.x0, a.z0, ah) < 105 || distToHole(a.x1, a.z1, ah) < 105) ? 1 : 0;
      } else {
        hidden[i] = 0;
      }
    }
  }
  refreshVisibility();

  const m = new THREE.Matrix4();
  const posCache = actors.map(() => ({ x: 0, y: 0, z: 0, yaw: 0, vis: false, walking: false }));
  function update(time) {
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      if (hidden[i]) {
        m.makeScale(0, 0, 0);
        peopleIM.setMatrixAt(i, m);
        posCache[i].vis = false;
        continue;
      }
      const len = Math.max(10, Math.hypot(a.x1 - a.x0, a.z1 - a.z0));
      const walkT = len / a.speed;
      const pauseT = walkT * a.pauseFrac;
      const halfCycle = walkT + pauseT;
      const cyc = (time + a.phase * 7) % (halfCycle * 2);
      const fwd = cyc < halfCycle;
      const localT = fwd ? cyc : cyc - halfCycle;
      const walking = localT < walkT;
      const frac = walking ? localT / walkT : 1;
      const t = fwd ? frac : 1 - frac;
      const x = a.x0 + (a.x1 - a.x0) * t;
      const z = a.z0 + (a.z1 - a.z0) * t;
      const y = heightAt(x, z);
      const dx = (a.x1 - a.x0) * (fwd ? 1 : -1), dz = (a.z1 - a.z0) * (fwd ? 1 : -1);
      const yaw = Math.atan2(-dx, -dz);
      const bob = walking ? Math.abs(Math.sin(time * 5.2 + i)) * 0.06 : 0;
      const sway = walking ? Math.sin(time * 5.2 + i) * 0.045 : 0;
      m.compose(P.set(x, y + bob, z), Q.setFromEuler(E.set(0, yaw, sway)), S.setScalar(1.02));
      peopleIM.setMatrixAt(i, m);
      posCache[i].x = x; posCache[i].y = y; posCache[i].z = z; posCache[i].yaw = yaw; posCache[i].vis = true; posCache[i].walking = walking;
    }
    peopleIM.instanceMatrix.needsUpdate = true;

    if (bagsIM) {
      for (let k = 0; k < bagActors.length; k++) {
        const c = posCache[bagActors[k]];
        if (!c.vis) { m.makeScale(0, 0, 0); bagsIM.setMatrixAt(k, m); continue; }
        const rx = Math.cos(c.yaw) * 0.34, rz = -Math.sin(c.yaw) * 0.34;
        m.compose(P.set(c.x + rx, c.y + 0.04, c.z + rz), Q.setFromEuler(E.set(0, c.yaw, 0)), S.setScalar(1));
        bagsIM.setMatrixAt(k, m);
      }
      bagsIM.instanceMatrix.needsUpdate = true;
    }
    if (dogsIM) {
      for (let k = 0; k < dogActors.length; k++) {
        const c = posCache[dogActors[k]];
        if (!c.vis) { m.makeScale(0, 0, 0); dogsIM.setMatrixAt(k, m); continue; }
        const side = Math.sin(time * 0.65 + k * 2) * 3.2 + 2.4;
        const ahead = Math.cos(time * 0.5 + k) * 2.5 + 2.2;
        const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
        const rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
        const dx = c.x + fx * ahead + rx * side;
        const dz = c.z + fz * ahead + rz * side;
        const dy = heightAt(dx, dz) + Math.abs(Math.sin(time * 9.5 + k)) * 0.09;
        m.compose(P.set(dx, dy, dz), Q.setFromEuler(E.set(0, c.yaw + Math.sin(time * 0.8 + k) * 0.35, 0)), S.setScalar(1));
        dogsIM.setMatrixAt(k, m);
      }
      dogsIM.instanceMatrix.needsUpdate = true;
    }
  }
  update(0);
  return {
    group,
    setActiveHole(i) { activeHoleIdx = i; refreshVisibility(); },
    update,
  };
}

// ---------- wildflowers (near camera) ----------
export function flowerGeometry() {
  const pos = [], col = [], rng = mulberry32(31);
  const stem = [0.35, 0.45, 0.22];
  for (let k = 0; k < 5; k++) {
    const cx = (rng() - 0.5) * 0.5, cz = (rng() - 0.5) * 0.5, h = 0.1 + rng() * 0.18, r = 0.035 + rng() * 0.02;
    pos.push(cx - 0.006, 0, cz, cx + 0.006, 0, cz, cx, h, cz);
    col.push(...stem, ...stem, ...stem);
    for (let a = 0; a < 2; a++) {
      const an = a * Math.PI / 2 + rng();
      const dx = Math.cos(an) * r, dz = Math.sin(an) * r;
      pos.push(cx - dx, h, cz - dz, cx + dx, h, cz + dz, cx - dz * 0.6, h + r * 0.6, cz + dx * 0.6);
      pos.push(cx - dx, h, cz - dz, cx + dz * 0.6, h - r * 0.3, cz - dx * 0.6, cx + dx, h, cz + dz);
      for (let q = 0; q < 6; q++) col.push(1, 1, 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((v, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

export const FLOWER_COLORS = {
  trefoil: new THREE.Color('#f2cc2e'), daisy: new THREE.Color('#f6f3ea'), thrift: new THREE.Color('#e795b5'),
  harebell: new THREE.Color('#8b8ee0'), heather: new THREE.Color('#a463a8'), ragwort: new THREE.Color('#f5b81c'),
};
export { SID };
