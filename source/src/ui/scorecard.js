// Scorecard: classic card styling (birdie circles, bogey squares), all-players view and per-player stats view.
import { h, fmtVsPar } from './dom.js';
import { emblem } from './art.js';

function mark(strokes, par, picked) {
  if (!strokes) return h('span', { class: 'sc-mark empty' }, '');
  const d = strokes - par;
  const cls = d <= -2 ? 'eagle' : d === -1 ? 'birdie' : d === 0 ? 'par' : d === 1 ? 'bogey' : 'dbl';
  return h('span', { class: `sc-mark ${cls}${picked ? ' picked' : ''}`, title: picked ? 'Picked up' : '' }, String(strokes));
}
const sum = (a) => a.reduce((x, y) => x + y, 0);

export function renderScorecard(round, course, { player = -1, onPlayer } = {}) {
  const hs = round.holes; const H = (i) => course.holes[hs[i]];
  const front = hs.map((x, i) => i).filter((i) => hs[i] < 9), back = hs.map((x, i) => i).filter((i) => hs[i] >= 9);
  const groups = []; if (front.length) groups.push({ label: front.length === 9 ? 'Out' : null, idx: front }); if (back.length) groups.push({ label: back.length === 9 ? 'In' : null, idx: back });
  const yards = (i) => H(i).yards[round.teeSet] ?? H(i).yards.yellow;
  const tabs = h('div', { class: 'sc-tabs' },
    h('button', { class: `seg-btn${player < 0 ? ' on' : ''}`, type: 'button', onClick: () => onPlayer?.(-1) }, 'Card'),
    ...round.players.map((p, i) => h('button', { class: `seg-btn${player === i ? ' on' : ''}`, type: 'button', onClick: () => onPlayer?.(i) }, p.name)));
  let head, rowFor, totalRow;
  if (player < 0) {
    head = ['Hole', 'Par', 'Yds', ...round.players.map((p) => p.name)];
    rowFor = (i) => [H(i).number, H(i).par, yards(i), ...round.players.map((p) => mark(p.card[i].done ? p.card[i].strokes : 0, H(i).par, p.card[i].pickedUp))];
    totalRow = (label, idx) => [label, sum(idx.map((i) => H(i).par)), sum(idx.map(yards)), ...round.players.map((p) => { const s = sum(idx.map((i) => (p.card[i].done ? p.card[i].strokes : 0))); return s || '–'; })];
  } else {
    const p = round.players[player];
    head = ['Hole', 'Par', 'Score', 'Putts', 'Fwy', 'GIR', 'Pen'];
    const yn = (v) => (v === null || v === undefined ? '–' : v ? h('span', { class: 'sc-yes' }, '✓') : h('span', { class: 'sc-no' }, '·'));
    rowFor = (i) => { const c = p.card[i]; return [H(i).number, H(i).par, mark(c.done ? c.strokes : 0, H(i).par, c.pickedUp), c.done || c.strokes ? c.putts : '', H(i).par > 3 && (c.done || c.strokes) ? yn(c.fir) : '–', c.done ? yn(c.gir) : '', c.pen || (c.done ? 0 : '')]; };
    totalRow = (label, idx) => { const cs = idx.map((i) => p.card[i]); return [label, sum(idx.map((i) => H(i).par)), sum(cs.map((c) => (c.done ? c.strokes : 0))) || '–', sum(cs.map((c) => c.putts)), `${cs.filter((c, k) => c.fir).length}/${idx.filter((i) => H(i).par > 3).length}`, cs.filter((c) => c.gir).length, sum(cs.map((c) => c.pen))]; };
  }
  const tr = (cells, cls = '') => h('tr', { class: cls }, ...cells.map((c) => h('td', {}, c)));
  const body = [];
  groups.forEach((g) => { g.idx.forEach((i) => body.push(tr(rowFor(i), i === round.cursor ? 'current' : ''))); if (g.label) body.push(tr(totalRow(g.label, g.idx), 'sub')); });
  body.push(tr(totalRow('Total', hs.map((_, i) => i)), 'total'));
  if (player < 0) {
    body.push(tr(['vs par', '', '', ...round.players.map((p) => { let d = 0, n = 0; p.card.forEach((c, i) => { if (c.done) { d += c.strokes - H(i).par; n++; } }); return n ? fmtVsPar(d) : '–'; })], 'vspar'));
  }
  const table = h('table', { class: `sc-table cols-${head.length}` }, h('thead', {}, h('tr', {}, ...head.map((x) => h('th', {}, x)))), h('tbody', {}, ...body));
  return h('div', { class: 'scorecard' },
    h('div', { class: 'sc-head' }, h('span', { class: 'emblem-wrap', html: emblem() }), h('div', { class: 'sc-course' }, course.name), h('div', { class: 'sc-meta' }, `${round.difficulty === 'pro' ? 'Pro' : 'Relaxed'} · ${round.teeSet[0].toUpperCase()}${round.teeSet.slice(1)} tees${course.ratings?.[round.teeSet] ? ` · CR ${course.ratings[round.teeSet].rating} / SR ${course.ratings[round.teeSet].slope}` : ''}`)),
    h('div', { class: 'tartan' }), round.players.length > 0 ? tabs : null, h('div', { class: 'sc-scroll' }, table),
    h('div', { class: 'sc-legend' }, h('span', {}, mark(3, 4)), ' Birdie ', h('span', {}, mark(5, 4)), ' Bogey ', h('span', {}, mark(6, 4)), ' Double+'));
}
