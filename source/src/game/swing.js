// Swing input: "drag" (pull down for power, flick up to strike) and "meter" (classic three-tap).
// Horizontal drags on the 3D view rotate the aim in both styles.
import { vibrate } from '../ui/dom.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TUNING = {
  // accuracy is the RAW value -1..1 (physics halves it in relaxed). Pro: 0.2 already misses a drive ~28 yds,
  // so a decent flick (within ~6 degrees) stays inside +-0.15.
  relaxed: { sweetDeg: 8, maxDeg: 35, overErr: 0.25, slowMin: 0.96, noise: 0.0, meterT: 1.35, meterSweet: 0.045 },
  pro: { sweetDeg: 3, maxDeg: 25, overErr: 0.35, slowMin: 0.88, noise: 0.03, meterT: 0.95, meterSweet: 0.018 },
};

export function createSwingInput({ stage, canvas, getOpts, onAim, onSwing, onCancel, onPower, onTick }) {
  const ctx = canvas.getContext('2d');
  let dpr = 1, W = 0, H = 0;
  function resize() { dpr = Math.min(2, devicePixelRatio || 1); W = stage.clientWidth; H = stage.clientHeight; canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.width = W + 'px'; canvas.style.height = H + 'px'; }
  addEventListener('resize', resize); resize();

  let g = null;          // active drag gesture
  let meter = null;      // meter state
  let flash = null;      // post-strike visual
  let lastTick = 0;

  const T = () => TUNING[getOpts().difficulty] || TUNING.relaxed;

  function down(e) {
    const o = getOpts(); if (!o.enabled) return;
    if (e.button !== undefined && e.button > 0) return;
    try { stage.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    if (o.style === 'meter' && meter && meter.phase !== 'idle') { meterTap(); g = { id: e.pointerId, phase: 'meterTap', sx: e.clientX, sy: e.clientY }; return; }
    // pull length for 100%: a third of the screen, but always reachable from where the thumb lands (short landscape screens)
    const room = H - e.clientY - 18;
    const range = clamp(Math.min(H * 0.32, room), Math.min(70, Math.max(48, room)), Math.max(70, H * 0.32));
    g = { id: e.pointerId, phase: 'pending', sx: e.clientX, sy: e.clientY, lx: e.clientX, range, samples: [{ x: e.clientX, y: e.clientY, t: e.timeStamp || performance.now() }], power: 0, bottom: null };
  }
  function move(e) {
    if (!g || e.pointerId !== g.id) return;
    const o = getOpts(); const x = e.clientX, y = e.clientY, t = e.timeStamp || performance.now();
    g.samples.push({ x, y, t }); if (g.samples.length > 40) g.samples.shift();
    const dx = x - g.sx, dy = y - g.sy;
    if (g.phase === 'pending') {
      if (Math.hypot(dx, dy) < 10) return;
      if (o.style === 'drag' && dy > 0 && Math.abs(dy) > Math.abs(dx) * 0.8) g.phase = 'back';
      else g.phase = 'aim';
    }
    if (g.phase === 'aim') { onAim(x - g.lx); g.lx = x; return; }
    if (g.phase === 'back') {
      const pull = Math.max(0, y - g.sy);
      const vy = velY(); // px/ms, negative = moving up
      const prev = g.samples[g.samples.length - 2]; const stepUp = prev ? prev.y - y : 0; // px moved up since the last event
      const fast = vy < -0.35 || stepUp > 16; // a flick, not a slow power adjustment
      // slow thumbs: pushing back up past the start point is a swing too (the slow tempo costs a little power)
      // peak = where the latest downward pull turned round (a slow rise adjusts the gauge, but the swing starts from here)
      const raw = y - g.sy; const rising = g.lastPull !== undefined && raw < g.lastPull - 0.5;
      if (!g.peak || pull >= g.peak.pull || (!rising && g.wasRising && raw > g.lastPull + 0.5)) g.peak = { x, y, pull, power: pull <= g.range ? pull / g.range : 1 + Math.min(0.05, ((pull - g.range) / g.range) * 0.25), t };
      if (raw !== g.lastPull) g.wasRising = rising; g.lastPull = raw;
      const pastStart = g.peak && g.peak.pull > 25 && y < g.sy - 18;
      if (pastStart && !(fast && g.bottom && g.bottom.pull > 25)) { g.bottom = g.peak; g.phase = 'forward'; g.fwdStart = g.peak.t; }
      else if (g.bottom && g.bottom.pull > 25 && fast && g.bottom.y - y > 12) { g.phase = 'forward'; g.fwdStart = g.bottom.t; }
      else {
        g.power = pull <= g.range ? pull / g.range : 1 + Math.min(0.05, ((pull - g.range) / g.range) * 0.25);
        if (!g.bottom || pull >= g.bottom.pull || !fast) g.bottom = { x, y, pull, power: g.power, t };
        const tick = Math.floor(g.power * 10);
        if (tick !== lastTick) { const crossed = lastTick < 10 && tick >= 10; lastTick = tick; onTick?.(g.power, crossed); vibrate(g.power > 1 ? (crossed ? [18, 40, 18] : 14) : 5); }
        g.nearStart = pull < 14 && g.bottom && g.bottom.pull > 25;
        onPower?.(g.power);
      }
    }
    if (window.__swingLog) window.__swingLog.push([g.phase, Math.round(y - g.sy), g.peak ? Math.round(g.peak.pull) : null, g.bottom ? Math.round(g.bottom.pull) : null]);
    if (g.phase === 'forward') {
      if (y <= g.sy) strike(x, y, t);
    }
  }
  function up(e) {
    if (!g || e.pointerId !== g.id) return;
    const o = getOpts();
    if (g.phase === 'pending' && o.style === 'meter' && o.enabled && (!meter || meter.phase === 'idle')) startMeter();
    else if (g.phase === 'back') {
      // a quick flick can end with the release event alone: count it if the thumb came back up most of the way, fast
      const y = e.clientY, t = e.timeStamp || performance.now(); const b = g.bottom;
      if (b && b.pull > 25 && b.y - y > b.pull * 0.5 && t - b.t < 260 && !g.nearStart) strike(e.clientX, y, t);
      else if (g.nearStart) onCancel?.('Released at the start, so no shot was played.');
      else if (g.power > 0.06) onCancel?.('Flick upward to swing. Drag back to the start to cancel.'); else onCancel?.(null);
    }
    else if (g.phase === 'forward') {
      const x = e.clientX, y = e.clientY; const travelled = g.bottom.y - y;
      if (travelled > g.bottom.pull * 0.45) strike(x, y, e.timeStamp || performance.now()); else onCancel?.('Swing cancelled.');
    }
    if (g && g.phase !== 'struck') g = null;
    else g = null;
  }
  function velY() {
    const s = g.samples; const now = s[s.length - 1]; let i = s.length - 1;
    while (i > 0 && now.t - s[i - 1].t < 70) i--;
    const a = s[Math.max(0, i - 1)]; const dt = Math.max(1, now.t - a.t); return (now.y - a.y) / dt;
  }
  function strike(x, y, t) {
    const o = getOpts(); const tune = T(); const b = g.bottom;
    const fdx = x - b.x, fdy = Math.max(1, b.y - y);
    const ang = (Math.atan2(fdx, fdy) * 180) / Math.PI;
    let acc = Math.abs(ang) <= tune.sweetDeg ? ang / tune.sweetDeg * 0.04 : Math.sign(ang) * clamp((Math.abs(ang) - tune.sweetDeg) / (tune.maxDeg - tune.sweetDeg), 0, 1) * 0.96 + Math.sign(ang) * 0.04;
    const dur = Math.max(1, t - (g.fwdStart || b.t)); const speed = (fdy / dur) / (g.range / 1000); // ranges per second
    let power = b.power;
    if (!o.putting) power *= clamp(tune.slowMin + (1 - tune.slowMin) * (speed / 3), tune.slowMin, 1);
    if (b.power > 1) acc += (Math.random() < 0.5 ? -1 : 1) * ((b.power - 1) / 0.05) * tune.overErr;
    acc += (Math.random() * 2 - 1) * tune.noise;
    acc = clamp(acc, -1, 1);
    flash = { t: performance.now(), sx: g.sx, sy: g.sy, bx: b.x, by: b.y, ex: x, ey: y, range: g.range, power: b.power, acc };
    g.phase = 'struck'; g = null; vibrate(Math.abs(acc) < 0.06 && !o.putting ? [12, 30, 30] : 25);
    onSwing({ power: clamp(power, 0.02, 1.05), accuracy: acc, rawPower: b.power, tempo: speed });
  }
  // ---- meter ----
  function startMeter() { meter = { phase: 'up', t0: performance.now(), v: 0, power: 0 }; onPower?.(0); }
  function meterTap() {
    if (!meter) return;
    if (meter.phase === 'up') { meter.power = Math.min(1.05, meter.v); meter.phase = 'down'; meter.t0 = performance.now(); meter.from = meter.v; vibrate(8); onTick?.(meter.power); }
    else if (meter.phase === 'down') finishMeter(meter.v);
  }
  function finishMeter(v) {
    const tune = T(); const sweet = tune.meterSweet;
    let acc = Math.abs(v) <= sweet ? 0 : clamp((v - Math.sign(v) * sweet) / 0.12, -1, 1);
    if (meter.power > 1) acc += (Math.random() < 0.5 ? -1 : 1) * ((meter.power - 1) / 0.05) * tune.overErr * 0.6;
    acc = clamp(acc, -1, 1);
    const power = meter.power; meter = null; vibrate(25);
    flash = { t: performance.now(), meter: true, power, acc };
    onSwing({ power: Math.max(0.02, power), accuracy: acc, rawPower: power });
  }
  function meterUpdate() {
    if (!meter) return; const tune = T(); const now = performance.now(); const u = (now - meter.t0) / 1000 / tune.meterT;
    if (meter.phase === 'up') { meter.v = Math.min(1.05, u * 1.05); onPower?.(meter.v); if (u >= 1.25) { meter.power = 1.05; meter.phase = 'down'; meter.t0 = now; meter.from = 1.05; } }
    else if (meter.phase === 'down') { meter.v = meter.from - u * 1.05 * 1.1; if (meter.v < -0.12) finishMeter(-0.12); }
  }

  stage.addEventListener('pointerdown', down);
  stage.addEventListener('pointermove', move);
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', () => { g = null; });

  function draw() {
    meterUpdate();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const o = getOpts();
    if (g && (g.phase === 'back' || g.phase === 'forward')) drawGauge(g.sx, g.sy, g.range, g.phase === 'forward' ? g.bottom.power : g.power, o, g);
    if (meter || (o.enabled && o.style === 'meter')) drawMeter(o);
    if (flash) {
      const age = (performance.now() - flash.t) / 600; if (age > 1) flash = null;
      else if (!flash.meter) {
        ctx.globalAlpha = 1 - age; drawGauge(flash.sx, flash.sy, flash.range, flash.power, o, null);
        ctx.strokeStyle = accColor(flash.acc); ctx.lineWidth = 6; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(flash.bx, flash.by); ctx.lineTo(flash.ex, flash.ey); ctx.stroke(); ctx.globalAlpha = 1;
      }
    }
  }
  function accColor(a) { const x = Math.abs(a); return x < 0.12 ? '#7cf29a' : x < 0.45 ? '#ffd166' : '#ff6b6b'; }
  function drawGauge(sx, sy, range, power, o, gg) {
    const x = sx + (o.leftHanded ? -46 : 46); const top = sy, bot = sy + range; const over = range * 0.2;
    ctx.fillStyle = 'rgba(10,30,20,.55)'; roundRect(x - 11, top - 8, 22, range + over + 16, 11); ctx.fill();
    const fill = Math.min(power, 1) * range + (power > 1 ? ((power - 1) / 0.05) * over : 0);
    const grad = ctx.createLinearGradient(0, top, 0, bot); grad.addColorStop(0, '#9be7a0'); grad.addColorStop(0.7, '#f4e285'); grad.addColorStop(1, '#ffb347');
    ctx.fillStyle = grad; roundRect(x - 7, top, 14, Math.min(fill, range), 7); ctx.fill();
    if (power > 1) { ctx.fillStyle = '#ff6b6b'; roundRect(x - 7, bot, 14, fill - range, 7); ctx.fill(); }
    ctx.fillStyle = '#fff'; ctx.fillRect(x - 15, bot - 1.5, 30, 3);
    for (let i = 1; i < 10; i++) { ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fillRect(x - 11, top + (range * i) / 10, 5, 1.5); }
    if (o.putting && o.targetPower) { const ty = top + Math.min(1, o.targetPower) * range; ctx.fillStyle = '#ffe066'; ctx.beginPath(); ctx.moveTo(x - 20, ty - 7); ctx.lineTo(x - 11, ty); ctx.lineTo(x - 20, ty + 7); ctx.fill(); }
    // start ring (cancel zone) and finger line
    ctx.strokeStyle = gg?.nearStart ? '#ffd166' : 'rgba(255,255,255,.7)'; ctx.lineWidth = gg?.nearStart ? 3 : 2; ctx.beginPath(); ctx.arc(sx, sy, gg?.nearStart ? 20 : 16, 0, Math.PI * 2); ctx.stroke();
    if (gg) {
      const s = gg.samples; ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(sx, sy);
      const last = s[s.length - 1]; ctx.lineTo(last.x, last.y); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(last.x, last.y, 9, 0, Math.PI * 2); ctx.fill();
    }
    ctx.font = '700 22px system-ui, sans-serif'; ctx.textAlign = o.leftHanded ? 'right' : 'left'; ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 4;
    const label = o.putting && o.puttMaxYds ? `${Math.round(power * 100)}%` : `${Math.round(power * 100)}%`;
    ctx.fillText(label, x + (o.leftHanded ? -22 : 22), top + Math.min(fill, range + over) + 8);
    ctx.font = '600 15px system-ui, sans-serif';
    if (gg && gg.phase === 'back') {
      const lx = x + (o.leftHanded ? -22 : 22);
      if (gg.nearStart) { ctx.fillStyle = '#ffd166'; ctx.fillText('Release to cancel', lx, top + 14); }
      else ctx.fillText(power > 0.08 ? 'Flick up to swing' : 'Pull down', lx, top + 14);
      if (power > 1) { ctx.font = '800 16px system-ui, sans-serif'; ctx.fillStyle = '#ff6b6b'; ctx.fillText('OVERSWING', lx, top + range + over + 30); ctx.font = '600 13px system-ui, sans-serif'; ctx.fillStyle = '#ffd9d9'; ctx.fillText('more distance, less control', lx, top + range + over + 48); }
    }
    ctx.shadowBlur = 0;
  }
  function drawMeter(o) {
    const w = Math.min(W - 40, 420), x0 = (W - w) / 2, y = Math.max(70, Math.min(H * 0.5, H - 300)), hh = 22; const zero = x0 + w * 0.12; const scale = (w * 0.8) / 1.05;
    ctx.fillStyle = 'rgba(10,30,20,.6)'; roundRect(x0 - 8, y - 8, w + 16, hh + 16, 14); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.15)'; roundRect(x0, y, w, hh, 10); ctx.fill();
    const sweet = T().meterSweet * scale; ctx.fillStyle = '#7cf29a'; ctx.fillRect(zero - sweet, y - 4, sweet * 2, hh + 8);
    ctx.fillStyle = '#fff'; ctx.fillRect(zero + scale - 1, y - 4, 3, hh + 8);
    if (o.putting && o.targetPower) { ctx.fillStyle = '#ffe066'; ctx.fillRect(zero + scale * Math.min(1, o.targetPower) - 2, y - 6, 4, hh + 12); }
    if (meter) {
      if (meter.phase === 'down') { ctx.fillStyle = 'rgba(244,226,133,.8)'; ctx.fillRect(zero, y + 3, meter.power * scale, hh - 6); }
      const nx = zero + meter.v * scale; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(nx, y - 10); ctx.lineTo(nx - 7, y - 20); ctx.lineTo(nx + 7, y - 20); ctx.fill(); ctx.fillRect(nx - 1.5, y - 10, 3, hh + 20);
    }
    ctx.font = '600 15px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
    ctx.fillText(!meter ? 'Tap to start swing' : meter.phase === 'up' ? 'Tap to set power' : 'Tap in the green zone', W / 2, y + hh + 30);
  }
  function roundRect(x, y, w, hh, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, Math.max(0, hh), Math.min(r, Math.max(0, hh) / 2)) : ctx.rect(x, y, w, hh); }
  return { draw, resize, reset() { g = null; meter = null; }, get busy() { return !!(g && g.phase !== 'pending' && g.phase !== 'aim') || !!(meter); } };
}
