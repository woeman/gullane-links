// Watch me play for Gullane Links. Loaded only with ?watch=1 (see the small loader in index.html).
// Real rounds, real swings and the game's own physics; this file picks the shots, drives the camera and hides the buttons.
// How it is put together: 1 shield (nothing is saved)  2 director (clock, fades, camera)  3 golf (planning and hitting shots)
// 4 cameras  5 chapters and styles. Nothing here runs in normal play.
(() => {
  const K = window.WatchKit; if (!K || !K.on) return;
  const Q = new URLSearchParams(location.search);

  // ---------- 1. shield: every 'gullane.' key lives in memory for this visit, so no round, setting or stat is touched ----------
  const mem = new Map(); const P = Storage.prototype; const real = { get: P.getItem, set: P.setItem, del: P.removeItem };
  const mine = (st, k) => { try { return st === localStorage && String(k).startsWith('gullane.'); } catch { return true; } };
  P.setItem = function (k, v) { if (mine(this, k)) mem.set(String(k), String(v)); else real.set.call(this, k, v); };
  P.removeItem = function (k) { if (mine(this, k)) mem.delete(String(k)); else real.del.call(this, k); };
  P.getItem = function (k) { return mine(this, k) ? (mem.has(String(k)) ? mem.get(String(k)) : null) : real.get.call(this, k); };
  const quality = (() => {
    const want = Q.get('q'); if (['low', 'medium', 'high'].includes(want)) return want;
    const coarse = matchMedia('(pointer: coarse)').matches; if (coarse || Math.min(screen.width, screen.height) < 600) return 'low';
    let gpu = ''; try { const g = document.createElement('canvas').getContext('webgl2'); const x = g.getExtension('WEBGL_debug_renderer_info'); gpu = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)); g.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* guess below */ }
    if (/swiftshader|llvmpipe|software/i.test(gpu)) return 'low';
    const strong = /Apple M|RTX|GTX 1[0-9]|Radeon (RX|Pro)|Arc/i.test(gpu) && (navigator.hardwareConcurrency || 4) >= 6;
    return strong ? 'high' : 'medium';
  })();
  mem.set('gullane.settings', JSON.stringify({ sound: false, voice: false, flyover: false, quality })); // silent, no fly-over prompts
  mem.set('gullane.firstRoundDone', 'true'); mem.set('gullane.lessonOffered', 'true');

  // only the picture stays: no panels, buttons, gauge or speech bubbles
  const css = document.createElement('style');
  css.textContent = 'body.wk #app>:not(#game),body.wk #game>:not(canvas.gl){display:none!important}body.wk #wkFade{transition:none}body.wk{background:#000}#wkCard{position:fixed;inset:0;background:#000 center/cover;opacity:0;pointer-events:none;z-index:99997;transform-origin:50% 45%}#wkCard.on{animation:wkDrift 26s linear forwards}@keyframes wkDrift{to{transform:scale(1.16)}}';
  document.head.append(css);

  // ---------- 2. director ----------
  let G, A, T, S, W; // __golf, app, three.js, session, world
  const D = { t: 0, waits: [], fade: 1, fadeTo: 1, fadeV: 0, card: 0, cardTo: 0, wind: { dir: 0, speed: 3 }, mood: null, line: '', outfit: 0, slow: 1, lift: 1.45, expo: 1.14 };
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
  const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const easeIO = (x) => { x = clamp(x, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };
  const drift = (x) => x + Math.sin(Math.PI * 2 * x) * -0.06; // nearly linear, soft at both ends
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), yawTo = (a, b) => Math.atan2(b.x - a.x, -(b.z - a.z));
  const until = (fn, max = 60) => new Promise((r) => D.waits.push({ fn, end: D.t + max, r }));
  const wait = (s) => until(() => false, s);
  const real$ = (ms) => new Promise((r) => setTimeout(r, ms));
  function tickWaits() { for (let i = D.waits.length - 1; i >= 0; i--) { const w = D.waits[i]; if (D.t >= w.end || w.fn()) { D.waits.splice(i, 1); w.r(); } } }
  const fadeEl = () => document.getElementById('wkFade');
  async function fade(to, secs = 0.45) { D.fadeTo = to; D.fadeV = 1 / Math.max(0.01, secs); await until(() => D.fade === D.fadeTo, secs + 1); }
  async function cut(fn, out = 0.35, back = 0.45) { await fade(1, out); await fn?.(); await wait(0.12); fade(0, back); }

  // camera: a view is a function (C, t, dt) that writes where to stand, where to look and the lens
  const cam = { fn: null, t: 0, old: null, oldT: 0, blend: 0, C: null, B: null };
  function view(fn, blend = 0) { if (blend > 0 && cam.fn) { cam.old = cam.fn; cam.oldT = cam.t; } else cam.old = null; cam.fn = fn; cam.t = 0; cam.blend = blend; }
  const n1 = (t, s) => Math.sin(t * 0.61 + s) * 0.5 + Math.sin(t * 1.13 + s * 2.1) * 0.3 + Math.sin(t * 1.97 + s * 3.7) * 0.2;
  const lens = (f, aspect) => { const k = aspect >= 1.6 ? 1 : aspect >= 1 ? 1.08 : 1.42; return clamp(2 * Math.atan(Math.tan(f * Math.PI / 360) * k) * 180 / Math.PI, 4, 85); };
  function applyCamera(dt) {
    const c = A.engine.camera; if (!cam.fn) return; cam.t += dt; const C = cam.C; C.shake = 1; C.min = 0.22; cam.fn(C, cam.t, dt);
    if (cam.old) { cam.oldT += dt; const B = cam.B; B.shake = 1; B.min = 0.22; cam.old(B, cam.oldT, dt); const k = easeIO(cam.t / cam.blend); C.p.lerpVectors(B.p, C.p, k); C.l.lerpVectors(B.l, C.l, k); C.f = mix(B.f, C.f, k); if (k >= 1) cam.old = null; }
    const g = W.heightAt(C.p.x, C.p.z) + C.min; if (C.p.y < g) C.p.y = g;
    c.position.copy(C.p); const f = lens(C.f, c.aspect);
    { const dh = Math.hypot(C.l.x - C.p.x, C.l.z - C.p.z) || 0.01, top = Math.tan(f * 0.36 * Math.PI / 180) * dh; if (dh > 12 && C.l.y - C.p.y > top) C.l.y = C.p.y + top; } // always keep some links in the picture, never only sky if (Math.abs(f - c.fov) > 0.01) { c.fov = f; c.updateProjectionMatrix(); }
    c.lookAt(C.l); const h = 0.0011 * C.shake * Math.min(1.4, f / 40); c.rotateY(n1(D.t, 1) * h); c.rotateX(n1(D.t, 5) * h * 0.8); c.updateMatrixWorld();
  }

  // The game's frame-rate governor, moved to the cuts: a changed sharpness is never seen happening. If the lowest is still too slow, the
  // next chapter is built on a lighter quality.
  const governor = (() => {
    let last = 0, sum = 0, n = 0, good = 0; const lim = () => { const q = A.engine.quality, d = window.devicePixelRatio || 1; const top = Math.min(d, q === 'high' ? 2 : q === 'medium' || matchMedia('(pointer: coarse)').matches ? 1.5 : 1); return [Math.min(top, q === 'high' ? 0.9 : q === 'medium' ? 0.75 : 0.6), top]; };
    const set = (r) => A.engine.renderer.setPixelRatio(r);
    return { lighter: false, fresh() { last = 0; sum = 0; n = 0; good = 0; }, push() {
      const now = performance.now(), d = (now - last) / 1000; last = now; if (d < 0.25) { sum += d; n++; }
      if (D.fade < 1 || n < 60) return; const avg = sum / n; sum = 0; n = 0; const r = A.engine.renderer.getPixelRatio(), [lo, hi] = lim();
      if (avg > 1 / 45) { good = 0; if (r > lo + 0.01) set(Math.max(lo, r * (avg > 1 / 30 ? 0.75 : 0.87))); else if (avg > 1 / 26 && A.engine.quality !== 'low') this.lighter = true; }
      else if (avg < 1 / 56 && ++good >= 3 && r < hi - 0.01) { good = 0; set(Math.min(hi, r / 0.87)); }
    } };
  })();

  // hooks on the live round: our clock (so pause freezes everything), our camera after the game's rig, no aim lines, no waiting for taps
  function hook() {
    S = A.session; W = S.world; const s = S, w0 = W; // (locals, so an old round never touches the new one)
    cam.C = { p: V(), l: V(), f: 42 }; cam.B = { p: V(), l: V(), f: 42 };
    const up = s.update.bind(S);
    s.update = (dt) => {
      if (K.paused) { draw(); return; } D.t += dt; governor.push();
      if (D.fade !== D.fadeTo) { const q = Math.sign(D.fadeTo - D.fade); D.fade += q * D.fadeV * dt; if ((D.fadeTo - D.fade) * q <= 0) D.fade = D.fadeTo; const el = fadeEl(); if (el) el.style.opacity = ease(D.fade); }
      if (D.card !== D.cardTo) { D.card = clamp(D.card - dt / 1.1, 0, 1); const el = document.getElementById('wkCard'); if (el) { el.style.opacity = ease(D.card); if (!D.card) { el.classList.remove('on'); el.style.backgroundImage = ''; } } }
      tickWaits(); up(dt); draw();
    };
    A.noRender = true; let plain = false; // we draw at the end of our own update, so sharpness only ever changes in the dark between views
    function draw() { const e = A.engine; if (!plain) { try { w0.render(e.renderer, e.scene, e.camera); return; } catch (err) { plain = true; console.warn('[watch] plain picture', err); } } e.renderer.render(e.scene, e.camera); }
    const ru = s.rig.update.bind(s.rig); s.rig.update = (dt, bp) => { ru(dt, bp); applyCamera(dt); };
    Object.defineProperty(s.weather, 'wind', { configurable: true, get: () => ({ dir: D.wind.dir, speed: D.wind.speed }) });
    for (const k of ['aimGuide', 'puttLine', 'slopeArrows']) s.vis[k] = () => {};
    s.vis.hideAim(); s.vis.hidePutt(); s.vis.hideSlopes();
    const sb = s.vis.setBall; s.vis.setBall = (p, w) => { sb(p, w); const c = A.engine.camera; const d = c.position.distanceTo(p) * Math.tan(c.fov * Math.PI / 360) / 0.4663; s.vis.ball.scale.setScalar(Math.max(1, d * 0.0036 / 0.0214)); };
    s.pauseFor = () => new Promise((r) => { s.advanceNow = () => { s.advanceNow = null; r(); }; });
    s.golferReacts = (name) => { D.mood = name; return 0; };
    s.hud.say = (text) => { D.line = String(text || ''); return 0; }; s.hud.sayQueue = () => 0; s.hud.sayAfter = () => {};
    const pg = s.placeGolfer.bind(S); s.placeGolfer = () => { pg(); s.golfer.setPlayer(D.outfit); };
    // low sun leaves the ground very dark on a television: lift the sky light and the exposure a little, watch mode only
    const wr = w0.render.bind(w0); w0.render = (r, sc, c) => { const L = w0._lights, low = w0.timeOfDay !== 'afternoon'; const keep = r.toneMappingExposure, h0 = L?.hemi?.intensity, f0 = sc.fog?.near, f1 = sc.fog?.far; if (L?.hemi) L.hemi.intensity *= low ? D.lift : 1.08; if (D.mist && sc.fog) { sc.fog.near *= 1 - 0.8 * D.mist; sc.fog.far *= 1 - 0.75 * D.mist; } r.toneMappingExposure = keep * (low ? D.expo : 1.04); wr(r, sc, c); r.toneMappingExposure = keep; if (L?.hemi) L.hemi.intensity = h0; if (sc.fog && f0 !== undefined) { sc.fog.near = f0; sc.fog.far = f1; } };
    s.refreshPreview = () => {}; s.swing.draw = () => {}; // both only feed the hidden HUD
  }

  // a still of the last picture, drifting, while the other course is built
  function snapshot() {
    return new Promise((res) => {
      const w = S?.world; const e = A.engine; if (!w || !e) return res(null); const r0 = w.render; let done = false; const fin = (v) => { if (!done) { done = true; w.render = r0; res(v); } };
      w.render = (...a) => { r0(...a); try { e.renderer.domElement.toBlob((b) => fin(b ? URL.createObjectURL(b) : null), 'image/jpeg', 0.9); } catch { fin(null); } }; setTimeout(() => fin(null), 1500);
    });
  }
  let cardUrl = null; // (blob of that still)
  async function course(id, tod, kind) {
    if (S && !S.disposed && A.course.id === id && !governor.lighter) return;
    let el = document.getElementById('wkCard'); if (!el) { el = document.createElement('div'); el.id = 'wkCard'; document.body.append(el); }
    if (S) { const url = await snapshot(); if (cardUrl) URL.revokeObjectURL(cardUrl); cardUrl = url; if (url) { el.style.backgroundImage = `url(${url})`; el.style.opacity = 1; el.classList.add('on'); } else el.style.opacity = 1; D.card = D.cardTo = 1; D.fade = D.fadeTo = 0; fadeEl().style.opacity = 0; }
    S = null; cam.fn = null; D.waits.length = 0; let old = null;
    if (governor.lighter) { governor.lighter = false; old = A.engine; A.settings.quality = old.quality === 'high' ? 'medium' : 'low'; A.session?.dispose(); A.session = null; A.engine = null; }
    await G.start({ courseId: id, mode: 'full18', timeOfDay: tod, weather: kind, teeSet: 'yellow', names: ['Colin'] });
    if (!A.session || A.session.state === 'loading') throw new Error('the course did not load');
    if (old) { try { if (old.dispose) old.dispose(); else { old.renderer.dispose(); old.renderer.forceContextLoss(); old.renderer.domElement.remove(); } } catch { /* gone already */ } }
    governor.fresh(); hook();
  }

  // ---------- 3. golf ----------
  const SURF = () => G.api.SURF;
  const clubIdx = (id) => S.bag.findIndex((c) => c.id === id);
  // Put the round on a hole. ball (optional) starts the chapter part-way through the hole.
  function toHole(n, { ball = null, strokes = 0 } = {}) {
    const r = S.round; S.advanceNow = null; S.flight = null; r.cursor = r.holes.indexOf(n - 1);
    r.players.forEach((p) => { p.ball = null; Object.assign(p.card[r.cursor], { strokes: 0, putts: 0, fir: null, gir: false, pen: 0, done: false, pickedUp: false }); });
    if (ball) { const s = W.surfaceAt(ball.x, ball.z); r.players[0].ball = { pos: [ball.x, W.heightAt(ball.x, ball.z), ball.z], lie: s }; r.players[0].card[r.cursor].strokes = strokes || 1; }
    S.beginHole();
  }
  function light(tod, kind, wind, instant = true) { if (tod) W.setTimeOfDay(tod, { instant }); if (kind) W.setWeather(kind, { instant }); if (wind) D.wind = { dir: wind[0], speed: wind[1] }; }

  // Try shots with the game's own physics and keep the one that suits the story: this is the golfer's skill (or lack of it).
  function sim(o, noFrames = true) {
    const s = S.shot; const wind = { ...D.wind }; const e = W.windExposureAt(s.ball.x, s.ball.z); wind.speed *= e; const c = { world: W, start: s.ball.clone(), yaw: o.yaw, power: o.power, mode: S.mode, holePos: S.hole.pin, _noFrames: noFrames };
    return S.bag[o.club].id === 'PT' ? G.api.simulatePutt(c) : G.api.simulateShot({ ...c, club: S.bag[o.club], accuracy: o.acc || 0, lie: s.lie, wind });
  }
  async function plan(cands, score, good = 0.5) {
    let best = null, bs = Infinity; let t0 = performance.now();
    for (const o of cands) { let r; try { r = sim(o); } catch { continue; } const v = score(r, o); if (v < bs) { bs = v; best = { ...o, r, score: v }; if (v <= good) break; } if (performance.now() - t0 > 3.5) { await wait(0.001); t0 = performance.now(); } }
    return best;
  }
  function* spread(base, { yaw = 0.05, pow = 0.12, acc = 0.1, n = 140, seed = 1 } = {}) { // spiral out from the sensible shot
    let s = seed * 9301 + 7; const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff * 2 - 1; };
    yield { ...base, acc: base.acc || 0 };
    for (let i = 1; i < n; i++) { const k = Math.min(1, 0.25 + i / n); yield { club: base.club, yaw: base.yaw + rnd() * yaw * k, power: clamp(base.power + rnd() * pow * k, 0.02, 1.03), acc: (base.acc || 0) + rnd() * acc * k }; }
  }
  const restSurf = (r) => (r.holed ? 'hole' : r.restSurface || W.surfaceAt(r.rest.x, r.rest.z));

  // Tee shot. want: 'fairway' | 'rough' | 'bunker' | 'green' (short holes)
  async function planTee(want = 'fairway', club = null, seed = 1) {
    const s = S.shot, h = S.hole; const idx = club ? clubIdx(club) : s.clubIdx; const base = { club: idx, yaw: s.yaw, power: 1 };
    if (want === 'green') return planApproach({ near: 1.5, far: 9, seed });
    const line = s.yaw; const bad = { water: 1, beach: 1, oob: 1, gorse: 1, dune: 0.6 };
    if (want === 'fairway') return plan(spread(base, { yaw: 0.07, pow: 0.05, acc: 0.12, n: 60, seed }), (r) => { const f = restSurf(r); const d = flat(r.rest, s.ball); return (f === 'fairway' ? 0 : f === 'green' ? 0.1 : f === 'rough' ? 25 : 80) + Math.max(0, (h.par >= 4 ? 238 : 0) - d) * 0.05; }, 3);
    return plan(spread(base, { yaw: 0.12, pow: 0.1, acc: 0.75, n: 170, seed }), (r) => { const f = restSurf(r); const d = flat(r.rest, s.ball); return (f === want || (want === 'rough' && f === 'deep_rough') ? 0 : 60 + (bad[f] || 0) * 100) + Math.max(0, 170 - d) * 0.2; }, 0.5);
  }
  // Approach or chip: rest between near and far metres of the pin (or in a bunker, or holed)
  async function planApproach({ near = 1, far = 8, want = 'green', club = null, seed = 1, hole = false } = {}) {
    const s = S.shot, pin = S.hole.pin; const idx = club ? clubIdx(club) : s.clubIdx; const yaw = yawTo(s.ball, pin); s.yaw = yaw; const keep = s.clubIdx; s.clubIdx = idx; let pw = 0.8; try { pw = S.powerForDistance(flat(s.ball, pin)); } catch { /* */ } s.clubIdx = keep;
    const bad = { water: 1, beach: 1, oob: 1, gorse: 1 }; const D0 = flat(s.ball, pin); const wide = want === 'bunker' || want === 'rough';
    return plan(spread({ club: idx, yaw, power: pw }, { yaw: wide ? 0.16 : hole ? 0.05 : 0.09, pow: wide ? 0.2 : 0.16, acc: wide ? 0.5 : 0.05, n: hole ? 420 : 200, seed }), (r) => {
      const f = restSurf(r); const d = r.holed ? 0 : flat(r.rest, pin); if (hole) return r.holed ? 0 : 1 + d; if (r.holed) return 50;
      if (wide) return (f === want ? 0 : 100 + (bad[f] || 0) * 100) + Math.max(0, d - 32) * 0.5;
      return (f === 'green' ? 0 : f === 'fringe' ? 8 : 40 + (bad[f] || 0) * 100) + (d < near ? (near - d) * 3 : d > far ? d - far : 0) + (D0 > 60 ? 0 : 0);
    }, 0.01);
  }
  // Putt. want: 'in' | 'miss' (past the edge, not far) | 'short'
  async function planPutt(want = 'in', { seed = 1, left = [0.3, 0.9] } = {}) {
    const s = S.shot, pin = S.hole.pin; const pt = clubIdx('PT'); if (s.clubIdx !== pt) S.setClub(pt, true); let p0 = 0.3; try { p0 = G.api.puttPowerFor({ world: W, start: s.ball, holePos: pin, mode: S.mode }); } catch { /* */ }
    const yaw = yawTo(s.ball, pin); const d0 = flat(s.ball, pin); const w = clamp(1.6 / Math.max(1, d0), 0.05, 0.35);
    const list = []; for (let i = 0; i < 25; i++) for (let j = 0; j < 9; j++) list.push({ club: pt, yaw: yaw + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * w / 12, power: p0 * (0.94 + ((j * 5) % 9) * 0.028), acc: 0 });
    // the prettiest putt that drops: gentle pace, some break
    return plan(list, (r) => { const d = r.holed ? 0 : flat(r.rest, pin); if (want === 'in') return r.holed ? 0 : 1 + d; if (r.holed) return 40; const over = flat(r.rest, s.ball) > d0; return (d < left[0] ? left[0] - d : d > left[1] ? d - left[1] : 0) * 4 + ((want === 'miss') === over ? 0 : 5); }, 0.001);
  }

  // Swing: the same calls the player's swing makes (setBack as the club goes back, then swingBall).
  async function hit(o, { addr, addrT = 2.2, swing = null, swingBlend = 0.9, onHit = null } = {}) {
    S.shot.yaw = o.yaw; S.setClub(o.club, true); S.placeGolfer(); D.mood = null; D.line = '';
    if (addr) view(addr); await wait(addrT);
    if (swing) view(swing, swingBlend);
    const putt = S.shot.putting; const top = putt ? clamp(o.power * 1.7, 0.18, 0.8) : clamp(o.power, 0.25, 1); const bt = putt ? 0.85 : 0.95; const t0 = D.t;
    await until(() => { const u = clamp((D.t - t0) / bt, 0, 1); S.golfer.setBack(top * ease(u)); return u >= 1; }, bt + 0.5); await wait(putt ? 0.05 : 0.1);
    S.swingBall({ power: o.power, accuracy: o.acc || 0 }); const f = S.flight; if (!f) throw new Error('no shot');
    f.fly = f.result.flightTime || 0; f.end = f.result.frames[f.result.frames.length - 1].t; await until(() => f.struck || S.flight !== f, 3); onHit?.(f); return f;
  }
  const flightOver = () => until(() => !S.flight, 40);
  async function next() { const a = S.advanceNow; if (a) a(); await until(() => S.state === 'aim', 2); }
  const react = (name) => { try { return S.golfer.react(name); } catch { return false; } };

  // ---------- 4. cameras ----------
  const at = (o, yaw, f, r, u, out = V()) => { const sx = Math.sin(yaw), cx = Math.cos(yaw); return out.set(o.x + sx * f + cx * r, o.y + u, o.z - cx * f + sx * r); };
  const rise = (p, h) => { p.y = W.heightAt(p.x, p.z) + h; return p; };
  const ballNow = () => S.ballPos || S.shot.ball;
  // glide between two set-ups. a, b: { p, l, f }
  const move = (a, b, secs, e = drift) => (C, t) => { const k = e(clamp(t / secs, 0, 1)); C.p.lerpVectors(a.p, b.p, k); C.l.lerpVectors(a.l, b.l, k); C.f = mix(a.f ?? 42, b.f ?? a.f ?? 42, k); };
  const orbit = (o, r0, r1, h0, h1, a0, a1, secs, f0 = 42, f1 = f0, lookUp = 0) => (C, t) => { const k = drift(clamp(t / secs, 0, 1)); const a = mix(a0, a1, k), r = mix(r0, r1, k); C.p.set(o.x + Math.sin(a) * r, o.y + mix(h0, h1, k), o.z - Math.cos(a) * r); C.l.set(o.x, o.y + lookUp, o.z); C.f = mix(f0, f1, k); };
  // stand somewhere and follow the ball with the head and the zoom
  const track = (p, { f0 = 40, f1 = 22, stiff = 5, lead = 0, up = 0, push = 0, near = 25, far = 160 } = {}) => { let l = null, fv = f0; return (C, t, dt) => { const b = ballNow(); if (!l) { l = V().copy(b); } const k = 1 - Math.exp(-dt * stiff); l.lerp(b, k); C.p.copy(p); if (push) C.p.addScaledVector(C.l.copy(l).sub(p).normalize(), push * ease(t / 8)); C.l.copy(l); C.l.y += up; const d = p.distanceTo(b); fv += (mix(f0, f1, clamp((d - near) / (far - near), 0, 1)) - fv) * (1 - Math.exp(-dt * 1.6)); C.f = fv; }; };
  // fly along behind the ball
  const chase = (yaw, { back = 11, side = 1.5, up = 2.6, f = 50, stiff = 3.4, ahead = 10, drop = 0 } = {}) => { const p = V(), l = V(), w = V(); let on = false; return (C, t, dt) => { const b = ballNow(); at(b, yaw, -back, side, up - drop, w); if (!on) { on = true; p.copy(A.engine.camera.position); l.copy(b); } const k = 1 - Math.exp(-dt * stiff * ease(t / 1.2 + 0.1)); p.lerp(w, k); at(b, yaw, ahead, 0, -ahead * 0.12, w); l.lerp(w, 1 - Math.exp(-dt * 5)); C.p.copy(p); C.l.copy(l); C.f = f; C.min = 1.2; }; };

  window.__watch = { D, K, cam, view, get S() { return S; }, get W() { return W; }, G: () => G };

  // ---------- 5. chapters ----------
  const STYLES = {};
  // Set-ups round the golfer. b: ball, y: line. The golfer stands on the left of the line, facing right.
  // On an upright phone the picture is narrow, so look at the golfer rather than at the space he is hitting into.
  const mid = (l) => (A.engine.camera.aspect < 0.8 && Math.abs(l[0]) < 4 && l[2] > 0.6 ? [l[0] * 0.15, l[1] * 0.3 - 0.5, l[2]] : l);
  const mk = (b, y, p, l, f, p2 = p, l2 = l, f2 = f, secs = 6) => move({ p: at(b, y, ...p), l: at(b, y, ...mid(l)), f }, { p: at(b, y, ...p2), l: at(b, y, ...mid(l2)), f: f2 }, secs, ease);
  const ADDR = {
    line: (b, y) => mk(b, y, [-4.6, 0.55, 1.25], [14, -0.4, 0.7], 40, [-4.1, 0.5, 1.15], [14, -0.4, 0.75], 38),            // down the line
    low: (b, y) => mk(b, y, [-2.7, 1.15, 0.24], [3, -0.75, 1.02], 48, [-2.45, 1.0, 0.22], [3, -0.75, 1.05], 47),            // at grass height behind the ball
    face: (b, y) => mk(b, y, [3.4, 4.3, 0.42], [1.0, -0.6, 1.12], 38, [2.7, 3.9, 0.36], [0.9, -0.6, 1.08], 37),            // three-quarter from the front, low
    front: (b, y) => mk(b, y, [4.2, 2.3, 0.45], [-0.6, -0.55, 1.05], 36, [3.7, 2.1, 0.42], [-0.6, -0.5, 1.02], 35),        // the ball will fly past us
    high: (b, y) => mk(b, y, [-10.5, 3.4, 4.2], [38, 0, -1], 44, [-8.6, 2.6, 3.5], [38, 0, -0.6], 44),
    back: (b, y) => mk(b, y, [-1.7, -4.4, 0.95], [1.2, 0.2, 0.95], 40, [-1.2, -4.0, 0.9], [1.4, 0.2, 0.95], 39),            // over his shoulder, looking across the course
    wide: (b, y) => mk(b, y, [-3, 13, 1.5], [2, -1, 1.9], 34, [0, 12, 1.3], [2, -1, 1.9], 33),
putt: (b, y) => mk(b, y, [-3.5, 1.05, 0.36], [5, -0.5, 0.78], 42, [-3.0, 0.85, 0.28], [5, -0.45, 0.72], 41),
    puttFace: (b, y) => mk(b, y, [1.3, 3.3, 0.5], [-0.15, -0.5, 0.86], 36, [0.9, 2.8, 0.4], [-0.1, -0.45, 0.82], 34),
    quarter: (b, y) => mk(b, y, [-3.6, 3.1, 0.5], [1.6, -0.9, 1.15], 42, [-3.1, 2.7, 0.42], [1.6, -0.9, 1.1], 41),          // three-quarter from behind
    tap: (b, y) => mk(b, y, [-1.5, 1.9, 0.3], [0.35, -0.2, 0.36], 40, [-1.3, 1.6, 0.24], [0.4, -0.15, 0.3], 39),
    feet: (b, y) => mk(b, y, [1.15, 1.05, 0.14], [-0.35, -0.2, 0.14], 34, [0.95, 0.85, 0.12], [-0.25, -0.15, 0.12], 32),     // ball and putter head
  };
  const FLY = {
    stay: () => { const p = A.engine.camera.position.clone(); return track(p, { f0: cam.C.f, f1: 24, stiff: 7, near: 15, far: 170 }); },
    chase: (f) => chase(f.yaw), wideChase: (f) => chase(f.yaw, { back: 20, side: 6, up: 6, f: 46, stiff: 2.6 }),
    close: (f) => chase(f.yaw, { back: 5.5, side: 0.9, up: 1.1, f: 56, stiff: 5 }),
  };
  // follow the ball in, then ease up to it as it settles. Cameras that can choose a side look towards the sun, where the grass glows.
  const near = (f, p0, f0 = 34, f1 = 27) => { const r = f.result.rest; const p1 = rise(p0.clone().lerp(r, 1 - 3.4 / Math.max(4, flat(p0, r))), 0.5); const p = p0.clone(); const tr = track(p, { f0, f1, stiff: 6, near: 6, far: 80, up: 0.1 }); let k = 0; return (C, t, dt) => { const w = ease((f.t - f.fly - 0.3) / Math.max(2.2, Math.min(4, f.end - f.fly))); k += (w - k) * (1 - Math.exp(-dt * 2.2)); p.lerpVectors(p0, p1, k); tr(C, t, dt); }; };
  const sunSide = (yaw, s) => { const d = W._lights?.sunDir; if (!d) return s || 1; const a = Math.atan2(d.x, -d.z); return Math.sin(a - yaw) > 0 ? -1 : 1; };
  const LAND = {
    // green side: ball, flag and the ground it came over
    green: (f, s) => { s = sunSide(f.yaw, s); const pin = S.hole.pin, r = f.result.rest; const y = f.yaw; const m = V().lerpVectors(pin, r, 0.5); const w = Math.max(4, flat(pin, r)); const p = rise(at(m, y, w * 0.55 + 6, s * (w * 0.5 + 3.5), 0), 1.25); const l = V(); let on = 0; return (C, t, dt) => { const b = ballNow(); const v = V().copy(b).lerp(pin, 0.28); v.y += 0.25; if (!on) { on = 1; l.copy(v); } l.lerp(v, 1 - Math.exp(-dt * 6)); C.p.copy(p); C.p.y += -0.35 * ease(t / 7); C.l.copy(l); const d = p.distanceTo(b); C.f = clamp(2 * Math.atan((w * 0.55 + 2.2) / Math.max(4, d)) * 57.3, 24, 46); }; },
    side: (f, s) => near(f, rise(at(f.result.rest, f.yaw, 4, sunSide(f.yaw, s) * 8.5, 0), 0.9)),
    front: (f, s) => near(f, rise(at(f.result.rest, f.yaw, 9, sunSide(f.yaw, s) * 3, 0), 0.6)),
    // over the fairway and down behind the ball, ending on what is still to come: the flag
    drone: (f, s = 1) => { const r = f.result.rest, pin = S.hole.pin; const y = yawTo(r, pin); const p0 = rise(at(f.result.landing, f.yaw, -24, s * 8, 0), 9), p1 = rise(at(r, y, -6.5, s * 1.4, 0), 1.15); const g = at(r, y, Math.min(60, flat(r, pin)), 0, 0); g.y = Math.max(pin.y, r.y) + 0.5; const l = V(), v = V(); let on = 0, k = 0; return (C, t, dt) => { const b = ballNow(); k += (ease((f.t - f.fly - 0.4) / Math.max(2, Math.min(4, f.end - f.fly))) - k) * (1 - Math.exp(-dt * 2)); v.copy(b).lerp(g, 0.45 * k); if (!on) { on = 1; l.copy(b); } l.lerp(v, 1 - Math.exp(-dt * 5)); C.p.lerpVectors(p0, p1, k); C.l.copy(l); C.f = 42; }; },
    // from up ahead, looking back
    over: (f, s) => near(f, rise(at(f.result.rest, f.yaw, 15, sunSide(f.yaw, s) * 6, 0), 2.4), 38, 24),
    // down at the hole, looking back up the putt
    cup: (f, s = 1) => { const pin = S.hole.pin; const y = yawTo(S.shot.ball, pin); const d = flat(S.shot.ball, pin); const p = rise(at(pin, y, 1.5, s * 0.75, 0), 0.24); const l = V(); let on = 0; return (C, t, dt) => { const v = V().copy(ballNow()).lerp(pin, 0.35); v.y += 0.12; if (!on) { on = 1; l.copy(v); } l.lerp(v, 1 - Math.exp(-dt * 5)); C.p.copy(p); C.l.copy(l); C.f = mix(clamp(26 + 40 / Math.max(2, d), 28, 40), 44, ease(t / 4)); C.min = 0.12; }; },
    roll: (f) => chase(f.yaw, { back: 2.1, side: 0.5, up: 0.5, f: 42, stiff: 4, ahead: 2.5 }),
  };
  // the golfer, after it: his own reaction, seen from a few metres
  async function golferShot(name, secs = 2.6) {
    const p = V(), l = V(); if (name && S.golfer.react && react(name)) { S.golfer.portrait(p, l, { dist: 3.5, avoid: S.hole.pin }); p.y -= 0.35; l.y -= 0.02; const q = p.clone().lerp(l, 0.12); view(move({ p, l, f: 34 }, { p: q, l, f: 32 }, secs + 1, ease)); await wait(secs); return; }
    if (!name || name === 'groan' || name === 'dismay') return; // the built page may carry the older golfer, who can't react: hold on him in the light instead
    const b = S.shot.ball, y = S.shot.yaw; const s = sunSide(y - Math.PI / 2, 1); view(move({ p: rise(at(b, y, s * 2.4, 5.2, 0), 0.5), l: at(b, y, s * -0.5, -0.5, 1.15), f: 32 }, { p: rise(at(b, y, s * 1.2, 4.4, 0), 0.6), l: at(b, y, s * -0.4, -0.5, 1.15), f: 30 }, secs + 1, ease)); await wait(Math.min(2.4, secs));
  }

  // One shot from set-up to the ball at rest. o comes from a planner.
  async function shot(o, { cam: c0 = 'line', t = 2.2, swing = null, fly = 'chase', flyAt = 0.75, land = 'side', side = 1, lead = 2.1, hold = 1.3, slow = false, mood = undefined, moodT = 2.5, inCut = true, say = false } = {}) {
    if (!o) throw new Error('no plan'); const b = S.shot.ball.clone(); const go = () => { S.shot.yaw = o.yaw; S.setClub(o.club, true); S.placeGolfer(); view(ADDR[c0](b, o.yaw)); };
    if (inCut) await cut(go, 0.32, 0.4); else go();
    if (slow) until(() => S.golfer.mode === 'down', 20).then(() => { S.timeScale = slow === true ? 0.32 : slow; });
    const f = await hit(o, { addrT: t, swing: swing ? ADDR[swing](b, o.yaw) : null }); f.yaw = o.yaw; const putt = f.putting; const R = f.result;
    if (slow) { await until(() => f.t > 0.16, 3); const s0 = S.timeScale, d0 = D.t; await until(() => { const k = clamp((D.t - d0) / 0.35, 0, 1); S.timeScale = mix(s0, 1, k); return k >= 1; }, 1); }
    await until(() => f.t >= (putt ? Math.min(flyAt, f.end * 0.25) : Math.min(flyAt, f.fly * 0.4)) || S.flight !== f, 5);
    const T0 = putt ? Math.max(flyAt + 0.3, f.end - 3.1) : f.fly - lead; const flying = !!FLY[fly] && T0 > f.t + 1;
    if (flying) view(FLY[fly](f)); if (S.flight === f && land) { await until(() => f.t >= T0 || S.flight !== f, 14); view(LAND[land](f, side)); }
    { let px = 0, pz = 0, pt = -1; await until(() => { if (S.flight !== f || !f.pos) return !S.flight; const dt = f.t - pt; if (dt > 0.001) { const v = pt < 0 ? 9 : Math.hypot(f.pos.x - px, f.pos.z - pz) / dt; px = f.pos.x; pz = f.pos.z; pt = f.t; const left = f.end - f.t; if (f.t > f.fly + 0.8 && v < (putt ? 0.22 : 1.3) && left > 0.8) S.timeScale += (clamp(left / 1.1, 1, 5) - S.timeScale) * 0.08; } return false; }, 40); S.timeScale = 1; } // the last slow creep of the ball passes quicker
    const m = mood === undefined ? D.mood : mood; await wait(R.holed ? 1.5 : R.flightTime > 3 && land !== 'green' ? hold * 0.6 : hold);
    if (say && D.line && D.line.length < 90 && !/pull down|flick|swipe|\btap\b|\bdrag\b|pick the club/i.test(D.line)) K.say(`“${D.line}”`, 4);
    if (m) await golferShot(m, moodT); return R;
  }
  // Between shots: look at the place for a few seconds while the next shot is worked out, then the walk is done.
  async function walk(fn, secs, planner) { await cut(async () => { await next(); if (fn.alone) S.golfer.hide(); view(fn()); }, 0.4, 0.55); const p = planner?.(); await wait(secs); return p; }

  // Views of the place, by hole
  const pathYaw = (h) => { const p = h.pathPoints; return yawTo(p[p.length - 2], h.pin); };
  const SEE = {
    fly: (secs = 8, { from = 0.05, to = 0.8, h0 = 16, h1 = 7, side = 10, f = 48 } = {}) => () => { // down the hole like a gull
      const h = S.hole; const c = new T.CatmullRomCurve3(h.pathPoints.map((p) => p.clone()), false, 'centripetal'); const a = V(), b = V(), d = V(); return (C, t) => { const k = drift(clamp(t / secs, 0, 1)); const u = mix(from, to, k); c.getPointAt(clamp(u, 0, 1), a); c.getPointAt(clamp(u + 0.22, 0, 1), b); d.copy(b).sub(a).setY(0).normalize(); const s = side * (1 - 2 * k); C.p.set(a.x - d.z * s, 0, a.z + d.x * s); C.p.y = Math.max(a.y, W.heightAt(C.p.x, C.p.z)) + mix(h0, h1, k); C.l.copy(b); C.l.y += 1; C.f = f; C.min = 2; }; },
    flag: (secs = 6, { r = 9, a = 0.6, da = 0.5, h = 0.7, f = 30, f1 = 27 } = {}) => () => { const p = S.hole.pin; const y = pathYaw(S.hole); return orbit(p, r, r * 0.86, h, h * 0.8, y + a, y + a + da, secs, f, f1, 1.35); },
    // from: metres [forward, right, up from the ground] off the pin (or tee), then what to look at
    from: (o, p0, p1, l0, l1, f0, f1, secs = 7) => () => { const h = S.hole; const base = o === 'tee' ? h.tees.yellow : o === 'pin' ? h.pin : o; const y = o === 'tee' ? yawTo(h.tees.yellow, h.pathPoints[1] || h.pin) : pathYaw(h); const g = (q) => rise(at(base, y, q[0], q[1], 0), q[2]); const L = (q) => at(base, y, q[0], q[1], q[2]); return move({ p: g(p0), l: L(l0), f: f0 }, { p: g(p1), l: L(l1), f: f1 }, secs); },
    compass: (o, az, { h = 3, h1 = h, look = 0, look1 = look, pan = 0.12, f = 40, f1 = f, fwd = 6, secs = 7, side = 0 } = {}) => () => { const H = S.hole; const b = o === 'tee' ? H.tees.yellow : o === 'pin' ? H.pin : o === 'ball' ? S.shot.ball : o; const p = rise(at(b, az, 0, side, 0), h), p2 = rise(at(b, az, fwd, side, 0), h1); return (C, t) => { const k = drift(clamp(t / secs, 0, 1)); C.p.lerpVectors(p, p2, k); const a = az + mix(-pan, pan, k); C.l.set(C.p.x + Math.sin(a) * 100, C.p.y + mix(look, look1, k), C.p.z - Math.cos(a) * 100); C.f = mix(f, f1, k); }; },
  };
  Object.assign(SEE, {
    lie: (secs = 5, a = 2.2, f = 40) => Object.assign(() => { const b = S.shot.ball.clone(); const y = yawTo(b, S.hole.pin); const sand = S.shot.lie === 'bunker'; return orbit(b, sand ? 2.6 : 1.5, sand ? 2.1 : 1.2, sand ? 0.75 : 0.42, sand ? 0.55 : 0.3, y + a, y + a + 0.5, secs, f, f - 4, 0.1); }, { alone: true }),   // how it lies
    tele: (secs = 6, f = 9) => () => { const b = S.shot.ball.clone(), pin = S.hole.pin; const y = yawTo(b, pin); const p = rise(at(pin, y, 13, 2.2, 0), 1.7), q = rise(at(pin, y, 13, 0.4, 0), 1.6); const l = at(b, y, 0, -0.4, 1.0); return move({ p, l, f }, { p: q, l, f: f * 0.86 }, secs); },          // long lens from behind the flag to the golfer
    crane: (o, secs = 7, { a = 0, back = 12, side = 4, h0 = 0.6, h1 = 9, f = 46, look = 70, ly = 0 } = {}) => () => { const h = S.hole; const b = o === 'tee' ? h.tees.yellow : o === 'pin' ? h.pin : S.shot.ball; const y = (o === 'pin' ? pathYaw(h) : yawTo(b, h.pathPoints[1] && o === 'tee' ? h.pathPoints[1] : h.pin)) + a; const p = rise(at(b, y, -back, side, 0), h0), q = rise(at(b, y, -back * 0.8, side * 0.8, 0), h1); return move({ p, l: at(b, y, look, 0, 1 + ly), f }, { p: q, l: at(b, y, look, 0, ly - 1), f }, secs); },
  });
  const tapIn = async (cfg = {}) => { await cut(next, 0.3, 0.35); const o = await planPutt('in'); return shot(o, { cam: 'tap', t: 0.7, fly: null, land: null, hold: 0.5, inCut: false, ...cfg }); };
  // One hole as a chapter: a look at the place, the tee shot, then whatever the lie asks for until it's in the cup.
  // steps: [kind, plan options, shot options, view between shots, its seconds]. kinds: near, sand, rough, chipin, in, miss
  const PLAN = {
    near: (o) => planApproach({ near: 2.5, far: 7, ...o }), sand: (o) => planApproach({ want: 'bunker', ...o }), rough: (o) => planApproach({ want: 'rough', ...o }),
    chipin: (o) => planApproach({ hole: true, ...o }), in: (o) => planPutt('in', o), miss: (o) => planPutt('miss', o),
  };
  function hole(n, c) {
    const ch = { seconds: 70, weather: 'sunny', ...c };
    ch.set = async () => { toHole(n, c.ball ? { ball: c.ball(), strokes: c.strokes } : {}); view(c.open[0]()); if (c.open[0].alone) S.golfer.hide(); if (c.tee) ch.o = await (c.tee.want === 'green' ? planApproach({ near: 2.5, far: 8, ...c.tee }) : planTee(c.tee.want || 'fairway', c.tee.club, c.tee.seed || 1)); if (c.pre) await c.pre(); };
    ch.play = async () => {
      let R = null; if (c.clears) { await wait(2.6); W.setWeather('sunny'); const t0 = D.t, m0 = D.mist; until(() => { D.mist = m0 * (1 - ease((D.t - t0) / 3)); return D.t - t0 > 3; }, 4); } await wait(c.open[1]); if (c.tee) R = await shot(ch.o, c.tee.shot);
      const steps = [...(c.steps || [])]; let guard = 0;
      while (!R?.holed && guard++ < 7) {
        let st = steps.shift(); const from = R ? S.round.players[0].ball : null; const b = from ? { x: from.pos[0], z: from.pos[2] } : S.shot.ball; const d = flat(b, S.hole.pin); const green = W.surfaceAt(b.x, b.z) === 'green';
        if (!st && c.stop) return; if (!st) { if (green && d < 2.2) { R = await tapIn(); continue; } st = green ? ['in'] : ['near']; }
        if (green && !['in', 'miss'].includes(st[0])) { if (steps.length) continue; st = ['in', {}, st[2]?.end || {}, st[3], st[4]]; }
        if (!green && ['in', 'miss'].includes(st[0]) && d > 9) { steps.unshift(st); st = ['near', { near: 1, far: 4 }]; }
        const putt = ['in', 'miss'].includes(st[0]); const see = st[3] || (putt ? SEE.flag(4, { a: 2 + guard, h: 0.7 }) : SEE.lie(4)); const secs = st[4] ?? 4;
        let o; if (R || st[3]) o = await walk(see, secs, () => PLAN[st[0]](st[1] || {})); else { o = await PLAN[st[0]](st[1] || {}); }
        R = await shot(o, putt ? { cam: 'putt', fly: null, land: 'cup', ...st[2] } : d < 45 ? { cam: 'quarter', fly: 'stay', flyAt: 0.3, lead: 0.9, land: 'green', ...st[2] } : { cam: 'line', land: 'green', ...st[2] });
      }
      if (c.end) { await cut(() => { S.golfer.hide(); view(c.end[0]()); }, 0.4, 0.7); await wait(c.end[1]); }
    };
    return ch;
  }
  // a spot off the pin: d metres back along the way in, s to the side
  const off = (n, d, s = 0, want = null) => () => { const h = W.holes[n - 1]; const y = pathYaw(h); for (let k = 0; k < 60; k++) { const a = k * 0.13 * (k % 2 ? 1 : -1); const p = at(h.pin, y + a, -d, s, 0); if (!want || W.surfaceAt(p.x, p.z) === want) return p; } return at(h.pin, y, -d, s, 0); };
  const bunkerOf = (n, i = 0) => () => { const h = W.holes[n - 1]; const l = [...h.bunkers].sort((a, b) => flat(a.center, h.pin) - flat(b.center, h.pin)); const b = (l[i] || l[0]).center; for (let r = 0; r < 4; r += 0.4) for (let a = 0; a < 12; a++) { const p = V(b.x + Math.cos(a / 2) * r, 0, b.z + Math.sin(a / 2) * r); if (W.surfaceAt(p.x, p.z) === 'bunker') return p; } return b.clone(); };
  const WEST = 5.0, SUNSET = 5.22, NORTH = 6.1, DAWN = 1.75;

  // ---- A round at Gullane: both courses, first light to last ----
  STYLES.round = { title: 'A round at Gullane', chapters: [
    hole(1, { title: 'The First', say: 'Gullane No. 1, first light', tod: 'morning', wind: [2.2, 3], open: [SEE.compass('tee', 1.55, { h: 0.7, h1: 1.5, look: 4, look1: 3, pan: 0.16, f: 40, fwd: -7, side: -5, secs: 8 }), 7],
      tee: { club: '3W', seed: 3, shot: { cam: 'line', t: 2.6, slow: true } },
      steps: [['near', { near: 4, far: 7, seed: 2 }, { cam: 'low', side: -1 }, SEE.fly(6.5, { from: 0.45, to: 0.72, h0: 7, h1: 4, side: 12 }), 6], ['miss', { left: [0.25, 0.6] }, { mood: 'groan', moodT: 2.2, say: true }, SEE.flag(4.5, { a: 2.2, da: 0.4, h: 0.6 }), 4]] }),
    hole(4, { title: 'Island', tod: 'morning', wind: [4.4, 4], outfit: 0, open: [SEE.crane('tee', 7, { back: 15, side: 5, h0: 0.5, h1: 7 }), 6.5],
      tee: { want: 'green', near: 3, far: 6, seed: 5, shot: { cam: 'quarter', fly: 'close', side: 1, slow: true } }, steps: [['in', {}, { cam: 'puttFace', t: 1.8 }, SEE.tele(5, 15), 4.5]], end: [SEE.compass('pin', DAWN, { h: 1, h1: 5, look: 3, f: 46, fwd: 10, secs: 6 }), 5] }),
    hole(7, { title: "Queen's Head", tod: 'afternoon', wind: [1.6, 3.5], open: [SEE.crane('tee', 8, { back: 9, side: -5, h0: 1.4, h1: 11, f: 50 }), 7.5],
      tee: { club: 'DR', seed: 2, shot: { cam: 'high', swing: null, fly: 'wideChase', land: 'drone' } },
      steps: [['near', { near: 5, far: 9, seed: 4 }, { cam: 'line', slow: true }, SEE.fly(7, { from: 0.42, to: 0.75, h0: 14, h1: 6, side: 16 }), 6.5], ['in', {}, { t: 2.6, mood: 'joy', moodT: 3, say: true }, SEE.flag(4.5, { a: 0.7, da: 0.6, h: 0.5 }), 4]] }),
    hole(8, { title: "King's Chair", tod: 'afternoon', wind: [0.4, 5], outfit: 1, open: [SEE.compass('tee', WEST, { h: 2, h1: 6, look: -6, f: 40, pan: 0.3, fwd: 10, secs: 8 }), 7],
      tee: { club: 'DR', seed: 7, shot: { cam: 'low', fly: 'chase', land: 'over' } },
      steps: [['sand', { seed: 3 }, { cam: 'back', land: 'green', mood: 'dismay', moodT: 2.4, say: true }, SEE.fly(6, { from: 0.5, to: 0.8, h0: 5, h1: 9, side: -14 }), 5.5], ['near', { near: 0.8, far: 3, seed: 6 }, { cam: 'front', slow: true, mood: 'nod' }, SEE.lie(5, 2.6), 4.5]], }),
    hole(5, { course: 'gullane-2', title: 'The Fifth', say: 'Over the fence to No. 2, and the wind gets up', tod: 'afternoon', weather: 'blustery', wind: [2.4, 11], outfit: 2, open: [SEE.compass('tee', 5.6, { h: 1, h1: 8, look: 6, look1: -4, f: 46, pan: 0.25, fwd: 6, secs: 8 }), 7],
      tee: { want: 'rough', seed: 2, shot: { cam: 'face', fly: 'chase', land: 'side', say: true } }, steps: [['near', { near: 0.8, far: 3.5, seed: 9 }, { cam: 'quarter' }, SEE.lie(5, 1.6), 4.5]] }),
    hole(8, { course: 'gullane-2', title: 'The Eighth', tod: 'afternoon', weather: 'blustery', wind: [4.6, 12], outfit: 2, open: [SEE.crane('pin', 8, { a: Math.PI, back: 20, side: 9, h0: 2, h1: 12, f: 50, look: 90 }), 7],
      tee: { club: 'DR', seed: 11, shot: { cam: 'low', fly: 'wideChase', land: 'drone', side: -1 } }, steps: [['near', { near: 3, far: 7, seed: 8 }, { cam: 'high' }, SEE.tele(6, 8), 5.5], ['in', {}, { cam: 'puttFace', land: 'cup', side: -1 }, SEE.flag(4.5, { a: -0.8, da: -0.5, h: 0.45, r: 7 }), 4]] }),
    hole(11, { course: 'gullane-2', title: 'The Eleventh', say: 'Grey now, and the haar coming in', tod: 'afternoon', weather: 'overcast', wind: [0.8, 6], outfit: 3, mist: 0.55, open: [SEE.compass('tee', 5.4, { h: 0.6, h1: 3, look: 6, f: 44, pan: 0.2, fwd: 8, secs: 8 }), 7],
      tee: { want: 'green', near: 6, far: 11, seed: 3, shot: { cam: 'line', fly: 'close' } }, clear: 1, steps: [['in', {}, { t: 3, mood: 'joy', moodT: 3 }, SEE.crane('pin', 8, { a: 2.4, back: 16, side: 5, h0: 1.2, h1: 6, f: 48, look: 80 }), 7.5]] }),
    hole(12, { course: 'gullane-2', title: 'The Twelfth', say: 'Then it clears', tod: 'evening', weather: 'overcast', mist: 0.4, clears: true, wind: [3.4, 4], outfit: 3, open: [SEE.compass('tee', SUNSET - 0.25, { h: 1.2, h1: 4, look: 5, look1: 2, f: 40, pan: 0.2, fwd: 12, secs: 8 }), 7.5],
      tee: { club: 'DR', seed: 4, shot: { cam: 'back', fly: 'chase', land: 'side', side: -1, slow: true } }, steps: [['near', { near: 2, far: 6, seed: 12 }, { cam: 'line' }, SEE.fly(7, { from: 0.45, to: 0.75, h0: 5, h1: 5, side: 12 }), 6], ['in', {}, {}, SEE.flag(4.5, { a: 1.2, da: 0.5, h: 0.5 }), 4]] }),
    hole(15, { course: 'gullane-2', title: 'The Fifteenth', tod: 'evening', wind: [2.8, 3], outfit: 3, open: [SEE.crane('pin', 8, { a: 2.0, back: 9, side: 3, h0: 0.5, h1: 4, f: 42, look: 90 }), 6.5],
      tee: { want: 'green', near: 1.5, far: 4, seed: 9, shot: { cam: 'quarter', fly: 'wideChase', slow: true } }, steps: [['miss', { left: [0.15, 0.5] }, { cam: 'putt', t: 2.4, mood: 'groan', say: true }, SEE.tele(5, 14), 4.5]] }),
    hole(11, { title: "Maggie's Loup", say: 'Back on No. 1 for the sea holes', tod: 'evening', wind: [1.2, 5], outfit: 1, open: [SEE.compass('pin', NORTH - 0.5, { h: 5, h1: 2.2, look: -4, look1: 1, f: 44, pan: -0.25, fwd: -14, secs: 9 }), 8],
      tee: { club: 'DR', seed: 5, shot: { cam: 'low', fly: 'chase', land: 'drone', slow: true } }, steps: [['near', { near: 3, far: 8, seed: 3 }, { cam: 'quarter', side: -1 }, SEE.compass('ball', SUNSET, { h: 1, h1: 1.8, look: 4, f: 32, f1: 28, pan: 0.08, fwd: 5, secs: 7 }), 6], ['in', {}, { mood: 'joy', moodT: 2.8 }, SEE.flag(5, { a: 1.6, da: 0.7, h: 0.4, r: 8 }), 4.5]] }),
    hole(9, { title: 'Corbie', tod: 'evening', wind: [4.2, 3], outfit: 1, open: [SEE.crane('tee', 8, { a: 0.35, back: 10, side: -3, h0: 0.7, h1: 9, look: 90, f: 44 }), 7.5],
      tee: { want: 'green', near: 1.2, far: 3, seed: 7, shot: { cam: 'quarter', fly: 'chase', slow: true, mood: 'nod', say: true } }, steps: [['in', {}, { cam: 'feet', t: 1.8 }, SEE.compass('pin', SUNSET + 0.15, { h: 0.8, h1: 1.6, look: 3, f: 30, pan: 0.1, fwd: 3, secs: 7 }), 6]] }),
    hole(17, { title: 'Hilltop', tod: 'evening', wind: [1.8, 3], outfit: 0, open: [SEE.compass('tee', 1.0, { h: 1.2, h1: 9, look: 3, look1: -8, f: 44, pan: 0.25, fwd: 14, secs: 9 }), 8],
      tee: { club: 'DR', seed: 3, shot: { cam: 'face', fly: 'chase', land: 'drone' } }, steps: [['near', { near: 1.2, far: 4, seed: 7 }, { cam: 'low', slow: true }, SEE.fly(7, { from: 0.4, to: 0.7, h0: 8, h1: 6, side: 12 }), 6], ['in', {}, { cam: 'puttFace', mood: 'joy' }, SEE.flag(4.5, { a: 2.6, da: 0.5, h: 0.4, r: 7 }), 4]] }),
    hole(18, { title: 'Kirklands', say: 'Home', tod: 'evening', wind: [2.0, 2.5], outfit: 0, open: [SEE.crane('tee', 8, { back: 12, side: 6, h0: 0.8, h1: 8, look: 100, f: 40 }), 7.5],
      tee: { club: '3W', seed: 6, shot: { cam: 'line', fly: 'wideChase', land: 'side' } }, steps: [['near', { near: 5, far: 9, seed: 5 }, { cam: 'front', slow: true }, SEE.fly(7, { from: 0.5, to: 0.8, h0: 10, h1: 5, side: -14 }), 6.5], ['in', {}, { t: 3, mood: 'cap', moodT: 3.2, say: true }, SEE.tele(5, 13), 4.5]],
      end: [SEE.compass('pin', SUNSET - 0.1, { h: 2, h1: 16, look: 2, look1: -8, f: 44, pan: 0.15, fwd: -22, secs: 11 }), 10] }),
  ] };

  // ---- Big hitter: showy, close to the ball, wind and sand ----
  STYLES.big = { title: 'Big hitter', chapters: [
    hole(7, { title: 'Off the hill', say: 'Driver. Always driver.', tod: 'evening', wind: [4.9, 4], outfit: 2, seconds: 30, stop: true, open: [SEE.compass('tee', WEST, { h: 6, h1: 1.5, look: -5, look1: 0, f: 50, pan: 0.2, fwd: -10, secs: 5 }), 4],
      tee: { club: 'DR', seed: 2, shot: { cam: 'low', t: 2.4, fly: 'close', land: 'drone', lead: 1.8, slow: 0.22, hold: 1.4, mood: 'joy', moodT: 2.4 } } }),
    hole(5, { title: 'Into the gale', tod: 'afternoon', weather: 'blustery', wind: [3.1, 13], outfit: 2, seconds: 45, stop: true, open: [SEE.flag(4, { a: 1.4, h: 0.5, r: 5, f: 34, f1: 30 }), 3.5],
      tee: { club: 'DR', seed: 9, shot: { cam: 'front', t: 1.8, fly: 'wideChase', land: 'side', slow: 0.3 } }, steps: [['near', { near: 6, far: 14, seed: 4 }, { cam: 'back', fly: 'close', land: 'green', slow: 0.3, say: true }, SEE.lie(3.5, 2.8), 3]] }),
    hole(8, { title: 'Sand', tod: 'afternoon', wind: [0.6, 5], outfit: 2, seconds: 25, ball: bunkerOf(8), strokes: 2, stop: true, open: [SEE.lie(4, 2.4, 38), 3.5],
      steps: [['near', { near: 0.4, far: 1.6, seed: 5 }, { cam: 'front', t: 1.6, slow: 0.2, fly: 'stay', flyAt: 0.5, land: 'green', mood: 'nod', moodT: 2.2 }]] }),
    hole(11, { title: 'Along the shore', tod: 'evening', wind: [3.0, 7], outfit: 2, seconds: 26, stop: true, open: [SEE.fly(5, { from: 0.0, to: 0.35, h0: 3, h1: 8, side: 10, f: 56 }), 4.5],
      tee: { club: 'DR', seed: 3, shot: { cam: 'face', t: 1.8, fly: 'close', land: 'drone', slow: 0.22, hold: 1.8 } } }),
    hole(3, { title: 'Two to get home', tod: 'afternoon', wind: [4.7, 7], outfit: 2, seconds: 60, open: [SEE.crane('tee', 5, { back: 6, side: 3, h0: 0.4, h1: 6, f: 50 }), 4],
      tee: { club: 'DR', seed: 8, shot: { cam: 'quarter', t: 1.6, fly: 'chase', land: 'over', slow: 0.3 } }, steps: [['near', { near: 4, far: 10, seed: 2 }, { cam: 'low', t: 1.8, fly: 'close', land: 'green', slow: 0.3 }, SEE.fly(5, { from: 0.55, to: 0.8, h0: 5, h1: 5, side: 14, f: 56 }), 4], ['in', {}, { t: 1.8, mood: 'cheer', moodT: 3.2, say: true }, SEE.flag(3.5, { a: 1, r: 7 }), 3]] }),
    hole(3, { course: 'gullane-2', title: 'Drive the green', say: '233 yards. Go on, then.', tod: 'evening', wind: [5.1, 4], outfit: 2, seconds: 45, open: [SEE.tele(5, 7), 4.5],
      tee: { want: 'green', club: 'DR', near: 2, far: 7, seed: 6, shot: { cam: 'low', t: 2, fly: 'close', land: 'green', slow: 0.2, mood: 'cheer', moodT: 3.2 } }, steps: [['in', {}, { t: 2, mood: 'cheer', moodT: 3.4 }, SEE.compass('pin', SUNSET, { h: 1, h1: 3, look: 4, f: 40, fwd: 5, secs: 5 }), 4]] }),
  ] };

  // ---- Greens: slow and close, the short game ----
  STYLES.greens = { title: 'Greens', chapters: [
    hole(9, { title: 'The long one', tod: 'evening', wind: [4.4, 2.5], outfit: 3, seconds: 30, ball: off(9, 11, 2, 'green'), strokes: 1, open: [SEE.flag(6, { a: 1.5, da: 0.6, h: 0.35, r: 6, f: 34, f1: 30 }), 5.5], steps: [['in', {}, { cam: 'putt', t: 3.4, mood: 'joy', moodT: 3.2 }]] }),
    hole(4, { title: 'Dew', tod: 'morning', wind: [1, 2], outfit: 3, seconds: 38, ball: off(4, 17, 6, 'rough'), strokes: 1, open: [SEE.lie(6, 2.2, 36), 5.5], steps: [['near', { near: 0.5, far: 1.4, seed: 3 }, { cam: 'front', t: 2.6, slow: 0.4, land: 'green', mood: 'nod', moodT: 2.4 }], ['in', {}, { cam: 'feet', t: 2, land: 'cup' }, SEE.flag(5, { a: 2.4, h: 0.3, r: 5 }), 4]] }),
    hole(2, { course: 'gullane-1', title: 'So close', tod: 'morning', wind: [2, 3], outfit: 0, seconds: 32, ball: off(2, 6.5, -2, 'green'), strokes: 2, open: [SEE.crane('pin', 6, { a: 2.7, back: 7, side: 2, h0: 0.25, h1: 1.6, f: 40, look: 40 }), 5], steps: [['miss', { left: [0.12, 0.4] }, { cam: 'puttFace', t: 2.4, mood: 'groan', moodT: 2.8, say: true }]] }),
    hole(9, { title: 'Splash', tod: 'afternoon', wind: [0.6, 3], outfit: 1, seconds: 38, ball: bunkerOf(9, 1), strokes: 2, open: [SEE.flag(5, { a: 2.2, h: 0.5, r: 7 }), 4], steps: [['near', { near: 0.6, far: 1.8, seed: 2 }, { cam: 'front', t: 2.2, slow: 0.2, land: 'green' }], ['in', {}, { cam: 'puttFace', t: 2, mood: 'cap', moodT: 2.8 }, SEE.flag(4.5, { a: 0.8, h: 0.4, r: 6 }), 4]] }),
    hole(13, { title: 'One in a hundred', tod: 'evening', wind: [4, 3], outfit: 1, seconds: 32, ball: off(13, 19, -5, null), strokes: 1, open: [SEE.lie(5.5, 2.5, 38), 5], steps: [['chipin', { seed: 4 }, { cam: 'quarter', t: 3, slow: 0.4, land: 'green', mood: 'cheer', moodT: 3.6, say: true }]] }),
    hole(11, { title: 'Last putt', tod: 'evening', wind: [1.2, 3], outfit: 0, seconds: 36, ball: off(11, 14, 3, 'green'), strokes: 2, open: [SEE.compass('pin', SUNSET, { h: 0.35, h1: 0.8, look: 6, f: 34, f1: 30, pan: 0.1, fwd: 4, secs: 7 }), 6], steps: [['in', {}, { cam: 'putt', t: 3.6, mood: 'joy', moodT: 3 }]], end: [SEE.flag(7, { a: 2.0, da: 0.8, h: 0.5, r: 9, f: 36, f1: 32 }), 6] }),
  ] };

  // ---- The links at dusk: mostly the place itself, one hole played gently ----
  const looks = (n, c, views) => ({ seconds: 30, tod: 'evening', weather: 'sunny', wind: [4, 3], ...c, set: async () => { toHole(n); S.golfer.hide(); view(views[0][0]()); }, play: async () => { for (let i = 0; i < views.length; i++) { const v = views[i]; if (i) await cut(async () => { if (v[2]) { toHole(v[2]); } S.golfer.hide(); view(v[0]()); }, 0.6, 0.8); if (v[3]) v[3](); await wait(v[1]); } } });
  STYLES.dusk = { title: 'The links at dusk', chapters: [
    looks(11, { title: 'Over the Firth', say: 'Gullane, late on' }, [
      [SEE.compass('pin', SUNSET - 0.05, { h: 3, h1: 1.2, look: 3, f: 30, f1: 26, pan: 0.12, fwd: 16, secs: 10 }), 9], [SEE.flag(8, { a: 1.7, da: 0.7, h: 0.4, r: 7, f: 34, f1: 30 }), 7],
      [SEE.compass('tee', SUNSET + 0.3, { h: 0.6, h1: 1, look: 5, f: 36, pan: 0.1, fwd: 7, secs: 9 }), 8, 9], [SEE.fly(10, { from: 0.1, to: 0.7, h0: 5, h1: 12, side: 18, f: 46 }), 9, 11]]),
    looks(8, { title: 'The shore', wind: [4.6, 5] }, [
      [SEE.compass('pin', NORTH, { h: 1, h1: 6, look: 4, look1: -2, f: 44, pan: -0.3, fwd: 24, secs: 10 }), 9], [SEE.compass('pin', SUNSET + 0.5, { h: 14, h1: 9, look: -10, look1: -6, f: 50, pan: 0.2, fwd: 60, secs: 11 }), 10, 12],
      [SEE.compass('pin', NORTH + 0.2, { h: 2, h1: 2.6, look: 0, f: 24, f1: 20, pan: 0.16, fwd: 6, secs: 9 }), 8, 9], [SEE.flag(8, { a: 1.9, da: -0.6, h: 0.35, r: 6, f: 36, f1: 30 }), 7, 13]]),
    hole(9, { title: 'One more hole', tod: 'evening', wind: [4.2, 2], outfit: 0, seconds: 62, open: [SEE.crane('tee', 9, { a: 0.3, back: 14, side: -4, h0: 0.5, h1: 5, look: 90, f: 40 }), 8],
      tee: { want: 'green', near: 3, far: 6, seed: 4, shot: { cam: 'quarter', t: 3.2, fly: 'wideChase', slow: true } }, steps: [['in', {}, { t: 3.4, mood: 'cap', moodT: 3 }, SEE.compass('pin', SUNSET, { h: 0.5, h1: 1.2, look: 5, f: 30, pan: 0.1, fwd: 5, secs: 8 }), 7]] }),
    looks(18, { title: 'Lights in the village' }, [
      [SEE.crane('tee', 10, { back: 4, side: 8, h0: 0.7, h1: 9, look: 120, f: 26 }), 9], [SEE.compass('pin', 1.2, { h: 1.2, h1: 4, look: 4, f: 34, pan: 0.2, fwd: 10, secs: 9 }), 8],
      [SEE.compass('tee', SUNSET, { h: 1, h1: 12, look: 4, look1: -4, f: 38, pan: 0.12, fwd: -16, secs: 12 }), 11, 7]]),
  ] };

  // ---------- run ----------
  const LENGTHS = {round: [67, 44, 68, 98, 45, 60, 47, 70, 52, 70, 44, 66, 74], big: [32, 45, 18, 27, 67, 46], greens: [22, 34, 27, 31, 19, 28], dusk: [36, 37, 48, 30]}; // measured seconds per chapter, the same as watch.json
  let left = false;
  function leave() { if (left) return; left = true; const u = new URL(location.href); for (const k of ['watch', 'style', 'chapter', 'tv', 'q']) u.searchParams.delete(k); location.replace(u); }
  if (!K.tv) { setTimeout(() => { for (const e of ['keydown', 'pointerdown', 'touchstart', 'wheel']) addEventListener(e, leave, { capture: true, passive: true }); setInterval(() => { for (const p of navigator.getGamepads?.() || []) if (p && (p.buttons.some((b) => b.pressed) || p.axes.some((a) => Math.abs(a) > 0.5))) leave(); }, 200); }, 600); }
  // a tap inside the channel must not reach the game (it would wake the sound)
  else for (const e of ['pointerdown', 'touchend', 'keydown', 'click']) addEventListener(e, (ev) => { ev.stopImmediatePropagation(); }, { capture: true });
  K.onpause = (p) => { if (S) S.paused = p; document.getElementById('wkCard')?.style.setProperty('animation-play-state', p ? 'paused' : 'running'); };

  async function run() {
    const t0 = Date.now(); while (!window.__golf) { if (Date.now() - t0 > 60000) throw new Error('the game did not start'); await real$(40); }
    await real$(320); G = window.__golf; A = G.app; T = G.three; Object.assign(A.settings, { sound: false, voice: false, flyover: false, quality });
    const ids = Object.keys(STYLES).filter((k) => k[0] !== '_'); let id = K.style; if (!STYLES[id]) id = ids[Math.floor(Math.random() * ids.length)];
    const st = STYLES[id]; st.chapters.forEach((c, i) => { c.seconds = LENGTHS[id]?.[i] ?? c.seconds; }); let list = st.chapters; if (K.chapter != null && list[K.chapter]) list = [list[K.chapter]];
    let first = true;
    for (const ch of list) {
      const other = !first && (A.course.id !== (ch.course || 'gullane-1') || governor.lighter); if (!first && !other) await fade(1, 0.6); // another course: the last picture drifts on while it is built
      await course(ch.course || 'gullane-1', ch.tod, ch.weather); D.outfit = ch.outfit || 0; D.mist = ch.mist || 0; light(ch.tod, ch.weather, ch.wind || [0, 3]); D.slow = 1;
      try { await ch.set(); } catch (e) { console.error('[watch] could not set up', ch.title, e); if (ch !== list[list.length - 1]) continue; } await wait(0.25); S.timeScale = 1;
      if (first) { D.fade = 1; K.ready(id, K.chapter != null ? ch.seconds : st.chapters.reduce((a, c) => a + c.seconds, 0)); fadeEl().classList.remove('on'); fadeEl().style.opacity = 1; first = false; }
      D.cardTo = 0; K.part(ch.title); if (!other) fade(0, 0.9); K.say(''); if (ch.say) K.say(ch.say, 4.5);
      const s0 = D.t; try { await ch.play(); } catch (e) { console.error('[watch] chapter cut short', ch.title, e); } D.last = D.t - s0; (D.lengths ||= []).push([ch.title, +(D.t - s0).toFixed(1)]);
    }
    K.say(''); K.ended();
  }
  run().catch((e) => { console.error('[watch]', e); K.failed(e?.message || e); });
})();
