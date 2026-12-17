using UnityEngine;
using GullaneLinks.Physics;

namespace GullaneLinks.Core
{
    /// <summary>
    /// Clean PlayerPrefs-backed session configuration & personal-best persistence
    /// shared between TitleScene and CourseScene (zero static mutable fields to avoid UAL0010).
    /// </summary>
    public static class GullaneSessionSettings
    {
        private const string KeyTheme = "gullane.theme";
        private const string KeyCourse = "gullane.course";
        private const string KeyDifficulty = "gullane.difficulty";
        private const string KeyHoles = "gullane.holes";
        private const string KeyPlayerName = "gullane.playerName";
        private const string KeySound = "gullane.sound";
        private const string KeyLongestDrive = "gullane.pb.longestDrive";
        private const string KeyBestRoundPrefix = "gullane.pb.round.";

        public static string ThemeId
        {
            get => PlayerPrefs.GetString(KeyTheme, "watercolour");
            set { PlayerPrefs.SetString(KeyTheme, value); PlayerPrefs.Save(); }
        }

        public static string CourseId
        {
            get => PlayerPrefs.GetString(KeyCourse, "gullane-1");
            set { PlayerPrefs.SetString(KeyCourse, value); PlayerPrefs.Save(); }
        }

        public static GolfMode Mode
        {
            get => PlayerPrefs.GetString(KeyDifficulty, "relaxed") == "pro" ? GolfMode.Pro : GolfMode.Relaxed;
            set { PlayerPrefs.SetString(KeyDifficulty, value == GolfMode.Pro ? "pro" : "relaxed"); PlayerPrefs.Save(); }
        }

        public static int RoundHoles
        {
            get => PlayerPrefs.GetInt(KeyHoles, 3);
            set { PlayerPrefs.SetInt(KeyHoles, Mathf.Clamp(value, 3, 18)); PlayerPrefs.Save(); }
        }

        public static string PlayerName
        {
            get => PlayerPrefs.GetString(KeyPlayerName, "Colin");
            set { PlayerPrefs.SetString(KeyPlayerName, string.IsNullOrWhiteSpace(value) ? "Colin" : value.Trim()); PlayerPrefs.Save(); }
        }

        public static bool SoundEnabled
        {
            get => PlayerPrefs.GetInt(KeySound, 1) != 0;
            set { PlayerPrefs.SetInt(KeySound, value ? 1 : 0); PlayerPrefs.Save(); }
        }

        public static int LongestDriveYds => PlayerPrefs.GetInt(KeyLongestDrive, 0);

        public static bool RecordDrive(int yards)
        {
            if (yards <= LongestDriveYds) return false;
            PlayerPrefs.SetInt(KeyLongestDrive, yards);
            PlayerPrefs.Save();
            return true;
        }

        public static int GetBestRound(int holeCount) => PlayerPrefs.GetInt(KeyBestRoundPrefix + holeCount, 0);

        public static bool RecordRound(int holeCount, int totalStrokes)
        {
            int prev = GetBestRound(holeCount);
            if (prev > 0 && totalStrokes >= prev) return false;
            PlayerPrefs.SetInt(KeyBestRoundPrefix + holeCount, totalStrokes);
            PlayerPrefs.Save();
            return true;
        }
    }
}
