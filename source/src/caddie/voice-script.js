// What Hamish SAYS for a line of bubble text.
//
//   toClips(text, { names }) -> ['Birdie, Colin!', 'About a hundred and fifty yards.', ...]
//
// Hamish's voice is recorded, so every phrase he can say exists as a clip (see voice.js and tools/voice/). The bubble shows
// exact numbers; out loud he rounds them like a real caddie ("about a hundred and fifty yards"), or leaves out figures that
// are already on screen. Each returned string is one recorded clip. tools/voice/list-lines.mjs runs every line in the game
// through this file to make the recording list, so new or edited lines only need a re-record (see tools/voice/README.md).

const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
  'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth',
  'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth'];

/** 152 -> 'a hundred and fifty-two'. Whole numbers 1..999. */
export function numWords(n) {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
  const h = Math.floor(n / 100), r = n % 100;
  return (h === 1 ? 'a' : ONES[h]) + ' hundred' + (r ? ' and ' + numWords(r) : '');
}

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const near = (n, step) => Math.round(n / step) * step;

const roundYards = (n) => (n <= 10 ? Math.max(1, n) : clamp(n < 100 ? near(n, 5) : near(n, 10), 10, 600));
const yards = (n) => { const r = roundYards(+n); return r === 1 ? 'Just a yard.' : r <= 10 ? `${cap(numWords(r))} yards.` : `About ${numWords(r)} yards.`; };
const plays = (n) => `It's playing about ${numWords(clamp(near(+n, 10), 10, 600))}.`;
const bigYards = (n) => `${cap(numWords(clamp(near(+n, 10), 10, 450)))} yards!`;
const roundFeet = (n) => (n <= 20 ? Math.max(1, n) : clamp(n < 60 ? near(n, 5) : near(n, 10), 20, 150));
const ft = (n) => (n === 1 ? 'One foot' : `${cap(numWords(n))} feet`);
const feet = (n) => `${ft(roundFeet(+n))}.`;
const closeFeet = (n) => `${ft(clamp(+n, 1, 11))}!`;
const shots = (n) => (+n >= 2 && +n <= 130 ? [`${cap(numWords(+n))} shots.`] : []);
const toPar = (s) => {
  if (/^level/.test(s)) return ['Level par.'];
  const m = /^(\d+) (under|over)/.exec(s);
  return m && +m[1] <= (m[2] === 'over' ? 40 : 12) ? [`${cap(numWords(+m[1]))} ${m[2]}.`] : [];
};
const nth = (n) => `The ${ORD[+n] || 'next'}`;
const aimYards = (n) => numWords(n <= 3 ? 3 : clamp(near(+n, 5), 5, 40));

// [pattern over one sentence, (match) => clips]. First match wins.
const N = '(\\d+)', ND = '(\\d+)(?:st|nd|rd|th)';
const R = (src, fn) => [new RegExp('^' + src + '$'), fn];
const RULES = [
  // hole intro headers (the yardage is on screen, so he skips it)
  R(`${N} yards, par ${N}\\.`, (m) => [`Par ${numWords(+m[2])}.`]),
  R(`Par ${N}(?:,| and) ${N} yards\\.`, (m) => [`Par ${numWords(+m[1])}.`]),
  R(`Right, the ${ND}: par ${N}, ${N} yards\\.`, (m) => [`${nth(m[1])}.`, `Par ${numWords(+m[2])}.`]),
  R(`Here we go, the 1st\\.`, () => ['Here we go, the first.']),
  R(`Your best ever on the ${ND}!`, () => ['Your best ever on this hole!']),
  R(`Best score yet on the ${ND}\\.`, () => ['Best score yet on this hole.']),
  R(`(?:Right, the|Right, \\w+, the|On to the|The) ${ND}(?:, ${N} yards)?\\.`, (m) => [`${nth(m[1])}.`]),
  R(`(?:Right, the|On to the|The) ${ND}[,:] ([^,.:\\d]+)(?:, ${N} yards)?\\.`, (m) => [`${nth(m[1])}, ${m[2]}.`]),
  R(`([^,.:\\d]+), the ${ND}\\.`, (m) => [`${nth(m[2])}, ${m[1]}.`]),

  // wind (the mph is on screen)
  R(`(?:About |That's |Lovely, |Crosswind, )?${N} mph,? (.+)\\.`, (m) => [`Wind's ${m[2]}.`]),
  R(`Wind's (.+?),? (?:at )?${N} mph(?: or so)?\\.`, (m) => [`Wind's ${m[1]}.`]),
  R(`Wind(?:'s)? ${N} mph (.+)\\.`, (m) => [`Wind's ${m[2]}.`]),
  R(`(.+?),(?: about)? ${N} mph\\.`, (m) => [`Wind's ${m[1][0].toLowerCase() + m[1].slice(1)}.`]),

  // yardages
  R(`${N} yards but playing more like ${N}\\.`, (m) => [plays(m[2])]),
  R(`It's ${N} on the card, playing ${N}\\.`, (m) => [plays(m[2])]),
  R(`${N} yards, plays ${N} with all that\\.`, (m) => [plays(m[2])]),
  R(`${N} yards, but it'll play about ${N}\\.`, (m) => [plays(m[2])]),
  R(`${N} on the card, plays ${N}\\.`, (m) => [plays(m[2])]),
  R(`${N} yards, playing ${N}\\.`, (m) => [plays(m[2])]),
  R(`Call it ${N} yards, no' ${N}\\.`, (m) => [plays(m[1])]),
  R(`Plays shorter, about ${N}\\.`, (m) => ['Plays shorter.', plays(m[1])]),
  R(`Short grass, ${N} to go\\.`, (m) => ['Short grass.', yards(m[1])]),
  R(`${N} yards, still in it\\.`, (m) => [yards(m[1]), 'Still in it.']),
  R(`On the short grass, ${N} yards\\.`, (m) => ['On the short grass.', yards(m[1])]),
  R(`(?:I make it |Aye, )?${N}(?: yards)?(?: to the pin| left| from here| to go| left to the flag)?\\.`, (m) => [yards(m[1])]),
  R(`${N} yards, so think of it as a long putt\\.`, (m) => [yards(m[1]), 'Think of it as a long putt.']),
  R(`About ${N} to go\\.`, (m) => [yards(m[1])]),
  R(`${N} yards down the middle\\.`, (m) => [bigYards(m[1]), 'Down the middle.']),
  R(`That's ${N} yards and bang on the fairway\\.`, (m) => [bigYards(m[1]), 'Bang on the fairway.']),
  R(`${N} yards and on the short grass\\.`, (m) => [bigYards(m[1]), 'On the short grass.']),
  R(`${N} yards, sitting pretty\\.`, (m) => [bigYards(m[1]), 'Sitting pretty.']),
  R(`${N} yards(?:!|, lovely\\.| and smiling\\.)`, (m) => [bigYards(m[1])]),
  R(`Holed it from ${N} yards!`, () => ['Holed it!']),
  R(`New longest drive, ${N} yards\\.`, (m) => ['New longest drive!', bigYards(m[1])]),

  // aim, hazards
  R(`(?:Aim|Start it|Allow) ${N} yards (left|right)(?: of the flag| for the wind)?\\.`, (m) => [`Start it about ${aimYards(+m[1])} yards ${m[2]}.`]),
  R(`(?:Mind the|Watch for the) (.+?),?(?: at about)? ${N} yards(?: out)?\\.`, (m) => [`Mind the ${m[1]}.`]),
  R(`There's an? (.+) out at ${N}\\.`, (m) => [`Mind the ${m[1]}.`]),

  // greens
  R(`${N} feet, straight in\\.`, (m) => [feet(m[1]), 'Straight in.']),
  R(`It's straight, ${N} feet\\.`, (m) => ["It's straight.", feet(m[1])]),
  R(`${N} feet, roll it in\\.`, (m) => [feet(m[1]), 'Roll it in.']),
  R(`Short one, ${N} feet\\.`, (m) => ['Short one.', feet(m[1])]),
  R(`${N} feet, moves (left|right)\\.`, (m) => [feet(m[1]), `Moves ${m[2]}.`]),
  R(`(Borrow .+ on the (?:left|right)), ${N} feet\\.`, (m) => [`${m[1]}.`, feet(m[2])]),
  R(`${N} feet for a birdie chance\\.`, (m) => [feet(m[1]), 'Birdie chance, this.']),
  R(`Plenty of time, ${N} feet\\.`, (m) => ['Plenty of time.', feet(m[1])]),
  R(`${N} feet coming back\\.`, (m) => [feet(m[1]), 'Coming back.']),
  R(`(?:That's |Inside )?${N} feet(?:!| from the stick\\.)`, (m) => [closeFeet(m[1])]),
  R(`Pin high and ${N} feet\\.`, (m) => ['Pin high!', closeFeet(m[1])]),
  R(`From ${N} feet!`, () => ['From all the way back there!']),
  R(`(?:Just |That's |Inside )?${N} feet(?: away, nice| away| left)?\\.`, (m) => [feet(m[1])]),

  // scores and summaries
  R(`${N} shots, (.+)\\.`, (m) => [...shots(m[1]), ...toPar(m[2])]),
  R(`Not bad at all on a links, ${N} shots\\.`, (m) => ['Not bad at all on a links.', ...shots(m[1])]),
  R(`Personal best, ${N} shots\\.`, (m) => ['Personal best!', ...shots(m[1])]),
  R(`${N}, beating your old best of ${N}!`, (m) => [...shots(m[1]), 'That beats your old best!']),
  R(`Personal best by ${N}!`, () => ['Personal best!']),
  R(`${N}(?: shots)?[.!]`, (m) => shots(m[1])),
  R(`Only ${N} putts\\.`, () => ['No\' many putts today.']),
  R(`Putter was hot, ${N} putts\\.`, () => ['Putter was hot.']),
  R(`(?:Hit )?${N} of ${N} fairways\\.`, () => ['Plenty of fairways.']),
  R(`${N} greens in regulation\\.`, () => ['Plenty of greens in regulation.']),
  R(`(?:And )?${N} birdies(?: in there too!|\\.)`, () => ['And a few birdies in there too!']),
  R(`That's ${N} in a row\\.`, () => ["That's another one in a row."]),
  R(`${N} pars on the bounce\\.`, () => ['Pars on the bounce.']),
];

// "Last time ye shot 85" and the line after it only make sense with the number, so they stay in the bubble.
const NUMBER_CHAT = /(?:Last time out ye shot|That \d+ last time was|Last time ye shot|I've been thinking about that) ?.*$/;

const isColin = (name) => /^\s*colin\b/i.test(String(name || ''));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Only "Colin" is recorded. Anyone else's name is shown in the bubble and left out of the speech. */
function speakName(text, name) {
  name = String(name || '').trim();
  if (!name || name === 'Colin' || !text.includes(name)) return text;
  const n = esc(name);
  if (isColin(name)) return text.replace(new RegExp(n, 'g'), 'Colin');
  return text
    .replace(new RegExp(`(^|[.!?] )${n}, (\\w)`, 'g'), (m, a, b) => a + b.toUpperCase())
    .replace(new RegExp(`(^|[.!?] )${n}[.!?] ?`, 'g'), '$1')
    .replace(new RegExp(`,? ${n}(?=[,.!?]|$)`, 'g'), '');
}

/** Split bubble text into sentences. (No regex lookbehind: iPhones before iOS 16.4 can't parse it.) */
export function splitSentences(text) {
  const t = String(text || ''), out = [];
  const re = /[.!?]+ +(?=[A-Z0-9'"])/g;
  let start = 0, m;
  while ((m = re.exec(t))) {
    const end = m.index + m[0].trimEnd().length;
    if (/\bNo\.$/.test(t.slice(start, end)) && /\d/.test(t[re.lastIndex])) continue; // "the No. 1"
    out.push(t.slice(start, end)); start = re.lastIndex;
  }
  out.push(t.slice(start));
  return out.map((s) => s.trim()).filter(Boolean);
}

/** The recorded phrases, in order, that speak this line. */
export function toClips(text, { playerName, names = [playerName] } = {}) {
  const t = names.reduce(speakName, String(text || '')).replace(/[‘’]/g, "'").replace(NUMBER_CHAT, '');
  const out = [];
  for (const s of splitSentences(t)) {
    const rule = /\d/.test(s) ? RULES.find(([re]) => re.test(s)) : null;
    const clips = rule ? rule[1](rule[0].exec(s)) : [s];
    for (const c of clips) if (c && c !== out[out.length - 1]) out.push(c);
  }
  return out;
}

/** Short stable id for a phrase (FNV-1a, base 36). */
export function clipId(phrase) {
  let h = 0x811c9dc5;
  for (let i = 0; i < phrase.length; i++) { h ^= phrase.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
