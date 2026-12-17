using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.SceneManagement;
using GullaneLinks.Audio;
using GullaneLinks.Caddie;
using GullaneLinks.Core;
using GullaneLinks.Course;
using GullaneLinks.Physics;
using GullaneLinks.UI;

namespace GullaneLinks.Gameplay
{
    public enum HoleRunState { Ready, Aim, Flight, Replay, HoleComplete, RoundComplete }

    public sealed class ShotHighlight
    {
        public int holeNumber;
        public float score;
        public ClubSpec club;
        public ShotResult result;
        public Vector3 pinPos;
    }

    /// <summary>
    /// Single run-state owner for Gullane Links CourseScene (per craft-game-floors playable-loop).
    /// Drives real 18-hole Gullane DEM progression, effortless Easy/Relaxed controls with auto-calibrated
    /// target zones & live aim arcs, deterministic 240 Hz BallSimulator playback, dramatic slow-mo putting
    /// into the recessed 3D cup, Shot-of-the-Round replay, Hamish caddie reactions, and 5-theme atmosphere sync.
    /// </summary>
    public sealed class GolfCourseController : MonoBehaviour
    {
        [Header("Scene References")]
        public GullaneHoleWorld world;
        public CourseHudController hud;
        public GolfAudioSynth audioSynth;
        public GolfFeelManager feel;
        public Camera mainCamera;
        public Light directionalSun;
        public ThemeCatalogSO themeCatalog;

        public HoleRunState State { get; private set; } = HoleRunState.Ready;
        public event Action<HoleRunState> StateChanged;

        public int CurrentHoleIndex => _roundHoleOffset;
        public int StrokesThisHole => _strokesThisHole;
        public int TotalStrokes => _totalStrokes;
        public int TotalPar => _totalPar;
        public float TargetPowerNorm => _targetPowerNorm;
        public Vector3 BallPosition => _ballTransform != null ? _ballTransform.position : _ballPos;
        public Vector3 BallRestPosition => _ballPos;
        public float FlightElapsed => _flightElapsed;
        public ShotResult ActiveShot => _activeShot;
        public ShotHighlight BestShot => _bestShot;

        private HamishCaddie _hamish;
        private GolferAvatar _golfer;
        private GolfCameraRig _cameraRig;
        private Transform _ballTransform;
        private TrailRenderer _ballTrail;
        private LineRenderer _aimArcLine;
        private LineRenderer _landingRing;
        private readonly List<Transform> _arcPearls = new List<Transform>();
        private readonly List<HoleScoreRow> _scorecardRows = new List<HoleScoreRow>();

        private int _roundHoleOffset;
        private int _roundLength;
        private int _strokesThisHole;
        private int _totalStrokes;
        private int _totalPar;
        private int _totalPutts;
        private int _longestDriveThisRound;

        private Vector3 _ballPos;
        private Vector3 _lastSafePos;
        private float _aimYawRad;
        private int _clubIndex;
        private int _suggestedClubIndex;
        private WindState _wind;

        // Easy hold-to-power swing state
        private bool _chargingSwing;
        private float _chargeValue;
        private float _chargeDir = 1f;
        private float _targetPowerNorm = 0.85f;
        private int _lastTickBucket = -1;

        // Flight / Replay playback state
        private ShotResult _activeShot;
        private ClubSpec _activeClub;
        private float _flightElapsed;
        private int _nextEventIdx;
        private bool _isReplayPlayback;
        private float _cupDropTimer;
        private Vector3 _cupDropStart;
        private ShotHighlight _bestShot;

        private bool _draggingAim;
        private float _lastPointerX;

        private void Start()
        {
            _hamish = new HamishCaddie();
            if (mainCamera == null) mainCamera = Camera.main;

            var rigGo = new GameObject("GolfCameraRig");
            rigGo.transform.SetParent(transform, false);
            _cameraRig = rigGo.AddComponent<GolfCameraRig>();
            _cameraRig.Initialize(mainCamera);

            if (audioSynth != null)
            {
                audioSynth.sfxVolume = GullaneSessionSettings.SoundEnabled ? 0.85f : 0f;
                audioSynth.ambienceVolume = GullaneSessionSettings.SoundEnabled ? 0.35f : 0f;
            }

            CreateBallAndAimVisuals();
            WireHudEvents();

            _roundLength = GullaneSessionSettings.RoundHoles;
            world.Initialize(GullaneSessionSettings.CourseId);
            ApplyThemeToWorld(themeCatalog != null ? themeCatalog.GetById(GullaneSessionSettings.ThemeId) : null);

            BeginHole(0);
        }

        private void WireHudEvents()
        {
            if (hud == null) return;
            hud.OnSwingPressStart += BeginSwingCharge;
            hud.OnSwingPressRelease += ReleaseSwingCharge;
            hud.OnClubStep += StepClub;
            hud.OnNextHoleClicked += AdvanceNextHole;
            hud.OnReplayShotClicked += PlayBestShotReplay;
            hud.OnPlayAgainClicked += RestartRound;
            hud.OnTitleClicked += ReturnToTitle;
            hud.OnToggleDifficultyClicked += ToggleDifficulty;
            hud.OnSkipHoleClicked += AdvanceNextHole;
            hud.OnRestartClicked += RestartRound;
            hud.OnThemeApplied += ApplyThemeToWorld;
        }

        private void SetState(HoleRunState next)
        {
            State = next;
            StateChanged?.Invoke(next);
        }

        public void BeginHole(int holeOffset)
        {
            feel?.ResetTimeScale();
            _roundHoleOffset = holeOffset;
            _strokesThisHole = 0;

            string teeSet = GullaneSessionSettings.Mode == GolfMode.Pro ? "white" : "yellow";
            world.BuildHole(_roundHoleOffset, teeSet);

            // Gentle links breeze (calmer in Easy mode)
            var rng = new System.Random((_roundHoleOffset + 1) * 1337 + 7);
            float baseSpeed = GullaneSessionSettings.Mode == GolfMode.Pro ? 5.5f : 3.2f;
            _wind = new WindState
            {
                dirRad = (float)(rng.NextDouble() * Mathf.PI * 2.0),
                speedMps = baseSpeed + (float)rng.NextDouble() * 2.4f
            };
            world.SetWind(_wind.dirRad, _wind.speedMps);

            _ballPos = new Vector3(world.TeePos.x, world.TeePos.y + BallSimulator.BallRadiusM, world.TeePos.z);
            _lastSafePos = _ballPos;
            _ballTransform.position = _ballPos;
            _ballTrail.Clear();
            _ballTrail.emitting = false;

            hud?.HideHoleComplete();
            var intro = _hamish.HoleIntro(
                world.ActiveHole.number,
                world.ActiveHole.name,
                world.ActiveHole.par,
                world.ActiveHole.yards.ForTee(teeSet),
                GullaneSessionSettings.PlayerName);
            hud?.ShowHamish(intro.text);

            EnterAimState(snapCamera: true);
        }

        private void EnterAimState(bool snapCamera)
        {
            feel?.ResetTimeScale();
            SetState(HoleRunState.Aim);
            _chargingSwing = false;
            _chargeValue = 0f;
            _chargeDir = 1f;
            _lastTickBucket = -1;

            // Auto-aim cleanly toward the pin!
            Vector3 toPin = world.PinPos - _ballPos;
            _aimYawRad = Mathf.Atan2(toPin.x, -toPin.z);

            var lie = world.SurfaceAt(_ballPos.x, _ballPos.z);
            float distYds = Mathf.Sqrt(toPin.x * toPin.x + toPin.z * toPin.z) / 0.9144f;
            float elevDelta = world.PinPos.y - _ballPos.y;
            float relWind = _wind.dirRad - _aimYawRad;
            float windAlong = _wind.speedMps * Mathf.Cos(relWind);

            _suggestedClubIndex = CourseDataLoader.SuggestClubIndex(world.Bag, distYds, lie, elevDelta, windAlong, GullaneSessionSettings.Mode);
            _clubIndex = _suggestedClubIndex;

            bool putting = IsCurrentClubPutter();
            world.SetFlagVisible(!putting || distYds > 4.5f);

            if (_golfer != null)
            {
                _golfer.SetVisible(!putting || distYds > 2.8f);
                _golfer.PositionAtBall(_ballPos, _aimYawRad, putting);
            }

            RecalculateTargetAndPreview();
            RefreshHudForAim();
            hud?.SetAimControlsVisible(true);

            if (snapCamera) SnapCameraBehindBall();
        }

        private void Update()
        {
            if (State == HoleRunState.Aim)
            {
                HandleAimDragInput();
                UpdateSwingCharge();
                UpdateBehindBallCamera();
            }
            else if (State == HoleRunState.Flight || State == HoleRunState.Replay)
            {
                UpdateFlightPlayback();
            }
            else if (State == HoleRunState.HoleComplete)
            {
                UpdateCelebrationCamera();
            }
        }

        // ------------------------------------------------------------------ Easy Aim & Swing Controls

        private void HandleAimDragInput()
        {
            if (hud != null && (hud.AnyModalOpen || hud.IsHoldingSwing)) { _draggingAim = false; return; }
            var ptr = Pointer.current;
            if (ptr == null) return;

            bool pressed = ptr.press.isPressed;
            Vector2 pos = ptr.position.ReadValue();

            // Ignore drags inside the bottom 26% control bar so club/swing buttons never spin the aim
            if (pressed && !_draggingAim)
            {
                if (pos.y > Screen.height * 0.27f && pos.y < Screen.height * 0.86f)
                {
                    _draggingAim = true;
                    _lastPointerX = pos.x;
                }
            }
            else if (!pressed)
            {
                _draggingAim = false;
            }

            if (_draggingAim)
            {
                float dx = pos.x - _lastPointerX;
                _lastPointerX = pos.x;
                if (Mathf.Abs(dx) > 0.25f)
                {
                    float sens = IsCurrentClubPutter() ? 0.0022f : 0.0036f;
                    _aimYawRad += dx * sens;
                    _golfer?.PositionAtBall(_ballPos, _aimYawRad, IsCurrentClubPutter());
                    RecalculateTargetAndPreview();
                }
            }
        }

        private void BeginSwingCharge()
        {
            if (State != HoleRunState.Aim) return;
            _chargingSwing = true;
            _chargeValue = 0.08f;
            _chargeDir = 1f;
            _lastTickBucket = 0;
            audioSynth?.PlayUiClick();
        }

        private void UpdateSwingCharge()
        {
            if (!_chargingSwing) return;
            // Gentle, super-readable oscillation speed (even calmer in Easy mode!)
            float speed = GullaneSessionSettings.Mode == GolfMode.Pro ? 1.15f : 0.72f;
            _chargeValue += _chargeDir * speed * Time.unscaledDeltaTime;
            if (_chargeValue >= 1.04f) { _chargeValue = 1.04f; _chargeDir = -1f; }
            else if (_chargeValue <= 0.08f) { _chargeValue = 0.08f; _chargeDir = 1f; }

            int bucket = Mathf.FloorToInt(_chargeValue * 10f);
            if (bucket != _lastTickBucket)
            {
                _lastTickBucket = bucket;
                audioSynth?.PlayPowerTick(_chargeValue);
            }

            _golfer?.SetBackswing(_chargeValue);
            float sweetW = GullaneSessionSettings.Mode == GolfMode.Pro ? 0.06f : 0.14f;
            bool inSweet = Mathf.Abs(_chargeValue - _targetPowerNorm) <= sweetW;
            hud?.SetPowerMeter(_chargeValue, _targetPowerNorm, true, IsCurrentClubPutter(), inSweet);
        }

        private void ReleaseSwingCharge()
        {
            if (State != HoleRunState.Aim || !_chargingSwing) return;
            _chargingSwing = false;

            float power = Mathf.Clamp(_chargeValue, 0.12f, 1.05f);
            // Easy mode: gentle accuracy forgiveness tied to how close you released to the glowing green target zone!
            float errFromTarget = power - _targetPowerNorm;
            float sweetWindow = GullaneSessionSettings.Mode == GolfMode.Pro ? 0.06f : 0.14f;
            float accuracy = Mathf.Abs(errFromTarget) <= sweetWindow
                ? 0f
                : Mathf.Clamp((errFromTarget - Mathf.Sign(errFromTarget) * sweetWindow) * 1.1f, -0.65f, 0.65f);

            ExecuteSwing(power, accuracy);
        }

        /// <summary>Executes a deterministic golf swing via BallSimulator (also callable in automated verification).</summary>
        public void ExecuteSwing(float power, float accuracy)
        {
            if (State != HoleRunState.Aim) return;
            _chargingSwing = false;

            var club = world.Bag[_clubIndex];
            var lie = world.SurfaceAt(_ballPos.x, _ballPos.z);
            bool putting = club.kind == "putter";

            _strokesThisHole++;
            _totalStrokes++;
            if (putting) _totalPutts++;

            _activeClub = club;
            _activeShot = BallSimulator.SimulateShot(
                world, _ballPos, _aimYawRad, club, power, accuracy, lie, _wind,
                GullaneSessionSettings.Mode, world.PinPos, Vector2.zero, noError: false, recordFrames: true);

            bool isPure = !putting && Mathf.Abs(accuracy) < 0.06f && power >= 0.55f;
            bool isSand = lie == GolfSurface.Bunker || lie == GolfSurface.Beach;
            bool isIronOrWedge = club.kind == "iron" || club.kind == "wedge";

            _golfer?.TriggerImpactSwing();
            audioSynth?.PlaySwingWhoosh(power);
            audioSynth?.PlayStrike(club.kind, power, isPure);
            feel?.TriggerStrikeJuice(mainCamera, _ballPos, isPure, isSand, isIronOrWedge, _cameraRig);

            if (isPure)
            {
                hud?.ShowCallout("PURE STRIKE!", $"{club.name}", 1.25f);
            }

            // Record Shot-of-the-Round highlight candidate
            EvaluateShotHighlight(_activeShot, club);

            _aimArcLine.enabled = false;
            _landingRing.enabled = false;
            SetArcPearlsVisible(false);
            hud?.SetAimControlsVisible(false);

            _ballTrail.Clear();
            _ballTrail.emitting = !putting;
            if (_ballTrail != null)
            {
                Color trailCol = isPure ? new Color(1.0f, 0.87f, 0.45f, 0.85f) : new Color(1f, 1f, 1f, 0.65f);
                _ballTrail.startColor = trailCol;
                _ballTrail.endColor = new Color(trailCol.r, trailCol.g, trailCol.b, 0f);
            }

            _isReplayPlayback = false;
            _flightElapsed = 0f;
            _nextEventIdx = 0;
            _cupDropTimer = 0f;
            SetState(HoleRunState.Flight);
            RefreshHudHeaderOnly();
        }

        private void StepClub(int delta)
        {
            if (State != HoleRunState.Aim || world.Bag == null || world.Bag.Count == 0) return;
            _clubIndex = (_clubIndex + delta + world.Bag.Count) % world.Bag.Count;
            audioSynth?.PlayUiClick();
            bool putting = IsCurrentClubPutter();
            _golfer?.PositionAtBall(_ballPos, _aimYawRad, putting);
            RecalculateTargetAndPreview();
            RefreshHudForAim();
        }

        // ------------------------------------------------------------------ Flight, Putt Drama & Cup Drop

        private void UpdateFlightPlayback()
        {
            if (_activeShot == null || _activeShot.Frames.Count == 0)
            {
                FinishFlight();
                return;
            }

            // Smooth physical cup-drop animation right into the dark recessed 3D cup!
            if (_cupDropTimer > 0f)
            {
                _cupDropTimer -= Time.unscaledDeltaTime;
                float u = 1f - Mathf.Clamp01(_cupDropTimer / 0.28f);
                Vector3 targetCupBottom = new Vector3(world.PinPos.x, world.PinPos.y - 0.085f, world.PinPos.z);
                _ballTransform.position = Vector3.Lerp(_cupDropStart, targetCupBottom, u * u);
                UpdateFlightCamera(_ballTransform.position, true);
                if (_cupDropTimer <= 0f) FinishFlight();
                return;
            }

            // Keep flight true 1x speed; briskly pace late links rollout after first bounce so play stays snappy
            float pace = (_activeClub.kind != "putter" && _flightElapsed > _activeShot.FlightTime + 0.75f) ? 1.45f : 1.0f;
            _flightElapsed += Time.deltaTime * pace;
            var frames = _activeShot.Frames;

            // Sample interpolated frame position
            Vector3 pos = frames[frames.Count - 1].position;
            bool finished = _flightElapsed >= _activeShot.Duration;
            if (!finished)
            {
                int idx = Mathf.Clamp(Mathf.FloorToInt(_flightElapsed * 60f), 0, frames.Count - 2);
                var f0 = frames[idx];
                var f1 = frames[idx + 1];
                float seg = Mathf.Max(0.0001f, f1.time - f0.time);
                float a = Mathf.Clamp01((_flightElapsed - f0.time) / seg);
                pos = Vector3.Lerp(f0.position, f1.position, a);
            }

            // Roll rotation visual
            Vector3 move = pos - _ballTransform.position;
            if (move.sqrMagnitude > 1e-7f)
            {
                Vector3 rollAxis = Vector3.Cross(Vector3.up, move.normalized);
                _ballTransform.Rotate(rollAxis, (move.magnitude / BallSimulator.BallRadiusM) * Mathf.Rad2Deg, Space.World);
            }
            _ballTransform.position = pos;

            // Dramatic putting slow-motion when nearing the cup!
            bool nearCupDrama = _activeClub.kind == "putter" &&
                                Vector2.Distance(new Vector2(pos.x, pos.z), new Vector2(world.PinPos.x, world.PinPos.z)) < 1.35f &&
                                (_activeShot.Holed || _activeShot.LipOut);
            feel?.SetPuttDramaSlowMo(nearCupDrama);

            // Trigger landing / bounce / sand / cup audio & particle events on exact simulation timestamps
            while (_nextEventIdx < _activeShot.Events.Count && _activeShot.Events[_nextEventIdx].time <= _flightElapsed)
            {
                var ev = _activeShot.Events[_nextEventIdx++];
                switch (ev.type)
                {
                    case ShotEventType.Land:
                        bool sandLand = ev.surface == GolfSurface.Bunker || ev.surface == GolfSurface.Beach;
                        audioSynth?.PlayLand(sandLand, 0.8f);
                        feel?.TriggerLandingBurst(ev.position, sandLand, 1f);
                        break;
                    case ShotEventType.Bounce:
                        audioSynth?.PlayLand(false, 0.4f);
                        break;
                    case ShotEventType.Sand:
                        audioSynth?.PlayLand(true, 0.75f);
                        feel?.TriggerLandingBurst(ev.position, true, 0.9f);
                        break;
                    case ShotEventType.Holed:
                        feel?.ResetTimeScale();
                        audioSynth?.PlayCupDrop();
                        _cupDropStart = new Vector3(world.PinPos.x, world.PinPos.y + BallSimulator.BallRadiusM, world.PinPos.z);
                        _cupDropTimer = 0.28f;
                        return;
                }
            }

            UpdateFlightCamera(pos, nearCupDrama);

            if (finished)
            {
                if (_activeShot.Holed && _cupDropTimer <= 0f)
                {
                    feel?.ResetTimeScale();
                    audioSynth?.PlayCupDrop();
                    _cupDropStart = new Vector3(world.PinPos.x, world.PinPos.y + BallSimulator.BallRadiusM, world.PinPos.z);
                    _cupDropTimer = 0.28f;
                    return;
                }
                FinishFlight();
            }
        }

        private void FinishFlight()
        {
            feel?.ResetTimeScale();
            _ballTrail.emitting = false;

            if (_isReplayPlayback)
            {
                _isReplayPlayback = false;
                SetState(HoleRunState.HoleComplete);
                ShowHoleCompleteCard();
                return;
            }

            if (_activeShot != null && _activeShot.Holed)
            {
                CompleteHole();
                return;
            }

            if (_activeShot != null)
            {
                if (_activeClub.id == "DR")
                {
                    int driveYds = Mathf.RoundToInt(_activeShot.TotalYds);
                    if (driveYds > _longestDriveThisRound) _longestDriveThisRound = driveYds;
                    if (GullaneSessionSettings.RecordDrive(driveYds))
                        hud?.ShowCallout("NEW LONGEST DRIVE!", $"{driveYds} yds", 2.0f);
                }

                if (!string.IsNullOrEmpty(_activeShot.Penalty))
                {
                    _strokesThisHole++;
                    _totalStrokes++;
                    _ballPos = _lastSafePos;
                    hud?.ShowCallout("PENALTY DROP", "+1 stroke", 1.8f);
                }
                else
                {
                    _ballPos = _activeShot.Rest;
                    _lastSafePos = _ballPos;
                }

                _ballTransform.position = _ballPos;
                float distToPinYds = Vector2.Distance(new Vector2(_ballPos.x, _ballPos.z), new Vector2(world.PinPos.x, world.PinPos.z)) / 0.9144f;

                // Relaxed Easy Mode "Gimme" tap-in: if within 1.5 ft on the green, auto-concede cleanly? Better: let Colin enjoy dropping every putt, or cap at par + 3!
                int maxCap = GullaneSessionSettings.Mode == GolfMode.Relaxed ? world.ActiveHole.par + 3 : 10;
                if (_strokesThisHole >= maxCap)
                {
                    hud?.ShowCallout("MAX STROKES", "Moving to next hole", 1.8f);
                    CompleteHole();
                    return;
                }

                var reaction = _hamish.ShotReaction(_activeShot, _activeClub, distToPinYds, GullaneSessionSettings.PlayerName);
                hud?.ShowHamish(reaction.text);
                if (_activeShot.LipOut) hud?.ShowCallout("LIP OUT!", "So close!", 1.6f);
            }

            EnterAimState(snapCamera: false);
        }

        private void CompleteHole()
        {
            SetState(HoleRunState.HoleComplete);
            _totalPar += world.ActiveHole.par;
            _scorecardRows.Add(new HoleScoreRow
            {
                holeNumber = world.ActiveHole.number,
                holeName = world.ActiveHole.name,
                par = world.ActiveHole.par,
                strokes = _strokesThisHole
            });
            hud?.UpdateScorecard(_scorecardRows, _totalStrokes, _totalPar);

            int diff = _strokesThisHole - world.ActiveHole.par;
            audioSynth?.PlayHoleComplete(diff);
            if (diff <= 0) feel?.TriggerCelebrationConfetti(world.PinPos);

            ShowHoleCompleteCard();
        }

        private void ShowHoleCompleteCard()
        {
            int par = world.ActiveHole.par;
            int diff = _strokesThisHole - par;
            string badge = _strokesThisHole == 1 ? "HOLE IN ONE!"
                : diff <= -2 ? "EAGLE!"
                : diff == -1 ? "BIRDIE!"
                : diff == 0 ? "PAR!"
                : diff == 1 ? "BOGEY"
                : $"+{diff}";

            var line = _hamish.HoleOutReaction(_strokesThisHole, par, GullaneSessionSettings.PlayerName);
            bool isLast = (_roundHoleOffset + 1) >= _roundLength || (_roundHoleOffset + 1) >= world.ActiveCourse.holes.Length;
            hud?.ShowHoleComplete(
                badge,
                $"{_strokesThisHole} stroke{(_strokesThisHole == 1 ? "" : "s")} on Hole {world.ActiveHole.number} ({world.ActiveHole.name})",
                $"Hamish: \"{line.text}\"",
                isLast,
                _bestShot != null);
        }

        public void AdvanceNextHole()
        {
            int next = _roundHoleOffset + 1;
            if (next >= _roundLength || next >= world.ActiveCourse.holes.Length)
            {
                FinishRound();
                return;
            }
            BeginHole(next);
        }

        private void FinishRound()
        {
            SetState(HoleRunState.RoundComplete);
            bool isPb = GullaneSessionSettings.RecordRound(_roundLength, _totalStrokes);
            int vsPar = _totalStrokes - _totalPar;
            string vsStr = vsPar == 0 ? "Even" : vsPar > 0 ? $"+{vsPar}" : vsPar.ToString();
            string pbTag = isPb ? "  ·  NEW BEST!" : "";

            string quote = HamishCaddie.IsColin(GullaneSessionSettings.PlayerName)
                ? "Grand round, Colin. Same time next week?"
                : $"Lovely round, {GullaneSessionSettings.PlayerName}. The clubhouse kettle's on!";

            hud?.ShowRoundEnd(
                $"{_totalStrokes} strokes ({vsStr}){pbTag}",
                $"Holes: {_roundLength}  ·  Putts: {_totalPutts}  ·  Longest Drive: {(_longestDriveThisRound > 0 ? _longestDriveThisRound + " yds" : "–")}",
                $"Hamish: \"{quote}\"");
        }

        public void PlayBestShotReplay()
        {
            if (_bestShot == null || _bestShot.result == null) return;
            hud?.HideHoleComplete();
            _activeShot = _bestShot.result;
            _activeClub = _bestShot.club;
            _isReplayPlayback = true;
            _flightElapsed = 0f;
            _nextEventIdx = 0;
            _cupDropTimer = 0f;
            _ballTransform.position = _activeShot.Frames[0].position;
            _ballTrail.Clear();
            _ballTrail.emitting = _activeClub.kind != "putter";
            hud?.ShowCallout("SHOT OF THE ROUND", $"Hole {_bestShot.holeNumber} · {_activeClub.name}", 2.0f);
            SetState(HoleRunState.Replay);
        }

        private void ToggleDifficulty()
        {
            GullaneSessionSettings.Mode = GullaneSessionSettings.Mode == GolfMode.Relaxed ? GolfMode.Pro : GolfMode.Relaxed;
            if (State == HoleRunState.Aim) { RecalculateTargetAndPreview(); RefreshHudForAim(); }
        }

        private void RestartRound() => SceneManager.LoadScene(SceneManager.GetActiveScene().name);
        private void ReturnToTitle() => SceneManager.LoadScene("TitleScene");

        // ------------------------------------------------------------------ Target Power & Live 3D Aim Arc

        private bool IsCurrentClubPutter() => world.Bag != null && _clubIndex < world.Bag.Count && world.Bag[_clubIndex].kind == "putter";

        private void RecalculateTargetAndPreview()
        {
            var club = world.Bag[_clubIndex];
            var lie = world.SurfaceAt(_ballPos.x, _ballPos.z);
            bool putting = club.kind == "putter";

            if (putting)
            {
                _targetPowerNorm = FindIdealPuttPower();
            }
            else
            {
                float distYds = Vector2.Distance(new Vector2(_ballPos.x, _ballPos.z), new Vector2(world.PinPos.x, world.PinPos.z)) / 0.9144f;
                var le = BallSimulator.LieEffect(club, lie, GullaneSessionSettings.Mode);
                float fullTotal = Mathf.Max(20f, club.totalYds * le.speed * le.speed);
                _targetPowerNorm = Mathf.Clamp(distYds / fullTotal, 0.25f, 0.96f);
            }

            var preview = BallSimulator.SimulateShot(
                world, _ballPos, _aimYawRad, club, _targetPowerNorm, 0f, lie, _wind,
                GullaneSessionSettings.Mode, world.PinPos, Vector2.zero, noError: true, recordFrames: true);

            // Draw crisp glowing trajectory pearls (full shots) OR smooth golden roll-line (putts)!
            var frames = preview.Frames;
            if (putting)
            {
                SetArcPearlsVisible(false);
                int step = Mathf.Max(1, frames.Count / 36);
                var pts = new List<Vector3>(42);
                for (int i = 0; i < frames.Count; i += step)
                {
                    var p = frames[i].position;
                    float dFromBall = Vector2.Distance(new Vector2(p.x, p.z), new Vector2(_ballPos.x, _ballPos.z));
                    if (dFromBall < 0.22f) continue;
                    p.y = world.HeightAt(p.x, p.z) + 0.03f;
                    pts.Add(p);
                }
                if (pts.Count > 1)
                {
                    _aimArcLine.enabled = true;
                    _aimArcLine.positionCount = pts.Count;
                    _aimArcLine.SetPositions(pts.ToArray());
                    var grad = new Gradient();
                    Color gold = new Color(0.97f, 0.79f, 0.28f, 1f);
                    grad.SetKeys(
                        new GradientColorKey[] { new GradientColorKey(gold, 0f), new GradientColorKey(gold, 1f) },
                        new GradientAlphaKey[] { new GradientAlphaKey(0.25f, 0f), new GradientAlphaKey(0.92f, 0.2f), new GradientAlphaKey(0.85f, 1f) }
                    );
                    _aimArcLine.colorGradient = grad;
                    _aimArcLine.startWidth = 0.042f;
                    _aimArcLine.endWidth = 0.024f;
                }
                else _aimArcLine.enabled = false;
            }
            else
            {
                _aimArcLine.enabled = false;
                // Place 14 refined, delicate ivory-gold trajectory pearls along the flight parabola (uniform angular size!)
                float flightDur = Mathf.Max(0.3f, preview.FlightTime);
                int count = _arcPearls.Count;
                for (int k = 0; k < count; k++)
                {
                    float frac = Mathf.Lerp(0.16f, 0.96f, k / (float)Mathf.Max(1, count - 1));
                    float sampleT = flightDur * frac;
                    int idx = Mathf.Clamp(Mathf.FloorToInt(sampleT * 60f), 0, frames.Count - 1);
                    Vector3 p = frames[idx].position;
                    float distFromCam = mainCamera != null ? Vector3.Distance(mainCamera.transform.position, p) : 40f;
                    float sz = Mathf.Clamp(distFromCam * 0.0046f, 0.055f, 0.38f);
                    _arcPearls[k].gameObject.SetActive(true);
                    _arcPearls[k].position = p;
                    _arcPearls[k].localScale = Vector3.one * sz;
                }
            }

            // Crisp landing target ring (delicate golden halo on green, clear target ring on fairway)
            Vector3 ringCenter = putting ? preview.Rest : preview.Landing;
            ringCenter.y = world.HeightAt(ringCenter.x, ringCenter.z) + 0.05f;
            float ringR = putting ? 0.13f : 2.6f;
            _landingRing.startWidth = putting ? 0.028f : 0.16f;
            _landingRing.endWidth = putting ? 0.028f : 0.16f;
            const int segs = 32;
            _landingRing.enabled = true;
            _landingRing.positionCount = segs + 1;
            for (int i = 0; i <= segs; i++)
            {
                float a = (i / (float)segs) * Mathf.PI * 2f;
                float rx = ringCenter.x + Mathf.Cos(a) * ringR;
                float rz = ringCenter.z + Mathf.Sin(a) * ringR;
                _landingRing.SetPosition(i, new Vector3(rx, world.HeightAt(rx, rz) + (putting ? 0.025f : 0.08f), rz));
            }

            hud?.SetPowerMeter(_chargeValue, _targetPowerNorm, _chargingSwing, putting, false);
        }

        private void SetArcPearlsVisible(bool visible)
        {
            for (int i = 0; i < _arcPearls.Count; i++)
                if (_arcPearls[i] != null) _arcPearls[i].gameObject.SetActive(visible);
        }

        private float FindIdealPuttPower()
        {
            float distM = Vector2.Distance(new Vector2(_ballPos.x, _ballPos.z), new Vector2(world.PinPos.x, world.PinPos.z));
            float lo = 0.03f, hi = 1.0f;
            float best = Mathf.Clamp((distM + 0.4f) / BallSimulator.DefaultMaxPuttM, 0.05f, 0.98f);
            for (int iter = 0; iter < 10; iter++)
            {
                float mid = (lo + hi) * 0.5f;
                var sim = BallSimulator.SimulatePutt(world, _ballPos, _aimYawRad, mid, BallSimulator.DefaultMaxPuttM, null, GullaneSessionSettings.Mode, recordFrames: false);
                float rolledM = Vector2.Distance(new Vector2(_ballPos.x, _ballPos.z), new Vector2(sim.Rest.x, sim.Rest.z));
                if (rolledM < distM + 0.45f) lo = mid; else hi = mid;
                best = mid;
            }
            return Mathf.Clamp(best, 0.06f, 0.98f);
        }

        private void EvaluateShotHighlight(ShotResult res, ClubSpec club)
        {
            float distAfterYds = Vector2.Distance(new Vector2(res.Rest.x, res.Rest.z), new Vector2(world.PinPos.x, world.PinPos.z)) / 0.9144f;
            float score = 0f;
            if (res.Holed && _strokesThisHole == 1) score = 1000f;
            else if (res.Holed && club.kind != "putter") score = 750f;
            else if (res.Holed && res.TotalYds > 4f) score = 380f + res.TotalYds * 10f;
            else if (res.RestSurface == GolfSurface.Green && distAfterYds < 3.5f && club.kind != "putter") score = 320f;
            else if (club.id == "DR" && res.TotalYds >= 230f) score = 200f + res.TotalYds * 0.4f;

            if (score > 0f && (_bestShot == null || score >= _bestShot.score))
            {
                _bestShot = new ShotHighlight
                {
                    holeNumber = world.ActiveHole.number,
                    score = score,
                    club = club,
                    result = res,
                    pinPos = world.PinPos
                };
            }
        }

        // ------------------------------------------------------------------ Cameras (Cinemachine 3 Rig)

        private void SnapCameraBehindBall() => _cameraRig?.SnapAim(world, _ballPos, _aimYawRad, IsCurrentClubPutter());
        private void UpdateBehindBallCamera() => _cameraRig?.UpdateAim(world, _ballPos, _aimYawRad, IsCurrentClubPutter());
        private void UpdateFlightCamera(Vector3 ballPos, bool puttDrama) => _cameraRig?.UpdateFlight(world, ballPos, _aimYawRad, _isReplayPlayback, puttDrama);
        private void UpdateCelebrationCamera() => _cameraRig?.UpdateCelebration(world);

        // ------------------------------------------------------------------ HUD & Theme Sync

        private void RefreshHudForAim()
        {
            RefreshHudHeaderOnly();
            var club = world.Bag[_clubIndex];
            bool putting = club.kind == "putter";
            string pickTag = _clubIndex == _suggestedClubIndex ? " · Hamish's Pick" : "";
            string distSub = putting ? $"On the green{pickTag}" : $"{Mathf.RoundToInt(club.carryYds)} yds{pickTag}";
            hud?.SetClub(club.name, distSub, putting);
            hud?.SetPowerMeter(_chargeValue, _targetPowerNorm, _chargingSwing, putting);
        }

        private void RefreshHudHeaderOnly()
        {
            float distM = Vector2.Distance(new Vector2(_ballPos.x, _ballPos.z), new Vector2(world.PinPos.x, world.PinPos.z));
            float distYds = distM / 0.9144f;
            string distStr = distYds < 14f ? $"{Mathf.Max(1, Mathf.RoundToInt(distM * 3.28084f))} ft to cup" : $"{Mathf.RoundToInt(distYds)} yds to pin";

            int vs = _totalStrokes - _totalPar;
            string vsStr = _totalPar == 0 ? "Even" : vs == 0 ? "Even" : vs > 0 ? $"+{vs}" : vs.ToString();
            int mph = Mathf.RoundToInt(_wind.speedMps * 2.23694f);
            string windArrow = WindArrowFor(_wind.dirRad - _aimYawRad);

            hud?.SetHeader(
                world.ActiveHole.number,
                world.ActiveHole.name,
                world.ActiveHole.par,
                Mathf.Max(1, _strokesThisHole + (State == HoleRunState.Aim ? 1 : 0)),
                vsStr,
                distStr,
                $"Wind {mph} mph {windArrow}");
        }

        private static string WindArrowFor(float relAngle)
        {
            float deg = ((relAngle * Mathf.Rad2Deg) % 360f + 360f) % 360f;
            if (deg < 45f || deg >= 315f) return "↑";
            if (deg < 135f) return "→";
            if (deg < 225f) return "↓";
            return "←";
        }

        private void ApplyThemeToWorld(ThemeProfileSO theme)
        {
            if (theme == null) return;
            bool isEvening = theme.defaultTimeOfDay == GullaneTimeOfDay.Evening;
            bool isHaar = theme.defaultWeather == GullaneWeather.Overcast || theme.themeId == "morning-haar";

            if (directionalSun != null)
            {
                float azimuth = isEvening ? 248f : 218f;
                directionalSun.transform.rotation = Quaternion.Euler(theme.sunElevationDeg, azimuth, 0f);
                directionalSun.color = isEvening
                    ? new Color(1.0f, 0.76f, 0.46f, 1f)
                    : isHaar
                        ? new Color(0.92f, 0.94f, 0.97f, 1f)
                        : new Color(1.0f, 0.95f, 0.85f, 1f);
                directionalSun.intensity = isEvening ? 1.55f : isHaar ? 1.05f : 1.35f;
            }
            if (world != null && world.skyboxMaterial != null)
            {
                world.skyboxMaterial.SetColor("_ZenithColor", theme.skyZenithColor);
                world.skyboxMaterial.SetColor("_HorizonColor", theme.skyHorizonColor);
                world.skyboxMaterial.SetColor("_SunGlowColor", isEvening
                    ? new Color(1.0f, 0.74f, 0.42f, 1f)
                    : new Color(0.96f, 0.92f, 0.82f, 1f));
                world.skyboxMaterial.SetColor("_CloudLit", isEvening
                    ? new Color(1.0f, 0.86f, 0.68f, 1f)
                    : new Color(0.99f, 0.98f, 0.95f, 1f));
                world.skyboxMaterial.SetColor("_CloudShade", isEvening
                    ? new Color(0.45f, 0.42f, 0.56f, 1f)
                    : new Color(0.58f, 0.63f, 0.71f, 1f));
                world.skyboxMaterial.SetFloat("_CloudCover", isHaar ? 0.76f : isEvening ? 0.52f : 0.48f);
            }
            if (world != null && world.seaMaterial != null)
            {
                world.seaMaterial.SetColor("_HorizonColor", theme.skyHorizonColor);
                world.seaMaterial.SetFloat("_GlitterIntensity", isEvening ? 1.75f : isHaar ? 0.55f : 1.25f);
            }
            if (world != null && world.terrainMaterial != null)
            {
                world.terrainMaterial.SetColor("_ShadowTint", theme.shadowTintColor);
            }

            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = isEvening ? new Color(0.62f, 0.54f, 0.62f) : theme.skyZenithColor * 0.95f;
            RenderSettings.ambientEquatorColor = theme.skyHorizonColor * 0.82f;
            RenderSettings.ambientGroundColor = new Color(0.32f, 0.30f, 0.24f);

            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.Linear;
            RenderSettings.fogColor = theme.skyHorizonColor;
            RenderSettings.fogStartDistance = isHaar ? 110f : 240f;
            RenderSettings.fogEndDistance = isHaar ? 850f : 1750f;
        }

        // ------------------------------------------------------------------ Visual Objects

        private void CreateBallAndAimVisuals()
        {
            var spriteUnlit = Shader.Find("Sprites/Default");

            var ballGo = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            ballGo.name = "GolfBall";
            ballGo.transform.localScale = Vector3.one * (BallSimulator.BallRadiusM * 2.8f); // slightly scaled for crisp phone visibility
            var col = ballGo.GetComponent<Collider>();
            if (col != null) Destroy(col);
            ballGo.GetComponent<MeshRenderer>().sharedMaterial = GullaneHoleWorld.CreateLitMaterial(new Color(0.99f, 0.99f, 0.97f, 1f), 0.35f);
            _ballTransform = ballGo.transform;

            _ballTrail = ballGo.AddComponent<TrailRenderer>();
            _ballTrail.time = 1.4f;
            _ballTrail.startWidth = 0.09f;
            _ballTrail.endWidth = 0.01f;
            _ballTrail.emitting = false;
            _ballTrail.material = new Material(spriteUnlit);

            var arcGo = new GameObject("AimTrajectoryArc");
            _aimArcLine = arcGo.AddComponent<LineRenderer>();
            _aimArcLine.useWorldSpace = true;
            _aimArcLine.material = new Material(spriteUnlit);
            _aimArcLine.numCapVertices = 4;

            var ringGo = new GameObject("LandingRing");
            _landingRing = ringGo.AddComponent<LineRenderer>();
            _landingRing.useWorldSpace = true;
            _landingRing.loop = true;
            _landingRing.startWidth = 0.16f;
            _landingRing.endWidth = 0.16f;
            _landingRing.material = new Material(spriteUnlit);
            _landingRing.startColor = new Color(0.99f, 0.90f, 0.45f, 0.88f);
            _landingRing.endColor = new Color(0.99f, 0.90f, 0.45f, 0.88f);

            var pearlMat = new Material(spriteUnlit) { color = new Color(1.0f, 0.96f, 0.82f, 0.88f) };
            var pearlsRoot = new GameObject("AimArcPearls").transform;
            _arcPearls.Clear();
            for (int i = 0; i < 14; i++)
            {
                var p = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                p.name = $"ArcPearl_{i}";
                p.transform.SetParent(pearlsRoot, false);
                var pc = p.GetComponent<Collider>();
                if (pc != null) Destroy(pc);
                var pmr = p.GetComponent<MeshRenderer>();
                pmr.sharedMaterial = pearlMat;
                pmr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                pmr.receiveShadows = false;
                p.SetActive(false);
                _arcPearls.Add(p.transform);
            }

            var golferGo = new GameObject("GolferAvatar");
            _golfer = golferGo.AddComponent<GolferAvatar>();
        }
    }
}
