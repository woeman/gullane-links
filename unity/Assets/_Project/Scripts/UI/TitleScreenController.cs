using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UIElements;
using GullaneLinks.Core;
using GullaneLinks.Caddie;
using GullaneLinks.Physics;

namespace GullaneLinks.UI
{
    /// <summary>
    /// Drives the minimalist Gullane Links mobile title screen:
    /// one tap on Play goes straight to Hole 1, plus clean 1-tap Theme & Quick Options drawers.
    /// </summary>
    [RequireComponent(typeof(PanelRenderer))]
    public sealed class TitleScreenController : MonoBehaviour
    {
        [SerializeField] private ThemeCatalogSO themeCatalog;
        [SerializeField] private StyleSheet baseLayoutStylesheet;
        [SerializeField] private Light directionalSunLight;
        [SerializeField] private string courseSceneName = "CourseScene";

        public VisualElement Root { get; private set; }
        public ThemeProfileSO ActiveTheme { get; private set; }

        public event Action OnPlayRequested;
        public event Action<ThemeProfileSO> OnThemeApplied;

        private PanelRenderer _panelRenderer;
        private int _uiVersion;
        private VisualElement _backdrop;
        private VisualElement _safeArea;
        private VisualElement _themeDrawer;
        private VisualElement _optionsDrawer;
        private VisualElement _guideDrawer;
        private VisualElement _swatchRow;
        private Label _themeActiveName;
        private Label _hamishGreeting;
        private Button _optDifficulty;
        private Button _optHoles;
        private Button _optCourse;
        private Button _optSound;
        private StyleSheet _appliedThemeSheet;
        private readonly List<(string id, Button btn)> _swatchButtons = new List<(string, Button)>();
        private Rect _lastSafeArea;

        private void Awake()
        {
            _panelRenderer = GetComponent<PanelRenderer>();
            if (_panelRenderer != null)
            {
                _panelRenderer.RegisterUIReloadCallback(OnUIReload);
            }
        }

        private void OnDestroy()
        {
            if (_panelRenderer != null)
            {
                _panelRenderer.UnregisterUIReloadCallback(OnUIReload);
            }
            _swatchButtons.Clear();
            Root = null;
        }

        private void Update()
        {
            if (_safeArea != null && Screen.safeArea != _lastSafeArea)
            {
                ApplySafeArea();
            }
        }

        private void OnUIReload(PanelRenderer panelRenderer, VisualElement root, int version)
        {
            if (version == _uiVersion) return;
            _uiVersion = version;
            _appliedThemeSheet = null;
            Bind(root);
        }

        public void Bind(VisualElement root)
        {
            Root = root;
            if (baseLayoutStylesheet != null && !root.styleSheets.Contains(baseLayoutStylesheet))
            {
                root.styleSheets.Add(baseLayoutStylesheet);
            }

            _backdrop = root.Q<VisualElement>("title-backdrop");
            _safeArea = root.Q<VisualElement>("safe-area");
            _themeDrawer = root.Q<VisualElement>("theme-drawer");
            _optionsDrawer = root.Q<VisualElement>("options-drawer");
            _guideDrawer = root.Q<VisualElement>("guide-drawer");
            _swatchRow = root.Q<VisualElement>("theme-swatch-row");
            _themeActiveName = root.Q<Label>("theme-active-name");
            _hamishGreeting = root.Q<Label>("hamish-greeting");

            var playBtn = root.Q<Button>("play-button");
            var themesBtn = root.Q<Button>("themes-button");
            var optionsBtn = root.Q<Button>("options-button");
            var guideBtn = root.Q<Button>("guide-button");
            var guidePlayBtn = root.Q<Button>("guide-play-btn");

            _optDifficulty = root.Q<Button>("opt-difficulty");
            _optHoles = root.Q<Button>("opt-holes");
            _optCourse = root.Q<Button>("opt-course");
            _optSound = root.Q<Button>("opt-sound");

            if (playBtn != null) playBtn.clicked += StartGolf;
            if (themesBtn != null) themesBtn.clicked += ToggleThemeDrawer;
            if (optionsBtn != null) optionsBtn.clicked += ToggleOptionsDrawer;
            if (guideBtn != null) guideBtn.clicked += ToggleGuideDrawer;
            if (guidePlayBtn != null) guidePlayBtn.clicked += StartGolf;

            if (_optDifficulty != null) _optDifficulty.clicked += CycleDifficulty;
            if (_optHoles != null) _optHoles.clicked += CycleHoles;
            if (_optCourse != null) _optCourse.clicked += CycleCourse;
            if (_optSound != null) _optSound.clicked += ToggleSound;

            if (_hamishGreeting != null)
            {
                var hamish = new HamishCaddie();
                var line = hamish.TitleGreeting(GullaneSessionSettings.PlayerName);
                _hamishGreeting.text = $"Hamish: \"{line.text}\"";
            }

            RefreshOptionChips();
            BuildSwatches();
            root.RegisterCallback<GeometryChangedEvent>(_ => ApplySafeArea());
            ApplySafeArea();

            string savedId = GullaneSessionSettings.ThemeId;
            if (string.IsNullOrEmpty(savedId) && themeCatalog != null) savedId = themeCatalog.defaultThemeId;
            ApplyTheme(savedId);
        }

        public void StartGolf()
        {
            OnPlayRequested?.Invoke();
            if (!string.IsNullOrEmpty(courseSceneName))
            {
                SceneManager.LoadScene(courseSceneName);
            }
        }

        private void BuildSwatches()
        {
            if (_swatchRow == null || themeCatalog == null) return;
            _swatchRow.Clear();
            _swatchButtons.Clear();

            for (int i = 0; i < themeCatalog.themes.Count; i++)
            {
                var theme = themeCatalog.themes[i];
                if (theme == null) continue;
                string id = theme.themeId;

                var btn = new Button(() => ApplyTheme(id));
                btn.AddToClassList("theme-swatch");
                btn.tooltip = theme.displayName;
                btn.style.backgroundColor = new StyleColor(theme.swatchAccent);
                _swatchRow.Add(btn);
                _swatchButtons.Add((id, btn));
            }
        }

        public void ToggleThemeDrawer()
        {
            if (_optionsDrawer != null) _optionsDrawer.AddToClassList("drawer--hidden");
            if (_guideDrawer != null) _guideDrawer.AddToClassList("drawer--hidden");
            if (_themeDrawer != null) _themeDrawer.ToggleInClassList("drawer--hidden");
        }

        public void ToggleOptionsDrawer()
        {
            if (_themeDrawer != null) _themeDrawer.AddToClassList("drawer--hidden");
            if (_guideDrawer != null) _guideDrawer.AddToClassList("drawer--hidden");
            if (_optionsDrawer != null) _optionsDrawer.ToggleInClassList("drawer--hidden");
        }

        public void ToggleGuideDrawer()
        {
            if (_themeDrawer != null) _themeDrawer.AddToClassList("drawer--hidden");
            if (_optionsDrawer != null) _optionsDrawer.AddToClassList("drawer--hidden");
            if (_guideDrawer != null) _guideDrawer.ToggleInClassList("drawer--hidden");
        }

        private void CycleDifficulty()
        {
            GullaneSessionSettings.Mode = GullaneSessionSettings.Mode == GolfMode.Relaxed ? GolfMode.Pro : GolfMode.Relaxed;
            RefreshOptionChips();
        }

        private void CycleHoles()
        {
            int cur = GullaneSessionSettings.RoundHoles;
            GullaneSessionSettings.RoundHoles = cur == 3 ? 9 : cur == 9 ? 18 : 3;
            RefreshOptionChips();
        }

        private void CycleCourse()
        {
            GullaneSessionSettings.CourseId = GullaneSessionSettings.CourseId == "gullane-1" ? "gullane-2" : "gullane-1";
            RefreshOptionChips();
        }

        private void ToggleSound()
        {
            GullaneSessionSettings.SoundEnabled = !GullaneSessionSettings.SoundEnabled;
            RefreshOptionChips();
        }

        private void RefreshOptionChips()
        {
            if (_optDifficulty != null)
                _optDifficulty.text = GullaneSessionSettings.Mode == GolfMode.Relaxed ? "Easy (Relaxed)" : "Pro Links";
            if (_optHoles != null)
                _optHoles.text = GullaneSessionSettings.RoundHoles == 3 ? "Quick 3 Holes" : GullaneSessionSettings.RoundHoles == 9 ? "Front 9" : "Full 18";
            if (_optCourse != null)
                _optCourse.text = GullaneSessionSettings.CourseId == "gullane-2" ? "Gullane No. 2" : "Gullane No. 1";
            if (_optSound != null)
                _optSound.text = GullaneSessionSettings.SoundEnabled ? "On" : "Muted";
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

            if (_backdrop != null && profile.titleArtwork != null)
                _backdrop.style.backgroundImage = new StyleBackground(profile.titleArtwork);

            if (_themeActiveName != null)
                _themeActiveName.text = profile.displayName;

            for (int i = 0; i < _swatchButtons.Count; i++)
                _swatchButtons[i].btn.EnableInClassList("theme-swatch--active", _swatchButtons[i].id == profile.themeId);

            if (directionalSunLight != null)
                directionalSunLight.transform.rotation = Quaternion.Euler(profile.sunElevationDeg, 225f, 0f);

            ActiveTheme = profile;
            GullaneSessionSettings.ThemeId = profile.themeId;
            OnThemeApplied?.Invoke(profile);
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

            _safeArea.style.paddingTop = Mathf.Max(52f, topInset + 28f);
            _safeArea.style.paddingBottom = Mathf.Max(34f, bottomInset + 20f);
            _safeArea.style.paddingLeft = Mathf.Max(20f, leftInset + 16f);
            _safeArea.style.paddingRight = Mathf.Max(20f, rightInset + 16f);
        }
    }
}
