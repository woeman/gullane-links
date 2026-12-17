// Local mirror of the shared surface constants (src/world/surfaces.js, owned by the terrain agent).
// The string values are the contract, so physics compares strings and never needs the world module,
// which keeps physics testable in Node before/without the terrain code.
export const SURF = {
  TEE: 'tee', FAIRWAY: 'fairway', FRINGE: 'fringe', GREEN: 'green', ROUGH: 'rough',
  DEEP_ROUGH: 'deep_rough', BUNKER: 'bunker', GORSE: 'gorse', DUNE: 'dune', BEACH: 'beach', WATER: 'water',
  PATH: 'path', OOB: 'oob',
};
