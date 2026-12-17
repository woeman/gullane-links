// STUB audio (contract: src/audio/audio.js): silent.
let muted = false;
export const audio = { init() {}, setMuted(b) { muted = !!b; }, isMuted: () => muted, setVolume() {}, setAmbience() {}, play() {} };
export function strikeSoundFor(club) { const id = club?.id || club; return id === 'PT' ? 'strike_putt' : ['DR', '3W', '5W'].includes(id) ? 'strike_driver' : ['PW', 'GW', 'SW', 'LW'].includes(id) ? 'strike_wedge' : 'strike_iron'; }
