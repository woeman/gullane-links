using System.Collections;
using Unity.Cinemachine;
using UnityEngine;
using GullaneLinks.Course;

namespace GullaneLinks.Gameplay
{
    public enum GolfCameraMode { Aim, Flight, Replay, PuttDrama, Celebration }

    /// <summary>
    /// Cinemachine 3 camera rig for Gullane Links.
    /// Owns four CinemachineCamera virtual cameras (Aim, Flight, PuttDrama, Celebration)
    /// blended seamlessly by CinemachineBrain, plus CinemachineImpulse strike feedback and FOV punch.
    /// </summary>
    public sealed class GolfCameraRig : MonoBehaviour
    {
        private Camera _mainCamera;
        private CinemachineBrain _brain;
        private CinemachineCamera _vcamAim;
        private CinemachineCamera _vcamFlight;
        private CinemachineCamera _vcamPuttDrama;
        private CinemachineCamera _vcamCelebration;
        private CinemachineImpulseSource _impulseSource;

        private GolfCameraMode _mode = GolfCameraMode.Aim;
        private Vector3 _aimVel;
        private Vector3 _flightVel;
        private Vector3 _lookCurrent;
        private float _baseFov = 54f;
        private Coroutine _fovRoutine;

        public GolfCameraMode ActiveMode => _mode;

        public void Initialize(Camera mainCam)
        {
            _mainCamera = mainCam != null ? mainCam : Camera.main;
            if (_mainCamera == null) return;
            _baseFov = _mainCamera.fieldOfView > 20f ? _mainCamera.fieldOfView : 54f;

            _brain = _mainCamera.GetComponent<CinemachineBrain>();
            if (_brain == null) _brain = _mainCamera.gameObject.AddComponent<CinemachineBrain>();
            _brain.DefaultBlend = new CinemachineBlendDefinition(CinemachineBlendDefinition.Styles.EaseInOut, 0.55f);
            _brain.UpdateMethod = CinemachineBrain.UpdateMethods.LateUpdate;
            _brain.IgnoreTimeScale = true;

            _vcamAim = CreateVcam("Vcam_Aim", 20, addImpulseListener: true);
            _vcamFlight = CreateVcam("Vcam_Flight", 10, addImpulseListener: true);
            _vcamPuttDrama = CreateVcam("Vcam_PuttDrama", 10, addImpulseListener: false);
            _vcamCelebration = CreateVcam("Vcam_Celebration", 10, addImpulseListener: false);

            _impulseSource = gameObject.GetComponent<CinemachineImpulseSource>();
            if (_impulseSource == null) _impulseSource = gameObject.AddComponent<CinemachineImpulseSource>();
            _impulseSource.ImpulseDefinition.ImpulseShape = CinemachineImpulseDefinition.ImpulseShapes.Bump;
            _impulseSource.ImpulseDefinition.ImpulseDuration = 0.16f;
            _impulseSource.DefaultVelocity = new Vector3(0.06f, -0.10f, 0.04f);

            SetMode(GolfCameraMode.Aim);
        }

        private CinemachineCamera CreateVcam(string name, int priority, bool addImpulseListener)
        {
            var go = new GameObject(name);
            go.transform.SetParent(transform, false);
            var vcam = go.AddComponent<CinemachineCamera>();
            vcam.Priority.Enabled = true;
            vcam.Priority.Value = priority;
            var lens = vcam.Lens;
            lens.FieldOfView = _baseFov;
            lens.NearClipPlane = 0.15f;
            lens.FarClipPlane = 6500f;
            vcam.Lens = lens;
            if (addImpulseListener)
            {
                var listener = go.AddComponent<CinemachineImpulseListener>();
                listener.Gain = 0.65f;
            }
            return vcam;
        }

        public void SetMode(GolfCameraMode mode)
        {
            _mode = mode;
            if (_vcamAim == null) return;
            _vcamAim.Priority.Value = mode == GolfCameraMode.Aim ? 20 : 10;
            _vcamFlight.Priority.Value = (mode == GolfCameraMode.Flight || mode == GolfCameraMode.Replay) ? 20 : 10;
            _vcamPuttDrama.Priority.Value = mode == GolfCameraMode.PuttDrama ? 20 : 10;
            _vcamCelebration.Priority.Value = mode == GolfCameraMode.Celebration ? 20 : 10;
        }

        public void TriggerStrikeImpulse(float strength = 1f)
        {
            if (_impulseSource != null)
            {
                _impulseSource.GenerateImpulse(strength);
            }
            if (_fovRoutine != null) StopCoroutine(_fovRoutine);
            _fovRoutine = StartCoroutine(FovPunchCoroutine(3.2f * strength));
        }

        private IEnumerator FovPunchCoroutine(float kickDeg)
        {
            var active = GetActiveVcam();
            if (active == null) yield break;

            float elapsed = 0f;
            while (elapsed < 0.09f)
            {
                elapsed += Time.unscaledDeltaTime;
                float t = GolfFeelManager.OutCubic(elapsed / 0.09f);
                SetVcamFov(active, Mathf.Lerp(_baseFov, _baseFov + kickDeg, t));
                yield return null;
            }
            elapsed = 0f;
            while (elapsed < 0.28f)
            {
                elapsed += Time.unscaledDeltaTime;
                float t = GolfFeelManager.OutCubic(elapsed / 0.28f);
                SetVcamFov(active, Mathf.Lerp(_baseFov + kickDeg, _baseFov, t));
                yield return null;
            }
            SetVcamFov(active, _baseFov);
            _fovRoutine = null;
        }

        private CinemachineCamera GetActiveVcam() => _mode switch
        {
            GolfCameraMode.Flight => _vcamFlight,
            GolfCameraMode.Replay => _vcamFlight,
            GolfCameraMode.PuttDrama => _vcamPuttDrama,
            GolfCameraMode.Celebration => _vcamCelebration,
            _ => _vcamAim
        };

        private static void SetVcamFov(CinemachineCamera vcam, float fov)
        {
            if (vcam == null) return;
            var l = vcam.Lens;
            l.FieldOfView = fov;
            vcam.Lens = l;
        }

        public void SnapAim(GullaneHoleWorld world, Vector3 ballPos, float aimYawRad, bool putting)
        {
            SetMode(GolfCameraMode.Aim);
            float camAspect = _mainCamera != null ? _mainCamera.aspect : 0.5f;
            float portraitT = Mathf.Clamp01((0.9f - camAspect) / 0.45f);
            SetVcamFov(_vcamAim, Mathf.Lerp(_baseFov, 60f, portraitT));

            ComputeAimPose(world, ballPos, aimYawRad, putting, camAspect, out Vector3 desired, out Vector3 lookTarget);
            if (_vcamAim != null)
            {
                _vcamAim.transform.position = desired;
                _vcamAim.transform.LookAt(lookTarget);
                _vcamAim.PreviousStateIsValid = false;
            }
            if (_brain != null)
            {
                _brain.ActiveBlend = null;
            }
            if (_mainCamera != null)
            {
                _mainCamera.transform.position = desired;
                _mainCamera.transform.LookAt(lookTarget);
            }
            _lookCurrent = lookTarget;
            _aimVel = Vector3.zero;
        }

        public void UpdateAim(GullaneHoleWorld world, Vector3 ballPos, float aimYawRad, bool putting)
        {
            if (_mode != GolfCameraMode.Aim) SetMode(GolfCameraMode.Aim);
            float camAspect = _mainCamera != null ? _mainCamera.aspect : 0.5f;
            float portraitT = Mathf.Clamp01((0.9f - camAspect) / 0.45f);
            if (_fovRoutine == null) SetVcamFov(_vcamAim, Mathf.Lerp(_baseFov, 60f, portraitT));

            ComputeAimPose(world, ballPos, aimYawRad, putting, camAspect, out Vector3 desired, out Vector3 lookTarget);
            if (_vcamAim != null)
            {
                _vcamAim.transform.position = Vector3.SmoothDamp(_vcamAim.transform.position, desired, ref _aimVel, 0.16f, Mathf.Infinity, Time.unscaledDeltaTime);
                _lookCurrent = Vector3.Lerp(_lookCurrent, lookTarget, Time.unscaledDeltaTime * 7.5f);
                _vcamAim.transform.LookAt(_lookCurrent);
            }
        }

        private static void ComputeAimPose(GullaneHoleWorld world, Vector3 ballPos, float aimYawRad, bool putting, float camAspect, out Vector3 desired, out Vector3 lookTarget)
        {
            Vector3 fwd = new Vector3(Mathf.Sin(aimYawRad), 0f, -Mathf.Cos(aimYawRad));
            Vector3 right = new Vector3(fwd.z, 0f, -fwd.x);
            float portraitT = Mathf.Clamp01((0.9f - camAspect) / 0.45f);

            if (putting)
            {
                // Elevated green-reader angle framing BOTH ball and cup cleanly in upper-middle 60% above bottom HUD
                float distToPin = Vector2.Distance(new Vector2(ballPos.x, ballPos.z), new Vector2(world.PinPos.x, world.PinPos.z));
                float back = Mathf.Clamp(2.4f + distToPin * 0.25f + portraitT * 0.6f, 2.4f, 4.8f);
                float lift = Mathf.Clamp(1.45f + distToPin * 0.10f + portraitT * 0.35f, 1.45f, 2.5f);
                desired = ballPos - fwd * back + right * 0.16f + Vector3.up * lift;
                desired.y = Mathf.Max(desired.y, world.HeightAt(desired.x, desired.z) + 0.9f);
                lookTarget = ballPos + fwd * Mathf.Clamp(distToPin * 0.55f, 0.7f, 5.2f) - Vector3.up * (0.45f + portraitT * 0.25f);
            }
            else
            {
                // On portrait iPhone, step gently back & center right offset so golfer + ball + fairway frame like a postcard!
                float back = Mathf.Lerp(5.8f, 7.6f, portraitT);
                float rightOff = Mathf.Lerp(1.05f, 0.18f, portraitT);
                float lift = Mathf.Lerp(2.55f, 2.85f, portraitT);
                desired = ballPos - fwd * back + right * rightOff + Vector3.up * lift;
                desired.y = Mathf.Max(desired.y, world.HeightAt(desired.x, desired.z) + 0.9f);
                lookTarget = ballPos + fwd * 44f + Vector3.up * Mathf.Lerp(1.6f, 0.4f, portraitT);
            }
        }

        public void UpdateFlight(GullaneHoleWorld world, Vector3 ballPos, float aimYawRad, bool isReplay, bool puttDrama)
        {
            Vector3 fwd = new Vector3(Mathf.Sin(aimYawRad), 0f, -Mathf.Cos(aimYawRad));
            Vector3 right = new Vector3(fwd.z, 0f, -fwd.x);

            if (puttDrama)
            {
                if (_mode != GolfCameraMode.PuttDrama) SetMode(GolfCameraMode.PuttDrama);
                Vector3 desired = world.PinPos - fwd * 2.1f + right * 0.85f + Vector3.up * 0.72f;
                desired.y = Mathf.Max(desired.y, world.HeightAt(desired.x, desired.z) + 0.45f);
                if (_vcamPuttDrama != null)
                {
                    _vcamPuttDrama.transform.position = Vector3.Lerp(_vcamPuttDrama.transform.position, desired, Time.unscaledDeltaTime * 6f);
                    _vcamPuttDrama.transform.LookAt(Vector3.Lerp(ballPos, world.PinPos, 0.55f) + Vector3.up * 0.06f);
                }
                return;
            }

            var targetMode = isReplay ? GolfCameraMode.Replay : GolfCameraMode.Flight;
            if (_mode != targetMode)
            {
                // Seed flight cam smoothly from current camera pose so blend has zero snap
                if (_vcamFlight != null && _mainCamera != null)
                    _vcamFlight.transform.SetPositionAndRotation(_mainCamera.transform.position, _mainCamera.transform.rotation);
                SetMode(targetMode);
            }

            Vector3 followDesired;
            if (isReplay)
            {
                followDesired = ballPos - fwd * 8.2f + right * 4.8f + Vector3.up * 3.6f;
            }
            else
            {
                float lift = Mathf.Clamp((ballPos.y - world.HeightAt(ballPos.x, ballPos.z)) * 0.35f, 1.8f, 9.2f);
                followDesired = ballPos - fwd * 9.4f + right * 0.6f + Vector3.up * (2.6f + lift * 0.35f);
            }
            followDesired.y = Mathf.Max(followDesired.y, world.HeightAt(followDesired.x, followDesired.z) + 0.6f);

            if (_vcamFlight != null)
            {
                _vcamFlight.transform.position = Vector3.SmoothDamp(_vcamFlight.transform.position, followDesired, ref _flightVel, 0.22f, Mathf.Infinity, Time.unscaledDeltaTime);
                _lookCurrent = Vector3.Lerp(_lookCurrent, ballPos + Vector3.up * 0.25f, Time.unscaledDeltaTime * 10f);
                _vcamFlight.transform.LookAt(_lookCurrent);
            }
        }

        public void UpdateCelebration(GullaneHoleWorld world)
        {
            if (_mode != GolfCameraMode.Celebration) SetMode(GolfCameraMode.Celebration);
            float ang = Time.unscaledTime * 0.42f;
            Vector3 desired = world.PinPos + new Vector3(Mathf.Cos(ang) * 4.6f, 2.0f, Mathf.Sin(ang) * 4.6f);
            desired.y = Mathf.Max(desired.y, world.HeightAt(desired.x, desired.z) + 0.85f);
            if (_vcamCelebration != null)
            {
                _vcamCelebration.transform.position = Vector3.Lerp(_vcamCelebration.transform.position, desired, Time.unscaledDeltaTime * 2.5f);
                _vcamCelebration.transform.LookAt(world.PinPos + Vector3.up * 0.35f);
            }
        }
    }
}
