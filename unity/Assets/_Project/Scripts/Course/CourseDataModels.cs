using System;
using System.Collections.Generic;
using UnityEngine;
using GullaneLinks.Physics;

namespace GullaneLinks.Course
{
    [Serializable]
    public struct LocalEN
    {
        public float e;
        public float n;
        public Vector3 ToWorldXZ(float y = 0f) => new Vector3(e, y, -n);
    }

    [Serializable]
    public struct YardageSet
    {
        public int championship;
        public int white;
        public int yellow;
        public int red;

        public int ForTee(string teeSet) => teeSet switch
        {
            "championship" => championship > 0 ? championship : white,
            "white" => white > 0 ? white : yellow,
            "red" => red > 0 ? red : yellow,
            _ => yellow > 0 ? yellow : white
        };
    }

    [Serializable]
    public sealed class CourseHoleData
    {
        public int number;
        public string name;
        public int par;
        public int si;
        public YardageSet yards;
        public LocalEN tee;
        public LocalEN green;
    }

    [Serializable]
    public sealed class CourseDataJson
    {
        public string id;
        public string name;
        public string location;
        public int par;
        public string[] teeSets;
        public CourseHoleData[] holes;
    }

    [Serializable]
    public sealed class ClubJsonItem
    {
        public string id;
        public string name;
        public string @short;
        public string kind;
        public float loft;
        public float launchDeg;
        public float spinRpm;
        public float ballSpeedMps;
        public float carryYds;
        public float totalYds;

        public ClubSpec ToClubSpec() => new ClubSpec
        {
            id = id,
            name = name,
            shortName = string.IsNullOrEmpty(@short) ? id : @short,
            kind = kind,
            loftDeg = loft,
            launchDeg = launchDeg,
            spinRpm = spinRpm,
            ballSpeedMps = ballSpeedMps,
            carryYds = carryYds,
            totalYds = totalYds
        };
    }

    [Serializable]
    public sealed class ClubBagJson
    {
        public ClubJsonItem[] bag;
    }

    public static class CourseDataLoader
    {
        public static CourseDataJson LoadCourse(TextAsset jsonAsset)
        {
            if (jsonAsset == null) return null;
            return JsonUtility.FromJson<CourseDataJson>(jsonAsset.text);
        }

        public static List<ClubSpec> LoadBag(TextAsset clubsJson)
        {
            var list = new List<ClubSpec>(14);
            if (clubsJson != null)
            {
                // Replace `"short":` safely if needed — JsonUtility supports field `@short` matching `"short"`
                var parsed = JsonUtility.FromJson<ClubBagJson>(clubsJson.text);
                if (parsed?.bag != null)
                {
                    for (int i = 0; i < parsed.bag.Length; i++)
                        list.Add(parsed.bag[i].ToClubSpec());
                }
            }

            if (list.Count == 0)
            {
                // Fallback calibrated 14-club bag matching source/src/physics/clubs.js
                list.Add(new ClubSpec { id = "DR", name = "Driver", shortName = "Dr", kind = "wood", loftDeg = 10.5f, launchDeg = 13.0f, spinRpm = 2800f, ballSpeedMps = 58.35f, carryYds = 230f, totalYds = 262f });
                list.Add(new ClubSpec { id = "3W", name = "3 Wood", shortName = "3W", kind = "wood", loftDeg = 15.0f, launchDeg = 11.5f, spinRpm = 3600f, ballSpeedMps = 54.37f, carryYds = 210f, totalYds = 238f });
                list.Add(new ClubSpec { id = "5W", name = "5 Wood", shortName = "5W", kind = "wood", loftDeg = 18.0f, launchDeg = 12.5f, spinRpm = 4200f, ballSpeedMps = 52.15f, carryYds = 196f, totalYds = 219f });
                list.Add(new ClubSpec { id = "4H", name = "4 Hybrid", shortName = "4H", kind = "hybrid", loftDeg = 22.0f, launchDeg = 13.5f, spinRpm = 4600f, ballSpeedMps = 50.08f, carryYds = 184f, totalYds = 204f });
                list.Add(new ClubSpec { id = "5i", name = "5 Iron", shortName = "5i", kind = "iron", loftDeg = 26.0f, launchDeg = 13.5f, spinRpm = 5100f, ballSpeedMps = 48.04f, carryYds = 172f, totalYds = 192f });
                list.Add(new ClubSpec { id = "6i", name = "6 Iron", shortName = "6i", kind = "iron", loftDeg = 29.5f, launchDeg = 15.0f, spinRpm = 5700f, ballSpeedMps = 46.56f, carryYds = 162f, totalYds = 179f });
                list.Add(new ClubSpec { id = "7i", name = "7 Iron", shortName = "7i", kind = "iron", loftDeg = 33.0f, launchDeg = 16.8f, spinRpm = 6400f, ballSpeedMps = 45.11f, carryYds = 152f, totalYds = 166f });
                list.Add(new ClubSpec { id = "8i", name = "8 Iron", shortName = "8i", kind = "iron", loftDeg = 37.0f, launchDeg = 18.8f, spinRpm = 7100f, ballSpeedMps = 43.37f, carryYds = 141f, totalYds = 152f });
                list.Add(new ClubSpec { id = "9i", name = "9 Iron", shortName = "9i", kind = "iron", loftDeg = 41.0f, launchDeg = 21.0f, spinRpm = 7800f, ballSpeedMps = 41.54f, carryYds = 130f, totalYds = 138f });
                list.Add(new ClubSpec { id = "PW", name = "Pitching Wedge", shortName = "PW", kind = "wedge", loftDeg = 45.0f, launchDeg = 24.0f, spinRpm = 8400f, ballSpeedMps = 39.37f, carryYds = 118f, totalYds = 123f });
                list.Add(new ClubSpec { id = "GW", name = "Gap Wedge", shortName = "GW", kind = "wedge", loftDeg = 52.0f, launchDeg = 27.5f, spinRpm = 9000f, ballSpeedMps = 36.17f, carryYds = 102f, totalYds = 105f });
                list.Add(new ClubSpec { id = "SW", name = "Sand Wedge", shortName = "SW", kind = "wedge", loftDeg = 56.0f, launchDeg = 30.5f, spinRpm = 9300f, ballSpeedMps = 32.60f, carryYds = 86f, totalYds = 88f });
                list.Add(new ClubSpec { id = "LW", name = "Lob Wedge", shortName = "LW", kind = "wedge", loftDeg = 60.0f, launchDeg = 34.0f, spinRpm = 9500f, ballSpeedMps = 28.34f, carryYds = 68f, totalYds = 69f });
                list.Add(new ClubSpec { id = "PT", name = "Putter", shortName = "Pt", kind = "putter", loftDeg = 3.0f, launchDeg = 1.0f, spinRpm = 0f, ballSpeedMps = 0f, carryYds = 0f, totalYds = 0f });
            }
            return list;
        }

        /// <summary>Auto-selects Hamish's smart club suggestion (making play effortless for Colin).</summary>
        public static int SuggestClubIndex(IReadOnlyList<ClubSpec> bag, float distanceYds, GolfSurface lie, float elevationDeltaM, float windAlongMps, GolfMode mode)
        {
            if (bag == null || bag.Count == 0) return 0;
            int putterIdx = bag.Count - 1;
            for (int i = 0; i < bag.Count; i++)
                if (bag[i].kind == "putter") { putterIdx = i; break; }

            if (lie == GolfSurface.Green || (lie == GolfSurface.Fringe && distanceYds <= 20f))
                return putterIdx;

            float windScale = mode == GolfMode.Pro ? 1f : 0.4f;
            float alongMph = windAlongMps * windScale * 2.23694f;
            float factor = alongMph < 0f ? 1f + 0.01f * -alongMph : 1f - 0.005f * alongMph;
            float playsLike = distanceYds * factor + (elevationDeltaM >= 0f ? elevationDeltaM : elevationDeltaM * 0.9f);

            int startIdx = lie == GolfSurface.Tee ? 0 : 1; // Driver off tee only
            if (lie == GolfSurface.Bunker || lie == GolfSurface.Beach || lie == GolfSurface.DeepRough || lie == GolfSurface.Dune || lie == GolfSurface.Gorse)
                startIdx = Mathf.Min(putterIdx - 1, 6); // 7i or shorter from trouble

            if (lie == GolfSurface.Tee && playsLike >= 225f) return 0;

            int best = putterIdx - 1;
            float bestErr = float.MaxValue;
            for (int i = startIdx; i < putterIdx; i++)
            {
                var le = BallSimulator.LieEffect(bag[i], lie, mode);
                float estTotal = bag[i].totalYds * le.speed * le.speed;
                float err = Mathf.Abs(estTotal - playsLike);
                if (err < bestErr) { bestErr = err; best = i; }
            }
            return best;
        }
    }
}
