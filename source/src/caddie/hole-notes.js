// Hamish's hole-by-hole notes for Gullane Golf Club (No. 1 and No. 2), East Lothian.
//
// Categories per hole:
//   tee      - tee strategy (used in the hole intro)
//   wind     - how the usual SOUTH-WESTERLY plays on this hole (bearing tee->green from the course data).
//              Only true when today's wind is roughly from the south-west, so the caddie checks before using them.
//   colour   - local colour (the climb over Gullane Hill, the views from the top, Aberlady Bay, the village)
//   approach - approach shot tip
//   green    - green / putting tip
//   story    - a yarn or a bit of banter (clearly framed as such)
// Every line is <= 88 characters so it can follow a short header in one phone speech bubble.
// Facts kept to what is true; anything fanciful is a yarn ("so they say", "my granda swore...").
// Bunkers sit at their real, mapped positions, so lines about them name a hole's actual bunkers (or stay generic).
// Slopes, bunkers and stroke indices here were checked against the laser survey and the men's card (Dec 2026).

export const NOTE_CATEGORIES = ['tee', 'wind', 'colour', 'approach', 'green', 'story'];

const G1 = {
  1: {
    tee: [
      "A gentle handshake to start. Short par 4 by the clubhouse, so dinnae try to kill it.",
      "Folk watching from the clubhouse windows, mind. Nice smooth swing and we're away.",
      "Firm links turf, so the ball will run. Ye dinnae need the driver if ye don't fancy it.",
    ],
    wind: ["The usual south-westerly is in your face here. Keep the ball flight low."],
    colour: ["Gullane village just behind us. Folk have played golf on these links for centuries."],
    approach: ["Short pitch in, and the green sits up a touch. Take enough to get it to the flag."],
    green: ["Opening green's fair and gentle. A good chance to warm the putter up."],
    story: ["My granda swore he drove this green once. Downwind, mind. And he was a terrible fibber."],
  },
  2: {
    tee: [
      "Now the climb up Gullane Hill begins. The second shot plays uphill, so take a club more.",
      "Windygate by name, and the wind's usually got something to say about it.",
      "Just the one pot bunker on this hole, a wee bit short of the green. Dinnae visit!",
    ],
    wind: ["Usual wind's in your face, off the left. It'll push the ball right, so start it left."],
    colour: ["From here up, the views just keep getting better. Worth the puff."],
    approach: ["Uphill approach, so ye won't see it land. Trust the yardage and take one more."],
    green: ["Putts from below the hole are your friend up here. Leave it short of the flag."],
    story: ["Windygate's no' a joke. I've lost three bunnets on this tee over the years."],
  },
  3: {
    tee: [
      "A par 5 for the brave. Stay out the pot bunkers and it's a birdie chance.",
      "Named for the old gallops, so the story goes. A canter, no' a steeplechase!",
    ],
    wind: ["Into the usual south-westerly, so it's a proper three-shotter most days."],
    colour: ["Running downhill a touch from here, so the ball will chase on the firm turf."],
    approach: ["Lay up short of the lay-up bunkers and leave a full wedge. That's the clever play."],
    green: ["Check the flag. Front to back on this green can be a club and more."],
    story: ["They say horses galloped here once. My money's on you over any old nag."],
  },
  4: {
    tee: [
      "No water, dinnae fret! Just a short par 3, with two bunkers keeping an eye on the green.",
      "Middle of the green is a braw result here. Let the others go chasing flags.",
    ],
    wind: ["The usual breeze comes across from the left. Aim a touch left and let it drift."],
    approach: ["If ye miss, miss short. A wee chip up and we'll take our par and walk."],
    green: ["Subtle wee green. Have a look from below the hole before ye putt."],
    story: ["Easiest hole on the card by the index. Dinnae tell it that, it gets touchy."],
  },
  5: {
    tee: [
      "Stroke index 1, the hardest hole on the card, and it climbs. Club up for the second.",
      "A par here is like a birdie anywhere else. Fairway first, then we'll see.",
    ],
    wind: ["The usual wind helps here, off the right. A few free yards for ye."],
    colour: ["Still climbing. The higher we go, the more of the Forth ye'll see."],
    approach: ["Uphill to the green, so it plays longer than the number. Club up and commit."],
    green: ["Green's up on the hill and open to the breeze. It can nudge a slow putt."],
    story: ["Never did find out who Murray was. I like to think he made a four here."],
  },
  6: {
    tee: [
      "Short par 4, still heading up the hill. Position off the tee beats power here.",
      "Leave yourself a full wedge and ye can attack. Mind the pot bunkers short of the green.",
    ],
    wind: ["Usual wind's behind, off the left. The ball will run on up into the hill."],
    colour: ["Last climb before the top. Save your breath for the view on the next tee."],
    approach: ["Uphill pitch to a raised green. Short is fine. Long is trouble."],
    green: ["Highest green on the course, so the wind can make a putt wobble."],
    story: ["A roundel's a wee round shape, like the crown of the hill. Or my belly after lunch."],
  },
  7: {
    tee: [
      "Top of the hill! The Firth of Forth, Edinburgh, Arthur's Seat, and Fife beyond.",
      "One of the best views in golf, that. Now let it fly, it's downhill from here.",
      "On a clear day ye can pick out the Bass Rock away to the east. Bonnie, eh?",
    ],
    wind: ["Into the usual breeze from up here, so the ball will hang. Take a touch more club."],
    colour: ["That's Edinburgh over the water. Arthur's Seat is the big lump in the middle."],
    approach: ["Downhill drive, then a mid-iron in. Mind the ball releases on landing."],
    green: ["The land falls away from the hill here. Have a good look at the slope."],
    story: ["I've seen folk forget to hit their tee shot, gawping at the view. Take your time."],
  },
  8: {
    tee: [
      "A long par 4 with the sea out ahead. Ye'll hear the gulls before ye see them.",
      "Fit for a king if ye find the fairway. The ground runs, so allow for plenty of bounce.",
    ],
    wind: ["The usual wind's right behind here. Big drive, and it'll run and run."],
    colour: ["Closer to the Firth now. Ye can smell the salt."],
    approach: ["Downwind approach. Land it short and let it feed on to the green."],
    green: ["Hard to stop the ball with the wind behind. Pitch it on the front."],
    story: ["King's Chair. Par it and ye can sit in it. Figuratively. Dinnae climb anything."],
  },
  9: {
    tee: [
      "Par 3 to end the front nine. A corbie's a crow, so let's fly straight like one.",
      "Sea breeze catches the ball on this one. Pick your target and trust it.",
    ],
    wind: ["Usual wind's in your face, off the left. Extra club, and dinnae force it."],
    colour: ["Turn round at the green and look at the sea. Never gets old."],
    green: ["The green sits below the tee, so the ball drops in soft. Then it's all about the pace."],
    story: ["Corbies are clever birds. They watch where your ball goes better than I do."],
  },
  10: {
    tee: [
      "Back nine. A 'knowe' is a wee hill or knoll, and this one's a big strong par 4.",
      "Long and honest. A good drive down the middle and ye've a fighting chance.",
    ],
    wind: ["Turning inland, into the usual wind off the right. Start it a wee bit right."],
    approach: ["Long iron or hybrid in, most like. The front of the green is the friendly side."],
    green: ["Big strong hole, so two putts from anywhere is a win."],
    story: ["Back nine. Fresh start, whatever happened on the front. That's the rule."],
  },
  11: {
    tee: [
      "A big strong par 4, running down to the low ground. A bogey here is no' a disgrace.",
      "Down toward the dunes and the beach. Play it as a par 5 if need be.",
    ],
    wind: ["Usual wind's behind, off the left. Helps the drive, but it'll run into trouble."],
    colour: ["Listen. That's the sea and the gulls. Nae traffic, nae bother."],
    approach: ["Downhill approach toward the shore. The ball will release, so land it short."],
    green: ["Green's near the shore and the wind gusts. Smooth stroke, steady head."],
    story: ["A loup's a leap, in Scots. Who was Maggie, and what did she jump? Nobody will tell me."],
  },
  12: {
    tee: [
      "Far west end. Aberlady Bay and the beach are just over the dunes. Dinnae visit!",
      "A par 5 in the hollow. Three sensible shots and ye'll have a putt for birdie.",
    ],
    wind: ["Straight into the usual wind, so it's a long par 5 most days. Patience."],
    colour: ["Aberlady Bay's a nature reserve. Geese, waders, and the odd lost golf ball."],
    approach: ["Third shot from the valley floor. Take enough club to get back to the flag."],
    story: ["Down in the valley the wind swirls. Throw some grass up, then ignore it like I do."],
  },
  13: {
    tee: [
      "Short hole across the dunes, sea breeze blowing in off the bay. Allow for it.",
      "Marram grass and sand all round. Take enough club and get it on the dance floor.",
    ],
    wind: ["The usual wind's behind ye, off the right. Less club, and aim a touch right."],
    green: ["Firm green with the wind behind, so land it on the front edge."],
    story: ["Called Hole Across 'cause it goes across. No' everything on a links is a mystery."],
  },
  14: {
    tee: [
      "Turning for home. The Shelter sounds cosy, but it's a long par 4 with bite.",
      "Drive it long and straight and ye'll have a mid-iron in. Bail out short, no' long.",
    ],
    wind: ["The usual wind comes across from the right. Start it right and let it drift back."],
    approach: ["Long second, but the front's open. A low running shot works fine here."],
    green: ["Plenty of borrow on this one. Read it from both sides."],
    story: ["The Shelter? There's nae shelter. I've checked. Several times."],
  },
  15: {
    tee: [
      "The longest hole on the course. Three good blows, no heroics, and a par is braw.",
      "Pot bunkers dotted all the way up. Pick a line, and keep the ball in the short stuff.",
    ],
    wind: ["Across from the right on a normal day. Aim right of the middle of the fairway."],
    approach: ["If ye've been sensible, this is a wedge. That's where the birdies hide."],
    green: ["Long walk getting here, so take your time over the putt."],
    story: ["Pumphouse. Every time I hear it I think of my flask of tea. Nearly time."],
  },
  16: {
    tee: [
      "Named after Traprain Law, the old hill away inland to the south-east.",
      "A proper par 3. Club up if the wind's in your face. Short is no' the place.",
    ],
    wind: ["Usual wind's across from the right. Aim a touch right and trust it."],
    colour: ["Traprain Law's an old volcanic hill. Folk lived up there long, long ago."],
    green: ["Uphill a touch, so putts want a firm wee rap."],
    story: ["From here Traprain Law looks like a sleeping whale to me. My wife says it's a pie."],
  },
  17: {
    tee: [
      "Back up top for one last look at the Forth. Then the drive tumbles down the hill.",
      "From up here the ball runs forever on that firm turf. Ye may not need the big stick.",
    ],
    wind: ["Usual wind's behind and it's all downhill. Could be your longest drive of the day."],
    colour: ["Last look at the Bass Rock and the Forth from the hill. Drink it in."],
    approach: ["Downhill and downwind, so the ball will run. Land it well short of the flag."],
    story: ["My granda swore he saw a ball roll from here to the village. He also saw Nessie."],
  },
  18: {
    tee: [
      "Home hole, back down to the village and the clubhouse. Folk will be watching, so smile!",
      "Finish it off with a par and the first drink's on me. Well, maybe the second.",
    ],
    wind: ["Usual wind's behind ye, so the ball runs on toward the clubhouse."],
    colour: ["The old kirk ruins are in the village. Sand blew in and folk moved on, so they say."],
    approach: ["Short approach with the clubhouse watching. Smooth, and play to the middle."],
    green: ["Last putts of the round. Take your time, there's nae rush."],
    story: ["Hole out and the first round's on me. Tea, mind. Maybe a biscuit."],
  },
};

const G2 = {
  1: {
    tee: ["The No. 2, laid out by Willie Park Junior in 1898. Same hill, same sea air as the No. 1."],
    wind: ["Usual south-westerly is in your face to start. Keep it low and in play."],
    colour: ["Village behind us, the hill ahead. The two courses share all this bonnie land."],
    approach: ["Get the pitch to the middle of the green and start with a par."],
  },
  2: {
    tee: ["Another one into the breeze. Fairway first, length second."],
    wind: ["The usual wind's nearly straight in your face. Take an extra club in."],
    green: ["Fair wee green. A good one for a confident putt."],
  },
  3: {
    tee: ["Short par 4, but it climbs up the hill. Up there in one is a bold shot."],
    wind: ["The usual breeze is across from the left. Aim left and let it drift."],
    approach: ["Uphill all the way, so whatever's left plays longer than it looks."],
    colour: ["Up on top now. Turn round and have a look at the Forth."],
  },
  4: {
    tee: ["Stroke index 1 on this course. Downhill drive, then a long second. Bogey's nae disgrace."],
    wind: ["Usual wind's in your face, off the left. Start it left of your target."],
    approach: ["Coming down off the hill, so it plays a wee bit shorter. Mind the run."],
    story: ["Old Willie Park knew how to set a stiff test. I'm sure he'd forgive a five."],
  },
  5: {
    tee: ["Long par 3. Middle of the green and walk off happy."],
    wind: ["Into the usual breeze, off the right. Club up and aim a touch right."],
    green: ["If ye find the green, two putts is a lovely par."],
  },
  6: {
    tee: ["Par 5, heading north toward the sea. Three tidy shots, no heroics."],
    wind: ["The usual wind's across from the left. Hold the ball against it."],
    approach: ["Lay up to your favourite wedge yardage and attack from there."],
    colour: ["Closer to the sea now. Hear the gulls?"],
  },
  7: {
    tee: ["Out west now, and a wee bit downhill. Find the short grass."],
    wind: ["The usual breeze comes across from the left. Start it left and let it drift."],
    green: ["Sea breeze can push a slow putt, so be firm."],
  },
  8: {
    tee: ["Stroke index 3, and it climbs back up. A big strong hole."],
    wind: ["The usual wind's across from the right. Start it right."],
    approach: ["Uphill second, so take enough club. Short leaves a tricky chip."],
    story: ["My granda called this one 'the lung opener'. He wasnae wrong."],
  },
  9: {
    tee: ["Last hole of the front nine. Solid drive and we'll be at the turn smiling."],
    wind: ["Usual breeze is across from the right. Aim a touch right."],
    green: ["Good green to finish the front nine with a putt that drops."],
  },
  10: {
    tee: ["Back nine. Fresh start, and heading back toward the sea."],
    wind: ["The usual wind's across from the left. Allow for it."],
    approach: ["Middle of the green is never a bad shot here."],
  },
  11: {
    tee: ["A long par 3, playing downhill. Watch it fall out the sky."],
    wind: ["Straight into the usual breeze, so the downhill and wind cancel out. Play the yardage."],
    green: ["Downhill shot, so the green can be quick if ye land long."],
  },
  12: {
    tee: ["Down to the low ground at the far west end, toward Aberlady Bay."],
    wind: ["Straight into the usual wind. It'll feel longer than the card says."],
    colour: ["Aberlady Bay's a nature reserve. The geese have the best seats in the house."],
    approach: ["Downhill approach, so allow for the ball running on."],
  },
  13: {
    tee: ["Stroke index 2, and it climbs from the lowest point back up. Proper golf."],
    wind: ["The usual wind's behind ye, which helps on the climb."],
    approach: ["Uphill second, so take a club more than ye think."],
    story: ["If ye make par here, I'll stop talking about my lunch for a whole hole."],
  },
  14: {
    tee: ["Turning for home. Fairway, green, two putts. Simple game, golf."],
    wind: ["The usual breeze is across from the right. Start it right."],
    green: ["Have a good look at this one, there's more borrow than ye'd think."],
  },
  15: {
    tee: ["Shortest hole on the card by the index. Dinnae get greedy."],
    wind: ["Usual wind's behind, but it's uphill. The one cancels the other, so trust the yardage."],
    green: ["Short hole, real birdie chance. Make a confident stroke."],
  },
  16: {
    tee: ["Par 5 climbing back up the hill. Three good ones and ye're laughing."],
    wind: ["Usual wind's behind, off the right. It'll help ye up the slope."],
    approach: ["Uphill to the green, so club up on the last shot in."],
  },
  17: {
    tee: ["Up top again, and the drive runs away down the hill. Enjoy this one."],
    wind: ["Downhill and the usual wind behind. The ball will roll for days."],
    colour: ["One last look over the Forth to Fife. Bonnie."],
    approach: ["Downhill approach, so land it short and let it run on."],
  },
  18: {
    tee: ["Short par 4 home to the village. Smooth one and we'll be in for tea."],
    wind: ["Usual wind's behind, so the ball runs on toward the clubhouse."],
    green: ["Last green. Take your time, and finish with a smile."],
    story: ["Same land as the No. 1, but I think this one's friendlier. Don't tell the No. 1."],
  },
};

export const COURSE_NOTES = { 'gullane-1': G1, 'gullane-2': G2 };

/**
 * Notes for a hole. courseId 'gullane-1' | 'gullane-2' (unknown ids fall back to gullane-1).
 * category one of NOTE_CATEGORIES, an array of them, or omitted for every line on the hole.
 */
export function holeNotesFor(courseId = 'gullane-1', holeNumber, category) {
  const course = COURSE_NOTES[courseId] || COURSE_NOTES['gullane-1'];
  const h = course[holeNumber];
  if (!h) return [];
  const cats = category ? (Array.isArray(category) ? category : [category]) : NOTE_CATEGORIES;
  const out = [];
  for (const c of cats) if (h[c]) out.push(...h[c]);
  return out;
}

// ---- Legacy exports (still work) ----
/** Tee-box lines for a hole of Gullane No. 1 (or another course). */
export function getHoleNotes(number, courseId = 'gullane-1') {
  return holeNotesFor(courseId, number, 'tee');
}

/** One tee-box note for a hole, picked with rng (default Math.random). */
export function getHoleNote(number, rng = Math.random, courseId = 'gullane-1') {
  const lines = getHoleNotes(number, courseId);
  if (!lines.length) return '';
  return lines[Math.floor(rng() * lines.length) % lines.length];
}

/** Legacy shape: [{ number, name, lines }] for Gullane No. 1. */
const G1_NAMES = ['The First', 'Windygate', 'Racecourse', 'Island', "Murray's Hill", 'Roundel', "Queen's Head", "King's Chair", 'Corbie',
  'Thucket Knowe', "Maggie's Loup", 'The Valley', 'Hole Across', 'The Shelter', 'Pumphouse', 'Traprain', 'Hilltop', 'Kirklands'];
export const GULLANE1_NOTES = G1_NAMES.map((name, i) => ({ number: i + 1, name, lines: getHoleNotes(i + 1) }));
