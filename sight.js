// =============================================================================
// sight.js — can the rider see what is coming?
// File version: 5   (Do not change this line. index.html reads it, to tell you
//                    if an older copy of this file has been left on the site.)
// =============================================================================
// A fair ride never springs an obstacle on the player. The promise this file
// keeps is:
//
//     For the last 2 seconds before the cart reaches a row of obstacles,
//     every obstacle in that row is in plain view, from the left edge, the
//     middle and the right edge of the deck.
//
// Three things could break that promise:
//   • the TRACK ITSELF: the brow of a hill, or the twist where a left-hand
//     bank turns into a right-hand one, can hide what lies beyond it;
//   • SCENERY standing between the rider and the row, which mostly means
//     scenery on the inside of a curve;
//   • the EDGE OF THE PICTURE: an obstacle that nothing hides is still not
//     in view if it lies outside what the camera shows. That depends on the
//     shape of the screen (a phone held upright shows a narrow picture, a
//     phone on its side a short one) and on where the camera is looking.
//
// Nothing here draws anything. "In plain view" is worked out with straight
// lines: from where the rider's eye will be, to a grid of points on the face
// of the obstacle. A line is blocked if it passes through the track's deck or
// rails, or through a piece of scenery. Whether a point is inside the picture
// is a question for main.js, which owns the camera. An obstacle counts as in
// view when at least 70% of its face is not hidden, and at least half of its
// face is both not hidden and inside the picture.
//
// Who uses it:
//   items.js   only lets a row stand where the track does not hide it;
//   zones.js   keeps tall scenery out of every line of sight;
//   main.js    with ?debug=1, runs checkSightLines() on the finished world,
//              in the screen shape in use, and shows the result. So the
//              promise is checked on every load, and again whenever the
//              phone is turned or the window changes shape.
//
// LOOKING AWAY. There is one place where the rider is not looking at the track
// at all: at the top of the lift hill the camera turns to look at the tomb.
// This file works out WHEN that happens (see LOOK_AWAY below), because two
// files need to know: main.js, to turn the camera, and items.js, to leave that
// stretch of track empty, so that nothing lands on the scale unseen.
// =============================================================================

import { TRACK, makeFrame, followSpeed } from './track.js';

export const SIGHT_SECONDS = 2;        // the promise: this many seconds of warning

// The look at the tomb, timed on the clock of a clean ride. (What the camera
// does with these moments is in main.js: see "The look at the tomb" there.)
export const LOOK_AWAY = {
  holdSeconds: 3,                      // how long the whole tomb and its label are held in the picture
  turnSeconds: 1.1,                    // how long the camera takes to turn to the tomb, and later to turn back
  endsBefore: 8,                       // the camera starts turning back this many meters before the very top of the hill, so it faces forward again as the drop begins
  clearSeconds: 1,                     // once it faces forward again, no gold or salt arrives for this long: the first piece after the look is seen coming
};
const ENOUGH = 0.7;                    // "in plain view" = at least 70% of the obstacle's face is not hidden by anything…
const ON_SCREEN = 0.5;                 // …and at least half of it is actually on the screen: not hidden AND inside the picture
const STEP = 0.5;                      // a line of sight is tested every half meter along its length

// Points on the face of an obstacle that looks toward the rider: how far
// across (as a share of its half-width) and how high (as a share of its height).
const FACE_ACROSS = [-0.72, 0, 0.72];
const FACE_HIGH = [0.13, 0.33, 0.53, 0.73, 0.93];
// A lighter set, for the many quick tests made while laying out the course.
const QUICK_ACROSS = [-0.72, 0, 0.72];
const QUICK_HIGH = [0.2, 0.5, 0.8];
const QUICK_SECONDS = [2, 1.5, 1];

// `view` describes the rider:  { eyeHeight, cartNose, maxSlide, slowestSpeed }
// `obstacle` is its size:      { wide, tall, deep }
// (main.js and items.js own those numbers; they are handed in so that this
// file can never disagree with them.)
export function makeSight(track, view, obstacle) {
  const { pos, tan, right, up, spacing, count } = track;
  const half = TRACK.width / 2;
  const railInner = half - TRACK.railWidth;
  const sides = [-view.maxSlide, 0, view.maxSlide];      // left edge, middle, right edge

  // ---------------------------------------------------------------------------
  // 1. The clock of a clean ride
  // ---------------------------------------------------------------------------
  // "Two seconds before" means nothing without knowing how fast the cart is
  // going. So ride the whole track once, right now, in fast-forward and with
  // no hits, and note the moment the cart passes each sample. (A cart that
  // has been slowed by a hit takes longer, so it gets MORE warning, not less.)
  const passedAt = new Float32Array(count);
  const speedThen = new Float32Array(count);              // …and how fast it was going there
  {
    const frame = makeFrame();
    const dt = 1 / 60;
    let distance = track.startDistance, speed = 0, time = 0;
    let next = Math.ceil(distance / spacing);
    while (next < count) {
      track.frameAt(distance, frame);
      speed = followSpeed(speed, Math.max(frame.speed, view.slowestSpeed), frame.tangent.y, dt);
      distance += speed * dt;
      time += dt;
      while (next < count && next * spacing <= distance) {
        passedAt[next] = time;
        speedThen[next] = speed;
        next++;
      }
    }
  }

  // When does the clean ride pass this distance? (seconds since the start)
  function timeAt(distance) {
    const f = Math.min(Math.max(distance / spacing, 0), count - 1);
    const i = Math.min(Math.floor(f), count - 2);
    return passedAt[i] + (passedAt[i + 1] - passedAt[i]) * (f - i);
  }

  // How fast is the clean ride going as it passes this distance? (m/s)
  // (The camera looks further ahead at speed, so main.js asks this when it
  // works out what the picture would show from a place on the track.)
  function speedAt(distance) {
    const f = Math.min(Math.max(distance / spacing, 0), count - 1);
    const i = Math.min(Math.floor(f), count - 2);
    return speedThen[i] + (speedThen[i + 1] - speedThen[i]) * (f - i);
  }

  // The other way round: where is the clean ride at this moment?
  function distanceAtTime(time) {
    let low = 0, high = count - 1;
    while (high - low > 1) {                              // passedAt only ever grows, so halve the search each time
      const middle = (low + high) >> 1;
      if (passedAt[middle] < time) low = middle; else high = middle;
    }
    const span = passedAt[high] - passedAt[low];
    const within = span > 0 ? Math.min(Math.max((time - passedAt[low]) / span, 0), 1) : 0;
    return Math.max((low + within) * spacing, track.startDistance);
  }

  // Where is the cart `seconds` before it gets to `distance`? And where will
  // it be `seconds` after it has passed it?
  const distanceBefore = (distance, seconds) => distanceAtTime(timeAt(distance) - seconds);
  const distanceAfter = (distance, seconds) => distanceAtTime(timeAt(distance) + seconds);

  // Looking away: the stretch of track the cart covers while the camera looks
  // at the tomb (all in meters along the track). The top of the lift hill is
  // the highest point of the last zone; the look is timed back from there.
  //   begins  : the camera starts to turn
  //   full    : the tomb is in the picture, and stays there until…
  //   eases   : …the camera starts to turn back
  //   ends    : it faces forward again
  //   clearTo : gold and salt stay off the track from `begins` to here: the
  //             cart's front does not reach anything until the rider has had
  //             the view ahead back for LOOK_AWAY.clearSeconds
  const lookAway = (() => {
    let top = Math.ceil(track.zoneStart[track.zoneStart.length - 1] / spacing);
    for (let i = top; i < count; i++) if (pos[i * 3 + 1] > pos[top * 3 + 1]) top = i;
    const eases = top * spacing - LOOK_AWAY.endsBefore;
    return {
      begins: distanceBefore(eases, LOOK_AWAY.holdSeconds + LOOK_AWAY.turnSeconds),
      full: distanceBefore(eases, LOOK_AWAY.holdSeconds),
      eases,
      ends: distanceAfter(eases, LOOK_AWAY.turnSeconds),
      clearTo: distanceAfter(eases, LOOK_AWAY.turnSeconds + LOOK_AWAY.clearSeconds) + view.cartNose,
    };
  })();

  // ---------------------------------------------------------------------------
  // 2. Does the track itself block a straight line?
  // ---------------------------------------------------------------------------
  // The line runs from point A (the eye, above the track at `fromDistance`) to
  // point B (on an obstacle at `toDistance`). Walk along it in half-meter
  // steps. At each step find the nearest sample of track and ask: is this
  // point inside the solid part of the track there, meaning the deck slab or
  // one of the two rails?
  function trackBlocks(ax, ay, az, bx, by, bz, fromDistance, toDistance) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const steps = Math.ceil(Math.sqrt(dx * dx + dy * dy + dz * dz) / STEP);
    for (let k = 2; k < steps - 1; k++) {                 // not the two ends: those are the eye and the obstacle
      const s = k / steps;
      const qx = ax + dx * s, qy = ay + dy * s, qz = az + dz * s;

      // A first guess at the nearest sample, then one correction along the track.
      let j = Math.round((fromDistance + (toDistance - fromDistance) * s) / spacing);
      if (j < 0) j = 0; else if (j > count - 1) j = count - 1;
      let a = j * 3;
      const along = (qx - pos[a]) * tan[a] + (qy - pos[a + 1]) * tan[a + 1] + (qz - pos[a + 2]) * tan[a + 2];
      j = Math.round(j + along / spacing);
      if (j < 0) j = 0; else if (j > count - 1) j = count - 1;
      a = j * 3;

      // Where is the point, measured across the deck and up from it?
      const rx = qx - pos[a], ry = qy - pos[a + 1], rz = qz - pos[a + 2];
      const across = rx * right[a] + ry * right[a + 1] + rz * right[a + 2];
      if (across < -half || across > half) continue;      // beside the track, not over it
      const above = rx * up[a] + ry * up[a + 1] + rz * up[a + 2];
      const top = (across < -railInner || across > railInner) ? TRACK.railHeight : 0;
      if (above < top && above > -TRACK.deckThickness) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // 3. How much of an obstacle can be seen?
  // ---------------------------------------------------------------------------
  const eyeFrame = makeFrame(), targetFrame = makeFrame();

  // Where the rider's eye is when the cart is at `distance`, slid `slide`
  // meters off-center. Fills in out.x, out.y, out.z.
  function eyeAt(distance, slide, out) {
    track.frameAt(distance, eyeFrame);
    const e = eyeFrame;
    out.x = e.pos.x + e.right.x * slide + e.up.x * view.eyeHeight;
    out.y = e.pos.y + e.right.y * slide + e.up.y * view.eyeHeight;
    out.z = e.pos.z + e.right.z * slide + e.up.z * view.eyeHeight;
    return out;
  }
  const eye = { x: 0, y: 0, z: 0 };

  // The share (0 to 1) of an obstacle's near face that is in plain view.
  //   distance, lane : where the obstacle stands (along the track, across the deck)
  //   seconds        : how long before the cart reaches it
  //   slide          : how far off-center the cart is at that moment
  //   scenery        : optional. A function (ax, ay, az, bx, by, bz) that says
  //                    whether scenery blocks the line from A to B.
  //   acrossPoints, highPoints : which points on the face to test
  //   picture        : optional. The camera's side of the story, from main.js:
  //                    picture.from(distance, slide) stands the camera where
  //                    the rider is, and picture.holds(x, y, z) then says
  //                    whether that point of the world is inside the picture.
  //                    When it is given, the share of the face that is both
  //                    in plain view AND inside the picture is worked out
  //                    too: ask lastOnScreen() for it straight afterwards.
  let onScreen = 1;
  const lastOnScreen = () => onScreen;
  function shareSeen(distance, lane, seconds, slide, scenery, acrossPoints = FACE_ACROSS, highPoints = FACE_HIGH, picture = null) {
    // The cart "reaches" an obstacle when its nose touches the near face.
    const nearFace = distance - obstacle.deep / 2;
    const eyeDistance = distanceBefore(nearFace - view.cartNose, seconds);
    eyeAt(eyeDistance, slide, eye);
    const ex = eye.x, ey = eye.y, ez = eye.z;
    if (picture) picture.from(eyeDistance, slide);

    track.frameAt(distance, targetFrame);
    const t = targetFrame;
    let seen = 0, shown = 0;
    for (const acrossShare of acrossPoints) {
      const across = lane + acrossShare * obstacle.wide / 2;
      for (const highShare of highPoints) {
        const above = highShare * obstacle.tall, back = -obstacle.deep / 2;
        const tx = t.pos.x + t.right.x * across + t.up.x * above + t.tangent.x * back;
        const ty = t.pos.y + t.right.y * across + t.up.y * above + t.tangent.y * back;
        const tz = t.pos.z + t.right.z * across + t.up.z * above + t.tangent.z * back;
        if (trackBlocks(ex, ey, ez, tx, ty, tz, eyeDistance, distance)) continue;
        if (scenery && scenery(ex, ey, ez, tx, ty, tz)) continue;
        seen++;
        if (picture && picture.holds(tx, ty, tz)) shown++;
      }
    }
    const points = acrossPoints.length * highPoints.length;
    onScreen = picture ? shown / points : seen / points;
    return seen / points;
  }

  // The quick question items.js asks while laying out rows: if obstacles stood
  // in these lanes at this distance, would the track's own shape let them be
  // seen in time? (No scenery yet: the scenery is fitted around the rows later.)
  function trackLetsSee(distance, lanes) {
    for (const seconds of QUICK_SECONDS) {
      for (const slide of sides) {
        for (const lane of lanes) {
          if (shareSeen(distance, lane, seconds, slide, null, QUICK_ACROSS, QUICK_HIGH) < ENOUGH) return false;
        }
      }
    }
    return true;
  }

  return { sides, eyeHeight: view.eyeHeight, timeAt, speedAt, distanceAfter, eyeAt, shareSeen, lastOnScreen, trackLetsSee, lookAway };
}

// =============================================================================
// The automated check
// =============================================================================
// Goes through every row of obstacles in the finished course and measures how
// long before arrival it has been continuously in plain view. `scenery` is the
// scenery's own "does anything block this line?" function (from zones.js), and
// `picture` is the camera's "is this point inside the picture?" (from main.js;
// see shareSeen above). Leave `picture` out to test lines of sight alone.
//
// Returns:
//   rows     : for every row, { distance, zone, clearFor, onScreen }; clearFor
//              is in seconds, measured up to 3 (anything longer is reported as
//              3); onScreen is the least share of any of its obstacles that
//              was on the screen at any moment of its last SIGHT_SECONDS
//   shortest : the row with the least warning
//   least    : the row that was least on the screen
//   hidden   : the rows with less than SIGHT_SECONDS of warning (should be none)
//   ok       : true if there are none
// (The check begins three quarters of a second out. Closer than that, an
// obstacle two lanes to the side of the cart is so near that no picture could
// hold it, and by then the player has long since chosen a lane.)
const CHECK_SECONDS = [0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3];

export function checkSightLines(sight, course, scenery, picture = null) {
  // Gather the obstacles into rows (obstacles at the same distance).
  const rows = [];
  for (const item of course.items) {
    if (item.kind !== 'hazard') continue;
    let row = rows.find((candidate) => candidate.distance === item.distance);
    if (!row) {
      row = { distance: item.distance, zone: item.zone, lanes: [], clearFor: 0, onScreen: 1 };
      rows.push(row);
    }
    row.lanes.push(item.across);
  }

  for (const row of rows) {
    // Work outward from the row: 0.75 s before, 1 s before, … and stop at the
    // first moment when some obstacle cannot be seen well enough from somewhere.
    for (const seconds of CHECK_SECONDS) {
      let inView = true;
      for (const slide of sight.sides) {
        for (const lane of row.lanes) {
          const seen = sight.shareSeen(row.distance, lane, seconds, slide, scenery, undefined, undefined, picture);
          const shown = sight.lastOnScreen();
          if (seen < ENOUGH || shown < ON_SCREEN) inView = false;
          if (seconds <= SIGHT_SECONDS) row.onScreen = Math.min(row.onScreen, shown);
        }
      }
      if (!inView) break;
      row.clearFor = seconds;
    }
  }

  let shortest = null, least = null;
  for (const row of rows) {
    if (shortest === null || row.clearFor < shortest.clearFor) shortest = row;
    if (least === null || row.onScreen < least.onScreen) least = row;
  }
  const hidden = rows.filter((row) => row.clearFor < SIGHT_SECONDS);
  return { rows, shortest, least, hidden, ok: hidden.length === 0 };
}
