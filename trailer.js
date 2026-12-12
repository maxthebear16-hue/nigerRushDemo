// =============================================================================
// trailer.js — a trailer for the ride that plays by itself
// File version: 3   (Do not change this line. The trailer's page reads it, to
//                    tell you if an older copy of this file is on the site.)
// =============================================================================
// Open the trailer's page (its index.html) and this plays: a little over a
// minute of the ride, filmed from outside and inside the cart, with the game's
// own words as captions. Then it starts again. Nobody has to press anything.
//
// WHERE IT GOES: in a repository of its own, together with the six game files
// it reads, or in a folder called "trailer" inside the game's repository. The
// top of index.html explains both.
//
// HOW IT WORKS, in seven parts (they come in this order below):
//
//   1. THE WORLD       The same world as the game, built by the game's own
//                      files: track.js lays the track, items.js places the
//                      gold, salt and obstacles, zones.js builds the scenery,
//                      and content.js supplies every color and every word.
//                      Nothing about the ride is copied into this file, so
//                      the trailer always shows the real track.
//
//   2. THE CART        In the game you sit in the cart and see only its front.
//                      Here the camera is often outside it, so this file
//                      builds the whole cart out of blocks. Nobody is in it.
//
//   3. THE AUTOPILOT   There is no player. So before the trailer begins, this
//                      file plans one clean ride: it goes down the whole track,
//                      steering for each piece of gold and salt and into the
//                      open lane at every row of obstacles, and writes down
//                      where across the deck the cart should be at every half
//                      meter. The cart then simply follows that plan.
//
//   4. THE CAMERA RIGS Four ways of filming: riding in the cart, following
//                      it, standing still while it goes by, and circling a
//                      landmark.
//
//   5. THE STORYBOARD  The list of shots: where on the track each one begins,
//                      how many seconds it lasts, which rig films it and which
//                      words are on screen. To recut the trailer, change that
//                      list and nothing else.
//
//   6. THE DIRECTOR    Plays the storyboard: about 60 times a second it works
//                      out which shot is on, moves the cart, places the
//                      camera, fades the words in and out, and draws.
//
//   7. THE MUSIC       If there is a music.mp3 in the trailer's folder, it
//                      plays round and round for as long as the trailer does.
//
// It has no words of its own. Every word on screen is read from content.js
// (the same title, zone names, facts, how-to lines and candy lines the game
// shows), so the trailer can never say something the game does not. Reword a
// line in content.js and the trailer shows the new wording; take a line out
// of content.js and the trailer simply leaves it out. The only text that is
// not from content.js is the game's web address on the last card: see the one
// setting just below.
// =============================================================================

import * as THREE from 'three';

// -----------------------------------------------------------------------------
// THE ONE SETTING: the game's address
// -----------------------------------------------------------------------------
// The last card shows where the game can be played.
//   - If the trailer is inside the game's site (in its "trailer" folder), it
//     finds the game by itself. Leave this empty.
//   - If the trailer is a site of its own, type the game's address between the
//     quotes, like this:
//         const GAME_ADDRESS = 'https://yourname.github.io/your-game/';
//     Leave it empty and the last card simply shows no address.
const GAME_ADDRESS = '';

// -----------------------------------------------------------------------------
// THE MUSIC: a file of your own
// -----------------------------------------------------------------------------
// Put a sound file with exactly this name in the same folder as the trailer's
// index.html, and it plays for as long as the trailer does, starting again
// each time it reaches its end. With no such file the trailer is silent.
// (How it is played is part 7, near the end of this file.)
const MUSIC_FILE = 'music.mp3';
const MUSIC_VOLUME = 1;             // how loud: 1 is the file's own loudness, 0.5 is half of it

// Shown small on the title card, so you can tell which version is live. (It
// also says whether music.mp3 was found: see musicNote in part 7.)
const BUILD_LABEL = 'Trailer 3';

// Does the trailer's page go with this file? The page says which version it
// is (and checks this file in the same way: see its "safety net"). If the
// site still has an older copy of the page, say so in plain words now, rather
// than failing later with a puzzling error about something missing from it.
const PAGE_NEEDED = 3;
if (!(window.__trailerPage >= PAGE_NEEDED)) {
  const pageName = window.location.pathname.split('/').pop() || 'index.html';
  // (Version 1's page was called trailer.html and sat beside the game. The
  // page is now an index.html, which must NOT be put beside the game's own.)
  throw new Error(/^index(\.html?)?$/i.test(pageName)
    ? `The trailer's page (${pageName}) is older than trailer.js. Upload the newest index.html of the trailer to the same folder as trailer.js, then refresh the page.`
    : `The trailer's page (${pageName}) is older than trailer.js. The trailer's page is now a file called index.html, kept in a folder of its own, never beside the game's own index.html. The top of the new index.html says where it goes.`);
}

// -----------------------------------------------------------------------------
// The game's files
// -----------------------------------------------------------------------------
// The trailer is built out of six of the game's own files. They are not named
// in fixed "import" lines, as the game's main.js names its files, because they
// can be in either of two places: beside the trailer's page (the trailer as a
// site of its own, with its own copies of the six) or in the folder above it
// (the trailer in a folder inside the game's site). The page's safety net
// looks in both places and hands over what it found (see "FINDING THE GAME'S
// FILES" in index.html):
//   found.files   the address of the folder the six files are in
//   found.game    the address the game itself can be played at, or '' if the
//                 game is not on this site
const found = await window.__trailerGame;

// Load each of the six from that folder.
const gameFiles = {};
for (const name of ['content.js', 'track.js', 'items.js', 'score.js', 'sight.js', 'zones.js']) {
  try {
    gameFiles[name] = await import(found.files + name);
  } catch (error) {
    throw new Error(`The trailer could not load the game's file ${name}. (${error.message})`);
  }
}

// Take the named things out of one of those files. A file that lacks one of
// them is from an older stage of the game: say so in plain words.
function take(file, ...names) {
  return names.map((name) => {
    if (gameFiles[file][name] === undefined) {
      throw new Error(`${file} has no "${name}": it is from an older stage of the game. Upload the game's newest ${file}, then refresh the page.`);
    }
    return gameFiles[file][name];
  });
}
const [CONTENT] = take('content.js', 'CONTENT');
const [TRACK, buildTrack, makeFrame, TrackView, MeshBuilder] = take('track.js', 'TRACK', 'buildTrack', 'makeFrame', 'TrackView', 'MeshBuilder');
const [buildCourse, ItemView, OBSTACLE] = take('items.js', 'buildCourse', 'ItemView', 'OBSTACLE');
const [RULES] = take('score.js', 'RULES');
const [makeSight] = take('sight.js', 'makeSight');
const [Scenery, obstacleShapes] = take('zones.js', 'Scenery', 'obstacleShapes');

// --- Numbers shared with the game ------------------------------------------------
// These are copied from the top of main.js and MUST stay the same as there.
// The course and the scenery are laid out around how the rider sits in the
// cart, so with different numbers the trailer would show a different ride.
const VIEW_DISTANCE = 320;          // only the world within this many meters of the camera exists
const FOG_START = 0.3;              // fog begins at 30% of the view distance…
const FOG_END = 0.95;               // …and hides everything by 95% of it
const EYE_HEIGHT = 1.9;             // the rider's eye above the deck, meters
const CART_NOSE = 1.5;              // the front of the cart is this far ahead of the rider's eye
const MAX_SLIDE = TRACK.width / 2 - TRACK.railWidth - 0.9;   // how far from the middle the cart can slide
const SLOWEST_RIDE_SPEED = 6;       // the cart never crawls slower than this
const SLIDE_SPEED = 11;             // the fastest the cart can slide sideways, meters per second
const LOOK_AHEAD = 9;               // the rider's camera looks at a point this far down the track…
const LOOK_AHEAD_PER_SPEED = 0.22;  // …plus this many meters for every m/s of speed
const MIN_HORIZONTAL_FOV = 58;      // the rider's camera: at least this much side-to-side view on tall screens…
const MIN_VERTICAL_FOV = 62;        // …at least this much up-down view on wide ones…
const MAX_VERTICAL_FOV = 100;       // …and no more up-down view than this
const SPEED_FOV_BOOST = 7;          // degrees of extra "zoom out" at top speed
const TOP_SPEED = 42;
const HOOD_DISTANCE = 1.55;         // the cart's front, seen from the seat: how far ahead of the eye its front edge is…
const HOOD_PEEK = 0.76;             // …and how far down the screen that edge appears (1 = the bottom edge)
const MAX_PIXEL_RATIO = 2;          // never draw more than 2x pixels (saves phone GPUs)

// --- The trailer's own numbers -----------------------------------------------------
// The film camera. The rider's camera above is very wide, to show the whole
// deck from the seat. Filming from outside looks better through a narrower
// lens. The trailer is composed for a 16:9 screen (a laptop, a projector, a
// TV): there the lens takes in FILM_UP_DOWN degrees from top to bottom, and
// every shot is framed for exactly that picture. A wider screen sees the same
// picture with more at each side. A narrower one keeps everything the 16:9
// picture has from side to side by seeing more above and below, up to
// FILM_MOST degrees (an upright phone, which cannot fit it all, shows the
// middle of it). A shot can zoom in or out from there: see "zoom" in the
// storyboard.
const FRAME = 16 / 9;               // the shape the trailer is composed for: width ÷ height
const FILM_UP_DOWN = 42;
const FILM_MOST = 78;
const FILM_ACROSS = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(FILM_UP_DOWN / 2)) * FRAME));   // what that lens takes in from side to side on a 16:9 screen (about 69 degrees)

const VEIL_SECONDS = 0.9;           // the picture fades in from the sky's haze this long, and out again at the end
const WORDS_IN = 0.4;               // words take this long to fade in…
const WORDS_OUT = 0.35;             // …and this long to fade out
const WORDS_WAIT = 0.25;            // …and wait this long after a shot begins, so the eye takes in the picture first
const POINTER_HIDES_AFTER = 2500;   // milliseconds without the mouse moving before its pointer hides (for a projector)

// The camera's roll. With reduced motion (the phone's or laptop's own
// accessibility setting) the rider's camera rolls far less into the banked
// curves and does not zoom with speed, exactly as in the game.
const MOTION = {
  full:    { bankRoll: 0.5,  zoomWithSpeed: true },
  reduced: { bankRoll: 0.15, zoomWithSpeed: false },
};
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Add ?debug=1 to the page address for the tools that test the trailer.
const DEBUG = new URLSearchParams(window.location.search).has('debug');

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const radians = THREE.MathUtils.degToRad;
const smooth = (t) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };    // eases 0→1: slow, fast, slow
const element = (id) => document.getElementById(id);

// Read one piece of text out of content.js by its path: contentText('howTo.dodge')
// is CONTENT.howTo.dodge. If content.js has no such piece, the answer is ''
// (nothing), and the trailer leaves that line out instead of stopping. That
// is how a line deleted from content.js disappears from the trailer too.
function contentText(path) {
  let piece = CONTENT;
  for (const name of path.split('.')) piece = piece === null || piece === undefined ? undefined : piece[name];
  return typeof piece === 'string' ? piece : '';
}

// =============================================================================
// 1. THE WORLD — built exactly as main.js builds it
// =============================================================================

// --- World colors: every one of them comes from content.js -----------------------
const WORLD = CONTENT.world;
const SKY_HORIZON = new THREE.Color(WORLD.skyHorizon);
const SKY_TOP = new THREE.Color(WORLD.skyTop);

// The same colors again, ready for zones.js to paint its shapes with. Asking
// for a color that content.js does not have stops with a plain message.
const paints = {};
for (const [name, value] of Object.entries(WORLD)) {
  paints[name] = Array.isArray(value) ? value.map((hex) => new THREE.Color(hex)) : new THREE.Color(value);
}
const PAINT = new Proxy(paints, {
  get(colors, name) {
    if (typeof name === 'string' && !(name in colors)) {
      throw new Error(`content.js has no world color named "${name}". Make sure the newest content.js is uploaded.`);
    }
    return colors[name];
  },
});

// --- Renderer, scene, camera, light ---------------------------------------------------
const canvas = element('scene');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: window.devicePixelRatio < 2,     // smooth edges only where pixels are big enough to need it
  powerPreference: 'high-performance',
});

const scene = new THREE.Scene();
scene.background = SKY_HORIZON;
scene.fog = new THREE.Fog(SKY_HORIZON, VIEW_DISTANCE * FOG_START, VIEW_DISTANCE * FOG_END);

const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 800);
scene.add(camera);                            // (in the scene so that the cart's front can be attached to it: see part 2)

scene.add(new THREE.HemisphereLight(WORLD.skylight, WORLD.groundlight, 2.0));
const sun = new THREE.DirectionalLight(WORLD.sunlight, 1.7);
sun.position.set(-0.6, 1, 0.35);
scene.add(sun);

// --- Sky: a big dome around the camera, shaded from horizon to zenith ------------------
const sky = buildSky();
scene.add(sky);

function buildSky() {
  const geometry = new THREE.SphereGeometry(300, 20, 10);
  const positions = geometry.attributes.position;
  const colors = new Float32Array(positions.count * 3);
  const color = new THREE.Color();
  for (let i = 0; i < positions.count; i++) {
    const height = clamp(positions.getY(i) / 300, 0, 1);       // 0 at the horizon, 1 straight up
    color.copy(SKY_HORIZON).lerp(SKY_TOP, Math.pow(height, 0.7));
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const dome = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,          // we look at it from the inside
    fog: false,
    depthWrite: false,             // it is a backdrop: everything else draws over it
  }));
  dome.renderOrder = -3;           // painted first of all (the full order is listed in zones.js)
  dome.frustumCulled = false;
  return dome;
}

// --- Ground: one big flat disc that follows the camera ----------------------------------
const ground = new THREE.Mesh(
  new THREE.CircleGeometry(VIEW_DISTANCE * 1.5, 24).rotateX(-Math.PI / 2),
  new THREE.MeshLambertMaterial({ color: new THREE.Color(WORLD.ground) }),
);
scene.add(ground);

// --- The track, the gold, salt and obstacles, and the scenery ---------------------------
const track = buildTrack();
if (CONTENT.zones.length !== track.zoneStart.length) {
  throw new Error(`track.js has ${track.zoneStart.length} zones but content.js lists ${CONTENT.zones.length}. They must match.`);
}

const trackView = new TrackView(scene, track, {
  rails: CONTENT.zones.map((zone) => zone.color),
  deck: WORLD.trackDeck,
  underside: WORLD.trackUnderside,
  pillar: WORLD.trackPillar,
  line: WORLD.trackLine,
});

// "Can the rider see what is coming?" (sight.js). The course and the scenery
// are both laid out with its help; it also keeps the clock of a clean ride,
// which the trailer uses to move the cart at the game's real speeds.
const sight = makeSight(track, {
  eyeHeight: EYE_HEIGHT,
  cartNose: CART_NOSE,
  maxSlide: MAX_SLIDE,
  slowestSpeed: SLOWEST_RIDE_SPEED,
}, OBSTACLE);

const course = buildCourse(track, sight);    // where everything sits: the same course the game plays
const itemView = new ItemView(scene, course, {
  gold: CONTENT.pickups.gold.color,
  salt: CONTENT.pickups.salt.color,
  hazard: CONTENT.hazard.color,
}, obstacleShapes(OBSTACLE, new THREE.Color(CONTENT.hazard.color), PAINT));

const scenery = new Scenery(scene, track, sight, {
  colors: PAINT,
  labels: CONTENT.zones.map((zone) => zone.landmark),
});

// =============================================================================
// 2. THE CART — the whole of it, for filming from outside
// =============================================================================
// Built out of blocks, in the game's own cart colors from content.js. In its
// own measurements x is to the right, y is up and z is toward the BACK, and
// the point (0, 0, 0) is on the deck directly under the rider's eye: the same
// point of the cart that the game moves along the track.
const CART_HALF = 1.22;             // half the cart's width, out to the outside of its wheels, meters
const cart = buildCart();
cart.matrixAutoUpdate = false;      // the director places it by hand every frame
cart.renderOrder = 2;               // painted with the gold, salt and obstacles: after the landmarks' labels, so a label never covers it
scene.add(cart);
const cartPoint = new THREE.Vector3();   // where the middle of the cart is now (the cameras aim at this)

function buildCart() {
  const builder = new MeshBuilder();
  const panel = new THREE.Color(WORLD.cartPanel), trim = new THREE.Color(WORLD.cartTrim);
  const dark = new THREE.Color(WORLD.trackUnderside), seat = new THREE.Color(WORLD.trackDeck[0]);
  const point = (x, y, z) => new THREE.Vector3(x, y, z);

  // One block. `low` and `high` are its bottom and top faces, each given as
  // [left, right, front, back, height]; the two may differ in size, which
  // makes a block that narrows or leans. `frontHalf`, if given, is the half
  // width of the FRONT edge when that is narrower than the back (the nose).
  function block(color, low, high, frontHalf = null) {
    const corners = [];
    for (const [left, right, front, back, y] of [low, high]) {
      const fl = frontHalf === null ? left : -frontHalf, fr = frontHalf === null ? right : frontHalf;
      corners.push(point(fl, y, front), point(fr, y, front), point(right, y, back), point(left, y, back));
    }
    const [a, b, c, d, e, f, g, h] = corners;     // a b c d around the bottom (front-left, front-right, back-right, back-left), e f g h above them
    builder.quad(h, g, f, e, color);              // top
    builder.quad(a, b, c, d, color);              // bottom
    builder.quad(d, c, g, h, color);              // back
    builder.quad(b, a, e, f, color);              // front
    builder.quad(c, b, f, g, color);              // right side
    builder.quad(a, d, h, e, color);              // left side
  }
  const box = (color, left, right, bottom, top, front, back) => block(color, [left, right, front, back, bottom], [left, right, front, back, top]);

  const NOSE = -CART_NOSE, REAR = 1.5;          // the front and back ends
  const WAIST = -0.25;                          // where the narrow nose meets the full-width body
  const HALF = 1.0, NOSE_HALF = 0.55;           // half the width of the body, and of the tip of the nose

  // The dark underframe, then the body on top of it: a nose that narrows
  // toward the front, and behind it the tub the seat is in.
  block(dark, [-HALF + 0.1, HALF - 0.1, NOSE + 0.12, WAIST, 0.2], [-HALF + 0.1, HALF - 0.1, NOSE + 0.12, WAIST, 0.48], NOSE_HALF - 0.1);
  box(dark, -HALF + 0.1, HALF - 0.1, 0.2, 0.48, WAIST, REAR - 0.08);
  block(panel, [-HALF, HALF, NOSE, WAIST, 0.48], [-HALF, HALF, NOSE, WAIST, 0.96], NOSE_HALF);
  box(panel, -HALF, HALF, 0.48, 0.96, WAIST, REAR);
  // The top of the nose is the "hood" the rider sees in the game: a grey
  // panel with a bright border. (A bright slab, with a slightly smaller grey one on it.)
  block(trim, [-HALF, HALF, NOSE, WAIST, 0.96], [-HALF, HALF, NOSE, WAIST, 1.0], NOSE_HALF);
  block(panel, [-HALF + 0.07, HALF - 0.07, NOSE + 0.07, WAIST, 1.0], [-HALF + 0.07, HALF - 0.07, NOSE + 0.07, WAIST, 1.02], NOSE_HALF - 0.07);
  // A bright bumper across the tip of the nose, and a bright belt around the tub.
  box(trim, -NOSE_HALF - 0.05, NOSE_HALF + 0.05, 0.5, 0.7, NOSE - 0.08, NOSE + 0.02);
  box(trim, -HALF - 0.03, HALF + 0.03, 0.74, 0.84, WAIST, REAR + 0.03);
  // The tub's side walls, with bright tops, and its taller back wall.
  for (const side of [-1, 1]) {
    const inner = side * (HALF - 0.16), outer = side * HALF;
    box(panel, Math.min(inner, outer), Math.max(inner, outer), 0.96, 1.28, WAIST, REAR);
    box(trim, Math.min(inner, outer), Math.max(inner, outer), 1.28, 1.34, WAIST, REAR);
  }
  box(panel, -HALF, HALF, 0.96, 1.58, REAR - 0.16, REAR);
  box(trim, -HALF, HALF, 1.58, 1.64, REAR - 0.16, REAR);
  // The seat: a floor, a cushion, and a back with a bright headrest. (It is
  // empty: nobody rides in the trailer's cart.)
  box(dark, -HALF + 0.16, HALF - 0.16, 0.96, 0.98, WAIST, REAR - 0.16);
  box(seat, -HALF + 0.24, HALF - 0.24, 0.98, 1.14, 0.2, REAR - 0.5);
  box(seat, -HALF + 0.24, HALF - 0.24, 0.98, 1.78, REAR - 0.5, REAR - 0.16);
  box(trim, -0.34, 0.34, 1.78, 1.96, REAR - 0.46, REAR - 0.18);
  // The lap bar across the front of the tub.
  box(trim, -HALF + 0.16, HALF - 0.16, 1.22, 1.32, -0.04, 0.08);

  // Four wheels, each an eight-sided disc with a bright hub.
  const RADIUS = 0.36, THICK = 0.2;
  for (const z of [-0.85, 0.95]) {
    for (const side of [-1, 1]) {
      const inner = side * (HALF + 0.02), outer = side * (HALF + 0.02 + THICK), hub = side * (HALF + 0.03 + THICK);
      const rim = [];
      for (let k = 0; k < 8; k++) {
        const angle = (k + 0.5) / 8 * Math.PI * 2;
        rim.push([RADIUS + Math.sin(angle) * RADIUS, z + Math.cos(angle) * RADIUS]);     // [height, z]
      }
      const at = (x, k) => point(x, rim[k % 8][0], rim[k % 8][1]);
      // A face must be listed counter-clockwise as seen from outside, so the
      // left-hand wheels list every face the other way round from the right-hand ones.
      const face = (a, b, c, d, color) => (side > 0 ? builder.quad(a, b, c, d, color) : builder.quad(d, c, b, a, color));
      for (let k = 0; k < 8; k++) face(at(inner, k + 1), at(inner, k), at(outer, k), at(outer, k + 1), dark);     // the tread
      for (const [a, b, c, d] of [[0, 1, 2, 3], [0, 3, 4, 7], [4, 5, 6, 7]]) {                                    // the outer face: an octagon in three pieces
        face(at(outer, d), at(outer, c), at(outer, b), at(outer, a), dark);
      }
      face(point(hub, RADIUS - 0.13, z + 0.13), point(hub, RADIUS - 0.13, z - 0.13), point(hub, RADIUS + 0.13, z - 0.13), point(hub, RADIUS + 0.13, z + 0.13), trim);
    }
  }

  const mesh = new THREE.Mesh(builder.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.frustumCulled = false;
  return mesh;
}

// --- The front of the cart, seen from the seat --------------------------------------------
// For the shots filmed from the rider's seat, the picture should look exactly
// like the game. So this is the game's own hood (copied from main.js): a flat
// panel that peeks in at the bottom of the picture. It is attached to the
// camera, and shown only in those shots (the whole cart is hidden for them).
const hood = buildHood();
hood.renderOrder = 3;               // painted last of all: nothing in the world may cover it
hood.visible = false;
camera.add(hood);

function buildHood() {
  const builder = new MeshBuilder();
  const panel = new THREE.Color(WORLD.cartPanel);
  const lip = new THREE.Color(WORLD.cartTrim);
  const point = (x, y, z) => new THREE.Vector3(x, y, z);
  const NOSE = -HOOD_DISTANCE, REAR = -0.25;
  const NOSE_HALF = 0.55, REAR_HALF = 1.0;      // half-widths at the nose and at the rear
  const BORDER = 0.05;
  const outerRearLeft = point(-REAR_HALF, 0, REAR), outerRearRight = point(REAR_HALF, 0, REAR);
  const outerNoseLeft = point(-NOSE_HALF, 0, NOSE), outerNoseRight = point(NOSE_HALF, 0, NOSE);
  const innerRearLeft = point(-REAR_HALF + BORDER, 0, REAR), innerRearRight = point(REAR_HALF - BORDER, 0, REAR);
  const innerNoseLeft = point(-NOSE_HALF + BORDER, 0, NOSE + BORDER), innerNoseRight = point(NOSE_HALF - BORDER, 0, NOSE + BORDER);
  builder.quad(innerRearLeft, innerRearRight, innerNoseRight, innerNoseLeft, panel);     // the panel
  builder.quad(innerNoseLeft, innerNoseRight, outerNoseRight, outerNoseLeft, lip);       // border across the nose
  builder.quad(outerRearLeft, innerRearLeft, innerNoseLeft, outerNoseLeft, lip);         // border down the left edge
  builder.quad(innerRearRight, outerRearRight, outerNoseRight, innerNoseRight, lip);     // border down the right edge
  const mesh = new THREE.Mesh(builder.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.frustumCulled = false;
  return mesh;
}

// =============================================================================
// 3. THE AUTOPILOT — one clean ride, planned before the trailer begins
// =============================================================================
// The plan is a table: for every half meter of track, how far across the deck
// the cart should be. Making it takes three steps.
//
//   A. STEER   Go down the track the way a good player would. Aim for the next
//              piece of gold or salt. When a row of obstacles is less than a
//              second away and the cart is aimed too near a blocked lane, aim
//              for the middle of the row's open lane instead, and stay there
//              until the cart is clear of the row. The cart can only slide
//              sideways as fast as the game allows.
//
//   B. SMOOTH  A player's steering starts and stops sharply. Blur the table a
//              little so that, filmed from outside, the cart glides.
//
//   C. CHECK   Two tests of the finished plan. First the game's own collision
//              test (course.sweep, in items.js): it reports everything the
//              cart would touch. The gold and salt become "this piece gets
//              collected"; an obstacle would be a crash. Second, a stricter
//              test for the eye: the game lets the cart brush past an
//              obstacle, but on film the two must never overlap, so there
//              has to be daylight between them. If the smoothing has spoiled
//              either test, the plan is made again with less smoothing.
const plan = planRide();

function planRide() {
  const STEP = 0.5;                                   // meters of track between entries in the table
  const steps = Math.floor((track.length - 2) / STEP) + 1;
  const items = course.items;
  const pickups = items.filter((item) => item.kind !== 'hazard');     // already sorted by distance

  // The rows of obstacles. Obstacles at the same distance form a row; the
  // row's open lane is the one its piece of gold sits in (items.js marks that
  // piece with the role "gap"), or failing that the lane nothing stands in.
  const lanes = [...new Set(items.filter((item) => item.kind === 'hazard').map((item) => item.across))].sort((a, b) => a - b);
  const rows = [];
  for (const item of items) {
    if (item.kind !== 'hazard') continue;
    let row = rows.find((candidate) => candidate.distance === item.distance);
    if (!row) rows.push(row = { distance: item.distance, blocked: [], open: 0 });
    row.blocked.push(item.across);
  }
  for (const row of rows) {
    const gap = items.find((item) => item.role === 'gap' && item.distance === row.distance);
    const free = lanes.find((lane) => !row.blocked.includes(lane));
    row.open = gap ? gap.across : (free === undefined ? 0 : free);
  }

  // --- A. STEER ---------------------------------------------------------------------------
  const ROW_SOON = 0.7;                               // seconds: how early the cart commits to a row's open lane
  const ROW_LENGTH = OBSTACLE.deep / 2 + CART_NOSE;   // the cart is beside a row from this far before its middle to this far after
  const DAYLIGHT = 0.3;                               // the gap to keep between the cart and an obstacle it passes, meters
  const LANE_ROOM = OBSTACLE.wide / 2 + CART_HALF + DAYLIGHT;   // aimed closer than this to a blocked lane is too near it
  const steered = new Float32Array(steps);
  let slide = 0, nextPickup = 0, nextRow = 0;
  for (let i = 0; i < steps; i++) {
    const distance = i * STEP;
    const speed = Math.max(sight.speedAt(distance), SLOWEST_RIDE_SPEED);
    while (nextPickup < pickups.length && pickups[nextPickup].distance <= distance + CART_NOSE) nextPickup++;
    while (nextRow < rows.length && rows[nextRow].distance + ROW_LENGTH <= distance) nextRow++;
    const pickup = pickups[nextPickup], row = rows[nextRow];
    let aim = pickup ? pickup.across : (row ? row.open : 0);
    if (row && (row.distance - distance) / speed < ROW_SOON && row.blocked.some((lane) => Math.abs(lane - aim) < LANE_ROOM)) aim = row.open;
    const reach = SLIDE_SPEED * STEP / speed;         // how far the cart can slide in the time this half meter takes
    slide = clamp(slide + clamp(aim - slide, -reach, reach), -MAX_SLIDE, MAX_SLIDE);
    steered[i] = slide;
  }

  // --- B. SMOOTH, then C. CHECK -------------------------------------------------------------
  // Each entry becomes the average of its neighbors within `reach` entries
  // (done twice). Try the gentlest glide first; if the cart then touches an
  // obstacle, halve the smoothing and try again. With none at all the plan is
  // the steering itself.
  let table = steered, takes = new Set(), hits = 0, daylight = 0;
  const slideAt = (distance) => {
    const f = clamp(distance / STEP, 0, steps - 1);
    const i = Math.min(Math.floor(f), steps - 2);
    return lerp(table[i], table[i + 1], f - i);
  };
  // The least gap between the cart and any obstacle while the cart is beside it (negative = they overlap).
  const leastDaylight = () => {
    let least = Infinity;
    for (const item of items) {
      if (item.kind !== 'hazard') continue;
      for (let distance = item.distance - ROW_LENGTH; distance <= item.distance + ROW_LENGTH; distance += 0.25) {
        least = Math.min(least, Math.abs(item.across - slideAt(distance)) - OBSTACLE.wide / 2 - CART_HALF);
      }
    }
    return least;
  };
  for (let reach = 8; ; reach = Math.floor(reach / 2)) {
    table = reach > 0 ? blur(blur(steered, reach), reach) : steered;
    ({ takes, hits } = sweepPlan(table, STEP));
    daylight = leastDaylight();
    if ((hits === 0 && daylight >= DAYLIGHT * 0.8) || reach === 0) break;
  }

  return {
    slideAt,                                          // how far across the deck the cart is at this distance, meters (+ = right)
    turnAt: (distance) => Math.atan((slideAt(distance + 1) - slideAt(distance - 1)) / 2),   // which way it is heading across the deck, radians
    takes,                                            // the pieces of gold and salt it collects
    hits,                                             // the obstacles it touches (none)
    daylight,                                         // the least gap between the cart and any obstacle it passes, meters
    pickups,
  };
}

function blur(values, reach) {
  const result = new Float32Array(values.length);
  let sum = 0;
  // (A running total: add the entry coming into the window, drop the one leaving it.)
  for (let i = -reach; i < values.length; i++) {
    const incoming = i + reach, leaving = i - reach - 1;
    if (incoming < values.length) sum += values[incoming];
    if (leaving >= 0) sum -= values[leaving];
    if (i >= 0) result[i] = sum / (Math.min(incoming, values.length - 1) - Math.max(leaving + 1, 0) + 1);
  }
  return result;
}

// Ride the plan with the game's own collision test. Returns the pieces of gold
// and salt the cart collects, and how many obstacles it touches.
function sweepPlan(table, step) {
  const takes = new Set();
  let hits = 0;
  course.reset();
  for (let i = 1; i < table.length; i++) {
    course.sweep((i - 1) * step + CART_NOSE, i * step + CART_NOSE, table[i], (item) => {
      if (item.kind === 'hazard') hits++; else takes.add(item);
    });
  }
  course.reset();
  return { takes, hits };
}

// =============================================================================
// 4. THE CAMERA RIGS — four ways of filming
// =============================================================================
// Each rig is told which shot is on, how far through it we are (`u`, from 0 at
// its first moment to 1 at its last, eased so moves start and stop gently),
// where the cart is (`distance` along the track) and how fast it is going. It
// puts the camera somewhere and points it. In a shot, any number may also be
// written as [first, last]: the rig then glides from one to the other.
const here = makeFrame(), there = makeFrame();     // scratch space: "what is the track like at…?" (reused every frame)
const eye = new THREE.Vector3(), target = new THREE.Vector3(), cameraUp = new THREE.Vector3();
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const glide = (value, u, fallback = 0) => (value === undefined ? fallback : (Array.isArray(value) ? lerp(value[0], value[1], u) : value));

let rideFov = 70, filmFov = 50;                    // the two lenses, fitted to the screen's shape (see fitToScreen)

const RIGS = {

  // RIDE: from the rider's seat, exactly as the game films it.
  ride(shot, u, distance, speed) {
    const motion = reducedMotion ? MOTION.reduced : MOTION.full;
    const slide = plan.slideAt(distance);
    track.frameAt(distance, here);
    eye.copy(here.pos).addScaledVector(here.right, slide).addScaledVector(here.up, EYE_HEIGHT);
    // Look at a point further down the track (further still at speed), slid sideways by the same amount.
    track.frameAt(distance + LOOK_AHEAD + speed * LOOK_AHEAD_PER_SPEED, there);
    target.copy(there.pos).addScaledVector(there.right, slide);
    // Roll with a share of the track's banking. (here.up is tipped by the FULL bank, so rotate it part of the way back.)
    const twist = here.bank * motion.bankRoll - here.bank;
    cameraUp.copy(here.up).multiplyScalar(Math.cos(twist)).addScaledVector(here.right, Math.sin(twist));
    return rideFov + SPEED_FOV_BOOST * (motion.zoomWithSpeed ? clamp(speed / TOP_SPEED, 0, 1) : 1);
  },

  // FOLLOW: the camera travels along the track with the cart.
  //   ahead  : how far along the track from the cart, meters (negative = behind it, positive = in front, looking back)
  //   across : how far to the right of the middle of the deck (negative = left)
  //   above  : how far above the deck
  //   level  : true to measure `above` straight up instead of out of the banked deck (for cameras high in the air)
  //   aim    : how far ahead of the cart to point, meters (0 = straight at the cart)
  //   rise   : how far above the cart to point
  //   aside  : how far to the side of the cart to point, meters. Negative
  //            points to its left, which puts the cart right of the middle of
  //            the picture: clear of the caption in the lower left corner.
  //   toward, share : turn part of the way toward a landmark. `toward` says
  //            which one (0 = the first zone's); `share` how far to turn
  //            (0 = keep pointing at the cart, 1 = point straight at the landmark)
  follow(shot, u, distance) {
    track.frameAt(distance + glide(shot.ahead, u), there);
    eye.copy(there.pos)
      .addScaledVector(there.right, glide(shot.across, u) + plan.slideAt(distance) * 0.5)   // it drifts half as far sideways as the cart does
      .addScaledVector(shot.level ? WORLD_UP : there.up, glide(shot.above, u));
    aimAtCart(shot, u, distance);
    cameraUp.copy(WORLD_UP);
    return filmFov;
  },

  // POST: the camera stands still at one place and turns to watch the cart go by.
  //   at     : where it stands, in meters along the track…
  //   across : …meters to the right of the middle of the deck there…
  //   above  : …and meters above the deck there
  //   aim, rise, aside, toward, share : as for FOLLOW
  post(shot, u, distance) {
    track.frameAt(shot.at, there);
    eye.copy(there.pos)
      .addScaledVector(there.right, glide(shot.across, u))
      .addScaledVector(shot.level ? WORLD_UP : there.up, glide(shot.above, u));
    aimAtCart(shot, u, distance);
    cameraUp.copy(WORLD_UP);
    return filmFov;
  },

  // ORBIT: the camera circles one of the three landmarks.
  //   landmark : which one (0 = the first zone's)
  //   bearing  : the compass direction from the landmark to the camera, degrees (0 = the way the ride first heads, 90 = to its right)
  //   radius   : how far out from the landmark's middle, meters
  //   height   : how high above the ground
  //   watch    : what to point at: 0 = the landmark, 1 = the cart, anything between = a point between the two
  //   lookHeight : how high up the landmark to point, meters
  orbit(shot, u) {
    const landmark = scenery.landmarks[shot.landmark];
    const bearing = radians(glide(shot.bearing, u)), radius = glide(shot.radius, u);
    eye.set(landmark.x + Math.sin(bearing) * radius, glide(shot.height, u), landmark.z - Math.cos(bearing) * radius);
    target.set(landmark.x, glide(shot.lookHeight, u, 20), landmark.z).lerp(cartPoint, glide(shot.watch, u, 0.5));
    cameraUp.copy(WORLD_UP);
    return filmFov;
  },
};

// Point the camera at the cart: or at the place `aim` meters further along the
// track from it, `aside` meters to its right and `rise` meters higher; then,
// if the shot asks, turn it part of the way toward a landmark (toward the
// middle of it: half as high as the point its floating name hangs from).
const landmarkMiddle = new THREE.Vector3();
function aimAtCart(shot, u, distance) {
  const aim = glide(shot.aim, u);
  target.copy(cartPoint);
  track.frameAt(distance, here);
  if (aim !== 0) {
    track.frameAt(distance + aim, there);
    target.add(there.pos).sub(here.pos);
  }
  target.addScaledVector(here.right, glide(shot.aside, u));
  target.y += glide(shot.rise, u);
  if (shot.toward !== undefined) {
    const anchor = scenery.landmarks[shot.toward].anchor;
    target.lerp(landmarkMiddle.set(anchor.x, anchor.y / 2, anchor.z), glide(shot.share, u, 0.5));
  }
}

// Put the cart on the track at this distance, following the autopilot's plan.
const cartForward = new THREE.Vector3(), cartSide = new THREE.Vector3();
function placeCart(distance) {
  track.frameAt(distance, here);
  const slide = plan.slideAt(distance), turn = plan.turnAt(distance);
  // It points a little toward the side it is sliding to, like something being steered.
  cartForward.copy(here.tangent).multiplyScalar(Math.cos(turn)).addScaledVector(here.right, Math.sin(turn));
  cartSide.copy(here.right).multiplyScalar(Math.cos(turn)).addScaledVector(here.tangent, -Math.sin(turn));
  cartPoint.copy(here.pos).addScaledVector(here.right, slide);
  cart.matrix.makeBasis(cartSide, here.up, cartForward.negate()).setPosition(cartPoint);
  cart.matrixWorldNeedsUpdate = true;
  cartPoint.addScaledVector(here.up, 0.9);           // the middle of the cart is about this far above the deck
}

// =============================================================================
// 5. THE STORYBOARD — the list of shots
// =============================================================================
// Each shot:
//   from    : where the cart is when the shot begins, meters along the track
//   seconds : how long the shot lasts
//   rig     : which rig films it (ride, follow, post or orbit), then that rig's own numbers
//   zoom    : optional. 1 is the film lens; 2 is twice as close; 0.8 is wider
//   upright : optional. Numbers to use instead when the screen is taller than
//             it is wide (a phone held upright). Its picture is tall and
//             narrow, so a few shots are framed differently there.
//   says    : optional. Which words are on screen:
//               { title: true }        the game's title and the line under it
//               { zone: 0 }            the first zone's name…
//               { zone: 0, fact: 0 }   …with its first fact under it (and the fact's source, if content.js has one;
//                                      a fact content.js does not have is simply left out)
//               { line: 'collect' }    one of the game's how-to lines (the names are listed in LINES below)
//               { end: true }          the end card
//             When shots that follow each other say the same thing, the
//             words stay on screen across the cut.
//
// The landmarks' floating names (the game's own labels) show as they do in
// the game, except while a card is up or the caption is already naming a
// zone: the same name twice in one picture would only hide the landmark.
//
// The cart rides each shot at the game's own speed for that stretch of track.
const SHOTS = [
  // The title: high above the library, swooping down to fall in behind the cart as it rolls out.
  { from: 8,    seconds: 5.5, rig: 'follow', ahead: [-46, -12], above: [30, 4.5], level: true, aim: [30, 10], says: { title: true } },

  // ZONE 1, the Interactive Library: low behind the cart between the shelves…
  { from: 76,   seconds: 5.0, rig: 'follow', ahead: -11, above: 4, aim: 6, aside: -3,
    upright: { ahead: -10, above: 3.2, aim: 9, aside: 0 }, says: { zone: 0, fact: 0 } },
  // …then behind it again as the giant manuscript comes up ahead, the camera turning toward it…
  { from: 392,  seconds: 4.2, rig: 'follow', ahead: -20, across: 3, above: 6.5, aim: 2, toward: 0, share: 0.25,
    upright: { ahead: -17, above: 11, aim: 3 }, says: { zone: 0, fact: 0 } },
  // …then from the seat, through the weave of quick turns.
  { from: 566,  seconds: 5.0, rig: 'ride', says: { line: 'steer' } },

  // ZONE 2, the Salt and Gold Scale: through the gateway toward the giant scale…
  { from: 778,  seconds: 5.0, rig: 'follow', ahead: -12, above: 4.6, aim: 7, aside: -3,
    upright: { ahead: -11, above: 4, aim: 12, aside: 0 }, says: { zone: 1, fact: 0 } },
  // …high over the market and the river…
  { from: 1070, seconds: 5.0, rig: 'follow', ahead: -26, above: 22, level: true, aim: 10, says: { zone: 1, fact: 0 } },
  // …then from in front, looking back at the cart as it gathers gold and salt.
  { from: 1650, seconds: 5.0, rig: 'follow', ahead: [13, 9], across: 2.6, above: 3.4, aim: -2, says: { line: 'collect' } },

  // ZONE 3, the Tomb of Askia: sweeping past the cart on the lift hill, high above the town…
  { from: 2046, seconds: 5.0, rig: 'follow', ahead: [-12, 4], across: -11, above: [5, 2], says: { zone: 2, fact: 0 } },
  // …from the air beside the top of the hill as the cart tips over, the tomb far below…
  { from: 2160, seconds: 2.6, rig: 'post', at: 2190, across: -14, above: 7, says: { zone: 2, fact: 0 } },
  // …down the drop, from the seat (no words: the drop speaks for itself)…
  { from: 2196, seconds: 5.5, rig: 'ride' },
  // …circling the tomb while the cart circles it too…
  { from: 2340, seconds: 5.5, rig: 'orbit', landmark: 2, bearing: [150, 200], radius: [135, 120], height: [56, 46], watch: 0.3, says: { zone: 2, fact: 1 } },
  // …from the air beside the deck as the cart flashes past on the sprint…
  { from: 3016, seconds: 3.0, rig: 'post', at: 3066, across: -12, above: 4, zoom: 1.25, says: { line: 'dodge' } },
  // …and behind it to the finish line.
  { from: 3140, seconds: 4.3, rig: 'follow', ahead: [-10, -15], above: [3.6, 6.5], aim: 14 },

  // The end card, over the tomb seen from high up.
  { from: 3250, seconds: 9.0, rig: 'orbit', landmark: 2, bearing: [300, 335], radius: 175, height: [70, 85], watch: 0, lookHeight: 24, says: { end: true } },
];

// The how-to lines a shot can show, and where each lives in content.js.
const LINES = {
  steer: contentText('text.steerTilt'),
  collect: contentText('howTo.collect'),
  dodge: contentText('howTo.dodge'),
};

// When each shot begins, and how long the whole trailer is. (Each shot is
// checked on the way, so that a slip made while recutting the storyboard is
// explained in plain words instead of failing somewhere puzzling.)
let LOOP_SECONDS = 0;
for (const shot of SHOTS) {
  const says = shot.says || {};
  if (!RIGS[shot.rig]) throw new Error(`The storyboard in trailer.js names a camera rig that does not exist: "${shot.rig}".`);
  if (!(shot.seconds > 0)) throw new Error(`The storyboard in trailer.js has a shot (from: ${shot.from}) with no "seconds".`);
  if (says.line !== undefined && !(says.line in LINES)) throw new Error(`The storyboard in trailer.js asks for a line that is not in its LINES list: "${says.line}".`);
  if (says.zone !== undefined && !CONTENT.zones[says.zone]) throw new Error(`The storyboard in trailer.js asks for zone ${says.zone}, but content.js has zones 0 to ${CONTENT.zones.length - 1}.`);
  for (const which of [shot.landmark, shot.toward]) {
    if (which !== undefined && !scenery.landmarks[which]) throw new Error(`The storyboard in trailer.js names landmark ${which}, but there are landmarks 0 to ${scenery.landmarks.length - 1}.`);
  }
  shot.begins = LOOP_SECONDS;
  LOOP_SECONDS += shot.seconds;
  shot.tall = shot.upright ? { ...shot, ...shot.upright } : shot;      // the same shot as filmed on an upright screen
}

// =============================================================================
// 6. THE DIRECTOR — plays the storyboard
// =============================================================================

// --- The words ---------------------------------------------------------------------------
// Runs of shots that say the same thing become one "cue": the words, when they
// come on, and when they go off.
const cues = [];
for (const shot of SHOTS) {
  const key = shot.says ? JSON.stringify(shot.says) : '';
  const last = cues[cues.length - 1];
  if (last && last.key === key) last.ends = shot.begins + shot.seconds;
  else cues.push({ key, says: shot.says || null, begins: shot.begins, ends: shot.begins + shot.seconds });
}

// Swap a {placeholder} in one of content.js's lines for a number (the candy
// rule's numbers come from score.js, as they do in the game).
const fillIn = (words, values) => words.replace(/\{(\w+)\}/g, (whole, name) => (name in values ? values[name] : whole));

const titleCard = element('title-card'), caption = element('caption'), endCard = element('end-card');
const veil = element('veil'), build = element('build'), stage = element('stage');

function writeWords() {
  // The title. content.js has it as "Name: the rest". The trailer shows the
  // name in its biggest letters and the rest on a line of its own under it,
  // so it is split at the colon. (A title with no colon is shown whole.)
  const title = contentText('title');
  const colon = title.indexOf(': ');
  const name = colon > 0 ? title.slice(0, colon) : title;
  const rest = colon > 0 ? title.slice(colon + 2) : '';
  if (title) document.title = title;
  element('title-name').textContent = element('end-name').textContent = name;
  element('title-rest').textContent = element('end-rest').textContent = rest;
  stage.classList.toggle('long-title', rest === '' && name.length > 14);     // (smaller letters: see index.html)
  element('premise').textContent = contentText('premise');
  build.textContent = BUILD_LABEL;
  element('paused').textContent = contentText('text.paused') || '❚❚';      // (the pause sign, should content.js ever lose the word)

  // The page's colors that belong to the game.
  const candy = CONTENT.candy || {};
  const style = document.documentElement.style;
  style.setProperty('--haze', WORLD.skyHorizon);
  if (typeof candy.badgeColor === 'string') style.setProperty('--badge', candy.badgeColor);
  if (Array.isArray(candy.sweetColors) && typeof candy.sweetColors[0] === 'string') style.setProperty('--badge-back', candy.sweetColors[0]);
  if (typeof candy.badgeInk === 'string') style.setProperty('--badge-ink', candy.badgeInk);

  // The end card. (NOT HISTORY: the badge and the line under it are about the
  // real candy at the booth, as content.js says. They appear on this card only.)
  // Of the candy rule, the card shows only the sentence that names the number
  // of candies that wins: a card is read in a few seconds. That number comes
  // from score.js, as it does in the game. (With a score.js too old to have
  // the number, the line is left out rather than shown with a hole in it.)
  let winLine = '';
  for (const rule of [contentText('candy.rule'), contentText('candy.howWin')]) {
    const sentences = rule.match(/[^.!?]+[.!?]*/g) || [];
    winLine = winLine || sentences.find((sentence) => sentence.includes('{target}')) || '';
  }
  element('rule').textContent = typeof RULES.jarToWin === 'number' ? fillIn(winLine.trim(), { target: RULES.jarToWin }) : '';
  const badgeLines = Array.isArray(candy.badge) ? candy.badge.filter((line) => typeof line === 'string' && line.trim() !== '') : [];
  if (badgeLines.length > 0) drawBadge(badgeLines);
  else element('burst').classList.add('hidden');
  endCard.classList.toggle('no-prize', badgeLines.length === 0);              // (until a photo turns up: see below)

  // Where the game can be played, shown without the "https://". With no
  // address to show, the card simply has none (see index.html).
  const home = gameAddress();
  if (home) {
    const address = element('address');
    address.href = home.href;
    address.textContent = (home.host + home.pathname).replace(/\/$/, '');
  }

  // The photo of the prize, if there is a candy.jpg beside the game's files
  // (the same optional photo the game's own start screen shows).
  const photo = new Image();
  photo.onload = () => {
    const holder = element('prize-photo');
    holder.style.backgroundImage = `url("${photo.src}")`;
    holder.classList.remove('hidden');
    stage.classList.add('has-photo');
    endCard.classList.remove('no-prize');
  };
  photo.src = `${found.files}candy.jpg`;
}

// The game's address for the last card: the one typed into GAME_ADDRESS at the
// top of this file, or else the game's own place on this site if the page's
// safety net found the game there. null means there is no address to show.
function gameAddress() {
  const typed = GAME_ADDRESS.trim();
  if (typed === '') return found.game ? new URL(found.game) : null;
  let home = null;
  try {
    home = new URL(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`);
  } catch {
    home = null;
  }
  // A web address has a name with dots in it and no spaces: yourname.github.io
  if (home === null || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(home.hostname)) {
    throw new Error(`GAME_ADDRESS near the top of trailer.js is not a web address: "${typed}". It should look like https://yourname.github.io/your-game/`);
  }
  return home;
}

// The candy badge: two spiky stars, one behind the other, with the badge's
// words on top. Each line of words is made as wide as the badge allows, so a
// short line comes out in bigger letters (as on the game's start screen).
function drawBadge(lines) {
  const SVG = 'http://www.w3.org/2000/svg';
  const burst = element('burst');
  const star = (spikes, outer, inner, turn) => {
    const points = [];
    for (let k = 0; k < spikes * 2; k++) {
      const angle = (k / (spikes * 2)) * Math.PI * 2 + turn, radius = k % 2 === 0 ? outer : inner;
      points.push(`${(Math.sin(angle) * radius).toFixed(1)},${(-Math.cos(angle) * radius).toFixed(1)}`);
    }
    return points.join(' ');
  };
  for (const [name, outer, inner, turn] of [['back', 110, 90, Math.PI / 16], ['front', 100, 82, 0]]) {
    const shape = document.createElementNS(SVG, 'polygon');
    shape.setAttribute('class', name);
    shape.setAttribute('points', star(16, outer, inner, turn));
    burst.appendChild(shape);
  }
  // The words. Each line is first written at a trial size and measured, then
  // resized so that it is WIDE wide; then the lines are stacked and centered.
  const WIDE = 124, TRIAL = 40, GAP = 4;
  const written = lines.map((words) => {
    const line = document.createElementNS(SVG, 'text');
    line.textContent = words;
    line.setAttribute('font-size', TRIAL);
    burst.appendChild(line);
    const size = Math.min(TRIAL * WIDE / Math.max(line.getComputedTextLength(), 1), 64);
    line.setAttribute('font-size', size.toFixed(1));
    return { line, size };
  });
  const tall = written.reduce((sum, { size }) => sum + size * 0.82, 0) + GAP * (written.length - 1);
  let top = -tall / 2;
  for (const { line, size } of written) {
    line.setAttribute('y', (top + size * 0.78).toFixed(1));       // a line of capitals sits about this far below its top
    top += size * 0.82 + GAP;
  }
  burst.setAttribute('aria-label', lines.join(' '));
}

// Put a cue's words into the caption panel.
let captionHasWords = false;        // (a caption whose words content.js does not have is not shown at all)
function writeCaption(says) {
  const zone = CONTENT.zones[says.zone !== undefined ? says.zone : nowZone];
  const fact = says.fact !== undefined && Array.isArray(zone.facts) ? zone.facts[says.fact] : null;
  const name = says.line ? LINES[says.line] : (says.zone !== undefined && typeof zone.name === 'string' ? zone.name : '');
  const text = fact && typeof fact.text === 'string' ? fact.text : '';
  element('caption-name').textContent = name;
  element('caption-text').textContent = text;
  element('caption-source').textContent = fact && typeof fact.source === 'string' ? fact.source : '';
  caption.style.setProperty('--zone', zone.color);
  captionHasWords = name !== '' || text !== '';
}

// How see-through a cue's words are at this moment: 0 (not there) to 1 (fully there).
function wordsShowing(cue, now) {
  return Math.min(smooth((now - cue.begins - WORDS_WAIT) / WORDS_IN), smooth((cue.ends - now) / WORDS_OUT));
}

// --- The state of the trailer ----------------------------------------------------------------
let time = 0;                       // seconds since the trailer (this time round) began
let worldTime = 0;                  // seconds since the page opened (the gold and salt spin by this)
let shotNow = -1;                   // which shot is on
let cueNow = null;                  // which words are on
let nowZone = 0;                    // which zone the cart is in
let nextPickup = 0;                 // the first piece of gold or salt the cart has not yet reached
let paused = false;
let showLabels = true;              // the landmarks' floating names: left out behind a card, and while the caption names a zone

// Begin a shot: put the track as a rider would have left it by now. Every
// piece the autopilot collects before this point is gone; the rest are there.
function beginShot(index) {
  shotNow = index;
  const shot = SHOTS[index];
  const reached = shot.from + CART_NOSE;
  nextPickup = 0;
  for (const item of plan.pickups) {
    const behind = item.reachAt <= reached;
    item.taken = behind && plan.takes.has(item);
    if (behind) nextPickup++;
  }
  cart.visible = shot.rig !== 'ride';         // from the seat you see the hood, not the whole cart
  hood.visible = shot.rig === 'ride';
}

// One step of the trailer: `dt` seconds have passed.
function update(dt) {
  worldTime += dt;
  time += dt;
  if (time >= LOOP_SECONDS) time -= LOOP_SECONDS;     // the end: start again from the top

  // Which shot is on?
  let index = SHOTS.length - 1;
  while (index > 0 && SHOTS[index].begins > time) index--;
  if (index !== shotNow) beginShot(index);
  const shot = SHOTS[index];
  const into = time - shot.begins;                    // seconds into this shot

  // Where is the cart? It rides at the game's own pace: sight.js keeps the
  // clock of a clean ride, and can say where the cart is `into` seconds after
  // it passed the place this shot began.
  const distance = Math.min(sight.distanceAfter(shot.from, into), track.length - 4);
  const speed = sight.speedAt(distance);
  track.frameAt(distance, here);
  nowZone = here.zone;
  placeCart(distance);

  // Collect what the plan collects, as the front of the cart reaches it.
  const reached = distance + CART_NOSE;
  while (nextPickup < plan.pickups.length && plan.pickups[nextPickup].reachAt <= reached) {
    const item = plan.pickups[nextPickup++];
    if (plan.takes.has(item)) item.taken = true;
  }

  // The camera. (A screen taller than it is wide gets the shot's "upright" numbers, if it has any.)
  placeCamera(camera.aspect < 1 ? shot.tall : shot, smooth(into / shot.seconds), distance, speed);

  // The words.
  showWords();
}

function placeCamera(shot, u, distance, speed) {
  let fov = RIGS[shot.rig](shot, u, distance, speed);
  const zoom = glide(shot.zoom, u, 1);
  if (zoom !== 1) fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(radians(fov / 2)) / zoom));
  camera.position.copy(eye);
  camera.up.copy(cameraUp);
  camera.lookAt(target);
  if (Math.abs(fov - camera.fov) > 0.01) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  // The hood peeks in at the bottom of the rider's view, however wide that view is.
  hood.position.y = -HOOD_DISTANCE * Math.tan(radians(camera.fov / 2)) * HOOD_PEEK;
  // The sky and ground travel with the camera, so their edges are never reached.
  sky.position.copy(camera.position);
  ground.position.set(camera.position.x, 0, camera.position.z);
}

function showWords() {
  // The veil: the picture fades in from the haze at the start and back into it at the end.
  veil.style.opacity = (1 - Math.min(smooth(time / VEIL_SECONDS), smooth((LOOP_SECONDS - time) / VEIL_SECONDS))).toFixed(3);

  const cue = cues.find((candidate) => time >= candidate.begins && time < candidate.ends) || null;
  if (cue !== cueNow) {
    cueNow = cue;
    titleCard.style.opacity = caption.style.opacity = endCard.style.opacity = build.style.opacity = 0;
    endCard.classList.remove('on');
    if (cue && cue.says && !cue.says.title && !cue.says.end) writeCaption(cue.says);
  }
  showLabels = !(cue && cue.says && (cue.says.title || cue.says.end || cue.says.zone !== undefined));
  if (!cue || !cue.says) return;
  const showing = wordsShowing(cue, time);
  if (cue.says.title) {
    titleCard.style.opacity = showing.toFixed(3);
    build.style.opacity = showing.toFixed(3);
  } else if (cue.says.end) {
    endCard.style.opacity = showing.toFixed(3);
    endCard.classList.toggle('on', showing > 0.6);    // (the game's address can be tapped only while the card is really there)
    // Its parts arrive one after another: each line of words rises into place, and the badge pops.
    // (A part with nothing in it is passed over, so no gap is left in the order.)
    const since = time - cue.begins - WORDS_WAIT;
    let turn = 0;
    for (const part of endCard.children) {
      const hasSomething = part.id === 'prize' ? !endCard.classList.contains('no-prize') : part.textContent !== '';
      const arrived = hasSomething ? smooth((since - 0.2 - turn++ * 0.45) / 0.45) : 0;
      part.style.opacity = arrived.toFixed(3);
      part.style.transform = part.id === 'prize' ? `scale(${(0.6 + 0.4 * arrived).toFixed(3)})` : `translateY(${((1 - arrived) * 14).toFixed(1)}px)`;
    }
  } else {
    caption.style.opacity = (captionHasWords ? showing : 0).toFixed(3);
    caption.style.setProperty('--rise', `${((1 - showing) * 12).toFixed(1)}px`);     // it rises a little into place as it fades in
  }
}

// --- Fitting the picture to the screen ------------------------------------------------------------
let viewWidth = 0, viewHeight = 0, pixelRatio = 0;

// Checked every frame, because phones change size without warning (rotation,
// the address bar sliding away). Returns true if the size changed.
function fitToScreen() {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const ratio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
  if (width === viewWidth && height === viewHeight && ratio === pixelRatio) return false;
  if (width === 0 || height === 0) return false;
  viewWidth = width;
  viewHeight = height;
  pixelRatio = ratio;
  renderer.setPixelRatio(ratio);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;

  // The two lenses. Each is "enough view from side to side", turned into an
  // up-down angle for a screen of this shape and kept within limits.
  const upDownFor = (across) => THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(radians(across / 2)) / camera.aspect));
  rideFov = clamp(upDownFor(MIN_HORIZONTAL_FOV), MIN_VERTICAL_FOV, MAX_VERTICAL_FOV);     // the rider's camera, as in the game
  filmFov = clamp(upDownFor(FILM_ACROSS), FILM_UP_DOWN, FILM_MOST);                       // the film camera
  camera.updateProjectionMatrix();
  return true;
}

// Stream the world around the camera and draw one picture (as main.js does).
function draw() {
  trackView.update(camera.position, VIEW_DISTANCE);            // build track coming into view, delete track left behind
  itemView.update(camera.position, VIEW_DISTANCE, worldTime);  // show the gold, salt and obstacles in view
  scenery.update(camera, VIEW_DISTANCE, 1, undefined, showLabels);
  renderer.render(scene, camera);
}

// --- The loop itself -----------------------------------------------------------------------------
let lastTime = 0;

function frame(now) {
  requestAnimationFrame(frame);
  // Seconds since the last frame. Capped, so that coming back from another
  // tab (when a lot of time has passed) does not jump the trailer forward.
  const dt = lastTime === 0 ? 0 : Math.min((now - lastTime) / 1000, 0.1);
  lastTime = now;
  const resized = fitToScreen();
  if (paused) {
    // Held still. If the screen has just changed shape, redraw the same moment to fit it.
    if (resized) {
      update(0);
      draw();
    }
    return;
  }
  update(dt);
  draw();
}

// =============================================================================
// 7. THE MUSIC — music.mp3, round and round
// =============================================================================
// If there is a file called music.mp3 in the trailer's folder, it plays for as
// long as the trailer plays, and starts again each time it reaches its end.
// With no such file the trailer is silent, and nothing else changes.
//
// One thing no web page can get round: a browser does not let a page make any
// sound until the person has touched the page (a tap, a click or a key). So:
//   - where the browser allows it, the music starts by itself with the trailer;
//   - where it does not, a small crossed-out loudspeaker pulses in the corner,
//     and the first tap, click or key press starts the music. (That first
//     touch does only that: it does not hold the trailer still.)
// The music stops while the trailer is held still or its page is out of view,
// and carries on from the same place afterwards. On a laptop, M switches the
// music off and on.
const music = {
  player: null,        // the browser's own sound player, once music.mp3 has been found
  on: true,            // false after M has switched the music off
  waiting: false,      // true while the browser will not let it sound until the page is touched
};
const soundSign = element('sound');

// The sign shows while there is music that cannot be heard: the browser is
// waiting for a touch (the sign pulses), or M has switched the music off.
function showSoundSign() {
  const hasMusic = music.player !== null;
  soundSign.classList.toggle('hidden', !(hasMusic && (music.waiting || !music.on)));
  soundSign.classList.toggle('waiting', hasMusic && music.waiting && music.on);
}

// Start or stop the music, whichever is right at this moment.
function tendMusic() {
  if (music.player === null) return;
  const wanted = music.on && !paused && document.visibilityState === 'visible';
  if (!wanted) {
    music.player.pause();
  } else if (music.player.paused) {
    music.player.play().then(() => {
      music.waiting = false;
      showSoundSign();
    }).catch((error) => {
      // "NotAllowedError" is the browser saying: not until the page has been
      // touched. (Any other refusal is a passing one: for example the trailer
      // was held still again before the music had begun.)
      if (error.name === 'NotAllowedError') music.waiting = true;
      showSoundSign();
    });
  }
  showSoundSign();
}

// The small version label on the title card also says how the search for the
// music went, so a file with a slightly wrong name is easy to spot.
function musicNote(note) {
  build.textContent = `${BUILD_LABEL} · ${note}`;
}

// Look for the music beside the trailer's page. Only the file's "headers" are
// asked for first (as the page's safety net asks for the game's files), so
// nothing is downloaded unless the music is really there.
async function findMusic() {
  const address = new URL(MUSIC_FILE, window.location.href).href;
  try {
    const answer = await fetch(address, { method: 'HEAD', cache: 'no-cache' });
    const refusesTheQuestion = answer.status === 405 || answer.status === 501;       // (then just try to play it)
    if (!refusesTheQuestion && (!answer.ok || /text\/html/i.test(answer.headers.get('content-type') || ''))) {
      musicNote(`no ${MUSIC_FILE}`);    // no music: a silent trailer
      return;
    }
  } catch {
    musicNote(`no ${MUSIC_FILE}`);
    return;
  }
  const player = new Audio(address);
  player.loop = true;                 // at its end, start again from the beginning
  player.preload = 'auto';
  player.volume = clamp(MUSIC_VOLUME, 0, 1);
  // A file the browser cannot play after all: stay silent.
  player.addEventListener('error', () => {
    music.player = null;
    musicNote(`${MUSIC_FILE} cannot be played`);
    showSoundSign();
  });
  music.player = player;
  musicNote(MUSIC_FILE);
  tendMusic();
}

// The touch the browser was waiting for. (Listened for on the way IN to the
// page, so it is dealt with before the controls below see the same touch.)
for (const kind of ['pointerup', 'touchend', 'click', 'keydown']) {
  window.addEventListener(kind, () => {
    if (music.waiting) tendMusic();
  }, true);
}

// --- Small comforts ---------------------------------------------------------------------------------
// Nobody has to touch anything. But a tap, a click or the space bar holds the
// trailer still, and another sets it going again: useful when presenting, and
// kind to anyone who would rather it stopped moving.
function togglePause() {
  paused = !paused;
  element('paused').classList.toggle('hidden', !paused);
  tendMusic();
}
stage.addEventListener('pointerdown', (event) => {
  keepScreenAwake();
  if (music.waiting) return;                          // this touch is the one that lets the music start: it does nothing else
  if (event.target.closest('#address')) return;       // a tap on the game's address opens the game instead
  togglePause();
});
window.addEventListener('keydown', (event) => {
  keepScreenAwake();
  if ((event.key === ' ' || event.key === 'k' || event.key === 'K') && !music.waiting) {
    event.preventDefault();
    togglePause();
  }
  // M switches the music off and on.
  if (event.key === 'm' || event.key === 'M') {
    music.on = !music.on;
    tendMusic();
  }
  // On a laptop, F fills the whole screen with the trailer (for a projector), and F again or Esc brings it back.
  if ((event.key === 'f' || event.key === 'F') && document.documentElement.requestFullscreen) {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => { /* not allowed just now: nothing to do */ });
  }
});

// On a laptop or projector, hide the mouse pointer once it has been still for
// a moment (counting from when the page opens, in case it is never moved).
let pointerTimer = 0;
function pointerMoved() {
  stage.classList.remove('idle');
  clearTimeout(pointerTimer);
  pointerTimer = setTimeout(() => stage.classList.add('idle'), POINTER_HIDES_AFTER);
}
window.addEventListener('mousemove', pointerMoved);
pointerMoved();

// Ask the screen not to dim or sleep while the trailer plays. Not every
// browser allows it, and some only after a tap or a key press, so it is asked
// for again whenever the trailer is touched or the page comes back into view.
// The trailer plays either way.
let wakeLock = null;
async function keepScreenAwake() {
  try {
    if ('wakeLock' in navigator && (wakeLock === null || wakeLock.released)) wakeLock = await navigator.wakeLock.request('screen');
  } catch {
    // Not allowed just now. Nothing to do.
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') keepScreenAwake();
  tendMusic();                                        // (no music while the page is out of view)
});

// =============================================================================
// Start
// =============================================================================
writeWords();
fitToScreen();
update(0);
draw();
keepScreenAwake();

element('loading').classList.add('hidden');
window.__trailerReady = true;       // tells the safety net in index.html that all is well
findMusic();                        // (the trailer does not wait for it)

// The tools that test the trailer (only with ?debug=1 in the page address).
if (DEBUG) {
  window.__trailer = {
    THREE, track, trackView, sight, course, scenery, itemView, plan, camera, scene, renderer, cart, cartPoint, hood,
    SHOTS, RIGS, cues, CONTENT, music,
    get time() { return time; },
    get length() { return LOOP_SECONDS; },
    get shot() { return shotNow; },
    get paused() { return paused; },
    // Jump to a moment of the trailer and draw it. (pose does the same without drawing.)
    seek(seconds) { this.pose(seconds); draw(); },
    // (The gold and salt are turned to where that moment would find them, so one moment always gives one picture.)
    pose(seconds) { time = ((seconds % LOOP_SECONDS) + LOOP_SECONDS) % LOOP_SECONDS; worldTime = time; shotNow = -1; update(0); },
    // Try a shot that is not in the storyboard: film `shot` at `into` seconds (for choosing camera places).
    scout(shot, into = 0) {
      const index = SHOTS.length;
      SHOTS.push({ ...shot, begins: 0, seconds: shot.seconds || 5 });
      beginShot(index);
      const distance = Math.min(sight.distanceAfter(shot.from, into), track.length - 4);
      placeCart(distance);
      const reached = distance + CART_NOSE;
      for (const item of plan.pickups) item.taken = item.reachAt <= reached && plan.takes.has(item);
      const trial = SHOTS[index];
      placeCamera(camera.aspect < 1 && trial.upright ? { ...trial, ...trial.upright } : trial, smooth(into / trial.seconds), distance, sight.speedAt(distance));
      SHOTS.pop();
      shotNow = -1;
      draw();
      return { distance, eye: camera.position.toArray(), cart: cartPoint.toArray(), fov: camera.fov };
    },
  };
}

requestAnimationFrame(frame);
