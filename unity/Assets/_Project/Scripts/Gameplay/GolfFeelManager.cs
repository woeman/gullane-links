using System.Collections;
using UnityEngine;

namespace GullaneLinks.Gameplay
{
    /// <summary>
    /// Craft-game-floors feel manager: single owner of Time.timeScale (hit-stop + putt slow-mo),
    /// unscaled easing tweens, camera FOV punch, and soft-textured particle bursts (turf, sand, confetti).
    /// </summary>
    public sealed class GolfFeelManager : MonoBehaviour
    {
        [Header("Tunables")]
        [SerializeField] private float pureHitStopSec = 0.055f;
        [SerializeField] private float pureFovKickDeg = 3.5f;
        [SerializeField] private float puttSlowMoScale = 0.42f;

        private Coroutine _hitStopRoutine;
        private Coroutine _fovRoutine;
        private ParticleSystem _burstPs;
        private Material _softParticleMat;
        private bool _puttSlowActive;

        public static float OutCubic(float t) => 1f - Mathf.Pow(1f - Mathf.Clamp01(t), 3f);

        public static float OutBack(float t)
        {
            const float c1 = 1.70158f;
            const float c3 = c1 + 1f;
            float x = Mathf.Clamp01(t) - 1f;
            return 1f + c3 * x * x * x + c1 * x * x;
        }

        public static IEnumerator Tween(float duration, System.Action<float> apply, System.Func<float, float> ease, bool unscaled = true)
        {
            float elapsed = 0f;
            while (elapsed < duration)
            {
                elapsed += unscaled ? Time.unscaledDeltaTime : Time.deltaTime;
                apply(ease(Mathf.Clamp01(elapsed / Mathf.Max(0.001f, duration))));
                yield return null;
            }
            apply(1f);
        }

        private void Awake()
        {
            CreateSoftParticleBurst();
        }

        private void OnDisable()
        {
            Time.timeScale = 1f;
            _puttSlowActive = false;
        }

        public void TriggerStrikeJuice(Camera cam, Vector3 pos, bool isPure, bool isSand, bool isIronOrWedge, GolfCameraRig cameraRig = null)
        {
            if (isSand)
                EmitBurst(pos, new Color(0.91f, 0.85f, 0.65f, 0.9f), 28, 4.5f, 0.14f);
            else if (isIronOrWedge)
                EmitBurst(pos, new Color(0.45f, 0.56f, 0.28f, 0.9f), 18, 3.8f, 0.10f);

            if (isPure)
            {
                EmitBurst(pos + Vector3.up * 0.05f, new Color(0.98f, 0.89f, 0.62f, 0.95f), 14, 2.8f, 0.08f);
                TriggerHapticImpact(heavy: true);
                if (_hitStopRoutine != null) StopCoroutine(_hitStopRoutine);
                _hitStopRoutine = StartCoroutine(HitStopCoroutine());
                if (cameraRig != null)
                {
                    cameraRig.TriggerStrikeImpulse(1.0f);
                }
                else if (cam != null)
                {
                    if (_fovRoutine != null) StopCoroutine(_fovRoutine);
                    _fovRoutine = StartCoroutine(FovKickCoroutine(cam));
                }
            }
            else
            {
                TriggerHapticImpact(heavy: false);
            }
        }

        public static void TriggerHapticImpact(bool heavy)
        {
#if (UNITY_IOS || UNITY_ANDROID) && !UNITY_EDITOR
            if (heavy) Handheld.Vibrate();
#endif
        }

        public void TriggerLandingBurst(Vector3 pos, bool isSand, float scale = 1f)
        {
            if (isSand)
                EmitBurst(pos, new Color(0.91f, 0.85f, 0.65f, 0.9f), Mathf.RoundToInt(22 * scale), 3.2f * scale, 0.12f);
            else
                EmitBurst(pos, new Color(0.56f, 0.62f, 0.34f, 0.85f), Mathf.RoundToInt(10 * scale), 2.1f * scale, 0.08f);
        }

        public void TriggerCelebrationConfetti(Vector3 cupPos)
        {
            EmitBurst(cupPos + Vector3.up * 0.25f, new Color(0.95f, 0.82f, 0.38f, 1f), 24, 5.2f, 0.12f);
            EmitBurst(cupPos + Vector3.up * 0.25f, new Color(0.42f, 0.66f, 0.32f, 1f), 18, 4.6f, 0.11f);
            EmitBurst(cupPos + Vector3.up * 0.25f, new Color(0.98f, 0.96f, 0.90f, 1f), 18, 4.8f, 0.10f);
        }

        public void SetPuttDramaSlowMo(bool active)
        {
            if (_puttSlowActive == active) return;
            _puttSlowActive = active;
            if (_hitStopRoutine == null)
            {
                Time.timeScale = active ? puttSlowMoScale : 1f;
            }
        }

        public void ResetTimeScale()
        {
            if (_hitStopRoutine != null) { StopCoroutine(_hitStopRoutine); _hitStopRoutine = null; }
            _puttSlowActive = false;
            Time.timeScale = 1f;
        }

        private IEnumerator HitStopCoroutine()
        {
            Time.timeScale = 0.05f;
            try
            {
                float elapsed = 0f;
                while (elapsed < pureHitStopSec)
                {
                    elapsed += Time.unscaledDeltaTime;
                    yield return null;
                }
            }
            finally
            {
                _hitStopRoutine = null;
                Time.timeScale = _puttSlowActive ? puttSlowMoScale : 1f;
            }
        }

        private IEnumerator FovKickCoroutine(Camera cam)
        {
            float baseFov = cam.fieldOfView;
            yield return Tween(0.09f, f => cam.fieldOfView = Mathf.Lerp(baseFov, baseFov + pureFovKickDeg, f), OutCubic, true);
            yield return Tween(0.24f, f => cam.fieldOfView = Mathf.Lerp(baseFov + pureFovKickDeg, baseFov, f), OutCubic, true);
            cam.fieldOfView = baseFov;
            _fovRoutine = null;
        }

        private void EmitBurst(Vector3 pos, Color color, int count, float speed, float size)
        {
            if (_burstPs == null) return;
            _burstPs.transform.position = pos;
            var main = _burstPs.main;
            main.startColor = color;
            main.startSpeed = new ParticleSystem.MinMaxCurve(speed * 0.45f, speed);
            main.startSize = new ParticleSystem.MinMaxCurve(size * 0.55f, size);
            _burstPs.Emit(count);
        }

        private void CreateSoftParticleBurst()
        {
            var go = new GameObject("GolfParticles");
            go.transform.SetParent(transform, false);
            _burstPs = go.AddComponent<ParticleSystem>();
            _burstPs.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
            var main = _burstPs.main;
            main.playOnAwake = false;
            main.loop = false;
            main.duration = 1f;
            main.startLifetime = new ParticleSystem.MinMaxCurve(0.35f, 0.72f);
            main.gravityModifier = 1.4f;
            main.simulationSpace = ParticleSystemSimulationSpace.World;
            main.maxParticles = 256;

            var emission = _burstPs.emission;
            emission.enabled = false;

            var shape = _burstPs.shape;
            shape.enabled = true;
            shape.shapeType = ParticleSystemShapeType.Cone;
            shape.angle = 32f;
            shape.radius = 0.06f;
            go.transform.rotation = Quaternion.Euler(-90f, 0f, 0f);

            var sizeOverLife = _burstPs.sizeOverLifetime;
            sizeOverLife.enabled = true;
            sizeOverLife.size = new ParticleSystem.MinMaxCurve(1f, AnimationCurve.EaseInOut(0f, 1f, 1f, 0f));

            // Procedural circular soft radial alpha texture (no blocky squares!)
            const int res = 32;
            var tex = new Texture2D(res, res, TextureFormat.RGBA32, false);
            for (int y = 0; y < res; y++)
            {
                for (int x = 0; x < res; x++)
                {
                    float dx = (x + 0.5f) / res * 2f - 1f;
                    float dy = (y + 0.5f) / res * 2f - 1f;
                    float a = Mathf.Clamp01(1f - Mathf.Sqrt(dx * dx + dy * dy));
                    tex.SetPixel(x, y, new Color(1f, 1f, 1f, a * a));
                }
            }
            tex.Apply();

            var shader = Shader.Find("Sprites/Default") ?? Shader.Find("Universal Render Pipeline/Particles/Unlit");
            _softParticleMat = new Material(shader);
            _softParticleMat.mainTexture = tex;

            var renderer = go.GetComponent<ParticleSystemRenderer>();
            renderer.sharedMaterial = _softParticleMat;
        }
    }
}
