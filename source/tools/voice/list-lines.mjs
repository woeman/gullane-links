// Lists every phrase Hamish can say, by running every line in the game through src/caddie/voice-script.js.
//   node tools/voice/list-lines.mjs > lines.json      (or import { allPhrases })
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createCaddie } from '../../src/caddie/caddie.js';
import * as PERSONALITY from '../../src/caddie/personality.js';
import { COURSE_NOTES } from '../../src/caddie/hole-notes.js';
import { TUTORIAL_STEPS, TUTORIAL_REPLIES, FIRST_TIME_TIPS } from '../../src/caddie/tutorial.js';
import { toClips, splitSentences, clipId } from '../../src/caddie/voice-script.js';
import { GULLANE_NO1 } from '../../src/courses/gullane1.js';
import { GULLANE_NO2 } from '../../src/courses/gullane2.js';

export const COURSES = [GULLANE_NO1, GULLANE_NO2];
const span = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const WINDS = ['straight into your face', 'into your face, off the left', 'into your face, off the right', 'straight across, left to right',
  'straight across, right to left', 'helping, off the left', 'helping, off the right', 'helping from behind',
  ...['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'].map((d) => `from the ${d}`)];
const CLUBS = ['driver', '3-wood', '5-wood', '4-hybrid', '5-iron', '6-iron', '7-iron', '8-iron', '9-iron', 'pitching wedge', 'gap wedge', 'sand wedge', 'lob wedge'];
const HAZARDS = ['pot bunker', 'gorse', 'beach', 'out of bounds', 'dunes'];
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const VALUES = {
  name: ['Colin', 'Sam'], yds: span(1, 620), plays: span(1, 640), pin: span(1, 620), total: span(1, 450), feet: span(1, 200), rollFeet: [30], mph: [12],
  par: [3, 4, 5], wind: WINDS, Wind: WINDS.map(cap), club: CLUBS, Club: CLUBS.map(cap), aimSide: ['left', 'right'], breakDir: ['left', 'right'], aim: span(3, 60),
  hazard: HAZARDS, aHazard: HAZARDS.map((h) => (/^[aeiou]/.test(h) ? 'an ' : 'a ') + h), hyds: [200], putts: [28], fw: ['8 of 14'], gir: [9], birdies: [3],
  toPar: ['level par', ...span(1, 40).map((n) => `${n} over`), ...span(1, 12).map((n) => `${n} under`)], last: [85], value: span(1, 450), previous: [90], diff: [3], count: [5],
  nth: ['1st'], holeName: ['The First'],
};
const SMALL_CUPS = ['half a cup', 'a cup', 'two cups'], BIG_CUPS = ['three cups', 'four cups', 'five cups', 'six cups'];

export function allPhrases() {
  const out = new Set();
  const add = (text, name) => toClips(text, { playerName: name }).forEach((c) => out.add(c));
  // Fill a template with every value of each placeholder (one swept at a time, except small combinations).
  const sweep = (tpl, key = '') => {
    const keys = [...new Set((tpl.match(/\{(\w+)\}/g) || []).map((k) => k.slice(1, -1)))];
    if (/^introHeader/.test(key)) return; // done per hole below
    if (!keys.length) return add(tpl);
    const vals = { ...VALUES, cups: key === 'greenBigBreak' ? BIG_CUPS : SMALL_CUPS };
    if (/^summary/.test(key)) vals.total = span(2, 130);
    const small = keys.filter((k) => ['cups', 'aimSide', 'breakDir', 'name'].includes(k));
    const wide = keys.filter((k) => !small.includes(k));
    const combos = small.reduce((acc, k) => acc.flatMap((o) => vals[k].map((v) => ({ ...o, [k]: v }))), [{}]);
    for (const c of combos) for (const w of wide.length ? wide : ['_']) for (const v of vals[w] || ['']) {
      const f = tpl.replace(/\{(\w+)\}/g, (m, k) => (k === w ? v : c[k] ?? vals[k][0])).replace('a 8-iron', 'an 8-iron');
      if (key === 'round' && /^\d+ yards/.test(f)) continue;
      add(f, c.name);
    }
  };
  const walk = (x, key) => {
    if (typeof x === 'string') sweep(x, key);
    else if (Array.isArray(x)) x.forEach((y) => walk(y, key));
    else if (x && typeof x === 'object') for (const k in x) if (!['action', 'hint', 'mood', 'id'].includes(k)) walk(x[k], /^\d+$|^text$/.test(k) ? key : k);
  };
  const pools = createCaddie()._pools;
  walk(pools); walk({ ...PERSONALITY }); walk(COURSE_NOTES); walk(TUTORIAL_STEPS); walk(TUTORIAL_REPLIES); walk(FIRST_TIME_TIPS);
  // Lines written inside caddie.js itself.
  ['Putter from here. 20 yards, so think of it as a long putt.', 'A personal best! Well played.', 'Wind 20 mph from the west. A real links day, so keep it low.',
    'Wind\'s 9 mph from the west. Have a look at the flag before each shot.'].forEach((l) => add(l));
  for (const h of HAZARDS) add(`Mind the ${h}.`);
  for (const c of [...SMALL_CUPS, 'three cups']) for (const s of VALUES.aimSide) add(`Short one. Inside ${c} on the ${s}, firm.`);
  // Hole headers.
  const ord = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
  for (const c of COURSES) for (const h of c.holes) for (const p of ['introHeader', 'introHeaderFirst', 'introHeaderPlain']) {
    if (p === 'introHeaderFirst' ? h.number !== 1 : (p === 'introHeader') !== (c.id === 'gullane-1' && h.number > 1)) continue;
    for (const t of pools[p]) for (const name of ['Colin', 'Sam']) add(t.replace(/\{(\w+)\}/g, (m, k) => ({ nth: ord(h.number), holeName: h.name, yds: 300, par: h.par, name })[k]), name);
  }
  // The club spells it Loup, and so does the course data after the course-shape update.
  for (const s of [...out]) if (s.includes("Maggie's Loop")) out.add(s.replace('Loop', 'Loup'));
  return [...out];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let all = allPhrases();
  const at = process.argv.indexOf('--missing');
  if (at > 0) { // only the phrases that a pack has no recording for
    const b = readFileSync(process.argv[at + 1]), have = new Set();
    for (let i = 0; i < b.readUInt32LE(4); i++) have.add(b.readUInt32LE(8 + i * 12).toString(36));
    all = all.filter((s) => !have.has(clipId(s)));
  }
  if (process.argv.includes('--stats')) {
    console.error(all.length, 'phrases', all.join('').length, 'chars;', 'with digits:', all.filter((s) => /\d/.test(s)));
    console.error('longest', Math.max(...all.map((s) => s.length)), 'multi', all.filter((s) => splitSentences(s).length > 1));
  } else console.log(JSON.stringify(all, null, 0));
}
