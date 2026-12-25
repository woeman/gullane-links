// Camera rig: behind-ball, tee flyover, ball-flight follow, overhead. Smoothly damped.
import * as THREE from 'three';

const dirOf = (yaw) => new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw));
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createCameraRig(camera, getWorld) {
  const pos = camera.position.clone(); const look = new THREE.Vector3();
  const wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3();
  let mode = 'behind'; let params = {}; let fly = null; let stiffness = 4; let punch = null; let flySide = 1; let hold = 0;
  // scratch vectors (no per-frame allocation)
  const _d = new THREE.Vector3(), _r = new THREE.Vector3(), _chase = new THREE.Vector3(), _lv = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Vector3();
  const _fp = new THREE.Vector3(), _fa = new THREE.Vector3(), _ft = new THREE.Vector3();
  const rig = {
    get mode() { return mode; },
    snap() { pos.copy(wantPos); look.copy(wantLook); },
    behind({ ball, yaw, putting = false, aimPoint, leftHanded = false }, snap = false) {
      mode = 'behind'; params = { ball: ball.clone(), yaw, putting, aimPoint: aimPoint?.clone(), leftHanded: !!leftHanded }; stiffness = 4; compute(0); if (snap) rig.snap();
    },
    setAimPoint(p) { if (mode === 'behind' && p) params.aimPoint = p.clone(); },
    overhead({ ball, target, yaw }, snap = false) {
      mode = 'overhead'; params = { ball: ball.clone(), target: target.clone(), yaw }; stiffness = 3; compute(0); if (snap) rig.snap();
    },
    // cut to a fixed shot with a slow push in (the golfer's reaction). Any other view takes over with its own call.
    portrait(from, at) { mode = 'portrait'; params = { from: from.clone(), at: at.clone(), t: 0 }; punch = null; compute(0); rig.snap(); },
    follow({ result, yaw, putting }) { mode = 'follow'; params = { result, yaw, putting, t: 0 }; stiffness = putting ? 4 : 2.6; hold = putting || (result.flightTime || 0) < 2 ? 0 : 1; },
    // Scripted glide along path points (tee -> green) and back. Returns a promise that resolves when done or skipped.
    flyover(points, teeYaw, end = null) {
      return new Promise((resolve) => {
        const pts = points.map((p) => p.clone());
        const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
        const len = curve.getLength(); const dur = Math.min(10, Math.max(5.5, len / 55));
        // where the flight ends: the golfer view on the tee (the session's own behind() then takes over seamlessly)
        mode = 'behind'; params = { ball: (end?.ball || pts[0]).clone(), yaw: end?.yaw ?? teeYaw, putting: false, aimPoint: null, leftHanded: !!end?.leftHanded }; compute(0);
        const endPos = wantPos.clone(), endLook = wantLook.clone();
        flySide = -flySide; // alternate the drift side hole to hole
        fly = { curve, len, dur, t: 0, resolve, teeYaw, endPos, endLook, side: flySide, holdPos: new THREE.Vector3(), holdLook: new THREE.Vector3(), outPos: new THREE.Vector3(), outLook: new THREE.Vector3(), minH: 6 }; mode = 'flyover';
      });
    },
    skipFlyover() { if (fly) { const r = fly.resolve; fly = null; r(); } },
    // brief dolly toward the ball on a pure strike
    punch(strength = 1, delay = 0.22) { punch = { t: -delay, k: strength }; }, // delay: lands on impact, after the downswing
    update(dt, ballPos) {
      compute(dt, ballPos); let go = 1;
      if (mode === 'flyover' || mode === 'portrait') { pos.copy(wantPos); look.copy(wantLook); }
      else {
        // on a full shot, stay with the golfer through the finish before chasing the ball
        go = mode === 'follow' && hold ? smoothstep(0.50, 1.90, params.t) ** 2 : 1;
        const k = 1 - Math.exp(-dt * stiffness * go); pos.lerp(wantPos, k); look.lerp(wantLook, go < 1 ? 1 - Math.exp(-dt * stiffness * (0.12 + 0.88 * go)) : k);
      }
      // keep above ground, and keep the line of sight to what we look at clear of dunes and hills
      const w = getWorld();
      if (w) {
        const gh = w.heightAt(pos.x, pos.z); const minH = mode === 'flyover' ? (fly?.minH ?? 6) : mode === 'follow' ? 1.2 : 0.8; if (pos.y < gh + minH) pos.y = gh + minH;
        if (mode === 'portrait') { /* a few metres away, nothing in between */ } else if (mode === 'behind') clearSight(w, pos, params.ball); else if (mode !== 'overhead') clearSight(w, pos, look, go < 1 ? go * 0.2 : 1);
      }
      camera.position.copy(pos);
      if (punch) { punch.t += dt; const u = punch.t / 0.32; if (u >= 1) punch = null; else if (u > 0) { _q.copy(look).sub(pos).normalize().multiplyScalar(Math.sin(Math.PI * u) * 0.45 * punch.k); camera.position.add(_q); } }
      camera.lookAt(look);
    },
    yaw() { const d = new THREE.Vector3(); camera.getWorldDirection(d); return Math.atan2(d.x, -d.z); },
  };
  // Raise the camera until no terrain sits between it and the target (sampled along the segment, ends excluded).
  function clearSight(w, p, target, ease = 1) {
    for (let iter = 0; iter < 3; iter++) {
      let need = 0;
      for (let i = 1; i < 9; i++) { // the last stretch next to the target is its own ground, so it is not sampled
        const t = i / 10; const x = p.x + (target.x - p.x) * t, z = p.z + (target.z - p.z) * t, y = p.y + (target.y - p.y) * t;
        const g = w.heightAt(x, z) + 0.3 * (1 - t) + 0.05; if (g > y) need = Math.max(need, (g - y) / (1 - t)); // lift at the camera end that clears this sample
      }
      if (need <= 0.01) return; p.y += Math.min(need, 25) * ease;
    }
  }
  // flyover helpers (module-level closures: no per-frame allocation)
  const lateral = (s2) => fly.side * (22 - 40 * s2); // drift from one side of the line to the other
  function along(w, s2, hgt, lat) {
    const c = fly.curve; c.getPointAt(Math.min(0.999, s2), _fp); c.getTangentAt(Math.min(0.999, s2), _ft); _ft.y = 0; _ft.normalize();
    wantPos.copy(_fp).addScaledVector(_r.set(-_ft.z, 0, _ft.x), lat);
    const g = w ? w.heightAt(wantPos.x, wantPos.z) : _fp.y; wantPos.y = Math.max(_fp.y, g) + hgt;
  }
  function compute(dt, ballPos) {
    const w = getWorld();
    if (mode === 'behind') {
      const { ball, yaw, putting, leftHanded } = params; const d = dirOf(yaw);
      const right = _r.set(Math.cos(yaw), 0, Math.sin(yaw));
      const narrow = camera.aspect < 0.85;
      // full shots: eye-level camera slightly further back on narrow phones so golfer, ball and club head stay well clear of the side panel
      const back = putting ? (narrow ? 3.85 : 3.2) : (narrow ? 6.45 : 6.0);
      const up = putting ? 1.25 : 1.65;
      // Lateral framing shift toward the side-panel edge moves golfer, club head and ball into the clear open stage.
      const sideSign = leftHanded ? -1 : 1;
      const lat = (putting ? (narrow ? 0.16 : 0.12) : (narrow ? 0.36 : 0.22)) * sideSign;
      wantPos.copy(ball).addScaledVector(d, -back).addScaledVector(right, lat);
      wantPos.y = Math.max(ball.y, w ? w.heightAt(wantPos.x, wantPos.z) : 0) + up;
      const half = (camera.fov * Math.PI) / 360; const ahead = putting ? 6 : 40;
      // full shots: pitch so the horizon sits ~40% from the top (44% on portrait phones); putts look down at the line
      let pitch = putting ? (camera.aspect < 1 ? 9 : 5) * Math.PI / 180 : Math.atan((0.5 - (camera.aspect < 1 ? 0.44 : 0.4)) * 2 * Math.tan(half));
      // when the ground drops away (hilltop tees), raise the camera and pitch down toward the landing area
      const ap = params.aimPoint;
      if (!putting && ap) { const hd = Math.hypot(ap.x - wantPos.x, ap.z - wantPos.z); const drop = wantPos.y - ap.y;
        if (hd > 20 && drop > 0) { wantPos.y += Math.min(1.5, drop * 0.03); pitch = Math.max(pitch, Math.atan2(wantPos.y - ap.y, hd) * 0.85); } }
      // never let the ball drop into the lower HUD hint strip
      { const ballAng = Math.atan2(wantPos.y - ball.y, back); pitch = Math.max(pitch, ballAng - (putting ? 0.28 : 0.40) * half); }
      wantLook.copy(ball).addScaledVector(d, ahead).addScaledVector(right, lat);
      wantLook.y = wantPos.y - Math.tan(pitch) * (ahead + back);
    } else if (mode === 'overhead') {
      const { ball, target, yaw } = params; const mid = ball.clone().lerp(target, 0.5);
      const dist = Math.hypot(target.x - ball.x, target.z - ball.z); const hgt = Math.max(30, dist * 1.05);
      const d = dirOf(yaw); wantPos.copy(mid).addScaledVector(d, -hgt * 0.18); wantPos.y = mid.y + hgt; wantLook.copy(mid);
    } else if (mode === 'follow') {
      const { result, yaw, putting } = params; const d = _d.set(Math.sin(yaw), 0, -Math.cos(yaw)); const right = _r.set(Math.cos(yaw), 0, Math.sin(yaw));
      const b = _b.copy(ballPos || result.frames[0].p);
      if (putting) {
        wantPos.copy(b).addScaledVector(d, -3.2); wantPos.y = b.y + 1.4; wantLook.copy(b).addScaledVector(d, 2); return;
      }
      const ft = result.flightTime || 1; params.t += dt; const u = params.t / Math.max(0.5, ft);
      const start = result.frames[0].p;
      const chase = _chase.copy(b).addScaledVector(d, -12).addScaledVector(right, 2.5); chase.y = Math.max(b.y + 3, start.y + 3);
      const land = result.landing; const carry = Math.hypot(land.x - start.x, land.z - start.z);
      const lv = _lv.copy(land).addScaledVector(d, -Math.min(30, 8 + carry * 0.12)).addScaledVector(right, Math.min(16, 3 + carry * 0.06));
      lv.y = land.y + Math.min(14, 3 + carry * 0.05);
      const blend = carry < 25 ? 1 : smoothstep(0.25, 0.8, u);
      wantPos.copy(chase).lerp(lv, blend); wantLook.copy(b);
      if (u > 1) stiffness = 2.2;
    } else if (mode === 'portrait') {
      params.t += dt; wantLook.copy(params.at); wantPos.copy(params.from).lerp(params.at, 0.10 * smoothstep(0, 4, params.t));
    } else if (mode === 'flyover' && fly) {
      // Low drone pass (art direction): ~30-45 m above the ground, looking well ahead (60-120 m slant range) so dunes, gorse
      // and pot bunkers show parallax and their long shadows, with a slow sideways drift. Then pull back over the hole
      // and descend into the golfer view on the tee.
      fly.t += dt; const u = Math.min(1, fly.t / fly.dur); const c = fly.curve;
      const OUT = 0.66, BACK = 0.8; // out to the green, pull back high, descend onto the tee
      if (u < OUT) {
        const s2 = smoothstep(0, OUT, u) * 0.8; along(w, s2, 30 + 14 * Math.sin(Math.PI * s2 / 0.8), lateral(s2 / 0.8));
        c.getPointAt(Math.min(1, s2 + 0.3), _fa); wantLook.copy(_fa).lerp(c.getPointAt(1, _ft), 0.35);
        fly.outPos.copy(wantPos); fly.outLook.copy(wantLook); fly.minH = 6;
      } else if (u < BACK) {
        // pull back toward the tee, higher, still facing the green (a dolly out)
        const k = smoothstep(OUT, BACK, u); const s2 = 0.8 - 0.55 * k; along(w, s2, 30 + 14 * k, lateral(1) * (1 - k));
        wantPos.lerp(fly.outPos, 1 - k); wantLook.copy(fly.outLook).lerp(c.getPointAt(1, _fa), k);
        fly.holdPos.copy(wantPos); fly.holdLook.copy(wantLook); fly.minH = 6;
      } else {
        const k = smoothstep(BACK, 1, u); const e = k * k * (3 - 2 * k);
        wantPos.copy(fly.holdPos).lerp(fly.endPos, e); wantPos.y = fly.holdPos.y + (fly.endPos.y - fly.holdPos.y) * Math.pow(e, 0.7);
        wantLook.copy(fly.holdLook).lerp(fly.endLook, e); fly.minH = 6 * (1 - e) + 0.8 * e; // land softly at eye level
      }
      if (u >= 1) { const r = fly.resolve; fly = null; mode = 'behind'; r(); }
    }
  }
  return rig;
}
