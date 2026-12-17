// Player profiles derived from saved rounds: PBs, averages, simplified WHS handicap estimate.
import { loadRounds } from './storage.js';
import { getCourse } from '../courses/index.js';

// Course rating and slope for a round's course and tees (course.ratings), falling back to the course's middle tee.
export function ratingFor(courseId, teeSet) {
  const c = getCourse(courseId); const R = c?.ratings || {};
  const r = R[teeSet] || R.yellow || R.white || Object.values(R)[0];
  if (r) return [r.rating, r.slope];
  return [70.4, 122];
}
const courseOf = (r) => r.courseId || 'gullane-1';

// Rounds are saved as { id, date, courseId, mode, difficulty, teeSet, holes:[holeIdx], par:[...], players:[{name, strokes:[], putts:[], fir:[], gir:[], pen:[], longestDrive}] }
export function playerNames() {
  const s = new Set(); loadRounds().forEach((r) => r.players.forEach((p) => s.add(p.name))); return [...s];
}

function adjGross(strokes, pars) { return strokes.reduce((a, s, i) => a + Math.min(s, pars[i] + 5), 0); }

export function differentialFor(round, p) {
  const n = round.holes.length; if (n !== 18 && n !== 9) return null;
  if (p.strokes.length !== n || p.strokes.some((s) => !s)) return null;
  const [rating, slope] = ratingFor(courseOf(round), round.teeSet);
  const ag = adjGross(p.strokes, round.par);
  if (n === 18) return (113 / slope) * (ag - rating);
  return (113 / slope) * (ag - rating / 2) * 2; // 9-hole: half rating, doubled to an 18-hole equivalent
}

// WHS small-sample table: rounds -> [how many lowest, adjustment]
const TABLE = { 3: [1, -2], 4: [1, -1], 5: [1, 0], 6: [2, -1], 7: [2, 0], 8: [2, 0], 9: [3, 0], 10: [3, 0], 11: [3, 0], 12: [4, 0], 13: [4, 0], 14: [4, 0], 15: [5, 0], 16: [5, 0], 17: [6, 0], 18: [6, 0], 19: [7, 0], 20: [8, 0] };
export function handicapFrom(diffs) {
  const last = diffs.slice(0, 20); const n = last.length;
  if (n < 3) return { index: null, rounds: n, needed: 3 - n };
  const [k, adj] = TABLE[n]; const best = [...last].sort((a, b) => a - b).slice(0, k);
  const idx = Math.min(54, Math.max(-5, best.reduce((a, b) => a + b, 0) / k + adj));
  return { index: Math.round(idx * 10) / 10, rounds: n, needed: 0 };
}

// The handicap index uses every course (WHS differentials are course-rated); bests and stats are per course when courseId is given.
export function profileFor(name, courseId = null) {
  const all = loadRounds().filter((r) => r.players.some((p) => p.name === name));
  const rounds = courseId ? all.filter((r) => courseOf(r) === courseId) : all;
  const mine = rounds.map((r) => ({ r, p: r.players.find((p) => p.name === name) }));
  const total = (p) => p.strokes.reduce((a, b) => a + (b || 0), 0);
  const complete = mine.filter(({ r, p }) => p.strokes.length === r.holes.length && p.strokes.every(Boolean));
  const best = (n) => { const l = complete.filter(({ r }) => r.holes.length === n); if (!l.length) return null;
    const b = l.reduce((m, x) => (total(x.p) < total(m.p) ? x : m)); return { strokes: total(b.p), par: b.r.par.reduce((a, c) => a + c, 0), date: b.r.date, difficulty: b.r.difficulty }; };
  const bestHole = {}; let longestDrive = 0; let holes = 0, putts = 0, firN = 0, firD = 0, girN = 0, pens = 0, strokes = 0, parSum = 0;
  mine.forEach(({ r, p }) => {
    longestDrive = Math.max(longestDrive, p.longestDrive || 0);
    p.strokes.forEach((s, i) => {
      if (!s) return; const hn = r.holeNumbers?.[i] ?? r.holes[i] + 1;
      if (!bestHole[hn] || s < bestHole[hn]) bestHole[hn] = s;
      holes++; strokes += s; parSum += r.par[i]; putts += p.putts[i] || 0; pens += p.pen[i] || 0;
      if (p.fir[i] !== null && p.fir[i] !== undefined) { firD++; if (p.fir[i]) firN++; }
      if (p.gir[i]) girN++;
    });
  });
  const diffs = all.map((r) => differentialFor(r, r.players.find((p) => p.name === name))).filter((d) => d !== null);
  return {
    name, courseId, rounds: rounds.length, roundsAll: all.length, best18: best(18), best9: best(9), bestHole, longestDrive,
    avg: holes ? { vsParPer18: ((strokes - parSum) / holes) * 18, puttsPerHole: putts / holes, firPct: firD ? (100 * firN) / firD : null, girPct: (100 * girN) / holes, pensPer18: (pens / holes) * 18 } : null,
    handicap: handicapFrom(diffs), recent: mine.slice(0, 10).map(({ r, p }) => ({ courseId: courseOf(r), date: r.date, mode: r.mode, difficulty: r.difficulty, holes: r.holes.length, strokes: total(p), par: r.par.reduce((a, c, i) => a + (p.strokes[i] ? c : 0), 0) })),
  };
}
