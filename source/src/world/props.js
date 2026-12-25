// Props: flag, tee markers, hole furniture, gorse, marram tufts, clubhouse, village.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, perlin2 } from './noise.js';
import { SID } from './terrain-core.js';
import { flowerGeometry, FLOWER_COLORS } from './scenery.js';
import { makeBuildings as makeArtBuildings, ArtBuilder, makeArtMaterial, MAT } from './buildings.js';

// ---------- merge helper ----------
export class PartBuilder {
  constructor() { this.parts = []; }
  add(geo, color, matrix) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    this.parts.push(g);
    return this;
  }
  build() {
    if (!this.parts.length) return null;
    const g = mergeGeometries(this.parts, false);
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    g.computeBoundingSphere();
    return g;
  }
}
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), E = new THREE.Euler();
function mat(x, y, z, yaw = 0, sx = 1, sy = 1, sz = 1, pitch = 0, roll = 0) {
  E.set(pitch, yaw, roll, 'YXZ'); Q.setFromEuler(E); P.set(x, y, z); S.set(sx, sy, sz);
  return new THREE.Matrix4().compose(P, Q, S);
}
// gable roof prism: ridge along X, width w (x), depth d (z), height h; base at y=0
function gableRoof(w, d, h, over = 0.35) {
  const hw = w / 2 + over, hd = d / 2 + over;
  const v = [
    // slopes
    -hw, 0, hd, hw, 0, hd, hw, h, 0, -hw, 0, hd, hw, h, 0, -hw, h, 0,
    hw, 0, -hd, -hw, 0, -hd, -hw, h, 0, hw, 0, -hd, -hw, h, 0, hw, h, 0,
    // gables
    -hw + over, 0, -hd + over, -hw + over, 0, hd - over, -hw + over, h - over * 0.7, 0,
    hw - over, 0, hd - over, hw - over, 0, -hd + over, hw - over, h - over * 0.7, 0,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
const SPH = new THREE.SphereGeometry(0.5, 10, 6);

export const TEE_COLORS = { championship: '#2f5bd8', white: '#f4f4f0', yellow: '#f2cf2b', red: '#d8342c' };

// ---------- flag + cup ----------
function makeFarFlagTexture(color = '#e8262c', flipLeft = false) {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 256;
  const c = cv.getContext('2d');
  // Crisp painted scarlet golf pennant & striped pole centered at x=128 (left or right fluttering)
  // so pole foot always sits dead-center on the cup with zero sprite winding flip.
  c.clearRect(0, 0, 256, 256);
  if (flipLeft) { c.translate(256, 0); c.scale(-1, 1); }
  const px = 128;
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = 'rgba(18, 32, 24, 0.72)';
  c.lineWidth = 13;
  c.beginPath(); c.moveTo(px, 242); c.lineTo(px, 26); c.stroke();
  const segs = 6, y0 = 26, y1 = 240, sh = (y1 - y0) / segs;
  for (let i = 0; i < segs; i++) {
    c.strokeStyle = i % 2 ? '#e0352c' : '#fcfbf6';
    c.lineWidth = 7.5;
    c.beginPath(); c.moveTo(px, y0 + i * sh); c.lineTo(px, y0 + (i + 1) * sh); c.stroke();
  }
  c.fillStyle = '#fcfbf6'; c.strokeStyle = 'rgba(18, 32, 24, 0.72)'; c.lineWidth = 3.5;
  c.beginPath(); c.arc(px, 22, 7.5, 0, Math.PI * 2); c.fill(); c.stroke();
  c.beginPath();
  c.moveTo(px + 3, 28);
  c.quadraticCurveTo(px + 58, 34, px + 114, 52);
  c.quadraticCurveTo(px + 98, 70, px + 108, 92);
  c.quadraticCurveTo(px + 54, 90, px + 3, 104);
  c.closePath();
  c.fillStyle = color; c.fill();
  c.strokeStyle = 'rgba(255, 250, 238, 0.90)'; c.lineWidth = 4; c.stroke();
  c.strokeStyle = 'rgba(18, 32, 24, 0.55)'; c.lineWidth = 2.2; c.stroke();
  c.fillStyle = 'rgba(255, 235, 210, 0.26)';
  c.beginPath();
  c.moveTo(px + 8, 36); c.quadraticCurveTo(px + 48, 41, px + 92, 55);
  c.quadraticCurveTo(px + 52, 55, px + 8, 60); c.closePath(); c.fill();

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function makeFlag(sharedUniforms = null, color = '#ee282d') {
  const group = new THREE.Group();
  group.name = 'pinFlag';
  const pb = new PartBuilder();
  const H = 2.45;
  for (let i = 0; i < 6; i++) pb.add(new THREE.CylinderGeometry(0.022, 0.025, H / 6, 8), i % 2 ? '#df342c' : '#fcfbf5', mat(0, H / 12 + (i * H) / 6, 0));
  pb.add(SPH, '#fcfbf5', mat(0, H + 0.03, 0, 0, 0.075, 0.075, 0.075));
  const poleMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: new THREE.Color('#221f1c') });
  const pole = new THREE.Mesh(pb.build(), poleMat);
  pole.castShadow = true;
  group.add(pole);
  const cloth = new THREE.PlaneGeometry(0.80, 0.52, 16, 6);
  cloth.translate(0.40, H - 0.27, 0);
  const uniforms = sharedUniforms || { uTime: { value: 0 }, uWave: { value: 0.5 } };
  const cm = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, emissive: new THREE.Color(color).multiplyScalar(0.55) });
  cm.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uWave;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float k = position.x / 0.80;
        transformed.z += sin(position.x * 8.5 - uTime * (4.0 + 8.0 * uWave)) * 0.075 * k * (0.35 + uWave);
        transformed.y -= (1.0 - uWave) * k * k * 0.22;
        transformed.x -= (1.0 - uWave) * k * 0.10;`);
  };
  const flag = new THREE.Mesh(cloth, cm);
  flag.castShadow = true;
  group.add(flag);

  // Far-distance painted flag sprite: cleanly replaces the 3D flag beyond ~95 m with a
  // crisp wind-aligned painted scarlet pennant so it is effortless to spot at 390 px wide
  // from any tee (par 3, 4 or 5) with zero double-flag ghosting.
  const farTexR = makeFarFlagTexture(color, false);
  const farTexL = makeFarFlagTexture(color, true);
  const farMat = farTexR ? new THREE.SpriteMaterial({ map: farTexR, transparent: true, opacity: 0, fog: false, depthTest: true, depthWrite: false }) : null;
  const farSprite = farMat ? new THREE.Sprite(farMat) : null;
  if (farSprite) {
    farSprite.center.set(0.5, 14 / 256); // centered pole foot anchored dead on the cup
    farSprite.position.set(0, 0.02, 0);
    farSprite.visible = false;
    farSprite.renderOrder = 7;
    group.add(farSprite);
  }

  const _camRight = new THREE.Vector3();
  const update = (camera, windDir = 0) => {
    if (!camera) {
      group.rotation.y = Math.PI / 2 - windDir;
      group.scale.setScalar(1);
      pole.visible = true; flag.visible = true;
      if (farSprite) farSprite.visible = false;
      return;
    }
    const dist = camera.position.distanceTo(group.position);
    // Keep exact 1:1 scale near the green (< 30 m); gently boost 3D flag up to 95 m before clean handoff
    const s = dist <= 30 ? 1 : Math.min(2.1, 1 + (dist - 30) * 0.015);
    group.scale.setScalar(s);
    group.rotation.y = Math.PI / 2 - windDir;

    // Clean, ghost-free handoff at ~85-105 m: 3D flag close up, wind-aligned painted pennant from afar
    if (farSprite && farMat) {
      const k = Math.max(0, Math.min(1, (dist - 82) / 22));
      const useFar = k >= 0.5;
      pole.visible = !useFar;
      flag.visible = !useFar;
      farSprite.visible = useFar;
      if (useFar) {
        farMat.opacity = Math.min(0.98, 0.72 + k * 0.26);
        // Align painted pennant left/right with real screen-space wind direction
        _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
        const windCross = Math.sin(windDir) * _camRight.x - Math.cos(windDir) * _camRight.z;
        const wantTex = windCross < -0.12 ? farTexL : farTexR;
        if (farMat.map !== wantTex) { farMat.map = wantTex; farMat.needsUpdate = true; }
        // Distance-compensated world height -> crisp, refined ~36-42 px tall at 390 px wide from any tee
        const worldH = Math.max(4.6, Math.min(22, dist * 0.048));
        farSprite.scale.setScalar(worldH / s);
      }
    }
  };

  // cup
  const cupG = new THREE.Group();
  const liner = new THREE.Mesh(new THREE.RingGeometry(0.054, 0.068, 24), new THREE.MeshLambertMaterial({ color: '#f2f2ee', polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.054, 24), new THREE.MeshBasicMaterial({ color: '#141a10', polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
  liner.rotation.x = hole.rotation.x = -Math.PI / 2;
  cupG.add(liner, hole);
  cupG.position.y = 0.004;
  return { group, flag, cup: cupG, uniforms, update };
}

// ---------- tee markers, hole furniture, signs ----------
function makeSignAtlas(holes) {
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 512;
  const c = cv.getContext('2d');
  c.fillStyle = '#20462c'; c.fillRect(0, 0, 1024, 512);
  const cw = 1024 / 6, ch = 512 / 3;
  holes.forEach((h, i) => {
    const x = (i % 6) * cw, y = Math.floor(i / 6) * ch;
    c.fillStyle = '#20462c'; c.fillRect(x, y, cw, ch);
    c.strokeStyle = '#e8d9a0'; c.lineWidth = 5; c.strokeRect(x + 7, y + 7, cw - 14, ch - 14);
    c.fillStyle = '#f5eccc'; c.textAlign = 'center';
    c.font = 'bold 64px Georgia, serif'; c.fillText(String(h.number), x + cw / 2, y + 74);
    c.font = '17px Georgia, serif'; c.fillText(h.name.slice(0, 16), x + cw / 2, y + 104);
    c.font = 'bold 20px Georgia, serif'; c.fillText(`Par ${h.par}  ·  ${h.yards.white || h.yards[Object.keys(h.yards)[0]]} yds`, x + cw / 2, y + 138);
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function makeHoleFurniture(holes, heightAt, teeSets, data = null) {
  const pb = new ArtBuilder();
  const signPos = [], signUV = [], signIdx = [];
  let sv = 0;
  const WOOD = '#8a6a4a', WOOD_D = '#5e4631', IRON = '#2a2f2c', GREEN = '#1f5a36';
  // a slatted timber bench with cast-iron ends, centred at (x,z), facing yaw
  const bench = (x, z, yaw) => {
    const y = heightAt(x, z), c = Math.cos(yaw), s = Math.sin(yaw);
    const L = (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
    let p;
    for (let k = 0; k < 3; k++) { p = L(0, 0.44, -0.16 + k * 0.13); pb.add(BOX, WOOD, mat(p[0], p[1], p[2], yaw, 1.7, 0.035, 0.11), MAT.WOOD); }
    for (let k = 0; k < 2; k++) { p = L(0, 0.62 + k * 0.16, -0.26 - k * 0.03); pb.add(BOX, WOOD, mat(p[0], p[1], p[2], yaw, 1.7, 0.1, 0.03, -0.18), MAT.WOOD); }
    for (const sd of [-0.78, 0.78]) {
      p = L(sd, 0.22, 0.12); pb.add(BOX, IRON, mat(p[0], p[1], p[2], yaw, 0.05, 0.44, 0.05), 0);
      p = L(sd, 0.4, -0.24); pb.add(BOX, IRON, mat(p[0], p[1], p[2], yaw, 0.05, 0.8, 0.05, -0.12), 0);
      p = L(sd, 0.42, -0.04); pb.add(BOX, IRON, mat(p[0], p[1], p[2], yaw, 0.05, 0.05, 0.46), 0);
      p = L(sd, 0.6, 0.06); pb.add(BOX, IRON, mat(p[0], p[1], p[2], yaw, 0.05, 0.04, 0.3), 0);
    }
  };
  // classic paddle ball washer with a towel, and a litter bin beside it
  const washer = (x, z, yaw) => {
    const y = heightAt(x, z);
    pb.add(CYL, GREEN, mat(x, y + 0.48, z, 0, 0.06, 0.96, 0.06), 0);
    pb.add(BOX, GREEN, mat(x, y + 1.06, z, yaw, 0.24, 0.26, 0.16), 0);
    pb.add(CYL, '#c9c9c0', mat(x, y + 1.24, z, 0, 0.025, 0.14, 0.025), 0);
    pb.add(SPH, '#d8d4c8', mat(x, y + 1.32, z, 0, 0.05, 0.05, 0.05), 0);
    pb.add(BOX, '#e9e6dc', mat(x + Math.cos(yaw) * 0.13, y + 0.86, z - Math.sin(yaw) * 0.13, yaw, 0.04, 0.34, 0.14), 0);
    const bx = x + Math.cos(yaw) * 0.7, bz = z - Math.sin(yaw) * 0.7, by = heightAt(bx, bz);
    pb.add(CYL, '#2b4a33', mat(bx, by + 0.38, bz, 0, 0.42, 0.76, 0.42), 0);
    pb.add(CYL, '#1b2a20', mat(bx, by + 0.77, bz, 0, 0.44, 0.03, 0.44), 0);
  };
  // yardage post: square timber post with a coloured cap and a white band
  const post = (x, z, color) => {
    const y = heightAt(x, z);
    pb.add(BOX, '#ece9df', mat(x, y + 0.3, z, 0.3, 0.11, 0.6, 0.11), MAT.WOOD);
    pb.add(BOX, color, mat(x, y + 0.64, z, 0.3, 0.13, 0.09, 0.13), 0);
  };
  const along = (path, distFromEnd) => {
    let rem = distFromEnd;
    for (let i = path.length - 1; i > 0; i--) {
      const a = path[i - 1], b = path[i], L = Math.hypot(b.x - a.x, b.z - a.z);
      if (rem <= L) { const k = 1 - rem / L; return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, ux: (b.x - a.x) / L, uz: (b.z - a.z) / L }; }
      rem -= L;
    }
    return null;
  };
  holes.forEach((h, hi) => {
    // tee markers: painted balls on a short spike
    for (const s of teeSets) {
      const t = h.tees[s]; if (!t) continue;
      const box = h.teeBoxes.find((b) => b.sets.includes(s)) || h.teeBoxes[0];
      const lx = box.uz, lz = -box.ux; // left vector
      for (const sd of [-1, 1]) {
        const x = t.x + lx * sd * (box.halfW - 1.3), z = t.z + lz * sd * (box.halfW - 1.3);
        const y = heightAt(x, z);
        pb.add(SPH, TEE_COLORS[s] || '#ffffff', mat(x, y + 0.08, z, 0, 0.16, 0.14, 0.16), 0);
      }
    }
    // furniture at the back tee box
    const box = h.teeBoxes[0];
    const ux = box.ux, uz = box.uz, lx = uz, lz = -ux;
    const yaw = Math.atan2(ux, -uz); // facing down the hole
    const bx = box.x - ux * (box.halfL - 2), bz = box.z - uz * (box.halfL - 2);
    // sign on the left: two timber posts, a framed board
    const sx = bx + lx * (box.halfW + 3.2), sz = bz + lz * (box.halfW + 3.2), sy = heightAt(sx, sz);
    pb.add(BOX, WOOD_D, mat(sx + lx * 0.4, sy + 0.62, sz + lz * 0.4, yaw, 0.09, 1.24, 0.09), MAT.WOOD);
    pb.add(BOX, WOOD_D, mat(sx - lx * 0.4, sy + 0.62, sz - lz * 0.4, yaw, 0.09, 1.24, 0.09), MAT.WOOD);
    pb.add(BOX, '#3d2c1f', mat(sx + ux * 0.03, sy + 1.3, sz + uz * 0.03, yaw, 0.98, 0.72, 0.07), MAT.WOOD);
    pb.add(BOX, '#3d2c1f', mat(sx + ux * 0.03, sy + 1.7, sz + uz * 0.03, yaw, 1.06, 0.06, 0.12), MAT.WOOD);
    {
      const cx = sx - ux * 0.04, cz = sz - uz * 0.04, cy = sy + 1.3;
      const hwv = 0.44, hhv = 0.3;
      const col = hi % 6, row = Math.floor(hi / 6);
      const u0 = col / 6, u1 = (col + 1) / 6, v1 = 1 - row / 3, v0 = 1 - (row + 1) / 3;
      const rx = -lx, rz = -lz;
      const pts = [[-hwv, -hhv, u0, v0], [hwv, -hhv, u1, v0], [hwv, hhv, u1, v1], [-hwv, hhv, u0, v1]];
      for (const [a, b, u, v] of pts) { signPos.push(cx + rx * a, cy + b, cz + rz * a); signUV.push(u, v); }
      signIdx.push(sv, sv + 1, sv + 2, sv, sv + 2, sv + 3);
      sv += 4;
    }
    washer(sx + ux * 1.7, sz + uz * 1.7, yaw);
    // bench on the right, angled to look down the hole
    bench(bx - lx * (box.halfW + 3.6) + ux * 1.5, bz - lz * (box.halfW + 3.6) + uz * 1.5, yaw + Math.PI * 0.9);
    // yardage posts at 200 / 150 / 100 yards from the middle of the green, just off the right edge of the fairway
    if (data && h.par > 3 && h.path) {
      const gp = { x: h.green.x, z: h.green.z };
      const path = [...h.path.slice(0, -1), gp];
      for (const [yd, c] of [[200, '#2f5bd8'], [150, '#f2f2ee'], [100, '#d8342c']]) {
        const q = along(path, yd * 0.9144);
        if (!q) continue;
        const rxv = -q.uz, rzv = q.ux; // right of the line of play
        for (let o = 8; o < 45; o += 1) {
          const x = q.x + rxv * o, z = q.z + rzv * o, c2 = data.sidAt(x, z);
          if (c2 !== SID.FAIRWAY && c2 !== SID.SEMI) { if (c2 === SID.ROUGH || c2 === SID.DEEP) post(x + rxv * 1.5, z + rzv * 1.5, c); break; }
        }
      }
    }
  });
  const g = pb.build();
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(g, makeArtMaterial());
  mesh.castShadow = true; mesh.receiveShadow = true;
  group.add(mesh);
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(signPos, 3));
  sg.setAttribute('uv', new THREE.Float32BufferAttribute(signUV, 2));
  sg.setIndex(signIdx);
  sg.computeVertexNormals();
  const sm = new THREE.Mesh(sg, new THREE.MeshLambertMaterial({ map: makeSignAtlas(holes), side: THREE.DoubleSide }));
  group.add(sm);
  group.name = 'holeFurniture';
  return group;
}

// ---------- gorse (instanced) ----------
// Soft, pillowy Scottish links gorse clumps: rounded organic dark-green foliage cushions with a
// gentle dusting of warm yellow blossom that stays soft dark green (never black specks) on far hills.
function gorseGeometry(detail = 1, lumps = 3, seed = 9, isFar = false) {
  const rng = mulberry32(seed);
  const L = [{ x: 0, z: 0, r: isFar ? 1.12 : 1.0, h: isFar ? 0.92 : 1.0 }];
  for (let i = 1; i < lumps; i++) {
    const a = rng() * 6.283, d = (isFar ? 0.55 : 0.48) + rng() * 0.42;
    L.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r: (isFar ? 0.65 : 0.52) + rng() * 0.34, h: 0.56 + rng() * 0.36 });
  }
  const foot = new THREE.Color('#25391e'), dark = new THREE.Color('#2f4823'), mid = new THREE.Color('#3b5629'), top = new THREE.Color('#4c6a31');
  const tmp = new THREE.Color();
  const parts = [];
  for (const l of L) {
    const g = new THREE.IcosahedronGeometry(1, detail);
    const pos = g.attributes.position, nrm = new Float32Array(pos.count * 3);
    const col = new Float32Array(pos.count * 3), bl = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      // Smooth billowing foliage cushions (zero spiky/blocky shards)
      const wx = x * l.r + l.x, wz = z * l.r + l.z;
      const n = perlin2(wx * 2.0 + y * 1.2, wz * 2.0 - y) * 0.24 + perlin2(wx * 4.8 + y * 3.2, wz * 4.8) * (isFar ? 0.06 : 0.11);
      const r = 1 + n;
      let yy = y * r;
      if (yy < -0.18) yy = -0.18 + (yy + 0.18) * 0.25;
      const px = l.x + x * r * l.r, py = (yy * 0.80 + 0.28) * l.h * l.r, pz = l.z + z * r * l.r;
      pos.setXYZ(i, px, py, pz);
      // Soft upward-biased foliage normals so bush crowns & flanks catch sky light instead of crushing dark
      const ox = px * 0.72, oy = py + (isFar ? 0.55 : 0.28), oz = pz * 0.72, ol = Math.hypot(ox, oy, oz) || 1;
      nrm[i * 3] = ox / ol; nrm[i * 3 + 1] = oy / ol; nrm[i * 3 + 2] = oz / ol;
      const hk = Math.max(0, Math.min(1, py / (0.92 * l.h * l.r + 0.06)));
      tmp.copy(foot).lerp(dark, Math.min(1, hk * 2.0)).lerp(mid, Math.max(0, hk * 1.5 - 0.35)).lerp(top, Math.max(0, hk - 0.55) * 1.4 + n * 0.30);
      const bloom = perlin2(px * 2.1 + 7.0 + seed, pz * 2.1 - py * 1.2);
      bl[i] = hk > 0.28 ? Math.max(0, Math.min(1, (bloom + 0.32) * 1.85)) * Math.min(1, (hk - 0.28) * 2.8) : 0;
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aBloom', new THREE.BufferAttribute(bl, 1));
    g.deleteAttribute('uv');
    parts.push(g);
  }
  const g = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  // Blend mostly soft dome normals with gentle spray facets so clumps read soft and organic at all ranges
  const soft = g.attributes.normal.array.slice();
  g.computeVertexNormals();
  const nn = g.attributes.normal.array;
  const softW = isFar ? 0.84 : 0.68;
  const facW = 1 - softW;
  for (let i = 0; i < nn.length; i += 3) {
    const x = soft[i] * softW + nn[i] * facW, y = soft[i + 1] * softW + nn[i + 1] * facW, z = soft[i + 2] * softW + nn[i + 2] * facW, l = Math.hypot(x, y, z) || 1;
    nn[i] = x / l; nn[i + 1] = y / l; nn[i + 2] = z / l;
  }
  g.computeBoundingSphere();
  return g;
}

// Smooth painterly gorse shading: continuous organic foliage variation (zero voxel blocks) with a
// subtle sprinkling of warm yellow flowers and sky-tinted shadow bounce so distant clumps read as
// soft dark green mounds with a touch of yellow, never black specks.
function makeGorseMaterial() {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aBloom; varying float vBloom; varying vec3 vLP; varying float vSeed; varying vec3 vWN; varying float vCamD;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vBloom = aBloom; vLP = position;
        #ifdef USE_INSTANCING
          vSeed = fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.291);
          vec4 gwp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
          vWN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
        #else
          vSeed = 0.5;
          vec4 gwp = modelMatrix * vec4(transformed, 1.0);
          vWN = normalize(mat3(modelMatrix) * objectNormal);
        #endif
        vCamD = length(cameraPosition - gwp.xyz);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vBloom; varying vec3 vLP; varying float vSeed; varying vec3 vWN; varying float vCamD;
float gh(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float gnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(gh(i), gh(i + vec3(1,0,0)), f.x), mix(gh(i + vec3(0,1,0)), gh(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(gh(i + vec3(0,0,1)), gh(i + vec3(1,0,1)), f.x), mix(gh(i + vec3(0,1,1)), gh(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec3 q = vLP * 6.0 + vSeed * 19.0;
        float fw = length(fwidth(q));
        float k = 1.0 - smoothstep(0.6, 1.8, fw);
        float s1 = gnoise(q);
        float s2 = gnoise(q * 0.45 + 4.3);
        // Soft painterly dark-green foliage variation (continuous noise, never crushing to black)
        float cl = gnoise(vLP * 2.2 + vSeed * 7.0);
        diffuseColor.rgb *= mix(0.92, 0.78 + 0.30 * cl, k);
        // Natural Scottish gorse blossom: gentle warm butter-yellow clusters on upper sunlit crowns
        float amt = clamp(vBloom * (0.45 + 0.70 * vSeed), 0.0, 1.0);
        vec3 fl = mix(vec3(0.96, 0.80, 0.20), vec3(0.88, 0.66, 0.14), s2);
        float on = smoothstep(0.66 - amt * 0.26, 0.82 - amt * 0.20, s1) * smoothstep(0.08, 0.32, amt);
        vec3 near = mix(diffuseColor.rgb * (0.86 + 0.24 * s2), fl, on * 0.84);
        // Far clumps: soft dark olive-green cushions with a tasteful dusting of yellow on upper crowns
        float crown = smoothstep(0.28, 0.88, clamp(vWN.y, 0.0, 1.0));
        float farYel = amt * (0.14 + 0.26 * crown);
        vec3 farBase = mix(diffuseColor.rgb * vec3(0.94, 1.02, 0.90), fl * 0.92, farYel);
        diffuseColor.rgb = mix(farBase, near, k);
      }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      {
        // Calibrated soft sky-bounce keeps distant gorse soft dark green (never pitch-black specks, never bright lime)
        float skyF = 0.5 + 0.5 * clamp(vWN.y, -1.0, 1.0);
        float farK = smoothstep(65.0, 260.0, vCamD);
        vec3 skyFill = mix(vec3(0.24, 0.30, 0.24), vec3(0.46, 0.52, 0.44), skyF);
        reflectedLight.indirectDiffuse += diffuseColor.rgb * skyFill * mix(0.36, 0.56, farK);
      }`);
  };
  mat.customProgramCacheKey = () => 'gullane-gorse4';
  return mat;
}

// Bushes are grouped into square cells, one InstancedMesh each, so cells outside the view are culled and distant
// cells use a much simpler bush. Medium/high also draw the bushes round the camera with a detailed geometry.
const GORSE_CELL = 170;
export function makeGorse(data, quality) {
  const max = { low: 1800, medium: 4500, high: 7000 }[quality] || 4500;
  const { W, cls, inner, heightAt } = data;
  const rng = mulberry32(123);
  const cands = [];
  const sp = 3.4;
  for (let z = inner.z0 + 1; z < inner.z1 - 1; z += sp) {
    for (let x = inner.x0 + 1; x < inner.x1 - 1; x += sp) {
      const jx = x + (rng() - 0.5) * sp, jz = z + (rng() - 0.5) * sp;
      const i = Math.floor(jx - inner.x0), j = Math.floor(jz - inner.z0);
      if (cls[j * W + i] !== SID.GORSE) continue;
      // keep bushes off the edge of the gorse area a little
      cands.push(jx, jz);
    }
  }
  const total = cands.length / 2;
  const keep = Math.min(1, max / Math.max(1, total));
  const buckets = new Map();
  let n = 0;
  for (let k = 0; k < total && n < max; k++) {
    if (rng() > keep) continue;
    const x = cands[k * 2], z = cands[k * 2 + 1];
    const s = 0.95 + rng() * 1.15;
    const y = heightAt(x, z) - 0.25 * s;
    const m = new THREE.Matrix4().compose(P.set(x, y, z), Q.setFromEuler(E.set((rng() - 0.5) * 0.12, rng() * 6.28, (rng() - 0.5) * 0.12)), S.set(s * (0.85 + rng() * 0.6), s * (0.62 + rng() * 0.52), s * (0.85 + rng() * 0.6)));
    const key = `${Math.floor(x / GORSE_CELL)},${Math.floor(z / GORSE_CELL)}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(...m.elements);
    n++;
  }
  const mat = makeGorseMaterial();
  // near: detailed 3-lump cushions; far: soft organic 2-lump cushions (no spiky black shards or dark cast blobs)
  const nearR = { low: 0, medium: 110, high: 160 }[quality] ?? 110;
  const simpleD = { low: 200, medium: 380, high: 600 }[quality] ?? 380;
  const farGeo = gorseGeometry(1, 2, 13, true), simpleGeo = gorseGeometry(0, 2, 13, true);
  const near = new THREE.InstancedMesh(gorseGeometry(1, 3, 9, false), mat, Math.max(1, nearR ? Math.min(n, quality === 'high' ? 900 : 500) : 1));
  near.count = 0;
  near.castShadow = quality !== 'low'; near.receiveShadow = true; near.frustumCulled = false; near.name = 'gorse';
  const group = new THREE.Group(); group.name = 'gorseGroup'; group.add(near);
  const cells = [...buckets.values()].map((list) => {
    const arr = new Float32Array(list), count = arr.length / 16;
    const mesh = new THREE.InstancedMesh(farGeo, mat, count);
    mesh.instanceMatrix.array.set(arr);
    mesh.castShadow = false; mesh.receiveShadow = true; mesh.name = 'gorseFar';
    mesh.computeBoundingSphere(); // over every bush; the bushes moved to `near` only ever shrink it
    group.add(mesh);
    return { arr, count, mesh, c: mesh.boundingSphere.center, r: mesh.boundingSphere.radius, split: false };
  });
  let lx = 1e9, lz = 1e9;
  function update(cam) {
    if (Math.hypot(cam.x - lx, cam.z - lz) < 12) return;
    lx = cam.x; lz = cam.z;
    let a = 0;
    const r2 = nearR * nearR;
    for (const cell of cells) {
      const d = Math.hypot(cell.c.x - cam.x, cell.c.z - cam.z) - cell.r;
      cell.mesh.geometry = d > simpleD ? simpleGeo : farGeo;
      const split = nearR > 0 && d < nearR;
      if (!split && !cell.split) continue; // nothing to move in or out: the buffer on the GPU stays as it is
      const { arr, count, mesh } = cell;
      let b = 0;
      for (let i = 0; i < count; i++) {
        const o = i * 16, dx = arr[o + 12] - cam.x, dz = arr[o + 14] - cam.z;
        const bush = arr.subarray(o, o + 16);
        if (dx * dx + dz * dz < r2 && a < near.instanceMatrix.count) near.instanceMatrix.array.set(bush, 16 * a++);
        else mesh.instanceMatrix.array.set(bush, 16 * b++);
      }
      mesh.count = b; mesh.visible = b > 0; mesh.instanceMatrix.needsUpdate = true;
      cell.split = split;
    }
    if (a || near.count) near.instanceMatrix.needsUpdate = true;
    near.count = a; near.visible = a > 0;
  }
  update({ x: 0, z: 0 });
  return { group, update, count: n, geometries: [farGeo, simpleGeo] };
}

// ---------- marram / fescue tufts (instanced, wind sway) ----------
// A clump of curved, tapering blades (2 segments each, 3 triangles, drawn double-sided). Blades are dark at the
// root and bleach toward the tip; a few are dried straw. Heights are in local units (the sway shader uses y).
function tuftGeometry(baseHex = '#7a7a46', tipHex = '#d9c68e', nb = 7, hMin = 0.55, hVar = 0.45, opts = {}) {
  const { lean = 0.45, spread = 0.1, width = 0.035, seed = 5, dry = 0.25, dryHex = '#e2cf98', greenHex = null, lite = false } = opts;
  const pos = [], col = [];
  const rng = mulberry32(seed);
  const base = new THREE.Color(baseHex), tip = new THREE.Color(tipHex), dryC = new THREE.Color(dryHex);
  const grn = greenHex ? new THREE.Color(greenHex) : null;
  const root = base.clone().multiplyScalar(0.5), c1 = new THREE.Color(), c2 = new THREE.Color();
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2 + rng() * 0.9;
    const rr = Math.sqrt(rng()) * spread;
    const bx = Math.cos(a) * rr, bz = Math.sin(a) * rr;
    const da = a + (rng() - 0.5) * 1.2;
    const dx = Math.cos(da), dz = Math.sin(da);
    const ln = lean * (0.4 + rng() * 0.9);
    const h = hMin + rng() * hVar, w = width * (0.7 + 0.6 * rng());
    const px = -dz * w, pz = dx * w;
    const mx = bx + dx * ln * h * 0.3, mz = bz + dz * ln * h * 0.3, my = h * 0.55;
    const tx = bx + dx * ln * h, tz = bz + dz * ln * h, ty = h * (1 - ln * 0.25);
    const r = rng();
    c2.copy(r < dry ? dryC : (grn && r > 1 - dry * 0.6 ? grn : tip)).multiplyScalar(0.84 + rng() * 0.32);
    c1.copy(base).lerp(c2, 0.35);
    const R = [root.r, root.g, root.b], B = [c1.r, c1.g, c1.b], T = [c2.r, c2.g, c2.b];
    if (lite) {
      // one tapered triangle per blade (for distance)
      pos.push(bx - px * 1.4, 0, bz - pz * 1.4, bx + px * 1.4, 0, bz + pz * 1.4, tx, ty, tz);
      col.push(...R, ...R, ...T);
      continue;
    }
    pos.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, mx + px * 0.7, my, mz + pz * 0.7);
    pos.push(bx - px, 0, bz - pz, mx + px * 0.7, my, mz + pz * 0.7, mx - px * 0.7, my, mz - pz * 0.7);
    pos.push(mx - px * 0.7, my, mz - pz * 0.7, mx + px * 0.7, my, mz + pz * 0.7, tx, ty, tz);
    col.push(...R, ...R, ...B, ...R, ...B, ...B, ...B, ...B, ...T);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((v, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

// Grass sway with gusts that visibly travel downwind across the links.
export function makeSwayMaterial(uniforms) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec2 uWindVec;')
      .replace('#include <color_vertex>', `#include <color_vertex>
      #ifdef USE_INSTANCING
        vec2 ip = instanceMatrix[3].xz;
      #else
        vec2 ip = vec2(0.0);
      #endif
        float wl = length(uWindVec);
        vec2 wd = uWindVec / max(wl, 1e-4);
        float gph = dot(ip, wd) * 0.05 - uTime * 2.2 + sin(dot(ip, vec2(-wd.y, wd.x)) * 0.025) * 2.5;
        float gust = pow(0.5 + 0.5 * sin(gph), 4.0);
        float hy = position.y;
        #ifdef USE_COLOR
          vColor.rgb *= 1.0 + gust * 0.35 * hy * (0.4 + wl);
        #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float flutter = sin(uTime * 5.7 + ip.x * 1.9 + ip.y * 1.3) * 0.18;
        float bend = wl * (0.55 + gust * 1.5 + flutter);
        transformed.xz += wd * hy * hy * bend;
        transformed.y -= hy * hy * bend * 0.35;`);
  };
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh) => {
    prev(sh);
    // blades are lit like the ground they grow from: never flip the normal on back faces
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);');
  };
  mat.customProgramCacheKey = () => 'gullane-sway3';
  return mat;
}

export function makeTufts(data, quality, uniforms) {
  const max = { low: 0, medium: 3500, high: 9000 }[quality] ?? 3500;
  if (!max) return null;
  const { W, cls, inner, heightAt } = data;
  const rng = mulberry32(321);
  const cands = [];
  const sp = 2.2;
  for (let z = inner.z0 + 1; z < inner.z1 - 1; z += sp) for (let x = inner.x0 + 1; x < inner.x1 - 1; x += sp) {
    const jx = x + (rng() - 0.5) * sp, jz = z + (rng() - 0.5) * sp;
    const c = cls[Math.floor(jz - inner.z0) * W + Math.floor(jx - inner.x0)];
    if (c === SID.DUNE) cands.push(jx, jz, 1);
  }
  const total = cands.length / 3;
  const keep = Math.min(1, max / Math.max(1, total));
  const mat = makeSwayMaterial(uniforms);
  const im = new THREE.InstancedMesh(tuftGeometry('#7d8460', '#c9c9a4', 13, 0.6, 0.5, { lean: 0.3, spread: 0.18, width: 0.022, seed: 8, dry: 0.3, dryHex: '#ddd0a0', lite: true }), mat, Math.min(max, total) + 1);
  im.userData.mat = mat;
  let n = 0;
  const m = new THREE.Matrix4();
  for (let k = 0; k < total && n < im.count; k++) {
    if (rng() > keep) continue;
    const x = cands[k * 3], z = cands[k * 3 + 1], s = cands[k * 3 + 2] * (0.8 + rng() * 0.6);
    m.compose(P.set(x, heightAt(x, z) - 0.03, z), Q.setFromEuler(E.set(0, rng() * 6.28, 0)), S.set(s, s * (0.8 + rng() * 0.5), s));
    im.setMatrixAt(n++, m);
  }
  im.count = n;
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  im.name = 'tufts';
  return im;
}

// ---------- clubhouse + village ----------
// Clubhouse, village houses, the kirk, dry-stone dykes and village trees live in buildings.js
// (one merged mesh with a procedural masonry / harl / slate / pantile material). Placed from env.houses, env.village, env.kirk and env.clubhouse.
export function makeBuildings(env, heightAt, data = null, quality = 'medium') { return makeArtBuildings(env, heightAt, data, quality); }

// Grass tufts that live around the camera only (rough, fescue, marram). Re-scattered when the camera moves.
export function makeNearTufts(data, quality, swayMat, uniforms) {
  const max = { low: 1800, medium: 8000, high: 14000 }[quality] ?? 8000;
  const fmax = { low: 260, medium: 1400, high: 2800 }[quality] ?? 1400;
  const mat = swayMat || makeSwayMaterial(uniforms);
  // inner ring: curved 3-triangle blades; outer ring: one triangle per blade
  const Rin = quality === 'high' ? 16 : quality === 'low' ? 9 : 13;
  const maxIn = { low: 500, medium: 1300, high: 2200 }[quality] ?? 1300;
  const tuftOpts = { lean: 0.55, spread: 0.13, width: 0.017, seed: 6, dry: 0.3, greenHex: '#9aa45a' };
  const imIn = new THREE.InstancedMesh(tuftGeometry('#6a7040', '#d2bd82', quality === 'low' ? 10 : 15, 0.16, 0.34, tuftOpts), mat, maxIn);
  const im = new THREE.InstancedMesh(tuftGeometry('#6a7040', '#d2bd82', quality === 'low' ? 8 : 11, 0.16, 0.34, { ...tuftOpts, width: 0.02, lite: true }), mat, max);
  for (const t of [im, imIn]) { t.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(t.count * 3), 3); t.count = 0; t.frustumCulled = false; }
  im.name = 'nearTufts'; imIn.name = 'nearTuftsIn';
  const fl = new THREE.InstancedMesh(flowerGeometry(), mat, fmax);
  fl.count = 0; fl.frustumCulled = false; fl.name = 'flowers';
  fl.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(fmax * 3), 3);
  const group = new THREE.Group(); group.add(im, imIn, fl);
  const R = quality === 'high' ? 48 : quality === 'low' ? 22 : 36, sp = quality === 'low' ? 0.7 : 0.8;
  const PROB = new Float32Array(16);
  PROB[SID.ROUGH] = 0.38; PROB[SID.DEEP] = 0.85; PROB[SID.DUNE] = 0.75; PROB[SID.OOB] = 0.45; PROB[SID.GORSE] = 0.35; PROB[SID.SEMI] = 0.05;
  const FPROB = new Float32Array(16);
  FPROB[SID.ROUGH] = 0.05; FPROB[SID.DEEP] = 0.16; FPROB[SID.DUNE] = 0.12; FPROB[SID.OOB] = 0.12; FPROB[SID.GORSE] = 0.05;
  if (quality !== 'low') { PROB[SID.SEMI] = 0.16; PROB[SID.FAIRWAY] = 0.008; }
  const SCL = new Float32Array(16).fill(1);
  SCL[SID.FAIRWAY] = 0.32; SCL[SID.ROUGH] = 0.85; SCL[SID.DEEP] = 1.35; SCL[SID.DUNE] = 1.9; SCL[SID.OOB] = 1.15; SCL[SID.SEMI] = 0.45; SCL[SID.BEACH] = 1.6;
  const C = FLOWER_COLORS;
  // per-class tint: greener first cut, golden fescue, silver marram
  const TINT = {};
  const tint = (sid, r, g, b) => { TINT[sid] = [r, g, b]; };
  tint(SID.ROUGH, 0.9, 1.0, 0.82); tint(SID.DEEP, 1.07, 0.97, 0.78); tint(SID.DUNE, 0.92, 1.0, 1.04); tint(SID.OOB, 0.95, 1.0, 0.84);
  tint(SID.GORSE, 0.88, 0.95, 0.78); tint(SID.SEMI, 0.8, 0.95, 0.68); tint(SID.FAIRWAY, 0.78, 0.94, 0.64); tint(SID.BEACH, 0.95, 1.0, 1.0);
  const cap = (2 * R / sp + 2) ** 2 | 0;
  const cx = new Float32Array(cap), cz = new Float32Array(cap), cdist = new Float32Array(cap), cc = new Uint8Array(cap), ci = new Int32Array(cap), cj = new Int32Array(cap);
  const order = new Uint32Array(cap);
  let lx = 1e9, lz = 1e9;
  const m = new THREE.Matrix4();
  const h1 = (i, j, s) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const tc = new THREE.Color();
  function update(cam) {
    if (Math.hypot(cam.x - lx, cam.z - lz) < 4) return;
    lx = cam.x; lz = cam.z;
    let n = 0, f = 0, nc = 0, ni = 0;
    const i0 = Math.floor((cam.x - R) / sp), i1 = Math.floor((cam.x + R) / sp);
    const j0 = Math.floor((cam.z - R) / sp), j1 = Math.floor((cam.z + R) / sp);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = (i + h1(i, j, 1)) * sp, z = (j + h1(i, j, 2)) * sp;
      const dx = x - cam.x, dz = z - cam.z, d2 = dx * dx + dz * dz;
      if (d2 > R * R || nc >= cap) continue;
      const c = data.sidAt(x, z);
      if (PROB[c] + FPROB[c] <= 0) continue;
      cx[nc] = x; cz[nc] = z; cdist[nc] = d2; cc[nc] = c; ci[nc] = i; cj[nc] = j; order[nc] = nc; nc++;
    }
    // nearest first, so a full budget thins the far edge evenly instead of dropping one side
    const ord = order.subarray(0, nc).sort((a, b) => cdist[a] - cdist[b]);
    for (let q = 0; q < nc && n < max; q++) {
      const k = ord[q], x = cx[k], z = cz[k], c = cc[k], i = ci[k], j = cj[k];
      // clumpy: density follows a coarse hash so tufts gather in tussocks
      const clump = 0.55 + 0.9 * h1(i >> 3, j >> 3, 9);
      const r = h1(i, j, 3);
      if (r < PROB[c] * clump) {
        const s = SCL[c] * (0.7 + h1(i, j, 4) * 0.7) * (0.8 + clump * 0.25);
        m.compose(P.set(x, data.heightAt(x, z) - 0.02, z), Q.setFromEuler(E.set(0, h1(i, j, 5) * 6.28, 0)), S.set(s, s * (0.85 + h1(i, j, 7) * 0.4), s));
        const t = TINT[c] || [1, 1, 1], v = 0.88 + h1(i, j, 8) * 0.24;
        tc.setRGB(t[0] * v, t[1] * v, t[2] * v);
        if (cdist[k] < Rin * Rin && ni < maxIn) { imIn.setMatrixAt(ni, m); imIn.setColorAt(ni, tc); ni++; }
        else { im.setMatrixAt(n, m); im.setColorAt(n, tc); n++; }
      } else if (f < fmax && r < PROB[c] * clump + FPROB[c]) {
        // flowers in drifts: species chosen by a coarse patch hash
        const ph = h1(i >> 4, j >> 4, 11);
        let col;
        if (c === SID.DUNE) col = ph < 0.5 ? C.thrift : ph < 0.8 ? C.ragwort : C.daisy;
        else if (c === SID.DEEP || c === SID.GORSE) col = ph < 0.35 ? C.heather : ph < 0.6 ? C.harebell : ph < 0.85 ? C.trefoil : C.daisy;
        else col = ph < 0.45 ? C.trefoil : ph < 0.8 ? C.daisy : C.harebell;
        tc.copy(col).multiplyScalar(0.85 + h1(i, j, 6) * 0.3);
        const s = 0.8 + h1(i, j, 4) * 0.6;
        m.compose(P.set(x, data.heightAt(x, z) - 0.01, z), Q.setFromEuler(E.set(0, h1(i, j, 5) * 6.28, 0)), S.set(s, s, s));
        fl.setMatrixAt(f, m); fl.setColorAt(f, tc); f++;
      }
    }
    im.count = n; imIn.count = ni; fl.count = f;
    imIn.instanceMatrix.needsUpdate = true; imIn.instanceColor.needsUpdate = true;
    im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; fl.instanceMatrix.needsUpdate = true; fl.instanceColor.needsUpdate = true;
  }
  return { mesh: group, update };
}
