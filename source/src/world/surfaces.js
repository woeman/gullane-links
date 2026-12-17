// Shared surface (lie) constants. Owned by the terrain agent; imported by physics, gameplay and caddie.
export const SURF = { TEE:'tee', FAIRWAY:'fairway', FRINGE:'fringe', GREEN:'green', ROUGH:'rough',
  DEEP_ROUGH:'deep_rough', BUNKER:'bunker', GORSE:'gorse', DUNE:'dune', BEACH:'beach', WATER:'water',
  PATH:'path', OOB:'oob' };

export const PENALTY_SURFACES = new Set([SURF.WATER, SURF.BEACH, SURF.OOB]);
export const isPenaltySurface = (s) => PENALTY_SURFACES.has(s);
