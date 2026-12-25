import * as THREE from 'three';
import { deps } from './deps.js';
// Debug hooks for tests and tinkering: window.__golf, and ?dev=1 for an FPS counter.
export function installDebug(app, depSources) {
  const params = new URLSearchParams(location.search);
  const dbg = { tick() {} };
  // Frame rate, graphics quality and sharpness: ?dev=1, or "Show speed" in the settings (handy for reports from a real phone)
  const dev = params.get('dev') === '1'; let el = null, frames = 0, t0 = performance.now();
  dbg.tick = (now) => {
    if (!dev && !app.settings.showFps) { if (el) { el.remove(); el = null; } return; }
    if (!el) { el = document.createElement('div'); el.className = 'fps'; document.body.append(el); frames = 0; t0 = now; }
    frames++; if (now - t0 < 500) return;
    const e = app.engine; el.textContent = `${Math.round((frames * 1000) / (now - t0))} fps${e ? ` · ${e.quality} · ${e.renderer.getPixelRatio().toFixed(2)}x` : ''}`; frames = 0; t0 = now;
  };
  app.debug = dbg;
  window.__golf = {
    app, deps: depSources, api: deps, three: THREE, get summary() { return app.depSummary; },
    get state() { return app.session ? app.session.debugState() : { state: 'menu' }; },
    autoShot: (o) => app.session?.autoShot(o) ?? false,
    clearance: () => app.session?.getSwingClearance?.() ?? null,
    gaugeRect: () => app.session?.swing?.gaugeRect ?? null,
    ballPos: () => { const b = app.session?.shot?.ball || app.session?.ballPos; return b ? { x: b.x, y: b.y, z: b.z } : null; },
    setNoRender: (v) => { app.noRender = !!v; },
    setTimeScale: (n) => { if (app.session) app.session.timeScale = n; },
    skip() {
      const s = app.session; if (!s) return false;
      const pass = document.querySelector('.pass'); if (pass) { pass.click(); return 'pass'; }
      if (s.state === 'flyover') { s.rig.skipFlyover(); return 'flyover'; }
      if (s.advanceNow) { s.advanceNow(); return 'advance'; }
      return false;
    },
    jumpToHole(n) { const s = app.session; if (!s?.round) return false; const i = s.round.holes.indexOf(n - 1); if (i < 0) return false;
      s.advanceNow?.(); s.rig.skipFlyover(); s.round.cursor = i; s.round.players.forEach((p) => { p.ball = null; }); s.beginHole(); return true; },
    start: (cfg) => app.startRound({ courseId: 'gullane-1', mode: 'quick3', difficulty: 'relaxed', teeSet: 'yellow', weather: 'sunny', players: 1, names: ['Tester'], ...cfg }),
  };
}
