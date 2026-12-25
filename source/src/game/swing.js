// Swing input: "drag" (pull down for power, flick up to strike) and "meter" (classic three-tap).
// Horizontal drags on the 3D view rotate the aim in both styles.
// Both swing gauges read the active theme and project-based scene clearance so they never cover
// the golfer, the ball, the target line, or any HUD button on any viewport or handedness.
import { vibrate } from '../ui/dom.js';
import { activeTheme } from '../ui/themes.js';
import { DRAG_TUNING, powerFromPull, flickStart, upSpeed, crossing, flickAngle, accuracyFromAngle, aimGain, flickSpeed } from './swing-math.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// accuracy is the RAW value -1..1 (physics halves it in relaxed). Pro: 0.2 already misses a drive ~28 yds,
// so a decent flick (within ~6 degrees) stays inside +-0.15. Angles and wobble allowances are in swing-math.js.
const TUNING = {
  relaxed: { ...DRAG_TUNING.relaxed, overErr: 0.25, slowMin: 0.96, noise: 0.0, meterT: 1.35, meterSweet: 0.045 },
  pro: { ...DRAG_TUNING.pro, overErr: 0.35, slowMin: 0.88, noise: 0.03, meterT: 0.95, meterSweet: 0.018 },
};
const MIN_PULL = 20;       // px: a shorter pull is not a swing
const CANCEL_PULL = 14;    // px: let go this close to the start and nothing is played
const PAST_START = 10;     // px: pushing slowly up past the start by this much also plays the shot
const TOUCH_LAG = 35;      // ms between the meter being drawn and a finger landing on glass

export function createSwingInput({ stage, canvas, getOpts, onAim, onSwing, onCancel, onPower, onTick, onActiveChange }) {
  const ctx = canvas.getContext('2d');
  let dpr = 1, W = 0, H = 0;
  let clearance = null, clearanceAt = -1e9, blank = false;
  function resize() { dpr = Math.min(2, devicePixelRatio || 1); W = stage.clientWidth; H = stage.clientHeight; canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.width = W + 'px'; canvas.style.height = H + 'px'; clearanceAt = -1e9; }
  addEventListener('resize', resize); resize();

  let g = null;          // active drag gesture
  let meter = null;      // meter state
  let flash = null;      // post-strike visual
  let lastTick = 0;
  let wasActive = false;
  let lastGaugeRect = null;

  const T = () => TUNING[getOpts().difficulty] || TUNING.relaxed;
  function syncActive() {
    const active = !!(g && (g.phase === 'back' || g.phase === 'forward')) || !!meter;
    if (active !== wasActive) { wasActive = active; onActiveChange?.(active); }
  }

  const stamp = (e) => { const now = performance.now(), t = e.timeStamp; return t > 0 && Math.abs(now - t) < 500 ? t : now; };

  function down(e) {
    const o = getOpts(); if (!o.enabled) return;
    if (e.button !== undefined && e.button > 0) return;
    if (g && !e.isPrimary) return; // a second finger or the side of the hand must not disturb the swing
    try { stage.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    const t = stamp(e);
    if (o.style === 'meter' && meter) { meterTap(t - (e.pointerType === 'touch' ? TOUCH_LAG : 0)); g = { id: e.pointerId, phase: 'meterTap', sx: e.clientX, sy: e.clientY }; syncActive(); return; }
    // pull length for 100%: responsive across phone portrait/landscape, tablet and desktop, always reachable
    const room = Math.max(48, H - e.clientY - 22);
    const ideal = clamp(H * 0.28, 96, 210);
    const range = Math.min(ideal, room);
    g = { id: e.pointerId, phase: 'pending', sx: e.clientX, sy: e.clientY, lx: e.clientX, lt: t, range, samples: [{ x: e.clientX, y: e.clientY, t }], power: 0, bottom: null };
  }
  function move(e) {
    if (!g || e.pointerId !== g.id || !g.samples) return;
    // phones report the finger more often than the screen refreshes: use every point, or a quick flick is only 3 or 4
    const all = e.getCoalescedEvents?.() || [];
    if (all.length > 1) { for (const c of all) { if (!g) return; feed(c.clientX, c.clientY, stamp(c)); } } else feed(e.clientX, e.clientY, stamp(e));
  }
  function feed(x, y, t) {
    const o = getOpts(); const prev = g.samples[g.samples.length - 1];
    if (t < prev.t || (x === prev.x && y === prev.y)) return;
    g.samples.push({ x, y, t }); if (g.samples.length > 90) g.samples.shift();
    const dx = x - g.sx, dy = y - g.sy;
    if (g.phase === 'pending') {
      if (Math.hypot(dx, dy) < 10) return;
      if (o.style === 'drag' && dy > 0 && dy > Math.abs(dx) * 0.7) { g.phase = 'back'; syncActive(); }
      else { g.phase = 'aim'; g.lx = x; g.lt = t; return; } // aim from here, so the view does not jump
    }
    if (g.phase === 'aim') { const d = x - g.lx; if (d) onAim(d * aimGain(Math.abs(d) / Math.max(4, t - g.lt))); g.lx = x; g.lt = t; return; }
    if (g.phase === 'forward' && y >= g.bottom.y) { g.phase = 'back'; g.peak = null; } // changed your mind: pulling down again
    if (g.phase === 'back') pullBack(x, y, t);
    if (g && g.phase === 'forward' && y <= g.sy) { const c = crossing(prev, { x, y, t }, g.sy); strike(c.x, c.y, c.t); }
  }
  function pullBack(x, y, t) {
    const raw = y - g.sy, pull = Math.max(0, raw);
    // peak: where the latest downward pull turned round. A slow rise lowers the gauge, but a slow swing starts from here.
    const rising = g.lastPull !== undefined && raw < g.lastPull - 0.5;
    if (!g.peak || pull >= g.peak.pull || (!rising && g.wasRising && raw > g.lastPull + 0.5)) g.peak = { x, y, pull, power: powerFromPull(pull, g.range), t };
    if (raw !== g.lastPull) g.wasRising = rising; g.lastPull = raw;
    if (upSpeed(g.samples) > flickSpeed(0)) {
      const from = flickStart(g.samples), fromPull = from.y - g.sy;
      if (fromPull > MIN_PULL && upSpeed(g.samples) > flickSpeed(fromPull) && from.y - y > Math.min(12, fromPull * 0.4)) { begin({ ...from, pull: fromPull, power: powerFromPull(fromPull, g.range) }); return; }
    }
    // slow thumbs: pushing back up past the start point is a swing too (the slow tempo costs a little power)
    if (g.peak.pull > MIN_PULL && y < g.sy - PAST_START) { begin(g.peak); return; }
    g.power = powerFromPull(pull, g.range);
    const tick = Math.floor(g.power * 10 + 1e-6);
    if (tick !== lastTick) { const crossed = lastTick < 10 && tick >= 10; lastTick = tick; onTick?.(g.power, crossed); vibrate(crossed ? [18, 40, 18] : g.power > 1 ? 14 : 5); }
    g.nearStart = pull < CANCEL_PULL && g.peak.pull > MIN_PULL;
    onPower?.(g.power);
  }
  function begin(bottom) { g.bottom = bottom; g.phase = 'forward'; g.nearStart = false; onPower?.(bottom.power); }
  function up(e) {
    if (!g || e.pointerId !== g.id) return;
    const o = getOpts();
    // a quick flick can end with the release event alone
    if (g.samples && g.phase !== 'pending' && g.phase !== 'aim') { feed(e.clientX, e.clientY, stamp(e)); if (!g) return; }
    if (g.phase === 'pending' && o.style === 'meter' && o.enabled && !meter) startMeter(stamp(e));
    else if (g.phase === 'back') {
      if (g.nearStart) onCancel?.('Released at the start, so no shot was played.');
      else if (g.power > 0.06) onCancel?.('Flick upward to swing. Drag back to the start to cancel.'); else onCancel?.(null);
    } else if (g.phase === 'forward') {
      // thumbs often leave the glass before they are all the way back up
      const last = g.samples[g.samples.length - 1];
      if (g.bottom.y - last.y > g.bottom.pull * 0.4) { strike(last.x, last.y, last.t); return; }
      onCancel?.('Swing cancelled.');
    }
    g = null;
    syncActive();
  }
  // the system took the touch away (a call, a notification, the app switcher): put the club back down
  function lost(e) {
    if (!g || e.pointerId !== g.id) return;
    const swinging = g.phase === 'back' || g.phase === 'forward'; g = null; syncActive();
    if (swinging) onCancel?.(null);
  }
  function strike(x, y, t) {
    const o = getOpts(); const tune = T(); const b = g.bottom;
    let acc = accuracyFromAngle(flickAngle({ x: g.sx, y: g.sy }, b, { x, y }, tune), tune);
    const speed = (Math.max(1, b.y - y) / Math.max(1, t - b.t)) / (g.range / 1000); // ranges per second
    let power = b.power;
    if (!o.putting) power *= clamp(tune.slowMin + (1 - tune.slowMin) * (speed / 3), tune.slowMin, 1);
    if (b.power > 1) acc += (Math.random() < 0.5 ? -1 : 1) * ((b.power - 1) / 0.05) * tune.overErr;
    acc += (Math.random() * 2 - 1) * tune.noise;
    acc = clamp(acc, -1, 1);
    flash = { t: performance.now(), sx: g.sx, sy: g.sy, bx: b.x, by: b.y, ex: x, ey: y, range: g.range, power: b.power, acc };
    g = null; lastTick = 0; syncActive(); vibrate(Math.abs(acc) < 0.06 && !o.putting ? [12, 30, 30] : 25);
    onSwing({ power: clamp(power, 0.02, 1.05), accuracy: acc, rawPower: b.power, tempo: speed });
  }
  // ---- meter ----
  // The needle is worked out from the time of the tap itself, not from the last frame drawn, so a slow frame can't spoil a good tap.
  function startMeter(t) { meter = { phase: 'up', t0: t, v: 0, power: 0 }; syncActive(); onPower?.(0); }
  function meterValue(t) {
    const u = Math.max(0, t - meter.t0) / 1000 / T().meterT;
    return meter.phase === 'up' ? Math.min(1.05, u * 1.05) : meter.from - u * 1.05 * 1.1;
  }
  function meterTap(t) {
    meterUpdate(t); if (!meter) return; // it had already run out
    if (meter.phase === 'up') { meter.power = meter.v; meter.phase = 'down'; meter.t0 = t; meter.from = meter.v; vibrate(8); onTick?.(meter.power); }
    else finishMeter(meter.v);
  }
  function finishMeter(v) {
    const tune = T(); const sweet = tune.meterSweet;
    let acc = Math.abs(v) <= sweet ? 0 : clamp((v - Math.sign(v) * sweet) / 0.12, -1, 1);
    if (meter.power > 1) acc += (Math.random() < 0.5 ? -1 : 1) * ((meter.power - 1) / 0.05) * tune.overErr * 0.6;
    acc = clamp(acc, -1, 1);
    const power = meter.power; meter = null; syncActive(); vibrate(25);
    flash = { t: performance.now(), meter: true, power, acc, v };
    onSwing({ power: Math.max(0.02, power), accuracy: acc, rawPower: power });
  }
  function meterUpdate(now = performance.now()) {
    if (!meter) return; const full = T().meterT * 1000;
    if (meter.phase === 'up') {
      meter.v = meterValue(now); onPower?.(meter.v);
      if (now - meter.t0 >= full * 1.25) { meter.power = 1.05; meter.phase = 'down'; meter.t0 += full * 1.25; meter.from = 1.05; }
    }
    if (meter.phase === 'down') { meter.v = Math.min(meter.from, meterValue(now)); if (meter.v < -0.12) finishMeter(-0.12); }
  }

  stage.addEventListener('pointerdown', down);
  stage.addEventListener('pointermove', move);
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', lost);
  // iPhone: without this a swing near the edge can turn into the browser's back gesture, and a long hold into text selection
  stage.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });

  // Reading the HUD's position makes the browser lay the page out, so the gauge looks for free space a few times a second.
  function getClearance(o) {
    const now = performance.now();
    if (now - clearanceAt > 200) { clearance = o.getClearance?.() || null; clearanceAt = now; }
    return clearance;
  }

  function draw() {
    meterUpdate();
    const o = getOpts();
    const dragging = !!(g && (g.phase === 'back' || g.phase === 'forward'));
    const showingMeter = !!(meter || (o.enabled && o.style === 'meter') || (flash && flash.meter));
    const showingFlashDrag = !!(flash && !flash.meter);
    const idle = !dragging && !showingMeter && !showingFlashDrag;
    if (idle && blank) return; // an untouched canvas costs the phone nothing
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    lastGaugeRect = null; blank = idle;
    if (idle) { clearanceAt = -1e9; return; }
    const cl = getClearance(o);
    const tc = activeTheme().canvas;
    if (dragging) drawGauge(g.sx, g.sy, g.range, g.phase === 'forward' ? g.bottom.power : g.power, o, g, cl, tc);
    if (showingMeter) drawMeter(o, flash && flash.meter ? flash : null, cl, tc);
    if (flash) {
      const age = (performance.now() - flash.t) / 600; if (age > 1) flash = null;
      else if (!flash.meter) {
        ctx.globalAlpha = 1 - age; drawGauge(flash.sx, flash.sy, flash.range, flash.power, o, null, cl, tc);
        ctx.strokeStyle = accColor(flash.acc, tc); ctx.lineWidth = 4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(flash.bx, flash.by); ctx.lineTo(flash.ex, flash.ey); ctx.stroke(); ctx.globalAlpha = 1;
      }
    }
  }
  function accColor(a, tc) { const x = Math.abs(a); return x < 0.12 ? tc.sweetColor : x < 0.45 ? tc.fillStops[1] : tc.overFill; }
  function rectOverlapArea(a, b) {
    if (!a || !b) return 0;
    const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
    const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    return ox > 0 && oy > 0 ? ox * oy : 0;
  }
  function segIntersectsRect(p1, p2, r) {
    if (!r) return false;
    // Sample along segment for fast, exact screen-space intersection with slight stroke padding
    const rx0 = r.x0 - 4, ry0 = r.y0 - 4, rx1 = r.x1 + 4, ry1 = r.y1 + 4;
    if (Math.max(p1.x, p2.x) < rx0 || Math.min(p1.x, p2.x) > rx1 || Math.max(p1.y, p2.y) < ry0 || Math.min(p1.y, p2.y) > ry1) return false;
    for (let i = 0; i <= 8; i++) {
      const t = i / 8; const x = p1.x + (p2.x - p1.x) * t, y = p1.y + (p2.y - p1.y) * t;
      if (x >= rx0 && x <= rx1 && y >= ry0 && y <= ry1) return true;
    }
    return false;
  }
  function scoreRect(r, cl, includeIdleHud) {
    let score = 0;
    // Viewport bounds penalty
    if (r.x0 < 6 || r.y0 < 6 || r.x1 > W - 6 || r.y1 > H - 6) score += 1e7;
    if (!cl) return score;
    const hudObs = [cl.topLeft, cl.topRight, cl.extraBox];
    if (includeIdleHud) hudObs.push(cl.sideBox, cl.caddieBox);
    for (const o of hudObs) score += rectOverlapArea(r, o) * 12;
    score += rectOverlapArea(r, cl.golferBox) * 20;
    score += rectOverlapArea(r, cl.ballBox) * 24;
    const pts = cl.targetPts || [];
    for (let i = 0; i < pts.length - 1; i++) {
      if (segIntersectsRect(pts[i], pts[i + 1], r)) score += 6000;
    }
    return score;
  }
  function themedBox(x, y, w, hh, bg, stroke, tc, radiusOverride = null) {
    const rad = radiusOverride ?? (tc.radius > 40 ? hh / 2 : tc.radius);
    ctx.save();
    if (tc.hardShadow) {
      ctx.fillStyle = tc.barShadow;
      roundRect(x + 3, y + 3, w, hh, rad);
      ctx.fill();
    } else {
      ctx.shadowColor = tc.barShadow; ctx.shadowBlur = 10; ctx.shadowOffsetY = 3;
    }
    ctx.fillStyle = bg; roundRect(x, y, w, hh, rad); ctx.fill();
    ctx.restore();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = tc.hardShadow ? 2 : 1.5; roundRect(x, y, w, hh, rad); ctx.stroke(); }
  }
  function fmtLabel(text, tc) { return tc.uppercase ? text.toUpperCase() : text; }

  function drawGauge(sx, sy, range, power, o, gg, cl, tc) {
    const pctText = `${Math.round(power * 100)}%`;
    const isOver = power > 1;
    const statusText = gg && gg.phase === 'back' ? fmtLabel(gg.nearStart ? 'Release to cancel' : power > 0.08 ? 'Flick up to swing' : 'Pull down', tc) : null;
    const overText = gg && gg.phase === 'back' && isOver ? fmtLabel('Overswing', tc) : null;

    ctx.font = `800 18px ${tc.font}`;
    const pillW = Math.max(62, Math.ceil(ctx.measureText(pctText).width) + 20);
    const pillH = 32;
    const statusH = statusText ? 24 : 0;
    const statusGap = statusText ? 8 : 0;
    const overHSlot = 26;
    ctx.font = `700 11px ${tc.font}`;
    const sw = statusText ? Math.ceil(ctx.measureText(statusText).width) + 18 : 0;

    // Dock the gauge cleanly in the outer side corridor where .hud-side just faded out,
    // strictly below the top corner buttons/wind and clear of golfer, ball, and target line.
    const prefRight = !o.leftHanded;
    const sideCandidates = prefRight ? [true, false] : [false, true];
    const barHalf = 13;
    const pillGap = 10;

    const buildCandidate = (onRight, yFrac) => {
      const x = onRight ? W - 12 - barHalf : 12 + barHalf;
      const labelDir = onRight ? -1 : 1;
      const px = onRight ? x - barHalf - pillGap - pillW : x + barHalf + pillGap;
      const barSpanX0 = Math.min(x - barHalf - 2, px);
      const barSpanX1 = Math.max(x + barHalf + 2, px + pillW);
      // Compute ceiling strictly below any top HUD obstacle overlapping this corridor
      let ceilY = 12;
      if (cl) {
        for (const obs of [cl.topLeft, cl.topRight, cl.extraBox]) {
          if (obs && obs.x1 > barSpanX0 - 20 && obs.x0 < barSpanX1 + 20) ceilY = Math.max(ceilY, obs.y1 + 8);
        }
      } else {
        ceilY = H <= 500 ? 104 : 158;
      }
      const topPad = ceilY + statusH + statusGap + 8;
      const botPad = 14 + (overText ? overHSlot + 6 : 8);
      const availH = Math.max(84, H - topPad - botPad);
      const maxBarH = Math.min(204, Math.max(72, Math.floor(availH * 0.82)));
      const barH = clamp(Math.round(Math.min(Math.max(range, 108), maxBarH)), 72, maxBarH);
      const overH = Math.max(14, Math.round(barH * 0.18));
      const totalH = barH + overH;
      const slack = Math.max(0, H - botPad - topPad - totalH);
      const top = Math.round(topPad + slack * yFrac);
      const bot = top + barH;
      const sxPill = onRight ? clamp(x + barHalf - sw, 8, W - 8 - sw) : clamp(x - barHalf, 8, W - 8 - sw);
      const syPill = top - 8 - statusGap - statusH;
      const fullX0 = Math.min(barSpanX0, statusText ? sxPill : barSpanX0);
      const fullX1 = Math.max(barSpanX1, statusText ? sxPill + sw : barSpanX1);
      const fullY0 = statusText ? syPill : top - 8;
      const fullY1 = bot + overH + 8 + (overText ? overHSlot + 4 : 0);
      return { onRight, x, labelDir, px, top, bot, barH, overH, totalH, sxPill, syPill, rect: { x0: fullX0, y0: fullY0, x1: fullX1, y1: fullY1 } };
    };

    let best = null; let bestScore = Infinity;
    for (const onRight of sideCandidates) {
      for (const yFrac of [0.55, 0.25, 0.85, 0.0, 1.0]) {
        const cand = buildCandidate(onRight, yFrac);
        const sc = scoreRect(cand.rect, cl, false) + (onRight === prefRight ? 0 : 120);
        if (sc < bestScore) { bestScore = sc; best = cand; }
        if (sc === 0) break;
      }
      if (bestScore === 0) break;
    }

    const { x, labelDir, px, top, bot, barH, overH, totalH, sxPill, syPill, rect } = best;
    lastGaugeRect = { ...rect, kind: 'drag' };

    // Subtle touch anchor ring (ultra-subtle unless returning to cancel zone so golfer/ball stay completely clean)
    if (gg) {
      ctx.save();
      ctx.strokeStyle = gg.nearStart ? tc.cancelBg : 'rgba(255,255,255,0.16)';
      ctx.lineWidth = gg.nearStart ? 2.5 : 1.25;
      ctx.beginPath(); ctx.arc(sx, sy, gg.nearStart ? 18 : 11, 0, Math.PI * 2); ctx.stroke();
      const last = gg.samples[gg.samples.length - 1];
      ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(last.x, last.y); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.beginPath(); ctx.arc(last.x, last.y, 4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // Gauge housing
    const barRad = tc.radius > 40 ? 13 : Math.min(tc.radius + 2, 11);
    themedBox(x - barHalf, top - 8, barHalf * 2, totalH + 16, tc.barBg, tc.barBorder, tc, barRad);

    // Inner track + overswing zone
    const innerR = Math.min(barRad, 6);
    ctx.fillStyle = tc.trackBg; roundRect(x - 7, top, 14, totalH, innerR); ctx.fill();
    ctx.fillStyle = tc.overZone; roundRect(x - 7, bot, 14, overH, innerR); ctx.fill();

    // Active fill
    const fill = Math.min(power, 1) * barH + (power > 1 ? ((power - 1) / 0.05) * overH : 0);
    const grad = ctx.createLinearGradient(0, top, 0, bot);
    grad.addColorStop(0, tc.fillStops[0]); grad.addColorStop(0.68, tc.fillStops[1]); grad.addColorStop(1, tc.fillStops[2]);
    if (fill > 0.5) { ctx.fillStyle = grad; roundRect(x - 7, top, 14, Math.min(fill, barH), innerR); ctx.fill(); }
    if (power > 1) { ctx.fillStyle = tc.overFill; roundRect(x - 7, bot, 14, Math.min(overH, fill - barH), innerR); ctx.fill(); }

    // 100% mark + decile ticks
    ctx.fillStyle = tc.markColor; ctx.fillRect(x - 15, bot - 1.5, 30, 3);
    for (let i = 1; i < 10; i++) { ctx.fillStyle = 'rgba(255,255,255,0.42)'; ctx.fillRect(x - 10, top + (barH * i) / 10, 5, 1.5); }

    // Putting target power marker (clean triangle on the bar)
    if (o.putting && o.targetPower) {
      const ty = top + Math.min(1, o.targetPower) * barH;
      ctx.fillStyle = tc.fillStops[1];
      ctx.beginPath();
      ctx.moveTo(x + labelDir * 16, ty - 6); ctx.lineTo(x + labelDir * 8, ty); ctx.lineTo(x + labelDir * 16, ty + 6);
      ctx.closePath(); ctx.fill();
    }

    // Percentage badge tracking the fill tip inside the docked corridor
    const tipY = clamp(top + Math.min(fill, totalH), top + pillH / 2, top + totalH - pillH / 2);
    const py = clamp(tipY - pillH / 2, top - 4, top + totalH - pillH + 4);
    themedBox(px, py, pillW, pillH, isOver ? tc.overBg : tc.pillBg, isOver ? tc.overBorder : tc.pillBorder, tc);
    ctx.font = `800 18px ${tc.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = isOver ? tc.overText : tc.pillText;
    ctx.fillText(pctText, px + pillW / 2, py + pillH / 2 + 0.5);

    // Status pill strictly above the docked bar
    if (statusText) {
      const isCancel = !!gg?.nearStart;
      themedBox(sxPill, syPill, sw, statusH, isCancel ? tc.cancelBg : tc.statBg, isCancel ? tc.pillBorder : tc.statBorder, tc);
      ctx.font = `700 11px ${tc.font}`;
      ctx.fillStyle = isCancel ? tc.cancelText : tc.statText;
      ctx.fillText(statusText, sxPill + sw / 2, syPill + statusH / 2 + 0.5);
    }

    if (overText) {
      ctx.font = `800 11px ${tc.font}`;
      const ow = Math.ceil(ctx.measureText(overText).width) + 18;
      const ox = best.onRight ? clamp(x + barHalf - ow, 8, W - 8 - ow) : clamp(x - barHalf, 8, W - 8 - ow);
      const oy = Math.min(H - 28, bot + overH + 12);
      themedBox(ox, oy, ow, 22, tc.overBg, tc.overBorder, tc);
      ctx.fillStyle = tc.overText;
      ctx.fillText(overText, ox + ow / 2, oy + 11.5);
    }
    ctx.textBaseline = 'alphabetic';
  }

  function drawMeter(o, flashState, cl, tc) {
    const isShortLand = H <= 480;
    const hh = isShortLand ? 18 : 22;
    const padX = 10, padY = 8;
    const headH = 26, headGap = 6;
    const boxH = hh + padY * 2;
    const totalH = headH + headGap + boxH;
    const includeIdleHud = !meter;

    // Build candidate horizontal placements in open sky / clear corridors and pick the 0-overlap winner.
    const candidates = [];
    const addCand = (x0, yTop, w, prefPenalty = 0) => {
      const cw = Math.round(clamp(w, 168, Math.min(380, W - 24)));
      const cx0 = Math.round(clamp(x0, 12, Math.max(12, W - 12 - cw)));
      const cyTop = Math.round(clamp(yTop, 8, Math.max(8, H - 8 - totalH)));
      const barY = cyTop + headH + headGap + padY;
      const rect = { x0: cx0 - padX, y0: cyTop, x1: cx0 + cw + padX, y1: cyTop + totalH };
      candidates.push({ x0: cx0, y: barY, w: cw, headY: cyTop, rect, prefPenalty });
    };

    const tlR = cl?.topLeft ? cl.topLeft.x1 : 210;
    const trL = cl?.topRight ? cl.topRight.x0 : W - 210;
    const topMaxB = Math.max(cl?.topLeft?.y1 || 88, cl?.topRight?.y1 || 148);
    const tlB = cl?.topLeft?.y1 || 88;
    const trB = cl?.topRight?.y1 || 148;

    // 1. Top-center open sky gap between .hud-tl and .hud-tr (landscape phone, tablet, desktop)
    const gapW = trL - tlR - 20;
    if (gapW >= 188) {
      const w = Math.min(gapW - 20, 360);
      addCand(tlR + 10 + (gapW - w) / 2, 10, w, 0);
      addCand(tlR + 10 + (gapW - Math.min(w, 240)) / 2, 10, Math.min(w, 240), 10);
    }

    // 2. Full-width upper open sky band right below top HUD (ideal on portrait phones & tablets)
    const skyW = Math.min(W - 44, 360);
    addCand((W - skyW) / 2, topMaxB + 8, skyW, W < H ? 0 : 15);
    // Also try tucked under the shorter top corner (left-biased or right-biased sky)
    if (cl?.topLeft && cl?.topRight) {
      const underLeftW = Math.min(trL - 28, 300);
      if (underLeftW >= 188) addCand(22, tlB + 8, underLeftW, 25);
      const underRightW = Math.min(W - tlR - 28, 300);
      if (underRightW >= 188) addCand(W - 22 - underRightW, trB + 8, underRightW, 25);
    }

    // 3. Stepped upper-sky scan (handles uphill holes / unusual aspect ratios)
    for (let y = topMaxB + 16; y < H * 0.48; y += 22) {
      addCand((W - skyW) / 2, y, skyW, 40);
      addCand(W - 22 - Math.min(240, W * 0.5), y, Math.min(240, W * 0.5), 55);
      addCand(22, y, Math.min(240, W * 0.5), 55);
    }

    // 4. Bottom clear strip (between Hamish and side rail, strictly below golfer & ball)
    const cRight = cl?.caddieBox && includeIdleHud ? (o.leftHanded ? 16 : cl.caddieBox.x1 + 10) : (o.leftHanded ? 16 : 74);
    const sLeft = cl?.sideBox && includeIdleHud ? (o.leftHanded ? W - 16 : cl.sideBox.x0 - 10) : (o.leftHanded ? W - 74 : W - 140);
    const botLeft = o.leftHanded ? (cl?.sideBox && includeIdleHud ? cl.sideBox.x1 + 10 : 140) : cRight;
    const botRight = o.leftHanded ? (cl?.caddieBox && includeIdleHud ? cl.caddieBox.x0 - 10 : W - 74) : sLeft;
    if (botRight - botLeft >= 196) {
      const bw = Math.min(botRight - botLeft - 20, 360);
      addCand(botLeft + (botRight - botLeft - bw) / 2, H - totalH - 12, bw, 30);
    }

    let best = candidates[0]; let bestScore = Infinity;
    for (const c of candidates) {
      const sc = scoreRect(c.rect, cl, includeIdleHud) + c.prefPenalty;
      if (sc < bestScore) { bestScore = sc; best = c; }
      if (sc === 0) break;
    }

    const { x0, y, w, headY, rect } = best;
    lastGaugeRect = { ...rect, kind: 'meter' };

    const zero = x0 + w * 0.12;
    const scale = (w * 0.8) / 1.05;
    const activePower = meter ? (meter.phase === 'up' ? meter.v : meter.power) : flashState ? flashState.power : 0;
    const pctVal = Math.max(0, Math.round(activePower * 100));
    const isOver = activePower > 1;
    const alpha = flashState && !meter ? Math.max(0, 1 - (performance.now() - flashState.t) / 600) : 1;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Header row above the bar: percentage pill + concise prompt pill side-by-side
    const pctLabel = fmtLabel(isOver ? `Over ${pctVal}%` : `${pctVal}%`, tc);
    const promptRaw = flashState && !meter ? (Math.abs(flashState.acc) < 0.12 ? 'Pure strike!' : 'Struck')
      : !meter ? 'Tap to swing' : meter.phase === 'up' ? 'Tap for power' : 'Tap in green';
    const prompt = fmtLabel(promptRaw, tc);

    ctx.font = `800 14px ${tc.font}`;
    const badgeW = Math.max(54, Math.ceil(ctx.measureText(pctLabel).width) + 16);
    ctx.font = `700 11px ${tc.font}`;
    const promptW = Math.ceil(ctx.measureText(prompt).width) + 16;
    const gap = 6;
    const rowW = badgeW + gap + promptW;
    const rowX = clamp(x0 + w / 2 - rowW / 2, rect.x0, Math.max(rect.x0, rect.x1 - rowW));

    themedBox(rowX, headY, badgeW, headH, isOver ? tc.overBg : tc.pillBg, isOver ? tc.overBorder : tc.pillBorder, tc);
    ctx.font = `800 14px ${tc.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = isOver ? tc.overText : tc.pillText;
    ctx.fillText(pctLabel, rowX + badgeW / 2, headY + headH / 2 + 0.5);

    themedBox(rowX + badgeW + gap, headY, promptW, headH, tc.statBg, tc.statBorder, tc);
    ctx.font = `700 11px ${tc.font}`;
    ctx.fillStyle = tc.statText;
    ctx.fillText(prompt, rowX + badgeW + gap + promptW / 2, headY + headH / 2 + 0.5);

    // Housing
    const barRad = tc.radius > 40 ? 14 : Math.min(tc.radius + 2, 12);
    themedBox(x0 - padX, y - padY, w + padX * 2, hh + padY * 2, tc.barBg, tc.barBorder, tc, barRad);

    // Inner track + overswing tint
    const innerR = Math.min(barRad, 7);
    ctx.fillStyle = tc.trackBg; roundRect(x0, y, w, hh, innerR); ctx.fill();
    ctx.fillStyle = tc.overZone; ctx.fillRect(zero + scale, y, Math.max(0, x0 + w - (zero + scale)), hh);

    // Sweet spot & 100% mark
    const sweet = T().meterSweet * scale;
    ctx.fillStyle = tc.sweetColor; ctx.fillRect(zero - sweet, y - 3, sweet * 2, hh + 6);
    ctx.fillStyle = tc.markColor; ctx.fillRect(zero + scale - 1.5, y - 3, 3, hh + 6);
    if (o.putting && o.targetPower) {
      ctx.fillStyle = tc.fillStops[1]; ctx.fillRect(zero + scale * Math.min(1, o.targetPower) - 2, y - 5, 4, hh + 10);
    }

    // Power fill bar
    if (activePower > 0.005) {
      const fillW = Math.min(activePower, 1) * scale;
      const grad = ctx.createLinearGradient(zero, 0, zero + scale, 0);
      grad.addColorStop(0, tc.fillStops[0]); grad.addColorStop(0.7, tc.fillStops[1]); grad.addColorStop(1, tc.fillStops[2]);
      ctx.fillStyle = grad; roundRect(zero, y + 3, fillW, hh - 6, Math.min(innerR, 5)); ctx.fill();
      if (isOver) {
        ctx.fillStyle = tc.overFill;
        roundRect(zero + scale, y + 3, Math.max(2, (activePower - 1) * scale), hh - 6, 3); ctx.fill();
      }
    }

    // Moving needle
    const needleV = meter ? meter.v : flashState ? flashState.v : null;
    if (needleV !== null) {
      const nx = clamp(zero + needleV * scale, x0 - 3, x0 + w + 3);
      ctx.fillStyle = flashState ? accColor(flashState.acc, tc) : tc.markColor;
      ctx.fillRect(nx - 1.5, y - 6, 3, hh + 12);
    }

    ctx.textBaseline = 'alphabetic';
    ctx.restore();
  }
  function roundRect(x, y, w, hh, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, Math.max(0, hh), Math.min(r, Math.max(0, hh) / 2)) : ctx.rect(x, y, w, hh); }
  return {
    draw, resize,
    reset() { g = null; meter = null; lastGaugeRect = null; syncActive(); },
    dispose() { removeEventListener('resize', resize); },
    get busy() { return !!(g && g.phase !== 'pending' && g.phase !== 'aim') || !!meter; },
    get gaugeRect() { return lastGaugeRect ? { ...lastGaugeRect } : null; },
  };
}
