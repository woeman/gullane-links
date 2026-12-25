// Hamish, the caddie. Gentle, warm, lightly Scots, never mean about a bad shot.
// Every method returns { text, mood } where mood is one of
// 'neutral' | 'happy' | 'delighted' | 'thinking' | 'wince' | 'laughing'.
// Lines are kept <= ~140 characters so they fit a phone speech bubble.
//
// Conventions (from ARCHITECTURE.md):
//   wind = { dir: yaw the wind blows TOWARD (radians, 0 = north, +clockwise), speed: m/s }
//   relativeAngle = wind.dir - shotYaw (0 = straight downwind, +PI/2 = blowing toward the right, i.e. off the left)
//   Distances to the player in yards (putts in feet), wind in mph.

import { holeNotesFor } from './hole-notes.js';
import { MORE_LINES, STREAK, ROUND_TIME, WEATHER_BANTER, JOKES, PERSONAL_BEST, GREETING, COLIN } from './personality.js';
import { FIRST_TIME_TIPS } from './tutorial.js';

export const CADDIE_NAME = 'Hamish';

export const MOODS = ['neutral', 'happy', 'delighted', 'thinking', 'wince', 'laughing'];

const MPS_TO_MPH = 2.23694;
const M_TO_YD = 1.0936133;
const MAX_LEN = 140;

// ---------------------------------------------------------------------------
// Small helpers

const CLUB_NAMES = {
  DR: 'driver', '3W': '3-wood', '5W': '5-wood', '7W': '7-wood', '2H': '2-hybrid', '3H': '3-hybrid', '4H': '4-hybrid', '5H': '5-hybrid',
  '3I': '3-iron', '4I': '4-iron', '5I': '5-iron', '6I': '6-iron', '7I': '7-iron', '8I': '8-iron', '9I': '9-iron',
  PW: 'pitching wedge', GW: 'gap wedge', AW: 'gap wedge', SW: 'sand wedge', LW: 'lob wedge', PT: 'putter',
};

function clubId(club) {
  if (!club) return '';
  if (typeof club === 'string') return club.toUpperCase();
  return String(club.id || club.short || club.name || '').toUpperCase();
}

export function clubName(club) {
  const id = clubId(club);
  if (CLUB_NAMES[id]) return CLUB_NAMES[id];
  if (club && typeof club === 'object' && club.name) return String(club.name).toLowerCase();
  return id ? id.toLowerCase() : 'club';
}

const isPutter = (club) => clubId(club) === 'PT';
const isDriverOrWood = (club) => /^(DR|\dW)$/.test(clubId(club));
const isWedge = (club) => /^(PW|GW|AW|SW|LW)$/.test(clubId(club));

function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

const mph = (wind) => (wind && wind.speed ? wind.speed * MPS_TO_MPH : 0);

/**
 * Plain-words wind description relative to the shot.
 * relativeAngle: wind.dir - shotYaw (0 = blowing straight down the target line = helping).
 * Returns e.g. "into your face, off the left", "helping from behind", "straight across, right to left".
 */
export function windWords(relativeAngle) {
  // Angle the wind comes FROM, relative to the target line: 0 = from straight ahead.
  const from = wrapAngle(relativeAngle + Math.PI);
  const deg = Math.abs(from) * 180 / Math.PI;
  const side = from > 0 ? 'right' : 'left';
  const other = side === 'left' ? 'right' : 'left';
  if (deg < 22.5) return 'straight into your face';
  if (deg < 67.5) return `into your face, off the ${side}`;
  if (deg < 112.5) return `straight across, ${side} to ${other}`;
  if (deg < 157.5) return `helping, off the ${side}`;
  return 'helping from behind';
}

/** Compass words for where the wind comes FROM (used when we don't know the shot line). */
export function windFromCompass(dir) {
  const from = wrapAngle(dir + Math.PI); // yaw the wind comes from
  const names = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  let i = Math.round(((from + 2 * Math.PI) % (2 * Math.PI)) / (Math.PI / 4)) % 8;
  return names[i];
}

function windComponents(wind, relativeAngle) {
  const s = wind && wind.speed ? wind.speed : 0;
  return { along: s * Math.cos(relativeAngle), cross: s * Math.sin(relativeAngle) }; // along + = helping; cross + = toward the right
}

const ordinal = (n) => {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

const NUM_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
function cupsWords(n) {
  if (n <= 0) return 'nothing';
  if (n === 0.5) return 'half a cup';
  return n === 1 ? 'a cup' : `${NUM_WORDS[n] || n} cups`;
}

function fill(template, vars) {
  return template.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m))
    .replace(/\b(a) 8-iron/g, 'an 8-iron');
}

function capitalise(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }

function weatherWord(weather) {
  if (weather === 'overcast') return 'dreich';
  if (weather === 'blustery') return 'blustery';
  return 'bonnie';
}

// ---------------------------------------------------------------------------
// Line pools. {placeholders} are filled from the call's vars. A line whose placeholders can't all be
// filled is skipped (e.g. {name} when no player name was given).

const P = {
  // --- Hole intro headers (followed by a hole note when it fits) ---
  introHeader: [
    'The {nth}, {holeName}. {yds} yards, par {par}.',
    '{holeName}, the {nth}. Par {par}, {yds} yards.',
    'Right, the {nth}: {holeName}. {yds} yards, par {par}.',
    'On to the {nth}, {holeName}. Par {par} and {yds} yards.',
    'Here we are, {name}. The {nth}, {holeName}, {yds} yards.',
  ],
  introHeaderFirst: [
    'Here we go, the 1st. {yds} yards, par {par}.', 'The opening hole. Par {par}, {yds} yards.',
    'Right, {name}, the 1st. {yds} yards, par {par}.', 'First tee! {yds} yards, par {par}.',
  ],
  introWeather: {
    sunny: [
      'Bonnie day for it, {name}.', 'Sun on our backs. Cannae ask for more.', 'Braw day to be on the links.',
      'Not a cloud over the Forth. Lovely.',
    ],
    overcast: [
      'Bit dreich, but we\'ve seen worse.', 'Grey old sky. Nae bother, the greens dinnae mind.',
      'A wee bit dreich today, {name}. Keep the swing warm.', 'Typical East Lothian sky. Proper golfing weather.',
    ],
    blustery: [
      'Blowing a hoolie, so keep it low.', 'Hold on to your bunnet, it\'s a wild one.',
      'Proper links wind today. Swing easy, it\'ll do the rest.', 'Breezy! This is what the game was made for.',
    ],
  },

  // --- Wind reads ---
  windCalm: [
    'Barely a breath of wind. Just play the yardage.', 'Calm as ye like. Rare as hen\'s teeth on a links!',
    'Hardly any wind to speak of. Lovely.', 'Flag\'s hanging limp. No excuses today, eh?',
  ],
  windHead: [
    'About {mph} mph, {wind}. Club up and swing smooth.', '{Wind}, about {mph} mph. Take more club, dinnae force it.',
    'Wind\'s {wind}, {mph} mph or so. Keep it low and take an extra club.',
    'That\'s {mph} mph {wind}. Hit it hard and it\'ll just balloon. More club, easy swing.',
    '{mph} mph {wind}. Grip down, take one more, and punch it.',
  ],
  windTail: [
    'About {mph} mph, {wind}. Club down, it\'ll fly.', '{Wind}, {mph} mph. Ball will release on landing, mind.',
    'Lovely, {mph} mph {wind}. Less club, and allow for the run.', '{mph} mph {wind}. It\'ll go further than ye think.',
    'Wind\'s {wind} at {mph} mph. Land it short and let it roll on.',
  ],
  windCross: [
    'About {mph} mph, {wind}. Aim a wee bit {aimSide} and let it drift back.',
    '{Wind}, {mph} mph. Start it {aimSide} of the target.', 'Crosswind, {mph} mph {wind}. Aim off {aimSide}, trust it.',
    '{mph} mph {wind}. Hold it against the wind, start it {aimSide}.',
  ],
  windStrongExtra: [
    'It\'s a big one, mind.', 'Proper wind, that.', 'That\'s a two-club wind, easy.', 'Hold on tight.',
  ],

  // --- Club advice ---
  adviceStraight: [
    '{yds} yards. The {club} should do it nicely.', '{yds} to the pin. {Club}, nice and smooth.',
    'I make it {yds} yards. That\'s a {club} for you.', '{yds} yards. {Club}, and pick your spot.',
    'Aye, {yds}. The {club}\'s your friend here.', '{yds} yards. {Club}. Nothing fancy, just a good rhythm.',
  ],
  advicePlaysLonger: [
    '{yds} yards but playing more like {plays}. The {club}.', 'It\'s {yds} on the card, playing {plays}. {Club}, swing easy.',
    '{yds} yards, plays {plays} with all that. The {club}, and dinnae force it.',
    'Call it {plays} yards, no\' {yds}. That\'s the {club}.',
  ],
  advicePlaysShorter: [
    '{yds} yards, but it\'ll play about {plays}. The {club}.', '{yds} on the card, plays {plays}. {Club}, and let it run.',
    'Plays shorter, about {plays}. Take the {club}.', '{yds} yards, playing {plays}. {Club}, land it short.',
  ],
  reasonInto: ['Wind\'s against ye, so club up.', 'Into the breeze, so more club.', 'The breeze will knock it down a touch.'],
  reasonHelp: ['Wind\'s helping, so club down.', 'Breeze behind, it\'ll carry.', 'Wind\'s with us, so less club.'],
  reasonUphill: ['Uphill, so it plays longer.', 'It\'s up the hill, so a wee bit more.', 'Uphill shot, take a touch more club.'],
  reasonDownhill: ['Downhill, so it plays shorter.', 'Down the hill, it\'ll drop and run.', 'Downhill, so a club less.'],
  aimOff: ['Aim {aim} yards {aimSide}.', 'Start it {aim} yards {aimSide} of the flag.', 'Allow {aim} yards {aimSide} for the wind.'],
  lieRough: [
    'From the rough it can jump out with no spin, so allow for run.', 'Rough lie. Firm grip, steeper swing.',
    'Out the rough it\'ll fly a bit and run. Land it short.',
  ],
  lieDeep: [
    'Deep stuff. Wedge it back to the fairway, no heroics.', 'Thick lie. Just get it out to the short grass.',
    'In that jungle, take your medicine. Back to the fairway.',
  ],
  lieBunker: [
    'Revetted face. Open the face, splash the sand.', 'Pot bunker. Splash out, sideways if need be.',
    'Take your medicine here. Sand wedge, open the face, get it out.', 'Hit the sand two inches behind and follow through.',
  ],
  hazardNote: [
    'Mind the {hazard} at about {hyds} yards.', 'There\'s {aHazard} out at {hyds}. Keep clear.',
    'Watch for the {hazard}, {hyds} yards out.',
  ],
  teeDriver: [
    'Driver, and give it a lash. {yds} yards to the pin.', '{yds} yards. Driver, nice tempo, find the short grass.',
    'Big stick, {name}. Smooth, mind, no\' a hit.', 'Driver it is. Pick a target and commit.',
  ],

  // --- Green reads (filled with {feet}, {cups}, {aimSide}) ---
  greenStraight: [
    '{feet} feet. Dead straight, I think. Just hit your line.', 'Nae borrow on that. {feet} feet, straight in.',
    'It\'s straight, {feet} feet. Firm, centre cup.', 'I cannae see any break. {feet} feet, roll it in.',
  ],
  greenBreak: [
    '{feet} feet. Borrow {cups} on the {aimSide}.', 'I see it breaking {breakDir}. Aim {cups} {aimSide}.',
    '{feet} feet, moves {breakDir}. Start it {cups} out on the {aimSide}.', 'Borrow {cups} on the {aimSide}, {feet} feet.',
    'Just inside {cups} on the {aimSide}, I\'d say. {feet} feet.',
  ],
  greenBigBreak: [
    'Big swinger, this. Borrow {cups} on the {aimSide}, maybe more.', 'Lot of break, moving {breakDir}. Aim well {aimSide}, {cups} out.',
    'That\'s a proper links putt. Play {cups} {aimSide} and let the slope do it.',
  ],
  greenUphill: [
    'Uphill, so give it a wee rap.', 'Uphill. Dinnae leave it short!', 'Up the slope, so be firm.', 'Uphill. Hit it to a foot past.',
  ],
  greenDownhill: [
    'Downhill, so just a touch.', 'Downhill and quick. Gentle, now.', 'Downhill. Breathe on it.', 'Slippy downhill. Just let it trickle.',
  ],
  greenLong: [
    'Long one. Just get it close, two putts is braw.', 'Lag it up to a tap-in, that\'s the job.', 'Think about the pace more than the line.',
  ],
  greenShort: ['Tiddler. Knock it in.', 'Short one, {feet} feet. Firm and centre.', 'Just {feet} feet. Firm, don\'t baby it.'],

  // --- Shot reactions ---
  greatDrive: [
    'Oh, what a strike! {total} yards down the middle.', 'Get in! That\'s {total} yards and bang on the fairway.',
    'Pure! {total} yards. They\'ll hear that one in Edinburgh.', 'Braw drive, {name}! {total} yards and on the short grass.',
    'Now THAT is a golf shot. {total} yards, sitting pretty.', 'Ye\'ve been practising! {total} yards, lovely.',
  ],
  fairwayDrive: [
    'Fairway. That\'ll do nicely.', 'Right down the middle. Lovely.', 'On the short grass, {total} yards. Good start.',
    'Fairway found. That\'s half the battle on a links.', 'Nice and safe. {pin} yards left.', 'In the fairway. Bonnie.',
  ],
  fairway: [
    'Fairway. Good shot.', 'Short grass, {pin} to go. Nice.', 'That\'s sitting lovely on the fairway.',
    'Good, on the fairway. {pin} yards from here.', 'Tidy. {pin} left to the flag.', 'Lovely. Nae bother at all.',
  ],
  rough: [
    'Just in the light rough. Nae bother.', 'Bit of rough, but ye can play from there.', 'Rough, but a decent lie, I think.',
    'Just off the fairway. {pin} yards, still in it.', 'Light rough. We\'ve had worse lies at the bar.',
    'Cheeky wee bounce into the rough. Plenty of golf left.',
  ],
  deepRough: [
    'Ooft, in the long stuff. Wedge it out and we\'re fine.', 'Into the deep rough. Take your medicine, back to the fairway.',
    'That marram grass is thick. Just get it back in play.', 'In the dunes. Happens to the best of them.',
    'Ah, the jungle. Find it, and wedge it out. No harm done.', 'Bit of a hike, that. We\'ll get it out, dinnae fret.',
  ],
  bunker: [
    'Pot bunker. Revetted face, so take your medicine.', 'In the sand. Splash out sideways if need be.',
    'Ah, a wee pot bunker. Open the face and splash it out.', 'Sand. Those faces are steep, so just get it out.',
    'Found one of the pots. Everyone does here, dinnae worry.', 'Bunker. Sand wedge, open face, nice follow-through.',
  ],
  gorse: [
    'Into the gorse, I\'m afraid. Lovely yellow flowers, terrible lie.', 'Gorse. We\'ll take a drop and carry on.',
    'That\'s the gorse. Prickly stuff. Let\'s move on.', 'Ach, the jaggy bushes. Never mind, next one\'s better.',
    'Gorse has swallowed it. It happens on every links.',
  ],
  beach: [
    'On the beach! Lovely day for a paddle. Penalty drop, I\'m afraid.', 'That\'s found the sand by the sea. One-shot penalty.',
    'The beach! It\'s bonnie down there, but it costs a shot.', 'Over the dunes onto the beach. Penalty, then we go again.',
  ],
  sea: [
    'Into the Firth! The fish will be pleased. Penalty drop.', 'Splash. That\'s the sea, so it\'s a penalty.',
    'Gone for a swim, that one. One-shot penalty and carry on.', 'In the water. Ach well, the seals need balls too.',
  ],
  oob: [
    'Out of bounds, I\'m afraid. Stroke and distance.', 'That\'s out. Reload, and just a smooth one this time.',
    'Over the boundary. Deep breath, same again but straighter.',
  ],
  path: ['On the path. Ye\'ll get a free drop off that.', 'Path. Free relief, nae bother.'],
  mishit: [
    'Ooft, caught it a wee bit thin. Shake it off.', 'Not the best contact, but it\'s still in play.',
    'Ah, it didnae quite come off. Next one, eh?', 'Even Tom Morris topped a few. Go again.',
    'Bit heavy, that. Never mind, we\'re still moving forward.',
  ],
  greenHit: [
    'On the green! {feet} feet for a birdie chance.', 'Green in one piece. Good shot.', 'Putting surface. Braw.',
    'That\'s on. {feet} feet away, nice.', 'Lovely, on the dance floor.', 'On the green. That\'s the job done.',
  ],
  greenHitNoBirdie: ['On the green. Good shot.', 'Putting surface. Braw.', 'That\'s on. {feet} feet away.', 'On the dance floor, nice.'],
  fringe: ['Just on the fringe. Ye can putt that.', 'Fringe. Putter\'s the play from there.', 'Just off the edge. Nearly!'],
  closeToPin: [
    'Oh, stiff! {feet} feet. Shot!', 'What a shot! That\'s {feet} feet. Tap-in territory.', 'Look at that! {feet} feet from the stick.',
    'Get in there! Ye could reach that from here.', 'Inside {feet} feet. Shot of the day, that.', 'Pin high and {feet} feet. Magic!',
  ],
  holedOut: [
    'IT\'S GONE IN! Holed it from {total} yards!', 'In the hole! Ye beauty! What a shot!', 'Get in! Holed out! I\'m speechless.',
    'Did that just... it did! In the cup! Magic!', 'They\'ll be talking about that one in the clubhouse!',
  ],
  ace: [
    'HOLE IN ONE! Oh my word, a hole in one!', 'ACE! I\'ve gone all wobbly. A hole in one!',
    'It\'s in! First bounce, in the cup! Ye\'re buying the bar!', 'A hole in one at Gullane! Frame that scorecard!',
  ],
  puttMade: [
    'In it goes! Good putt.', 'Centre cup. Lovely.', 'Dropped! Nicely done.', 'Never in doubt. Well, maybe a wee bit.',
    'In the hole. Lovely stroke.', 'Rattled in. Braw.',
  ],
  puttMadeLong: [
    'From {rollFeet} feet! What a putt!', 'Long way, that! Holed it! Ye beauty!', 'Down it goes from miles away! Brilliant!',
    'Holed the long one! That\'s a clubhouse story.',
  ],
  tapIn: ['Tap-in. Nae bother.', 'In. Easy.', 'That\'s the tidy-up done.'],
  puttMissed: [
    'Just missed. {feet} feet left.', 'Good effort. {feet} feet coming back.', 'Ooh, so close! {feet} feet.',
    'Good line, wee bit firm. {feet} feet.', 'Not quite. Plenty of time, {feet} feet.', 'Lipped out! Cruel game.',
  ],
  puttMissedClose: [
    'Close! Tap that in.', 'Dead weight, just missed. Tap-in left.', 'Nearly! Leave it for the tidy-up.',
    'Good putt, just shaved the hole.',
  ],
  threePutt: [
    'Ach, these greens are slippy. We\'ll get the next one.', 'Tricky wee green. It\'s happened to us all.',
    'Three putts, but nae bother. Shake it off.', 'The greens are tough here. Fresh start on the next tee.',
  ],

  // --- Hole outs ---
  albatross: ['An albatross! I\'ve no\' seen one of those in years!', 'Albatross! Three under! I need a wee sit down.'],
  eagle: ['Eagle! Two under! Brilliant golf, {name}!', 'An eagle! That\'s a braw bit of golf.', 'Eagle! I\'m telling everyone in the clubhouse.'],
  birdie: [
    'Birdie! Lovely golf, {name}.', 'One under. That\'s a birdie, well played!', 'Birdie! The gulls are singing for ye.',
    'Braw birdie, that.', 'Birdie! Keep that going.', 'That\'s a birdie. Smashing.',
  ],
  par: [
    'Par. Solid golf.', 'A par at Gullane is never a bad score.', 'Par, nice and tidy, {name}.', 'Par. On we go.',
    'That\'s a par. Steady as ye like.', 'Regulation par. Lovely.',
  ],
  bogey: [
    'Bogey. Nae bother, plenty of holes left.', 'Bogey. The course wins that one, we\'ll get it back.',
    'Just the one over. Shake it off.', 'Bogey, but honestly, a decent one.', 'One over. The next tee\'s a fresh start.',
  ],
  double: [
    'Double. These links bite sometimes.', 'A wee bit of a struggle, that one. Forget it.',
    'Ach, double. We\'ll win the next one.', 'That hole had your number. Next!',
  ],
  worse: [
    'Well, that one\'s in the past now. Fresh start.', 'Not our hole, that. On to the next.',
    'Every golfer has one like that. Even the pros.', 'Let\'s pretend that never happened, eh?',
  ],
  ace_hole: ['A hole in one! Frame that scorecard!', 'Ace! Drinks are on you, {name}!'],

  // --- Round summary ---
  summaryGreat: [
    'Under par at Gullane! That\'s a round to remember.', 'What a round! {total} shots, {toPar}. Braw golf.',
    'Under par! You\'ve earned your dinner, {name}.',
  ],
  summaryGood: [
    'Lovely round. {total} shots, {toPar}.', '{total} shots, {toPar}. Plenty to be proud of.', 'A good, steady round, {name}. {total} shots.',
  ],
  summaryOk: [
    '{total} shots. Some good stuff in there, {name}.', 'Not bad at all on a links, {total} shots.',
    '{total} shots. Grand day out on the hill.',
  ],
  summaryTough: [
    'Tough day, but ye kept smiling. That\'s golf.', '{total} shots. The links won today, we\'ll have it next time.',
    'The scenery was braw, even when the golf wasnae. We\'ll go again soon.',
  ],
  statPutts: ['Only {putts} putts. Lovely touch.', 'Putter was hot, {putts} putts.'],
  statFairways: ['{fw} fairways. Lovely driving.', 'Hit {fw} fairways. Grand.'],
  statGir: ['{gir} greens in regulation. Smashing.'],
  statBirdies: ['{birdies} birdies in there too!', 'And {birdies} birdies. Braw.'],
  statPenaltyFree: ['And not a single penalty.', 'Clean card, no penalties.'],
  summaryClose: ['Thanks for the company.', 'Pleasure to caddie for ye.', 'Same time next week?', 'Let\'s get a cup of tea.'],
};

P.introHeaderPlain = [
  'The {nth}. {yds} yards, par {par}.', 'On to the {nth}. Par {par}, {yds} yards.', 'Right, the {nth}: par {par}, {yds} yards.',
  'Here we are, {name}. The {nth}, {yds} yards.',
];
for (const [k, lines] of Object.entries(MORE_LINES)) P[k] = (P[k] || []).concat(lines);

const PLAIN_NAME = /^the (first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth)$/i;
const isColin = (name) => /^\s*colin\b/i.test(String(name || ''));
const PREVAILING_FROM = 225 * Math.PI / 180; // Gullane's prevailing wind comes from the south-west

/** Normalise a `recent` context to an array of scores to par (oldest first). */
function toParList(recent) {
  if (!Array.isArray(recent)) return null;
  return recent.map((r) => (typeof r === 'number' ? r : r && typeof r.toPar === 'number' ? r.toPar
    : r && typeof r.strokes === 'number' && typeof r.par === 'number' ? r.strokes - r.par : null)).filter((x) => x !== null);
}

function timeOfDayWord(t) {
  let h = null;
  if (typeof t === 'string' && /^(morning|afternoon|evening|night)$/.test(t)) return t;
  if (typeof t === 'number') h = t;
  else if (t instanceof Date) h = t.getHours();
  else { try { h = new Date().getHours(); } catch (e) { h = 10; } }
  return h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 22 ? 'evening' : 'night';
}

// ---------------------------------------------------------------------------

export function createCaddie({ rng } = {}) {
  const rand = typeof rng === 'function' ? rng : Math.random;
  const recentByPool = new Map();   // poolKey -> array of recently used indices
  const recentTexts = [];           // global, to avoid the same sentence twice in a short spell

  function canFill(t, vars) {
    const keys = t.match(/\{(\w+)\}/g) || [];
    return keys.every((k) => { const v = vars[k.slice(1, -1)]; return v !== undefined && v !== null && v !== ''; });
  }

  // Pick a line from a pool, avoiding recent repeats.
  function pick(key, vars = {}, pool = null) {
    const lines = pool || P[key];
    if (!lines || !lines.length) return '';
    const usable = [];
    for (let i = 0; i < lines.length; i++) if (canFill(lines[i], vars)) usable.push(i);
    if (!usable.length) return '';
    const recent = recentByPool.get(key) || [];
    const memory = Math.min(usable.length - 1, Math.max(1, Math.floor(lines.length * 0.6)));
    let candidates = usable.filter((i) => !recent.includes(i) && !recentTexts.includes(lines[i]));
    if (!candidates.length) candidates = usable.filter((i) => !recent.slice(-1).includes(i));
    if (!candidates.length) candidates = usable;
    const idx = candidates[Math.floor(rand() * candidates.length) % candidates.length];
    recent.push(idx);
    while (recent.length > memory) recent.shift();
    recentByPool.set(key, recent);
    recentTexts.push(lines[idx]);
    while (recentTexts.length > 40) recentTexts.shift();
    return fill(lines[idx], vars);
  }

  function join(...parts) {
    let out = '';
    for (const p of parts) {
      if (!p) continue;
      const next = out ? out + ' ' + p : p;
      if (next.length > MAX_LEN && out) continue; // drop optional extras that would overflow the bubble
      out = next;
    }
    return out;
  }

  function windVars(wind, relativeAngle) {
    const m = Math.round(mph(wind));
    const words = relativeAngle === undefined || relativeAngle === null ? `from the ${windFromCompass(wind ? wind.dir || 0 : 0)}` : windWords(relativeAngle);
    return { mph: m, wind: words, Wind: capitalise(words) };
  }

  // ---- windRead -----------------------------------------------------------
  function windRead({ wind, relativeAngle } = {}) {
    const m = mph(wind);
    if (m < 3) return { text: pick('windCalm'), mood: 'happy' };
    const v = windVars(wind, relativeAngle);
    let key = 'windHead';
    if (relativeAngle !== undefined && relativeAngle !== null) {
      const { along, cross } = windComponents(wind, relativeAngle);
      if (Math.abs(cross) > Math.abs(along) * 1.2) key = 'windCross';
      else key = along > 0 ? 'windTail' : 'windHead';
      v.aimSide = cross > 0 ? 'left' : 'right'; // wind blowing toward the right -> aim left
    } else {
      // No shot line known: describe from compass only.
      const t = m > 18 ? `Wind {mph} mph {wind}. A real links day, so keep it low.` : `Wind's {mph} mph {wind}. Have a look at the flag before each shot.`;
      return { text: fill(t, v), mood: m > 18 ? 'thinking' : 'neutral' };
    }
    const base = pick(key, v);
    const extra = m > 20 ? pick('windStrongExtra') : '';
    return { text: join(base, extra), mood: m > 15 ? 'thinking' : 'neutral' };
  }

  // ---- clubAdvice ---------------------------------------------------------
  // Optional extra inputs (all additive to the contract): relativeAngle (wind vs shot line), mode, isTeeShot, playerName.
  function clubAdviceBase({ club, distanceYds = 0, playsLikeYds, lie, wind, elevationDeltaM = 0, hazardsAhead, relativeAngle, mode, isTeeShot, playerName } = {}) {
    const yds = Math.round(distanceYds);
    const plays = Math.round(playsLikeYds === undefined || playsLikeYds === null ? distanceYds : playsLikeYds);
    const cName = clubName(club);
    const vars = { yds, plays, club: cName, Club: capitalise(cName), name: playerName };
    const surf = String(lie || '').toLowerCase();

    if (isPutter(club)) {
      return { text: fill(`Putter from here. {yds} yards, so think of it as a long putt.`, vars), mood: 'thinking' };
    }
    if (surf === 'bunker') return { text: join(pick('lieBunker'), yds > 40 ? fill('About {yds} to go.', vars) : ''), mood: 'thinking' };
    if (surf === 'deep_rough' || surf === 'dune') return { text: join(pick('lieDeep'), fill('{Club}.', vars)), mood: 'thinking' };

    let main;
    const diff = plays - yds;
    if (isDriverOrWood(club) && clubId(club) === 'DR' && (isTeeShot || surf === 'tee')) main = pick('teeDriver', vars);
    else if (diff >= 4) main = pick('advicePlaysLonger', vars);
    else if (diff <= -4) main = pick('advicePlaysShorter', vars);
    else main = pick('adviceStraight', vars);

    // The reason: wind along the line vs elevation, whichever matters more.
    let reason = '';
    let aim = '';
    const windScale = mode === 'relaxed' ? 0.4 : 1;
    if (wind && relativeAngle !== undefined && relativeAngle !== null) {
      const { along, cross } = windComponents(wind, relativeAngle);
      const alongMph = along * MPS_TO_MPH * windScale;
      const crossMph = cross * MPS_TO_MPH * windScale;
      const elevYds = elevationDeltaM * M_TO_YD;
      if (Math.abs(diff) >= 4 && !main.startsWith('Driver') && !main.startsWith('Big stick')) {
        // Explain the plays-like number with whichever factor pushes the same way and matters most.
        const longer = diff > 0;
        const windYds = Math.abs(alongMph) * 0.8;
        const windAgrees = longer ? alongMph < -1 : alongMph > 1;
        const elevAgrees = Math.abs(elevationDeltaM) >= 3 && (longer ? elevationDeltaM > 0 : elevationDeltaM < 0);
        if (windAgrees && (!elevAgrees || windYds >= Math.abs(elevYds))) reason = pick(longer ? 'reasonInto' : 'reasonHelp');
        else if (elevAgrees) reason = pick(longer ? 'reasonUphill' : 'reasonDownhill');
      }
      // Rule of thumb: roughly 1 yard of drift per mph of crosswind on a 150-yard shot (less in relaxed mode via windScale).
      const drift = Math.round(Math.abs(crossMph) * (Math.max(plays, 60) / 150) * 0.9);
      if (drift >= 3) aim = pick('aimOff', { aim: drift, aimSide: crossMph > 0 ? 'left' : 'right' });
    } else if (Math.abs(diff) >= 4 && Math.abs(elevationDeltaM) >= 3 && (diff > 0) === (elevationDeltaM > 0)) {
      reason = pick(elevationDeltaM > 0 ? 'reasonUphill' : 'reasonDownhill');
    }

    let lieNote = '';
    if (surf === 'rough') lieNote = pick('lieRough');

    let hazard = '';
    // Only mention a hazard that's actually in range of this shot.
    const hzList = (Array.isArray(hazardsAhead) ? hazardsAhead : hazardsAhead ? [hazardsAhead] : [])
      .filter((h) => typeof h !== 'object' || !h.distanceYds || h.distanceYds <= plays + 25);
    const hz = hzList[0];
    if (hz) {
      const type = typeof hz === 'string' ? hz : hz.type || hz.surf || hz.name;
      const hyds = typeof hz === 'object' && hz.distanceYds ? Math.round(hz.distanceYds) : null;
      const label = hazardLabel(type);
      if (label) hazard = hyds ? pick('hazardNote', { hazard: label, aHazard: aOrAn(label), hyds }) : `Mind the ${label}.`;
    }

    const text = join(main, reason, aim, lieNote, hazard);
    return { text, mood: 'thinking' };
  }

  // ---- greenRead ----------------------------------------------------------
  function greenReadBase({ breakDir = 'straight', breakAmount = 0, uphill = false, distanceM = 3 } = {}) {
    const feet = Math.max(1, Math.round(distanceM * 3.28084));
    const amount = Math.max(0, Math.min(1, breakAmount || 0));
    // breakDir = the way the ball will curl; aim to the opposite side.
    const aimSide = breakDir === 'left' ? 'right' : 'left';
    // Scale "cups" with break amount and length (a 4 1/4" cup ~ 0.11 m).
    let cupsN = amount * (1 + distanceM / 6) * 2.2;
    cupsN = cupsN < 0.35 ? 0 : cupsN < 0.75 ? 0.5 : Math.min(6, Math.round(cupsN));
    const vars = { feet, cups: cupsWords(cupsN), aimSide, breakDir };
    let main;
    if (feet <= 4) main = breakDir === 'straight' || cupsN === 0 ? pick('greenShort', vars) : fill('Short one. Inside {cups} on the {aimSide}, firm.', vars);
    else if (breakDir === 'straight' || cupsN === 0) main = pick('greenStraight', vars);
    else if (cupsN >= 3) main = pick('greenBigBreak', vars);
    else main = pick('greenBreak', vars);
    const slope = feet > 4 ? pick(uphill ? 'greenUphill' : 'greenDownhill') : '';
    const lag = feet >= 35 ? pick('greenLong', vars) : '';
    return { text: join(main, slope, lag), mood: 'thinking' };
  }

  // ---- shotReaction -------------------------------------------------------
  // Optional extras (additive): puttNumber (1 = first putt on this hole), playerName, startSurface.
  function shotReactionBase({ result = {}, club, lieAfter, distanceToPinYds = 0, strokeNumber = 1, par = 4, puttNumber, playerName, startSurface } = {}) {
    const surf = String(lieAfter || result.restSurface || '').toLowerCase();
    const total = Math.round(result.totalYds || 0);
    const pin = Math.round(distanceToPinYds);
    const feet = Math.max(1, Math.round(distanceToPinYds * 3));
    const vars = { total, pin, feet, name: playerName, rollFeet: Math.round((result.totalYds || 0) * 3) };
    const putt = isPutter(club) || (startSurface && String(startSurface).toLowerCase() === 'green');
    const say = (key, mood) => ({ text: pick(key, vars), mood, _key: key });

    if (result.holed) {
      if (strokeNumber === 1 && !putt) return say('ace', 'delighted');
      if (!putt) return say('holedOut', 'delighted');
      if (total * 3 >= 25) return say('puttMadeLong', 'delighted');
      if (total * 3 <= 3) return say('tapIn', 'happy');
      return say('puttMade', 'happy');
    }
    if (putt) {
      if (puttNumber >= 2) return say(distanceToPinYds < 1 ? 'puttMissedClose' : 'threePutt', 'wince');
      if (distanceToPinYds < 1) return say('puttMissedClose', 'neutral');
      return say('puttMissed', 'wince');
    }
    if (surf === 'water') return say('sea', 'laughing');
    if (surf === 'beach') return say('beach', 'laughing');
    if (surf === 'oob') return say('oob', 'wince');
    if (surf === 'gorse') return say('gorse', 'wince');

    // Mishit: much shorter than the club normally goes (and not a deliberate chip from close range).
    const expected = club && typeof club === 'object' && club.carryYds ? club.carryYds : 0;
    const mishit = expected > 60 && total < expected * 0.45 && !isWedge(club);

    if (surf === 'bunker') return say('bunker', 'wince');
    if (surf === 'deep_rough' || surf === 'dune') return say('deepRough', 'wince');
    if (mishit && surf !== 'green' && surf !== 'fringe') return say('mishit', 'wince');
    if (surf === 'rough') return say('rough', 'neutral');
    if (surf === 'path') return say('path', 'neutral');
    if (surf === 'green' || surf === 'fringe') {
      if (distanceToPinYds <= 3.5) return say('closeToPin', 'delighted');
      if (surf === 'fringe') return say('fringe', 'happy');
      const forBirdie = strokeNumber <= par - 2;
      return say(forBirdie ? 'greenHit' : 'greenHitNoBirdie', 'happy');
    }
    // Fairway (or tee/anything else playable)
    const teeShot = strokeNumber === 1 && par >= 4;
    if (teeShot) {
      const great = total >= 255 || (expected && total >= expected + 25);
      return great ? say('greatDrive', 'delighted') : say('fairwayDrive', 'happy');
    }
    return say('fairway', 'happy');
  }

  // ---- holeOutReaction ----------------------------------------------------
  function holeOutReactionBase({ strokes, par = 4, playerName } = {}) {
    const vars = { name: playerName };
    const d = strokes - par;
    if (strokes === 1) return { text: pick('ace_hole', vars) || pick('ace', vars), mood: 'delighted' };
    if (d <= -3) return { text: pick('albatross', vars), mood: 'delighted' };
    if (d === -2) return { text: pick('eagle', vars), mood: 'delighted' };
    if (d === -1) return { text: pick('birdie', vars), mood: 'delighted' };
    if (d === 0) return { text: pick('par', vars), mood: 'happy' };
    if (d === 1) return { text: pick('bogey', vars), mood: 'neutral' };
    if (d === 2) return { text: pick('double', vars), mood: 'wince' };
    return { text: pick('worse', vars), mood: 'laughing' };
  }

  // ---- roundSummary -------------------------------------------------------
  // stats (all optional): { putts, fairwaysHit, fairwaysPossible, gir, holes, birdies, penalties, playerName }
  function roundSummaryBase({ totalStrokes = 0, par = 71, stats = {} } = {}, closeLine) {
    const d = totalStrokes - par;
    const toPar = d === 0 ? 'level par' : d < 0 ? `${-d} under` : `${d} over`;
    const holes = stats.holes || stats.holesPlayed || 18;
    const vars = { total: totalStrokes, toPar, name: stats.playerName };
    const perHole = d / Math.max(1, holes);
    let key = 'summaryTough', mood = 'happy';
    if (d < 0) { key = 'summaryGreat'; mood = 'delighted'; } else if (perHole <= 0.5) key = 'summaryGood'; else if (perHole <= 1.3) key = 'summaryOk';
    const main = pick(key, vars);
    // One stat highlight, best first.
    const fw = stats.fairwaysHit ?? stats.fairways;
    let stat = '';
    if (stats.putts && stats.putts <= holes * 1.75) stat = pick('statPutts', { putts: stats.putts });
    else if (stats.birdies >= 2) stat = pick('statBirdies', { birdies: stats.birdies });
    else if (fw && stats.fairwaysPossible && fw / stats.fairwaysPossible >= 0.55) stat = pick('statFairways', { fw: `${fw} of ${stats.fairwaysPossible}` });
    else if (stats.gir && stats.gir >= holes * 0.4) stat = pick('statGir', { gir: stats.gir });
    else if (stats.penalties === 0) stat = pick('statPenaltyFree');
    const text = join(main, stat, closeLine || pick('summaryClose'));
    return { text, mood };
  }

  // =========================================================================
  // Personality layer: course-aware hole lines, round awareness, streaks, running jokes, Colin.

  const R = {
    key: null, courseId: 'gullane-1', idx: 0, len: 18, used: new Set(), lastHoleKey: null, lastNumber: null,
    jokeStep: { piece: 0, dog: 0, hybrid: 0, gulls: 0 }, lastJokeIdx: -99, hybridIdx: -99, history: new Map(),
  };
  const tipsSeen = new Set();

  function resetRound() {
    R.used.clear(); R.history.clear();
    R.jokeStep = { piece: 0, dog: 0, hybrid: 0, gulls: 0 };
    R.lastJokeIdx = -99; R.hybridIdx = -99; R.lastHoleKey = null; R.lastNumber = null;
  }

  const chance = (p) => rand() < p;

  function windMatchesPrevailing(wind) {
    if (!wind || typeof wind.dir !== 'number') return true; // unknown: talk about the usual wind
    if (!wind.speed || wind.speed < 2) return false;
    return Math.abs(wrapAngle(wind.dir + Math.PI - PREVAILING_FROM)) < Math.PI / 3;
  }

  /** A not-yet-used hole line from the given categories (optionally limited to maxLen). */
  function holeLine(courseId, number, cats, { wind, maxLen = MAX_LEN } = {}) {
    if (!number) return '';
    const list = cats.filter((c) => c !== 'wind' || windMatchesPrevailing(wind));
    const pool = holeNotesFor(courseId, number, list).filter((l) => !R.used.has(l) && l.length <= maxLen);
    if (!pool.length) return '';
    const line = pick(`hole:${courseId}:${number}:${list.join(',')}`, {}, pool);
    R.used.add(line);
    return line;
  }

  function jokeLine(name) {
    const steps = JOKES[name];
    const i = R.jokeStep[name];
    if (!steps || i >= steps.length) return '';
    R.jokeStep[name] = i + 1;
    return steps[i];
  }

  function withExtra(res, extra) {
    if (!extra) return res;
    const text = join(res.text, extra);
    return { ...res, text };
  }

  function strip(res) { const { _key, ...rest } = res; return rest; }

  function priorScores(playerName, recent) {
    const list = toParList(recent);
    if (list) return list;
    return (R.history.get(playerName || '_') || []).slice();
  }

  // ---- holeIntro (course- and round-aware) ---------------------------------
  // Optional extras: courseId (default 'gullane-1'), roundHoleIndex (0-based position in this round),
  // roundLength (holes in this round), recent (scores to par of this player's previous holes, oldest first).
  function holeIntro({ hole = {}, teeSet = 'white', wind, weather = 'sunny', playerName, holeYards, courseId = 'gullane-1', roundHoleIndex, roundLength, recent } = {}) {
    const number = hole.number || 1;
    const len = roundLength || 18;
    const idx = typeof roundHoleIndex === 'number' ? roundHoleIndex : Math.max(0, (number - 1) % len);
    const holeKey = `${courseId}:${number}`;
    // New round? (first hole of a round, a course change, or the hole number going backwards)
    const newRound = (idx === 0 && R.lastHoleKey !== holeKey) || courseId !== R.courseId
      || (typeof roundHoleIndex !== 'number' && R.lastNumber !== null && number < R.lastNumber);
    if (newRound) resetRound();
    const firstVisit = R.lastHoleKey !== holeKey;
    R.courseId = courseId; R.idx = idx; R.len = len; R.lastHoleKey = holeKey; R.lastNumber = number;

    const yds = Math.round(holeYards || (hole.yards && (hole.yards[teeSet] || hole.yards.white || hole.yards.yellow)) || 0) || '';
    const holeName = hole.name || `hole ${number}`;
    const vars = { nth: ordinal(number), holeName, yds, par: hole.par || 4, name: playerName };
    const headerKey = number === 1 && /first/i.test(holeName) ? 'introHeaderFirst'
      : (courseId === 'gullane-2' || PLAIN_NAME.test(holeName) || !hole.name) ? 'introHeaderPlain' : 'introHeader';
    const header = pick(headerKey, vars);

    // Tee note that fits with the header.
    let note = holeLine(courseId, number, ['tee'], { maxLen: MAX_LEN - header.length - 1 });
    if (!note) note = holeLine(courseId, number, ['colour'], { maxLen: MAX_LEN - header.length - 1 });
    const text = note ? header + ' ' + note
      : join(header, pick('introWeather_' + weather, vars, P.introWeather[weather] || P.introWeather.sunny));
    const lines = [text];

    // A second hole line: local colour, the usual wind (only if today's wind is the usual one), a yarn, or another tee tip.
    const extraHole = holeLine(courseId, number, chance(0.5) ? ['colour', 'wind', 'story'] : ['wind', 'story', 'colour'], { wind })
      || holeLine(courseId, number, ['tee'], {});
    if (extraHole) lines.push(extraHole);

    if (wind) {
      let rel;
      if (typeof hole.teeYaw === 'number' && typeof wind.dir === 'number') rel = wrapAngle(wind.dir - hole.teeYaw);
      lines.push(windRead({ wind, relativeAngle: rel }).text);
    }

    // One personality line: round milestone > streak > running joke > weather banter.
    const colin = isColin(playerName);
    // Use the name at most once per intro.
    const pv = playerName && !text.includes(playerName) ? { name: playerName } : {};
    let extra = '';
    if (idx === 0) extra = colin && chance(0.6) ? pick('colinFirstTee', pv, COLIN.firstTee) : pick(len <= 3 ? 'rt_quick' : 'rt_open', pv, len <= 3 ? ROUND_TIME.quickStart : ROUND_TIME.opening);
    else if (len === 18 && idx === 9) extra = pick('rt_turn', pv, ROUND_TIME.turn);
    else if (len > 1 && idx === len - 1) extra = pick('rt_last', pv, ROUND_TIME.lastHole);
    else if (len >= 9 && idx === len - 3) extra = pick('rt_home', pv, ROUND_TIME.runHome);
    if (!extra) {
      const prior = priorScores(playerName, recent);
      const last2 = prior.slice(-2);
      if (last2.length === 2 && last2.every((x) => x >= 1) && chance(0.6)) extra = pick('st_introBogey', pv, STREAK.introBogeyRun);
      else if (last2.length === 2 && last2.every((x) => x <= 0) && last2.some((x) => x < 0) && chance(0.5)) extra = pick('st_introHot', pv, STREAK.introHot);
    }
    if (!extra && firstVisit && len >= 9 && idx - R.lastJokeIdx >= 3) {
      const p = idx / Math.max(1, len - 1);
      const s = R.jokeStep.piece;
      const due = (s === 0 && idx >= 1) || (s === 1 && p >= 0.3) || (s === 2 && p >= 0.5) || (s === 3 && p >= 0.72) || (s === 4 && idx === len - 2);
      if (due && chance(0.75)) extra = jokeLine('piece');
      else if (R.jokeStep.dog !== 2 && chance(0.3)) extra = jokeLine('dog');
      if (extra) R.lastJokeIdx = idx;
    }
    if (!extra && len > 1 && chance(0.12)) extra = pick(idx < 9 ? 'rt_front' : 'rt_back', pv, idx < 9 ? ROUND_TIME.front : ROUND_TIME.back);
    if (!extra && chance(0.25)) extra = pick('wb_' + weather, pv, WEATHER_BANTER[weather] || WEATHER_BANTER.sunny);
    if (extra) lines.push(extra);

    const mood = weather === 'blustery' ? 'thinking' : (idx === 0 || number === 7 || idx === len - 1 ? 'happy' : 'neutral');
    return { text, mood, lines };
  }

  // ---- clubAdvice ------------------------------------------------------------
  // Optional extras: holeNumber, courseId (default: the course of the last holeIntro).
  function clubAdvice(ctx = {}) {
    const res = clubAdviceBase(ctx);
    const { club, holeNumber, isTeeShot, distanceYds = 0, wind } = ctx;
    const courseId = ctx.courseId || R.courseId;
    // Hamish's view of the 4-hybrid, a few times a round.
    if (clubId(club) === '4H' && R.idx - R.hybridIdx >= 2 && R.jokeStep.hybrid < JOKES.hybrid.length && chance(0.5)) {
      R.hybridIdx = R.idx;
      return withExtra(res, jokeLine('hybrid'));
    }
    if (holeNumber && chance(0.25)) {
      const cats = isTeeShot ? ['wind', 'tee'] : distanceYds <= 230 && !isPutter(club) ? ['approach'] : [];
      if (cats.length) return withExtra(res, holeLine(courseId, holeNumber, cats, { wind, maxLen: MAX_LEN - res.text.length - 1 }));
    }
    return res;
  }

  // ---- greenRead -------------------------------------------------------------
  function greenRead(ctx = {}) {
    const res = greenReadBase(ctx);
    if (ctx.holeNumber && chance(0.25)) return withExtra(res, holeLine(ctx.courseId || R.courseId, ctx.holeNumber, ['green'], { maxLen: MAX_LEN - res.text.length - 1 }));
    return res;
  }

  // ---- shotReaction ----------------------------------------------------------
  // Optional extras: holeNumber, courseId.
  function shotReaction(ctx = {}) {
    const res = shotReactionBase(ctx);
    const key = res._key;
    const out = strip(res);
    const name = ctx.playerName;
    const vars = { name, total: Math.round(ctx.result && ctx.result.totalYds || 0) };
    if (isColin(name) && chance(0.4)) {
      if (key === 'ace') return { ...out, text: pick('colinAce', vars, COLIN.ace) };
      if (key === 'holedOut') return { ...out, text: pick('colinHoled', vars, COLIN.holedOut) };
      if (key === 'greatDrive') return { ...out, text: pick('colinDrive', vars, COLIN.greatDrive) };
    }
    if ((key === 'sea' || key === 'beach') && R.jokeStep.gulls < 2 && chance(0.5)) return withExtra(out, jokeLine('gulls'));
    if ((key === 'gorse' || key === 'deepRough') && R.jokeStep.dog === 2 && chance(0.5)) return withExtra(out, jokeLine('dog'));
    if (ctx.holeNumber && chance(0.25)) {
      const courseId = ctx.courseId || R.courseId;
      const teeShot = ctx.strokeNumber === 1 && (ctx.par || 4) >= 4;
      let cats = null;
      if (teeShot && (key === 'fairwayDrive' || key === 'greatDrive' || key === 'rough')) cats = ['approach'];
      else if (key === 'greenHit' || key === 'greenHitNoBirdie' || key === 'fringe') cats = ['green'];
      else if (key === 'fairway') cats = ['story', 'colour'];
      if (cats) return withExtra(out, holeLine(courseId, ctx.holeNumber, cats, { maxLen: MAX_LEN - out.text.length - 1 }));
    }
    return out;
  }

  // ---- holeOutReaction ---------------------------------------------------------
  // Optional extra: recent (scores to par of this player's PREVIOUS holes this round, oldest first; numbers or
  // { strokes, par } / { toPar }). Without it Hamish remembers holes reported to him this round, per playerName.
  function holeOutReaction(ctx = {}) {
    const { strokes, par = 4, playerName, recent } = ctx;
    let res = holeOutReactionBase(ctx);
    const d = strokes - par;
    const prior = priorScores(playerName, recent);
    const hist = R.history.get(playerName || '_') || [];
    hist.push(d); R.history.set(playerName || '_', hist);

    const v = { name: playerName };
    if (isColin(playerName) && chance(0.4)) {
      if (strokes === 1) res = { ...res, text: pick('colinAce', v, COLIN.ace) };
      else if (d === -2) res = { ...res, text: pick('colinEagle', v, COLIN.eagle) };
      else if (d === -1) res = { ...res, text: pick('colinBirdie', v, COLIN.birdie) };
    }
    const sv = playerName && res.text.includes(playerName) ? {} : v;
    const prev = prior[prior.length - 1];
    const seq = prior.concat([d]);
    let trailingPars = 0; for (let i = seq.length - 1; i >= 0 && seq[i] === 0; i--) trailingPars++;
    const lastTwoBad = prior.length >= 2 && prior.slice(-2).every((x) => x >= 1);
    let streak = '';
    if (d < 0 && prev !== undefined && prev < 0) streak = pick('st_b2b', sv, STREAK.backToBackBirdies);
    else if (d < 0 && prev !== undefined && prev >= 1) streak = pick('st_bounce', sv, STREAK.bounceBack);
    else if (d === 0 && lastTwoBad) streak = pick('st_stop', sv, STREAK.runStopped);
    else if (d === 0 && trailingPars === 3) streak = pick('st_3pars', sv, STREAK.threePars);
    else if (d === 0 && trailingPars >= 5 && trailingPars % 2 === 1) streak = pick('st_pars', { ...sv, count: trailingPars }, STREAK.manyPars);
    else if (d >= 1 && lastTwoBad) { streak = pick('st_bogeys', sv, STREAK.bogeyRun); res = { ...res, mood: 'neutral' }; }
    if (streak) return withExtra(res, streak);
    if (d < 0 && R.jokeStep.gulls === 2 && chance(0.3)) return withExtra(res, jokeLine('gulls'));
    return res;
  }

  // ---- roundSummary ----------------------------------------------------------
  function roundSummary(ctx = {}) {
    const name = ctx.stats && ctx.stats.playerName;
    const close = isColin(name) && chance(0.6) ? pick('colinSummary', {}, COLIN.summary) : null;
    let res = roundSummaryBase(ctx, close);
    if (close && (res.text.match(/colin/gi) || []).length > 1) res = roundSummaryBase(ctx);
    return res;
  }

  // ---- personalBest ------------------------------------------------------------
  // { kind: 'round'|'hole'|'drive', value, playerName, previous?, holeNumber? }
  //   round: value = total strokes (previous = old best); hole: value = strokes on that hole; drive: value = yards.
  function personalBest({ kind = 'round', value, playerName, previous, holeNumber } = {}) {
    const v = { name: playerName, value: value !== undefined ? Math.round(value) : undefined, previous, nth: holeNumber ? ordinal(holeNumber) : undefined };
    if (isColin(playerName) && chance(0.35)) return { text: pick('colinPB', v, COLIN.pb), mood: 'delighted' };
    let text = '';
    if (kind === 'round' && typeof previous === 'number' && typeof value === 'number' && previous > value) text = pick('pb_roundUp', { ...v, diff: previous - value }, PERSONAL_BEST.roundImproved);
    if (!text) text = pick('pb_' + kind, v, PERSONAL_BEST[kind] || PERSONAL_BEST.generic);
    if (!text) text = pick('pb_generic', v, PERSONAL_BEST.generic) || 'A personal best! Well played.';
    return { text, mood: 'delighted' };
  }

  // ---- greeting (title screen) --------------------------------------------------
  // { playerName?, timeOfDay?: 'morning'|'afternoon'|'evening'|'night' | hour 0-23 | Date, lastRound?: { totalStrokes, par } | number }
  function greeting({ playerName, timeOfDay, lastRound } = {}) {
    const tod = timeOfDayWord(timeOfDay);
    const v = { name: playerName };
    let text = '';
    if (isColin(playerName) && chance(0.5)) text = pick('colinGreet', v, COLIN.greeting.filter((l) => tod === 'morning' || !/Mornin/.test(l)));
    if (!text) text = playerName ? pick('gr_' + tod, v, GREETING[tod]) : pick('gr_anon', v, GREETING.anon);
    const last = typeof lastRound === 'number' ? lastRound : lastRound && lastRound.totalStrokes;
    if (last) {
      const good = lastRound && typeof lastRound.par === 'number' && last - lastRound.par <= 5;
      text = join(text, pick(good ? 'gr_lastGood' : 'gr_lastAny', { last }, good ? GREETING.lastRoundGood : GREETING.lastRoundAny));
    }
    return { text, mood: 'happy' };
  }

  // ---- first-time tips -----------------------------------------------------------
  /** One-off tip for a first-round event (see FIRST_TIME_TIPS); returns null once used or unknown. */
  function firstTimeTip(event) {
    const t = FIRST_TIME_TIPS[event];
    if (!t || tipsSeen.has(event)) return null;
    tipsSeen.add(event);
    return { text: t.text, mood: t.mood };
  }

  return {
    name: CADDIE_NAME, holeIntro, clubAdvice, windRead, greenRead, shotReaction, holeOutReaction, roundSummary,
    personalBest, greeting, firstTimeTip, resetRound, _pools: P,
  };
}

function hazardLabel(type) {
  const t = String(type || '').toLowerCase();
  if (t === 'bunker') return 'pot bunker';
  if (t === 'gorse') return 'gorse';
  if (t === 'beach' || t === 'water') return 'beach';
  if (t === 'oob') return 'out of bounds';
  if (t === 'deep_rough' || t === 'dune') return 'dunes';
  return t || '';
}
function aOrAn(label) { return /^[aeiou]/.test(label) ? 'an ' + label : 'a ' + label; }

export default createCaddie;

export { TUTORIAL_STEPS, FIRST_TIME_TIPS } from './tutorial.js';
export { holeNotesFor } from './hole-notes.js';
