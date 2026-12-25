// In-game HUD: hole/player panel, wind, distances & lie, club selector, caddie bubble, buttons.
import { h, icon, fmtVsPar, LIE_NAMES } from './dom.js';
import { voice } from '../caddie/voice.js';

const rc = (el, ...kids) => el.replaceChildren(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));

export function createHud(root, cb, getPortrait) {
  const el = {};
  const btn = (name, label, fn, cls = '') => h('button', { class: `hud-btn ${cls}`, type: 'button', 'aria-label': label, title: label, onClick: (e) => { e.stopPropagation(); fn(); } }, icon(name));
  el.hole = h('div', { class: 'hud-hole' });
  el.player = h('div', { class: 'hud-player' });
  el.tl = h('div', { class: 'hud-panel hud-tl' }, el.hole, el.player);
  el.windArrow = h('div', { class: 'wind-arrow', html: '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-opacity="0.55" stroke-width="1.5"/><path d="M20 5 L28 21 L22 19 L22 34 L18 34 L18 19 L12 21 Z" fill="currentColor"/></svg>' });
  el.windText = h('div', { class: 'wind-text' });
  el.wind = h('div', { class: 'hud-panel hud-wind', title: 'Wind' }, el.windArrow, el.windText);
  el.btns = h('div', { class: 'hud-btns' },
    btn('map', 'Hole map', cb.onMap, 'b-map'), btn('camera', 'Change camera', cb.onCamera, 'b-cam'), btn('card', 'Scorecard', cb.onCard, 'b-card'), btn('menu', 'Pause menu', cb.onMenu, 'b-menu'));
  el.tr = h('div', { class: 'hud-tr' }, el.btns, el.wind);
  el.info = h('div', { class: 'hud-panel hud-info' });
  el.portrait = h('button', { class: 'caddie-face', type: 'button', 'aria-label': 'Caddie', onClick: (e) => { e.stopPropagation(); cb.onCaddieTap(); } });
  el.bubble = h('div', { class: 'caddie-bubble', onClick: (e) => { e.stopPropagation(); hud.hideBubble(); } });
  el.caddie = h('div', { class: 'hud-caddie' }, el.portrait, el.bubble);
  el.clubName = h('span', { class: 'club-name' }); el.clubDist = h('span', { class: 'club-dist' }); el.clubTag = h('span', { class: 'club-tag' });
  el.club = h('button', { class: 'club-current', type: 'button', 'aria-label': 'Choose club', onClick: (e) => { e.stopPropagation(); toggleClubs(); } }, el.clubName, el.clubDist, el.clubTag);
  el.clubSteps = h('div', { class: 'club-steps' },
    h('button', { class: 'hud-btn club-step', type: 'button', 'aria-label': 'Previous club', onClick: (e) => { e.stopPropagation(); cb.onClubStep(-1); } }, '−'),
    h('button', { class: 'hud-btn club-step', type: 'button', 'aria-label': 'Next club', onClick: (e) => { e.stopPropagation(); cb.onClubStep(1); } }, '+'));
  el.clubBar = h('div', { class: 'club-bar' }, el.club, el.clubSteps);
  const aimBtn = (d) => {
    const b = btn(d < 0 ? 'left' : 'right', d < 0 ? 'Aim left' : 'Aim right', () => {}, 'aim-btn');
    let timer = null; const stop = () => { clearInterval(timer); timer = null; };
    b.addEventListener('pointerdown', (e) => { e.stopPropagation(); cb.onAimStep(d); stop(); timer = setInterval(() => cb.onAimStep(d), 70); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, stop));
    return b;
  };
  el.aimRow = h('div', { class: 'aim-row' }, aimBtn(-1), aimBtn(1));
  el.bottom = h('div', { class: 'hud-bottom' }, el.clubBar, el.aimRow);
  el.side = h('div', { class: 'hud-side' }, el.info, el.bottom);
  el.extra = h('div', { class: 'hud-extra' });
  el.hint = h('div', { class: 'hud-hint' });
  el.clubGrid = h('div', { class: 'club-grid hidden', onClick: (e) => e.stopPropagation() });
  el.msg = h('div', { class: 'hud-msg hidden' });
  el.result = h('div', { class: 'hud-result hidden' });
  el.skip = h('div', { class: 'hud-skip hidden' }, 'Tap to skip flyover');
  const wrap = h('div', { class: 'hud' }, el.tl, el.tr, el.side, el.caddie, el.extra, el.hint, el.clubGrid, el.msg, el.result, el.skip);
  root.append(wrap);

  let bubbleTimer = null, msgTimer = null, resultTimer = null, queueTimer = null; let queue = null; let lastSay = null; let mood = null;
  function setPortrait(m) {
    if (m === mood) return; mood = m;
    const p = getPortrait(m) || '';
    if (typeof p === 'string' && p.trim().startsWith('<')) el.portrait.innerHTML = p;
    else rc(el.portrait, h('img', { src: p, alt: 'Caddie' }));
  }
  function hideBubble() { el.bubble.classList.remove('show'); wrap.classList.remove('has-bubble'); clearTimeout(bubbleTimer); }
  function toggleClubs(force) { const show = force ?? el.clubGrid.classList.contains('hidden'); el.clubGrid.classList.toggle('hidden', !show); }
  setPortrait('neutral');

  const hud = {
    el: wrap,
    setMode(m) { wrap.dataset.mode = m; if (m !== 'aim') { toggleClubs(false); wrap.classList.remove('swinging'); } },
    setSwinging(active) { wrap.classList.toggle('swinging', !!active); if (active) toggleClubs(false); },
    setHole({ title, sub }) {
      const tLen = (title || '').length;
      const sLen = (sub || '').length;
      const tCls = tLen > 20 ? 'len-lg' : tLen > 13 ? 'len-md' : '';
      const sCls = sLen > 30 ? 'len-lg' : sLen > 22 ? 'len-md' : '';
      rc(el.hole, h('div', { class: `hole-title ${tCls}`.trim() }, title), h('div', { class: `hole-sub ${sCls}`.trim() }, sub));
    },
    setPlayer({ name, color, vsPar, stroke, extra }) {
      rc(el.player, h('span', { class: 'pdot', style: { background: color } }), h('span', { class: 'pname' }, name),
        vsPar !== undefined ? h('span', { class: `pscore ${vsPar < 0 ? 'under' : vsPar > 0 ? 'over' : ''}` }, fmtVsPar(vsPar)) : null,
        stroke ? h('span', { class: 'pstroke' }, `Shot ${stroke}`) : null, extra ? h('span', { class: 'pstroke' }, extra) : null);
    },
    setWind({ mph, rel }) { el.windArrow.style.transform = `rotate(${rel}rad)`; el.windText.textContent = `${Math.round(mph)} mph`; },
    setInfo({ toPin, playsLike, lie, label = 'To pin', unit = 'yds' }) {
      const meta = h('div', { class: 'info-meta' },
        playsLike !== undefined && playsLike !== null ? h('div', { class: 'info-item' }, h('small', {}, 'Plays'), h('b', {}, `${playsLike}`)) : null,
        h('div', { class: 'info-item' }, h('small', {}, 'Lie'), h('b', {}, LIE_NAMES[lie] || lie || '')));
      rc(el.info,
        h('div', { class: 'info-item big' }, h('small', {}, label), h('div', { class: 'info-val' }, h('b', {}, `${toPin}`), h('i', {}, ` ${unit}`))),
        meta);
    },
    setClubs(bag, cur, sug, carryOf) {
      const c = bag[cur];
      el.clubName.textContent = c.name; el.clubDist.textContent = c.id === 'PT' ? '' : `${Math.round(carryOf(c))} yds`;
      el.clubTag.textContent = cur === sug ? 'Caddie pick' : ''; el.club.classList.toggle('suggested', cur === sug);
      rc(el.clubGrid, ...bag.map((b, i) => h('button', { class: `club-chip${i === cur ? ' on' : ''}${i === sug ? ' sug' : ''}`, type: 'button', 'data-club': b.id,
        onClick: (e) => { e.stopPropagation(); toggleClubs(false); cb.onClubPick(i); } }, h('b', {}, b.short || b.id), h('small', {}, b.id === 'PT' ? 'Putt' : `${Math.round(carryOf(b))}`))));
    },
    // Shows the bubble and speaks it. The bubble stays up at least until Hamish has finished. Returns how long he talks (ms).
    say(text, m = 'neutral', ms = 5200, queued = false) {
      if (!queued) { clearTimeout(queueTimer); queue = null; }
      if (!text) return 0; const spoken = voice.say(text); lastSay = { text, m }; setPortrait(m); el.bubble.textContent = text; el.bubble.classList.add('show'); wrap.classList.add('has-bubble');
      wrap.style.setProperty('--caddie-h', `${el.caddie.offsetHeight}px`); // the shot result sits above the bubble on phones (style.css)
      clearTimeout(bubbleTimer); bubbleTimer = setTimeout(hideBubble, Math.max(ms + text.length * 25, spoken + 700)); return spoken;
    },
    // several bubbles in a row (hole intro: intro line, local note, wind read). Returns roughly how long they take (ms).
    sayQueue(lines, m = 'neutral') {
      clearTimeout(queueTimer); const list = lines.filter(Boolean).map((it) => (typeof it === 'string' ? { text: it, mood: m } : it)); let i = 0; queue = list;
      const slot = (t, spoken) => Math.max(3400 + t.length * 30, spoken + 400);
      const next = () => { if (i >= list.length) { queue = null; return; } const it = list[i++]; const spoken = hud.say(it.text, it.mood || m, 2600, true); queueTimer = setTimeout(next, slot(it.text, spoken)); };
      next();
      return list.reduce((ms, it) => ms + slot(it.text, voice.length(it.text)), 0);
    },
    // one more line: after the queue if he is part way through one, otherwise now
    sayAfter(it) { if (queue) queue.push(it); else hud.say(it.text, it.mood); },
    repeatSay() { if (el.bubble.classList.contains('show')) hud.hideBubble(); else if (lastSay) hud.say(lastSay.text, lastSay.m); },
    hideBubble() { clearTimeout(queueTimer); queue = null; hideBubble(); voice.hush(); },
    message(title, sub = '', ms = 2200, cls = '') {
      el.msg.className = `hud-msg ${cls}`; rc(el.msg, h('div', { class: 'msg-title' }, title), sub ? h('div', { class: 'msg-sub' }, sub) : null);
      clearTimeout(msgTimer); if (ms) msgTimer = setTimeout(() => el.msg.classList.add('hidden'), ms);
    },
    hideMessage() { el.msg.classList.add('hidden'); },
    result(items, ms = 3200) {
      rc(el.result, ...items.map(([k, v]) => h('div', { class: 'res-item' }, h('small', {}, k), h('b', {}, v))));
      el.result.classList.remove('hidden'); clearTimeout(resultTimer); if (ms) resultTimer = setTimeout(() => el.result.classList.add('hidden'), ms);
    },
    hideResult() { el.result.classList.add('hidden'); },
    hint(t) { el.hint.textContent = t || ''; el.hint.classList.toggle('hidden', !t); },
    skip(show) { el.skip.classList.toggle('hidden', !show); },
    extra(nodes) { rc(el.extra, ...(nodes || [])); },
    closeClubs() { toggleClubs(false); },
    setLeftHanded(b) { wrap.classList.toggle('lefty', !!b); },
    dispose() { clearTimeout(queueTimer); voice.hush(); wrap.remove(); clearTimeout(bubbleTimer); clearTimeout(msgTimer); clearTimeout(resultTimer); },
  };
  return hud;
}
