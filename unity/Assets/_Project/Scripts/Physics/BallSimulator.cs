using System;
using System.Collections.Generic;
using UnityEngine;

namespace GullaneLinks.Physics
{
    public enum GolfMode { Relaxed, Pro }

    public enum ShotEventType { Land, Bounce, Splash, Sand, Tree, Flag, Holed, Rest }

    public struct ShotFrame
    {
        public float time;
        public Vector3 position;
    }

    public struct ShotEvent
    {
        public float time;
        public ShotEventType type;
        public Vector3 position;
        public GolfSurface surface;
    }

    public struct WindState
    {
        /// <summary>Radians yaw the wind blows TOWARD (0 = north/-z in web coords, +clockwise).</summary>
        public float dirRad;
        /// <summary>Wind speed at 10 m reference height in m/s.</summary>
        public float speedMps;
    }

    public interface IGolfWorldQuery
    {
        float HeightAt(float x, float z);
        Vector3 NormalAt(float x, float z);
        GolfSurface SurfaceAt(float x, float z);
        float WindExposureAt(float x, float z);
    }

    public sealed class ShotResult
    {
        public List<ShotFrame> Frames = new List<ShotFrame>(256);
        public List<ShotEvent> Events = new List<ShotEvent>(16);
        public Vector3 Landing;
        public Vector3 Rest;
        public GolfSurface RestSurface;
        public float CarryYds;
        public float TotalYds;
        public float ApexM;
        public float FlightTime;
        public float Duration;
        public bool Holed;
        public bool HitFlagstick;
        public bool LipOut;
        public string Penalty; // "water" | "beach" | "oob" | "lost" | null
    }

    /// <summary>
    /// Deterministic 240 Hz golf ball simulator ported verbatim from Gullane Links (source/src/physics/ball.js).
    /// Covers Heun (RK2) flight with drag + Magnus lift + log wind profile, Penner turf-crater bounce + green bite,
    /// Stimp ~10 putting roll, flagstick collisions, cup capture, and lip-outs.
    /// </summary>
    public static class BallSimulator
    {
        public const float BallRadiusM = 0.02135f;
        public const float BallMassKg = 0.04593f;
        public const float AirDensity = 1.225f;
        public const float Gravity = 9.81f;
        public const float FixedDt = 1f / 240f;
        public const int FrameEvery = 4; // 60 fps output frames
        public const float MaxSimTime = 25f;
        public const float SpinTau = 25f;
        public const float WindRefHeight = 10f;
        public const float WindZ0 = 0.03f;
        public const float CupRadiusM = 0.054f;
        public const float FlagHeightM = 2.13f;
        public const float FlagRadiusM = 0.0127f;
        public const float StopSpeed = 0.015f;
        public const float SettleSpeed = 0.3f;
        public const float LiftK = 1.35f;
        public const float DefaultMaxPuttM = 25f;

        private const float RpmToRad = Mathf.PI / 30f;
        private static readonly float KAero = 0.5f * AirDensity * Mathf.PI * BallRadiusM * BallRadiusM / BallMassKg;
        private static readonly float WindLogRef = Mathf.Log((WindRefHeight + WindZ0) / WindZ0);

        public static SurfacePhysicsParams GetSurfaceParams(GolfSurface s) => s switch
        {
            GolfSurface.Tee       => new SurfacePhysicsParams { surface = s, restitution = 0.40f, slidingFriction = 0.50f, rollingResist = 0.090f, grassDrag = 0.50f, craterScale = 0.60f },
            GolfSurface.Fairway   => new SurfacePhysicsParams { surface = s, restitution = 0.45f, slidingFriction = 0.50f, rollingResist = 0.085f, grassDrag = 0.35f, craterScale = 0.80f },
            GolfSurface.Path      => new SurfacePhysicsParams { surface = s, restitution = 0.55f, slidingFriction = 0.30f, rollingResist = 0.060f, grassDrag = 0.10f, craterScale = 0.10f },
            GolfSurface.Fringe    => new SurfacePhysicsParams { surface = s, restitution = 0.32f, slidingFriction = 0.50f, rollingResist = 0.130f, grassDrag = 0.60f, craterScale = 0.80f },
            GolfSurface.Green     => new SurfacePhysicsParams { surface = s, restitution = 0.30f, slidingFriction = 0.60f, rollingResist = 0.056f, grassDrag = 0.30f, craterScale = 1.10f, greenBite = true },
            GolfSurface.Rough     => new SurfacePhysicsParams { surface = s, restitution = 0.20f, slidingFriction = 0.70f, rollingResist = 0.380f, grassDrag = 1.50f, craterScale = 0.90f },
            GolfSurface.Oob       => new SurfacePhysicsParams { surface = s, restitution = 0.20f, slidingFriction = 0.70f, rollingResist = 0.380f, grassDrag = 1.50f, craterScale = 0.90f },
            GolfSurface.DeepRough => new SurfacePhysicsParams { surface = s, restitution = 0.08f, slidingFriction = 0.90f, rollingResist = 1.400f, grassDrag = 4.00f, craterScale = 1.20f },
            GolfSurface.Dune      => new SurfacePhysicsParams { surface = s, restitution = 0.10f, slidingFriction = 0.85f, rollingResist = 1.000f, grassDrag = 3.00f, craterScale = 1.20f },
            GolfSurface.Bunker    => new SurfacePhysicsParams { surface = s, restitution = 0.04f, slidingFriction = 0.95f, rollingResist = 3.000f, grassDrag = 6.00f, craterScale = 2.00f },
            GolfSurface.Beach     => new SurfacePhysicsParams { surface = s, restitution = 0.04f, slidingFriction = 0.95f, rollingResist = 3.000f, grassDrag = 6.00f, craterScale = 2.00f },
            GolfSurface.Gorse     => new SurfacePhysicsParams { surface = s, restitution = 0.00f, slidingFriction = 1.00f, rollingResist = 9.000f, grassDrag = 9.00f, craterScale = 0.00f, stopOnContact = true },
            GolfSurface.Water     => new SurfacePhysicsParams { surface = s, restitution = 0.00f, slidingFriction = 1.00f, rollingResist = 9.000f, grassDrag = 9.00f, craterScale = 0.00f, stopOnContact = true },
            _                     => new SurfacePhysicsParams { surface = GolfSurface.Rough, restitution = 0.20f, slidingFriction = 0.70f, rollingResist = 0.380f, grassDrag = 1.50f, craterScale = 0.90f }
        };

        public static float PowerToSpeedFactor(float power)
        {
            float p = Mathf.Clamp(power, 0f, 1.05f);
            if (p <= 1f) return 0.18f + 0.82f * Mathf.Pow(p, 0.78f);
            return 1f + (p - 1f) * 0.5f;
        }

        public static float EffectiveAccuracy(float accuracy, GolfMode mode)
        {
            float a = Mathf.Clamp(accuracy, -1f, 1f);
            if (mode == GolfMode.Pro) return a;
            float h = a * 0.7f;
            return Mathf.Sign(h) * (Mathf.Abs(h) - 0.3f * h * h);
        }

        public static (float speed, float spin, float launchDeg) LieEffect(ClubSpec club, GolfSurface lie, GolfMode mode)
        {
            float speed = 1f, spin = 1f, launch = 0f;
            string k = club.kind ?? "iron";
            string id = club.id ?? "7i";
            switch (lie)
            {
                case GolfSurface.Fairway:
                    if (id == "DR") { speed = 0.96f; launch = -2f; spin = 1.1f; }
                    break;
                case GolfSurface.Rough:
                case GolfSurface.Oob:
                    speed = k == "wood" ? 0.84f : k == "hybrid" ? 0.87f : k == "wedge" ? 0.90f : 0.87f;
                    spin = k == "wood" ? 0.80f : k == "hybrid" ? 0.70f : 0.60f;
                    launch = -0.5f;
                    break;
                case GolfSurface.DeepRough:
                case GolfSurface.Dune:
                    speed = k == "wedge" ? 0.72f : k == "iron" ? 0.68f : k == "hybrid" ? 0.62f : 0.52f;
                    spin = 0.60f; launch = -1.5f;
                    break;
                case GolfSurface.Bunker:
                case GolfSurface.Beach:
                    if (id == "SW" || id == "LW") { speed = 0.85f; spin = 0.75f; launch = 1.5f; }
                    else if (k == "wedge") { speed = 0.80f; spin = 0.70f; launch = 0.5f; }
                    else if (id == "9i" || id == "8i" || id == "7i") { speed = 0.65f; spin = 0.60f; launch = -2f; }
                    else if (k == "iron") { speed = 0.50f; spin = 0.60f; launch = -3f; }
                    else if (k == "hybrid") { speed = 0.45f; spin = 0.60f; launch = -3f; }
                    else { speed = 0.35f; spin = 0.60f; launch = -4f; }
                    break;
                case GolfSurface.Gorse:
                case GolfSurface.Water:
                    speed = 0.30f; spin = 0.40f; launch = -4f;
                    break;
            }
            if (mode != GolfMode.Pro)
            {
                const float m = 0.45f;
                speed = 1f - (1f - speed) * m;
                spin = 1f - (1f - spin) * m;
                launch *= m;
            }
            return (speed, spin, launch);
        }

        public static ShotResult SimulateShot(
            IGolfWorldQuery world, Vector3 start, float yawRad, ClubSpec club,
            float power, float accuracy, GolfSurface lie, WindState wind, GolfMode mode,
            Vector3? holePos = null, Vector2 spinControl = default, bool noError = false, bool recordFrames = true)
        {
            if (club.kind == "putter")
                return SimulatePutt(world, start, yawRad, power, DefaultMaxPuttM, holePos, mode, recordFrames);

            bool pro = mode == GolfMode.Pro;
            var le = LieEffect(club, lie, mode);
            float sf = PowerToSpeedFactor(power);
            float speed = club.ballSpeedMps * sf * le.speed;
            float launch = club.launchDeg + le.launchDeg - (1f - Mathf.Min(1f, sf)) * 2f;
            float spinRpm = club.spinRpm * (0.55f + 0.45f * Mathf.Min(1f, sf)) * le.spin;
            float acc = EffectiveAccuracy(accuracy, mode);
            bool woodish = club.kind == "wood" || club.kind == "hybrid";
            float startOff = acc * (woodish ? 7f : 6f) * Mathf.Deg2Rad;
            float tilt = acc * (woodish ? 38f : 32f) * Mathf.Deg2Rad;

            if (pro)
            {
                spinRpm *= 1f + 0.35f * Mathf.Clamp(spinControl.y, -1f, 1f);
                tilt += Mathf.Clamp(spinControl.x, -1f, 1f) * 10f * Mathf.Deg2Rad;
                if (!noError)
                {
                    var rng = new SeededRng(start.x, start.z, yawRad, power, accuracy, club.loftDeg, wind.speedMps, wind.dirRad);
                    speed *= 1f + rng.NextGaussian() * 0.012f;
                    if (lie == GolfSurface.Rough || lie == GolfSurface.DeepRough || lie == GolfSurface.Dune)
                        speed *= 1f + rng.NextGaussian() * (lie == GolfSurface.Rough ? 0.04f : 0.07f);
                    launch += rng.NextGaussian() * 0.6f;
                    spinRpm *= 1f + rng.NextGaussian() * 0.06f;
                    tilt += rng.NextGaussian() * 2f * Mathf.Deg2Rad;
                    startOff += rng.NextGaussian() * 0.8f * Mathf.Deg2Rad;
                }
            }

            float y = yawRad + startOff;
            float dx = Mathf.Sin(y), dz = -Mathf.Cos(y);
            float launchRad = launch * Mathf.Deg2Rad;
            float rx = -dz, rz = dx;
            var axis = new Vector3(Mathf.Cos(tilt) * rx, -Mathf.Sin(tilt), Mathf.Cos(tilt) * rz);
            var vel = new Vector3(speed * Mathf.Cos(launchRad) * dx, speed * Mathf.Sin(launchRad), speed * Mathf.Cos(launchRad) * dz);

            float windScale = pro ? 1f : 0.5f;
            var windXz = new Vector2(Mathf.Sin(wind.dirRad) * wind.speedMps * windScale, -Mathf.Cos(wind.dirRad) * wind.speedMps * windScale);

            return RunSimulation(world, start.x, start.z, vel, true, spinRpm * RpmToRad, axis, windXz, holePos, mode, recordFrames);
        }

        public static ShotResult SimulatePutt(
            IGolfWorldQuery world, Vector3 start, float yawRad, float power, float maxPuttM,
            Vector3? holePos, GolfMode mode, bool recordFrames = true)
        {
            float puttDecel = GetSurfaceParams(GolfSurface.Green).rollingResist * Gravity;
            float speed = Mathf.Sqrt(2f * puttDecel * maxPuttM * Mathf.Clamp(power, 0f, 1.05f));
            float dx = Mathf.Sin(yawRad), dz = -Mathf.Cos(yawRad);
            return RunSimulation(world, start.x, start.z, new Vector3(speed * dx, 0f, speed * dz), false, 0f, Vector3.zero, Vector2.zero, holePos, mode, recordFrames);
        }

        private static float Hypot(float a, float b) => Mathf.Sqrt(a * a + b * b);

        private static float WindProfile(float h)
        {
            float f = Mathf.Log((Mathf.Max(0f, h) + WindZ0) / WindZ0) / WindLogRef;
            return Mathf.Clamp(f, 0.3f, 1f);
        }

        private static ShotResult RunSimulation(
            IGolfWorldQuery world, float sx, float sz, Vector3 vel0, bool isFlight,
            float spin0, Vector3 axis, Vector2 windXz, Vector3? holePos, GolfMode mode, bool recordFrames)
        {
            bool pro = mode == GolfMode.Pro;
            float slopeScale = pro ? 1f : 0.5f;
            float cupR = CupRadiusM * (pro ? 1f : 1.2f);
            float capV = pro ? 1.6f : 2.1f;

            var res = new ShotResult();
            float px = sx, pz = sz;
            float startGround = world.HeightAt(px, pz);
            float ground = startGround;
            float py = ground + BallRadiusM;
            float vx = vel0.x, vy = vel0.y, vz = vel0.z;
            float hv = Mathf.Max(1e-5f, Hypot(vx, vz));
            float shotDx = vx / hv, shotDz = vz / hv;

            bool inAir = isFlight;
            bool hasLanding = false;
            float apex = py;
            float exposure = isFlight ? Mathf.Clamp(world.WindExposureAt(px, pz), 0f, 1.5f) : 1f;
            float pendingBackspin = 0f, csx = 0f, csy = 0f, csz = 0f;
            int bounces = 0;
            bool inCup = false, lipped = false;
            bool useCup = holePos.HasValue;
            float hx = useCup ? holePos.Value.x : 0f;
            float hy = useCup ? holePos.Value.y : 0f;
            float hz = useCup ? holePos.Value.z : 0f;
            GolfSurface restSurface = world.SurfaceAt(px, pz);

            if (recordFrames) res.Frames.Add(new ShotFrame { time = 0f, position = new Vector3(px, py, pz) });

            Vector3 Accel(float y, float vx_, float vy_, float vz_, float gnd, float tt)
            {
                float wf = WindProfile(y - gnd) * exposure;
                float rx = vx_ - windXz.x * wf, ry = vy_, rz = vz_ - windXz.y * wf;
                float s = Mathf.Max(1e-6f, Mathf.Sqrt(rx * rx + ry * ry + rz * rz));
                float w = spin0 * Mathf.Exp(-tt / SpinTau);
                float S = BallRadiusM * w / s;
                float CL = LiftK * (S < 0.3f ? 1.99f * S - 3.25f * S * S : 0.305f);
                float CD = 0.215f + 0.22f * S;
                float cx = axis.y * rz - axis.z * ry;
                float cy = axis.z * rx - axis.x * rz;
                float cz = axis.x * ry - axis.y * rx;
                float cl = Mathf.Max(1e-6f, Mathf.Sqrt(cx * cx + cy * cy + cz * cz));
                float L = KAero * CL * s * s / cl;
                float D = KAero * CD * s;
                return new Vector3(-D * rx + L * cx, -D * ry + L * cy - Gravity, -D * rz + L * cz);
            }

            float t = 0f;
            int step = 0;
            while (t < MaxSimTime)
            {
                step++;
                t = step * FixedDt;
                if (inAir)
                {
                    Vector3 a1 = Accel(py, vx, vy, vz, ground, t - FixedDt);
                    float qy = py + vy * FixedDt;
                    float ux = vx + a1.x * FixedDt, uy = vy + a1.y * FixedDt, uz = vz + a1.z * FixedDt;
                    Vector3 a2 = Accel(qy, ux, uy, uz, ground, t);
                    float ox = px, oz = pz, oh = py - ground - BallRadiusM;
                    px += (vx + ux) * 0.5f * FixedDt;
                    py += (vy + uy) * 0.5f * FixedDt;
                    pz += (vz + uz) * 0.5f * FixedDt;
                    vx += (a1.x + a2.x) * 0.5f * FixedDt;
                    vy += (a1.y + a2.y) * 0.5f * FixedDt;
                    vz += (a1.z + a2.z) * 0.5f * FixedDt;
                    ground = world.HeightAt(px, pz);
                    if (py > apex) apex = py;

                    if (useCup && !res.HitFlagstick && vy < 0f)
                    {
                        float dx = px - hx, dz = pz - hz;
                        float lim = FlagRadiusM + BallRadiusM;
                        if (dx * dx + dz * dz < lim * lim && py - hy < FlagHeightM && py > hy)
                        {
                            res.HitFlagstick = true;
                            vx *= -0.15f; vz *= -0.15f; vy *= 0.5f;
                            res.Events.Add(new ShotEvent { time = t, type = ShotEventType.Flag, position = new Vector3(px, py, pz), surface = GolfSurface.Green });
                        }
                    }

                    float h = py - ground - BallRadiusM;
                    if (h <= 0f)
                    {
                        float frac = oh > 0f ? oh / (oh - h) : 0f;
                        px = ox + (px - ox) * frac;
                        pz = oz + (pz - oz) * frac;
                        ground = world.HeightAt(px, pz);
                        py = ground + BallRadiusM;
                        GolfSurface surf = world.SurfaceAt(px, pz);
                        var sp = GetSurfaceParams(surf);
                        if (!hasLanding)
                        {
                            hasLanding = true;
                            res.Landing = new Vector3(px, py, pz);
                            res.FlightTime = t;
                            res.Events.Add(new ShotEvent { time = t, type = ShotEventType.Land, position = res.Landing, surface = surf });
                        }
                        else
                        {
                            res.Events.Add(new ShotEvent { time = t, type = ShotEventType.Bounce, position = new Vector3(px, py, pz), surface = surf });
                        }

                        if (surf == GolfSurface.Water)
                        {
                            res.Events.Add(new ShotEvent { time = t, type = ShotEventType.Splash, position = new Vector3(px, py, pz), surface = surf });
                            res.Penalty = "water"; restSurface = surf; break;
                        }
                        if (surf == GolfSurface.Gorse)
                        {
                            res.Events.Add(new ShotEvent { time = t, type = ShotEventType.Tree, position = new Vector3(px, py, pz), surface = surf });
                            if (pro) res.Penalty = "lost"; restSurface = surf; break;
                        }
                        if (surf == GolfSurface.Bunker || surf == GolfSurface.Beach)
                            res.Events.Add(new ShotEvent { time = t, type = ShotEventType.Sand, position = new Vector3(px, py, pz), surface = surf });

                        if (useCup)
                        {
                            float dx = px - hx, dz = pz - hz;
                            if (dx * dx + dz * dz < cupR * cupR && Hypot(vx, vz) < (pro ? 4f : 6f))
                            {
                                res.Holed = true; px = hx; pz = hz; py = hy - 0.06f; restSurface = GolfSurface.Green;
                                res.Events.Add(new ShotEvent { time = t, type = ShotEventType.Holed, position = new Vector3(px, py, pz), surface = GolfSurface.Green });
                                if (recordFrames) res.Frames.Add(new ShotFrame { time = t, position = new Vector3(px, py, pz) });
                                break;
                            }
                        }

                        if (bounces == 0)
                        {
                            float w = spin0 * Mathf.Exp(-t / SpinTau);
                            float rpm = w / RpmToRad;
                            float bite = sp.greenBite ? 1f + 0.4f * Mathf.Clamp01((rpm - 6000f) / 2500f) : 1f;
                            pendingBackspin = w * BallRadiusM * bite * Mathf.Sqrt(axis.x * axis.x + axis.z * axis.z);
                        }

                        Vector3 n = world.NormalAt(px, pz);
                        float vn = vx * n.x + vy * n.y + vz * n.z;
                        if (vn < 0f)
                        {
                            float tx = vx - vn * n.x, ty = vy - vn * n.y, tz = vz - vn * n.z;
                            float vt = Mathf.Sqrt(tx * tx + ty * ty + tz * tz);
                            float ux2 = vt > 1e-6f ? tx / vt : 0f, uy2 = vt > 1e-6f ? ty / vt : 0f, uz2 = vt > 1e-6f ? tz / vt : 0f;
                            float spd = Mathf.Sqrt(vn * vn + vt * vt);
                            float inAng = Mathf.Atan2(-vn, vt);
                            float th = Mathf.Clamp(sp.craterScale * 0.27f * (spd / 18.6f) * (inAng / 0.775f), 0f, 0.6f);
                            float c = Mathf.Cos(th), s = Mathf.Sin(th);
                            float enx = c * n.x - s * ux2, eny = c * n.y - s * uy2, enz = c * n.z - s * uz2;
                            float vn2 = vx * enx + vy * eny + vz * enz;
                            float e = sp.restitution * (1f - 0.55f * Mathf.Min(1f, -vn2 / 20f));
                            float vnOut = -e * vn2;
                            float tvx = vx - vn2 * enx, tvy = vy - vn2 * eny, tvz = vz - vn2 * enz;
                            if (pendingBackspin > 0f) { csx = pendingBackspin * ux2; csy = pendingBackspin * uy2; csz = pendingBackspin * uz2; pendingBackspin = 0f; }
                            float cn = csx * enx + csy * eny + csz * enz;
                            csx -= cn * enx; csy -= cn * eny; csz -= cn * enz;
                            float slx = tvx + csx, sly = tvy + csy, slz = tvz + csz;
                            float slip = Mathf.Sqrt(slx * slx + sly * sly + slz * slz);
                            if (slip > 1e-9f)
                            {
                                float J = Mathf.Min(sp.slidingFriction * (1f + e) * -vn2, (2f / 7f) * slip);
                                float dvx = -J * slx / slip, dvy = -J * sly / slip, dvz = -J * slz / slip;
                                tvx += dvx; tvy += dvy; tvz += dvz;
                                csx += 2.5f * dvx; csy += 2.5f * dvy; csz += 2.5f * dvz;
                            }
                            float fwd = tvx * shotDx + tvz * shotDz;
                            if (fwd < 0f)
                            {
                                float lim = pro ? -4f : -0.1f;
                                if (fwd < lim) { float d = lim - fwd; tvx += d * shotDx; tvz += d * shotDz; }
                            }
                            vx = vnOut * enx + tvx; vy = vnOut * eny + tvy; vz = vnOut * enz + tvz;
                            float vnTrue = vx * n.x + vy * n.y + vz * n.z;
                            if (vnTrue < 0f) { vx -= vnTrue * n.x; vy -= vnTrue * n.y; vz -= vnTrue * n.z; }
                            float vnFinal = Mathf.Max(0f, vnTrue);
                            spin0 *= 0.35f;
                            if (vnFinal < 0.9f || sp.restitution < 0.06f)
                            {
                                vx -= vnFinal * n.x; vy -= vnFinal * n.y; vz -= vnFinal * n.z;
                                inAir = false;
                            }
                        }
                        bounces++;
                        if (bounces > 12) inAir = false;
                    }
                }
                else
                {
                    GolfSurface surf = world.SurfaceAt(px, pz);
                    var sp = GetSurfaceParams(surf);
                    restSurface = surf;
                    if (surf == GolfSurface.Water)
                    {
                        res.Events.Add(new ShotEvent { time = t, type = ShotEventType.Splash, position = new Vector3(px, py, pz), surface = surf });
                        res.Penalty = "water"; break;
                    }
                    if (surf == GolfSurface.Gorse)
                    {
                        res.Events.Add(new ShotEvent { time = t, type = ShotEventType.Tree, position = new Vector3(px, py, pz), surface = surf });
                        if (pro) res.Penalty = "lost"; break;
                    }
                    Vector3 n = world.NormalAt(px, pz);
                    float ss = (surf == GolfSurface.Green || surf == GolfSurface.Fringe) ? slopeScale : 1f;
                    float gx = (Gravity * n.y * n.x) * (5f / 7f) * ss;
                    float gy = (-Gravity + Gravity * n.y * n.y) * (5f / 7f) * ss;
                    float gz = (Gravity * n.y * n.z) * (5f / 7f) * ss;
                    float spd = Mathf.Sqrt(vx * vx + vy * vy + vz * vz);
                    float fr = sp.rollingResist * Gravity * n.y * (spd < SettleSpeed ? (surf == GolfSurface.Green ? 1.05f : 1.6f) : 1f);
                    float gmag = Mathf.Sqrt(gx * gx + gy * gy + gz * gz);
                    if (spd < StopSpeed && gmag <= fr) break;
                    float nvx = vx + gx * FixedDt, nvy = vy + gy * FixedDt, nvz = vz + gz * FixedDt;
                    if (spd > 1e-9f)
                    {
                        float dk = (surf == GolfSurface.Green && !isFlight) ? 0f : sp.grassDrag;
                        float dec = (fr + dk * spd) * FixedDt;
                        float ns = Mathf.Sqrt(nvx * nvx + nvy * nvy + nvz * nvz);
                        if (dec >= ns) { nvx = nvy = nvz = 0f; }
                        else { float k = (ns - dec) / ns; nvx *= k; nvy *= k; nvz *= k; }
                    }
                    vx = nvx; vy = nvy; vz = nvz;
                    px += vx * FixedDt; pz += vz * FixedDt;
                    ground = world.HeightAt(px, pz);
                    py = ground + BallRadiusM;

                    n = world.NormalAt(px, pz);
                    float sp0 = Mathf.Sqrt(vx * vx + vy * vy + vz * vz);
                    float dn = vx * n.x + vy * n.y + vz * n.z;
                    vx -= dn * n.x; vy -= dn * n.y; vz -= dn * n.z;
                    float sp1 = Mathf.Sqrt(vx * vx + vy * vy + vz * vz);
                    if (sp1 > 1e-9f) { float k = sp0 / sp1; vx *= k; vy *= k; vz *= k; }

                    if (useCup)
                    {
                        float dx = px - hx, dz = pz - hz;
                        float d2 = dx * dx + dz * dz;
                        float spSlow = Hypot(vx, vz);
                        float edgeR = spSlow < 0.5f ? cupR + BallRadiusM * 0.6f : cupR;
                        if (d2 < edgeR * edgeR && spSlow < 0.5f && d2 >= cupR * cupR)
                        {
                            res.Holed = true; px = hx; pz = hz; py = hy - 0.06f; restSurface = GolfSurface.Green;
                            res.Events.Add(new ShotEvent { time = t, type = ShotEventType.Holed, position = new Vector3(px, py, pz), surface = GolfSurface.Green });
                            if (recordFrames) res.Frames.Add(new ShotFrame { time = t, position = new Vector3(px, py, pz) });
                            break;
                        }
                        if (d2 < cupR * cupR)
                        {
                            float d = Mathf.Sqrt(d2);
                            float sp2 = Hypot(vx, vz);
                            float vcap = capV * Mathf.Sqrt(Mathf.Max(0f, 1f - (d / cupR) * (d / cupR)));
                            if (sp2 <= vcap || sp2 < 0.05f)
                            {
                                res.Holed = true; px = hx; pz = hz; py = hy - 0.06f; restSurface = GolfSurface.Green;
                                res.Events.Add(new ShotEvent { time = t, type = ShotEventType.Holed, position = new Vector3(px, py, pz), surface = GolfSurface.Green });
                                if (recordFrames) res.Frames.Add(new ShotFrame { time = t, position = new Vector3(px, py, pz) });
                                break;
                            }
                            if (!inCup)
                            {
                                inCup = true;
                                float lipK = Mathf.Clamp01(1f - Mathf.Abs(sp2 - vcap) / Mathf.Max(0.5f, vcap));
                                float side = Mathf.Sign(vx * dz - vz * dx);
                                if (side == 0f) side = 1f;
                                float ang = side * lipK * 0.9f * (d / cupR);
                                float c = Mathf.Cos(ang), s = Mathf.Sin(ang);
                                float nvx2 = vx * c - vz * s, nvz2 = vx * s + vz * c;
                                vx = nvx2 * 0.85f; vz = nvz2 * 0.85f;
                                if (lipK > 0.2f) lipped = true;
                            }
                        }
                        else inCup = false;
                    }
                }
                if (recordFrames && step % FrameEvery == 0)
                    res.Frames.Add(new ShotFrame { time = t, position = new Vector3(px, py, pz) });
            }

            if (!res.Holed)
            {
                ground = world.HeightAt(px, pz);
                py = ground + BallRadiusM;
                restSurface = world.SurfaceAt(px, pz);
                if (string.IsNullOrEmpty(res.Penalty))
                {
                    if (restSurface == GolfSurface.Water) res.Penalty = "water";
                    else if (restSurface == GolfSurface.Beach) res.Penalty = "beach";
                    else if (restSurface == GolfSurface.Oob) res.Penalty = "oob";
                    else if (restSurface == GolfSurface.Gorse && pro) res.Penalty = "lost";
                }
            }

            if (!hasLanding) res.Landing = new Vector3(px, py, pz);
            res.Rest = new Vector3(px, py, pz);
            res.RestSurface = restSurface;
            res.Events.Add(new ShotEvent { time = t, type = ShotEventType.Rest, position = res.Rest, surface = restSurface });
            if (recordFrames && (res.Frames.Count == 0 || res.Frames[res.Frames.Count - 1].time < t))
                res.Frames.Add(new ShotFrame { time = t, position = res.Rest });

            res.CarryYds = isFlight ? Hypot(res.Landing.x - sx, res.Landing.z - sz) / 0.9144f : 0f;
            res.TotalYds = Hypot(res.Rest.x - sx, res.Rest.z - sz) / 0.9144f;
            res.ApexM = apex - (startGround + BallRadiusM);
            res.LipOut = lipped && !res.Holed;
            res.Duration = t;
            return res;
        }

        private struct SeededRng
        {
            private uint _state;
            public SeededRng(params float[] nums)
            {
                uint h = 2166136261u;
                foreach (float n in nums)
                {
                    int v = Mathf.RoundToInt(n * 1000f);
                    h ^= (uint)(v & 0xffff); h *= 16777619u;
                    h ^= (uint)((v >> 16) & 0xffff); h *= 16777619u;
                }
                _state = h;
            }
            public float NextFloat()
            {
                _state += 0x6D2B79F5u;
                uint t = (_state ^ (_state >> 15)) * (1u | _state);
                t = (t + ((t ^ (t >> 7)) * (61u | t))) ^ t;
                return ((t ^ (t >> 14)) / 4294967296f);
            }
            public float NextGaussian()
            {
                float u = Mathf.Max(1e-9f, NextFloat());
                float v = NextFloat();
                return Mathf.Sqrt(-2f * Mathf.Log(u)) * Mathf.Cos(2f * Mathf.PI * v);
            }
        }
    }
}
