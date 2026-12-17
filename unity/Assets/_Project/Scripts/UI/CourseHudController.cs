using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
using GullaneLinks.Core;

namespace GullaneLinks.UI
{
    public struct HoleScoreRow
    {
        public int holeNumber;
        public string holeName;
        public int par;
        public int strokes;
    }

    /// <summary>
    /// Minimalist, 5-theme-aware mobile HUD controller for CourseScene using Unity 6000.7 PanelRenderer.
    /// Exposes clean events to GolfCourseController so game logic never reaches into UI internals.
    /// </summary>
    [RequireComponent(typeof(PanelRenderer))]
    public sealed class CourseHudController : MonoBehaviour
    {
        [SerializeField] private ThemeCatalogSO themeCatalog;
        [SerializeField] private StyleSheet courseHudStylesheet;

        public VisualElement Root { get; private set; }
        public ThemeProfileSO ActiveTheme { get; private set; }
        public bool IsHoldingSwing { get; private set; }
        public bool AnyModalOpen { get; private set; }

        public event Action OnSwingPressStart;
        public event Action OnSwingPressRelease;
        public event Action<int> OnClubStep;
        public event Action OnNextHoleClicked;
        public event Action OnReplayShotClicked;
        public event Action OnPlayAgainClicked;
        public event Action OnTitleClicked;
        public event Action OnToggleDifficultyClicked;
        public event Action OnSkipHoleClicked;
        public event Action OnRestartClicked;
        public event Action<ThemeProfileSO> OnThemeApplied;

        private PanelRenderer _panelRenderer;
        private int _uiVersion;
        private StyleSheet _appliedThemeSheet;
        private VisualElement _safeArea;
        private Label _holeTitle;
        private Label _holeMeta;
        private Label _distanceGoal;
        private Label _windLabel;
        private VisualElement _calloutWrap;
        private Label _calloutTitle;
        private Label _calloutSub;
        private VisualElement _themeDrawer;
        private VisualElement _swatchRow;
        private Label _themeName;
        private VisualElement _hamishBar;
        private Label _hamishText;
        private Label _guideHint;
        private VisualElement _powerWrap;
        private VisualElement _powerTargetZone;
        private VisualElement _powerFill;
        private Label _powerReadout;
        private VisualElement _controlsRow;
        private Label _clubName;
        private Label _clubSub;
        private Button _swingBtn;
        private VisualElement _holeCompleteModal;
        private Label _hcBadge;
        private Label _hcScore;
        private Label _hcQuote;
        private Button _replayShotBtn;
        private Button _nextHoleBtn;
        private VisualElement _roundEndModal;
        private Label _reTotal;
        private Label _reStats;
        private Label _reQuote;
        private VisualElement _menuModal;
        private Label _menuSub;
        private Button _toggleModeBtn;
        private VisualElement _scorecardModal;
        private Label _scSummary;
        private VisualElement _scRows;
        private readonly List<(string id, Button btn)> _swatches = new List<(string, Button)>();
        private Rect _lastSafeArea;
        private float _calloutTimer;

        private void Awake()
        {
            _panelRenderer = GetComponent<PanelRenderer>();
            if (_panelRenderer != null)
                _panelRenderer.RegisterUIReloadCallback(OnUIReload);
        }

        private void OnDestroy()
        {
            if (_panelRenderer != null)
                _panelRenderer.UnregisterUIReloadCallback(OnUIReload);
            _swatches.Clear();
            Root = null;
        }

        private void Update()
        {
            if (_safeArea != null && Screen.safeArea != _lastSafeArea)
                ApplySafeArea();

            if (_calloutTimer > 0f)
            {
                _calloutTimer -= Time.unscaledDeltaTime;
                if (_calloutTimer <= 0f && _calloutWrap != null)
                    _calloutWrap.AddToClassList("callout--hidden");
            }
        }

        private void OnUIReload(PanelRenderer pr, VisualElement root, int version)
        {
            if (version == _uiVersion) return;
            _uiVersion = version;
            _appliedThemeSheet = null;
            Bind(root);
        }

        private void Bind(VisualElement root)
        {
            Root = root;
            if (courseHudStylesheet != null && !root.styleSheets.Contains(courseHudStylesheet))
                root.styleSheets.Add(courseHudStylesheet);

            _safeArea = root.Q<VisualElement>("hud-safe");
            _holeTitle = root.Q<Label>("hole-title");
            _holeMeta = root.Q<Label>("hole-meta");
            _distanceGoal = root.Q<Label>("distance-goal");
            _windLabel = root.Q<Label>("wind-label");
            _calloutWrap = root.Q<VisualElement>("callout-wrap");
            _calloutTitle = root.Q<Label>("callout-title");
            _calloutSub = root.Q<Label>("callout-sub");
            _themeDrawer = root.Q<VisualElement>("hud-theme-drawer");
            _swatchRow = root.Q<VisualElement>("hud-swatch-row");
            _themeName = root.Q<Label>("hud-theme-name");
            _hamishBar = root.Q<VisualElement>("hamish-bar");
            _hamishText = root.Q<Label>("hamish-text");
            _guideHint = root.Q<Label>("guide-hint");
            _powerWrap = root.Q<VisualElement>("power-bar-wrap");
            _powerTargetZone = root.Q<VisualElement>("power-target-zone");
            _powerFill = root.Q<VisualElement>("power-fill");
            _powerReadout = root.Q<Label>("power-readout");
            _controlsRow = root.Q<VisualElement>("controls-row");
            _clubName = root.Q<Label>("club-name");
            _clubSub = root.Q<Label>("club-sub");
            _swingBtn = root.Q<Button>("btn-swing");

            _holeCompleteModal = root.Q<VisualElement>("hole-complete-modal");
            _hcBadge = root.Q<Label>("hc-badge");
            _hcScore = root.Q<Label>("hc-score");
            _hcQuote = root.Q<Label>("hc-quote");
            _replayShotBtn = root.Q<Button>("btn-replay-shot");
            _nextHoleBtn = root.Q<Button>("btn-next-hole");

            _roundEndModal = root.Q<VisualElement>("round-end-modal");
            _reTotal = root.Q<Label>("re-total");
            _reStats = root.Q<Label>("re-stats");
            _reQuote = root.Q<Label>("re-quote");

            _menuModal = root.Q<VisualElement>("menu-modal");
            _menuSub = root.Q<Label>("menu-sub");
            _toggleModeBtn = root.Q<Button>("btn-toggle-mode");

            _scorecardModal = root.Q<VisualElement>("scorecard-modal");
            _scSummary = root.Q<Label>("sc-summary");
            _scRows = root.Q<VisualElement>("sc-rows");

            root.Q<Button>("btn-card")?.RegisterCallback<ClickEvent>(_ => ToggleScorecard(true));
            root.Q<Button>("btn-close-card")?.RegisterCallback<ClickEvent>(_ => ToggleScorecard(false));
            root.Q<Button>("btn-themes")?.RegisterCallback<ClickEvent>(_ => ToggleThemeDrawer());
            root.Q<Button>("btn-menu")?.RegisterCallback<ClickEvent>(_ => ToggleMenu(true));
            root.Q<Button>("btn-club-prev")?.RegisterCallback<ClickEvent>(_ => OnClubStep?.Invoke(-1));
            root.Q<Button>("btn-club-next")?.RegisterCallback<ClickEvent>(_ => OnClubStep?.Invoke(1));

            if (_hamishBar != null)
                _hamishBar.RegisterCallback<ClickEvent>(_ => _hamishBar.AddToClassList("hamish-bar--hidden"));

            if (_swingBtn != null)
            {
                _swingBtn.RegisterCallback<PointerDownEvent>(evt =>
                {
                    evt.StopPropagation();
                    IsHoldingSwing = true;
                    OnSwingPressStart?.Invoke();
                }, TrickleDown.TrickleDown);

                _swingBtn.RegisterCallback<PointerUpEvent>(evt =>
                {
                    if (!IsHoldingSwing) return;
                    evt.StopPropagation();
                    IsHoldingSwing = false;
                    OnSwingPressRelease?.Invoke();
                }, TrickleDown.TrickleDown);

                _swingBtn.RegisterCallback<PointerLeaveEvent>(_ =>
                {
                    if (!IsHoldingSwing) return;
                    IsHoldingSwing = false;
                    OnSwingPressRelease?.Invoke();
                });
            }

            _replayShotBtn?.RegisterCallback<ClickEvent>(_ => OnReplayShotClicked?.Invoke());
            _nextHoleBtn?.RegisterCallback<ClickEvent>(_ => OnNextHoleClicked?.Invoke());
            root.Q<Button>("btn-play-again")?.RegisterCallback<ClickEvent>(_ => OnPlayAgainClicked?.Invoke());
            root.Q<Button>("btn-title")?.RegisterCallback<ClickEvent>(_ => OnTitleClicked?.Invoke());

            root.Q<Button>("btn-resume")?.RegisterCallback<ClickEvent>(_ => ToggleMenu(false));
            _toggleModeBtn?.RegisterCallback<ClickEvent>(_ => { OnToggleDifficultyClicked?.Invoke(); ToggleMenu(false); });
            root.Q<Button>("btn-skip-hole")?.RegisterCallback<ClickEvent>(_ => { ToggleMenu(false); OnSkipHoleClicked?.Invoke(); });
            root.Q<Button>("btn-restart")?.RegisterCallback<ClickEvent>(_ => { ToggleMenu(false); OnRestartClicked?.Invoke(); });
            root.Q<Button>("btn-menu-title")?.RegisterCallback<ClickEvent>(_ => { ToggleMenu(false); OnTitleClicked?.Invoke(); });

            BuildSwatches();
            root.RegisterCallback<GeometryChangedEvent>(_ => ApplySafeArea());
            ApplySafeArea();
            ApplyTheme(GullaneSessionSettings.ThemeId);
        }

        public void SetHeader(int holeNum, string holeName, int par, int stroke, string vsParText, string distanceText, string windText)
        {
            if (_holeTitle != null) _holeTitle.text = $"Hole {holeNum} · {holeName}";
            if (_holeMeta != null) _holeMeta.text = $"Par {par} · Shot {stroke} · {vsParText}";
            if (_distanceGoal != null) _distanceGoal.text = distanceText;
            if (_windLabel != null) _windLabel.text = windText;
        }

        public void SetClub(string name, string sub, bool isPutting)
        {
            if (_clubName != null) _clubName.text = name;
            if (_clubSub != null) _clubSub.text = sub;
            if (_swingBtn != null) _swingBtn.text = isPutting ? "Hold to Putt" : "Hold to Swing";
        }

        public void SetPowerMeter(float fillNorm, float targetNorm, bool charging, bool isPutting, bool inSweetSpot = false)
        {
            if (_powerFill != null) _powerFill.style.width = Length.Percent(Mathf.Clamp01(fillNorm) * 100f);
            if (_powerTargetZone != null)
            {
                float halfW = GullaneSessionSettings.Mode == Physics.GolfMode.Relaxed ? 9f : 5.5f;
                float left = Mathf.Clamp(targetNorm * 100f - halfW, 2f, 98f - halfW * 2f);
                _powerTargetZone.style.left = Length.Percent(left);
                _powerTargetZone.style.width = Length.Percent(halfW * 2f);
            }
            if (_swingBtn != null)
            {
                _swingBtn.EnableInClassList("swing-pill--sweet", charging && inSweetSpot);
                if (charging && inSweetSpot) _swingBtn.text = "RELEASE NOW!";
                else _swingBtn.text = isPutting ? "Hold to Putt" : "Hold to Swing";
            }
            if (_powerReadout != null)
            {
                int pct = Mathf.RoundToInt(fillNorm * 100f);
                int tgt = Mathf.RoundToInt(targetNorm * 100f);
                _powerReadout.text = charging
                    ? (inSweetSpot ? $"SWEET SPOT! ({pct}%) — Release!" : $"Power: {pct}%  (Release at {tgt}%)")
                    : (isPutting ? $"Easy Putt Target: {tgt}%" : $"Sweet Spot Target: {tgt}%");
            }
            if (_guideHint != null)
            {
                _guideHint.text = charging
                    ? "Release when the bar turns green!"
                    : (isPutting ? "Drag to line up the gold curve  ·  Hold & release Putt" : "Drag course to aim  ·  Hold Swing to green zone & release");
            }
        }

        public void SetAimControlsVisible(bool visible)
        {
            if (_controlsRow != null) _controlsRow.style.display = visible ? DisplayStyle.Flex : DisplayStyle.None;
            if (_powerWrap != null) _powerWrap.style.display = visible ? DisplayStyle.Flex : DisplayStyle.None;
            if (_guideHint != null) _guideHint.style.display = visible ? DisplayStyle.Flex : DisplayStyle.None;
            if (!visible) IsHoldingSwing = false;
        }

        public void ShowHamish(string text)
        {
            if (_hamishText == null || _hamishBar == null) return;
            _hamishText.text = text;
            _hamishBar.RemoveFromClassList("hamish-bar--hidden");
        }

        public void ShowCallout(string title, string sub, float seconds = 1.9f)
        {
            if (_calloutWrap == null) return;
            if (_calloutTitle != null) _calloutTitle.text = title;
            if (_calloutSub != null) _calloutSub.text = sub;
            _calloutWrap.RemoveFromClassList("callout--hidden");
            _calloutTimer = seconds;
        }

        public void ShowHoleComplete(string badge, string scoreLine, string hamishQuote, bool isLastHole, bool hasHighlight)
        {
            AnyModalOpen = true;
            SetAimControlsVisible(false);
            _hamishBar?.AddToClassList("hamish-bar--hidden");
            _themeDrawer?.AddToClassList("hud-drawer--hidden");
            if (_hcBadge != null) _hcBadge.text = badge;
            if (_hcScore != null) _hcScore.text = scoreLine;
            if (_hcQuote != null) _hcQuote.text = hamishQuote;
            if (_nextHoleBtn != null) _nextHoleBtn.text = isLastHole ? "Finish Round" : "Next Hole";
            if (_replayShotBtn != null) _replayShotBtn.style.display = hasHighlight ? DisplayStyle.Flex : DisplayStyle.None;
            _holeCompleteModal?.RemoveFromClassList("modal--hidden");
        }

        public void HideHoleComplete()
        {
            _holeCompleteModal?.AddToClassList("modal--hidden");
            AnyModalOpen = false;
        }

        public void ShowRoundEnd(string totalLine, string statsLine, string quote)
        {
            AnyModalOpen = true;
            SetAimControlsVisible(false);
            HideHoleComplete();
            _hamishBar?.AddToClassList("hamish-bar--hidden");
            if (_reTotal != null) _reTotal.text = totalLine;
            if (_reStats != null) _reStats.text = statsLine;
            if (_reQuote != null) _reQuote.text = quote;
            _roundEndModal?.RemoveFromClassList("modal--hidden");
        }

        public void UpdateScorecard(IReadOnlyList<HoleScoreRow> rows, int totalStrokes, int totalPar)
        {
            if (_scRows == null) return;
            _scRows.Clear();
            int vs = totalStrokes - totalPar;
            string vsStr = totalPar == 0 ? "Even" : vs == 0 ? "Even" : vs > 0 ? $"+{vs}" : vs.ToString();
            if (_scSummary != null)
                _scSummary.text = rows.Count == 0
                    ? "Hole 1 underway"
                    : $"{totalStrokes} strokes ({vsStr}) through {rows.Count} hole{(rows.Count == 1 ? "" : "s")}";

            for (int i = 0; i < rows.Count; i++)
            {
                var r = rows[i];
                var rowEl = new VisualElement();
                rowEl.AddToClassList("sc-row");

                var holeLbl = new Label($"{r.holeNumber}. {r.holeName}");
                holeLbl.AddToClassList("sc-hole");

                var parLbl = new Label($"Par {r.par}");
                parLbl.AddToClassList("sc-par");

                var badge = new Label(r.strokes.ToString());
                badge.AddToClassList("sc-badge");
                int diff = r.strokes - r.par;
                if (diff <= -1) badge.AddToClassList("sc-badge--birdie");
                else if (diff == 0) badge.AddToClassList("sc-badge--par");
                else badge.AddToClassList("sc-badge--bogey");

                rowEl.Add(holeLbl);
                rowEl.Add(parLbl);
                rowEl.Add(badge);
                _scRows.Add(rowEl);
            }
        }

        public void ToggleScorecard(bool show)
        {
            if (_scorecardModal == null) return;
            if (show)
            {
                AnyModalOpen = true;
                _hamishBar?.AddToClassList("hamish-bar--hidden");
                _scorecardModal.RemoveFromClassList("modal--hidden");
            }
            else
            {
                _scorecardModal.AddToClassList("modal--hidden");
                AnyModalOpen = false;
            }
        }

        public void ToggleMenu(bool show)
        {
            if (_menuModal == null) return;
            if (show)
            {
                AnyModalOpen = true;
                bool easy = GullaneSessionSettings.Mode == Physics.GolfMode.Relaxed;
                string cName = GullaneSessionSettings.CourseId == "gullane-2" ? "Gullane No. 2" : "Gullane No. 1";
                if (_menuSub != null) _menuSub.text = $"{(easy ? "Easy Mode" : "Pro Links")} · {cName}";
                if (_toggleModeBtn != null) _toggleModeBtn.text = easy ? "Switch to Pro Mode" : "Switch to Easy Mode";
                _menuModal.RemoveFromClassList("modal--hidden");
            }
            else
            {
                _menuModal.AddToClassList("modal--hidden");
                AnyModalOpen = false;
            }
        }

        public void ToggleThemeDrawer()
        {
            _themeDrawer?.ToggleInClassList("hud-drawer--hidden");
        }

        public void ApplyTheme(string themeId)
        {
            if (themeCatalog == null || Root == null) return;
            var profile = themeCatalog.GetById(themeId);
            if (profile == null) return;

            if (_appliedThemeSheet != null && Root.styleSheets.Contains(_appliedThemeSheet))
                Root.styleSheets.Remove(_appliedThemeSheet);

            if (profile.themeTokenStylesheet != null)
            {
                Root.styleSheets.Add(profile.themeTokenStylesheet);
                _appliedThemeSheet = profile.themeTokenStylesheet;
            }

            if (_themeName != null) _themeName.text = profile.displayName;
            for (int i = 0; i < _swatches.Count; i++)
                _swatches[i].btn.EnableInClassList("theme-swatch--active", _swatches[i].id == profile.themeId);

            ActiveTheme = profile;
            GullaneSessionSettings.ThemeId = profile.themeId;
            OnThemeApplied?.Invoke(profile);
        }

        private void BuildSwatches()
        {
            if (_swatchRow == null || themeCatalog == null) return;
            _swatchRow.Clear();
            _swatches.Clear();
            for (int i = 0; i < themeCatalog.themes.Count; i++)
            {
                var theme = themeCatalog.themes[i];
                if (theme == null) continue;
                string id = theme.themeId;
                var btn = new Button(() => ApplyTheme(id));
                btn.AddToClassList("theme-swatch");
                btn.style.backgroundColor = new StyleColor(theme.swatchAccent);
                _swatchRow.Add(btn);
                _swatches.Add((id, btn));
            }
        }

        private void ApplySafeArea()
        {
            if (_safeArea == null || _safeArea.panel == null) return;
            Rect safe = Screen.safeArea;
            _lastSafeArea = safe;

            float panelW = _safeArea.panel.visualTree.layout.width;
            float panelH = _safeArea.panel.visualTree.layout.height;
            float scaleX = panelW > 0f ? panelW / Mathf.Max(1f, Screen.width) : 1f;
            float scaleY = panelH > 0f ? panelH / Mathf.Max(1f, Screen.height) : 1f;

            float topInset = (Screen.height - (safe.y + safe.height)) * scaleY;
            float bottomInset = safe.y * scaleY;
            float leftInset = safe.x * scaleX;
            float rightInset = (Screen.width - (safe.x + safe.width)) * scaleX;

            _safeArea.style.paddingTop = Mathf.Max(22f, topInset + 10f);
            _safeArea.style.paddingBottom = Mathf.Max(20f, bottomInset + 10f);
            _safeArea.style.paddingLeft = Mathf.Max(12f, leftInset + 10f);
            _safeArea.style.paddingRight = Mathf.Max(12f, rightInset + 10f);
        }
    }
}
