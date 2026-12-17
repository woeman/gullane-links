using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.UIElements;

namespace GullaneLinks.UI
{
    public enum GullaneTimeOfDay { Morning, Afternoon, Evening }
    public enum GullaneWeather { Sunny, Overcast, Blustery }

    /// <summary>
    /// Data-driven visual theme profile for Gullane Links (5 selectable themes:
    /// East Lothian Watercolour, Golden Hour Gouache, Vintage Scottish Poster,
    /// Morning Haar, and Highland Botanical & Linen).
    /// Swapping the active ThemeProfileSO restyles UI Toolkit stylesheets,
    /// Painter2D HUD gauges, world accents, and URP sky/lighting harmony in one call.
    /// </summary>
    [CreateAssetMenu(fileName = "ThemeProfile", menuName = "Gullane Links/Theme Profile")]
    public sealed class ThemeProfileSO : ScriptableObject
    {
        [Header("Identity")]
        public string themeId;
        public string displayName;
        [TextArea(1, 2)] public string tagline;
        public bool isLightUi = true;

        [Header("Minimalist Title Screen")]
        public Sprite titleArtwork;
        public StyleSheet themeTokenStylesheet; // Overrides only :root CSS custom properties

        [Header("UI Swatch Preview")]
        public Color swatchSurface = new Color(0.97f, 0.96f, 0.92f, 1f);
        public Color swatchAccent  = new Color(0.12f, 0.31f, 0.24f, 1f);
        public Color swatchHighlight = new Color(0.83f, 0.61f, 0.22f, 1f);

        [Header("HUD & World Accents")]
        public Color aimRingColor   = new Color(0.98f, 0.96f, 0.92f, 1f);
        public Color puttLineColor  = new Color(0.83f, 0.61f, 0.22f, 1f);
        public Color tracerPureColor = new Color(0.96f, 0.83f, 0.47f, 1f);

        [Header("3D URP Atmosphere Harmony")]
        public GullaneTimeOfDay defaultTimeOfDay = GullaneTimeOfDay.Afternoon;
        public GullaneWeather defaultWeather = GullaneWeather.Sunny;
        [Range(5f, 45f)] public float sunElevationDeg = 24f;
        public Color skyZenithColor  = new Color(0.23f, 0.47f, 0.74f, 1f);
        public Color skyHorizonColor = new Color(0.89f, 0.93f, 0.95f, 1f);
        public Color shadowTintColor = new Color(0.42f, 0.48f, 0.66f, 1f);
        public VolumeProfile urpVolumeProfile;
    }
}
