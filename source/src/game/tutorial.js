// "Lesson with Hamish": a guided session on the practice range, then the putting green.
// Steps come from the caddie's TUTORIAL_STEPS ({ id, text, mood, action, hint }). Each step highlights a control
// (pulse ring), waits for the action (tap / aim / club / swing / putt / map / camera / scorecard), praises and moves on.
// Skip is always available; completion is remembered in storage ('tutorialDone').
import { h } from '../ui/dom.js';
import { deps } from './deps.js';
import { storage } from './storage.js';

const HINT_SEL = {
  aim: ['.hud-bottom .aim-btn'], clubs: ['.club-current'], wind: ['.hud-wind'], lie: ['.hud-info'],
  map: ['.b-map'], camera: ['.b-cam'], scorecard: ['.b-card'], swing: ['@stage'], puttLine: ['@stage'],
};
const PRAISE = {
  aim: ['Grand, that\'s the idea.', 'Lovely. Ye can aim anywhere ye like.'],
  club: ['Good. Ye can always go back to my pick.', 'That\'s it. Different club, different distance.'],
  map: ['There\'s the whole hole. Close it when ye\'re ready.'],
  camera: ['A different view. Tap it again to come back.'],
  scorecard: ['That\'s where your score lives.'],
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export const tutorialDone = () => !!storage.get('tutorialDone', false);

export async function runTutorial(app, { playerName = 'Colin', onFinish } = {}) {
  const steps = (deps.TUTORIAL_STEPS && deps.TUTORIAL_STEPS.length ? deps.TUTORIAL_STEPS : []).slice();
  if (!steps.length) { onFinish?.('none'); return; }
  let finished = false; let cancelWait = null;
  const base = { courseId: 'gullane-1', difficulty: 'relaxed', teeSet: 'yellow', weather: 'sunny', players: 1, names: [playerName], tutorial: true };

  // ---- overlay ----
  const face = h('img', { class: 'tut-face', alt: 'Hamish' });
  const text = h('div', { class: 'tut-text' });
  const doHint = h('div', { class: 'tut-do' });
  const count = h('div', { class: 'tut-count' });
  const next = h('button', { class: 'btn primary small tut-next', type: 'button', 'data-test': 'tut-next' }, h('span', {}, 'Next'));
  const skipStep = h('button', { class: 'tut-link hidden', type: 'button' }, 'Skip this step');
  const skipAll = h('button', { class: 'tut-link', type: 'button', 'data-test': 'tut-skip' }, 'Skip lesson');
  const card = h('div', { class: 'tut-card', onPointerdown: (e) => e.stopPropagation() }, face, h('div', { class: 'tut-body' }, count, text, doHint, h('div', { class: 'tut-btns' }, skipAll, skipStep, next)));
  const rings = h('div', { class: 'tut-rings', 'aria-hidden': 'true' });
  const layer = h('div', { class: 'tut-layer', 'data-test': 'tutorial' }, rings, card);
  let ringSel = [];
  const place = () => {
    const kids = [];
    for (const sel of ringSel) {
      if (sel === '@stage') { kids.push(h('div', { class: 'tut-ring stage' }, h('div', { class: 'tut-finger' }))); continue; }
      document.querySelectorAll(sel).forEach((el) => { const r = el.getBoundingClientRect(); if (!r.width) return;
        kids.push(h('div', { class: 'tut-ring', style: { left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px` } })); });
    }
    rings.replaceChildren(...kids);
    // never cover the control being taught: move the card to its alternate spot when it overlaps a ring
    card.classList.remove('alt');
    const cr = card.getBoundingClientRect();
    const hit = kids.some((k) => { if (k.classList.contains('stage')) return false; const r = k.getBoundingClientRect(); return r.left < cr.right && r.right > cr.left && r.top < cr.bottom && r.bottom > cr.top; });
    if (hit) card.classList.add('alt');
  };
  const ticker = setInterval(() => { if (ringSel.length) place(); }, 400);
  const mount = () => { if (!layer.isConnected) app.gameRoot.append(layer); };

  const say = (msg, mood = 'neutral') => { text.textContent = msg; try { face.src = deps.getPortrait(mood); } catch { /* */ } };
  const end = (how) => {
    if (finished) return; finished = true; clearInterval(ticker); cancelWait?.(); layer.remove(); app.tutorialAbort = null; storage.set('tutorialDone', true);
    onFinish?.(how);
  };
  skipAll.addEventListener('click', (e) => { e.stopPropagation(); end('skipped'); });
  app.tutorialAbort = () => end('aborted');

  // waits for a session event (or Next / Skip step); resolves with the event data, or null when skipped
  const waitFor = (session, pred, { allowNext = false } = {}) => new Promise((resolve) => {
    let off = null; let t = null;
    const done = (v) => { off?.(); clearTimeout(t); next.onclick = null; skipStep.onclick = null; skipStep.classList.add('hidden'); cancelWait = null; resolve(v); };
    cancelWait = () => done(null);
    if (pred) off = session.on((ev, data) => { const v = pred(ev, data); if (v) done(v === true ? data ?? true : v); });
    next.classList.toggle('hidden', !allowNext);
    next.onclick = (e) => { e.stopPropagation(); done(true); };
    if (!allowNext) { t = setTimeout(() => skipStep.classList.remove('hidden'), 9000); skipStep.onclick = (e) => { e.stopPropagation(); done(null); }; }
  });
  const ready = async () => { // wait until the session is aiming (between shots, after loading)
    for (let i = 0; i < 600 && !finished; i++) { const s = app.session; if (s && s.state === 'aim' && s.shot) return s; await wait(100); }
    return app.session;
  };
  const startMode = async (mode) => { await app.startRound({ ...base, mode }); mount(); return ready(); };

  let session = await startMode('range');
  for (let i = 0; i < steps.length && !finished; i++) {
    const st = steps[i];
    if ((st.action === 'putt' || st.id === 'putting') && session?.practice !== 'putting') { say('Right, over to the putting green.', 'happy'); session = await startMode('putting'); if (finished) return; }
    count.textContent = `Lesson ${i + 1} / ${steps.length}`;
    say(st.text, st.mood || 'neutral');
    ringSel = HINT_SEL[st.hint] || []; place();
    const a = st.action || 'tap'; layer.dataset.step = st.id; layer.dataset.action = a;
    doHint.textContent = { aim: 'Your turn: drag sideways, or use the arrows.', club: 'Your turn: pick another club.', swing: 'Your turn: pull down, then flick straight up.',
      putt: 'Your turn: pull back gently, then flick.', map: 'Your turn: open the map.', camera: 'Your turn: tap the camera button.', scorecard: 'Your turn: tap the scorecard.' }[a] || '';
    if (a === 'tap') { if (i === steps.length - 1) break; await waitFor(session, null, { allowNext: true }); continue; }
    if (a === 'swing' || a === 'putt') {
      let tries = 0;
      for (;;) {
        const r = await waitFor(session, (ev, d) => ev === 'shotDone' && (a === 'putt' ? d.putting : !d.putting) && d);
        if (finished) return; if (!r) break; tries++;
        ringSel = []; place();
        if (a === 'swing') {
          const straight = Math.abs(r.accuracy || 0) < 0.3;
          if (straight || tries >= 3) { say(straight ? pick(['Straight as a die! Bonnie strike.', 'Lovely! Right where ye aimed.']) : 'That\'ll do. It comes wi\' practice.', straight ? 'delighted' : 'happy'); doHint.textContent = ''; await wait(1800); break; }
          say(Math.sign(r.accuracy) > 0 ? 'A wee bit right. Keep the flick dead straight up and try another.' : 'A touch left there. Straight up wi\' the flick, have another go.', 'thinking');
        } else {
          const holed = r.result?.holed; say(holed ? 'In the hole! Ye\'re a natural.' : 'Good roll. Pace is everything on these greens.', holed ? 'delighted' : 'happy'); doHint.textContent = ''; await wait(1800); break;
        }
      }
      continue;
    }
    const evName = a === 'club' ? 'club' : a;
    const got = await waitFor(session, (ev) => ev === evName);
    if (finished) return;
    ringSel = []; place(); doHint.textContent = '';
    if (got && PRAISE[a]) { say(pick(PRAISE[a]), 'happy'); await wait(1500); }
    if (a === 'map') document.querySelectorAll('.map-modal .modal-head .hud-btn').forEach((b) => b.click());
  }
  if (finished) return;
  // send-off: offer a round
  ringSel = []; place(); doHint.textContent = ''; next.classList.add('hidden'); layer.dataset.step = 'end'; layer.dataset.action = 'end';
  const play = h('button', { class: 'btn primary small', type: 'button', 'data-test': 'tut-play' }, h('span', {}, 'Play a round'));
  const menu = h('button', { class: 'tut-link', type: 'button' }, 'Main menu');
  card.querySelector('.tut-btns').replaceChildren(menu, play);
  await new Promise((res) => { play.onclick = (e) => { e.stopPropagation(); res(); end('play'); }; menu.onclick = (e) => { e.stopPropagation(); res(); end('menu'); }; });
}
