// =============================================================================
// content.js — every word and every world color in the game lives in this file
// =============================================================================
// The game code contains no titles, facts, labels, button text or scenery
// colors of its own. It reads all of them from here. To change what the game
// SAYS, or the colors of its 3D world, this is the only file you edit: change
// the text between the quote marks, save, and upload.
//
// Three small exceptions:
//   • The "Loading…" and "could not load" messages are in index.html. They
//     have to appear before this file has been downloaded.
//   • The look of buttons and panels (white on dark) is in style.css.
//   • The debug tools (the readout and error box you get by adding ?debug=1 to
//     the address) have a few words of their own in index.html and main.js.
//     Players never see them.
//
// EDITING TIPS
//   • Text goes between quote marks. If the text itself contains an
//     apostrophe ('), wrap it in "double quotes", as the premise line does.
//   • Colors are "hex codes": a # followed by six characters. Search the web
//     for "color picker" to find the code for any color you like.
//   • Every historical statement in the game is in this file, so this is the
//     one place to check against your research and Works Cited.
// =============================================================================

export const CONTENT = {

  // --- Start screen ----------------------------------------------------------
  title: 'Niger Rush: A Ride Through Songhai',
  premise: "Race through the Songhai Empire's library, its gold and salt trade, and the Tomb of Askia.",

  // --- How-to screen ---------------------------------------------------------
  // Shown once, after Start: three pictures with a few words each (steer, grab,
  // dodge), then three more that explain the candy rule (those words are in the
  // "candy" block just below). The first picture's words are whichever steering
  // hint fits the player's device (steerTilt, steerTouch or steerKeyboard, in
  // the "text" list further down), so they are not repeated here.
  howTo: {
    title: 'How to ride',
    collect: 'Grab gold and salt',
    dodge: 'Dodge the red obstacles',
    go: 'Go',                              // the big button that begins the countdown
  },

  // --- THE CANDY PRIZE -------------------------------------------------------
  // NOT HISTORY. Everything in this block is about the real candy handed out at
  // the booth: a prize for playing well. It is not part of the Songhai Empire,
  // it appears only on the menus and the HUD (never in the 3D ride), and none
  // of these words is a statement about the past. Check your Works Cited
  // against the facts in the "zones" list further down, not against this block.
  //
  // The rule's numbers are not typed here. {target} and {spill} are filled in
  // from the rule itself (RULES.jarToWin and RULES.jarSpill at the top of
  // score.js), so these words can never disagree with it. {jar} is the
  // player's own jar count.
  candy: {
    // Start screen: the big badge, and the one line under it. The badge's
    // words are a list of short lines; each line is made as big as will fit.
    badge: ['WIN REAL', 'CANDY'],
    rule: 'Keep the scale level and every gold or salt you grab drops a candy in your jar. {target} candies at the finish wins.',

    // How-to screen: one line beside each of its three candy pictures.
    howLevel: 'Scale level: every gold or salt you grab drops a candy in your jar.',
    howTipped: 'Scale tipped: nothing counts until it is level again. A crash spills {spill}.',
    howWin: '{target} candies in the jar at the finish line wins real candy.',

    // During the ride, on the scale panel.
    level: 'Level',
    tooMuchGold: 'Too much gold: skip it or grab salt',
    tooMuchSalt: 'Too much salt: skip it or grab gold',
    jarFull: 'Jar full! Do not crash before the finish.',     // announced the first time the jar reaches {target}

    // End screen, for a player who has won.
    youWin: 'YOU WIN',
    showThis: 'Show this screen to collect your candy',
    jarCount: 'Candy jar: {jar}',

    // End screen, for a player who has not. ("notYet" and "jarGot" share a line.)
    notYet: 'No candy this time.',
    jarGot: 'Your jar: {jar} of {target}',
    // One tip is shown: whichever of these cost the player the most candy.
    tipGold: 'Too much gold tipped your scale. Skip some gold, or grab more salt.',
    tipSalt: 'Too much salt tipped your scale. Skip some salt, or grab more gold.',
    tipCrash: 'Crashes spilled your candy: every obstacle you hit spills {spill}.',
    tipMore: 'Grab more gold and salt. Each one that lands on a level scale is a candy.',

    // Colors. The sweets are drawn by the page itself (shapes, not image
    // files), in these five colors. No candy brand is shown or named.
    sweetColors: ['#ff4f9a', '#ffd23f', '#35d0ba', '#ff8a3d', '#a78bfa'],
    badgeColor: '#ffd23f',                 // the badge: bright yellow…
    badgeInk: '#101820',                   // …with near-black words on it
    levelColor: '#4ade80',                 // the scale while it is level: green
    tippedColor: '#ff5a4d',                // the scale while it is tipped: red
    frozenColor: '#b9d4ea',                // the jar's filling while the scale is tipped and the jar is frozen: icy blue
  },

  // --- End screen ------------------------------------------------------------
  // sourceLine is shown as a paraphrase with its source underneath. It is NOT
  // the source's exact wording, so the game never puts quotation marks around it.
  sourceLine: {
    text: 'Leo Africanus, who visited in the early 1500s, reported that books from North Africa sold for more than any other goods in Timbuktu.',
    source: 'Leo Africanus (primary source)',
  },
  endLine: 'Coming soon to EPCOT World Showcase: the Songhai Pavilion.',   // the last line the player reads

  // --- The three zones, in ride order ----------------------------------------
  // One zone per pavilion exhibit. The track in track.js has the same number
  // of zones, in the same order (the game checks this when it starts).
  //
  // name     : shown in the HUD while riding through the zone
  // landmark : the floating label on the zone's giant landmark (the open
  //            manuscript, the balance scale, the tomb)
  // color    : the zone's theme color (the track's rails)
  // facts    : two per zone. During the ride each one appears as a banner on a
  //            calm stretch of track (no obstacles): the first as the zone
  //            begins, the second partway through. Keep each to about 15 words
  //            so it can be read at speed. All six are listed again on the end
  //            screen.
  //            Each fact has a "source": put where the fact comes from between
  //            its quote marks, and it is shown in small print under the fact,
  //            on its banner and on the end screen. While a source is left
  //            empty ('') nothing is shown for it, and both still look right.
  zones: [
    {
      name: 'Interactive Library',
      landmark: 'Interactive Library',
      color: '#2f3f9f',                    // deep indigo blue
      facts: [
        {
          text: 'Timbuktu was a center of learning, drawing scholars from across the Muslim world.',
          source: '',                      // fill in from your Works Cited
        },
        {
          text: 'Sankore scholars studied law, math, and astronomy and wrote thousands of manuscripts.',
          source: '',                      // fill in from your Works Cited
        },
      ],
    },
    {
      name: 'Salt and Gold Scale',
      landmark: 'Salt and Gold Scale',
      color: '#d9a21b',                    // rich gold
      facts: [
        {
          text: 'Gold came from the south. Salt came from the Taghaza mines in the north.',
          source: '',                      // fill in from your Works Cited
        },
        {
          text: 'South of the Sahara, salt mattered as much as gold did in the north.',
          source: '',                      // fill in from your Works Cited
        },
      ],
    },
    {
      name: 'Tomb of Askia',
      landmark: 'Tomb of Askia',
      color: '#b9643c',                    // mud-brick terracotta
      facts: [
        {
          text: "Askia Muhammad ruled from 1493 to 1528 and began Songhai's golden age.",
          source: '',                      // fill in from your Works Cited
        },
        {
          text: 'The Tomb of Askia, built in Gao in 1495, is mud brick with wooden beams.',
          source: '',                      // fill in from your Works Cited
        },
      ],
    },
  ],

  // --- Things on the track ------------------------------------------------------
  // The labels are used on the end screen. The colors are used for the 3D
  // items, for the balance scale in the HUD, and (the obstacle color) for the
  // flash when an obstacle is hit.
  pickups: {
    gold: { label: 'Gold', color: '#ffd23f' },   // common
    salt: { label: 'Salt', color: '#f4fbff' },   // rarer: worth more points, and heavier on the scale
  },
  hazard: { color: '#ff3b30' },                  // obstacles: the red warning color

  // --- Every other word on screen ---------------------------------------------
  // Buttons, headings and hints. None of these are historical statements.
  text: {
    start: 'Start',                        // the big button on the start screen
    playAgain: 'Play Again',               // the big button on the end screen
    rideComplete: 'Ride complete',         // heading on the end screen
    paused: 'Paused',                      // heading when the ride is paused
    resume: 'Continue',                    // the button that un-pauses

    // The 3-2-1 countdown and the hint that pops up as the ride begins.
    getReady: 'Get ready…',
    holdSteady: 'Hold your phone steady. You will tilt it to steer.',
    steerTilt: 'Tilt your phone left and right to steer',
    steerTouch: 'Hold the left or right side of the screen to steer',
    steerKeyboard: 'Steer with the arrow keys, or A and D',
    tiltOff: 'Tilt is switched off.',      // put in front of the touch hint when motion access was refused

    recenter: 'Re-center tilt',            // the small button shown while tilt steering is on
    recentered: 'Tilt re-centered',        // confirmation after pressing it

    // The ride HUD.
    score: 'Score',                        // small label above the score (also on the end screen)
    streak: 'Streak',                      // small label beside the multiplier (x1 … x5)

    // Announced as each zone ends, and listed zone by zone on the end screen.
    // A number of points is added after the first, second and last of these,
    // for example "Balanced scale +500".
    bonusBalanced: 'Balanced scale',
    bonusNear: 'Nearly balanced',
    bonusTipped: 'Scale tipped',           // no bonus: too much gold, or too much salt
    bonusLight: 'Scale too light',         // no bonus: too little was collected in the zone
    bonusClean: 'Clean zone',              // nothing was hit in the zone

    // The score breakdown on the end screen.
    totalPickups: 'Gold and salt',
    totalBalance: 'Balance bonus',
    totalClean: 'Clean-zone bonus',
    obstaclesHit: 'Obstacles hit',

    // Headings on the end screen: above the list of how the scale ended each
    // zone (which uses the bonus words above), and above the six facts.
    endBalance: 'The scale, zone by zone',
    endFacts: 'Facts from the ride',
  },

  // --- Colors of the 3D world --------------------------------------------------
  // (The rails take each zone's color from the zones list above.)
  world: {
    skyHorizon: '#eadcc0',                 // sky where it meets the ground: a warm haze; distant things fade to this
    skyTop: '#6f9fd0',                     // sky straight overhead
    ground: '#c9a977',                     // sandy ground

    trackDeck: ['#3c4554', '#313948'],     // the deck's planks alternate between these two shades
    trackUnderside: '#1e232c',
    trackPillar: '#566173',
    trackLine: '#f3f5f8',                  // the stripe where a zone begins, and the finish line

    cartPanel: '#aab3c0',                  // the cart's hood at the bottom of the screen
    cartTrim: '#f4f6f9',                   // the bright border around the hood

    sunlight: '#ffffff',                   // light from the sun
    skylight: '#ffffff',                   // soft light from the whole sky…
    groundlight: '#b09a7c',                // …and the dimmer, sandy light bouncing up from the ground

    // Scenery (built in zones.js). None of these is red: red is kept for
    // obstacles, so that an obstacle can never be mistaken for scenery. A few
    // of them also appear as the small details on the themed obstacles (the
    // books on the book trolley, the sack on the crates, and so on).
    mudBrick: '#b88a5c',                   // mud-brick walls, houses, gateways and the tomb
    mudBrickShade: '#9f7449',              // …and their darker trim
    beam: '#59402b',                       // the wooden beams sticking out of them
    doorway: '#3a2a1f',
    packedEarth: '#b4915f',                // the round floor the tomb stands on

    shelfWood: '#7b5632',                  // library shelves and all other woodwork (stands, poles, tables)
    shelfBack: '#4f3722',                  // the dark back of a shelf, behind the books
    books: ['#2f3f9f', '#c38d2c', '#3f7d5a', '#2f7f86'],   // book covers: indigo, ochre, green, teal (the first is also the giant manuscript's cover)
    paper: '#efe3c2',                      // scrolls and manuscript pages
    ink: '#3b2f2a',                        // the lines of writing on the giant manuscript

    salt: '#f4f7fb',                       // slabs of salt…
    saltShade: '#d3dbe5',                  // …alternating with a greyer white, so a stack shows its layers
    goldPile: '#d9a21b',                   // piles of gold (deeper than the gold you collect, so pickups stand out)
    goldShade: '#b9850f',                  // …alternating with a darker gold
    cloth: ['#2f3f9f', '#efe3c2', '#2f7f86'],              // market awnings and stall roofs: indigo, cream and teal stripes
    sack: '#c2a878',                       // sacks and rope
    camel: '#c89b62',
    camelShade: '#a47b49',                 // camels' legs
    boatWood: '#6c4b2f',
    river: '#3f8fb5',
    riverLight: '#74b6d2',                 // the paler band down the middle of the river
    bronze: '#9a7437',                     // the giant balance scale

    labelText: '#ffffff',                  // the floating name on each landmark…
    labelPanel: '#101820',                 // …and the dark panel behind it
  },

};
