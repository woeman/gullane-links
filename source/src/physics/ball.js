// Golf ball physics: flight (drag + Magnus + wind with a log height profile), bounce (Penner-style turf
// crater + friction/spin impulse), roll (gravity along the surface + rolling resistance), cup capture.
// Everything is simulated up front with a fixed step and returned as frames for playback.
// Deterministic: same inputs -> same output (pro dispersion uses a PRNG seeded from the inputs).
//
// Positions in all results are the BALL CENTRE: ground height + BALL_R. Input `start.y` is ignored
// (the ground height under start.x/start.z is used), so passing a previous `rest` back in is fine.
import * as THREE from 'three';
import { SURF } from './surf.js';
import { lieEffect, clubById } from './clubs.js';

// ---------------------------------------------------------------- constants
export const BALL_R = 0.02135;           // m
const BALL_M = 0.04593;                  // kg
const RHO = 1.225;                       // air density kg/m^3
const G = 9.81;
const K_AERO = 0.5 * RHO * Math.PI * BALL_R * BALL_R / BALL_M; // accel = K * C * v^2
const DT = 1 / 240;
const FRAME_EVERY = 4;                   // 240 / 4 = 60 fps frames
const MAX_T = 25;                        // s, hard cap
const RPM = Math.PI / 30;
const SPIN_TAU = 25;                     // s, exponential spin decay in flight
const WIND_REF_H = 10;                   // m, height at which the displayed wind is "true"
const WIND_Z0 = 0.03;                    // m, roughness length of links grass
const WIND_MAX_F = 1.0;                  // cap: the displayed wind is the 10 m wind; the ball meets less of it below that
const WIND_LOG_REF = Math.log((WIND_REF_H + WIND_Z0) / WIND_Z0);
export const CUP_R = 0.054;              // m (4.25 in diameter)
const FLAG_H = 2.13;                     // m
const FLAG_R = 0.0127;                   // m
const STOP_V = 0.015;                    // m/s, at rest below this (if the slope cannot move it)
const SETTLE_V = 0.3;                    // m/s, below this static friction of the grass applies
const LIFT_K = 1.35;                      // lift scale on the Bearman-Harvey style CL(S) fit

// Surface table. e: normal restitution, mu: sliding friction at impact, roll: rolling resistance coefficient
// (decel = roll * g), crater: turf softness (Penner crater angle scale), stopOnContact: ball stays where it lands.
// drag: extra speed-proportional grass resistance (decel += drag * v), which makes fast run-out die off
// realistically without changing slow putting/stimp behaviour.
const SURFACES = {
  [SURF.TEE]:        { e: 0.40, mu: 0.50, roll: 0.090, drag: 0.50, crater: 0.60 },
  [SURF.FAIRWAY]:    { e: 0.45, mu: 0.50, roll: 0.085, drag: 0.35, crater: 0.8 }, // firm links turf: big run-out
  [SURF.PATH]:       { e: 0.55, mu: 0.30, roll: 0.060, drag: 0.10, crater: 0.10 },
  [SURF.FRINGE]:     { e: 0.32, mu: 0.50, roll: 0.130, drag: 0.60, crater: 0.80 },
  [SURF.GREEN]:      { e: 0.30, mu: 0.60, roll: 0.056, drag: 0.30, crater: 1.10, bite: 1 }, // receptive; stimp ~10 (drag: shots only)
  [SURF.ROUGH]:      { e: 0.20, mu: 0.70, roll: 0.380, drag: 1.50, crater: 0.90 },
  [SURF.OOB]:        { e: 0.20, mu: 0.70, roll: 0.380, drag: 1.50, crater: 0.90 },
  [SURF.DEEP_ROUGH]: { e: 0.08, mu: 0.90, roll: 1.400, drag: 4.00, crater: 1.20 },
  [SURF.DUNE]:       { e: 0.10, mu: 0.85, roll: 1.000, drag: 3.00, crater: 1.20 },
  [SURF.BUNKER]:     { e: 0.04, mu: 0.95, roll: 3.000, drag: 6.00, crater: 2.00 },
  [SURF.BEACH]:      { e: 0.04, mu: 0.95, roll: 3.000, drag: 6.00, crater: 2.00 },
  [SURF.GORSE]:      { e: 0.00, mu: 1.00, roll: 9.000, drag: 9.00, crater: 0, stopOnContact: true },
  [SURF.WATER]:      { e: 0.00, mu: 1.00, roll: 9.000, drag: 9.00, crater: 0, stopOnContact: true },
};
const surfParams = (s) => SURFACES[s] || SURFACES[SURF.ROUGH];

// ---------------------------------------------------------------- helpers
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function seedFrom(...nums) {
  let h = 2166136261;
  for (const n of nums) {
    const v = Math.round((Number(n) || 0) * 1000);
    h ^= v & 0xffff; h = Math.imul(h, 16777619);
    h ^= (v >>> 16) & 0xffff; h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function gauss(rng) {
  const u = Math.max(1e-9, rng()), v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Power -> ball-speed factor. Calibrated so carry is ~linear in power (0.5 power ~ half the full carry). */
export function powerToSpeedFactor(power) {
  const p = clamp(power, 0, 1.05);
  if (p <= 1) return 0.18 + 0.82 * Math.pow(p, 0.78);
  return 1 + (p - 1) * 0.5; // overswing: +2.5% speed at 1.05
}

/** Swing-meter accuracy -> effective accuracy. Relaxed halves it and compresses big misses. */
export function effectiveAccuracy(accuracy, mode) {
  const a = clamp(accuracy || 0, -1, 1);
  if (mode === 'pro') return a;
  const h = a * 0.7;
  return Math.sign(h) * (Math.abs(h) - 0.3 * h * h); // 1 -> 0.55 (playtest tuning: 0.5 made Relaxed ~5 under par)
}

function windVec(wind, mode) {
  if (!wind || !wind.speed) return [0, 0];
  const s = wind.speed * (mode === 'pro' ? 1 : 0.5);
  return [Math.sin(wind.dir) * s, -Math.cos(wind.dir) * s];
}
function windProfile(h) {
  const f = Math.log((Math.max(0, h) + WIND_Z0) / WIND_Z0) / WIND_LOG_REF;
  return clamp(f, 0.3, WIND_MAX_F);
}

function resolveHole(world, holePos) {
  if (holePos) return holePos;
  if (!world) return null;
  if (world.activePin) return world.activePin;
  if (typeof world.activeHoleIndex === 'number' && world.holes && world.holes[world.activeHoleIndex] && world.holes[world.activeHoleIndex].pin) return world.holes[world.activeHoleIndex].pin;
  if (world.pinFlag && world.pinFlag.position) return world.pinFlag.position;
  return null;
}

// ---------------------------------------------------------------- core simulator
// Shared state machine for shots and putts. Returns the contract result shape.
const _n = new THREE.Vector3();

function simulate(opts) {
  const { world, mode, holePos, flight, putt, recordFrames = true, ignoreCup = false } = opts;
  const pro = mode === 'pro';
  const slopeScale = pro ? 1 : 0.5; // relaxed: greens slope x0.5
  const cupR = CUP_R * (pro ? 1 : 1.2);
  const capV = pro ? 1.6 : 2.1; // max capture speed at dead centre, m/s

  const frames = [];
  const events = [];
  let px = opts.x, pz = opts.z;
  let ground = world.heightAt(px, pz);
  let py = ground + BALL_R;
  let vx = opts.vx, vy = opts.vy, vz = opts.vz;
  let t = 0, step = 0;
  let state = flight ? 'air' : 'roll';
  let landing = null, apex = py, holed = false, hitFlag = false, penalty = null;
  let restSurface = world.surfaceAt(px, pz);
  const hv = Math.hypot(opts.vx, opts.vz) || 1;
  const shotDx = opts.vx / hv, shotDz = opts.vz / hv;
  let pendingBackspin = 0, csx = 0, csy = 0, csz = 0; // spin as contact-point velocity (m/s)
  let bounces = 0;
  let inCup = false, lipped = false;
  const hx = holePos ? holePos.x : 0, hz = holePos ? holePos.z : 0;
  const hy = holePos ? holePos.y : 0;
  const useCup = !!holePos && !ignoreCup;

  const pushFrame = () => { if (recordFrames) frames.push({ t, p: new THREE.Vector3(px, py, pz) }); };
  const ev = (type, extra) => events.push(Object.assign({ t, type, p: new THREE.Vector3(px, py, pz) }, extra));
  pushFrame();

  // flight constants
  let wx = 0, wz = 0, ax_ = 0, ay_ = 0, az_ = 0, spin0 = 0, exposure = 1;
  if (flight) {
    [wx, wz] = flight.wind;
    ax_ = flight.axis[0]; ay_ = flight.axis[1]; az_ = flight.axis[2];
    spin0 = flight.spin;
    exposure = world.windExposureAt ? clamp(world.windExposureAt(px, pz), 0, 1.5) : 1;
  }

  const accel = (out, x, y, z, vx_, vy_, vz_, gnd, tt) => {
    const wf = windProfile(y - gnd) * exposure;
    const rx = vx_ - wx * wf, ry = vy_, rz = vz_ - wz * wf;
    const s = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1e-6;
    const w = spin0 * Math.exp(-tt / SPIN_TAU);
    const S = BALL_R * w / s;
    const CL = LIFT_K * (S < 0.3 ? 1.99 * S - 3.25 * S * S : 0.305);
    const CD = 0.215 + 0.22 * S;
    // Magnus direction: axis x vrel
    let cx = ay_ * rz - az_ * ry, cy = az_ * rx - ax_ * rz, cz = ax_ * ry - ay_ * rx;
    const cl = Math.sqrt(cx * cx + cy * cy + cz * cz) || 1e-6;
    const L = K_AERO * CL * s * s / cl;
    const D = K_AERO * CD * s;
    out[0] = -D * rx + L * cx;
    out[1] = -D * ry + L * cy - G;
    out[2] = -D * rz + L * cz;
  };
  const a1 = [0, 0, 0], a2 = [0, 0, 0];

  while (t < MAX_T) {
    step++; t = step * DT;
    if (state === 'air') {
      // Heun (RK2) step
      accel(a1, px, py, pz, vx, vy, vz, ground, t - DT);
      const qx = px + vx * DT, qy = py + vy * DT, qz = pz + vz * DT;
      const ux = vx + a1[0] * DT, uy = vy + a1[1] * DT, uz = vz + a1[2] * DT;
      accel(a2, qx, qy, qz, ux, uy, uz, ground, t);
      const ox = px, oy = py, oz = pz, oh = py - ground - BALL_R;
      px += (vx + ux) * 0.5 * DT; py += (vy + uy) * 0.5 * DT; pz += (vz + uz) * 0.5 * DT;
      vx += (a1[0] + a2[0]) * 0.5 * DT; vy += (a1[1] + a2[1]) * 0.5 * DT; vz += (a1[2] + a2[2]) * 0.5 * DT;
      ground = world.heightAt(px, pz);
      if (py > apex) apex = py;

      // flagstick (only while descending near the pin)
      if (useCup && !hitFlag && vy < 0) {
        const dx = px - hx, dz = pz - hz;
        const lim = FLAG_R + BALL_R;
        if (dx * dx + dz * dz < lim * lim && py - hy < FLAG_H && py > hy) {
          hitFlag = true;
          vx *= -0.15; vz *= -0.15; vy *= 0.5;
          ev('flag');
        }
      }

      const h = py - ground - BALL_R;
      if (h <= 0) {
        // back-interpolate to the contact point
        const f = oh > 0 ? oh / (oh - h) : 0;
        px = ox + (px - ox) * f; pz = oz + (pz - oz) * f;
        ground = world.heightAt(px, pz);
        py = ground + BALL_R;
        const surf = world.surfaceAt(px, pz);
        const sp = surfParams(surf);
        if (!landing) { landing = new THREE.Vector3(px, py, pz); ev('land', { surface: surf }); }
        else ev('bounce', { surface: surf });

        if (surf === SURF.WATER) { ev('splash'); penalty = 'water'; restSurface = surf; vx = vy = vz = 0; break; }
        if (surf === SURF.GORSE) { ev('tree'); if (pro) penalty = 'lost'; restSurface = surf; vx = vy = vz = 0; break; }
        if (surf === SURF.BUNKER || surf === SURF.BEACH) ev('sand');

        // chip-in / slam dunk
        if (useCup) {
          const dx = px - hx, dz = pz - hz;
          if (dx * dx + dz * dz < cupR * cupR && Math.hypot(vx, vz) < (pro ? 4 : 6)) {
            holed = true; px = hx; pz = hz; py = hy - 0.06; ev('holed'); restSurface = SURF.GREEN; pushFrame(); break;
          }
        }

        if (bounces === 0) {
          const w = spin0 * Math.exp(-t / SPIN_TAU);
          // greens "bite" a high-spinning ball harder (grooves + soft surface): wedges check and spin back
          const rpm = w / RPM;
          const bite = sp.bite ? 1 + 0.4 * clamp((rpm - 6000) / 2500, 0, 1) : 1;
          pendingBackspin = w * BALL_R * bite * Math.sqrt(ax_ * ax_ + az_ * az_);
        }
        world.normalAt(px, pz, _n);
        bounce(sp, pro, surf);
        bounces++;
        if (bounces > 12) state = 'roll';
      }
    } else {
      // --------------------------------------------------- rolling on the surface
      const surf = world.surfaceAt(px, pz);
      const sp = surfParams(surf);
      restSurface = surf;
      if (surf === SURF.WATER) { ev('splash'); penalty = 'water'; vx = vy = vz = 0; break; }
      if (surf === SURF.GORSE) { ev('tree'); if (pro) penalty = 'lost'; vx = vy = vz = 0; break; }
      world.normalAt(px, pz, _n);
      const nx = _n.x, ny = _n.y, nz = _n.z;
      const ss = surf === SURF.GREEN || surf === SURF.FRINGE ? slopeScale : 1;
      // gravity along the surface (rolling sphere: 5/7)
      let gx = (0 - (-G * ny) * nx) * (5 / 7) * ss; // Gt = G - (G.n)n with G=(0,-G,0)
      let gy = (-G - (-G * ny) * ny) * (5 / 7) * ss;
      let gz = (0 - (-G * ny) * nz) * (5 / 7) * ss;
      const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
      // grass holds a slow ball on a moderate slope (static > rolling friction); greens are slicker
      const fr = sp.roll * G * ny * (speed < SETTLE_V ? (surf === SURF.GREEN ? 1.05 : 1.6) : 1);
      const gmag = Math.sqrt(gx * gx + gy * gy + gz * gz);
      if (speed < STOP_V && gmag <= fr) { vx = vy = vz = 0; break; }
      let nvx = vx + gx * DT, nvy = vy + gy * DT, nvz = vz + gz * DT;
      if (speed > 1e-9) {
        // pure putts roll by stimp only; balls arriving from the air also feel grass drag on the green
        const dk = surf === SURF.GREEN && !flight ? 0 : sp.drag;
        const dec = (fr + dk * speed) * DT;
        const ns = Math.sqrt(nvx * nvx + nvy * nvy + nvz * nvz);
        if (dec >= ns) { nvx = nvy = nvz = 0; }
        else { const k = (ns - dec) / ns; nvx *= k; nvy *= k; nvz *= k; }
      }
      vx = nvx; vy = nvy; vz = nvz;
      px += vx * DT; pz += vz * DT;
      ground = world.heightAt(px, pz);
      py = ground + BALL_R;
      // keep velocity tangent to the surface at the new point (preserve speed)
      world.normalAt(px, pz, _n);
      const sp0 = Math.sqrt(vx * vx + vy * vy + vz * vz);
      const dn = vx * _n.x + vy * _n.y + vz * _n.z;
      vx -= dn * _n.x; vy -= dn * _n.y; vz -= dn * _n.z;
      const sp1 = Math.sqrt(vx * vx + vy * vy + vz * vz);
      if (sp1 > 1e-9) { const k = sp0 / sp1; vx *= k; vy *= k; vz *= k; }

      // cup
      if (useCup) {
        const dx = px - hx, dz = pz - hz;
        const d2 = dx * dx + dz * dz;
        const spSlow = Math.sqrt(vx * vx + vz * vz);
        // a slow ball overhanging the lip topples in (keeps tap-ins from horseshoeing on sloped pins)
        const edgeR = spSlow < 0.5 ? cupR + BALL_R * 0.6 : cupR;
        if (d2 < edgeR * edgeR && spSlow < 0.5 && d2 >= cupR * cupR) {
          holed = true; px = hx; pz = hz; py = hy - 0.06; restSurface = SURF.GREEN;
          ev('holed'); pushFrame(); break;
        }
        if (d2 < cupR * cupR) {
          const d = Math.sqrt(d2);
          const sp2 = Math.sqrt(vx * vx + vz * vz);
          const vcap = capV * Math.sqrt(Math.max(0, 1 - (d / cupR) * (d / cupR)));
          if (sp2 <= vcap || sp2 < 0.05) {
            holed = true; px = hx; pz = hz; py = hy - 0.06; restSurface = SURF.GREEN;
            ev('holed'); pushFrame(); break;
          }
          if (!inCup) {
            inCup = true;
            // passing over the hole costs some speed; a near-centre-ish fast ball can lip out (deflect)
            const lipK = clamp(1 - Math.abs(sp2 - vcap) / Math.max(0.5, vcap), 0, 1);
            const side = Math.sign(vx * dz - vz * dx) || 1;
            const ang = side * lipK * 0.9 * (d / cupR);
            const c = Math.cos(ang), s = Math.sin(ang);
            const nvx2 = vx * c - vz * s, nvz2 = vx * s + vz * c;
            vx = nvx2 * 0.85; vz = nvz2 * 0.85;
            if (lipK > 0.2) lipped = true;
          }
        } else inCup = false;
      }
    }
    if (step % FRAME_EVERY === 0) pushFrame();
  }

  function bounce(sp, isPro, surf) {
    const nx = _n.x, ny = _n.y, nz = _n.z;
    // incoming velocity in surface frame
    let vn = vx * nx + vy * ny + vz * nz;
    if (vn >= 0) return; // moving away already
    let tx = vx - vn * nx, ty = vy - vn * ny, tz = vz - vn * nz;
    let vt = Math.sqrt(tx * tx + ty * ty + tz * tz);
    let ux = 0, uy = 0, uz = 0;
    if (vt > 1e-6) { ux = tx / vt; uy = ty / vt; uz = tz / vt; }
    const speed = Math.sqrt(vn * vn + vt * vt);
    // Penner crater: soft turf tilts the effective normal back against the motion
    const inAng = Math.atan2(-vn, vt); // impact angle from the surface
    const crater = sp.crater * 0.27 * (speed / 18.6) * (inAng / 0.775); // rad (15.4 deg on greens at 18.6 m/s, 44.4 deg)
    const th = clamp(crater, 0, 0.6);
    const c = Math.cos(th), s = Math.sin(th);
    // effective normal n' = c*n - s*u (tilted toward the incoming direction)
    const enx = c * nx - s * ux, eny = c * ny - s * uy, enz = c * nz - s * uz;
    // effective tangent u' = c*u + s*n
    const eux = c * ux + s * nx, euy = c * uy + s * ny, euz = c * uz + s * nz;
    const vn2 = vx * enx + vy * eny + vz * enz; // < 0
    const e = sp.e * (1 - 0.55 * Math.min(1, -vn2 / 20));
    const vnOut = -e * vn2;
    // tangential velocity in the effective frame
    let tvx = vx - vn2 * enx, tvy = vy - vn2 * eny, tvz = vz - vn2 * enz;
    // contact-point velocity due to spin (backspin moves the contact point forward)
    if (pendingBackspin > 0) { csx = pendingBackspin * ux; csy = pendingBackspin * uy; csz = pendingBackspin * uz; pendingBackspin = 0; }
    const cn = csx * enx + csy * eny + csz * enz;
    csx -= cn * enx; csy -= cn * eny; csz -= cn * enz;
    // friction impulse (per unit mass) along -slip, limited to what brings the contact to rolling
    const slx = tvx + csx, sly = tvy + csy, slz = tvz + csz;
    const slip = Math.sqrt(slx * slx + sly * sly + slz * slz);
    if (slip > 1e-9) {
      const J = Math.min(sp.mu * (1 + e) * -vn2, (2 / 7) * slip);
      const dvx = -J * slx / slip, dvy = -J * sly / slip, dvz = -J * slz / slip;
      tvx += dvx; tvy += dvy; tvz += dvz;
      csx += 2.5 * dvx; csy += 2.5 * dvy; csz += 2.5 * dvz;
    }
    // backward (spin-back) component along the incoming direction
    // measured against the original shot direction so a hop-and-return cannot sneak past the limit
    const fwd = tvx * shotDx + tvz * shotDz;
    if (fwd < 0) {
      const lim = isPro ? -4 : -0.1; // relaxed: checks, never zips back
      if (fwd < lim) { const d = lim - fwd; tvx += d * shotDx; tvz += d * shotDz; }
    }
    vx = vnOut * enx + tvx;
    vy = vnOut * eny + tvy;
    vz = vnOut * enz + tvz;
    // make sure it leaves the true surface
    const vnTrue = vx * nx + vy * ny + vz * nz;
    if (vnTrue < 0) { vx -= vnTrue * nx; vy -= vnTrue * ny; vz -= vnTrue * nz; }
    const vnFinal = Math.max(0, vnTrue);
    // after a bounce the ball's spin is mostly gone in flight terms
    spin0 *= 0.35;
    if (vnFinal < 0.9 || sp.e < 0.06) {
      // too small to bounce again: start rolling along the surface
      vx -= vnFinal * nx; vy -= vnFinal * ny; vz -= vnFinal * nz;
      state = 'roll';
    }
  }

  // final
  if (!holed) {
    ground = world.heightAt(px, pz);
    py = ground + BALL_R;
    restSurface = world.surfaceAt(px, pz);
    if (!penalty) {
      if (restSurface === SURF.WATER) penalty = 'water';
      else if (restSurface === SURF.BEACH) penalty = 'beach';
      else if (restSurface === SURF.OOB) penalty = 'oob';
      else if (restSurface === SURF.GORSE && pro) penalty = 'lost';
    }
  }
  if (!landing) landing = new THREE.Vector3(px, py, pz);
  const rest = new THREE.Vector3(px, py, pz);
  ev('rest', { surface: restSurface });
  const last = frames[frames.length - 1];
  if (recordFrames && (!last || last.t < t)) pushFrame();
  const sx = opts.x, sz = opts.z;
  const toYds = (p) => Math.hypot(p.x - sx, p.z - sz) / 0.9144;
  return {
    frames, landing, rest, restSurface,
    carryYds: flight ? toYds(landing) : 0,
    totalYds: toYds(rest),
    apexM: apex - (opts.startGround + BALL_R),
    flightTime: events.find((e) => e.type === 'land')?.t ?? 0,
    holed, hitFlagstick: hitFlag, lipOut: lipped && !holed, penalty, events, duration: t,
  };
}

// ---------------------------------------------------------------- public API
function launchParams({ start, yaw, club, power, accuracy, lie, wind, mode, spinControl, noError }) {
  const pro = mode === 'pro';
  const c = typeof club === 'string' ? clubById(club) : club;
  const le = lieEffect(c, lie, mode);
  const sf = powerToSpeedFactor(power);
  let speed = c.ballSpeedMps * sf * le.speed;
  // partial swings launch a touch lower and spin a little less
  let launch = c.launchDeg + le.launch - (1 - Math.min(1, sf)) * 2;
  let spin = c.spinRpm * (0.55 + 0.45 * Math.min(1, sf)) * le.spin;
  const acc = effectiveAccuracy(accuracy, mode);
  // accuracy: start-line push/pull plus spin-axis tilt (fade/slice right for +)
  const woodish = c.kind === 'wood' || c.kind === 'hybrid';
  // playtest tuning: a typical +-0.08 swing now misses a 7i green by ~8 yds and a drive by ~15 (was 4 / 9)
  let startOff = acc * (woodish ? 7 : 6) * Math.PI / 180;
  let tilt = acc * (woodish ? 38 : 32) * Math.PI / 180;
  if (pro && spinControl) {
    spin *= 1 + 0.35 * clamp(spinControl.back || 0, -1, 1);
    tilt += clamp(spinControl.side || 0, -1, 1) * 10 * Math.PI / 180;
  }
  if (pro && !noError) {
    const rng = mulberry32(seedFrom(start.x, start.z, yaw, power, accuracy, c.loft, wind ? wind.speed : 0, wind ? wind.dir : 0));
    speed *= 1 + gauss(rng) * 0.012;
    // out of the rough the strike is less predictable: fliers and grabs (pro only)
    if (lie === SURF.ROUGH || lie === SURF.DEEP_ROUGH || lie === SURF.DUNE) speed *= 1 + gauss(rng) * (lie === SURF.ROUGH ? 0.04 : 0.07);
    launch += gauss(rng) * 0.6;
    spin *= 1 + gauss(rng) * 0.06;
    tilt += gauss(rng) * 2.0 * Math.PI / 180;
    startOff += gauss(rng) * 0.8 * Math.PI / 180;
  }
  const y = yaw + startOff;
  const dx = Math.sin(y), dz = -Math.cos(y);
  const L = launch * Math.PI / 180;
  // spin axis: pure backspin = right vector (d x up) = (-dz, 0, dx); tilt rotates toward -up for slice
  const rx = -dz, rz = dx;
  const axis = [Math.cos(tilt) * rx, -Math.sin(tilt), Math.cos(tilt) * rz];
  return {
    vx: speed * Math.cos(L) * dx, vy: speed * Math.sin(L), vz: speed * Math.cos(L) * dz,
    flight: { spin: spin * RPM, axis, wind: windVec(wind, mode) },
  };
}

export function simulateShot({ world, start, yaw, club, power = 1, accuracy = 0, lie = SURF.FAIRWAY, wind = null, mode = 'relaxed',
  spinControl = null, holePos = null, _noError = false, _noFrames = false }) {
  const c = typeof club === 'string' ? clubById(club) : club;
  if (c.kind === 'putter') {
    return simulatePutt({ world, start, yaw, power, mode, holePos: resolveHole(world, holePos) });
  }
  const lp = launchParams({ start, yaw, club: c, power, accuracy, lie, wind, mode, spinControl, noError: _noError });
  const g = world.heightAt(start.x, start.z);
  return simulate({ world, mode, holePos: resolveHole(world, holePos), x: start.x, z: start.z, startGround: g,
    vx: lp.vx, vy: lp.vy, vz: lp.vz, flight: lp.flight, recordFrames: !_noFrames });
}

/** Green deceleration (m/s^2) used to map putt power to distance (flat, pro). */
const PUTT_DECEL = SURFACES[SURF.GREEN].roll * G;
export const DEFAULT_MAX_PUTT_M = 25;

export function simulatePutt({ world, start, yaw, power = 0.5, maxPuttM = DEFAULT_MAX_PUTT_M, holePos = null, mode = 'relaxed',
  _noFrames = false, _ignoreCup = false }) {
  const p = clamp(power, 0, 1.05);
  // flat-green distance is linear in power: d = p * maxPuttM
  const v0 = Math.sqrt(2 * PUTT_DECEL * maxPuttM * p);
  const dx = Math.sin(yaw), dz = -Math.cos(yaw);
  const g = world.heightAt(start.x, start.z);
  // project onto the local surface
  world.normalAt(start.x, start.z, _n);
  let vx = v0 * dx, vy = 0, vz = v0 * dz;
  const dn = vx * _n.x + vz * _n.z;
  vy = -dn / (_n.y || 1); // tangent
  const s = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1;
  vx *= v0 / s; vy *= v0 / s; vz *= v0 / s;
  const r = simulate({ world, mode, holePos: resolveHole(world, holePos), x: start.x, z: start.z, startGround: g,
    vx, vy, vz, flight: null, recordFrames: !_noFrames, ignoreCup: _ignoreCup });
  r.flightTime = 0; r.carryYds = 0; r.landing = new THREE.Vector3(start.x, g + BALL_R, start.z);
  return r;
}

export function previewPutt({ world, start, yaw, power, holePos = null, mode = 'relaxed', maxPuttM = DEFAULT_MAX_PUTT_M }) {
  const r = simulatePutt({ world, start, yaw, power, holePos, mode, maxPuttM });
  const pts = [];
  for (let i = 0; i < r.frames.length; i += 3) pts.push(r.frames[i].p);
  const last = r.frames[r.frames.length - 1].p;
  if (pts[pts.length - 1] !== last) pts.push(last);
  return pts;
}

/** Power that rolls ~0.4 m past the hole along the straight start->hole line (slope included, cup ignored). */
export function puttPowerFor({ world, start, holePos, mode = 'relaxed', maxPuttM = DEFAULT_MAX_PUTT_M }) {
  const dx = holePos.x - start.x, dz = holePos.z - start.z;
  const D = Math.hypot(dx, dz);
  if (D < 1e-3) return 0.01;
  const yaw = Math.atan2(dx, -dz);
  const ux = dx / D, uz = dz / D;
  const target = D + 0.4;
  const along = (p) => {
    const r = simulatePutt({ world, start, yaw, power: p, holePos, mode, maxPuttM, _noFrames: true, _ignoreCup: true });
    return (r.rest.x - start.x) * ux + (r.rest.z - start.z) * uz;
  };
  let lo = 0, hi = 1.05;
  let guess = clamp(target / maxPuttM, 0.005, 1.05);
  // bracket with the flat guess first for speed, then bisect
  const g0 = along(guess);
  if (g0 > target) hi = guess; else lo = guess;
  for (let i = 0; i < 14; i++) {
    const m = (lo + hi) / 2;
    if (along(m) > target) hi = m; else lo = m;
    if (hi - lo < 0.002) break;
  }
  return clamp((lo + hi) / 2, 0, 1);
}

export function previewShotLanding({ world, start, yaw, club, power = 1, lie = SURF.FAIRWAY, wind = null, mode = 'relaxed', holePos = null }) {
  const c = typeof club === 'string' ? clubById(club) : club;
  if (c.kind === 'putter') {
    const r = simulatePutt({ world, start, yaw, power, mode, holePos, _noFrames: true });
    return { landing: r.landing, rest: r.rest };
  }
  const r = simulateShot({ world, start, yaw, club: c, power, accuracy: 0, lie, wind, mode, holePos, _noError: true, _noFrames: true });
  return { landing: r.landing, rest: r.rest };
}
