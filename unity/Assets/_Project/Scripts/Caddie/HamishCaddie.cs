using System;
using System.Collections.Generic;
using UnityEngine;
using GullaneLinks.Physics;

namespace GullaneLinks.Caddie
{
    public enum HamishMood { Neutral, Happy, Delighted, Thinking, Wince, Laughing }

    public struct CaddieLine
    {
        public string text;
        public HamishMood mood;
    }

    /// <summary>
    /// Hamish the Scottish caddie for Gullane Links.
    /// Warm, readable light Scots voice, personalized for Colin, anti-repeat pool memory,
    /// authentic Gullane No. 1 hole notes, and encouraging reactions on every shot and hole-out.
    /// </summary>
    public sealed class HamishCaddie
    {
        private readonly System.Random _rng = new System.Random();
        private readonly Queue<string> _recentLines = new Queue<string>();
        private int _consecutivePars;
        private int _consecutiveBirdies;
        private int _jokeStep;

        private readonly Dictionary<int, string> _gullane1TeeNotes = new Dictionary<int, string>
        {
            { 1,  "A gentle handshake to start, {name}. Short par 4 by the clubhouse — smooth swing and we're away." },
            { 2,  "Windygate! Now the climb up Gullane Hill begins. Mind the pot bunkers in the drive zone." },
            { 3,  "Racecourse — a par 5 for the brave. Stay out the bunkers and it's a lovely birdie chance." },
            { 4,  "Island — no water, dinnae fret! Short par 3 ringed with sand. Middle of the green is grand." },
            { 5,  "Murray's Hill climbs steadily. A par here feels like a birdie anywhere else." },
            { 6,  "Roundel — last climb before the summit. Position beats power here, {name}." },
            { 7,  "Queen's Head! Top of the hill — the Firth of Forth, Edinburgh, and Fife beyond. Let it fly!" },
            { 8,  "King's Chair heads down toward the sea. Ye'll hear the gulls before ye see them." },
            { 9,  "Corbie — par 3 to end the front nine. Fly straight like a crow, {name}!" },
            { 10, "Thucket Knowe turns back inland. Smooth swing down the middle." },
            { 11, "Maggie's Loop — toughest hole on the card. Play smart and take your par with pride." },
            { 12, "The Valley — sweeping par 5 by the west bay. A good drive sets up a bonnie second." },
            { 13, "Hole Across — crisp par 3 over the dunes. Trust the club and commit." },
            { 14, "The Shelter — long par 4 heading homeward. Fairway first, then attack." },
            { 15, "Pumphouse — grand par 5. Keep it on the short stuff and let the firm turf run." },
            { 16, "Traprain — named for Traprain Law across the plain. Lovely par 3." },
            { 17, "Hilltop — two holes left, {name}. Enjoy the views over the village." },
            { 18, "Kirklands — the 18th! Folk watching from the clubhouse. Bring it home in style, {name}." },
        };

        private readonly string[] _runningJokes =
        {
            "I've a cheese and pickle piece in the bag for later. That's a sandwich, by the way.",
            "The gulls have been eyeing my piece for a few holes now. Keep a look out for me.",
            "My wee dog Bramble once found nine golf balls in one walk. None of them were mine.",
            "Finish strong, {name}, and ye can have half my piece. Mostly pickle left now."
        };

        public static bool IsColin(string name) =>
            !string.IsNullOrWhiteSpace(name) && name.Trim().StartsWith("colin", StringComparison.OrdinalIgnoreCase);

        public CaddieLine TitleGreeting(string playerName)
        {
            string n = string.IsNullOrWhiteSpace(playerName) ? "friend" : playerName.Trim();
            int hr = DateTime.Now.Hour;
            if (IsColin(n))
            {
                string[] colinPool =
                {
                    "Mornin', Colin! The links are looking braw today.",
                    "Colin! Good to see ye. Clubs are clean and the kettle's on.",
                    "There he is! Colin, the course has been waiting for ye.",
                    "A wee bird told me ye love your golf, Colin. Ready when ye are!"
                };
                return new CaddieLine { text = Pick(colinPool, n), mood = HamishMood.Happy };
            }
            string timeLine = hr < 12
                ? "Mornin', {name}! Fresh air, firm turf — let's play."
                : hr < 18
                    ? "Afternoon, {name}! Grand time for a round on the links."
                    : "Evening, {name}! Nothing finer than a round in the long light.";
            return new CaddieLine { text = timeLine.Replace("{name}", n), mood = HamishMood.Happy };
        }

        public CaddieLine HoleIntro(int holeNumber, string holeName, int par, int yards, string playerName)
        {
            string n = string.IsNullOrWhiteSpace(playerName) ? "friend" : playerName.Trim();
            if (holeNumber == 1 && IsColin(n))
            {
                return new CaddieLine
                {
                    text = $"First tee, Colin! {yards} yards, par {par}. Just pull back gently and release — nice and smooth.",
                    mood = HamishMood.Happy
                };
            }
            if (_gullane1TeeNotes.TryGetValue(holeNumber, out string note))
            {
                return new CaddieLine { text = note.Replace("{name}", n), mood = HamishMood.Neutral };
            }
            return new CaddieLine
            {
                text = $"Hole {holeNumber}, {holeName} — {yards} yards, par {par}. Smooth swing, {n}.",
                mood = HamishMood.Neutral
            };
        }

        public CaddieLine ShotReaction(ShotResult res, ClubSpec club, float distToPinYds, string playerName)
        {
            string n = string.IsNullOrWhiteSpace(playerName) ? "friend" : playerName.Trim();
            int total = Mathf.RoundToInt(res.TotalYds);
            int feet = Mathf.Max(1, Mathf.RoundToInt(distToPinYds * 3f));

            if (res.Holed)
            {
                string line = club.kind == "putter"
                    ? (IsColin(n) ? "In the hole, Colin! Lovely smooth stroke." : "Down it goes, {name}! Grand putt.")
                    : (IsColin(n) ? "Colin! In the hole from off the green! I'm dancing a wee jig!" : "Holed it from out there! Unbelievable, {name}!");
                return new CaddieLine { text = line.Replace("{name}", n), mood = HamishMood.Delighted };
            }
            if (res.LipOut)
            {
                return new CaddieLine { text = $"Ooh, it had a peek in the cup, {n}! Tap-in left.", mood = HamishMood.Wince };
            }
            if (res.Penalty == "water")
            {
                return new CaddieLine { text = $"Ach, the Firth claimed that one, {n}. Nae bother — we'll drop nearby.", mood = HamishMood.Wince };
            }
            if (res.RestSurface == GolfSurface.Bunker)
            {
                return new CaddieLine { text = $"Pot bunker, {n}. Sand wedge is ready — smooth swing gets us straight out.", mood = HamishMood.Thinking };
            }
            if (res.RestSurface == GolfSurface.Green)
            {
                if (distToPinYds <= 3.5f)
                    return new CaddieLine { text = $"Stiff to the pin, {n}! Just {feet} feet left — lovely shot.", mood = HamishMood.Delighted };
                return new CaddieLine { text = $"On the green, {n}! {feet} feet to the hole. Follow the golden line.", mood = HamishMood.Happy };
            }
            if (club.id == "DR" && total >= 235)
            {
                string drv = IsColin(n)
                    ? $"Oh, Colin, that's pure! {total} yards right down the links!"
                    : $"What a belter, {n}! {total} yards and smiling.";
                return new CaddieLine { text = drv, mood = HamishMood.Delighted };
            }
            if (res.RestSurface == GolfSurface.Fairway)
            {
                string[] fw =
                {
                    "Short grass, {name}. Sitting up lovely for the next one.",
                    "Fairway found! Ye make links golf look easy, {name}.",
                    "Grand position on the fairway — {yds} yards to the pin."
                };
                return new CaddieLine
                {
                    text = Pick(fw, n).Replace("{yds}", Mathf.RoundToInt(distToPinYds).ToString()),
                    mood = HamishMood.Happy
                };
            }
            if (_jokeStep < _runningJokes.Length && _rng.Next(5) == 0)
            {
                return new CaddieLine { text = _runningJokes[_jokeStep++].Replace("{name}", n), mood = HamishMood.Laughing };
            }
            return new CaddieLine
            {
                text = $"Playable lie, {n} — {Mathf.RoundToInt(distToPinYds)} yards left. I've picked the right club for ye.",
                mood = HamishMood.Neutral
            };
        }

        public CaddieLine HoleOutReaction(int strokes, int par, string playerName)
        {
            string n = string.IsNullOrWhiteSpace(playerName) ? "friend" : playerName.Trim();
            int diff = strokes - par;
            if (strokes == 1)
            {
                return new CaddieLine
                {
                    text = IsColin(n) ? "Colin! A HOLE IN ONE! Oh, this is a great day!" : $"A HOLE IN ONE, {n}! The clubhouse bell is ringing!",
                    mood = HamishMood.Delighted
                };
            }
            if (diff <= -2)
            {
                _consecutiveBirdies++;
                return new CaddieLine
                {
                    text = IsColin(n) ? "Eagle, Colin! I'll be telling folk about this for weeks." : $"Eagle, {n}! Pure links magic!",
                    mood = HamishMood.Delighted
                };
            }
            if (diff == -1)
            {
                _consecutiveBirdies++;
                _consecutivePars = 0;
                if (_consecutiveBirdies >= 2)
                    return new CaddieLine { text = $"Back-to-back birdies! Ye're on fire, {n}!", mood = HamishMood.Delighted };
                return new CaddieLine
                {
                    text = IsColin(n) ? "Birdie, Colin! That's the golfer I heard about!" : $"Birdie, {n}! That's the stuff!",
                    mood = HamishMood.Delighted
                };
            }
            if (diff == 0)
            {
                _consecutiveBirdies = 0;
                _consecutivePars++;
                if (_consecutivePars >= 3)
                    return new CaddieLine { text = $"{_consecutivePars} pars in a row, {n}. Steady as a rock!", mood = HamishMood.Happy };
                return new CaddieLine { text = $"Par, {n}. Lovely steady links golf.", mood = HamishMood.Happy };
            }
            _consecutiveBirdies = 0;
            _consecutivePars = 0;
            if (diff == 1)
                return new CaddieLine { text = $"Just a bogey, {n}. Nae harm done — we'll win the next one.", mood = HamishMood.Neutral };
            return new CaddieLine { text = $"Tough wee hole, {n}. Shake it off — fresh tee ahead!", mood = HamishMood.Neutral };
        }

        private string Pick(string[] pool, string name)
        {
            for (int tries = 0; tries < 6; tries++)
            {
                string raw = pool[_rng.Next(pool.Length)].Replace("{name}", name);
                if (!_recentLines.Contains(raw))
                {
                    _recentLines.Enqueue(raw);
                    if (_recentLines.Count > 16) _recentLines.Dequeue();
                    return raw;
                }
            }
            return pool[0].Replace("{name}", name);
        }
    }
}
