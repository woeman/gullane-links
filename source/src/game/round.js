// Round model: players, scorecard, turn order (honours on the tee, furthest-from-hole after), caps, snapshot.
export const MODES = {
  full18: { label: 'Full 18', holes: [...Array(18).keys()] },
  front9: { label: 'Front 9', holes: [...Array(9).keys()] },
  back9: { label: 'Back 9', holes: [...Array(9).keys()].map((i) => i + 9) },
  quick3: { label: 'Quick 3', holes: [0, 1, 2] },
  range: { label: 'Practice range', practice: true },
  putting: { label: 'Putting green', practice: true },
};
export const PLAYER_COLORS = ['#ffffff', '#ffd166', '#7fd1ff', '#ff9fb0'];

export function createRound({ courseId, mode, difficulty, teeSet, weather, names }) {
  const holes = MODES[mode]?.holes || [0, 1, 2];
  return {
    id: `r${Date.now().toString(36)}`, date: new Date().toISOString(), courseId, mode, difficulty, teeSet, weather,
    holes, cursor: 0, current: 0, teeOrder: names.map((_, i) => i), flown: [],
    players: names.map((name, i) => ({ name, color: PLAYER_COLORS[i], longestDrive: 0,
      card: holes.map(() => ({ strokes: 0, putts: 0, fir: null, gir: false, pen: 0, done: false, pickedUp: false })), ball: null })),
  };
}
export const holeIndex = (r) => r.holes[r.cursor];
export const cardOf = (r, pi) => r.players[pi].card[r.cursor];
export const maxStrokes = (r, par) => (r.difficulty === 'relaxed' ? par + 3 : 10);

// Score vs par over finished holes.
export function vsPar(r, pi, pars) {
  let d = 0, thru = 0; r.players[pi].card.forEach((c, i) => { if (c.done) { d += c.strokes - pars[r.holes[i]]; thru++; } }); return { d, thru };
}

// Honours: lowest score on the previous hole tees first; ties keep the previous order.
export function computeTeeOrder(r) {
  if (r.cursor === 0) return r.players.map((_, i) => i);
  const prev = r.cursor - 1;
  return [...r.teeOrder].sort((a, b) => r.players[a].card[prev].strokes - r.players[b].card[prev].strokes);
}

// Who plays next: anyone who hasn't teed off (in honour order), else whoever is furthest from the hole.
export function nextPlayer(r, distToPin) {
  const active = r.players.map((p, i) => i).filter((i) => !cardOf(r, i).done);
  if (!active.length) return -1;
  const notTeed = r.teeOrder.filter((i) => active.includes(i) && cardOf(r, i).strokes === 0);
  if (notTeed.length) return notTeed[0];
  return active.reduce((best, i) => (distToPin(i) > distToPin(best) ? i : best), active[0]);
}

export const v3 = (v) => (v ? [v.x, v.y, v.z] : null);

// Serializable summary for storage/profile.
export function roundSummary(r, course) {
  return {
    id: r.id, date: r.date, courseId: r.courseId, mode: r.mode, difficulty: r.difficulty, teeSet: r.teeSet, weather: r.weather?.kind,
    holes: r.holes, holeNumbers: r.holes.map((i) => course.holes[i].number), par: r.holes.map((i) => course.holes[i].par),
    players: r.players.map((p) => ({ name: p.name, longestDrive: Math.round(p.longestDrive),
      strokes: p.card.map((c) => (c.done ? c.strokes : 0)), putts: p.card.map((c) => c.putts), fir: p.card.map((c) => c.fir), gir: p.card.map((c) => c.gir), pen: p.card.map((c) => c.pen) })),
  };
}
