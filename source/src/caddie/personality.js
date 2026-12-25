// Hamish's extra personality: streaks, time of round, weather banter, running jokes, personal bests,
// greetings, and a few warm lines for Colin. Pools only; the logic lives in caddie.js.
// Every line is <= 140 characters once filled. {name} lines are skipped when no player name is given.

// Extra lines merged into the general pools in caddie.js (more variety, more {name}).
export const MORE_LINES = {
  greatDrive: [
    'Oh, {name}! That\'s a belter. {total} yards!', 'Listen to that strike! {total} yards and smiling.',
    'That one\'s still going. {total} yards. Lovely.',
  ],
  fairwayDrive: ['Short grass, {name}. Lovely start to the hole.', 'Fairway. Ye make it look easy.', 'Sitting up nicely on the fairway. Good swing.'],
  fairway: ['Fairway again, {name}. Very tidy.', 'Good position. {pin} to go.', 'That\'s the spot I\'d have picked.'],
  rough: ['Bit of rough, {name}, but a decent lie. We\'re fine.', 'Just in the fluffy stuff. Plenty of options.'],
  deepRough: ['Ach, the long grass. We\'ll find it, {name}. Wedge out and on we go.', 'Marram grass has it. Nae bother, back to the short stuff.'],
  bunker: [
    'Pot bunker. Get it out, sideways if need be, and we\'re back in business.', 'In the sand, {name}. Open the face and trust the bounce.',
    'Pot bunker. Deep, but doable.', 'In the sand. The course is testing us.', 'Bunker. Been there before. Many times.', 'In the bunker. That\'s the links having their fun.',
  ],
  greenHit: ['On the green, {name}! {feet} feet. Lovely.', 'Green found. That\'s how it\'s done.'],
  greenHitNoBirdie: ['On the green, {name}. Two putts from here.', 'Putting surface. That\'ll do nicely.'],
  closeToPin: ['{name}, that\'s stiff! {feet} feet!', 'Oh, I like that a lot. {feet} feet.'],
  puttMade: ['In, {name}! Lovely stroke.', 'Down it goes. That\'s the way.'],
  puttMissed: ['Good effort, {name}. {feet} feet coming back.', 'Brave putt. {feet} feet left.'],
  par: [
    'Par, {name}. Lovely steady golf.', 'Par. Nothing wrong with that at all.',
    'Par. Steady as she goes.', 'Par. We\'ll take that.', 'Par. The course is still smiling.', 'Par. Nae drama. Perfect.',
  ],
  bogey: [
    'Bogey, {name}. We\'ll win the next one.', 'Just the one dropped. Nae harm done.',
    'Bogey. The course nipped us.', 'One over. Character building, that.', 'Bogey. The links have their say.', 'One over. Onwards.',
  ],
  birdie: [
    'Birdie, {name}! That\'s the stuff!', 'Birdie! I knew ye had one in ye.',
    'Birdie. I thought that might happen.', 'One under! Nothing fancy needed.', 'Birdie. Enjoy it a moment.', 'Birdie. That\'s proper links golf.',
  ],
};

// More lines for pools that had few (picked from the draft copy in /grok-bank, then edited).
Object.assign(MORE_LINES, {
  ace_hole: ['Hole in one! Even the wind stopped to watch.', 'One swing, hole finished. Lovely.', 'Ace! The links just winked at ye.'],
  eagle: ['Eagle! The birdies are taking notes.', 'Eagle! I nearly dropped the bag.', 'Eagle! Even the gulls approved.', 'Two under! The course owed ye that one.'],
  double: ['Double. The course won that one.', 'Two over. Nae need to dwell on it.', 'Double bogey. Still a fine day for a walk.', 'Double. The gulls have seen worse.'],
  worse: ['A few extra there. We\'ll tidy up on the next.', 'A bit messy, that. Fresh start.'],
  sea: ['Splash! The Forth has another one.', 'In the sea. Drop a ball and smile.', 'Splash. That\'s a wet one. Penalty, then onwards.'],
  summaryClose: ['Legs tired, mind clear.', 'Same again sometime?', 'Well walked.', 'I\'m ready for my piece now.'],
});

export const STREAK = {
  threePars: ['Three pars in a row. Steady as a rock, {name}.', 'That\'s three straight pars. Ye\'re in a rhythm now.', 'Par, par, par. Lovely boring golf. I mean that kindly!'],
  manyPars: ['Another par! That\'s {count} in a row. Machine.', '{count} pars on the bounce. Dinnae change a thing.'],
  backToBackBirdies: ['Back-to-back birdies! Ye\'re on fire, {name}!', 'Two birdies in a row! Somebody fetch a bucket of water.'],
  bounceBack: ['And that\'s a bounce-back. Lovely response.', 'Bounced right back. That\'s character, that.', 'Bad hole forgotten. That\'s how ye do it.'],
  runStopped: ['That\'s the run stopped. Lovely par.', 'Par! That\'s the bogeys sent packing.', 'There we go. Steadied the ship.'],
  bogeyRun: [
    'A wee run of bogeys, but the swing\'s fine. Next tee, fresh start.', 'The course is biting today, {name}. Hang in, it turns.',
    'Few bogeys there. Breathe, enjoy the view, and the pars will come.',
  ],
  introBogeyRun: [
    'Forget the last few, {name}. New hole, clean slate.', 'Deep breath on this tee. Smooth swing, that\'s all.',
    'Last few were tricky. Let\'s just find the fairway here.',
  ],
  introHot: ['Ye\'re playing lovely golf. Keep doing what ye\'re doing.', 'On a nice wee run, {name}. Same again.'],
};

export const ROUND_TIME = {
  opening: [
    'First tee. Deep breath, {name}. Enjoy every minute of this.', 'Here we go! Just a smooth one to get us started.',
    'Opening tee shot. Nobody\'s ever won a round on the first, but ye can enjoy it.',
  ],
  turn: [
    'That\'s the turn. Front nine done. Fancy a cup of tea? Me too.', 'Halfway round, {name}. Legs still fresh?',
    'Back nine. The course turns, and so can your luck. No\' that it needs to.',
  ],
  runHome: ['Last three holes. The run for home. Steady now.', 'Three to play. Let\'s finish this off nicely, {name}.', 'Into the closing holes. Enjoy them.'],
  lastHole: ['Last hole, {name}. Let\'s make it a good one.', 'Final hole. Whatever happens, it\'s been a braw round.', 'Last tee of the day. One more smooth swing.'],
  front: ['Early days yet. Plenty of golf ahead.', 'Still on the front nine. Find your rhythm.'],
  back: ['Back nine now. Keep the legs going.', 'Into the back nine. This is where rounds are made.'],
  quickStart: ['Just a few holes today. Let\'s make them count, {name}.', 'Short round, so every shot counts. No pressure!'],
};

export const WEATHER_BANTER = {
  sunny: [
    'Sun\'s out over the Forth. Days like this, I\'d caddie for nothing. Almost.', 'Bonnie day. Mind your nose doesnae burn.',
    'Lovely and bright. Ye can see for miles.', 'Sunshine on the links. Cannae beat it.',
  ],
  overcast: [
    'Bit dreich today, but the greens dinnae mind.', 'Grey sky, but no rain yet. That\'s a good day in East Lothian.',
    'Dreich, aye. Proper Scottish golf weather.', 'Overcast. Good light for reading the greens, mind.',
  ],
  blustery: [
    'Blowing a hoolie! Keep it low, hold your bunnet.', 'Wild out here. Swing easy, let the wind do the work.',
    'This is real links golf. Everyone\'s scores go up in this. Smile!', 'The gulls are flying backwards. That tells ye all ye need.',
  ],
};

// Running jokes: each a sequence of steps, used sparingly (one joke line every few holes, each step once per round).
export const JOKES = {
  piece: [
    'I\'ve a cheese and pickle piece in the bag for later. That\'s a sandwich, by the way.',
    'The gulls have been eyeing my piece for a few holes now. Keep an eye on them for me.',
    'I\'d have my piece now, but I\'m saving it. Make a birdie and I\'ll share.',
    'A gull just made off with half my piece! Cheeky beggar. Play on, I\'ll survive.',
    'Finish strong and ye can have what\'s left of my piece. It\'s mostly pickle now.',
  ],
  dog: [
    'My wee dog Bramble would love it out here. She chases the gulls, mind.',
    'Bramble once found nine golf balls in one walk. None of them were mine.',
    'Bramble would have found that ball by now. Nose like a bloodhound, that dog.',
    'Bramble\'s at home dreaming of rabbits. I\'ll tell her all about your round.',
  ],
  hybrid: [
    'The 4-hybrid. I\'m old-fashioned, I\'d hit a long iron, but it suits ye fine.',
    'Your trusty 4-hybrid again. I\'m slowly coming round to it.',
    'The 4-hybrid! Right, I admit it. It\'s a grand wee club.',
  ],
  gulls: [
    'The gulls are the real members here. Been on the course longer than any of us.',
    'That gull\'s been following us. Must think ye\'re a good tipper.',
    'The gulls are cheering. Well, squawking. Same thing.',
  ],
};

export const PERSONAL_BEST = {
  round: [
    'A new personal best! {value} shots. I\'m getting that scorecard framed.', 'Best round ever, {name}! {value}. What a day on the links.',
    '{value}! That\'s your best yet. I knew ye had it in ye.', 'Personal best, {value} shots. The clubhouse will hear about this.',
  ],
  roundImproved: ['{value}, beating your old best of {previous}! Braw, {name}.', 'Personal best by {diff}! {value} shots. Ye beauty!'],
  hole: [
    'Your best ever on the {nth}! {value} shots. Lovely.', 'That\'s a personal best on this hole, {name}.',
    'Best score yet on the {nth}. That hole owed ye one.',
  ],
  drive: [
    'Longest drive yet! {value} yards. They\'ll feel that in Fife.', '{value} yards! Your best ever drive, {name}.',
    'New longest drive, {value} yards. Pure!', 'Personal best drive! {value} yards. I need a sit down.',
  ],
  generic: ['That\'s a personal best, {name}! Well played.', 'New personal best! Lovely stuff.'],
};

export const GREETING = {
  morning: [
    'Mornin\', {name}! The links are looking braw today.', 'Good morning, {name}! Fresh air, firm turf. Let\'s play.',
    'Mornin\'! Kettle\'s on, clubs are clean. Ready when ye are, {name}.',
  ],
  afternoon: [
    'Afternoon, {name}! Grand time for a round.', 'Good afternoon! The sun\'s round over the Forth. Fancy a game, {name}?',
    'Afternoon, {name}. I\'ve had my piece, so I\'m ready to go.',
  ],
  evening: [
    'Evening, {name}! Nothing finer than a round in the long light.', 'Good evening! The links are lovely and quiet now, {name}.',
    'Evening, {name}. Time for a few holes before the light goes?',
  ],
  night: [
    'Late one, {name}! Course is all ours. The gulls are asleep, mostly.', 'Can\'t sleep, {name}? Nor can I. Let\'s play a few.',
  ],
  anon: ['Welcome to Gullane! I\'m Hamish. Grab your clubs, let\'s play.', 'Hello there! Hamish at your service. The links are looking braw.'],
  lastRoundGood: ['Last time out ye shot {last}. Let\'s see if we can match it.', 'That {last} last time was lovely. Same again?'],
  lastRoundAny: ['Last time ye shot {last}. Today we beat it, aye?', 'I\'ve been thinking about that {last} last time. We can beat that.'],
};

// Lines for Colin. Used now and then (never every time) when playerName is Colin.
export const COLIN = {
  greeting: [
    'Mornin\', Colin! The links are looking braw today.', 'Colin! Good to see ye. Clubs are clean and the kettle\'s on.',
    'There he is! Colin, the course has been waiting for ye.', 'A wee bird told me ye love your golf, Colin. Let\'s go.',
  ],
  firstTee: [
    'First tee, Colin. Just like ye always do: nice and smooth.', 'Over to you, Colin. Show these gulls how it\'s done.',
    'Colin on the tee! Grand. Let\'s have a lovely round.',
  ],
  birdie: ['Birdie, Colin! That\'s the golfer I heard about!', 'Colin, ye beauty! Birdie!', 'That\'s a Colin special. Birdie!'],
  eagle: ['Eagle, Colin! I\'ll be telling folk about this for weeks.'],
  greatDrive: ['Colin! That\'s a drive and a half. {total} yards!', 'Oh, Colin, that\'s pure. {total} yards!'],
  holedOut: ['Colin! In the hole! I\'m dancing a wee jig here!'],
  ace: ['Colin! A HOLE IN ONE! Oh, this is a great day!'],
  pb: ['A personal best, Colin! I\'m that proud.', 'Colin, that\'s your best yet! Braw golf.'],
  summary: ['Grand round, Colin. Same time next week?', 'Lovely to caddie for ye, Colin. Ye\'re a gentleman.'],
};
