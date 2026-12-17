using System;
using UnityEngine;

namespace GullaneLinks.Physics
{
    /// <summary>
    /// Exact surface constants ported from Gullane Links (source/src/physics/surf.js).
    /// Keep string names synced with Data/Physics/clubs.json and physics-constants.json.
    /// </summary>
    public enum GolfSurface
    {
        Tee,
        Fairway,
        Fringe,
        Green,
        Rough,
        DeepRough,
        Bunker,
        Gorse,
        Dune,
        Beach,
        Water,
        Path,
        Oob
    }

    [Serializable]
    public struct SurfacePhysicsParams
    {
        public GolfSurface surface;
        public float restitution;      // e: normal restitution
        public float slidingFriction;  // mu: sliding friction at impact
        public float rollingResist;    // roll: decel = roll * g
        public float grassDrag;        // drag: decel += drag * v (shots only on green)
        public float craterScale;      // Penner turf softness crater angle scale
        public bool greenBite;         // high-spin check/spin-back on receptive greens
        public bool stopOnContact;     // water / gorse immediate stop
    }

    [Serializable]
    public struct ClubSpec
    {
        public string id;
        public string name;
        public string shortName;
        public string kind;            // wood | hybrid | iron | wedge | putter
        public float loftDeg;
        public float launchDeg;
        public float spinRpm;
        public float ballSpeedMps;
        public float carryYds;
        public float totalYds;
    }
}
