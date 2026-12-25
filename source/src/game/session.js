// Game session: one round (or practice session). Owns the 3D scene for that round and runs the shot
// state machine:  loading -> flyover -> pass -> aim -> flight -> result -> (next turn | holeDone) -> roundEnd
import * as THREE from 'three';
import { deps, safeCall } from './deps.js';
import { createEnvironment } from './engine.js';
import { createVisuals } from './visuals.js';
import { createEffects } from './effects.js';
import { createCameraRig } from './camera-rig.js';
import { createSwingInput } from './swing.js';
import { createGolfer } from './golfer.js';
import { pickReaction } from './golfer-reactions.js';
import { createWeather, restoreWeather, MPH } from './weather.js';
import { createRound, holeIndex, cardOf, maxStrokes, vsPar, computeTeeOrder, nextPlayer, v3, roundSummary, MODES } from './round.js';
import { saveInProgress, clearInProgress, saveRound, storage, loadRounds } from './storage.js';
import { profileFor } from './profile.js';
import { createHud } from '../ui/hud.js';
import { renderScorecard } from '../ui/scorecard.js';
import { modal, passScreen, settingsPanel } from '../ui/screens.js';
import { h, icon, fmtVsPar, LIE_NAMES } from '../ui/dom.js';
import { voice } from '../caddie/voice.js';
import { PAUSE_LINES } from '../caddie/lore.js';
import { headerScene, emblem, confetti } from '../ui/art.js';

const YD = 0.9144;
const yds = (m) => m / YD;
const flatDist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const yawTo = (a, b) => Math.atan2(b.x - a.x, -(b.z - a.z));
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const SCORE_NAMES = { '-3': 'Albatross!', '-2': 'Eagle!', '-1': 'Birdie!', 0: 'Par', 1: 'Bogey', 2: 'Double bogey', 3: 'Triple bogey' };

export class Session {
  constructor(app, cfg, snapshot = null) {
    this.app = app; this.cfg = cfg; this.snapshot = snapshot;
    this.practice = MODES[cfg.mode]?.practice ? cfg.mode : null;
    this.state = 'loading'; this.timeScale = 1; this.shot = null; this.flight = null; this.paused = false;
    this.camMode = 'behind'; this.mode = cfg.difficulty === 'pro' ? 'pro' : 'relaxed';
    this.listeners = new Set(); // tutorial and tests: on(fn) gets (event, data) for aim, club, swing, shotDone, map, camera, scorecard
    this.caddie = deps.createCaddie({ rng: Math.random });
    // First real round: Hamish adds one-off tips (FIRST_TIME_TIPS) the first time each thing happens.
    this.firstRound = !this.practice && !cfg.tutorial && !storage.get('firstRoundDone', false) && loadRounds().length === 0;
    this.stats = { shots: 0, disp: [], putts: 0, holed: 0, pinsTried: 0 };
  }

  // ---------- setup ----------
  async start() {
    const { app } = this; const { engine, screens } = app;
    const loading = screens.loading(this.practice === 'range' ? 'Heading to the range' : this.practice === 'putting' ? 'Off to the practice green' : 'Walking to the first tee');
    const scene = new THREE.Scene(); this.scene = scene; engine.scene = scene;
    this.env = createEnvironment(scene, engine);
    this.weather = this.snapshot?.weather ? restoreWeather(this.snapshot.weather) : createWeather(this.cfg.weather);
    this.env.setLighting({ ...this.weather.lighting, kind: this.weather.kind });
    const timeOfDay = this.timeOfDayName();
    const opts = { quality: engine.quality, timeOfDay, onProgress: (f) => loading.set(0.05 + f * 0.9) };
    this.world = await this.buildWorld(scene, opts);
    try { if (this.world.setTimeOfDay && this.world.timeOfDay !== timeOfDay) this.world.setTimeOfDay(timeOfDay, { instant: true }); } catch (e) { console.warn('[session] setTimeOfDay', e); }
    this.env.adaptToWorld(this.world);
    loading.set(0.97, 'Teeing up');
    this.vis = createVisuals(scene, engine);
    this.fx = createEffects(scene, engine);
    this.rig = createCameraRig(engine.camera, () => this.world);
    this.golfer = createGolfer(scene);
    voice.setNames(this.cfg.names);
    this.otherBalls = [];
    this.buildUi();
    if (!this.practice) {
      this.round = this.snapshot?.round || createRound({ courseId: this.cfg.courseId, mode: this.cfg.mode, difficulty: this.cfg.difficulty, teeSet: this.cfg.teeSet, weather: this.weather.toJSON(), names: this.cfg.names });
      this.round.players.forEach((p, i) => { if (i > 0) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.0214, 12, 8), new THREE.MeshBasicMaterial({ color: p.color })); scene.add(m); this.otherBalls[i] = m; } });
    }
    const a = deps.audio; try { a.setMuted(!app.settings.sound); a.setAmbience({ windSpeed: this.weather.wind.speed, nearSea: this.seaNear(), weather: this.weather.kind }); } catch (e) { console.warn(e); }
    engine.camera.position.set(0, 50, 50);
    await this.warmUp();
    screens.clear();
    if (this.practice) this.startPractice(); else this.beginHole(!!this.snapshot);
  }

  // Build every shader behind the loading screen, hidden objects included. Otherwise a phone stops for a moment
  // the first time something appears, which is usually the ball trail at the instant of the first strike.
  async warmUp() {
    const { renderer, camera } = this.app.engine; let target = null;
    try {
      // the post chain draws the scene into a texture, and three.js builds different shaders for that
      if (this.world.postProcessing) { target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }); renderer.setRenderTarget(target); }
      const ready = renderer.compileAsync(this.scene, camera);
      renderer.setRenderTarget(null);
      await Promise.race([ready, wait(5000)]);
    } catch (e) { console.warn('[warmup]', e); }
    renderer.setRenderTarget(null); target?.dispose();
  }

  // Time of day comes from setup (round and resume) or the last setup for practice. The world blends lights and sky.
  timeOfDayName() {
    const ok = ['morning', 'afternoon', 'evening'];
    const t = this.cfg?.timeOfDay || storage.get('lastSetup')?.timeOfDay;
    return ok.includes(t) ? t : 'afternoon';
  }

  async buildWorld(scene, opts) {
    const fn = this.practice === 'range' ? 'buildRangeWorld' : this.practice === 'putting' ? 'buildPuttingGreenWorld' : 'buildCourseWorld';
    const args = this.practice ? [scene, opts] : [this.app.course, scene, opts];
    const before = new Set(scene.children);
    try { return await deps[fn](...args); } catch (e) {
      // A stand-in course would confuse a real player, so a failing real world is an error (retry screen), not a silent stub.
      // Dev only: ?stubfallback=1 keeps the old behaviour for engineers working on other areas.
      const { depSources } = await import('./deps.js');
      if (depSources[fn] === 'real' && !(import.meta.env.DEV && new URLSearchParams(location.search).has('stubfallback'))) {
        const err = new Error(`The course could not be built (${e?.message || e})`); err.worldLoad = true; err.cause = e; throw err;
      }
      console.warn(`[session] ${fn} failed, falling back to stub world`, e);
      [...scene.children].forEach((c) => { if (!before.has(c)) scene.remove(c); });
      const { stubs } = await import('./deps.js'); return stubs[fn](...args);
    }
  }

  buildUi() {
    const { app } = this; const root = app.gameRoot;
    this.stage = h('div', { class: 'stage' }); root.append(this.stage);
    this.swingCanvas = h('canvas', { class: 'swing-canvas' }); root.append(this.swingCanvas);
    this.hud = createHud(root, {
      onMenu: () => this.pause(), onCard: () => this.showScorecard(), onMap: () => this.showMap(), onCamera: () => this.toggleCamera(),
      onAimStep: (d) => this.aimBy(d * (this.shot?.putting ? 0.006 : 0.012)), onClubStep: (d) => this.setClub(this.shot ? this.shot.clubIdx + d : 0),
      onClubPick: (i) => this.setClub(i), onCaddieTap: () => this.hud.repeatSay(),
    }, (m) => deps.getPortrait(m));
    this.hud.setLeftHanded(app.settings.leftHanded);
    this.swing = createSwingInput({
      stage: this.stage, canvas: this.swingCanvas,
      getOpts: () => ({ enabled: this.state === 'aim' && !this.paused, style: app.settings.swingStyle, difficulty: this.mode, putting: !!this.shot?.putting,
        targetPower: this.shot?.putting && this.mode === 'relaxed' ? this.shot.targetPower : null, leftHanded: app.settings.leftHanded,
        getClearance: () => this.getSwingClearance() }),
      onAim: (dx) => this.aimBy(dx * (this.shot?.putting ? -0.0016 : -0.003)),
      onSwing: (s) => this.swingBall(s),
      onCancel: (msg) => { if (msg) this.hud.message('Swing cancelled', msg, 2200, 'small'); this.livePower = null; this.golfer?.cancel(); this.refreshPreview(true); },
      onPower: (p) => { this.livePower = p; this.golfer?.setBack(p); if (this.shot?.putting) this.refreshPreview(); },
      onTick: (p, crossed) => { try { deps.audio.play(crossed ? 'ui_click' : 'ui_tick', crossed ? { volume: 1 } : undefined); } catch { /* */ } },
      onActiveChange: (active) => { this.hud?.setSwinging(active); if (active) { this.holeCardEl?.remove(); this.holeCardEl = null; } },
    });
    this.stage.addEventListener('pointerdown', () => this.onStageTap());
    this.keyHandler = (e) => {
      if (this.state !== 'aim' || this.paused) return;
      if (e.key === 'ArrowLeft') this.aimBy(-0.012); else if (e.key === 'ArrowRight') this.aimBy(0.012);
      else if (e.key === 'ArrowUp') this.setClub(this.shot.clubIdx - 1); else if (e.key === 'ArrowDown') this.setClub(this.shot.clubIdx + 1);
    };
    addEventListener('keydown', this.keyHandler);
  }

  onStageTap() {
    if (this.paused) return;
    if (this.holeCardEl && this.state === 'aim') { this.holeCardEl.remove(); this.holeCardEl = null; }
    if (this.state === 'flyover') this.rig.skipFlyover();
    else if (this.state === 'result' || this.state === 'holeDone') this.advanceNow?.();
  }

  // ---------- helpers ----------
  seaNear() { const t = this.practice ? null : this.teePos(this.world.holes[this.round ? holeIndex(this.round) : 0]); try { return t && this.world.seaProximityAt ? this.world.seaProximityAt(t.x, t.z) : 0.4; } catch { return 0.4; } }
  get hole() { return this.world?.holes[this.holeIdx ?? 0]; }
  teePos(hole = this.hole) { const t = hole.tees; return (t[this.cfg.teeSet] || hole.backTee || t.yellow || t.white || Object.values(t)[0]).clone(); }
  ballOf(pi) { const b = this.round.players[pi].ball; return b ? V(b.pos) : this.teePos(); }
  distToPin(pi) { return flatDist(this.ballOf(pi), this.hole.pin); }
  get bag() { return deps.BAG; }
  clubCarry(c) { return c.carryYds || 0; }
  parsAll() { return this.app.course.holes.map((x) => x.par); }

  // ---------- course flow ----------
  async beginHole(resuming = false) {
    const r = this.round; this.holeIdx = holeIndex(r);
    this.world.setActiveHole(this.holeIdx);
    const hole = this.hole; const yards = hole.yards?.[this.cfg.teeSet] ?? hole.yards?.yellow;
    if (!resuming || !r.players.some((p) => p.ball)) { if (r.cursor > 0 && !resuming) this.weather.newHole(); r.teeOrder = computeTeeOrder(r); }
    this.hud.setHole({ title: `Hole ${hole.number}`, sub: `${hole.name} · Par ${hole.par} · ${yards} yds` });
    try { deps.audio.setAmbience({ windSpeed: this.weather.wind.speed, nearSea: this.seaNear(), weather: this.weather.kind }); } catch { /* */ }
    this.hud.hideResult(); this.vis.clearTracer(); this.golfer?.hide(); this.app.gameRoot.classList.remove('reaction-cam');
    this.updateOtherBalls();
    this.save();
    if (this.app.settings.flyover && !r.flown.includes(r.cursor) && hole.pathPoints?.length >= 2) {
      r.flown.push(r.cursor);
      this.state = 'flyover'; this.hud.setMode('flyover'); this.hud.skip(true);
      const intro = this.caddie.holeIntro({ hole, teeSet: this.cfg.teeSet, wind: this.weather.wind, weather: this.weather.kind, playerName: r.players[r.teeOrder[0]].name, holeYards: yards, ...this.introCtx(r.teeOrder[0]) });
      const lines = intro.lines?.length ? intro.lines : [intro.text];
      const closeCard = this.showHoleCard(hole, yards, lines[0], intro.mood);
      const spoken = voice.say(lines[0]);
      if (lines.length > 1) this.introTimer = setTimeout(() => this.hud.sayQueue(lines.slice(1), intro.mood), Math.max(2600, spoken + 200));
      this.introSaid = r.cursor;
      const pts = hole.pathPoints.map((p) => p.clone());
      // end the flyover exactly where the first shot's golfer view will be
      const tb = this.ballOf(r.teeOrder[0]); tb.y = this.world.heightAt(tb.x, tb.z);
      const far = hole.par >= 4 && hole.landingZone && flatDist(tb, hole.pin) > 230 * YD;
      await this.rig.flyover(pts, hole.teeYaw, { ball: tb, yaw: yawTo(tb, far ? hole.landingZone : hole.pin), leftHanded: !!this.app.settings.leftHanded });
      clearTimeout(this.introTimer); closeCard();
      this.hud.skip(false);
    } else if (!r.flown.includes(r.cursor)) {
      r.flown.push(r.cursor);
      const close = this.showHoleCard(hole, yards, null); setTimeout(close, 3800);
    }
    this.nextTurn(true);
  }

  // One-off first-round tip: queued after whatever Hamish is saying. Returns roughly how long he talks (ms).
  tip(event, after = null) {
    if (!this.firstRound) return after ? this.hud.say(after.text, after.mood) : 0;
    let t = null; try { t = this.caddie.firstTimeTip?.(event) || null; } catch { t = null; }
    if (!t) return after ? this.hud.say(after.text, after.mood) : 0;
    if (!after) { this.hud.sayAfter(t); return 0; } // the hole intro may still be going
    return this.hud.sayQueue([after, t]);
  }

  // caddie context: where we are, and how this player has done so far this round (scores to par, oldest first)
  where() { return { courseId: this.app.course?.id || this.cfg.courseId, holeNumber: this.hole?.number }; }
  recentFor(pi) { const r = this.round; if (!r) return []; return r.players[pi].card.slice(0, r.cursor).map((c, k) => (c.done ? c.strokes - this.app.course.holes[r.holes[k]].par : null)).filter((d) => d !== null); }
  introCtx(pi) { const r = this.round; return { courseId: this.where().courseId, roundHoleIndex: r.cursor, roundLength: r.holes.length, recent: this.recentFor(pi) }; }

  // Yardage-book style card: hole plan (world.miniMap), par / yards / SI, Hamish's intro line. Returns a close function.
  showHoleCard(hole, yards, line, mood = 'neutral') {
    this.holeCardEl?.remove();
    const cv = h('canvas', { width: 216, height: 336 });
    try { this.world.miniMap?.drawHole?.(cv.getContext('2d'), this.holeIdx, 216, 336, { pin: hole.pin }); } catch (e) { console.warn('[hole card]', e); }
    const stat = (k, v) => h('div', {}, h('small', {}, k), h('b', {}, v));
    const el = h('div', { class: 'hole-card', onPointerdown: (e) => { e.stopPropagation(); close(); } }, cv,
      h('div', { class: 'hc-body' }, h('div', { class: 'hc-num' }, `Hole ${hole.number}`), h('div', { class: 'hc-name' }, hole.name),
        h('div', { class: 'hc-stats' }, stat('Par', hole.par), stat('Yards', yards), hole.si ? stat('Index', hole.si) : null),
        line ? h('div', { class: 'hc-quote' }, h('img', { src: deps.getPortrait(mood), alt: '' }), h('span', {}, line)) : null,
        h('div', { class: 'tartan' })));
    this.app.gameRoot.append(el); this.holeCardEl = el;
    const close = () => { el.remove(); if (this.holeCardEl === el) this.holeCardEl = null; };
    return close;
  }

  async nextTurn(newHole = false) {
    const r = this.round; const pi = nextPlayer(r, (i) => this.distToPin(i));
    if (pi < 0) return this.holeComplete();
    const changed = pi !== r.current || newHole; r.current = pi;
    if (r.players.length > 1 && changed) {
      this.state = 'pass'; this.hud.setMode('pass');
      const ball = this.ballOf(pi); this.rig.behind({ ball, yaw: yawTo(ball, this.hole.pin), leftHanded: !!this.app.settings.leftHanded });
      const c = cardOf(r, pi); const dm = this.distToPin(pi); const dtxt = dm < 25 ? `${Math.max(1, Math.round(dm * 3.281))} ft` : `${Math.round(yds(dm))} yds`;
      this.hud.hideMessage(); this.hud.hideResult();
      this.passing = passScreen(this.app.gameRoot, { name: r.players[pi].name, color: r.players[pi].color, sub: `Hole ${this.hole.number} · ${c.strokes === 0 ? 'on the tee' : `shot ${c.strokes + 1}`} · ${dtxt} to the pin` });
      await this.passing; this.passing = null;
    }
    this.prepareShot();
  }

  prepareShot() {
    const { SURF } = deps; const r = this.round; const pi = r?.current ?? 0;
    const hole = this.hole; const pin = hole.pin;
    let ball, lie, strokes;
    if (this.practice) { ball = this.practiceBall.clone(); lie = this.practice === 'range' ? SURF.TEE : this.world.surfaceAt(ball.x, ball.z); strokes = 0; }
    else { const c = cardOf(r, pi); ball = this.ballOf(pi); strokes = c.strokes; lie = r.players[pi].ball?.lie || SURF.TEE; }
    if (lie !== SURF.TEE || strokes > 0) lie = this.world.surfaceAt(ball.x, ball.z) || lie;
    if (strokes === 0 && !this.practice) lie = SURF.TEE;
    ball.y = this.world.heightAt(ball.x, ball.z);
    const target = this.practice === 'range' ? this.rangeTarget() : pin;
    const distM = flatDist(ball, target);
    let yaw = yawTo(ball, target);
    if (!this.practice && strokes === 0 && hole.par >= 4 && hole.landingZone && distM > 230 * YD) yaw = yawTo(ball, hole.landingZone);
    this.shot = { pi, ball, lie, yaw, strokes, clubIdx: 0, suggestedIdx: 0, putting: false, target };
    this.computeSuggestion(true);
    this.vis.clearTracer();
    this.state = 'aim'; this.hud.setMode('aim'); this.hud.hint(this.app.settings.swingStyle === 'meter' ? 'Drag sideways to aim' : 'Pull down, flick up · drag sideways to aim');
    this.app.gameRoot.classList.remove('reaction-cam');
    this.camMode = 'behind'; this.applyCamera(true);
    this.updateHudForShot(); this.refreshPreview(true);
    // caddie
    const s = this.shot; const club = this.bag[s.clubIdx]; let advice = null;
    if (this.cfg.tutorial) { /* the lesson card does the talking */ }
    else if (s.putting && this.world.surfaceAt(ball.x, ball.z) === SURF.GREEN) { advice = this.greenRead(); }
    else if (this.practice !== 'putting' && !(strokes === 0 && this.introSaid === r?.cursor && pi === r?.teeOrder[0])) {
      const w = this.weather.wind;
      advice = this.caddie.clubAdvice({ club, distanceYds: Math.round(yds(distM)), playsLikeYds: s.playsLikeYds, lie, wind: w, elevationDeltaM: target.y - ball.y,
        relativeAngle: w.dir - yaw, mode: this.mode, ...this.where(), isTeeShot: strokes === 0 && !this.practice, playerName: r?.players[pi]?.name, hazardsAhead: this.hazardsAhead(ball, yaw, distM) });
    } else if (strokes === 0 && !this.practice && this.app.settings.flyover === false) {
      const yards = hole.yards?.[this.cfg.teeSet] ?? hole.yards?.yellow;
      const intro = this.caddie.holeIntro({ hole, teeSet: this.cfg.teeSet, wind: this.weather.wind, weather: this.weather.kind, playerName: r.players[pi].name, holeYards: yards, ...this.introCtx(pi) });
      this.hud.sayQueue(intro.lines?.length ? intro.lines : [intro.text], intro.mood);
    }
    this.introSaid = -1;
    const tipFor = !this.firstRound ? null : strokes === 0 && r?.cursor === 0 ? 'teeShot' : s.putting ? 'putt' : this.weather.wind.speed > 6 ? 'wind' : null;
    if (tipFor) this.tip(tipFor, advice); else if (advice) this.hud.say(advice.text, advice.mood);
    this.save();
  }

  computeSuggestion(setClub) {
    const { SURF } = deps; const s = this.shot; const w = this.weather.wind;
    const distYds = yds(flatDist(s.ball, s.target)); const elev = s.target.y - s.ball.y;
    const along = w.speed * Math.cos(w.dir - s.yaw), cross = w.speed * Math.sin(w.dir - s.yaw);
    let sug;
    try { sug = safeCall('suggestClub', { distanceYds: distYds, lie: s.lie, elevationDeltaM: elev, windAlongMps: along, windCrossMps: cross, mode: this.mode,
      par: this.practice ? null : this.hole.par, isTeeShot: !this.practice && s.strokes === 0, hazardYds: this.teeHazardYds(distYds) }); } catch (e) { console.warn(e); sug = null; }
    let idx = sug ? this.bag.findIndex((c) => c.id === sug.club?.id) : -1; if (idx < 0) idx = this.bag.length - 2;
    const onGreen = s.lie === SURF.GREEN || this.practice === 'putting';
    const ptIdx = this.bag.findIndex((c) => c.id === 'PT');
    if (onGreen || (s.lie === SURF.FRINGE && distYds < 15)) idx = ptIdx;
    // make sure the suggested club gets out: a steep bunker face or bank right in front needs more loft
    if (idx !== ptIdx && idx >= 0) {
      const lwIdx = this.bag.findIndex((c) => c.id === 'LW');
      for (let k = 0; k < 8 && idx < lwIdx; k++) {
        const club = this.bag[idx]; const want = Math.min(distYds, club.carryYds || distYds) * YD;
        let carried = want;
        try { const p = safeCall('previewShotLanding', { world: this.world, start: s.ball, yaw: s.yaw, club, power: 1, lie: s.lie, wind: w, mode: this.mode, holePos: this.hole.pin }); carried = flatDist(s.ball, p.landing); } catch { break; }
        if (carried >= want * 0.35 || want < 12) break;
        idx++;
      }
    }
    s.suggestedIdx = idx;
    // shown "plays like" = distance adjusted for wind and elevation only; the lie is reflected in the club choice
    let pl;
    try { pl = safeCall('playsLike', { distanceYds: distYds, elevationDeltaM: elev, windAlongMps: along, windCrossMps: cross, lie: null, mode: this.mode }); } catch { pl = sug?.playsLikeYds ?? distYds; }
    s.playsLikeYds = Math.round(pl); s.distYds = Math.round(distYds);
    if (setClub) this.setClub(idx, true);
  }

  // Par 4/5 tee shots: distance (yds) to the first trouble on the line in driving range, so the caddie lays up short of it.
  // Trouble = a bunker within ~12 m of the line, a penalty area (sea, beach, OOB; gorse in Pro) or, on a short par 4, the green front.
  teeHazardYds(holeYds) {
    const s = this.shot; if (this.practice || !s || s.strokes !== 0 || this.hole.par < 4) return null;
    const { SURF } = deps; const dx = Math.sin(s.yaw), dz = -Math.cos(s.yaw);
    let best = holeYds < 330 ? holeYds - 45 : null;
    for (const b of this.hole.bunkers || []) {
      const c = b.center || b; const vx = c.x - s.ball.x, vz = c.z - s.ball.z; const along = (vx * dx + vz * dz) / YD; const side = Math.abs(vx * dz - vz * dx);
      if (along > 205 && along < 285 && side < 10 + (b.radius || 4)) best = Math.min(best ?? 1e9, along - (b.radius || 4) / YD);
    }
    const bad = new Set([SURF.WATER, SURF.BEACH, SURF.OOB, ...(this.mode === 'pro' ? [SURF.GORSE] : [])]);
    outer: for (let y = 205; y <= 285; y += 5) {
      for (const off of [-8, 0, 8]) { const d = y * YD; const x = s.ball.x + dx * d - dz * off, z = s.ball.z + dz * d + dx * off;
        if (bad.has(this.world.surfaceAt(x, z))) { best = Math.min(best ?? 1e9, y); break outer; } }
    }
    return best != null && best < 280 ? Math.round(best) : null;
  }

  setClub(i, silent = false) {
    const s = this.shot; if (!s || this.state !== 'aim' && !silent) return;
    s.clubIdx = Math.max(0, Math.min(this.bag.length - 1, i));
    const wasPutting = s.putting; s.putting = this.bag[s.clubIdx].id === 'PT';
    if (s.putting) { try { s.targetPower = safeCall('puttPowerFor', { world: this.world, start: s.ball, holePos: this.hole.pin, mode: this.mode }); } catch { s.targetPower = 0.3; } }
    this.hud.setClubs(this.bag, s.clubIdx, s.suggestedIdx, (c) => this.clubCarry(c));
    if (!silent) { try { deps.audio.play('ui_click'); } catch { /* */ } this.emit('club', this.bag[s.clubIdx].id); }
    if (!silent) { if (wasPutting !== s.putting) this.applyCamera(); else this.placeGolfer(); }
    this.refreshPreview(true);
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(ev, data) { this.listeners.forEach((fn) => { try { fn(ev, data); } catch (e) { console.warn('[session listener]', e); } }); }

  aimBy(dyaw) {
    if (this.state !== 'aim' || !this.shot) return;
    this.shot.yaw += dyaw; this.emit('aim', dyaw); this.applyCamera(); this.refreshPreview(); this.updateWind();
  }

  placeGolfer() {
    const s = this.shot; if (!s || !this.golfer) return;
    const pi = this.practice ? 0 : s.pi; this.golfer.setPlayer(pi);
    this.golfer.place(s.ball, s.yaw, !!this.app.settings.leftHanded, !!s.putting, { club: this.bag[s.clubIdx], heightAt: (x, z) => this.world.heightAt(x, z) });
  }

  applyCamera(snap = false) {
    const s = this.shot; if (!s) return;
    if (this.state === 'aim') this.placeGolfer();
    if (this.camMode === 'overhead') this.rig.overhead({ ball: s.ball, target: s.putting ? this.hole.pin : (this.preview?.landing || s.target), yaw: s.yaw }, snap);
    else this.rig.behind({ ball: s.ball, yaw: s.yaw, putting: s.putting, aimPoint: s.putting ? null : this.preview?.landing, leftHanded: !!this.app.settings.leftHanded }, snap);
  }
  toggleCamera() { if (this.state !== 'aim') return; this.camMode = this.camMode === 'behind' ? 'overhead' : 'behind'; this.applyCamera(); this.emit('camera', this.camMode); }

  // Live 2D screen-space clearance geometry for the swing gauge and automated overlap tests.
  getSwingClearance() {
    const stage = this.stage; const cam = this.app.engine?.camera; const s = this.shot;
    if (!stage || !cam) return null;
    const sr = stage.getBoundingClientRect();
    const W = sr.width || stage.clientWidth || innerWidth;
    const H = sr.height || stage.clientHeight || innerHeight;
    cam.updateMatrixWorld();
    const v = this._projV || (this._projV = new THREE.Vector3());
    const proj = (x, y, z) => {
      v.set(x, y, z).project(cam);
      if (v.z > 1 || v.z < -1) return null;
      return { x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H };
    };
    const relRect = (el, pad = 0) => {
      if (!el || el.classList.contains('hidden')) return null;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.05) return null;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return null;
      return { x0: r.left - sr.left - pad, y0: r.top - sr.top - pad, x1: r.right - sr.left + pad, y1: r.bottom - sr.top + pad };
    };
    const hudRoot = this.hud?.el;
    const topLeft = hudRoot ? relRect(hudRoot.querySelector('.hud-tl'), 4) : null;
    const topRight = hudRoot ? relRect(hudRoot.querySelector('.hud-tr'), 4) : null;
    const extraBox = hudRoot ? relRect(hudRoot.querySelector('.hud-extra'), 4) : null;
    const sideBox = hudRoot ? relRect(hudRoot.querySelector('.hud-side'), 4) : null;
    const caddieBox = hudRoot ? relRect(hudRoot.querySelector('.hud-caddie'), 4) : null;

    let golferBox = null; let ballBox = null; let ballPt = null; const targetPts = [];
    if (s?.ball) {
      const b = s.ball;
      const dx = Math.sin(s.yaw), dz = -Math.cos(s.yaw);
      const rx = Math.cos(s.yaw), rz = Math.sin(s.yaw);
      ballPt = proj(b.x, b.y + 0.03, b.z);
      // Ball + club-head area box
      let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
      for (const sx of [-0.22, 0.22]) for (const sz of [-0.22, 0.22]) for (const sy of [0, 0.26]) {
        const pt = proj(b.x + rx * sx + dx * sz, b.y + sy, b.z + rz * sx + dz * sz);
        if (pt) { bx0 = Math.min(bx0, pt.x); by0 = Math.min(by0, pt.y); bx1 = Math.max(bx1, pt.x); by1 = Math.max(by1, pt.y); }
      }
      if (bx0 < bx1) ballBox = { x0: bx0 - 10, y0: by0 - 10, x1: bx1 + 10, y1: by1 + 10 };
      else if (ballPt) ballBox = { x0: ballPt.x - 16, y0: ballPt.y - 16, x1: ballPt.x + 16, y1: ballPt.y + 16 };

      // Golfer bounding box including full backswing head/arms/club clearance
      if (this.golfer?.root?.visible) {
        const gp = this.golfer.root.position;
        const lh = !!this.app.settings.leftHanded;
        const latMin = lh ? -0.45 : -0.68;
        const latMax = lh ? 0.68 : 0.45;
        let gx0 = 1e9, gy0 = 1e9, gx1 = -1e9, gy1 = -1e9;
        for (const sl of [latMin, latMax]) for (const sf of [-0.46, 0.46]) for (const sy of [0, 1.0, 2.02]) {
          const pt = proj(gp.x + rx * sl + dx * sf, gp.y + sy, gp.z + rz * sl + dz * sf);
          if (pt) { gx0 = Math.min(gx0, pt.x); gy0 = Math.min(gy0, pt.y); gx1 = Math.max(gx1, pt.x); gy1 = Math.max(gy1, pt.y); }
        }
        if (gx0 < gx1) golferBox = { x0: gx0 - 8, y0: gy0 - 8, x1: gx1 + 8, y1: gy1 + 8 };
      }

      // Target aim line points (projected ground curve along aim direction to landing/pin)
      const aimEnd = s.putting ? this.hole?.pin : (this.preview?.landing || s.target);
      const totalD = aimEnd ? Math.max(4, flatDist(b, aimEnd)) : 80;
      const steps = 10;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const dist = s.putting ? totalD * u : totalD * (u * u);
        const px = b.x + dx * dist, pz = b.z + dz * dist;
        const py = (this.world ? this.world.heightAt(px, pz) : b.y) + (s.putting ? 0.04 : 0.25);
        const pt = proj(px, py, pz);
        if (pt && pt.x >= -40 && pt.x <= W + 40 && pt.y >= -40 && pt.y <= H + 40) targetPts.push(pt);
      }
    }
    return { W, H, topLeft, topRight, extraBox, sideBox, caddieBox, golferBox, ballBox, ballPt, targetPts };
  }

  refreshPreview(force = false) {
    const now = performance.now(); if (!force && now - (this.lastPreview || 0) < 90) { this.previewPending = true; return; }
    this.lastPreview = now; this.previewPending = false;
    const s = this.shot; if (!s || this.state !== 'aim') return;
    const club = this.bag[s.clubIdx];
    try {
      if (s.putting) {
        this.vis.hideAim();
        if (this.mode === 'relaxed') {
          const power = this.livePower ?? s.targetPower;
          const pts = safeCall('previewPutt', { world: this.world, start: s.ball, yaw: s.yaw, power, holePos: this.hole.pin, mode: this.mode });
          this.vis.puttLine(pts); this.vis.hideSlopes();
        } else { this.vis.hidePutt(); if (!this.slopesShown) { const g = this.hole.green; this.vis.slopeArrows(this.world, g.center, g.radius, s.ball, this.hole.pin); this.slopesShown = true; } }
      } else {
        this.vis.hidePutt(); this.vis.hideSlopes(); this.slopesShown = false;
        const p = safeCall('previewShotLanding', { world: this.world, start: s.ball, yaw: s.yaw, club, power: 1, lie: s.lie, wind: this.weather.wind, mode: this.mode, holePos: this.hole.pin });
        this.preview = p; this.vis.aimGuide(this.world, s.ball, p.landing, p.rest);
        if (this.camMode === 'behind') this.rig.setAimPoint?.(p.landing);
      }
    } catch (e) { console.warn('[preview]', e); }
  }

  // bunkers near the line of play (for the caddie)
  hazardsAhead(ball, yaw, distM) {
    const out = []; const dx = Math.sin(yaw), dz = -Math.cos(yaw);
    for (const b of this.hole?.bunkers || []) { const c = b.center || b; const vx = c.x - ball.x, vz = c.z - ball.z; const along = vx * dx + vz * dz; const side = Math.abs(vx * dz - vz * dx);
      if (along > 20 && along < distM + 30 && side < 25 + (b.radius || 5)) out.push({ type: 'bunker', distanceYds: Math.round(yds(along)) }); }
    return out.sort((a, b) => a.distanceYds - b.distanceYds).slice(0, 3);
  }

  greenRead() {
    const s = this.shot; const pin = this.hole.pin; const n = new THREE.Vector3();
    const mid = s.ball.clone().lerp(pin, 0.5); this.world.normalAt(mid.x, mid.z, n);
    const yaw = yawTo(s.ball, pin); const right = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
    const lateral = n.x * right.x + n.z * right.z; // + = ground falls to the right
    const amt = Math.min(1, Math.abs(lateral) / 0.03);
    return this.caddie.greenRead({ breakDir: amt < 0.12 ? 'straight' : lateral > 0 ? 'right' : 'left', breakAmount: amt, uphill: pin.y > s.ball.y + 0.05, distanceM: flatDist(s.ball, pin), ...this.where() });
  }

  updateHudForShot() {
    const s = this.shot; const { SURF } = deps;
    if (this.practice) this.updatePracticeHud();
    else {
      const r = this.round; const p = r.players[s.pi]; const { d } = vsPar(r, s.pi, this.parsAll());
      this.hud.setPlayer({ name: p.name, color: p.color, vsPar: d, stroke: cardOf(r, s.pi).strokes + 1 });
    }
    const onGreen = s.lie === SURF.GREEN;
    const dist = onGreen || s.putting ? `${Math.round(flatDist(s.ball, this.hole.pin) * 3.281)}` : `${s.distYds}`;
    this.hud.setInfo({ toPin: dist, playsLike: s.putting ? null : s.playsLikeYds, lie: s.lie, label: this.practice === 'range' ? 'To target' : 'To pin', unit: onGreen || s.putting ? 'ft' : 'yds' });
    this.updateWind();
  }
  updateWind() { const w = this.weather.wind; this.hud.setWind({ mph: w.speed * MPH, rel: w.dir - this.rig.yaw() }); }

  // ---------- the shot ----------
  swingBall({ power, accuracy }) {
    if (this.state !== 'aim') return;
    const s = this.shot; const club = this.bag[s.clubIdx]; const a = deps.audio;
    this.state = 'flight'; this.hud.setMode('flight'); this.hud.hint(''); this.hud.hideBubble(); this.livePower = null;
    this.vis.hideAim(); this.vis.hidePutt(); this.vis.hideSlopes(); this.slopesShown = false;
    const wind = { ...this.weather.wind }; const exp = this.world.windExposureAt?.(s.ball.x, s.ball.z); if (typeof exp === 'number') wind.speed *= exp;
    let result;
    const common = { world: this.world, start: s.ball.clone(), yaw: s.yaw, power, mode: this.mode, holePos: this.hole.pin };
    try {
      result = s.putting ? safeCall('simulatePutt', { ...common, holePos: this.hole.pin })
        : safeCall('simulateShot', { ...common, club, accuracy, lie: s.lie, wind });
    } catch (e) { console.error('[shot] simulation failed', e); this.state = 'aim'; this.hud.setMode('aim'); return; }
    if (!result?.frames?.length) { result = { frames: [{ t: 0, p: s.ball.clone() }], rest: s.ball.clone(), landing: s.ball.clone(), restSurface: s.lie, carryYds: 0, totalYds: 0, flightTime: 0, holed: false, events: [] }; }
    const id = club.id;
    const snd = id !== 'PT' && Math.abs(accuracy) > 0.65 ? 'mishit' : (deps.strikeSoundFor?.(club) || 'strike_iron');
    try { if (id !== 'PT') a.play('swing', { power }); } catch { /* */ }
    const impactT = this.golfer?.impactDelay?.(s.putting) ?? (s.putting ? 0.3 : 0.22);
    if (!s.putting && Math.abs(accuracy) < 0.06 && power > 0.55) { this.rig.punch?.(Math.min(1, power), impactT); this.pureStrike = true; } else this.pureStrike = false;
    this.flight = { result, t: -impactT, idx: 0, putting: s.putting, power, accuracy, club, evIdx: 0, trail: [], struck: false, trailOn: false, landed: false, lie: s.lie, yaw: s.yaw, strikeSnd: snd, impactSynced: false };
    this.golfer?.strike(power, (over) => {
      if (this.flight && !this.flight.struck) {
        this.flight.t = Math.max(0, over);
        this.flight.impactSynced = true;
      }
    }, { miss: accuracy });
    this.fx?.trailClear();
    this.vis.clearTracer();
    this.lastSwing = { power, accuracy, club: club.id };
    this.emit('swing', { power, accuracy, putting: s.putting, club: club.id });
  }

  updateFlight(dt) {
    const f = this.flight; const fr = f.result.frames;
    if (f.impactSynced) { f.impactSynced = false; } else { f.t += dt * this.timeScale; }
    // Never let floating-point drift launch the ball before the golfer's clubhead reaches impact
    if (!f.struck && this.golfer?.mode === 'down') f.t = Math.min(f.t, -1e-4);
    // Keep ball pinned at address until the exact frame the clubhead reaches impact (f.t >= 0)
    if (f.t < 0) {
      this.ballPos = (f.pos || (f.pos = new THREE.Vector3())).copy(fr[0].p);
      return;
    }
    while (f.idx < fr.length - 2 && fr[f.idx + 1].t <= f.t) f.idx++;
    const a = fr[f.idx], b = fr[Math.min(fr.length - 1, f.idx + 1)];
    const u = b.t > a.t ? Math.min(1, Math.max(0, (f.t - a.t) / (b.t - a.t))) : 1;
    const p = (f.pos || (f.pos = new THREE.Vector3())).copy(a.p).lerp(b.p, u); this.ballPos = p; // reused: no per-frame allocation
    if (!f.struck) {
      f.struck = true;
      try { deps.audio.play(f.strikeSnd, { power: f.power, club: f.club.id }); } catch { /* */ }
      this.strikeEffects(f, a.p);
      this.rig.follow({ result: f.result, yaw: f.yaw, putting: f.putting });
    }
    // fading ribbon behind the ball in flight (not on putts): a point every ~2 m plus the live head
    if (!f.putting && f.t >= 0) {
      const ft = f.result.flightTime || 0;
      if (f.t <= ft + 0.05) {
        if (!f.trailOn) { f.trailOn = true; f.lastTrail = (f.lastTrail || new THREE.Vector3()).copy(p); this.fx?.trailStart(p); }
        else if (f.lastTrail.distanceToSquared(p) > 4) { f.lastTrail.copy(p); this.fx?.trailPoint(p, f.t); }
        this.fx?.trailHead(p, f.t);
      } else if (f.trailOn) { f.trailOn = false; this.fx?.trailPoint(p, f.t); this.fx?.trailEnd(); }
    }
    // events -> sounds
    const evs = f.result.events || [];
    while (f.evIdx < evs.length && evs[f.evIdx].t <= f.t) {
      const e = evs[f.evIdx++]; const surf = this.world.surfaceAt(e.p.x, e.p.z);
      try {
        if (!f.putting && ((!f.landed && e.type === 'land') || (e.type === 'splash' && !f.splashed))) { f.landed = true; this.landEffects(f, e, surf); }
        if (e.type === 'land' && !f.putting) deps.audio.play(surf === 'green' ? 'land_green' : surf === 'bunker' || surf === 'beach' ? 'bunker' : surf === 'water' ? 'splash' : 'land_fairway');
        else if (e.type === 'splash') deps.audio.play('splash');
        else if (e.type === 'holed') deps.audio.play('cup');
        else if (e.type === 'flag' || e.type === 'flagstick') deps.audio.play('flag_hit');
      } catch { /* */ }
    }
    if (f.t >= fr[fr.length - 1].t + 0.35) this.finishShot();
  }

  // impact particles (art direction): the strike, from the lie...
  strikeEffects(f, at) {
    if (f.putting || !this.fx) return;
    const wood = f.club.kind === 'wood' || f.club.kind === 'hybrid'; const lie = f.lie; const dir = this._fxDir || (this._fxDir = new THREE.Vector3());
    dir.set(Math.sin(f.yaw), 0, -Math.cos(f.yaw));
    const p = this._fxAt || (this._fxAt = new THREE.Vector3()); p.copy(at); p.y = this.world.heightAt(at.x, at.z);
    if (lie === 'bunker') this.fx.impact('sand', p, { dir, strike: true, scale: 0.8 });
    else if (lie === 'fairway' || lie === 'rough' || lie === 'deep_rough' || lie === 'fringe' || (lie === 'tee' && !wood)) this.fx.impact('turf', p, { dir, strike: true, divot: !wood && lie !== 'tee' && lie !== 'fringe', scale: lie === 'tee' ? 0.6 : 0.8 });
  }
  // ...and the first landing, from the surface it lands on
  landEffects(f, e, surf) {
    if (!this.fx) return;
    const p = this._fxLand || (this._fxLand = new THREE.Vector3()); p.set(e.p.x, this.world.heightAt(e.p.x, e.p.z), e.p.z);
    if (e.type === 'splash' || surf === 'water') { f.splashed = true; p.y = Math.max(p.y, e.p.y ?? p.y); this.fx.impact('splash', p); }
    else if (surf === 'bunker' || surf === 'beach') this.fx.impact('sand', p);
    else if (surf === 'fairway' || surf === 'rough' || surf === 'deep_rough' || surf === 'fringe') this.fx.impact('turf', p, { scale: 0.7 });
    else if (surf === 'green' && (this.world.timeOfDay || this.timeOfDayName()) === 'morning') this.fx.impact('dew', p);
  }

  async finishShot() {
    const { SURF } = deps; const f = this.flight; const r = f.result; const s = this.shot;
    this.flight = null; this.state = 'result'; this.hud.setMode('result');
    if (this.practice) return this.finishPracticeShot(r, s, f);
    const round = this.round; const pi = s.pi; const player = round.players[pi]; const card = cardOf(round, pi); const hole = this.hole;
    card.strokes++; if (s.lie === SURF.GREEN) card.putts++;
    let rest = r.rest.clone(); let surf = r.holed ? SURF.GREEN : (r.restSurface || this.world.surfaceAt(rest.x, rest.z)); let penalty = null;
    // physics reports result.penalty ('water'|'beach'|'oob'|'lost'); fall back to the rest surface for other physics
    let pk = r.penalty !== undefined ? r.penalty : null;
    if (r.penalty === undefined && !r.holed) pk = surf === SURF.WATER ? 'water' : surf === SURF.BEACH ? 'beach' : surf === SURF.OOB ? 'oob' : surf === SURF.GORSE && this.mode === 'pro' ? 'lost' : this.world.isPenalty(surf) ? 'oob' : null;
    if (!r.holed && pk) {
      surf = pk === 'water' ? SURF.WATER : pk === 'beach' ? SURF.BEACH : pk === 'oob' ? SURF.OOB : SURF.GORSE;
      card.pen++; card.strokes++;
      if (surf === SURF.OOB && this.mode === 'pro') { rest = s.ball.clone(); penalty = { title: 'Out of bounds', sub: 'Stroke and distance: one penalty stroke, play again from where you were.' }; }
      else if (surf === SURF.OOB) { rest = this.walkBackToPlay(r.rest, s.ball); penalty = { title: 'Out of bounds', sub: 'One penalty stroke. Relaxed rules: drop back in play near where it went out.' }; }
      else {
        try { rest = this.world.dropPointFor(r.rest.clone(), s.ball.clone(), hole, { mode: this.mode, surface: surf }); } catch (e) { console.warn(e); rest = s.ball.clone(); }
        penalty = surf === SURF.WATER ? { title: 'In the sea', sub: 'One penalty stroke. Drop taken near where it went in.' }
          : surf === SURF.BEACH ? { title: 'On the beach', sub: 'One penalty stroke. Drop taken back on the course.' }
            : surf === SURF.GORSE ? { title: 'Lost in the gorse', sub: 'One penalty stroke. Drop taken beside the bushes.' }
              : { title: 'Out of bounds', sub: 'One penalty stroke. Drop taken back in play.' };
      }
      rest.y = this.world.heightAt(rest.x, rest.z); surf = this.world.surfaceAt(rest.x, rest.z);
    }
    if (card.strokes - card.pen === 1 && hole.par >= 4 && card.fir === null) card.fir = !penalty && surf === SURF.FAIRWAY;
    if (!card.gir && (r.holed || surf === SURF.GREEN) && card.strokes <= hole.par - 2) card.gir = true;
    if (s.strokes === 0 && hole.par >= 4 && f.club.id === 'DR' && !penalty) player.longestDrive = Math.max(player.longestDrive, r.totalYds || 0);
    player.ball = { pos: v3(rest), lie: surf };
    this.ballPos = rest; this.updateOtherBalls();
    // result read-out
    const toPin = flatDist(rest, hole.pin);
    if (f.putting) this.hud.result([['Putt', `${Math.round((r.totalYds || 0) * 3)} ft`], [r.holed ? 'Result' : 'Left', r.holed ? 'Holed!' : `${Math.round(toPin * 3.281)} ft`]]);
    else this.hud.result([['Carry', `${Math.round(r.carryYds || 0)} yds`], ['Total', `${Math.round(r.totalYds || 0)} yds`], [r.holed ? 'Result' : 'To pin', r.holed ? 'Holed!' : surf === SURF.GREEN ? `${Math.round(toPin * 3.281)} ft` : `${Math.round(yds(toPin))} yds`]]);
    let react = null;
    try { react = this.caddie.shotReaction({ result: r, club: f.club, lieAfter: penalty ? (pk === 'water' ? SURF.WATER : pk === 'beach' ? SURF.BEACH : pk === 'oob' ? SURF.OOB : SURF.GORSE) : surf, distanceToPinYds: Math.round(yds(toPin)), strokeNumber: card.strokes, par: hole.par, ...this.where(),
      puttNumber: s.lie === SURF.GREEN ? card.putts : undefined, playerName: player.name, startSurface: s.lie }); } catch (e) { console.warn(e); }
    if (penalty) this.hud.message(penalty.title, penalty.sub, 3400, 'penalty');
    let holedOut = false;
    if (r.holed) {
      card.done = true; holedOut = true; const d = card.strokes - hole.par;
      const name = card.strokes === 1 ? 'Hole in one!' : SCORE_NAMES[d] || `${fmtVsPar(d)}`;
      this.hud.message(name, `${player.name} · ${card.strokes} stroke${card.strokes > 1 ? 's' : ''}`, 3000, d < 0 ? 'great' : '');
      if (d < 0) setTimeout(() => { try { deps.audio.play('applause_soft'); } catch { /* */ } }, 350);
      try { react = this.caddie.holeOutReaction({ strokes: card.strokes, par: hole.par, playerName: player.name, recent: this.recentFor(pi), ...this.where() }); } catch { /* */ }
    } else if (card.strokes >= maxStrokes(round, hole.par)) {
      card.strokes = maxStrokes(round, hole.par); card.done = true; card.pickedUp = true; holedOut = true;
      this.hud.message('Picked up', `Maximum score for this hole: ${card.strokes}`, 3000);
    }
    let talk = 0; // how long Hamish talks about it (ms)
    if (this.firstRound) {
      const ev = penalty ? 'penalty' : r.holed ? (card.strokes - hole.par < 0 ? 'birdie' : card.putts >= 3 ? 'threePutt' : null)
        : card.putts >= 3 && surf === SURF.GREEN ? null
          : ({ [SURF.FAIRWAY]: 'fairway', [SURF.ROUGH]: 'rough', [SURF.DEEP_ROUGH]: 'deepRough', [SURF.DUNE]: 'deepRough', [SURF.BUNKER]: 'bunker', [SURF.GORSE]: 'gorse', [SURF.GREEN]: 'green' })[surf] || null;
      if (ev) talk = this.tip(ev, react?.text ? react : null); else if (react?.text) talk = this.hud.say(react.text, react.mood);
    } else if (react?.text) talk = this.hud.say(react.text, react.mood);
    this.save();
    const mood = pickReaction({ holed: r.holed, strokes: card.strokes, d: card.strokes - hole.par, penalty: !!penalty, pickedUp: card.pickedUp, putting: f.putting,
      feet: toPin * 3.281, wasFeet: flatDist(s.ball, hole.pin) * 3.281, onGreen: surf === SURF.GREEN });
    const extra = this.golferReacts(mood, r.holed ? 550 : penalty ? 900 : f.putting ? 600 : 1300, r.holed ? 0 : 700);
    // Let him finish before the next shot (a tap still skips). After holing out he has the hole-complete card to talk over as well.
    await this.pauseFor(Math.max((holedOut || penalty ? 3000 : 2300) + extra, Math.min(12000, talk + 300 - (holedOut ? 3000 : 0))));
    if (this.disposed) return;
    this.hud.hideResult();
    this.nextTurn();
  }

  // Cut to the golfer for a moment when the shot deserves it (or not, see pickReaction). Returns ms of extra pause.
  golferReacts(name, delay, extra = 0) {
    if (!name || !this.golfer || this.camMode === 'overhead') return 0;
    const s = this.shot; const pos = new THREE.Vector3(), look = new THREE.Vector3();
    clearTimeout(this.reactTimer);
    this.reactTimer = setTimeout(() => {
      if (this.disposed || this.shot !== s || (this.state !== 'result' && this.state !== 'holeDone')) return;
      const narrow = this.app.engine.camera.aspect < 0.85;
      if (!this.golfer.react(name)) return;
      this.golfer.portrait(pos, look, { dist: narrow ? 3.4 : 3.0, narrow, avoid: this.hole?.pin }); this.rig.portrait(pos, look); this.app.gameRoot.classList.add('reaction-cam');
    }, delay / Math.max(1, this.timeScale));
    return extra;
  }

  walkBackToPlay(from, to) {
    const { SURF } = deps; const L = flatDist(from, to); const bad = (x, z) => { const t = this.world.surfaceAt(x, z); return t === SURF.OOB || t === SURF.WATER || t === SURF.BEACH || t === SURF.GORSE; };
    for (let d = 0; d <= L; d += 1) { const k = d / Math.max(1, L); const x = from.x + (to.x - from.x) * k, z = from.z + (to.z - from.z) * k;
      if (!bad(x, z)) { const k2 = Math.min(1, (d + 2) / Math.max(1, L)); const x2 = from.x + (to.x - from.x) * k2, z2 = from.z + (to.z - from.z) * k2; return new THREE.Vector3(x2, this.world.heightAt(x2, z2), z2); } }
    return to.clone();
  }

  // waits ms (scaled by timeScale), tap skips
  pauseFor(ms) { return new Promise((res) => { const t = setTimeout(done, ms / Math.max(1, this.timeScale)); let fired = false; function done() { if (!fired) { fired = true; res(); } } this.advanceNow = () => { clearTimeout(t); this.advanceNow = null; done(); }; }); }

  async holeComplete() {
    const r = this.round; const hole = this.hole; this.state = 'holeDone'; this.hud.setMode('holeDone');
    const lines = r.players.map((p, i) => { const c = cardOf(r, i); return `${p.name} ${c.strokes}${c.pickedUp ? ' (picked up)' : ''}`; }).join(' · ');
    this.hud.message(`Hole ${hole.number} complete`, lines, 3200);
    r.cursor++; r.players.forEach((p) => { p.ball = null; });
    this.save();
    await this.pauseFor(3000);
    if (this.disposed) return;
    this.hud.hideMessage();
    if (r.cursor >= r.holes.length) return this.roundEnd();
    this.beginHole();
  }

  pickUp() {
    if (this.practice || !this.round || this.state !== 'aim') return;
    const r = this.round; const c = cardOf(r, r.current); const cap = maxStrokes(r, this.hole.par);
    c.strokes = Math.min(cap, Math.max(c.strokes + 1, this.hole.par + 2)); c.done = true; c.pickedUp = true;
    this.hud.message('Picked up', `${r.players[r.current].name} scores ${c.strokes} on this hole`, 2400);
    this.state = 'result'; this.save();
    this.pauseFor(1800).then(() => !this.disposed && this.nextTurn());
  }

  roundEnd() {
    const r = this.round; const course = this.app.course; this.state = 'roundEnd'; this.hud.setMode('roundEnd');
    clearInProgress();
    const summary = roundSummary(r, course);
    const before = r.players.map((p) => profileFor(p.name, r.courseId));
    if (r.players.some((p) => p.card.some((c) => c.done))) saveRound(summary);
    const played = r.holes.map((hi, k) => r.players.some((p) => p.card[k].done)); // an early finish only counts the holes played
    const parTot = r.holes.reduce((a, i, k) => a + (played[k] ? course.holes[i].par : 0), 0);
    const rows = r.players.map((p, i) => {
      const tot = p.card.reduce((a, c) => a + c.strokes, 0); const putts = p.card.reduce((a, c) => a + c.putts, 0);
      const firD = r.holes.filter((hi) => course.holes[hi].par > 3).length; const fir = p.card.filter((c) => c.fir).length; const gir = p.card.filter((c) => c.gir).length;
      const pen = p.card.reduce((a, c) => a + c.pen, 0);
      const b = before[i]; const n = r.holes.length; const prevBest = n === 18 ? b.best18 : n === 9 ? b.best9 : null;
      const pb = (n === 18 || n === 9) && (!prevBest || tot < prevBest.strokes);
      const ld = p.longestDrive > (b.longestDrive || 0) && p.longestDrive > 0;
      return { p, tot, putts, firD, fir, gir, pen, pb, ld };
    });
    const sumText = (() => { try { const x = rows[0]; return this.caddie.roundSummary({ totalStrokes: x.tot, par: parTot, stats: { putts: x.putts, fairways: x.fir, fairwaysPossible: x.firD, gir: x.gir, penalties: x.pen, holes: r.holes.length, playerName: x.p.name } }); } catch { return null; } })();
    const anyPb = rows.some((x) => x.pb || x.ld);
    if (r.players.some((p) => p.card.some((c) => c.done))) storage.set('firstRoundDone', true);
    // Hamish's personal-best lines (caddie.personalBest), falling back to plain text
    const pbLine = (x, i) => {
      const n = r.holes.length; const prev = n === 18 ? before[i].best18 : n === 9 ? before[i].best9 : null; const out = [];
      try { if (x.pb && prev) out.push(this.caddie.personalBest?.({ kind: 'round', value: x.tot, previous: prev.strokes, playerName: x.p.name })?.text); } catch { /* */ }
      try { if (x.ld && before[i].longestDrive) out.push(this.caddie.personalBest?.({ kind: 'drive', value: Math.round(x.p.longestDrive), previous: before[i].longestDrive, playerName: x.p.name })?.text); } catch { /* */ }
      return out.filter(Boolean).join(' ');
    };
    const content = h('div', { class: 'round-end' },
      h('div', { class: 'end-hero', html: headerScene('end') + `<span class="emblem-wrap">${emblem()}</span>` }),
      ...rows.map((x) => h('div', { class: 're-player' },
        h('div', { class: 're-top' }, h('span', { class: 'pdot', style: { background: x.p.color } }), h('b', { class: 're-name' }, x.p.name), h('span', { class: 're-score' }, `${x.tot}`), h('span', { class: `pscore ${x.tot - parTot < 0 ? 'under' : x.tot - parTot > 0 ? 'over' : ''}` }, fmtVsPar(x.tot - parTot))),
        h('div', { class: 're-stats' }, h('span', {}, `Putts ${x.putts}`), h('span', {}, `Fairways ${x.fir}/${x.firD}`), h('span', {}, `Greens ${x.gir}/${r.holes.length}`), h('span', {}, `Penalties ${x.pen}`), x.p.longestDrive ? h('span', {}, `Longest drive ${Math.round(x.p.longestDrive)} yds`) : null),
        x.pb || x.ld ? h('div', { class: 're-pb' }, h('b', {}, [x.pb ? 'New personal best!' : null, x.ld ? 'New longest drive!' : null].filter(Boolean).join(' ')), (() => { const t = pbLine(x, rows.indexOf(x)); return t ? h('span', { class: 're-pb-line' }, ` ${t}`) : null; })()) : null)),
      sumText ? h('div', { class: 're-caddie' }, h('div', { class: 'caddie-face small' }, h('img', { src: deps.getPortrait(sumText.mood), alt: 'Caddie' })), h('div', { class: 're-quote' }, sumText.text)) : null,
      h('div', { class: 're-btns' },
        h('button', { class: 'btn', type: 'button', onClick: () => this.showScorecard() }, icon('card'), h('span', {}, 'Scorecard')),
        h('button', { class: 'btn primary', type: 'button', 'data-test': 'to-menu', onClick: () => this.app.exitToMenu() }, h('span', {}, 'Main menu'))),
      h('div', { class: 'note' }, 'Round saved to your profile.'));
    this.endModal = modal(this.app.gameRoot, { title: 'Round complete', content, cls: 'end', onClose: () => this.app.exitToMenu() });
    if (anyPb) confetti(this.app.gameRoot);
    if (sumText) voice.say(sumText.text);
  }

  // ---------- practice ----------
  startPractice() {
    this.holeIdx = 0; this.world.setActiveHole(0); this.rangeTargetIdx = 2;
    if (this.practice === 'range') {
      this.practiceBall = this.teePos();
      this.disp = h('canvas', { class: 'disp-canvas', width: 150, height: 170 });
      this.hud.extra([h('div', { class: 'hud-panel disp' }, this.disp, h('button', { class: 'btn small', type: 'button', onClick: (e) => { e.stopPropagation(); this.cycleTarget(); } }, icon('target'), h('span', {}, 'Target')))]);
      this.drawDispersion();
    } else {
      this.practiceBall = this.teePos(); this.pinPutts = 0;
      this.hud.extra([h('button', { class: 'btn small hud-panel', type: 'button', onClick: (e) => { e.stopPropagation(); if (this.state === 'aim') this.nextPin(); } }, icon('next'), h('span', {}, 'Next pin'))]);
    }
    this.setPracticeHole();
    this.prepareShot();
  }
  rangeTarget() { const hl = this.hole; const t = hl.targets?.length ? hl.targets : [hl.pin]; const x = t[Math.min(this.rangeTargetIdx ?? 0, t.length - 1)]; return (x.isVector3 ? x : x.pin || x.center).clone(); }
  cycleTarget() { if (this.state !== 'aim') return; const n = this.hole.targets?.length || 1; this.rangeTargetIdx = ((this.rangeTargetIdx ?? 0) + 1) % n; this.setPracticeHole(); this.prepareShot(); }
  setPracticeHole() {
    const hl = this.hole;
    if (this.practice === 'range') { const d = Math.round(yds(flatDist(this.teePos(), this.rangeTarget()))); this.hud.setHole({ title: 'Driving range', sub: `Target flag · ${d} yds` }); }
    else this.hud.setHole({ title: 'Putting green', sub: `${hl.name || `Pin ${this.holeIdx + 1}`} · ${Math.round(flatDist(this.teePos(), hl.pin) * 3.281)} ft` });
  }
  nextPin() {
    this.holeIdx = (this.holeIdx + 1) % this.world.holes.length; this.world.setActiveHole(this.holeIdx);
    this.practiceBall = this.teePos(); this.pinPutts = 0; this.stats.pinsTried++; this.setPracticeHole(); this.prepareShot();
  }
  updatePracticeHud() {
    if (this.practice === 'range') this.hud.setPlayer({ name: 'Range', color: '#9be7a0', extra: `Balls hit ${this.stats.shots}` });
    else this.hud.setPlayer({ name: 'Putting', color: '#9be7a0', extra: `Holed ${this.stats.holed} · Putts ${this.stats.putts}` });
  }
  async finishPracticeShot(r, s, f) {
    this.stats.shots++; this.emit('shotDone', { result: r, putting: f.putting, accuracy: f.accuracy, power: f.power, club: f.club.id });
    if (this.practice === 'range') {
      const tgt = this.rangeTarget(); const yaw = yawTo(s.ball, tgt); const right = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
      const off = (r.rest.x - s.ball.x) * right.x + (r.rest.z - s.ball.z) * right.z;
      const fwd = (r.landing.x - s.ball.x) * Math.sin(yaw) - (r.landing.z - s.ball.z) * Math.cos(yaw);
      const offL = (r.landing.x - s.ball.x) * right.x + (r.landing.z - s.ball.z) * right.z;
      this.stats.disp.push({ x: yds(offL), y: yds(fwd), club: f.club.id }); if (this.stats.disp.length > 40) this.stats.disp.shift();
      this.drawDispersion();
      this.hud.result([['Club', f.club.short || f.club.id], ['Carry', `${Math.round(r.carryYds || 0)} yds`], ['Total', `${Math.round(r.totalYds || 0)} yds`], ['Line', `${Math.abs(Math.round(yds(off)))} ${off > 0.5 ? 'R' : off < -0.5 ? 'L' : ''}`]], 4000);
      await this.pauseFor(2600); if (this.disposed) return;
      this.practiceBall = this.teePos();
    } else {
      this.stats.putts++; this.pinPutts++;
      const left = flatDist(r.rest, this.hole.pin) * 3.281;
      this.hud.result([['Putt', `${Math.round((r.totalYds || 0) * 3)} ft`], [r.holed ? 'Result' : 'Left', r.holed ? 'Holed!' : `${Math.round(left)} ft`]]);
      if (r.holed) { this.stats.holed++; this.hud.message('In the hole!', '', 1600, 'great'); }
      const extra = r.holed && flatDist(s.ball, this.hole.pin) * 3.281 > 12 ? this.golferReacts('joy', 500, 900) : 0;
      await this.pauseFor(1800 + extra); if (this.disposed) return;
      if (r.holed || this.pinPutts >= 3) { this.nextPin(); return; }
      this.practiceBall = r.rest.clone();
    }
    this.hud.hideResult(); this.prepareShot();
  }
  drawDispersion() {
    const c = this.disp; if (!c) return; const ctx = c.getContext('2d'); const W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H); const maxY = 280; const sy = (y) => H - 10 - (y / maxY) * (H - 20); const sx = (x) => W / 2 + (x / 60) * (W / 2);
    ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.font = '11px system-ui'; ctx.lineWidth = 1;
    for (let y = 50; y <= 250; y += 50) { ctx.beginPath(); ctx.moveTo(14, sy(y)); ctx.lineTo(W - 4, sy(y)); ctx.stroke(); ctx.fillText(String(y), 0, sy(y) + 4); }
    ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.moveTo(W / 2, H - 10); ctx.lineTo(W / 2, 4); ctx.stroke();
    const tgt = this.rangeTarget(); const ty = yds(flatDist(this.teePos(), tgt)); ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(sx(0), sy(ty), 4, 0, 7); ctx.fill();
    this.stats.disp.forEach((d, i) => { ctx.fillStyle = i === this.stats.disp.length - 1 ? '#ffffff' : 'rgba(155,231,160,.85)'; ctx.beginPath(); ctx.arc(sx(Math.max(-60, Math.min(60, d.x))), sy(Math.min(maxY, d.y)), i === this.stats.disp.length - 1 ? 4.5 : 3, 0, 7); ctx.fill(); });
  }

  // ---------- modals ----------
  pause() {
    if (this.paused || this.state === 'roundEnd' || this.state === 'loading') return;
    this.paused = true; this.swing.reset();
    const close = () => { this.paused = false; };
    const btn = (label, fn, cls = '') => h('button', { class: `btn ${cls}`, type: 'button', onClick: fn }, h('span', {}, label));
    let m;
    voice.hush();
    const content = h('div', { class: 'pause-menu' },
      h('p', { class: 'pause-line' }, PAUSE_LINES[Math.floor(Math.random() * PAUSE_LINES.length)]),
      btn('Resume', () => m.close(), 'primary'),
      !this.practice ? btn('Scorecard', () => { m.close(); this.showScorecard(); }) : null,
      !this.practice && this.state === 'aim' ? btn('Pick up ball (this hole)', () => { m.close(); this.pickUp(); }) : null,
      btn('Settings', () => { m.close(); this.paused = true; const panel = settingsPanel(this.app.settings, (s, k) => this.app.onSettingsChange(s, k), () => { panel.remove(); this.paused = false; }, true); this.app.gameRoot.append(panel); }),
      btn(this.practice ? 'Leave practice' : 'Save & quit to menu', () => { m.close(); this.app.exitToMenu(); }),
      !this.practice ? btn('Abandon round', () => { if (confirm('Abandon this round? It will not be saved.')) { m.close(); clearInProgress(); this.abandoned = true; this.app.exitToMenu(); } }, 'danger') : null);
    m = modal(this.app.gameRoot, { title: 'Paused', content, onClose: close, cls: 'pause' });
  }
  showScorecard() {
    if (this.app.gameRoot.querySelector('.card-modal')) return;
    this.emit('scorecard');
    if (this.practice) { this.hud.message('Scorecard', 'Your card fills in as you play a round.', 2200); return; } let m; let player = -1; const wasPaused = this.paused; this.paused = true;
    const render = () => renderScorecard(this.round, this.app.course, { player, onPlayer: (i) => { player = i; m.setContent(render()); } });
    m = modal(this.app.gameRoot, { title: 'Scorecard', content: render(), cls: 'card-modal', onClose: () => { this.paused = wasPaused; } });
  }
  showMap() {
    if (this.app.gameRoot.querySelector('.map-modal')) return; // already open
    this.emit('map');
    const wasPaused = this.paused; this.paused = true;
    const { w, h: hh } = this.app.engine.size(); const W = Math.min(w - 32, 520), H = Math.min(hh - 140, 760);
    const cv = h('canvas', { class: 'map-canvas', width: Math.round(W), height: Math.round(H) });
    const ctx = cv.getContext('2d'); const s = this.shot;
    const players = this.round ? this.round.players.map((p, i) => ({ name: p.name, color: p.color, pos: this.ballOf(i) })) : [];
    try {
      if (this.world.miniMap?.drawHole) this.world.miniMap.drawHole(ctx, this.holeIdx, cv.width, cv.height, { ball: s?.ball, pin: this.hole.pin, aim: this.preview?.landing || s?.target, players });
      else { ctx.fillStyle = '#2f5a3a'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.fillStyle = '#fff'; ctx.fillText('Map not available', 20, 30); }
    } catch (e) { console.warn('[map]', e); }
    const info = s ? h('div', { class: 'map-info' }, `${Math.round(yds(flatDist(s.ball, this.hole.pin)))} yds to the pin · ${LIE_NAMES[s.lie] || s.lie}`) : null;
    const mm = this.world.miniMap; const canAim = s && this.state === 'aim' && typeof mm?.unproject === 'function';
    const m = modal(this.app.gameRoot, { title: this.practice ? 'Overview' : `Hole ${this.hole.number} · ${this.hole.name}`, content: h('div', { class: 'map-wrap' }, cv, info, canAim ? h('div', { class: 'note' }, 'Tap the map to aim there.') : null), cls: 'map-modal', onClose: () => { this.paused = wasPaused; } });
    if (canAim) cv.addEventListener('pointerdown', (e) => {
      const rect = cv.getBoundingClientRect(); const px = (e.clientX - rect.left) * (cv.width / rect.width), py = (e.clientY - rect.top) * (cv.height / rect.height);
      try { const p = mm.unproject(this.holeIdx, cv.width, cv.height, px, py); if (p) { s.yaw = yawTo(s.ball, p); m.close(); this.applyCamera(); this.refreshPreview(true); this.updateWind(); } } catch (err) { console.warn(err); }
    });
  }

  // ---------- per-frame ----------
  updateOtherBalls() {
    if (!this.round) return;
    this.round.players.forEach((p, i) => {
      const m = this.otherBalls[i]; if (!m) return;
      const active = this.shot?.pi === i && (this.state === 'aim' || this.state === 'flight');
      const done = cardOf(this.round, i)?.done;
      m.visible = !active && !done && this.round.cursor < this.round.holes.length;
      if (m.visible) { const b = this.ballOf(i); m.position.set(b.x, this.world.heightAt(b.x, b.z) + 0.03, b.z); }
    });
  }
  update(dt) {
    if (!this.world) return;
    this.weather.update(dt);
    const wind = this.weather.wind;
    const cam = this.app.engine.camera;
    const simDt = this.state === 'flight' && !this.paused ? dt * this.timeScale : dt;
    // Advance golfer before flight so the clubhead impact moment launches the ball on the exact same frame
    if (!this.paused) this.golfer?.update(simDt, cam);
    if (this.state === 'flight' && this.flight && !this.paused) this.updateFlight(dt);
    else if (this.shot && this.state !== 'flight') this.ballPos = this.ballPos && this.state === 'result' ? this.ballPos : this.shot.ball;
    const bp = this.ballPos || this.teePos?.();
    if (this.previewPending) this.refreshPreview();
    if (this.state === 'flyover' || this.state === 'pass') this.rig.update(dt, bp);
    else this.rig.update(dt, bp);
    if (bp) this.vis.setBall(bp, this.world);
    this.fx?.update(dt * (this.state === 'flight' ? this.timeScale : 1));
    this.otherBalls.forEach((m) => { if (m?.visible) m.scale.setScalar(Math.max(1, cam.position.distanceTo(m.position) * 0.004 / 0.0214)); });
    try { this.world.update?.(dt, wind, cam); } catch (e) { if (!this.warnedUpdate) { this.warnedUpdate = true; console.warn('[world.update]', e); } }
    this.env.update(dt, bp, wind);
    if ((this.frame = (this.frame || 0) + 1) % 15 === 0 && this.hud) this.updateWind();
    this.swing.draw();
  }

  // ---------- persistence ----------
  save() {
    if (this.practice || !this.round || this.abandoned) return;
    saveInProgress({ v: 1, cfg: this.cfg, round: this.round, weather: this.weather.toJSON(), savedAt: Date.now() });
  }

  // ---------- debug / test hooks ----------
  debugState() {
    const s = this.shot; const r = this.round;
    return { state: this.state, paused: this.paused, practice: this.practice, mode: this.mode, hole: this.hole?.number, cursor: r?.cursor, holes: r?.holes.length,
      current: r?.current, player: r?.players[r.current]?.name, strokes: r ? cardOf(r, r.current)?.strokes : undefined,
      club: s ? this.bag[s.clubIdx]?.id : null, putting: !!s?.putting, lie: s?.lie, distYds: s?.distYds,
      scores: r?.players.map((p) => p.card.map((c) => (c.done ? c.strokes : null))), lastSwing: this.lastSwing };
  }
  autoShot({ power, accuracy = 0, aimAtPin = true } = {}) {
    if (this.state !== 'aim' || this.paused) return false;
    const s = this.shot;
    if (aimAtPin) { s.yaw = yawTo(s.ball, s.putting || this.practice === 'range' ? s.target : this.hole.pin); }
    if (power === undefined) {
      if (s.putting) power = s.targetPower ?? 0.3;
      else power = this.powerForDistance(flatDist(s.ball, s.putting || this.practice === 'range' ? s.target : this.hole.pin));
    }
    this.swingBall({ power, accuracy });
    return true;
  }

  // binary search the swing power whose (error-free) preview carries the given distance
  powerForDistance(distM) {
    const s = this.shot; const club = this.bag[s.clubIdx]; let lo = 0.05, hi = 1;
    for (let i = 0; i < 10; i++) {
      const mid = (lo + hi) / 2; let d = 0;
      try { const p = safeCall('previewShotLanding', { world: this.world, start: s.ball, yaw: s.yaw, club, power: mid, lie: s.lie, wind: this.weather.wind, mode: this.mode, holePos: this.hole.pin }); d = flatDist(s.ball, p.landing); } catch { return 0.8; }
      if (d < distM * 0.97) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  dispose() {
    this.disposed = true; removeEventListener('keydown', this.keyHandler);
    this.advanceNow?.(); this.rig?.skipFlyover();
    try { this.world?.dispose?.(); } catch (e) { console.warn(e); }
    this.golfer?.dispose(); this.vis?.dispose(); this.fx?.dispose(); this.env?.dispose(); this.hud?.dispose(); this.endModal?.node.remove(); this.holeCardEl?.remove(); clearTimeout(this.introTimer); clearTimeout(this.reactTimer); this.app.gameRoot.classList.remove('reaction-cam');
    this.otherBalls.forEach((m) => m && this.scene.remove(m));
    this.swing?.dispose(); this.stage?.remove(); this.swingCanvas?.remove();
    this.app.gameRoot.querySelectorAll('.modal, .pass, .modal-screen').forEach((n) => n.remove());
    this.scene?.traverse((o) => { o.geometry?.dispose?.(); });
  }
}
