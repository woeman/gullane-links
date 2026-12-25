// Gullane Links: boot, menus and the app router. See src/game/README.md.
import './style.css';
import { loadDeps, deps, depSources } from './game/deps.js';
import { createEngine, device, resolveQuality } from './game/engine.js';
import { createPerfGovernor } from './game/perf-governor.js';
import { createScreens } from './ui/screens.js';
import { voice } from './caddie/voice.js';
import { Session } from './game/session.js';
import { storage, loadSettings, saveSettings, loadInProgress, clearInProgress, loadRounds } from './game/storage.js';
import { profileFor, playerNames } from './game/profile.js';
import { COURSES, getCourse } from './courses/index.js';
import { MODES } from './game/round.js';
import { installDebug } from './game/debug.js';
import { artUrl } from './ui/art-slots.js';
import { applyTheme } from './ui/themes.js';
import { runTutorial, tutorialDone } from './game/tutorial.js';

const root = document.getElementById('app');
const gameRoot = document.getElementById('game');
const screens = createScreens(root);
const settings = loadSettings();
applyTheme(settings.theme);

const app = {
  root, gameRoot, screens, settings, session: null, engine: null, course: COURSES[0],
  onSettingsChange(s, key) {
    saveSettings(s);
    if (key === 'theme') applyTheme(s.theme);
    if (key === 'sound') { try { deps.audio.setMuted(!s.sound); } catch { /* */ } }
    if (key === 'voice') voice.setEnabled(s.voice);
    if (key === 'leftHanded') {
      app.session?.hud?.setLeftHanded(s.leftHanded);
      app.session?.applyCamera?.();
    }
    if (key === 'swingStyle' && app.session) {
      app.session.swing?.reset();
      if (app.session.state === 'aim') app.session.hud?.hint(s.swingStyle === 'meter' ? 'Drag sideways to aim' : 'Pull down, flick up · drag sideways to aim');
    }
  },
  async startRound(cfg, snapshot = null) {
    app.course = getCourse(cfg.courseId);
    app.session?.dispose(); app.session = null;
    openEngine();
    const s = new Session(app, cfg, snapshot); app.session = s;
    root.classList.add('in-game');
    try { await s.start(); } catch (e) {
      console.error('[app] failed to start round', e);
      const sess = app.session; app.session = null; try { sess?.dispose(); } catch { /* */ }
      root.classList.remove('in-game');
      screens.error({ title: 'The course would not load', message: 'Something went wrong building the links. Try again, or head back to the clubhouse.', detail: String(e?.message || e),
        onRetry: () => app.startRound(cfg, snapshot), onMenu: () => showTitle() });
    }
  },
  // Lesson with Hamish: range, then putting green, then back to the menu (or straight into setup)
  startTutorial() {
    const name = storage.get('lastSetup', null)?.names?.[0] || DEFAULT_NAME;
    runTutorial(app, { playerName: name, onFinish: (how) => { if (how === 'aborted') return; const s = app.session; app.session = null; s?.dispose(); root.classList.remove('in-game'); if (how === 'play') showSetup(); else showTitle(); } });
  },
  exitToMenu() {
    app.tutorialAbort?.();
    const s = app.session; app.session = null;
    if (s) { if (s.state !== 'roundEnd' && !s.abandoned) s.save(); s.dispose(); }
    root.classList.remove('in-game');
    showTitle();
  },
};

function resumeLabel() {
  const snap = loadInProgress(); if (!snap?.round || !snap.cfg) return null;
  const r = snap.round; if (r.cursor >= r.holes.length) return null;
  const hole = getCourse(snap.cfg.courseId).holes[r.holes[r.cursor]];
  return `${MODES[snap.cfg.mode]?.label || ''} · Hole ${hole?.number ?? ''} · ${r.players.map((p) => p.name).join(', ')}`;
}

const DEFAULT_NAME = 'Colin'; // player 1 on first run (editable in setup)
let titleCaddie = null;
function titleGreeting() {
  const last = storage.get('lastSetup', null); const name = last?.names?.[0] || DEFAULT_NAME;
  const r = loadRounds()[0]; const p = r?.players?.find((x) => x.name === name);
  const lastRound = p && p.strokes.every(Boolean) ? { totalStrokes: p.strokes.reduce((a, b) => a + b, 0), par: r.par.reduce((a, b) => a + b, 0) } : undefined;
  try { titleCaddie = titleCaddie || deps.createCaddie?.({}); const g = titleCaddie?.greeting?.({ playerName: name, lastRound }); if (g?.text) return { ...g, portrait: deps.getPortrait(g.mood) }; } catch (e) { console.warn('[greeting]', e); }
  const hr = new Date().getHours(); const tod = hr < 12 ? 'Morning' : hr < 18 ? 'Afternoon' : 'Evening';
  return { text: `${tod}, ${name}! The links are looking grand. Fancy a round?`, mood: 'happy', portrait: deps.getPortrait?.('happy') };
}

let greeted = ''; // the title-screen greeting, spoken at the first tap (browsers allow no sound before that)
function showTitle() {
  const greeting = titleGreeting(); greeted = greeting.text;
  voice.setNames([storage.get('lastSetup', null)?.names?.[0] || DEFAULT_NAME]); voice.say(greeted);
  screens.title({
    greeting,
    resume: resumeLabel(),
    onPlay: () => showSetup(),
    onLesson: () => app.startTutorial(),
    offerLesson: !tutorialDone() && !storage.get('lessonOffered', false) && loadRounds().length === 0 ? () => storage.set('lessonOffered', true) : null,
    onResume: () => { const snap = loadInProgress(); if (snap) app.startRound(snap.cfg, snap); },
    onProfile: () => { const names = playerNames(); screens.profile(names, profileFor, showTitle); },
    onSettings: () => screens.settings(settings, app.onSettingsChange, showTitle),
  });
}

function showSetup() {
  const last = storage.get('lastSetup', null) || {};
  const defaults = { courseId: COURSES[0].id, mode: 'quick3', difficulty: 'relaxed', teeSet: 'yellow', weather: 'sunny', timeOfDay: 'afternoon', players: 1, names: [DEFAULT_NAME], ...last };
  if (last.difficulty && !last.teeSet) defaults.teeSet = last.difficulty === 'pro' ? 'white' : 'yellow';
  screens.setup({
    courses: COURSES, defaults,
    onBack: showTitle,
    onLesson: () => app.startTutorial(),
    onStart: (cfg) => {
      storage.set('lastSetup', { courseId: cfg.courseId, mode: cfg.mode, difficulty: cfg.difficulty, teeSet: cfg.teeSet, weather: cfg.weather, timeOfDay: cfg.timeOfDay, players: cfg.players, names: cfg.names });
      if (!MODES[cfg.mode].practice) clearInProgress();
      app.startRound(cfg);
    },
  });
}

// First user gesture: unlock audio (iOS needs it).
let audioReady = false;
const unlock = () => { if (audioReady) return; audioReady = true; try { deps.audio.init(); deps.audio.setMuted(!settings.sound); voice.setEnabled(settings.voice); voice.init(deps.audio); voice.say(greeted); } catch (e) { console.warn(e); } };
addEventListener('pointerdown', unlock, { capture: true }); addEventListener('touchend', unlock, { capture: true });

// Dynamic resolution: see perf-governor.js. The ratio reached is remembered per quality, so the next round starts there.
// If the lowest one is still slow, post-processing and shadows go, and 'auto' starts on low next time.
let governor = null; let noPost = false;
function dropEffects(e) {
  if (e.quality === 'low') return; // has none to drop
  noPost = true; e.renderer.shadowMap.enabled = false;
  e.scene?.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.needsUpdate = true; }); });
  storage.set('perfHint', 'low');
  console.info('[perf] still slow: post-processing and shadows off');
}
function openEngine() {
  const want = resolveQuality(settings.quality === 'auto' && storage.get('perfHint', null) === 'low' ? 'low' : settings.quality);
  if (app.engine && app.engine.quality !== want) { app.engine.dispose(); app.engine = null; } // the quality setting was changed
  if (!app.engine) {
    const key = `pixelRatio.${want}`;
    const e = createEngine(gameRoot, want, deps.configureRenderer, storage.get(key, 0)); app.engine = e; noPost = false;
    governor = createPerfGovernor({
      getRatio: () => e.renderer.getPixelRatio(), setRatio: e.setPixelRatio, ...e.pixelRatioLimits,
      onChange: (r) => { storage.set(key, r); console.info(`[perf] pixel ratio -> ${r.toFixed(2)}`); },
      onExhausted: () => dropEffects(e),
    });
  }
  // phones and tablets on low skip the blur behind the HUD panels: it is redrawn with every frame of the game
  root.classList.toggle('lite-hud', app.engine.quality === 'low');
  governor.reset();
}

// Render loop
const MIN_GAP = device.coarse ? 0.0095 : 0; // 120 Hz phones: draw every other refresh (60 fps) to save heat and battery
const PAUSED_GAP = 0.1;                     // behind the pause menu, map or scorecard ten frames a second is plenty
let last = performance.now(); let worldRenderFailed = false;
function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden) { last = now; return; } // nothing to draw in a hidden tab (most browsers stop rAF anyway)
  const rawDt = (now - last) / 1000;
  const s = app.session; const e = app.engine;
  if (rawDt < (s?.paused && !e?.needsFrame ? PAUSED_GAP : MIN_GAP)) return;
  const dt = Math.min(0.05, rawDt); last = now;
  if (s && e && e.scene && s.world && s.state !== 'loading') {
    s.update(dt);
    if (!s.paused && !app.noRender) governor.push(rawDt, !!s.swing?.busy);
    e.needsFrame = false;
    // the world owns post-processing (grade / vignette / bloom) and its own resize; fall back to a plain render
    if (app.noRender) { /* headless playtests */ } else if (s.world.render && !worldRenderFailed && !noPost) {
      try { s.world.render(e.renderer, e.scene, e.camera); } catch (err) { worldRenderFailed = true; console.warn('world.render failed, using plain render', err); e.renderer.render(e.scene, e.camera); }
    } else e.renderer.render(e.scene, e.camera);
  }
  app.debug?.tick(now);
}

async function boot() {
  const ld = screens.loading('Loading');
  ld.set(0.15);
  const summary = await loadDeps();
  app.depSummary = summary;
  ld.set(0.8);
  try { const map = {}; ['neutral', 'happy', 'delighted', 'thinking', 'wince', 'laughing'].forEach((m) => { const u = artUrl(`caddie-${m}`); if (u) map[m] = u; }); if (Object.keys(map).length) deps.setPortraitImages?.(map); } catch { /* */ }
  installDebug(app, depSources);
  ld.set(1);
  requestAnimationFrame(frame);
  setTimeout(showTitle, 250);
}
boot();
