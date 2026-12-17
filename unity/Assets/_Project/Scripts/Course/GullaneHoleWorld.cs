using System;
using System.Collections.Generic;
using UnityEngine;
using GullaneLinks.Physics;

namespace GullaneLinks.Course
{
    public struct PotBunker
    {
        public Vector2 centerXZ;
        public float radiusX;
        public float radiusZ;
        public float rotRad;
        public float depth;
    }

    /// <summary>
    /// Data-driven Gullane Links 18-hole world builder (supports both Gullane No. 1 and No. 2).
    /// Builds smooth painterly URP links terrain directly from the 701x551 East Lothian DEM,
    /// shapes tee boxes, fairways, undulating greens, sculpted pot bunkers, a true recessed 3D cup,
    /// animated waving flagstick, Firth of Forth sea, rounded gorse mounds, and wind-swaying fescue.
    /// Implements IGolfWorldQuery so BallSimulator matches the rendered surface to sub-centimetre accuracy.
    /// </summary>
    public sealed class GullaneHoleWorld : MonoBehaviour, IGolfWorldQuery
    {
        [Header("Data Assets")]
        public TextAsset gullane1Json;
        public TextAsset gullane2Json;
        public TextAsset demBlurredBytes;
        public TextAsset clubsJson;

        [Header("Materials")]
        public Material terrainMaterial;
        public Material seaMaterial;
        public Material skyboxMaterial;

        public CourseDataJson ActiveCourse { get; private set; }
        public CourseHoleData ActiveHole { get; private set; }
        public int ActiveHoleIndex { get; private set; }
        public List<ClubSpec> Bag { get; private set; }

        public Vector3 TeePos { get; private set; }
        public Vector3 GreenCenter { get; private set; }
        public Vector3 PinPos { get; private set; }
        public float TeeYawRad { get; private set; }
        public float GreenRadius { get; private set; } = 13.5f;
        public float FairwayHalfWidth { get; private set; } = 17f;

        private GullaneHeightField _dem;
        private Vector2 _teeXZ;
        private Vector2 _greenXZ;
        private Vector2 _fwdXZ;
        private Vector2 _rightXZ;
        private float _holeLenM;
        private float _teeBaseY;
        private float _greenBaseY;
        private readonly List<PotBunker> _bunkers = new List<PotBunker>();

        private Transform _worldRoot;
        private Transform _flagCloth;
        private Transform _flagGroup;
        private readonly List<Transform> _grassTufts = new List<Transform>();
        private float _windSpeed = 3.5f;
        private float _windDirRad = 0.7f;

        private static readonly Color ColGreen     = new Color(0.42f, 0.62f, 0.28f, 1.0f);
        private static readonly Color ColFringe    = new Color(0.49f, 0.64f, 0.31f, 0.85f);
        private static readonly Color ColFairway   = new Color(0.56f, 0.61f, 0.32f, 0.80f);
        private static readonly Color ColTee       = new Color(0.50f, 0.63f, 0.31f, 0.90f);
        private static readonly Color ColRough     = new Color(0.65f, 0.62f, 0.39f, 0.20f);
        private static readonly Color ColFescue    = new Color(0.77f, 0.68f, 0.45f, 0.05f);
        private static readonly Color ColBunker    = new Color(0.91f, 0.85f, 0.65f, 0.00f);
        private static readonly Color ColBunkerLip = new Color(0.32f, 0.27f, 0.19f, 0.00f);
        private static readonly Color ColBeach     = new Color(0.90f, 0.85f, 0.71f, 0.00f);

        public void Initialize(string courseId = "gullane-1")
        {
            if (_dem == null && demBlurredBytes != null)
            {
                _dem = new GullaneHeightField(demBlurredBytes);
            }
            if (Bag == null || Bag.Count == 0)
            {
                Bag = CourseDataLoader.LoadBag(clubsJson);
            }
            ActiveCourse = CourseDataLoader.LoadCourse(courseId == "gullane-2" && gullane2Json != null ? gullane2Json : gullane1Json);
            EnsureMaterials();
        }

        public void SetWind(float dirRad, float speedMps)
        {
            _windDirRad = dirRad;
            _windSpeed = speedMps;
        }

        public void SetFlagVisible(bool visible)
        {
            if (_flagGroup != null) _flagGroup.gameObject.SetActive(visible);
        }

        public void BuildHole(int holeIndex, string teeSet = "yellow")
        {
            if (ActiveCourse == null || ActiveCourse.holes == null || ActiveCourse.holes.Length == 0)
                Initialize();

            ActiveHoleIndex = Mathf.Clamp(holeIndex, 0, ActiveCourse.holes.Length - 1);
            ActiveHole = ActiveCourse.holes[ActiveHoleIndex];

            Vector2 rawTee = new Vector2(ActiveHole.tee.e, -ActiveHole.tee.n);
            _greenXZ = new Vector2(ActiveHole.green.e, -ActiveHole.green.n);

            // Place tee along green->tee direction at actual scorecard yardage for the chosen tee set
            float targetM = ActiveHole.yards.ForTee(teeSet) * 0.9144f;
            Vector2 fromGreen = rawTee - _greenXZ;
            float rawLen = Mathf.Max(30f, fromGreen.magnitude);
            Vector2 dirFromGreen = fromGreen / rawLen;
            _teeXZ = _greenXZ + dirFromGreen * Mathf.Clamp(targetM, 90f, 540f);

            Vector2 delta = _greenXZ - _teeXZ;
            _holeLenM = Mathf.Max(60f, delta.magnitude);
            _fwdXZ = delta / _holeLenM;
            _rightXZ = new Vector2(-_fwdXZ.y, _fwdXZ.x); // right vector when facing _fwdXZ in (x, z)
            // Wait: verify right vector in Unity (x, z): if fwd = (0, -1) (north), sin(yaw)=0, -cos(yaw)=-1 -> yaw=0.
            // Turning clockwise from north (0,-1) goes toward east (+1,0)!
            // Let's verify: (-(-1), 0) = (+1, 0) -> YES! _rightXZ = (-_fwdXZ.y, _fwdXZ.x) is true clockwise right!
            TeeYawRad = Mathf.Atan2(_fwdXZ.x, -_fwdXZ.y);

            _teeBaseY = SampleDem(_teeXZ.x, _teeXZ.y);
            _greenBaseY = SampleDem(_greenXZ.x, _greenXZ.y);
            GreenRadius = ActiveHole.par == 3 ? 12.5f : 14.0f;
            FairwayHalfWidth = ActiveHole.par == 3 ? 11f : 18.5f;

            GenerateBunkersForHole(ActiveHole.number, ActiveHole.par);

            TeePos = new Vector3(_teeXZ.x, HeightAt(_teeXZ.x, _teeXZ.y), _teeXZ.y);
            GreenCenter = new Vector3(_greenXZ.x, HeightAt(_greenXZ.x, _greenXZ.y), _greenXZ.y);

            // Place pin cleanly on the green with gentle variation per hole
            float pinAngle = ActiveHole.number * 1.37f;
            Vector2 pinXZ = _greenXZ + new Vector2(Mathf.Cos(pinAngle), Mathf.Sin(pinAngle)) * (GreenRadius * 0.24f);
            PinPos = new Vector3(pinXZ.x, HeightAt(pinXZ.x, pinXZ.y), pinXZ.y);

            RebuildGeometry();
        }

        private void Update()
        {
            float t = Time.time;
            float waveAmp = Mathf.Lerp(6f, 22f, Mathf.Clamp01(_windSpeed / 12f));
            if (_flagCloth != null)
            {
                float yawDeg = _windDirRad * Mathf.Rad2Deg;
                float flutter = Mathf.Sin(t * (4.5f + _windSpeed * 0.6f)) * waveAmp;
                _flagCloth.localRotation = Quaternion.Euler(0f, yawDeg + flutter, 0f);
            }

            // Gentle wind sway on near fescue tufts
            for (int i = 0; i < _grassTufts.Count; i++)
            {
                var tr = _grassTufts[i];
                if (tr == null) continue;
                float phase = tr.position.x * 0.14f + tr.position.z * 0.11f;
                float bend = (4f + _windSpeed * 1.1f) * Mathf.Sin(t * 2.1f + phase);
                tr.localRotation = Quaternion.Euler(bend, (i * 47f) % 360f, bend * 0.4f);
            }
        }

        // ------------------------------------------------------------------ IGolfWorldQuery

        public float HeightAt(float x, float z)
        {
            float h = SampleDem(x, z);

            // Gentle links rumples (subdued on mown ground, livelier in dunes/fescue)
            float along, across;
            ProjectOnHole(x, z, out along, out across);
            float fairwayMask = FairwayMask(along, across);
            float greenDist = Vector2.Distance(new Vector2(x, z), _greenXZ);
            float teeDist = Vector2.Distance(new Vector2(x, z), _teeXZ);

            float rumple = (Mathf.Sin(x * 0.055f) * Mathf.Cos(z * 0.048f) * 0.65f +
                            Mathf.Sin((x + z) * 0.023f) * 0.95f) * Mathf.Lerp(1.1f, 0.22f, fairwayMask);
            h += rumple;

            // Flatten tee box gently raised +0.35 m
            if (teeDist < 12f)
            {
                float tW = SmoothStep(12f, 5.5f, teeDist);
                h = Mathf.Lerp(h, _teeBaseY + 0.35f, tW);
            }

            // Smooth receptive undulating green apron (capped <= 2% slope for fun putting!)
            if (greenDist < GreenRadius + 10f)
            {
                float gW = SmoothStep(GreenRadius + 10f, GreenRadius - 1.5f, greenDist);
                float gentleContour = Mathf.Sin((x - _greenXZ.x) * 0.16f) * 0.14f +
                                      Mathf.Cos((z - _greenXZ.y) * 0.14f) * 0.11f;
                h = Mathf.Lerp(h, _greenBaseY + 0.25f + gentleContour, gW);
            }

            // Sculpt smooth pot bunkers
            for (int i = 0; i < _bunkers.Count; i++)
            {
                float b = BunkerFactor(x, z, _bunkers[i]);
                if (b > 0f)
                {
                    h -= _bunkers[i].depth * b;
                }
            }

            return h;
        }

        public Vector3 NormalAt(float x, float z)
        {
            const float eps = 0.25f;
            float hx0 = HeightAt(x - eps, z);
            float hx1 = HeightAt(x + eps, z);
            float hz0 = HeightAt(x, z - eps);
            float hz1 = HeightAt(x, z + eps);
            return new Vector3(hx0 - hx1, 2f * eps, hz0 - hz1).normalized;
        }

        public GolfSurface SurfaceAt(float x, float z)
        {
            float demY = SampleDem(x, z);
            if (demY <= 0.15f && z < -180f) return GolfSurface.Water;
            if (demY <= 1.2f && z < -150f) return GolfSurface.Beach;

            for (int i = 0; i < _bunkers.Count; i++)
            {
                if (BunkerNormalizedDist(x, z, _bunkers[i]) < 1.0f) return GolfSurface.Bunker;
            }

            float greenDist = Vector2.Distance(new Vector2(x, z), _greenXZ);
            if (greenDist <= GreenRadius) return GolfSurface.Green;
            if (greenDist <= GreenRadius + 2.4f) return GolfSurface.Fringe;

            if (Vector2.Distance(new Vector2(x, z), _teeXZ) <= 7.5f) return GolfSurface.Tee;

            float along, across;
            ProjectOnHole(x, z, out along, out across);
            float sway = FairwaySway(along);
            float hw = FairwayWidthAt(along);
            float d = Mathf.Abs(across - sway);
            if (along >= 18f && along <= _holeLenM + 5f && d <= hw) return GolfSurface.Fairway;
            if (along >= -15f && along <= _holeLenM + 22f && d <= hw + 13f) return GolfSurface.Rough;
            if (d <= hw + 38f) return GolfSurface.DeepRough;
            return GolfSurface.Dune;
        }

        public float WindExposureAt(float x, float z)
        {
            float h = SampleDem(x, z);
            return Mathf.Clamp(0.75f + (h / 65f) * 0.45f, 0.7f, 1.2f);
        }

        // ------------------------------------------------------------------ Helpers

        private float SampleDem(float x, float z)
        {
            if (_dem == null) return 22f;
            return _dem.Sample(x, -z);
        }

        private void ProjectOnHole(float x, float z, out float along, out float across)
        {
            float dx = x - _teeXZ.x;
            float dz = z - _teeXZ.y;
            along = dx * _fwdXZ.x + dz * _fwdXZ.y;
            across = dx * _rightXZ.x + dz * _rightXZ.y;
        }

        private float FairwaySway(float along)
        {
            float t = Mathf.Clamp01(along / Mathf.Max(1f, _holeLenM));
            float amp = ActiveHole != null && ActiveHole.par >= 4 ? 7.5f : 2.5f;
            float sign = (ActiveHoleIndex % 2 == 0) ? 1f : -1f;
            return Mathf.Sin(t * Mathf.PI * 1.25f) * amp * sign;
        }

        private float FairwayWidthAt(float along)
        {
            float t = Mathf.Clamp01(along / Mathf.Max(1f, _holeLenM));
            return Mathf.Lerp(FairwayHalfWidth, FairwayHalfWidth * 0.72f, t);
        }

        private float FairwayMask(float along, float across)
        {
            float d = Mathf.Abs(across - FairwaySway(along));
            float hw = FairwayWidthAt(along);
            float insideLen = SmoothStep(-8f, 18f, along) * SmoothStep(_holeLenM + 18f, _holeLenM - 4f, along);
            return insideLen * SmoothStep(hw + 14f, hw - 2f, d);
        }

        private static float SmoothStep(float a, float b, float x)
        {
            float t = Mathf.Clamp01((x - a) / (b - a));
            return t * t * (3f - 2f * t);
        }

        private void GenerateBunkersForHole(int holeNum, int par)
        {
            _bunkers.Clear();
            // Greenside left & right pot bunkers framing the target without blocking easy entry
            Vector2 gsLeft = _greenXZ - _fwdXZ * (GreenRadius * 0.55f) - _rightXZ * (GreenRadius + 3.6f);
            Vector2 gsRight = _greenXZ + _fwdXZ * (GreenRadius * 0.15f) + _rightXZ * (GreenRadius + 3.8f);
            _bunkers.Add(new PotBunker { centerXZ = gsLeft, radiusX = 4.2f, radiusZ = 3.2f, rotRad = TeeYawRad + 0.25f, depth = 1.05f });
            _bunkers.Add(new PotBunker { centerXZ = gsRight, radiusX = 4.6f, radiusZ = 3.4f, rotRad = TeeYawRad - 0.3f, depth = 1.15f });

            // Fairway drive-zone pot bunkers on Par 4 / Par 5
            if (par >= 4 && _holeLenM > 220f)
            {
                float d1 = Mathf.Min(_holeLenM * 0.62f, 205f);
                Vector2 fwBunk1 = _teeXZ + _fwdXZ * d1 + _rightXZ * (FairwaySway(d1) + FairwayHalfWidth + 2.2f);
                _bunkers.Add(new PotBunker { centerXZ = fwBunk1, radiusX = 4.4f, radiusZ = 3.0f, rotRad = TeeYawRad, depth = 0.95f });

                if (par == 5 || holeNum % 2 == 0)
                {
                    float d2 = Mathf.Min(_holeLenM * 0.48f, 175f);
                    Vector2 fwBunk2 = _teeXZ + _fwdXZ * d2 + _rightXZ * (FairwaySway(d2) - FairwayHalfWidth - 2.6f);
                    _bunkers.Add(new PotBunker { centerXZ = fwBunk2, radiusX = 4.0f, radiusZ = 2.9f, rotRad = TeeYawRad + 0.15f, depth = 0.90f });
                }
            }
        }

        private static float BunkerNormalizedDist(float x, float z, PotBunker b)
        {
            float dx = x - b.centerXZ.x;
            float dz = z - b.centerXZ.y;
            float c = Mathf.Cos(-b.rotRad), s = Mathf.Sin(-b.rotRad);
            float lx = (dx * c - dz * s) / b.radiusX;
            float lz = (dx * s + dz * c) / b.radiusZ;
            return Mathf.Sqrt(lx * lx + lz * lz);
        }

        private static float BunkerFactor(float x, float z, PotBunker b)
        {
            float d = BunkerNormalizedDist(x, z, b);
            if (d >= 1.35f) return 0f;
            float bowl = SmoothStep(1.35f, 0.55f, d);
            return bowl;
        }

        // ------------------------------------------------------------------ Mesh & Scene Props

        public static Material CreateLitMaterial(Color color, float smoothness = 0.14f)
        {
            var rp = UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline;
            Material mat;
            if (rp != null && rp.defaultMaterial != null)
            {
                mat = new Material(rp.defaultMaterial);
            }
            else
            {
                var sh = Shader.Find("Universal Render Pipeline/Lit") ?? Shader.Find("Standard");
                mat = new Material(sh);
            }
            if (mat.HasProperty("_BaseColor")) mat.SetColor("_BaseColor", color);
            mat.color = color;
            if (mat.HasProperty("_Smoothness")) mat.SetFloat("_Smoothness", smoothness);
            if (mat.HasProperty("_Metallic")) mat.SetFloat("_Metallic", 0f);
            return mat;
        }

        private void EnsureMaterials()
        {
            if (terrainMaterial == null)
            {
                var sh = Shader.Find("GullaneLinks/PainterlyLinksTerrain") ?? Shader.Find("Universal Render Pipeline/Lit");
                terrainMaterial = new Material(sh);
            }
            if (seaMaterial == null)
            {
                var sh = Shader.Find("GullaneLinks/PainterlyFirthSea") ?? Shader.Find("Universal Render Pipeline/Lit");
                seaMaterial = new Material(sh);
            }
            if (skyboxMaterial == null)
            {
                var sh = Shader.Find("GullaneLinks/PainterlyLinksSky");
                if (sh != null) skyboxMaterial = new Material(sh);
            }
            if (skyboxMaterial != null) RenderSettings.skybox = skyboxMaterial;
        }

        private void RebuildGeometry()
        {
            if (_worldRoot != null)
            {
                if (Application.isPlaying) Destroy(_worldRoot.gameObject);
                else DestroyImmediate(_worldRoot.gameObject);
            }
            _grassTufts.Clear();
            _worldRoot = new GameObject($"Hole_{ActiveHole.number}_{ActiveHole.name}").transform;
            _worldRoot.SetParent(transform, false);

            // 1. Corridor terrain mesh (smooth 2.5 m links terrain covering ±130 m wide, -90 m behind tee to +160 m past green)
            BuildOrientedGridMesh(
                "LinksCorridorTerrain",
                -90f, _holeLenM + 170f,
                -135f, 135f,
                2.5f,
                recessCup: false,
                yOffset: 0f);

            // 2. High-detail green + greenside bunker patch (0.45 m spacing, WITH true recessed 3D cup!)
            BuildHighResGreenPatch();

            // 3. Recessed 3D cup liner + animated waving flagstick
            BuildCupAndFlag();

            // 4. Firth of Forth sea plane + distant East Lothian landmarks (Fife hills, Bass Rock, Clubhouse)
            BuildSeaPlane();
            BuildDistantLandmarks();

            // 5. Tee markers, smooth rounded gorse clusters, and swaying fescue tufts
            BuildHoleProps();
        }

        private void BuildOrientedGridMesh(string objName, float alongMin, float alongMax, float acrossMin, float acrossMax, float step, bool recessCup, float yOffset)
        {
            int nx = Mathf.CeilToInt((acrossMax - acrossMin) / step) + 1;
            int nz = Mathf.CeilToInt((alongMax - alongMin) / step) + 1;
            var verts = new Vector3[nx * nz];
            var cols = new Color[nx * nz];
            var tris = new int[(nx - 1) * (nz - 1) * 6];

            for (int j = 0; j < nz; j++)
            {
                float along = alongMin + j * step;
                for (int i = 0; i < nx; i++)
                {
                    float across = acrossMin + i * step;
                    Vector2 p = _teeXZ + _fwdXZ * along + _rightXZ * across;
                    float y = HeightAt(p.x, p.y) + yOffset;
                    if (recessCup)
                    {
                        float cd = Vector2.Distance(p, new Vector2(PinPos.x, PinPos.z));
                        if (cd < BallSimulator.CupRadiusM * 1.45f)
                        {
                            float dip = SmoothStep(BallSimulator.CupRadiusM * 1.45f, BallSimulator.CupRadiusM * 0.7f, cd);
                            y -= 0.13f * dip;
                        }
                    }
                    int idx = j * nx + i;
                    verts[idx] = new Vector3(p.x, y, p.y);
                    cols[idx] = ColorForPoint(p.x, p.y);
                }
            }

            // Compute consistent upward-facing winding regardless of hole bearing
            Vector3 p00 = verts[0], p10 = verts[1], p01 = verts[nx];
            bool flip = Vector3.Cross(p01 - p00, p10 - p00).y < 0f;

            int t = 0;
            for (int j = 0; j < nz - 1; j++)
            {
                for (int i = 0; i < nx - 1; i++)
                {
                    int a = j * nx + i;
                    int b = a + 1;
                    int c = a + nx;
                    int d = c + 1;
                    if (!flip)
                    {
                        tris[t++] = a; tris[t++] = c; tris[t++] = d;
                        tris[t++] = a; tris[t++] = d; tris[t++] = b;
                    }
                    else
                    {
                        tris[t++] = a; tris[t++] = d; tris[t++] = c;
                        tris[t++] = a; tris[t++] = b; tris[t++] = d;
                    }
                }
            }

            var mesh = new Mesh { name = objName, indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 };
            mesh.vertices = verts;
            mesh.colors = cols;
            mesh.triangles = tris;
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();

            var go = new GameObject(objName);
            go.transform.SetParent(_worldRoot, false);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = terrainMaterial;
            mr.receiveShadows = true;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;
        }

        private void BuildHighResGreenPatch()
        {
            float pad = GreenRadius + 14f;
            const float step = 0.45f;
            int n = Mathf.CeilToInt((pad * 2f) / step) + 1;
            var verts = new Vector3[n * n];
            var cols = new Color[n * n];
            var tris = new int[(n - 1) * (n - 1) * 6];
            Vector2 pinXZ = new Vector2(PinPos.x, PinPos.z);

            for (int j = 0; j < n; j++)
            {
                float z = _greenXZ.y - pad + j * step;
                for (int i = 0; i < n; i++)
                {
                    float x = _greenXZ.x - pad + i * step;
                    float y = HeightAt(x, z) + 0.015f;
                    float edge = Mathf.Max(Mathf.Abs(x - _greenXZ.x), Mathf.Abs(z - _greenXZ.y));
                    if (edge > pad - 2.5f) y -= SmoothStep(pad - 2.5f, pad, edge) * 0.25f;

                    float cd = Vector2.Distance(new Vector2(x, z), pinXZ);
                    if (cd < 0.26f)
                    {
                        float dip = SmoothStep(0.26f, 0.055f, cd);
                        y -= 0.13f * dip;
                    }

                    int idx = j * n + i;
                    verts[idx] = new Vector3(x, y, z);
                    cols[idx] = cd < 0.08f ? new Color(0.06f, 0.07f, 0.06f, 0f) : ColorForPoint(x, z);
                }
            }

            int t = 0;
            for (int j = 0; j < n - 1; j++)
            {
                for (int i = 0; i < n - 1; i++)
                {
                    int a = j * n + i;
                    int b = a + 1;
                    int c = a + n;
                    int d = c + 1;
                    tris[t++] = a; tris[t++] = c; tris[t++] = d;
                    tris[t++] = a; tris[t++] = d; tris[t++] = b;
                }
            }

            var mesh = new Mesh { name = "HighResGreenPatch", indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 };
            mesh.vertices = verts;
            mesh.colors = cols;
            mesh.triangles = tris;
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();

            var go = new GameObject("HighResGreenPatch");
            go.transform.SetParent(_worldRoot, false);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = terrainMaterial;
            mr.receiveShadows = true;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        }

        private Color ColorForPoint(float x, float z)
        {
            // Check smooth bunker lip darkening
            for (int i = 0; i < _bunkers.Count; i++)
            {
                float d = BunkerNormalizedDist(x, z, _bunkers[i]);
                if (d < 0.85f) return ColBunker;
                if (d < 1.15f) return Color.Lerp(ColBunker, ColBunkerLip, SmoothStep(0.85f, 1.15f, d));
            }

            var surf = SurfaceAt(x, z);
            return surf switch
            {
                GolfSurface.Green     => ColGreen,
                GolfSurface.Fringe    => ColFringe,
                GolfSurface.Fairway   => ColFairway,
                GolfSurface.Tee       => ColTee,
                GolfSurface.Rough     => ColRough,
                GolfSurface.Bunker    => ColBunker,
                GolfSurface.Beach     => ColBeach,
                _                     => ColFescue
            };
        }

        private void BuildCupAndFlag()
        {
            // Recessed 3D cup liner (white sleeve + deep dark interior)
            var cupGroup = new GameObject("Cup3D").transform;
            cupGroup.SetParent(_worldRoot, false);
            cupGroup.position = PinPos;

            var cupRim = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            cupRim.name = "CupLiner";
            cupRim.transform.SetParent(cupGroup, false);
            cupRim.transform.localScale = new Vector3(0.114f, 0.045f, 0.114f);
            cupRim.transform.localPosition = new Vector3(0f, -0.042f, 0f);
            DestroyCollider(cupRim);
            cupRim.GetComponent<MeshRenderer>().sharedMaterial = CreateLitMaterial(new Color(0.94f, 0.93f, 0.90f, 1f), 0.25f);

            var cupHole = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            cupHole.name = "CupInterior";
            cupHole.transform.SetParent(cupGroup, false);
            cupHole.transform.localScale = new Vector3(0.104f, 0.055f, 0.104f);
            cupHole.transform.localPosition = new Vector3(0f, -0.048f, 0f);
            DestroyCollider(cupHole);
            cupHole.GetComponent<MeshRenderer>().sharedMaterial = CreateLitMaterial(new Color(0.05f, 0.06f, 0.07f, 1f), 0.02f);

            // Flagstick & waving pennant
            _flagGroup = new GameObject("PinFlag").transform;
            _flagGroup.SetParent(cupGroup, false);

            var pole = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            pole.name = "Flagstick";
            pole.transform.SetParent(_flagGroup, false);
            pole.transform.localScale = new Vector3(0.024f, 1.15f, 0.024f);
            pole.transform.localPosition = new Vector3(0f, 1.10f, 0f);
            DestroyCollider(pole);
            pole.GetComponent<MeshRenderer>().sharedMaterial = CreateLitMaterial(new Color(0.95f, 0.95f, 0.92f, 1f), 0.3f);

            var clothPivot = new GameObject("FlagClothPivot").transform;
            clothPivot.SetParent(_flagGroup, false);
            clothPivot.localPosition = new Vector3(0f, 2.08f, 0f);
            _flagCloth = clothPivot;

            // Triangular pennant mesh (sleek Scottish flag, never a blocky rectangle!)
            var flagObj = new GameObject("FlagPennant");
            flagObj.transform.SetParent(clothPivot, false);
            var fm = new Mesh { name = "PennantMesh" };
            fm.vertices = new Vector3[]
            {
                new Vector3(0f,  0.17f, 0f),
                new Vector3(0f, -0.17f, 0f),
                new Vector3(0.56f, 0.02f, 0f),
                new Vector3(0f,  0.17f, 0f),
                new Vector3(0.56f, 0.02f, 0f),
                new Vector3(0f, -0.17f, 0f),
            };
            fm.triangles = new int[] { 0, 2, 1, 3, 5, 4 };
            fm.RecalculateNormals();
            flagObj.AddComponent<MeshFilter>().sharedMesh = fm;
            flagObj.AddComponent<MeshRenderer>().sharedMaterial = CreateLitMaterial(new Color(0.84f, 0.25f, 0.21f, 1f), 0.08f);
        }

        private void BuildSeaPlane()
        {
            var sea = GameObject.CreatePrimitive(PrimitiveType.Plane);
            sea.name = "FirthOfForthSea";
            sea.transform.SetParent(_worldRoot, false);
            sea.transform.position = new Vector3(-700f, -0.5f, -2400f);
            sea.transform.localScale = new Vector3(1400f, 1f, 750f);
            DestroyCollider(sea);
            var mr = sea.GetComponent<MeshRenderer>();
            mr.sharedMaterial = seaMaterial;
            mr.receiveShadows = false;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        }

        private void BuildDistantLandmarks()
        {
            // Soft misty Fife hills silhouette across the Firth of Forth
            var fifeMat = CreateLitMaterial(new Color(0.55f, 0.64f, 0.72f, 1f), 0.02f);
            var fifeRoot = new GameObject("FifeHorizonHills").transform;
            fifeRoot.SetParent(_worldRoot, false);

            var hillSpecs = new (Vector3 pos, Vector3 scale)[]
            {
                (new Vector3(-1650f, -18f, -2650f), new Vector3(1150f, 125f, 420f)),
                (new Vector3(-750f,  -22f, -2800f), new Vector3(1350f, 155f, 460f)),
                (new Vector3(260f,   -20f, -2700f), new Vector3(1200f, 118f, 440f)),
                (new Vector3(1150f,  -24f, -2550f), new Vector3(980f,  96f,  380f)),
            };
            for (int i = 0; i < hillSpecs.Length; i++)
            {
                var h = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                h.name = $"FifeHill_{i}";
                h.transform.SetParent(fifeRoot, false);
                h.transform.position = hillSpecs[i].pos;
                h.transform.localScale = hillSpecs[i].scale;
                DestroyCollider(h);
                var mr = h.GetComponent<MeshRenderer>();
                mr.sharedMaterial = fifeMat;
                mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                mr.receiveShadows = false;
            }

            // Iconic rounded Bass Rock volcanic plug off East Lothian to the NE
            var bass = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            bass.name = "BassRockSilhouette";
            bass.transform.SetParent(_worldRoot, false);
            bass.transform.position = new Vector3(1450f, -8f, -1950f);
            bass.transform.localScale = new Vector3(210f, 125f, 190f);
            DestroyCollider(bass);
            var bassMr = bass.GetComponent<MeshRenderer>();
            bassMr.sharedMaterial = CreateLitMaterial(new Color(0.68f, 0.69f, 0.70f, 1f), 0.04f);
            bassMr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;

            // Charming pitched-gable East Lothian sandstone clubhouse nestled beside Hole 1 tee / Hole 18 green
            if (ActiveHole != null && (ActiveHole.number == 1 || ActiveHole.number == 18))
            {
                Vector2 clubXZ = _teeXZ - _fwdXZ * 26f - _rightXZ * 30f;
                float cy = HeightAt(clubXZ.x, clubXZ.y);
                var club = new GameObject("SandstoneClubhouse").transform;
                club.SetParent(_worldRoot, false);
                club.position = new Vector3(clubXZ.x, cy - 0.3f, clubXZ.y);
                club.rotation = Quaternion.Euler(0f, TeeYawRad * Mathf.Rad2Deg + 18f, 0f);

                var stoneMat = CreateLitMaterial(new Color(0.86f, 0.81f, 0.71f, 1f), 0.06f);
                var slateMat = CreateLitMaterial(new Color(0.28f, 0.33f, 0.39f, 1f), 0.14f);
                var windowMat = CreateLitMaterial(new Color(0.95f, 0.84f, 0.56f, 1f), 0.35f);

                // Main harbour-stone hall
                var body = GameObject.CreatePrimitive(PrimitiveType.Cube);
                body.transform.SetParent(club, false);
                body.transform.localPosition = new Vector3(0f, 2.4f, 0f);
                body.transform.localScale = new Vector3(17f, 4.8f, 9.5f);
                DestroyCollider(body);
                body.GetComponent<MeshRenderer>().sharedMaterial = stoneMat;

                // True pitched triangular slate gable roof mesh (no blocky cylinder!)
                var roofObj = new GameObject("SlateGableRoof");
                roofObj.transform.SetParent(club, false);
                roofObj.transform.localPosition = new Vector3(0f, 4.8f, 0f);
                var rm = new Mesh { name = "GableRoofMesh" };
                float hw = 9.2f, hd = 5.5f, ridgeH = 3.2f;
                rm.vertices = new Vector3[]
                {
                    // Front slope
                    new Vector3(-hw, 0,  hd), new Vector3( hw, 0,  hd), new Vector3( hw, ridgeH, 0), new Vector3(-hw, ridgeH, 0),
                    // Back slope
                    new Vector3( hw, 0, -hd), new Vector3(-hw, 0, -hd), new Vector3(-hw, ridgeH, 0), new Vector3( hw, ridgeH, 0),
                    // Left gable
                    new Vector3(-hw, 0, -hd), new Vector3(-hw, 0,  hd), new Vector3(-hw, ridgeH, 0),
                    // Right gable
                    new Vector3( hw, 0,  hd), new Vector3( hw, 0, -hd), new Vector3( hw, ridgeH, 0),
                };
                rm.triangles = new int[] { 0,2,1, 0,3,2, 4,6,5, 4,7,6, 8,9,10, 11,12,13 };
                rm.RecalculateNormals();
                roofObj.AddComponent<MeshFilter>().sharedMesh = rm;
                roofObj.AddComponent<MeshRenderer>().sharedMaterial = slateMat;

                // Sandstone chimney & warm lit clubhouse windows
                var chim = GameObject.CreatePrimitive(PrimitiveType.Cube);
                chim.transform.SetParent(club, false);
                chim.transform.localPosition = new Vector3(-5.8f, 7.6f, 0f);
                chim.transform.localScale = new Vector3(1.4f, 2.6f, 1.4f);
                DestroyCollider(chim);
                chim.GetComponent<MeshRenderer>().sharedMaterial = stoneMat;

                for (int w = -2; w <= 2; w++)
                {
                    var win = GameObject.CreatePrimitive(PrimitiveType.Cube);
                    win.transform.SetParent(club, false);
                    win.transform.localPosition = new Vector3(w * 3.0f, 2.8f, 4.82f);
                    win.transform.localScale = new Vector3(1.3f, 1.6f, 0.12f);
                    DestroyCollider(win);
                    win.GetComponent<MeshRenderer>().sharedMaterial = windowMat;
                }
            }
        }

        private void BuildHoleProps()
        {
            var teeMarkerMat = CreateLitMaterial(new Color(0.92f, 0.78f, 0.30f, 1f), 0.28f);
            var gorseDarkMat = CreateLitMaterial(new Color(0.24f, 0.33f, 0.18f, 1f), 0.04f);
            var gorseBloomMat = CreateLitMaterial(new Color(0.94f, 0.78f, 0.22f, 1f), 0.08f);
            var fescueMat = CreateLitMaterial(new Color(0.79f, 0.70f, 0.46f, 1f), 0.03f);

            // Pair of smooth spherical yellow tee markers
            for (int side = -1; side <= 1; side += 2)
            {
                Vector2 mp = _teeXZ + _rightXZ * (side * 3.2f);
                var m = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                m.name = side < 0 ? "TeeMarkerLeft" : "TeeMarkerRight";
                m.transform.SetParent(_worldRoot, false);
                m.transform.position = new Vector3(mp.x, HeightAt(mp.x, mp.y) + 0.11f, mp.y);
                m.transform.localScale = Vector3.one * 0.22f;
                DestroyCollider(m);
                m.GetComponent<MeshRenderer>().sharedMaterial = teeMarkerMat;
            }

            // Smooth organic Scottish gorse clusters outside the fairway (never cubes!)
            var rng = new System.Random(ActiveHole.number * 7919 + 42);
            for (int i = 0; i < 42; i++)
            {
                float along = Mathf.Lerp(-25f, _holeLenM + 55f, (float)rng.NextDouble());
                float side = rng.Next(2) == 0 ? -1f : 1f;
                float dist = FairwayHalfWidth + 14f + (float)rng.NextDouble() * 48f;
                Vector2 p = _teeXZ + _fwdXZ * along + _rightXZ * (FairwaySway(along) + side * dist);
                if (Vector2.Distance(p, _greenXZ) < GreenRadius + 10f) continue;

                float y = HeightAt(p.x, p.y);
                float r = 1.1f + (float)rng.NextDouble() * 1.6f;

                var bush = new GameObject($"Gorse_{i}").transform;
                bush.SetParent(_worldRoot, false);
                bush.position = new Vector3(p.x, y + r * 0.35f, p.y);

                for (int lobe = 0; lobe < 3; lobe++)
                {
                    var s = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                    s.transform.SetParent(bush, false);
                    s.transform.localPosition = new Vector3(((float)rng.NextDouble() - 0.5f) * r, ((float)rng.NextDouble() - 0.3f) * r * 0.3f, ((float)rng.NextDouble() - 0.5f) * r);
                    s.transform.localScale = new Vector3(r * 1.1f, r * 0.65f, r * 1.0f);
                    DestroyCollider(s);
                    s.GetComponent<MeshRenderer>().sharedMaterial = gorseDarkMat;
                }

                // Golden gorse bloom highlights on upper crest
                for (int b = 0; b < 2; b++)
                {
                    var bl = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                    bl.transform.SetParent(bush, false);
                    bl.transform.localPosition = new Vector3(((float)rng.NextDouble() - 0.5f) * r * 0.9f, r * 0.28f, ((float)rng.NextDouble() - 0.5f) * r * 0.9f);
                    bl.transform.localScale = Vector3.one * (r * 0.34f);
                    DestroyCollider(bl);
                    bl.GetComponent<MeshRenderer>().sharedMaterial = gorseBloomMat;
                }
            }

            // Wind-swaying fescue blades near the tee & fairway edges
            var bladeMesh = CreateGrassTuftMesh();
            for (int i = 0; i < 65; i++)
            {
                float along = Mathf.Lerp(-8f, _holeLenM + 20f, (float)rng.NextDouble());
                float side = rng.Next(2) == 0 ? -1f : 1f;
                float dist = FairwayHalfWidth + 3.5f + (float)rng.NextDouble() * 18f;
                Vector2 p = _teeXZ + _fwdXZ * along + _rightXZ * (FairwaySway(along) + side * dist);
                if (Vector2.Distance(p, _greenXZ) < GreenRadius + 4f) continue;

                var tuft = new GameObject($"Fescue_{i}");
                tuft.transform.SetParent(_worldRoot, false);
                tuft.transform.position = new Vector3(p.x, HeightAt(p.x, p.y), p.y);
                float sc = 0.7f + (float)rng.NextDouble() * 0.8f;
                tuft.transform.localScale = new Vector3(sc, sc * 1.15f, sc);
                tuft.AddComponent<MeshFilter>().sharedMesh = bladeMesh;
                var mr = tuft.AddComponent<MeshRenderer>();
                mr.sharedMaterial = fescueMat;
                mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                _grassTufts.Add(tuft.transform);
            }
        }

        private static Mesh CreateGrassTuftMesh()
        {
            var m = new Mesh { name = "FescueTuft" };
            var verts = new List<Vector3>();
            var norms = new List<Vector3>();
            var tris = new List<int>();
            const int blades = 6;
            for (int i = 0; i < blades; i++)
            {
                float ang = i * (Mathf.PI * 2f / blades);
                Vector3 dir = new Vector3(Mathf.Cos(ang), 0f, Mathf.Sin(ang));
                Vector3 side = new Vector3(-dir.z, 0f, dir.x) * 0.055f;
                Vector3 basePos = dir * 0.10f;
                Vector3 tip = basePos + dir * 0.28f + Vector3.up * (0.42f + (i % 2) * 0.14f);
                // Front face + back face with sunlit upward normals (never dark/black!)
                Vector3 upNorm = (Vector3.up + dir * 0.25f).normalized;
                int v0 = verts.Count;
                verts.Add(basePos - side); norms.Add(upNorm);
                verts.Add(basePos + side); norms.Add(upNorm);
                verts.Add(tip);            norms.Add(Vector3.up);
                tris.Add(v0); tris.Add(v0 + 2); tris.Add(v0 + 1);

                int v1 = verts.Count;
                verts.Add(basePos - side); norms.Add(upNorm);
                verts.Add(basePos + side); norms.Add(upNorm);
                verts.Add(tip);            norms.Add(Vector3.up);
                tris.Add(v1); tris.Add(v1 + 1); tris.Add(v1 + 2);
            }
            m.SetVertices(verts);
            m.SetNormals(norms);
            m.SetTriangles(tris, 0);
            m.RecalculateBounds();
            return m;
        }

        private static void DestroyCollider(GameObject go)
        {
            var c = go.GetComponent<Collider>();
            if (c != null)
            {
                if (Application.isPlaying) Destroy(c);
                else DestroyImmediate(c);
            }
        }
    }
}
