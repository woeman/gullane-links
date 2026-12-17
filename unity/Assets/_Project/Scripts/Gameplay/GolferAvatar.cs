using UnityEngine;
using GullaneLinks.Course;

namespace GullaneLinks.Gameplay
{
    /// <summary>
    /// Stylised low-poly painted Scottish golfer (flat cap, navy jumper, stone trousers, club)
    /// aligned cleanly to the aim line with real-time backswing and synchronized impact follow-through.
    /// </summary>
    public sealed class GolferAvatar : MonoBehaviour
    {
        private Transform _torsoPivot;
        private Transform _armsPivot;
        private Transform _clubHead;
        private float _swingTargetAngle;
        private float _currentAngle;
        private float _followThroughTimer;
        private bool _isPutting;

        private void Awake()
        {
            BuildMesh();
        }

        public void PositionAtBall(Vector3 ballPos, float aimYawRad, bool isPutting)
        {
            _isPutting = isPutting;
            Vector3 fwd = new Vector3(Mathf.Sin(aimYawRad), 0f, -Mathf.Cos(aimYawRad));
            Vector3 left = new Vector3(-fwd.z, 0f, fwd.x); // stands to the left of the target line (right-handed golfer)
            float standDist = isPutting ? 0.56f : 0.72f;
            transform.position = ballPos + left * standDist - fwd * 0.08f;
            // Face the ball (rightward relative to target line)
            transform.rotation = Quaternion.LookRotation(-left, Vector3.up);
            _swingTargetAngle = 0f;
            _followThroughTimer = 0f;
        }

        public void SetBackswing(float normalizedPower)
        {
            _followThroughTimer = 0f;
            float maxDeg = _isPutting ? 36f : 118f;
            _swingTargetAngle = -Mathf.Clamp(normalizedPower, 0f, 1.05f) * maxDeg;
        }

        public void TriggerImpactSwing()
        {
            _swingTargetAngle = _isPutting ? 34f : 115f;
            _followThroughTimer = 1.15f;
        }

        public void ResetAddress()
        {
            _swingTargetAngle = 0f;
            _followThroughTimer = 0f;
        }

        public void SetVisible(bool visible)
        {
            gameObject.SetActive(visible);
        }

        private void Update()
        {
            if (_followThroughTimer > 0f)
            {
                _followThroughTimer -= Time.unscaledDeltaTime;
                if (_followThroughTimer <= 0f) _swingTargetAngle = 0f;
            }

            float speed = _followThroughTimer > 0.75f ? 26f : 11f;
            _currentAngle = Mathf.Lerp(_currentAngle, _swingTargetAngle, Time.unscaledDeltaTime * speed);

            if (_armsPivot != null)
            {
                // Swing rotates cleanly around local Z (backswing away from target, follow-through toward target!)
                _armsPivot.localRotation = Quaternion.Euler(0f, 0f, _currentAngle);
            }
            if (_torsoPivot != null)
            {
                float breath = Mathf.Sin(Time.time * 2.4f) * 0.010f;
                _torsoPivot.localPosition = new Vector3(0f, 0.92f + breath, 0f);
                _torsoPivot.localRotation = Quaternion.Euler(14f, _currentAngle * 0.26f, 0f);
            }
        }

        private void BuildMesh()
        {
            var trousersMat = GullaneHoleWorld.CreateLitMaterial(new Color(0.76f, 0.72f, 0.62f, 1f), 0.06f); // warm stone
            var jumperMat   = GullaneHoleWorld.CreateLitMaterial(new Color(0.14f, 0.24f, 0.35f, 1f), 0.08f); // Scottish links navy
            var collarMat   = GullaneHoleWorld.CreateLitMaterial(new Color(0.94f, 0.92f, 0.86f, 1f), 0.08f); // cream collar
            var capMat      = GullaneHoleWorld.CreateLitMaterial(new Color(0.32f, 0.35f, 0.27f, 1f), 0.06f); // tweed olive flat cap
            var skinMat     = GullaneHoleWorld.CreateLitMaterial(new Color(0.89f, 0.74f, 0.63f, 1f), 0.14f);
            var shoeMat     = GullaneHoleWorld.CreateLitMaterial(new Color(0.24f, 0.19f, 0.16f, 1f), 0.22f);
            var shaftMat    = GullaneHoleWorld.CreateLitMaterial(new Color(0.24f, 0.26f, 0.28f, 1f), 0.50f);
            var headMat     = GullaneHoleWorld.CreateLitMaterial(new Color(0.82f, 0.84f, 0.86f, 1f), 0.60f);

            // Balanced golf stance legs
            for (int side = -1; side <= 1; side += 2)
            {
                Part(PrimitiveType.Capsule, transform, $"Leg_{side}", new Vector3(side * 0.135f, 0.44f, 0f), new Vector3(0.135f, 0.44f, 0.145f), trousersMat);
                Part(PrimitiveType.Sphere, transform, $"Shoe_{side}", new Vector3(side * 0.14f, 0.055f, 0.05f), new Vector3(0.135f, 0.095f, 0.23f), shoeMat);
            }

            // Torso pivot
            _torsoPivot = new GameObject("Torso").transform;
            _torsoPivot.SetParent(transform, false);
            _torsoPivot.localPosition = new Vector3(0f, 0.92f, 0f);
            Part(PrimitiveType.Capsule, _torsoPivot, "Jumper", new Vector3(0f, 0.24f, 0f), new Vector3(0.34f, 0.30f, 0.21f), jumperMat);
            Part(PrimitiveType.Sphere, _torsoPivot, "Collar", new Vector3(0f, 0.46f, 0.01f), new Vector3(0.16f, 0.07f, 0.16f), collarMat);
            Part(PrimitiveType.Sphere, _torsoPivot, "Head", new Vector3(0f, 0.59f, 0.03f), new Vector3(0.20f, 0.22f, 0.21f), skinMat);
            // Scottish tweed flat cap with peak facing ball (+Z)
            Part(PrimitiveType.Sphere, _torsoPivot, "FlatCapCrown", new Vector3(0f, 0.68f, 0.03f), new Vector3(0.23f, 0.085f, 0.25f), capMat);
            Part(PrimitiveType.Sphere, _torsoPivot, "FlatCapPeak", new Vector3(0f, 0.655f, 0.13f), new Vector3(0.15f, 0.035f, 0.11f), capMat);

            // Arms & club pivot positioned at chest/shoulders; ball sits in front at +Z ~ 0.72 m, y ~ 0.02 m
            _armsPivot = new GameObject("ArmsClub").transform;
            _armsPivot.SetParent(_torsoPivot, false);
            _armsPivot.localPosition = new Vector3(0f, 0.38f, 0.08f);

            // Exact local coordinates in _armsPivot (torso pitched +14°): hands hang down & slightly forward; ball sits at (0, -1.24, 0.54)
            Vector3 hands = new Vector3(0f, -0.44f, 0.16f);
            Vector3 clubEnd = new Vector3(0f, -1.24f, 0.54f);

            // Left & right arms sloping cleanly from shoulders to the grip
            BuildLimb(_armsPivot, "LeftArm", new Vector3(-0.16f, -0.02f, 0.02f), hands, 0.085f, jumperMat);
            BuildLimb(_armsPivot, "RightArm", new Vector3(0.16f, -0.02f, 0.02f), hands, 0.085f, jumperMat);
            Part(PrimitiveType.Sphere, _armsPivot, "Hands", hands, Vector3.one * 0.095f, skinMat);

            // Golf club shaft pointing cleanly from hands straight down to the ball!
            BuildLimb(_armsPivot, "ClubShaft", hands, clubEnd, 0.020f, shaftMat);
            _clubHead = Part(PrimitiveType.Sphere, _armsPivot, "ClubHead", clubEnd + new Vector3(0.03f, -0.01f, 0.02f), new Vector3(0.11f, 0.055f, 0.075f), headMat).transform;
        }

        private static GameObject BuildLimb(Transform parent, string name, Vector3 a, Vector3 b, float diameter, Material mat)
        {
            Vector3 diff = b - a;
            float len = diff.magnitude;
            var go = Part(PrimitiveType.Cylinder, parent, name, (a + b) * 0.5f, new Vector3(diameter, len * 0.5f, diameter), mat);
            go.transform.localRotation = Quaternion.FromToRotation(Vector3.up, diff.normalized);
            return go;
        }

        private static GameObject Part(PrimitiveType type, Transform parent, string name, Vector3 pos, Vector3 scale, Material mat)
        {
            var go = GameObject.CreatePrimitive(type);
            go.name = name;
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;
            go.transform.localScale = scale;
            var col = go.GetComponent<Collider>();
            if (col != null)
            {
                if (Application.isPlaying) Destroy(col);
                else DestroyImmediate(col);
            }
            var mr = go.GetComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;
            mr.receiveShadows = true;
            return go;
        }
    }
}
