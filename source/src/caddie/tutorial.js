// Hamish's tutorial for a first-time player, plus one-off tips for the first real round.
//
// TUTORIAL_STEPS: shown in order. Each step: { id, mood, text, action, hint? }
//   action = what the game waits for before moving on:
//     'tap'       any tap / "Next" button
//     'aim'       the player changes aim (horizontal drag or arrow keys)
//     'club'      the player opens the club picker / picks a club
//     'swing'     the player hits a shot (any result)
//     'putt'      the player hits a putt
//     'map'       the player opens the hole map
//     'camera'    the player changes camera
//     'scorecard' the player opens the scorecard
//   hint = optional short UI hint for the game to highlight (which control the step is about):
//     'aim' | 'clubs' | 'swing' | 'wind' | 'lie' | 'puttLine' | 'map' | 'camera' | 'scorecard' | 'mode'
// All texts <= 140 characters.

export const TUTORIAL_STEPS = [
  { id: 'welcome', mood: 'happy', action: 'tap',
    text: "Welcome to Gullane! I'm Hamish, your caddie. I'll show ye the ropes. Dinnae worry, nobody's watching. Except the gulls." },
  { id: 'aim', mood: 'neutral', action: 'aim', hint: 'aim',
    text: 'First, aim. Drag sideways on the screen, or use the arrow keys, to turn. The ring shows roughly where the ball will land.' },
  { id: 'clubs', mood: 'thinking', action: 'club', hint: 'clubs',
    text: "Here's your bag. I'll highlight the club I'd pick for the distance, wind and lie. Ye can always choose another." },
  { id: 'clubs_why', mood: 'neutral', action: 'tap', hint: 'clubs',
    text: 'Longer clubs go further but are harder to hit straight. Wedges go short and high. Putter only for the green.' },
  { id: 'swing_power', mood: 'neutral', action: 'tap', hint: 'swing',
    text: 'Now the swing. Pull down on the screen to take the club back. The further ye pull, the more power.' },
  { id: 'swing_flick', mood: 'thinking', action: 'swing', hint: 'swing',
    text: 'Then flick straight up to hit it. A straight flick hits it straight. Drift left or right and so will the ball. Give it a go!' },
  { id: 'swing_over', mood: 'laughing', action: 'tap', hint: 'swing',
    text: "Past the 100% mark is an overswing. A wee bit extra distance, but it's harder to control. Tempting, I know." },
  { id: 'swing_cancel', mood: 'neutral', action: 'tap', hint: 'swing',
    text: 'Changed your mind? Let go without flicking, or drag back to the start, and nothing happens. No penalty for that.' },
  { id: 'wind', mood: 'thinking', action: 'tap', hint: 'wind',
    text: 'See the wind arrow? Into your face, take more club. Wind behind, take less. Across, aim off so the wind brings it back.' },
  { id: 'lies', mood: 'neutral', action: 'tap', hint: 'lie',
    text: 'Fairway is best. Rough grabs the club a bit. Pot bunkers have steep faces, so just splash out. Gorse? Avoid it like the dentist.' },
  { id: 'putting', mood: 'thinking', action: 'putt', hint: 'puttLine',
    text: 'On the green, pull back gently and flick. In Relaxed ye get a line showing the roll. In Pro, read the slope arrows.' },
  { id: 'putting_pace', mood: 'neutral', action: 'tap', hint: 'puttLine',
    text: 'With putts, pace beats line. Try to finish just past the hole. Uphill, give it a wee rap. Downhill, just a touch.' },
  { id: 'map_camera', mood: 'neutral', action: 'map', hint: 'map',
    text: 'The map shows the whole hole. Tap it to aim there. The camera button changes your view if ye want a better look.' },
  { id: 'scorecard', mood: 'happy', action: 'scorecard', hint: 'scorecard',
    text: "The scorecard keeps the tally. Circles are birdies, squares are bogeys. I'll no' judge either way." },
  { id: 'modes', mood: 'neutral', action: 'tap', hint: 'mode',
    text: "Relaxed is forgiving: softer wind, bigger cup, aim line. Pro is the real links, wind and all. Start Relaxed, there's nae shame." },
  { id: 'sendoff', mood: 'delighted', action: 'tap',
    text: "That's it! Smooth swing, enjoy the views, and dinnae fret the bad ones. Even the best golfers find a pot bunker. Let's play!" },
];

/**
 * One-off tips for a player's first real round, keyed by event. The caddie's firstTimeTip(event) returns each once.
 * Events: teeShot, fairway, rough, deepRough, bunker, gorse, penalty, green, putt, threePutt, wind, birdie, map
 */
export const FIRST_TIME_TIPS = {
  teeShot: { mood: 'neutral', text: "First tee shot! Pick the club I've lit up, pull down smooth, flick straight. Nae rush." },
  fairway: { mood: 'happy', text: "That's the fairway, the short grass. Best place to be. The ball sits up lovely there." },
  rough: { mood: 'neutral', text: 'First trip to the rough. The ball comes out with less spin, so expect it to run on landing.' },
  deepRough: { mood: 'thinking', text: 'Deep rough is thick. Take a wedge, get it back to the fairway, and move on. No heroics.' },
  bunker: { mood: 'thinking', text: 'Your first pot bunker! Use the sand wedge. Steep face, so aim to get out, even sideways. That counts as a win.' },
  gorse: { mood: 'wince', text: "That's gorse, the prickly yellow bushes. Usually means a drop and a penalty. Everybody visits once." },
  penalty: { mood: 'neutral', text: 'First penalty: one shot added and a drop nearby. Happens on every links. Shake it off.' },
  green: { mood: 'happy', text: "On the green! Now the putter. Have a look at the slope before ye hit it." },
  putt: { mood: 'thinking', text: 'First putt. Pull back gently, then flick. Aim to finish just past the hole. Short never goes in.' },
  threePutt: { mood: 'neutral', text: "A three-putt. Welcome to golf! Focus on pace on the first putt, the line comes later." },
  wind: { mood: 'thinking', text: 'Feel that breeze? Watch the wind arrow. Into it, more club. Behind, less club.' },
  birdie: { mood: 'delighted', text: "Your first birdie! One under par for the hole. I'll remember this day." },
  map: { mood: 'neutral', text: 'Stuck for a line? Open the map and tap where ye want to go.' },
};

/** What Hamish says back during the lesson (src/game/tutorial.js). */
export const TUTORIAL_REPLIES = {
  praise: {
    aim: ['Grand, that\'s the idea.', 'Lovely. Ye can aim anywhere ye like.'],
    club: ['Good. Ye can always go back to my pick.', 'That\'s it. Different club, different distance.'],
    map: ['There\'s the whole hole. Close it when ye\'re ready.'],
    camera: ['A different view. Tap it again to come back.'],
    scorecard: ['That\'s where your score lives.'],
  },
  toGreen: 'Right, over to the putting green.',
  straight: ['Straight as a die! Bonnie strike.', 'Lovely! Right where ye aimed.'],
  enough: "That'll do. It comes wi' practice.",
  right: 'A wee bit right. Keep the flick dead straight up and try another.',
  left: "A touch left there. Straight up wi' the flick, have another go.",
  puttIn: "In the hole! Ye're a natural.",
  puttMissed: 'Good roll. Pace is everything on these greens.',
};
