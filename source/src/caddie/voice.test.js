// Every line Hamish can come up with must have recordings.   node src/caddie/voice.test.js
// (list coverage always; the pack itself too when voice/hamish.voice exists)
import { existsSync, readFileSync } from 'node:fs';
import { createCaddie } from './caddie.js';
import { toClips, clipId, splitSentences, numWords } from './voice-script.js';
import { openPack, packetsOf } from './voice.js';
import { allPhrases, COURSES } from '../../tools/voice/list-lines.mjs';

let seed = 7, failed = 0;
const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const pick = (a) => a[Math.floor(rnd() * a.length)], int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const ok = (c, msg) => { if (!c) { failed++; if (failed < 25) console.error('FAIL', msg); } };
const eq = (a, b) => ok(JSON.stringify(a) === JSON.stringify(b), `${JSON.stringify(a)} != ${JSON.stringify(b)}`);

eq(numWords(152), 'a hundred and fifty-two'); eq(numWords(300), 'three hundred');
eq(splitSentences('Same land as the No. 1, aye. Don\'t tell the No. 1. Did it... it did! 40 yards.'), ['Same land as the No. 1, aye.', "Don't tell the No. 1.", 'Did it... it did!', '40 yards.']);
eq(toClips('Birdie, Dave! That\'s the stuff!', { names: ['Dave'] }), ['Birdie!', "That's the stuff!"]);
eq(toClips('Dave, that\'s stiff! 6 feet!', { names: ['Dave'] }), ["That's stiff!", 'Six feet!']);
eq(toClips('Right, Ann-Marie, the 1st. 287 yards, par 4.', { names: ['Ann-Marie'] }), ['The first.', 'Par four.']);
eq(toClips('Birdie, Colin!', { names: ['Colin T'] }), ['Birdie, Colin!']);
eq(toClips('152 yards. The 7-iron should do it nicely.'), ['About a hundred and fifty yards.', 'The 7-iron should do it nicely.']);

const list = new Set(allPhrases());
const byId = new Map(); for (const p of list) { ok(!byId.has(clipId(p)), `same id: ${p} / ${byId.get(clipId(p))}`); byId.set(clipId(p), p); }

const CLUBS = ['DR', '3W', '5W', '4H', '5i', '6i', '7i', '8i', '9i', 'PW', 'GW', 'SW', 'LW', 'PT'].map((id) => ({ id, carryYds: 150 }));
const SURF = ['tee', 'fairway', 'rough', 'deep_rough', 'dune', 'bunker', 'green', 'fringe', 'gorse', 'beach', 'water', 'oob', 'path'];
const names = ['Colin', 'Dave', 'Ann', 'Player 2'];
const missing = new Map(); let lines = 0, spoken = 0;
const hear = (r, name) => {
  for (const t of r ? r.lines || [r.text] : []) {
    const c = toClips(t, { names: [name] }); lines++; if (c.length) spoken++;
    for (const p of c) if (!list.has(p)) missing.set(p, t);
  }
};
for (let g = 0; g < 3000; g++) {
  const c = createCaddie({ rng: rnd }), course = pick(COURSES), name = pick(names), weather = pick(['sunny', 'overcast', 'blustery']);
  hear(c.greeting({ playerName: pick([name, undefined]), timeOfDay: int(0, 23), lastRound: pick([undefined, { totalStrokes: int(60, 130), par: 71 }]) }), name);
  for (let i = 0; i < 18; i++) {
    const hole = course.holes[i], wind = { dir: rnd() * 7, speed: rnd() * 13 }, where = { holeNumber: hole.number, courseId: course.id }, recent = Array.from({ length: i }, () => int(-1, 2));
    hear(c.holeIntro({ hole: { ...hole, teeYaw: pick([undefined, rnd() * 6]) }, wind, weather, playerName: name, courseId: course.id, roundHoleIndex: i, roundLength: 18, recent }), name);
    const d = int(1, 600);
    hear(c.clubAdvice({ club: pick(CLUBS), distanceYds: d, playsLikeYds: Math.max(1, d + int(-30, 30)), lie: pick(SURF), wind, elevationDeltaM: int(-15, 15), relativeAngle: rnd() * 6, mode: pick(['relaxed', 'pro']), isTeeShot: rnd() < 0.3, playerName: name, hazardsAhead: pick([[], [{ type: pick(['bunker', 'gorse', 'beach', 'water', 'oob', 'deep_rough', 'dune']), distanceYds: int(20, 300) }], ['bunker']]), ...where }), name);
    hear(c.greenRead({ breakDir: pick(['left', 'right', 'straight']), breakAmount: rnd(), uphill: rnd() < 0.5, distanceM: rnd() * 40, ...where }), name);
    for (let k = 0; k < 4; k++) hear(c.shotReaction({ result: { totalYds: int(0, 400), holed: rnd() < 0.15 }, club: pick(CLUBS), lieAfter: pick(SURF), distanceToPinYds: pick([rnd() * 5, int(1, 500)]), strokeNumber: int(1, 5), par: hole.par, puttNumber: pick([undefined, 1, 2, 3]), startSurface: pick(['green', 'fairway']), playerName: name, ...where }), name);
    hear(c.holeOutReaction({ strokes: int(1, 9), par: hole.par, playerName: name, recent, ...where }), name);
  }
  hear(c.roundSummary({ totalStrokes: int(60, 125), par: 71, stats: { putts: int(18, 45), fairways: int(0, 14), fairwaysPossible: 14, gir: int(0, 18), birdies: int(0, 6), penalties: int(0, 3), holes: 18, playerName: name } }), name);
  hear(c.personalBest({ kind: pick(['round', 'drive', 'hole']), value: int(62, 330), previous: pick([undefined, 340]), playerName: name, holeNumber: int(1, 18) }), name);
}
ok(!missing.size, `${missing.size} phrases with no recording planned: ${JSON.stringify([...missing].slice(0, 20))}`);
console.log(`${list.size} phrases; ${lines} random lines, ${spoken} spoken, ${missing.size} phrases missing`);

const file = new URL('../../voice/hamish.voice', import.meta.url);
if (existsSync(file)) {
  const pack = openPack(readFileSync(file).toString('base64')); let sec = 0;
  for (const [id, clip] of pack.index) { sec += clip.samples / 24000; const n = packetsOf(pack, clip); ok(n.length * 0.06 >= clip.samples / 24000, `clip ${byId.get(id)} is cut short`); }
  const lack = [...list].filter((p) => !pack.index.has(clipId(p)));
  ok(!lack.length, `${lack.length} phrases not in the pack: ${JSON.stringify(lack.slice(0, 10))}`);
  console.log(`pack: ${pack.index.size} clips, ${(sec / 60).toFixed(1)} min`);
}
console.log(failed ? `${failed} FAILED` : 'ok'); process.exitCode = failed ? 1 : 0;
