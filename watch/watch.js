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
    c.position.copy(C.p); const f = lens(C.f, c.aspect); if (Math.abs(f - c.fov) > 0.01) { c.fov = f; c.updateProjectionMatrix(); }
    c.lookAt(C.l); const h = 0.0011 * C.shake * Math.min(1.4, f / 40); c.rotateY(n1(D.t, 1) * h); c.rotateX(n1(D.t, 5) * h * 0.8); c.updateMatrixWorld();
  }

  // hooks on the live round: our clock (so pause freezes everything), our camera after the game's rig, no aim lines, no waiting for taps
  function hook() {
    S = A.session; W = S.world; cam.C = { p: V(), l: V(), f: 42 }; cam.B = { p: V(), l: V(), f: 42 };
    const up = S.update.bind(S);
    S.update = (dt) => {
      if (K.paused) return; D.t += dt;
      if (D.fade !== D.fadeTo) { const s = Math.sign(D.fadeTo - D.fade); D.fade += s * D.fadeV * dt; if ((D.fadeTo - D.fade) * s <= 0) D.fade = D.fadeTo; const el = fadeEl(); if (el) el.style.opacity = ease(D.fade); }
      if (D.card !== D.cardTo) { D.card = clamp(D.card - dt / 1.1, 0, 1); const el = document.getElementById('wkCard'); if (el) { el.style.opacity = ease(D.card); if (!D.card) { el.classList.remove('on'); el.style.backgroundImage = ''; } } }
      tickWaits(); up(dt);
    };
    const ru = S.rig.update.bind(S.rig); S.rig.update = (dt, bp) => { ru(dt, bp); applyCamera(dt); };
    Object.defineProperty(S.weather, 'wind', { configurable: true, get: () => ({ dir: D.wind.dir, speed: D.wind.speed }) });
    for (const k of ['aimGuide', 'puttLine', 'slopeArrows']) S.vis[k] = () => {};
    S.vis.hideAim(); S.vis.hidePutt(); S.vis.hideSlopes();
    const sb = S.vis.setBall; S.vis.setBall = (p, w) => { sb(p, w); const c = A.engine.camera; const d = c.position.distanceTo(p) * Math.tan(c.fov * Math.PI / 360) / 0.4663; S.vis.ball.scale.setScalar(Math.max(1, d * 0.0036 / 0.0214)); };
    S.pauseFor = () => new Promise((r) => { S.advanceNow = () => { S.advanceNow = null; r(); }; });
    S.golferReacts = (name) => { D.mood = name; return 0; };
    S.hud.say = (text) => { D.line = String(text || ''); return 0; }; S.hud.sayQueue = () => 0; S.hud.sayAfter = () => {};
    const pg = S.placeGolfer.bind(S); S.placeGolfer = () => { pg(); S.golfer.setPlayer(D.outfit); };
    // low sun leaves the ground very dark on a television: lift the sky light and the exposure a little, watch mode only
    const wr = W.render.bind(W); W.render = (r, sc, c) => { const L = W._lights, low = W.timeOfDay !== 'afternoon'; const keep = r.toneMappingExposure; if (L?.hemi) L.hemi.intensity *= low ? D.lift : 1.08; r.toneMappingExposure = keep * (low ? D.expo : 1.04); wr(r, sc, c); r.toneMappingExposure = keep; };
    S.refreshPreview = () => {}; S.swing.draw = () => {}; // both only feed the hidden HUD
  }

  // a still of the last picture, drifting, while the other course is built
  function snapshot() {
    return new Promise((res) => {
      const w = S?.world; const e = A.engine; if (!w || !e) return res(null); const r0 = w.render; let done = false; const fin = (v) => { if (!done) { done = true; w.render = r0; res(v); } };
      w.render = (...a) => { r0(...a); try { e.renderer.domElement.toBlob((b) => fin(b ? URL.createObjectURL(b) : null), 'image/jpeg', 0.9); } catch { fin(null); } }; setTimeout(() => fin(null), 1500);
    });
  }
  let cardUrl = null;
  async function course(id, tod, kind) {
    if (S && !S.disposed && A.course.id === id && !(A.engine.quality !== A.settings.quality)) return;
    let el = document.getElementById('wkCard'); if (!el) { el = document.createElement('div'); el.id = 'wkCard'; document.body.append(el); }
    if (S) { const url = await snapshot(); if (cardUrl) URL.revokeObjectURL(cardUrl); cardUrl = url; if (url) { el.style.backgroundImage = `url(${url})`; el.style.opacity = 1; el.classList.add('on'); D.card = D.cardTo = 1; D.fade = D.fadeTo = 0; fadeEl().style.opacity = 0; } }
    S = null; cam.fn = null; D.waits.length = 0;
    await G.start({ courseId: id, mode: 'full18', timeOfDay: tod, weather: kind, teeSet: 'yellow', names: ['Colin'] });
    if (!A.session || A.session.state === 'loading') throw new Error('the course did not load');
    hook();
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
  //<<
  // Set-ups round the golfer. b: ball, y: line. The golfer stands on the left of the line, facing right.
  const mk = (b, y, p, l, f, p2 = p, l2 = l, f2 = f, secs = 6) => move({ p: at(b, y, ...p), l: at(b, y, ...l), f }, { p: at(b, y, ...p2), l: at(b, y, ...l2), f: f2 }, secs, ease);
  const ADDR = {
    line: (b, y) => mk(b, y, [-4.6, 0.55, 1.25], [14, -0.4, 0.7], 40, [-4.1, 0.5, 1.15], [14, -0.4, 0.75], 38),            // down the line
    low: (b, y) => mk(b, y, [-2.7, 1.15, 0.24], [3, -0.75, 1.02], 48, [-2.45, 1.0, 0.22], [3, -0.75, 1.05], 47),            // at grass height behind the ball
    face: (b, y) => mk(b, y, [0.9, 5.2, 0.62], [-0.35, -0.5, 1.0], 34, [0.4, 4.4, 0.55], [-0.2, -0.5, 0.98], 33),           // face-on, low
    front: (b, y) => mk(b, y, [4.2, 2.3, 0.45], [-0.6, -0.55, 1.05], 36, [3.7, 2.1, 0.42], [-0.6, -0.5, 1.02], 35),        // the ball will fly past us
    high: (b, y) => mk(b, y, [-10.5, 3.4, 4.2], [38, 0, -1], 44, [-8.6, 2.6, 3.5], [38, 0, -0.6], 44),
    back: (b, y) => mk(b, y, [-1.7, -4.4, 0.95], [1.2, 0.2, 0.95], 40, [-1.2, -4.0, 0.9], [1.4, 0.2, 0.95], 39),            // over his shoulder, looking across the course
    wide: (b, y) => mk(b, y, [-3, 13, 1.5], [2, -1, 1.9], 34, [0, 12, 1.3], [2, -1, 1.9], 33),
    putt: (b, y) => mk(b, y, [-2.5, 0.75, 0.34], [5, -0.35, 0.42], 40, [-2.1, 0.6, 0.26], [5, -0.3, 0.36], 39),
    puttFace: (b, y) => mk(b, y, [1.3, 3.3, 0.5], [-0.15, -0.5, 0.86], 36, [0.9, 2.8, 0.4], [-0.1, -0.45, 0.82], 34),
    feet: (b, y) => mk(b, y, [1.15, 1.05, 0.14], [-0.35, -0.2, 0.14], 34, [0.95, 0.85, 0.12], [-0.25, -0.15, 0.12], 32),     // ball and putter head
  };
  const FLY = {
    stay: () => { const p = A.engine.camera.position.clone(); return track(p, { f0: cam.C.f, f1: 16, stiff: 7, near: 15, far: 170 }); },
    chase: (f) => chase(f.yaw), wideChase: (f) => chase(f.yaw, { back: 20, side: 6, up: 6, f: 46, stiff: 2.6 }),
    close: (f) => chase(f.yaw, { back: 5.5, side: 0.9, up: 1.1, f: 56, stiff: 5 }),
  };
  const LAND = {
    // green side: ball, flag and the ground it came over
    green: (f, s = 1) => { const pin = S.hole.pin, r = f.result.rest; const y = f.yaw; const m = V().lerpVectors(pin, r, 0.5); const w = Math.max(4, flat(pin, r)); const p = rise(at(m, y, w * 0.55 + 6, s * (w * 0.5 + 3.5), 0), 1.25); const l = V(); let on = 0; return (C, t, dt) => { const b = ballNow(); const v = V().copy(b).lerp(pin, 0.28); v.y += 0.25; if (!on) { on = 1; l.copy(v); } l.lerp(v, 1 - Math.exp(-dt * 6)); C.p.copy(p); C.p.y += -0.35 * ease(t / 7); C.l.copy(l); const d = p.distanceTo(b); C.f = clamp(2 * Math.atan((w * 0.55 + 2.2) / Math.max(4, d)) * 57.3, 24, 46); }; },
    side: (f, s = 1) => { const r = f.result.rest; const p = rise(at(r, f.yaw, 5, s * 8.5, 0), 0.9); return track(p, { f0: 34, f1: 26, stiff: 6, near: 8, far: 70, push: 2.4 }); },
    front: (f, s = 1) => { const r = f.result.rest; const p = rise(at(r, f.yaw, 9, s * 3, 0), 0.6); return track(p, { f0: 30, f1: 22, stiff: 6, near: 8, far: 80, push: 2.5, up: 0.12 }); },
    drone: (f, s = 1) => { const r = f.result.rest; const p0 = rise(at(r, f.yaw, -24, s * 9, 0), 12), p1 = rise(at(r, f.yaw, -9, s * 4.5, 0), 3.2); const l = V(); let on = 0; return (C, t, dt) => { const b = ballNow(); if (!on) { on = 1; l.copy(b); } l.lerp(b, 1 - Math.exp(-dt * 5)); C.p.lerpVectors(p0, p1, ease(t / 6.5)); C.l.copy(l); C.l.y += 0.6; C.f = 40; }; },
    // down at the hole, looking back up the putt
    cup: (f, s = 1) => { const pin = S.hole.pin; const y = yawTo(S.shot.ball, pin); const d = flat(S.shot.ball, pin); const p = rise(at(pin, y, 1.5, s * 0.75, 0), 0.24); const l = V(); let on = 0; return (C, t, dt) => { const v = V().copy(ballNow()).lerp(pin, 0.35); v.y += 0.12; if (!on) { on = 1; l.copy(v); } l.lerp(v, 1 - Math.exp(-dt * 5)); C.p.copy(p); C.l.copy(l); C.f = mix(clamp(26 + 40 / Math.max(2, d), 28, 40), 44, ease(t / 4)); C.min = 0.12; }; },
    roll: (f) => chase(f.yaw, { back: 2.1, side: 0.5, up: 0.5, f: 42, stiff: 4, ahead: 2.5 }),
  };
  // the golfer, after it: his own reaction, seen from a few metres
  async function golferShot(name, secs = 2.6, wide = false) {
    const p = V(), l = V(); if (!name || !react(name)) return false; S.golfer.portrait(p, l, { dist: wide ? 5.2 : 3.5, avoid: S.hole.pin }); p.y -= 0.35; l.y -= 0.02; const q = p.clone().lerp(l, 0.12); view(move({ p, l, f: 34 }, { p: q, l, f: 32 }, secs + 1, ease)); await wait(secs); return true;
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
    await flightOver(); const m = mood === undefined ? D.mood : mood; await wait(R.holed ? 0.9 : hold);
    if (say && D.line && D.line.length < 90) K.say(`“${D.line}”`, 4);
    if (m) await golferShot(m, moodT); return R;
  }
  // Between shots: look at the place for a few seconds while the next shot is worked out, then the walk is done.
  async function walk(fn, secs, planner) { await cut(async () => { S.shot && S.golfer.hide(); await next(); view(fn()); }, 0.4, 0.55); const p = planner?.(); await wait(secs); return p; }

  // Views of the place, by hole
  const pathYaw = (h) => { const p = h.pathPoints; return yawTo(p[p.length - 2], h.pin); };
  const SEE = {
    fly: (secs = 8, { from = 0.05, to = 0.8, h0 = 16, h1 = 7, side = 10, f = 48 } = {}) => () => { // down the hole like a gull
      const h = S.hole; const c = new T.CatmullRomCurve3(h.pathPoints.map((p) => p.clone()), false, 'centripetal'); const a = V(), b = V(), d = V(); return (C, t) => { const k = drift(clamp(t / secs, 0, 1)); const u = mix(from, to, k); c.getPointAt(clamp(u, 0, 1), a); c.getPointAt(clamp(u + 0.22, 0, 1), b); d.copy(b).sub(a).setY(0).normalize(); const s = side * (1 - 2 * k); C.p.set(a.x - d.z * s, 0, a.z + d.x * s); C.p.y = Math.max(a.y, W.heightAt(C.p.x, C.p.z)) + mix(h0, h1, k); C.l.copy(b); C.l.y += 1; C.f = f; C.min = 2; }; },
    flag: (secs = 6, { r = 9, a = 0.6, da = 0.5, h = 0.7, f = 30, f1 = 27 } = {}) => () => { const p = S.hole.pin; const y = pathYaw(S.hole); return orbit(p, r, r * 0.86, h, h * 0.8, y + a, y + a + da, secs, f, f1, 1.35); },
    // from: metres [forward, right, up from the ground] off the pin (or tee), then what to look at
    from: (o, p0, p1, l0, l1, f0, f1, secs = 7) => () => { const h = S.hole; const base = o === 'tee' ? h.tees.yellow : o === 'pin' ? h.pin : o; const y = o === 'tee' ? yawTo(h.tees.yellow, h.pathPoints[1] || h.pin) : pathYaw(h); const g = (q) => rise(at(base, y, q[0], q[1], 0), q[2]); const L = (q) => at(base, y, q[0], q[1], q[2]); return move({ p: g(p0), l: L(l0), f: f0 }, { p: g(p1), l: L(l1), f: f1 }, secs); },
    compass: (o, az, { h = 3, h1 = h, look = 0, look1 = look, pan = 0.12, f = 40, f1 = f, fwd = 6, secs = 7, side = 0 } = {}) => () => { const H = S.hole; const b = o === 'tee' ? H.tees.yellow : o === 'pin' ? H.pin : o; const p = rise(at(b, az, 0, side, 0), h), p2 = rise(at(b, az, fwd, side, 0), h1); return (C, t) => { const k = drift(clamp(t / secs, 0, 1)); C.p.lerpVectors(p, p2, k); const a = az + mix(-pan, pan, k); C.l.set(C.p.x + Math.sin(a) * 100, C.p.y + mix(look, look1, k), C.p.z - Math.cos(a) * 100); C.f = mix(f, f1, k); }; },
  };
  const tapIn = async (cfg = {}) => { await cut(next, 0.3, 0.35); const o = await planPutt('in'); return shot(o, { cam: 'puttFace', t: 0.9, fly: null, land: 'cup', hold: 0.6, inCut: false, ...cfg }); };
  // Chapters. set() runs in the dark, play() is what the viewer sees.
  const C1 = { // No. 1, first light, the village behind
    title: 'The First', say: 'Gullane No. 1, first light', tod: 'morning', weather: 'sunny', wind: [2.2, 3], outfit: 0, seconds: 75,
    set: async () => { toHole(1); view(SEE.compass('tee', 1.55, { h: 0.7, h1: 1.5, look: 4, look1: 3, pan: 0.16, f: 40, fwd: -7, side: -5, secs: 8 })()); C1.o = await planTee('fairway', '3W', 3); },
    play: async () => {
      await wait(7); await shot(C1.o, { cam: 'line', t: 2.6, fly: 'chase', land: 'side', slow: true });
      let o = await walk(SEE.fly(6.5, { from: 0.45, to: 0.72, h0: 7, h1: 4, side: 12 }), 6, () => planApproach({ near: 4, far: 7, seed: 2 }));
      await shot(o, { cam: 'front', fly: 'stay', land: 'green', side: -1 });
      o = await walk(SEE.flag(4.5, { a: 2.2, da: 0.4, h: 0.6 }), 4, () => planPutt('miss', { left: [0.25, 0.6] }));
      await shot(o, { cam: 'putt', fly: null, land: 'cup', mood: 'groan', moodT: 2.2, say: true }); await tapIn();
      await wait(0.3); },
  };
  const ROUND = [C1];
  STYLES.round = { title: 'A round at Gullane', chapters: ROUND };
  //>>
  Object.assign(STYLES, window.__extraStyles?.({ D, cam, view, V: (...a) => V(...a), at: (...a) => at(...a), rise: (...a) => rise(...a), wait, get S() { return S; }, get W() { return W; }, get T() { return T; }, toHole, light, yawTo, flat, orbit, move, until }) || {}); // test hook

  // ---------- run ----------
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
    const st = STYLES[id]; let list = st.chapters; if (K.chapter != null && list[K.chapter]) list = [list[K.chapter]];
    let first = true;
    for (const ch of list) {
      if (!first) await fade(1, 0.6);
      if (mem.get('gullane.perfHint') === '"low"') { mem.delete('gullane.perfHint'); A.settings.quality = A.engine.quality === 'high' ? 'medium' : 'low'; } // this computer can't keep up: next chapter on a lighter setting
      await course(ch.course || 'gullane-1', ch.tod, ch.weather); D.outfit = ch.outfit || 0; light(ch.tod, ch.weather, ch.wind || [0, 3]); D.slow = 1;
      await ch.set(); await wait(0.25);
      if (first) { D.fade = 1; K.ready(id, K.chapter != null ? ch.seconds : st.chapters.reduce((a, c) => a + c.seconds, 0)); fadeEl().classList.remove('on'); fadeEl().style.opacity = 1; first = false; }
      D.cardTo = 0; K.part(ch.title); fade(0, 0.9); if (ch.say) K.say(ch.say, 4.5);
      const s0 = D.t; await ch.play(); D.last = D.t - s0; (window.__lengths ||= []).push([ch.title, +(D.t - s0).toFixed(1)]);
    }
    K.say(''); K.ended();
  }
  run().catch((e) => { console.error('[watch]', e); K.failed(e?.message || e); });
})();
