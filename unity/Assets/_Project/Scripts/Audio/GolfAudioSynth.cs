using UnityEngine;

namespace GullaneLinks.Audio
{
    /// <summary>
    /// Procedural golf audio synthesizer (craft-game-floors audio floor: zero silence,
    /// 5 ms fade-in/out envelopes on every clip, separated SFX & Ambience gain layer).
    /// Produces distinct driver/iron/wedge/putt strikes, pure-strike shimmer, swing whoosh,
    /// velocity-scaled landings, hollow cup drops, birdie chimes, UI clicks, and coastal wind.
    /// </summary>
    public sealed class GolfAudioSynth : MonoBehaviour
    {
        private const int SampleRate = 44100;

        [Range(0f, 1f)] public float sfxVolume = 0.85f;
        [Range(0f, 1f)] public float ambienceVolume = 0.35f;

        private AudioSource _sfxSource;
        private AudioSource _ambienceSource;

        private AudioClip _driverClip;
        private AudioClip _ironClip;
        private AudioClip _wedgeClip;
        private AudioClip _puttClip;
        private AudioClip _pureChimeClip;
        private AudioClip _whooshClip;
        private AudioClip _landTurfClip;
        private AudioClip _landSandClip;
        private AudioClip _cupDropClip;
        private AudioClip _birdieStingClip;
        private AudioClip _parStingClip;
        private AudioClip _uiClickClip;
        private AudioClip _tickClip;
        private AudioClip _windAmbienceClip;

        public float EffectiveAmbienceVolume => _ambienceSource != null ? _ambienceSource.volume : 0f;
        public bool HasValidClips => _driverClip != null && _cupDropClip != null && _windAmbienceClip != null;

        private void Awake()
        {
            _sfxSource = gameObject.AddComponent<AudioSource>();
            _sfxSource.playOnAwake = false;
            _sfxSource.spatialBlend = 0f;

            _ambienceSource = gameObject.AddComponent<AudioSource>();
            _ambienceSource.loop = true;
            _ambienceSource.playOnAwake = false;
            _ambienceSource.spatialBlend = 0f;

            BuildAllClips();
            _ambienceSource.clip = _windAmbienceClip;
            _ambienceSource.volume = ambienceVolume;
            _ambienceSource.Play();
        }

        private void Update()
        {
            if (_ambienceSource != null) _ambienceSource.volume = ambienceVolume;
        }

        public void PlayUiClick() => PlayOneShot(_uiClickClip, 0.55f, 1f + Random.Range(-0.05f, 0.05f));
        public void PlayPowerTick(float normalizedPower) => PlayOneShot(_tickClip, 0.35f, Mathf.Lerp(0.85f, 1.35f, normalizedPower));
        public void PlaySwingWhoosh(float power) => PlayOneShot(_whooshClip, Mathf.Clamp(0.25f + power * 0.45f, 0.2f, 0.75f), Mathf.Lerp(0.85f, 1.15f, power));

        public void PlayStrike(string clubKind, float power, bool isPure)
        {
            float vol = Mathf.Clamp(0.45f + power * 0.55f, 0.35f, 1f);
            float pitch = 1f + Random.Range(-0.04f, 0.04f);
            AudioClip clip = clubKind switch
            {
                "wood" or "hybrid" => _driverClip,
                "wedge" => _wedgeClip,
                "putter" => _puttClip,
                _ => _ironClip
            };
            PlayOneShot(clip, vol, pitch);
            if (isPure && clubKind != "putter")
            {
                PlayOneShot(_pureChimeClip, 0.38f, 1.04f);
            }
        }

        public void PlayLand(bool isSand, float intensity = 0.7f)
        {
            float vol = Mathf.Clamp(intensity, 0.2f, 0.9f);
            PlayOneShot(isSand ? _landSandClip : _landTurfClip, vol, 1f + Random.Range(-0.08f, 0.08f));
        }

        public void PlayCupDrop() => PlayOneShot(_cupDropClip, 0.95f, 1f);
        public void PlayHoleComplete(int scoreToPar) => PlayOneShot(scoreToPar <= -1 ? _birdieStingClip : _parStingClip, 0.72f, 1f);

        private void PlayOneShot(AudioClip clip, float gain, float pitch)
        {
            if (_sfxSource == null || clip == null) return;
            _sfxSource.pitch = pitch;
            _sfxSource.PlayOneShot(clip, Mathf.Clamp01(gain * sfxVolume));
        }

        private void BuildAllClips()
        {
            _driverClip = MakeClip("StrikeDriver", 0.16f, (t, rng) =>
            {
                float body = Mathf.Sin(2f * Mathf.PI * 1900f * t) * Mathf.Exp(-t * 36f) * 0.52f;
                float ping = Mathf.Sin(2f * Mathf.PI * 3350f * t) * Mathf.Exp(-t * 52f) * 0.32f;
                float thump = Mathf.Sin(2f * Mathf.PI * 165f * t) * Mathf.Exp(-t * 28f) * 0.45f;
                float snap = (rng * 2f - 1f) * Mathf.Exp(-t * 140f) * 0.55f;
                return body + ping + thump + snap;
            });

            _ironClip = MakeClip("StrikeIron", 0.14f, (t, rng) =>
            {
                float click = Mathf.Sin(2f * Mathf.PI * 2650f * t) * Mathf.Exp(-t * 75f) * 0.48f;
                float thud = Mathf.Sin(2f * Mathf.PI * 220f * t) * Mathf.Exp(-t * 34f) * 0.48f;
                float turf = (rng * 2f - 1f) * Mathf.Exp(-t * 48f) * 0.36f;
                return click + thud + turf;
            });

            _wedgeClip = MakeClip("StrikeWedge", 0.14f, (t, rng) =>
            {
                float click = Mathf.Sin(2f * Mathf.PI * 2100f * t) * Mathf.Exp(-t * 85f) * 0.36f;
                float brush = (rng * 2f - 1f) * Mathf.Exp(-t * 34f) * 0.46f;
                float thud = Mathf.Sin(2f * Mathf.PI * 185f * t) * Mathf.Exp(-t * 38f) * 0.38f;
                return click + brush + thud;
            });

            _puttClip = MakeClip("StrikePutt", 0.08f, (t, rng) =>
            {
                float tok = Mathf.Sin(2f * Mathf.PI * 720f * t) * Mathf.Exp(-t * 80f) * 0.55f;
                float crisp = Mathf.Sin(2f * Mathf.PI * 1480f * t) * Mathf.Exp(-t * 130f) * 0.30f;
                return tok + crisp;
            });

            _pureChimeClip = MakeClip("PureStrikeShimmer", 0.22f, (t, rng) =>
                (Mathf.Sin(2f * Mathf.PI * 1046.5f * t) * 0.45f + Mathf.Sin(2f * Mathf.PI * 1568f * t) * 0.30f) * Mathf.Exp(-t * 16f));

            _whooshClip = MakeClip("SwingWhoosh", 0.24f, (t, rng) =>
            {
                float env = Mathf.Sin(Mathf.PI * Mathf.Clamp01(t / 0.24f));
                return (rng * 2f - 1f) * env * env * 0.35f;
            });

            _landTurfClip = MakeClip("LandTurf", 0.11f, (t, rng) =>
            {
                float thud = Mathf.Sin(2f * Mathf.PI * 115f * t) * Mathf.Exp(-t * 42f) * 0.65f;
                float grass = (rng * 2f - 1f) * Mathf.Exp(-t * 58f) * 0.25f;
                return thud + grass;
            });

            _landSandClip = MakeClip("LandSand", 0.22f, (t, rng) =>
                (rng * 2f - 1f) * Mathf.Exp(-t * 18f) * 0.55f + Mathf.Sin(2f * Mathf.PI * 95f * t) * Mathf.Exp(-t * 36f) * 0.25f);

            _cupDropClip = MakeClip("CupDrop", 0.36f, (t, rng) =>
            {
                float hit1 = Mathf.Sin(2f * Mathf.PI * 520f * t) * Mathf.Exp(-t * 45f) * 0.55f;
                float t2 = Mathf.Max(0f, t - 0.075f);
                float hit2 = t > 0.075f ? Mathf.Sin(2f * Mathf.PI * 390f * t2) * Mathf.Exp(-t2 * 36f) * 0.65f : 0f;
                float t3 = Mathf.Max(0f, t - 0.15f);
                float hit3 = t > 0.15f ? Mathf.Sin(2f * Mathf.PI * 460f * t3) * Mathf.Exp(-t3 * 42f) * 0.35f : 0f;
                return hit1 + hit2 + hit3;
            });

            _birdieStingClip = MakeClip("BirdieSting", 0.55f, (t, rng) =>
            {
                float n1 = Mathf.Sin(2f * Mathf.PI * 523.25f * t) * Mathf.Exp(-t * 8f) * 0.32f;
                float n2 = t > 0.10f ? Mathf.Sin(2f * Mathf.PI * 659.25f * (t - 0.10f)) * Mathf.Exp(-(t - 0.10f) * 7f) * 0.34f : 0f;
                float n3 = t > 0.20f ? Mathf.Sin(2f * Mathf.PI * 783.99f * (t - 0.20f)) * Mathf.Exp(-(t - 0.20f) * 5.5f) * 0.38f : 0f;
                float n4 = t > 0.30f ? Mathf.Sin(2f * Mathf.PI * 1046.5f * (t - 0.30f)) * Mathf.Exp(-(t - 0.30f) * 5f) * 0.34f : 0f;
                return n1 + n2 + n3 + n4;
            });

            _parStingClip = MakeClip("ParSting", 0.35f, (t, rng) =>
            {
                float n1 = Mathf.Sin(2f * Mathf.PI * 440f * t) * Mathf.Exp(-t * 10f) * 0.28f;
                float n2 = t > 0.11f ? Mathf.Sin(2f * Mathf.PI * 554.37f * (t - 0.11f)) * Mathf.Exp(-(t - 0.11f) * 8f) * 0.30f : 0f;
                return n1 + n2;
            });

            _uiClickClip = MakeClip("UiClick", 0.025f, (t, rng) =>
                Mathf.Sin(2f * Mathf.PI * 1150f * t) * Mathf.Exp(-t * 160f) * 0.45f);

            _tickClip = MakeClip("PowerTick", 0.02f, (t, rng) =>
                Mathf.Sin(2f * Mathf.PI * 880f * t) * Mathf.Exp(-t * 190f) * 0.40f);

            _windAmbienceClip = MakeWindBed(5.0f);
        }

        private static AudioClip MakeClip(string name, float durationSec, System.Func<float, float, float> sampleFn)
        {
            int count = Mathf.Max(64, Mathf.RoundToInt(durationSec * SampleRate));
            var data = new float[count];
            int fadeSamples = Mathf.Min(count / 4, Mathf.RoundToInt(0.005f * SampleRate));
            uint seed = (uint)name.GetHashCode() ^ 0x9E3779B9u;

            for (int i = 0; i < count; i++)
            {
                seed = seed * 1664525u + 1013904223u;
                float rng = (seed >> 8) / 16777216f;
                float t = i / (float)SampleRate;
                float v = sampleFn(t, rng);

                float env = 1f;
                if (i < fadeSamples) env = i / (float)fadeSamples;
                else if (i >= count - fadeSamples) env = (count - 1 - i) / (float)fadeSamples;

                data[i] = Mathf.Clamp(v * env, -0.95f, 0.95f);
            }

            var clip = AudioClip.Create(name, count, 1, SampleRate, false);
            clip.SetData(data, 0);
            return clip;
        }

        private static AudioClip MakeWindBed(float durationSec)
        {
            int count = Mathf.RoundToInt(durationSec * SampleRate);
            var data = new float[count];
            uint seed = 0x517CC1B7u;
            float lp = 0f;

            for (int i = 0; i < count; i++)
            {
                seed = seed * 1664525u + 1013904223u;
                float white = ((seed >> 8) / 16777216f) * 2f - 1f;
                lp = lp * 0.985f + white * 0.015f;
                float t = i / (float)SampleRate;
                float swell = 0.65f + 0.35f * Mathf.Sin(2f * Mathf.PI * t / durationSec);
                data[i] = Mathf.Clamp(lp * 2.4f * swell, -0.45f, 0.45f);
            }

            // Crossfade seam so the wind loop is seamless
            int seam = Mathf.RoundToInt(0.15f * SampleRate);
            for (int i = 0; i < seam; i++)
            {
                float w = i / (float)seam;
                data[i] = Mathf.Lerp(data[count - seam + i], data[i], w);
            }

            var clip = AudioClip.Create("LinksWindBed", count, 1, SampleRate, false);
            clip.SetData(data, 0);
            return clip;
        }
    }
}
