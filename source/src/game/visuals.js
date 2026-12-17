// In-world gameplay visuals: ball, ground shadow, tracer, aim guide, putt preview, slope arrows.
import * as THREE from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

const BALL_R = 0.0214;
function fatLine(color, width, opts = {}) {
  const mat = new LineMaterial({ color, linewidth: width, transparent: true, opacity: opts.opacity ?? 1, dashed: !!opts.dashed, dashSize: opts.dashSize ?? 2, gapSize: opts.gapSize ?? 1.5, depthTest: opts.depthTest ?? true, vertexColors: !!opts.vertexColors });
  if (opts.dashed) mat.defines.USE_DASH = '';
  const geo = new LineGeometry(); geo.setPositions([0, 0, 0, 0, 0, 0.01]);
  const line = new Line2(geo, mat); line.frustumCulled = false; line.visible = false; line.renderOrder = 5;
  return line;
}
function setLine(line, pts, colors) {
  if (pts.length < 2) { line.visible = false; return; }
  const arr = new Float32Array(pts.length * 3); pts.forEach((p, i) => { arr[i * 3] = p.x; arr[i * 3 + 1] = p.y; arr[i * 3 + 2] = p.z; });
  line.geometry.dispose(); line.geometry = new LineGeometry(); line.geometry.setPositions(arr);
  if (colors) line.geometry.setColors(colors);
  if (line.material.dashed) line.computeLineDistances();
  line.visible = true;
}

export function createVisuals(scene, engine) {
  const g = new THREE.Group(); g.name = 'gameplay-visuals'; scene.add(g);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, emissive: 0x333333 }));
  ball.castShadow = true; g.add(ball);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; g.add(shadow);
  const tracer = fatLine(0xffffff, 3.5, { vertexColors: true, opacity: 0.9 });
  const aim = fatLine(0xffffff, 2.5, { dashed: true, opacity: 0.85, dashSize: 3, gapSize: 2.5 });
  const putt = fatLine(0xfff3a0, 3, { opacity: 0.9 });
  g.add(tracer, aim, putt);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.visible = false; ring.renderOrder = 6; g.add(ring);
  const restDot = new THREE.Mesh(new THREE.CircleGeometry(0.5, 16), new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.85, depthWrite: false }));
  restDot.rotation.x = -Math.PI / 2; restDot.visible = false; g.add(restDot);
  // slope arrows (instanced)
  const arrowGeo = new THREE.BufferGeometry();
  arrowGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.45, 0.22, 0, 0.1, 0.07, 0, 0.1, 0.07, 0, 0.4, -0.07, 0, 0.4, -0.07, 0, 0.1, -0.22, 0, 0.1], 3));
  arrowGeo.setIndex([0, 2, 1, 0, 5, 2, 0, 6, 5, 2, 5, 3, 5, 4, 3]);
  const MAXA = 400;
  const arrows = new THREE.InstancedMesh(arrowGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide }), MAXA);
  arrows.count = 0; arrows.renderOrder = 4; arrows.frustumCulled = false; g.add(arrows);
  const resize = (w, hh) => [tracer, aim, putt].forEach((l) => l.material.resolution.set(w, hh));
  engine.onResize.push(resize); const s0 = engine.size(); resize(s0.w, s0.h);

  const v = {
    group: g, ball,
    setBall(p, world) {
      ball.position.copy(p); const gy0 = world.heightAt(p.x, p.z); ball.position.y = Math.max(p.y, gy0 + BALL_R);
      const camD = engine.camera.position.distanceTo(p); const s = Math.max(1, camD * 0.005 / BALL_R); ball.scale.setScalar(s);
      const gy = world.heightAt(p.x, p.z); shadow.position.set(p.x, gy + 0.02, p.z); const r = BALL_R * s * 1.1 * Math.max(0.3, 1 - (p.y - gy) / 40);
      shadow.scale.setScalar(r); shadow.visible = p.y - gy < 60;
    },
    tracer(pts) {
      const n = pts.length; const cols = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const t = i / Math.max(1, n - 1); cols[i * 3] = 1; cols[i * 3 + 1] = 0.75 + 0.25 * t; cols[i * 3 + 2] = 0.35 + 0.65 * t; }
      setLine(tracer, pts, cols);
    },
    clearTracer() { tracer.visible = false; },
    aimGuide(world, from, landing, rest) {
      if (!landing) { aim.visible = false; ring.visible = false; restDot.visible = false; return; }
      const pts = []; const n = 24;
      for (let i = 0; i <= n; i++) { const t = i / n; const x = from.x + (landing.x - from.x) * t, z = from.z + (landing.z - from.z) * t; pts.push(new THREE.Vector3(x, world.heightAt(x, z) + 0.25, z)); }
      setLine(aim, pts);
      const d = from.distanceTo(landing); const rr = Math.max(1.2, d * 0.035);
      ring.scale.setScalar(rr); ring.position.set(landing.x, world.heightAt(landing.x, landing.z) + 0.15, landing.z); ring.visible = true;
      if (rest) { restDot.scale.setScalar(rr * 0.35); restDot.position.set(rest.x, world.heightAt(rest.x, rest.z) + 0.14, rest.z); restDot.visible = true; } else restDot.visible = false;
    },
    hideAim() { aim.visible = false; ring.visible = false; restDot.visible = false; },
    puttLine(pts) { if (!pts || pts.length < 2) { putt.visible = false; return; } setLine(putt, pts.map((p) => new THREE.Vector3(p.x, p.y + 0.03, p.z))); },
    hidePutt() { putt.visible = false; },
    slopeArrows(world, center, radius, from, to) {
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), n = new THREE.Vector3(), col = new THREE.Color();
      const up = new THREE.Vector3(0, 1, 0); let k = 0; const step = Math.max(1.2, radius / 9);
      // grid covering green + corridor ball->hole
      const minX = Math.min(center.x - radius, from.x) - 2, maxX = Math.max(center.x + radius, from.x) + 2;
      const minZ = Math.min(center.z - radius, from.z) - 2, maxZ = Math.max(center.z + radius, from.z) + 2;
      for (let x = minX; x <= maxX && k < MAXA; x += step) for (let z = minZ; z <= maxZ && k < MAXA; z += step) {
        const s = world.surfaceAt(x, z); if (s !== 'green' && s !== 'fringe') continue;
        world.normalAt(x, z, n); const slope = Math.hypot(n.x, n.z); if (slope < 0.004) continue;
        const yaw = Math.atan2(n.x, -n.z); // downhill direction yaw
        q.setFromAxisAngle(up, -yaw); const len = Math.min(1.2, 0.45 + slope * 20) * step / 2.2; sc.set(len, 1, len);
        pos.set(x, world.heightAt(x, z) + 0.04, z); m.compose(pos, q, sc); arrows.setMatrixAt(k, m);
        const t = Math.min(1, slope / 0.04); arrows.setColorAt(k, col.setHSL(0.6 - 0.6 * t, 0.85, 0.6)); k++;
      }
      arrows.count = k; arrows.instanceMatrix.needsUpdate = true; if (arrows.instanceColor) arrows.instanceColor.needsUpdate = true; arrows.visible = true;
    },
    hideSlopes() { arrows.visible = false; },
    dispose() { scene.remove(g); g.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); const i = engine.onResize.indexOf(resize); if (i >= 0) engine.onResize.splice(i, 1); },
  };
  return v;
}
