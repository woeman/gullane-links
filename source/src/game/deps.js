// Adapter between the game and the other engineers' modules.
// Each dependency is loaded from its real module when that file exists and exports what the contract
// promises; otherwise (or with ?stubs=world,physics,caddie,audio) the stand-in in ./stubs is used.
// To force a stub permanently, set FORCE_STUB.<area> = true below.
import * as stubSurf from './stubs/surfaces.js';
import * as stubWorld from './stubs/world.js';
import * as stubPhys from './stubs/physics.js';
import * as stubCaddie from './stubs/caddie.js';
import * as stubPortrait from './stubs/portrait.js';
import * as stubAudio from './stubs/audio.js';
import * as stubNotes from './stubs/hole-notes.js';

export const FORCE_STUB = { world: false, physics: false, caddie: false, audio: false };

// import.meta.glob only lists files that exist, so a missing module never breaks the build.
const REAL = import.meta.glob([
  '../world/surfaces.js', '../world/course-world.js', '../world/practice-worlds.js',
  '../physics/clubs.js', '../physics/ball.js',
  '../caddie/caddie.js', '../caddie/portrait.js', '../caddie/hole-notes.js',
  '../audio/audio.js',
]);

const WANT = {
  world: [['../world/surfaces.js', stubSurf, ['SURF']], ['../world/course-world.js', stubWorld, ['buildCourseWorld', 'configureRenderer']],
    ['../world/practice-worlds.js', stubWorld, ['buildRangeWorld', 'buildPuttingGreenWorld']]],
  physics: [['../physics/clubs.js', stubPhys, ['BAG', 'suggestClub', 'playsLike']],
    ['../physics/ball.js', stubPhys, ['simulateShot', 'simulatePutt', 'previewPutt', 'puttPowerFor', 'previewShotLanding']]],
  caddie: [['../caddie/caddie.js', stubCaddie, ['CADDIE_NAME', 'createCaddie', 'TUTORIAL_STEPS', 'FIRST_TIME_TIPS']], ['../caddie/portrait.js', stubPortrait, ['caddiePortraitSVG', 'setPortraitImages', 'getPortrait']],
    ['../caddie/hole-notes.js', stubNotes, ['getHoleNote', 'holeNotesFor']]],
  audio: [['../audio/audio.js', stubAudio, ['audio', 'strikeSoundFor']]],
};

export const deps = {};
export const depSources = {}; // export name -> 'real' | 'stub'
export const stubs = { ...stubSurf, ...stubWorld, ...stubPhys, ...stubCaddie, ...stubPortrait, ...stubAudio };

export async function loadDeps() {
  const q = new URLSearchParams(location.search).get('stubs');
  const forced = new Set((q || '').split(',').filter(Boolean));
  if (q === 'all') ['world', 'physics', 'caddie', 'audio'].forEach((a) => forced.add(a));
  for (const [area, list] of Object.entries(WANT)) {
    for (const [path, stub, names] of list) {
      let mod = null;
      if (!FORCE_STUB[area] && !forced.has(area) && REAL[path]) {
        try { mod = await REAL[path](); } catch (e) { console.warn(`[deps] ${path} failed to load, using stub`, e); }
      }
      for (const n of names) {
        if (mod && mod[n] !== undefined) { deps[n] = mod[n]; depSources[n] = 'real'; }
        else { deps[n] = stub[n]; depSources[n] = 'stub'; }
      }
    }
  }
  // portrait: accept getPortrait(mood) or caddiePortraitSVG(mood)
  if (!deps.getPortrait) deps.getPortrait = (m) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(deps.caddiePortraitSVG(m));
  // a real world without SURF export still needs consistent constants
  if (!deps.SURF) deps.SURF = stubSurf.SURF;
  // Keep physics & clubs from the same side: mixing a real ball.js with stub clubs would be odd.
  const summary = {};
  for (const [area, list] of Object.entries(WANT)) {
    const names = list.flatMap((l) => l[2]); const real = names.filter((n) => depSources[n] === 'real').length;
    summary[area] = real === names.length ? 'real' : real === 0 ? 'stub' : `partial (${real}/${names.length})`;
  }
  console.info('[deps]', summary);
  return summary;
}

// Calls a real dependency, falling back to the stub implementation if it throws.
const warned = new Set();
export function safeCall(name, ...args) {
  try { return deps[name](...args); } catch (e) {
    if (depSources[name] !== 'real' || !stubs[name]) throw e;
    if (!warned.has(name)) { warned.add(name); console.warn(`[deps] real ${name} threw, falling back to stub`, e); }
    return stubs[name](...args);
  }
}
