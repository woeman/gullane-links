// STUB caddie (contract: src/caddie/caddie.js). A handful of lines; the caddie agent's module replaces it.
export const CADDIE_NAME = 'Hamish';
const pick = (rng, a) => a[Math.floor(rng() * a.length)];
export function createCaddie({ rng = Math.random } = {}) {
  return {
    holeIntro: ({ hole, holeYards, playerName }) => ({ mood: 'neutral', text: `Hole ${hole.number}, ${hole.name}. Par ${hole.par}, ${holeYards} yards. ${pick(rng, ['Nice and smooth now.', 'Let\'s see a bonnie one.', 'Fairway first, aye?'])}` }),
    clubAdvice: ({ club, playsLikeYds }) => ({ mood: 'thinking', text: `${Math.round(playsLikeYds)} yards playing. I'd take the ${club.name}.` }),
    windRead: ({ wind }) => ({ mood: 'thinking', text: wind.speed > 7 ? 'Wind\'s fair howling. Keep it low.' : 'Just a wee breeze.' }),
    greenRead: ({ breakDir, uphill }) => ({ mood: 'thinking', text: `${breakDir === 'straight' ? 'Looks dead straight' : `Breaks a touch ${breakDir}`}, ${uphill ? 'uphill, give it a rap' : 'downhill, gentle now'}.` }),
    shotReaction: ({ result, lieAfter }) => {
      if (result.holed) return { mood: 'delighted', text: 'In the hole! Magic!' };
      if (lieAfter === 'water' || lieAfter === 'beach' || lieAfter === 'oob') return { mood: 'wince', text: pick(rng, ['Ach, that\'s a wet one.', 'Oh dear. We\'ll take a drop.']) };
      if (lieAfter === 'green') return { mood: 'happy', text: pick(rng, ['On the dance floor!', 'Bonnie shot.']) };
      if (lieAfter === 'fairway') return { mood: 'happy', text: pick(rng, ['Right down the middle.', 'That\'ll do nicely.']) };
      if (lieAfter === 'bunker') return { mood: 'wince', text: 'In the sand. Nae bother, we\'ll splash out.' };
      return { mood: 'neutral', text: pick(rng, ['We can work wi\' that.', 'No\' the worst.']) };
    },
    holeOutReaction: ({ strokes, par, playerName }) => {
      const d = strokes - par;
      const t = d <= -2 ? 'Eagle! Unbelievable!' : d === -1 ? `Birdie! Well played, ${playerName}.` : d === 0 ? 'A solid par.' : d === 1 ? 'Bogey. Plenty of golf left.' : 'Ach, let\'s forget that one.';
      return { mood: d < 0 ? 'delighted' : d === 0 ? 'happy' : 'neutral', text: t };
    },
    roundSummary: ({ totalStrokes, par }) => ({ mood: 'happy', text: `${totalStrokes} strokes. ${totalStrokes - par <= 0 ? 'A grand round!' : 'A fine day on the links.'} Time for a wee dram.` }),
    greeting: ({ playerName } = {}) => ({ mood: 'happy', text: `Morning${playerName ? `, ${playerName}` : ''}! Grand day for it. Shall we play?` }),
    personalBest: ({ kind, value } = {}) => ({ mood: 'delighted', text: kind === 'drive' ? `${value} yards! Your longest yet.` : 'A new personal best! Well played.' }),
    firstTimeTip: (() => { const seen = new Set(); return (ev) => { if (seen.has(ev) || !FIRST_TIME_TIPS[ev]) return null; seen.add(ev); return FIRST_TIME_TIPS[ev]; }; })(),
    resetRound: () => {},
  };
}

// Minimal stand-ins for src/caddie/tutorial.js
export const TUTORIAL_STEPS = [
  { id: 'welcome', mood: 'happy', action: 'tap', text: "Welcome! I'm Hamish. Let's hit a few balls." },
  { id: 'aim', mood: 'neutral', action: 'aim', hint: 'aim', text: 'Drag sideways to aim.' },
  { id: 'swing_flick', mood: 'thinking', action: 'swing', hint: 'swing', text: 'Pull down, then flick straight up to swing.' },
  { id: 'putting', mood: 'thinking', action: 'putt', hint: 'puttLine', text: 'Now a putt: pull back gently and flick.' },
  { id: 'sendoff', mood: 'delighted', action: 'tap', text: "That's it. Let's play!" },
];
export const FIRST_TIME_TIPS = {
  bunker: { mood: 'thinking', text: 'A pot bunker! Take the sand wedge and just get it out.' },
  putt: { mood: 'thinking', text: 'First putt: pull back gently and flick. Pace first.' },
  penalty: { mood: 'neutral', text: 'One penalty shot and a drop. Shake it off.' },
};
