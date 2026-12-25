// Full-screen menus and modals: loading, title, round setup, settings, profile, pause, pass-and-play, round end.
import { h, icon, segmented, toggle, fmtVsPar } from './dom.js';
import { MODES } from '../game/round.js';
import { COURSES } from '../courses/index.js';
import { WEATHER } from '../game/weather.js';
import { titleScene, loadingScene, headerScene, modeArt, weatherArt, timeOfDayArt, difficultyArt, teeMarker, emblem, attachParallax } from './art.js';
import { THEME_ORDER, THEMES, activeTheme, resolveTheme, themePreviewArt } from './themes.js';
import { deps } from '../game/deps.js';
import { LINKS_LORE } from '../caddie/lore.js';
import { getPortrait as stubPortrait } from '../game/stubs/portrait.js';

const portrait = (m) => { try { return (deps.getPortrait || stubPortrait)(m); } catch { return stubPortrait(m); } };
const MODE_SUB = { full18: 'The whole links', front9: 'Holes 1–9, out to the sea', back9: 'Holes 10–18, home', quick3: 'Holes 1–3, a wee taster', range: 'Hit balls, see the spread', putting: 'Roll a few putts' };
const tartan = () => h('div', { class: 'tartan', 'aria-hidden': 'true' });

const TIPS = [
  'Pull down to set your power, then flick straight up to swing.',
  'A straight flick is a straight shot. Drift sideways and the ball will too.',
  'Links golf: the ball runs on firm turf. Land it short and let it roll.',
  'Into the wind, take more club. Downwind, take less.',
  'On the green in Relaxed mode, the yellow line shows where your putt will roll.',
  'Hamish picks a club for you. Tap the club name to choose another.',
  'Drag sideways on the course, or use the arrow buttons, to change your aim.',
  'Pull past 100% for a wee bit extra, but accuracy suffers.',
  'Gullane Hill: the view from the 7th tee is one of the best in Scotland.',
  'Two-tap meter fan? Switch swing style in Settings.',
  'Pass the phone between players: furthest from the hole plays first.',
  ...LINKS_LORE,
];
export const ART = { loading: 'art/loading.png', title: 'art/title.png' };

export function createScreens(root) {
  const layer = h('div', { class: 'screens' }); root.append(layer);
  let current = null; let tipTimer = null;
  const show = (node) => { current?.remove(); current = node; if (node) layer.append(node); };
  const S = {
    clear() { show(null); clearInterval(tipTimer); },
    loading(title = 'Loading the links') {
      clearInterval(tipTimer);
      const bar = h('div', { class: 'load-fill' }); const tip = h('div', { class: 'load-tip' }, TIPS[Math.floor(Math.random() * TIPS.length)]);
      const label = h('div', { class: 'load-label' }, title);
      const node = h('div', { class: 'screen loading' }, h('div', { class: 'art-wrap', html: loadingScene() }),
        h('div', { class: 'load-box' }, h('div', { class: 'load-brand' }, h('span', { class: 'emblem-wrap small', html: emblem() }), h('div', { class: 'brand small' }, 'Gullane Links')), tartan(), label, h('div', { class: 'load-bar' }, bar),
          h('div', { class: 'load-caddie' }, h('img', { class: 'load-face', src: portrait('happy'), alt: 'Hamish' }), tip)));
      let k = 0; tipTimer = setInterval(() => { k++; tip.classList.add('fade'); setTimeout(() => { tip.textContent = TIPS[(Math.floor(Math.random() * 1000) + k) % TIPS.length]; tip.classList.remove('fade'); }, 300); }, 3800);
      show(node);
      return { set(f, text) { bar.style.width = `${Math.round(Math.min(1, Math.max(0, f)) * 100)}%`; if (text) label.textContent = text; } };
    },
    title({ resume, onPlay, onResume, onProfile, onSettings, greeting, onLesson, offerLesson }) {
      clearInterval(tipTimer);
      const node = h('div', { class: 'screen title' }, h('div', { class: 'art-wrap', html: titleScene(activeTheme().id) }),
        h('div', { class: 'title-wrap' },
          h('div', { class: 'title-head' },
            h('div', { class: 'emblem-wrap', html: emblem() }),
            h('h1', { class: 'brand' }, 'Gullane Links'), h('div', { class: 'tagline' }, 'East Lothian · Scotland'), tartan()),
          h('div', { class: 'title-actions' },
            h('div', { class: 'menu-col' },
              resume ? h('button', { class: 'btn primary', type: 'button', onClick: onResume }, icon('play'), h('span', {}, 'Resume round'), h('small', {}, resume)) : null,
              h('button', { class: `btn ${resume ? '' : 'primary'}`, type: 'button', onClick: onPlay, 'data-test': 'play' }, icon('flag'), h('span', {}, 'Play golf')),
              h('div', { class: 'row2' },
                h('button', { class: 'btn', type: 'button', onClick: onProfile }, icon('user'), h('span', {}, 'Profile')),
                h('button', { class: 'btn', type: 'button', onClick: onSettings }, icon('gear'), h('span', {}, 'Settings'))),
              onLesson ? h('button', { class: 'btn lesson', type: 'button', 'data-test': 'lesson', onClick: onLesson }, icon('flag'), h('span', {}, 'Lesson with Hamish')) : null),
            greeting?.text ? h('div', { class: 'title-greet', 'data-test': 'greeting' }, h('img', { class: 'tg-face', src: greeting.portrait || portrait(greeting.mood), alt: 'Hamish' }), h('div', { class: 'tg-bubble' }, greeting.text)) : null)));
      show(node); const detach = attachParallax(node);
      if (offerLesson && onLesson) { // very first launch: Hamish offers a lesson
        const box = h('div', { class: 'offer', 'data-test': 'lesson-offer' }, h('div', { class: 'offer-card' }, h('img', { class: 'tg-face', src: portrait('happy'), alt: 'Hamish' }),
          h('div', {}, h('b', {}, 'First time at Gullane?'), h('p', {}, "I'm Hamish, your caddie. A quick lesson on the range and the putting green takes about three minutes.")),
          h('div', { class: 'row2' }, h('button', { class: 'btn', type: 'button', onClick: () => { offerLesson(); box.remove(); } }, h('span', {}, 'Maybe later')),
            h('button', { class: 'btn primary', type: 'button', 'data-test': 'lesson-yes', onClick: () => { offerLesson(); box.remove(); onLesson(); } }, h('span', {}, 'Yes, show me')))));
        node.append(box);
      } const mo = new MutationObserver(() => { if (!node.isConnected) { detach(); mo.disconnect(); } }); mo.observe(layer, { childList: true });
    },
    setup({ courses, defaults, onStart, onBack, onLesson }) {
      const cfg = { ...defaults };
      const namesBox = h('div', { class: 'names' });
      const renderNames = () => {
        cfg.names = cfg.names.slice(0, cfg.players); while (cfg.names.length < cfg.players) cfg.names.push(`Player ${cfg.names.length + 1}`);
        namesBox.replaceChildren(...cfg.names.map((n, i) => h('input', { class: 'name-input', value: n, maxlength: 14, 'aria-label': `Player ${i + 1} name`, onInput: (e) => { cfg.names[i] = e.target.value; } })));
      };
      renderNames();
      const courseOf = () => courses.find((c) => c.id === cfg.courseId) || courses[0];
      const teeSets = () => courseOf().teeSets || ['white', 'yellow', 'red'];
      const fixTee = () => { const t = teeSets(); if (!t.includes(cfg.teeSet)) cfg.teeSet = cfg.difficulty === 'pro' ? (t.includes('white') ? 'white' : t[0]) : (t.includes('yellow') ? 'yellow' : t[Math.min(1, t.length - 1)]); };
      fixTee();
      const teeYds = (t) => { const c = courseOf(); const y = c.holes.reduce((a, h2) => a + (h2.yards?.[t] || 0), 0); return y ? `${y.toLocaleString()} yds` : ''; };
      const teeSeg = () => segmented(teeSets().map((t) => ({ value: t, label: t === 'championship' ? 'Champ' : t[0].toUpperCase() + t.slice(1), sub: teeYds(t), art: teeMarker(t) })), cfg.teeSet, (v) => { cfg.teeSet = v; }, 'tees');
      let teeBox = h('div', {}, teeSeg());
      const diffNote = h('div', { class: 'note' });
      const setDiffNote = () => { diffNote.textContent = cfg.difficulty === 'pro' ? 'Full wind, real green slopes, strict swing. Stroke and distance for OOB.' : 'Gentle wind, big sweet spot, putting line shown, max score par + 3.'; };
      setDiffNote();
      const practiceNote = h('div', { class: 'note' });
      const sec = (label, ...kids) => h('section', { class: 'set-sec' }, h('h3', {}, label), ...kids);
      const node = h('div', { class: 'screen setup illustrated' }, h('div', { class: 'art-wrap hero', html: headerScene('setup') }),
        h('div', { class: 'panel-head' }, h('button', { class: 'hud-btn', type: 'button', 'aria-label': 'Back', onClick: onBack }, icon('left')), h('h2', {}, 'New round')),
        h('div', { class: 'panel-scroll' }, h('div', { class: 'hero-space' }),
          onLesson ? h('button', { class: 'btn small lesson-link', type: 'button', 'data-test': 'setup-lesson', onClick: onLesson }, icon('flag'), h('span', {}, 'New to golf? Lesson with Hamish')) : null,
          sec('Course', segmented(courses.map((c) => ({ value: c.id, label: c.name, sub: `Par ${c.par} · ${c.holes.length} holes`, badge: c.isNew ?? c.id === 'gullane-2' ? 'New' : null })), cfg.courseId, (v) => { cfg.courseId = v; fixTee(); teeBox.replaceChildren(teeSeg()); }, 'courses')),
          sec('Mode', segmented(Object.entries(MODES).map(([k, m]) => ({ value: k, label: m.label, sub: MODE_SUB[k], art: modeArt(k) })), cfg.mode, (v) => { cfg.mode = v; practiceNote.textContent = MODES[v].practice ? 'Practice: no scoring, unlimited shots.' : ''; }, 'modes cards'), practiceNote),
          sec('Difficulty', segmented([{ value: 'relaxed', label: 'Relaxed', art: difficultyArt('relaxed', portrait('happy')) }, { value: 'pro', label: 'Pro', art: difficultyArt('pro') }], cfg.difficulty, (v) => {
            cfg.difficulty = v; if (!cfg.teeTouched) { cfg.teeSet = v === 'pro' ? 'white' : 'yellow'; fixTee(); teeBox.replaceChildren(teeSeg()); } setDiffNote(); }, 'cards diff'), diffNote),
          sec('Tees', teeBox),
          sec('Weather', segmented(Object.entries(WEATHER).map(([k, w]) => ({ value: k, label: w.label, sub: w.blurb, art: weatherArt(k) })), cfg.weather, (v) => { cfg.weather = v; }, 'weather cards')),
          sec('Time of day', segmented([{ value: 'morning', label: 'Morning', sub: 'Fresh, soft light' }, { value: 'afternoon', label: 'Afternoon', sub: 'Bright and clear' }, { value: 'evening', label: 'Golden evening', sub: 'Low sun over the Firth', badge: 'Best light', featured: true }]
            .map((o) => ({ ...o, art: timeOfDayArt(o.value) })), cfg.timeOfDay || 'afternoon', (v) => { cfg.timeOfDay = v; }, 'weather cards tod')),
          sec('Players', segmented([1, 2, 3, 4].map((n) => ({ value: n, label: String(n) })), cfg.players, (v) => { cfg.players = v; renderNames(); }), namesBox)),
        h('div', { class: 'panel-foot' }, h('button', { class: 'btn primary wide', type: 'button', 'data-test': 'start', onClick: () => onStart({ ...cfg, names: cfg.names.map((n, i) => n.trim() || `Player ${i + 1}`) }) }, icon('play'), h('span', {}, 'Tee off'))));
      teeBox.addEventListener('click', () => { cfg.teeTouched = true; });
      show(node);
    },
    error({ title, message, detail, onRetry, onMenu }) {
      clearInterval(tipTimer);
      show(h('div', { class: 'screen loading error-screen' }, h('div', { class: 'art-wrap', html: loadingScene() }),
        h('div', { class: 'load-box' }, h('div', { class: 'emblem-wrap', html: emblem() }), h('h2', { class: 'err-title' }, title), h('p', { class: 'err-msg' }, message),
          detail ? h('small', { class: 'err-detail' }, detail) : null,
          h('div', { class: 'row2' }, h('button', { class: 'btn primary', type: 'button', 'data-test': 'retry', onClick: onRetry }, h('span', {}, 'Try again')),
            h('button', { class: 'btn', type: 'button', onClick: onMenu }, h('span', {}, 'Main menu'))))));
    },
    settings(settings, onChange, onBack) { show(settingsPanel(settings, onChange, onBack)); },
    profile(names, profileFor, onBack, pick) { show(profilePanel(names, profileFor, onBack, pick)); },
  };
  return S;
}

export function settingsPanel(settings, onChange, onBack, inGame = false) {
  const set = (k) => (v) => { settings[k] = v; onChange(settings, k); };
  const themeOpts = THEME_ORDER.map((id) => ({ value: id, label: THEMES[id].label, sub: THEMES[id].sub, art: themePreviewArt(id) }));
  return h('div', { class: `screen setup illustrated${inGame ? ' modal-screen' : ''}` }, h('div', { class: 'art-wrap hero', html: headerScene('settings') }),
    h('div', { class: 'panel-head' }, h('button', { class: 'hud-btn', type: 'button', 'aria-label': 'Back', onClick: onBack }, icon('left')), h('h2', {}, 'Settings')),
    h('div', { class: 'panel-scroll' }, h('div', { class: 'hero-space' }),
      h('section', { class: 'set-sec' }, h('h3', {}, 'Theme'), segmented(themeOpts, resolveTheme(settings.theme), set('theme'), 'themes cards'),
        h('div', { class: 'note' }, 'Changes the look right away without interrupting your round.')),
      h('section', { class: 'set-sec' }, h('h3', {}, 'Swing style'), segmented([{ value: 'drag', label: 'Drag & flick', sub: 'Pull down, flick up' }, { value: 'meter', label: 'Two-tap meter', sub: 'Tap, tap, tap' }], settings.swingStyle, set('swingStyle'))),
      h('section', { class: 'set-sec' }, h('h3', {}, 'Graphics quality'), segmented(['auto', 'low', 'medium', 'high'].map((q) => ({ value: q, label: q[0].toUpperCase() + q.slice(1) })), settings.quality, set('quality')), h('div', { class: 'toggles set-gap' }, toggle('Show speed', !!settings.showFps, set('showFps'))),
        h('div', { class: 'note' }, 'Quality changes apply from the next round.')),
      h('section', { class: 'set-sec toggles' }, toggle('Sound', settings.sound, set('sound')), toggle('Hamish speaks', settings.voice, set('voice')), toggle('Hole flyover', settings.flyover, set('flyover')), toggle('Left-handed layout', settings.leftHanded, set('leftHanded'))),
      h('div', { class: 'note' }, 'Course outlines © OpenStreetMap contributors, via Overture Maps (ODbL). Ground heights: Scottish Government lidar, Crown copyright Scottish Government, SEPA and Scottish Water (2012), Open Government Licence v3.'),
      h('div', { class: 'note' }, 'Hamish has a made-up, computer-generated voice. It is a blend built from the CSTR VCTK Corpus (University of Edinburgh, CC BY 4.0) and spoken with Qwen3-TTS.')));
}

function profilePanel(names, profileFor, onBack, pick) {
  let name = pick || names[0]; let courseId = COURSES[0].id;
  const body = h('div', { class: 'panel-scroll' });
  const space = () => h('div', { class: 'hero-space' });
  const render = () => {
    if (!name) { body.replaceChildren(space(), h('div', { class: 'empty-note set-sec' }, 'No rounds yet. Play a 9 or 18 hole round and your stats and handicap appear here.')); return; }
    const p = profileFor(name, courseId); const hc = p.handicap; const course = COURSES.find((c) => c.id === courseId) || COURSES[0];
    const stat = (k, v) => h('div', { class: 'stat' }, h('small', {}, k), h('b', {}, v));
    const best = (b) => (b ? `${b.strokes} (${fmtVsPar(b.strokes - b.par)})` : '–');
    body.replaceChildren(space(),
      names.length > 1 ? segmented(names.map((n) => ({ value: n, label: n })), name, (v) => { name = v; render(); }) : h('div', { class: 'prof-name' }, name),
      COURSES.length > 1 ? segmented(COURSES.map((c) => ({ value: c.id, label: c.name })), courseId, (v) => { courseId = v; render(); }, 'prof-courses') : null,
      h('div', { class: 'stat-grid' },
        stat('Handicap', hc.index !== null ? hc.index.toFixed(1) : `Needs ${hc.needed} more round${hc.needed === 1 ? '' : 's'}`),
        stat(`Rounds on ${course.name.replace('Gullane ', '')}`, p.rounds), stat('Best 18', best(p.best18)), stat('Best 9', best(p.best9)),
        stat('Longest drive', p.longestDrive ? `${p.longestDrive} yds` : '–'),
        stat('Avg vs par /18', p.avg ? fmtVsPar(Math.round(p.avg.vsParPer18)) : '–'),
        stat('Putts / hole', p.avg ? p.avg.puttsPerHole.toFixed(1) : '–'),
        stat('Fairways', p.avg?.firPct !== null && p.avg ? `${Math.round(p.avg.firPct)}%` : '–'),
        stat('Greens in reg.', p.avg ? `${Math.round(p.avg.girPct)}%` : '–')),
      h('h3', { class: 'sub-h' }, 'Best score per hole'),
      h('div', { class: 'hole-bests' }, ...course.holes.map((hl) => h('div', { class: 'hb' }, h('small', {}, String(hl.number)), h('b', {}, p.bestHole[hl.number] ?? '–')))),
      h('h3', { class: 'sub-h' }, 'Recent rounds'),
      h('div', { class: 'recent' }, ...(p.recent.length ? p.recent.map((r) => h('div', { class: 'recent-row' }, h('span', {}, new Date(r.date).toLocaleDateString()), h('span', {}, `${MODES[r.mode]?.label || r.mode} · ${r.difficulty === 'pro' ? 'Pro' : 'Relaxed'}`), h('b', {}, `${r.strokes} (${fmtVsPar(r.strokes - r.par)})`))) : [h('div', { class: 'empty-note' }, 'No rounds yet.')])),
      h('div', { class: 'note' }, 'Handicap is a simplified World Handicap System estimate from your 9 and 18 hole rounds on both courses, using each course\'s rating and slope. Bests and averages above are for the selected course.'));
  };
  render();
  return h('div', { class: 'screen setup illustrated' }, h('div', { class: 'art-wrap hero', html: headerScene('profile') }), h('div', { class: 'panel-head' }, h('button', { class: 'hud-btn', type: 'button', 'aria-label': 'Back', onClick: onBack }, icon('left')), h('h2', {}, 'Profile')), body);
}

// Generic modal over the game.
export function modal(root, { title, content, onClose, cls = '' }) {
  const close = () => { node.remove(); onClose?.(); };
  const node = h('div', { class: `modal ${cls}`, onPointerdown: (e) => e.stopPropagation() },
    h('div', { class: 'modal-card' },
      h('div', { class: 'modal-head' }, h('h2', {}, title || ''), h('button', { class: 'hud-btn', type: 'button', 'aria-label': 'Close', onClick: close }, icon('close'))),
      h('div', { class: 'modal-body' }, content)));
  root.append(node); return { node, close, setContent(c) { node.querySelector('.modal-body').replaceChildren(c); } };
}

export function passScreen(root, { name, color, sub }) {
  return new Promise((resolve) => {
    const node = h('div', { class: 'pass', onPointerdown: (e) => e.stopPropagation(), onClick: () => { node.remove(); resolve(); } },
      h('div', { class: 'pass-card' }, h('div', { class: 'pass-dot', style: { background: color } }), h('div', { class: 'pass-small' }, 'Pass to'), h('div', { class: 'pass-name' }, name), h('div', { class: 'pass-sub' }, sub), h('div', { class: 'pass-tap' }, 'Tap when ready')));
    root.append(node);
  });
}
