// Shot effects (art direction): a fading ribbon behind the ball in flight, and small impact particles
// (sand burst, turf flecks and a divot, sea splash, morning dew). Everything is preallocated: no per-frame allocation.
import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

const TRAIL_MAX = 120; // points kept (one every ~2 m, plus the live head)
const TRAIL_LIFE = 1.5; // s: opacity 0.6 at the ball down to 0
const TRAIL_PEAK = 0.6;
const P_MAX = 96; // particles in the pool (a burst uses 20-40)
const P_LIFE = 0.6;
const GRAV = 9.8;

const COL = {
  sand: new THREE.Color(0xe6d3a0), sandDark: new THREE.Color(0xcdb67e),
  turf: new THREE.Color(0x3d5a2a), turfLight: new THREE.Color(0x56733a), soil: new THREE.Color(0x6b4f2e),
  water: new THREE.Color(0xf4f8fb), dew: new THREE.Color(0xf2f6ff),
};

export function createEffects(scene, engine) {
  const g = new THREE.Group(); g.name = 'shot-effects'; scene.add(g);

  // ---------- ribbon trail ----------
  // Additive blending: a vertex colour of black adds nothing, so colour intensity is the opacity.
  const seg = new Float32Array((TRAIL_MAX - 1) * 6), segCol = new Float32Array((TRAIL_MAX - 1) * 6);
  const tGeo = new LineSegmentsGeometry(); tGeo.setPositions(seg); tGeo.setColors(segCol);
  const tMat = new LineMaterial({ color: 0xffffff, linewidth: 3, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const trail = new LineSegments2(tGeo, tMat); trail.frustumCulled = false; trail.visible = false; trail.renderOrder = 7; g.add(trail);
  const px = new Float32Array(TRAIL_MAX), py = new Float32Array(TRAIL_MAX), pz = new Float32Array(TRAIL_MAX), pt = new Float32Array(TRAIL_MAX);
  let n = 0; let now = 0; let active = false; let head = null;
  const resize = (w, h) => tMat.resolution.set(w, h);
  engine.onResize.push(resize); { const s0 = engine.size(); resize(s0.w, s0.h); }

  function writeTrail() {
    // points 0..n-1 then the live head; fade by age
    let total = n; let k = 0;
    if (head) { px[n] = head.x; py[n] = head.y; pz[n] = head.z; pt[n] = now; total = n + 1; } // the live head rides in slot n
    for (let i = 0; i < total - 1; i++) {
      const a0 = Math.max(0, 1 - (now - pt[i]) / TRAIL_LIFE) * TRAIL_PEAK, a1 = Math.max(0, 1 - (now - pt[i + 1]) / TRAIL_LIFE) * TRAIL_PEAK;
      if (a0 <= 0 && a1 <= 0) continue;
      const o = k * 6; seg[o] = px[i]; seg[o + 1] = py[i]; seg[o + 2] = pz[i]; seg[o + 3] = px[i + 1]; seg[o + 4] = py[i + 1]; seg[o + 5] = pz[i + 1];
      segCol[o] = segCol[o + 1] = segCol[o + 2] = a0; segCol[o + 3] = segCol[o + 4] = segCol[o + 5] = a1; k++;
    }
    tGeo.instanceCount = k; trail.visible = k > 0;
    tGeo.attributes.instanceStart.data.needsUpdate = true; tGeo.attributes.instanceColorStart.data.needsUpdate = true;
    if (!k && !active) n = 0;
  }

  // ---------- particles ----------
  const quad = new THREE.PlaneGeometry(1, 1);
  const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide });
  const parts = new THREE.InstancedMesh(quad, pMat, P_MAX); parts.frustumCulled = false; parts.count = 0; parts.renderOrder = 6;
  parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage); parts.setColorAt(0, COL.sand); g.add(parts);
  const P = Array.from({ length: P_MAX }, () => ({ live: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: P_LIFE, size: 0.1, ground: 0, chunk: false }));
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.7, 1, 40), ringMat); ring.rotation.x = -Math.PI / 2; ring.visible = false; ring.renderOrder = 6; g.add(ring);
  let ringT = -1; let ringR = 1;
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  let rnd = 1; const rand = () => { rnd = (rnd * 16807) % 2147483647; return rnd / 2147483647; };

  function spawn(at, count, o) {
    let made = 0;
    for (let i = 0; i < P_MAX && made < count; i++) {
      const p = P[i]; if (p.live) continue;
      const ang = rand() * Math.PI * 2; const sp = o.speed[0] + rand() * (o.speed[1] - o.speed[0]);
      const spread = o.spread ?? 0.6; const fx = o.dir ? o.dir.x * (o.forward || 0) : 0, fz = o.dir ? o.dir.z * (o.forward || 0) : 0;
      p.live = true; p.age = 0; p.life = o.life * (0.75 + rand() * 0.5); p.chunk = !!o.chunk;
      p.x = at.x + (rand() - 0.5) * (o.jitter || 0.1); p.z = at.z + (rand() - 0.5) * (o.jitter || 0.1); p.y = at.y + 0.02; p.ground = at.y;
      p.vx = Math.cos(ang) * sp * spread + fx * sp; p.vz = Math.sin(ang) * sp * spread + fz * sp; p.vy = sp * (o.up ?? 1) * (0.7 + rand() * 0.5);
      p.size = o.size[0] + rand() * (o.size[1] - o.size[0]); p.drag = o.drag ?? 1.2;
      parts.setColorAt(i, o.colors[(rand() * o.colors.length) | 0]); made++;
    }
    if (parts.instanceColor) parts.instanceColor.needsUpdate = true;
  }
  // world-space size so a burst still reads from a camera 25 m away
  const sizeK = (at) => Math.max(1, engine.camera.position.distanceTo(at) / 14);

  const fx = {
    group: g,
    // ---- trail ----
    trailStart(p) { n = 0; now = 0; active = true; head = p; fx.trailPoint(p, 0); },
    trailPoint(p, t) { now = t; if (n >= TRAIL_MAX - 1) { px.copyWithin(0, 1); py.copyWithin(0, 1); pz.copyWithin(0, 1); pt.copyWithin(0, 1); n--; } px[n] = p.x; py[n] = p.y; pz[n] = p.z; pt[n] = t; n++; },
    trailHead(p, t) { head = p; now = t; },
    trailEnd() { active = false; head = null; },
    trailClear() { n = 0; active = false; head = null; trail.visible = false; tGeo.instanceCount = 0; },
    // ---- impacts ----
    // kind: 'sand' | 'turf' | 'splash' | 'dew'. dir: shot direction (unit, xz) for flecks thrown forward. divot: add a soil chunk.
    impact(kind, at, { dir = null, divot = false, scale = 1, strike = false } = {}) {
      const k = sizeK(at) * scale;
      if (kind === 'sand') spawn(at, strike ? 36 : 30, { speed: [2.2 * Math.sqrt(k), 5 * Math.sqrt(k)], up: 1.1, spread: 0.55, dir, forward: strike ? 0.5 : 0.15, size: [0.05 * k, 0.11 * k], colors: [COL.sand, COL.sand, COL.sandDark], life: P_LIFE, jitter: 0.3 * k, drag: 1.6 });
      else if (kind === 'turf') {
        spawn(at, strike ? 18 : 12, { speed: [1.6 * Math.sqrt(k), 3.6 * Math.sqrt(k)], up: 0.9, spread: 0.45, dir, forward: strike ? 0.7 : 0.2, size: [0.03 * k, 0.06 * k], colors: [COL.turf, COL.turfLight, COL.turf], life: P_LIFE, jitter: 0.12 * k });
        if (divot) spawn(at, 2, { speed: [3.5, 5], up: 0.8, spread: 0.15, dir, forward: 0.9, size: [0.09, 0.13], colors: [COL.soil, COL.turf], life: P_LIFE * 1.2, chunk: true, drag: 0.4 });
      } else if (kind === 'splash') {
        spawn(at, 28, { speed: [2.5 * Math.sqrt(k), 5.5 * Math.sqrt(k)], up: 1.4, spread: 0.5, size: [0.05 * k, 0.1 * k], colors: [COL.water], life: P_LIFE * 1.1, jitter: 0.2 * k, drag: 1.0 });
        ring.position.set(at.x, at.y + 0.03, at.z); ringR = 0.9 * k; ringT = 0; ring.visible = true;
      } else if (kind === 'dew') spawn(at, 10, { speed: [0.4, 1], up: 0.6, spread: 1, size: [0.025 * k, 0.04 * k], colors: [COL.dew], life: P_LIFE, jitter: 0.25 * k, drag: 3 });
    },
    update(dt) {
      if (!active) now += dt; // after landing the ribbon keeps fading
      if (trail.visible || active) writeTrail();
      let live = 0; const cq = engine.camera.quaternion;
      for (let i = 0; i < P_MAX; i++) {
        const p = P[i]; if (!p.live) { if (i < parts.count) { _m.makeScale(0, 0, 0); parts.setMatrixAt(i, _m); } continue; }
        p.age += dt; if (p.age >= p.life) { p.live = false; _m.makeScale(0, 0, 0); parts.setMatrixAt(i, _m); continue; }
        const dr = Math.exp(-p.drag * dt); p.vx *= dr; p.vz *= dr; p.vy -= GRAV * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.y < p.ground) { p.y = p.ground; p.vy = 0; p.vx *= 0.5; p.vz *= 0.5; }
        const u = p.age / p.life; const sz = p.size * (u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3);
        _p.set(p.x, p.y, p.z); _s.set(sz, p.chunk ? sz * 0.55 : sz, 1); _m.compose(_p, cq, _s); parts.setMatrixAt(i, _m); live = i + 1;
      }
      parts.count = Math.max(live, 0); parts.instanceMatrix.needsUpdate = true;
      if (ringT >= 0) { ringT += dt; const u = ringT / 0.9; if (u >= 1) { ringT = -1; ring.visible = false; } else { ring.scale.setScalar(ringR * (0.4 + 2.2 * u)); ringMat.opacity = 0.75 * (1 - u); } }
    },
    clear() { P.forEach((p) => { p.live = false; }); parts.count = 0; ringT = -1; ring.visible = false; fx.trailClear(); },
    dispose() { scene.remove(g); tGeo.dispose(); tMat.dispose(); quad.dispose(); pMat.dispose(); ring.geometry.dispose(); ringMat.dispose(); parts.dispose?.(); const i = engine.onResize.indexOf(resize); if (i >= 0) engine.onResize.splice(i, 1); },
  };
  return fx;
}
