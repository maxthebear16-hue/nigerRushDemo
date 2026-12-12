// =============================================================================
// items.js — gold, salt and obstacles
// File version: 5   (Do not change this line. index.html reads it, to tell you
//                    if an older copy of this file has been left on the site.)
// =============================================================================
// This file does three jobs:
//
//   1. LAY OUT  buildCourse() decides where every piece of gold, every slab of
//               salt and every obstacle sits. It works it out from the track,
//               the same way every time, so every player rides the same course.
//
//   2. NOTICE   course.sweep() reports what the front of the cart touched this frame.
//
//   3. DRAW     ItemView draws the items near the camera. Each kind of item is
//               one "instanced" mesh: a single shape drawn many times in one go,
//               so all the gold on screen costs the phone one draw call. The
//               meshes are fixed-size pools that get reused as the cart moves along.
//               (What an obstacle LOOKS like depends on the zone: a book trolley,
//               a row of barrels… Those shapes come from zones.js. Its size, and
//               so what counts as hitting it, is the same everywhere.)
//
// THE FAIRNESS RULES this layout always keeps:
//   • obstacles come in rows across three lanes, and at least one lane in
//     every row is open;
//   • the open lane is never more than one lane away from the last open lane,
//     and there is always time to get there;
//   • no obstacle ever sits on a calm stretch, on the lift hill or the big
//     drop, or right where a zone begins;
//   • no obstacle stands where the track's own shape (the brow of a hill, the
//     twist between two banked curves) would hide it: every obstacle can be
//     seen for the last 2 seconds before the cart reaches it (see sight.js);
//   • nothing lands on the scale unseen: there is no gold or salt on the
//     stretch where the camera looks away at the tomb, nor for a second after
//     it faces forward again (sight.js says where that stretch is).
// =============================================================================

import * as THREE from 'three';
import { makeFrame } from './track.js';
import { RULES } from './score.js';

// --- Sizes, in meters ------------------------------------------------------------
const LANES = [-3.2, 0, 3.2];               // sideways position of the left, middle and right lanes

export const OBSTACLE = { wide: 2.5, tall: 1.5, deep: 1.5 };
const PICKUP_HEIGHT = 0.95;                 // how high gold and salt float above the deck

// How close (sideways) the cart must be to touch something. The cart counts as
// a little narrower for obstacles than it looks, so near misses stay misses.
const PICKUP_REACH = 1.3;
const OBSTACLE_REACH = OBSTACLE.wide / 2 + 0.6;

// --- Difficulty, zone by zone ------------------------------------------------------
//   rowEvery   : seconds between rows of obstacles (less = harder)
//   twoBlocked : the share of rows that block two lanes instead of one
//   goldRun    : pieces of gold in the run leading through each row
//   goldEvery  : seconds between pieces of gold in a run (less = denser)
//   weaveEvery : seconds between pickups on the weaving lines of the open stretches
const ZONE_RULES = [
  { rowEvery: 2.3,  twoBlocked: 0.15, goldRun: 4, goldEvery: 0.42, weaveEvery: 0.45 },   // Interactive Library: learning the ropes
  { rowEvery: 1.6,  twoBlocked: 0.40, goldRun: 5, goldEvery: 0.22, weaveEvery: 0.34 },   // Salt and Gold Scale: pickups at their densest
  { rowEvery: 1.15, twoBlocked: 0.65, goldRun: 3, goldEvery: 0.25, weaveEvery: 0.45 },   // Tomb of Askia: fastest, with the least time between rows
];

// A row that the track's own shape would hide is moved to the nearest spot
// where it can be seen. These numbers limit that move: how far the row may go
// and how close it may then come to the row before it (both as shares of the
// zone's rowEvery), and the least time between two rows anywhere, in seconds.
// A row with nowhere to go is left out.
const ROW_NUDGE = 0.75;
const ROW_SQUEEZE = 0.65;
const LEAST_ROW_GAP = 1.05;

// Stretches with no obstacle rows (calm stretches, the lift hill, the drop)
// get a gently weaving line of pickups instead: five gold, then one salt.
const WEAVE_SALT_EVERY = 6;                 // every sixth pickup on a weaving line is salt
const WEAVE_SWING = 2.4;                    // how far the line swings to each side, meters
const WEAVE_PERIOD = 3.4;                   // seconds for one full left-right swing
const OPEN_STRETCH = 3.2;                   // a gap between rows longer than this many seconds counts as such a stretch
const STEEP = 0.3;                          // slopes steeper than this (the lift hill, the drop) get no obstacles and no weaving

// On the scale, one salt weighs as much as this many gold (the weights are set
// in score.js). The layout uses it to put the same weight of each in every
// zone, so a player who collects everything finishes each zone perfectly balanced.
const GOLD_PER_SALT = RULES.weight.salt / RULES.weight.gold;

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const smooth = (t) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };   // eases 0→1

// A tiny random-number generator that always produces the same sequence from
// the same starting number. That is what makes the course identical for
// everyone. (zones.js uses it too, so the scenery is the same for everyone.)
export function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// =============================================================================
// 1. LAY OUT
// =============================================================================
// `sight` (from sight.js) answers "could obstacles here be seen in time?" and
// says where the camera looks away from the track (sight.lookAway).
export function buildCourse(track, sight) {
  // One set of difficulty numbers per zone. If a zone is ever added to the
  // track, stop here with a clear message instead of failing somewhere odd.
  if (ZONE_RULES.length !== track.zoneStart.length) {
    throw new Error(`items.js has difficulty rules for ${ZONE_RULES.length} zones but the track has ${track.zoneStart.length}. They must match.`);
  }

  const random = seededRandom(7);
  const spacing = track.spacing;

  // --- Questions about the track at a given distance ---------------------------
  const sampleAt = (d) => clamp(Math.round(d / spacing), 0, track.count - 1);
  const speedAt = (d) => Math.max(track.speed[sampleAt(d)], 8);      // cruising speed there
  const isCalm = (d) => track.calm[sampleAt(d)] === 1;
  const isSteep = (d) => Math.abs(track.tan[sampleAt(d) * 3 + 1]) > STEEP;
  // Which zone a distance is in. A zone begins exactly at its stripe, the same
  // way the ride itself decides it, so an item just before the stripe belongs
  // to the zone that is ending.
  const zoneAt = (d) => track.zone[clamp(Math.floor(d / spacing), 0, track.count - 1)];
  // Seconds the cart takes to cruise from one distance to another.
  const secondsBetween = (from, to) => {
    let seconds = 0;
    for (let d = from; d < to; d += spacing) seconds += Math.min(spacing, to - d) / speedAt(d);
    return seconds;
  };

  const firstRowAt = track.startDistance + 40;
  const lastRowAt = track.finishDistance - 70;

  // Is this distance on the stretch that is kept clear of gold and salt? That
  // is where the camera looks at the tomb (the player cannot see the track,
  // so nothing may land on the scale), plus a moment after it looks back.
  const lookAway = sight.lookAway;
  const keptClear = (d) => d >= lookAway.begins && d <= lookAway.clearTo;

  // May a row of obstacles stand at this distance?
  function rowAllowed(d) {
    if (d < firstRowAt || d > lastRowAt) return false;
    // Not on a calm stretch, nor for about a second after one ends, nor just before one begins.
    for (let back = 0; back <= speedAt(d) * 0.9; back += spacing) if (isCalm(d - back)) return false;
    if (isCalm(d + 6)) return false;
    // Not on a steep slope, nor while still pulling out of one, nor in the
    // moments before one (the top of the lift hill is for looking, not dodging).
    for (let back = 0; back <= speedAt(d) * 1.0; back += spacing) if (isSteep(d - back)) return false;
    for (let ahead = 0; ahead <= speedAt(d) * 3.0; ahead += spacing) if (isSteep(d + ahead)) return false;
    // Not right before the stripe where the next zone begins.
    if (zoneAt(d + 25) !== zoneAt(d)) return false;
    return true;
  }

  // --- Step A: rows of obstacles -------------------------------------------------
  // Walk down the track placing a row every so often. Each row remembers which
  // lane it leaves open; the next row's open lane is the same lane or the one
  // beside it, never two lanes away. That chain of open lanes is the fair path.
  const rows = [];
  let lane = 1;                              // the fair path starts in the middle lane
  let twoBlockedDue = 0;                     // builds up until it is time for a two-lane row
  for (let d = firstRowAt; d <= lastRowAt;) {
    if (!rowAllowed(d)) { d += spacing; continue; }
    const rule = ZONE_RULES[zoneAt(d)];

    let open = lane;
    const roll = random();
    if (roll < 0.36) open = lane - 1;
    else if (roll < 0.72) open = lane + 1;
    if (open < 0 || open > 2) open = lane + (lane - open);      // off the edge: go the other way instead

    const others = [0, 1, 2].filter((l) => l !== open);
    let blocked;
    twoBlockedDue += rows.length < 3 ? 0 : rule.twoBlocked;      // the very first rows only ever block one lane
    if (twoBlockedDue >= 1) {
      blocked = others;                                          // only one way through
      twoBlockedDue -= 1;
    } else if (open !== lane) {
      blocked = [lane];                                          // block the lane the path just left
    } else {
      blocked = [others[random() < 0.5 ? 0 : 1]];
    }

    // Could these obstacles be seen in time here? If the track's own shape
    // would hide them, move just this row to the nearest spot where they can
    // be seen. The rows after it keep their places.
    const place = spotInView(d, blocked, rule);
    if (place !== null) {
      rows.push({ distance: place, open, blocked, zone: zoneAt(place) });
      lane = open;
    }
    d += rule.rowEvery * (0.88 + 0.24 * random()) * speedAt(d);
  }

  // The nearest distance to `d` (looking a little further on, then a little
  // further back, and so on) where a row with these lanes blocked would be in
  // plain view for its last 2 seconds. null if there is no such place nearby.
  function spotInView(d, blocked, rule) {
    const lanes = blocked.map((blockedLane) => LANES[blockedLane]);
    const lastRow = rows.length ? rows[rows.length - 1].distance : null;
    const fits = (x) => rowAllowed(x) && zoneAt(x) === zoneAt(d) &&
      (lastRow === null || secondsBetween(lastRow, x) >= Math.max(rule.rowEvery * ROW_SQUEEZE, LEAST_ROW_GAP)) &&
      sight.trackLetsSee(x, lanes);
    const farthest = rule.rowEvery * ROW_NUDGE * speedAt(d);
    for (let move = 0; move <= farthest; move += spacing) {
      if (fits(d + move)) return d + move;
      if (move > 0 && fits(d - move)) return d - move;
    }
    return null;
  }

  const items = [];
  // Every item remembers:
  //   kind     'gold', 'salt' or 'hazard'
  //   distance how far along the track it is, and  across  how far to the side
  //   role     why the layout put it there (used only while laying out)
  //   zone     which zone it belongs to
  //   look     a whole number; ItemView uses it to choose between the zone's obstacle shapes
  //   reachAt  how far along the cart's front is at the moment it gets there (Step D)
  //   taken    true once it has been collected or smashed
  //   matrix   where it sits in the 3D world (Step D)
  // (Gold or salt asked for on the stretch that is kept clear is simply left out.)
  const add = (kind, distance, across, role) => {
    if (kind !== 'hazard' && keptClear(distance)) return;
    items.push({
      kind, distance, across, role, zone: zoneAt(distance), look: items.length, reachAt: distance, taken: false, matrix: new THREE.Matrix4(),
    });
  };
  const saltSpots = [];                      // places beside the path where a slab of salt could go (Step C picks which get one)

  for (const row of rows) {
    for (const blockedLane of row.blocked) add('hazard', row.distance, LANES[blockedLane], 'row');
  }

  // --- Step B: gold and salt -------------------------------------------------------
  // Between each pair of rows the fair path is a line that starts in the lane
  // the last row left open and moves over to the lane the next row leaves open.
  const pathAcross = (before, after, d) => {
    const from = before ? LANES[before.open] : 0, to = after ? LANES[after.open] : 0;
    if (!before || !after) return to;
    const along = (d - before.distance) / (after.distance - before.distance);
    return lerp(from, to, smooth((along - 0.25) / 0.35));        // change lanes between 25% and 60% of the way
  };

  const startAt = track.startDistance + 22;                      // let the cart get rolling first
  const endAt = track.finishDistance - 12;

  for (let r = 0; r <= rows.length; r++) {
    const before = rows[r - 1] || null, after = rows[r] || null;
    const from = before ? before.distance : startAt;
    const to = after ? after.distance : endAt;
    const seconds = secondsBetween(from, to);
    const openStretch = !before || !after || seconds > OPEN_STRETCH;
    const rule = ZONE_RULES[(after || before).zone];

    // First, after the last row: a spot for a slab of salt in a lane beside the
    // path. Following the gold alone can miss it; it takes a sideways hop.
    // It prefers a neighboring lane that was open at the last row, where it can
    // be seen from a long way off. If the neighbors were blocked it sits further
    // along instead, where it has come out from behind the obstacle.
    let saltAt = null;
    if (!openStretch) {
      const beside = [before.open - 1, before.open + 1].filter((l) => l >= 0 && l <= 2);
      const clear = beside.filter((l) => !before.blocked.includes(l));
      const choices = clear.length ? clear : beside;
      const saltLane = choices[Math.floor(random() * choices.length)];
      const along = clear.length ? 0.3 : 0.45;                  // how far to the next row, as a fraction
      saltAt = from + Math.max(0.35, along * seconds) * speedAt(from);
      if (!keptClear(saltAt)) saltSpots.push({ distance: saltAt, across: LANES[saltLane], zone: zoneAt(saltAt) });
    }

    // Then a run of gold leading up to, and through, the open lane of the next
    // row. It starts late enough to leave time to get back from the salt spot.
    let runStart = to;
    if (after) {
      const step = rule.goldEvery * speedAt(after.distance);
      const earliest = saltAt === null ? from + 5 : saltAt + 0.25 * speedAt(saltAt);
      for (let k = 0; k < rule.goldRun; k++) {
        const d = after.distance - k * step;
        if (d < earliest) break;
        add('gold', d, pathAcross(before, after, d), k === 0 ? 'gap' : 'run');
        runStart = d;
      }
    }

    if (openStretch) {
      // An open stretch (a calm stretch, the lift hill, the drop…): a weaving
      // line of pickups, five gold then one salt, over and over. On the steep
      // parts it stops weaving and is all gold, so the lift hill and the drop
      // tip the scale toward gold, and the salt after them has to level it again.
      // (Where the camera looks away at the tomb the line has a hole in it:
      // `add` leaves those pieces out. Step C evens the zone out afterwards.)
      const firstD = before ? from + 0.7 * speedAt(from) : from;
      const lastD = after ? runStart - 0.5 * speedAt(runStart) : to;
      const startAcross = before ? LANES[before.open] : 0, endAcross = after ? LANES[after.open] : 0;
      let count = 0;
      for (let d = firstD; d < lastD; d += ZONE_RULES[zoneAt(d)].weaveEvery * speedAt(d), count++) {
        // Swing widest on calm stretches, not at all on steep ones.
        const swing = isSteep(d) ? 0 : (isCalm(d) ? WEAVE_SWING : WEAVE_SWING / 2);
        let across = swing * Math.sin((secondsBetween(firstD, d) / WEAVE_PERIOD) * Math.PI * 2);
        // Join up smoothly with the lanes at each end of the stretch.
        across = lerp(startAcross, across, smooth(secondsBetween(firstD, d) / 1.2));
        across = lerp(endAcross, across, smooth(secondsBetween(d, lastD) / 1.2));
        // Every sixth pickup is salt, except on steep slopes, which are a straight run of gold.
        const isSalt = !isSteep(d) && count % WEAVE_SALT_EVERY === WEAVE_SALT_EVERY - 1;
        add(isSalt ? 'salt' : 'gold', d, across, 'weave');
      }
    }
  }

  // --- Step C: put out the salt, and even out the scale ------------------------------
  // Each zone should hold the same weight of salt as of gold (to within 2), so
  // that a player who collects everything finishes the zone with the scale
  // level. Fill salt spots, picked at random, until the two weights match. If
  // a zone runs out of spots, the gold in some row gaps becomes salt instead.
  // And if the gold is then only a little too heavy (by 3: a whole slab of
  // salt would overdo it), one piece of gold is taken off a weaving line.
  const zoneCount = track.zoneStart.length;
  for (let z = 0; z < zoneCount; z++) {
    const inZone = (kind, role) => items.filter((it) => it.zone === z && it.kind === kind && (!role || it.role === role));
    const extraGold = () => inZone('gold').length - GOLD_PER_SALT * inZone('salt').length;
    const spots = saltSpots.filter((spot) => spot.zone === z);
    while (extraGold() > GOLD_PER_SALT / 2) {
      const gaps = inZone('gold', 'gap');
      if (spots.length) {
        const spot = spots.splice(Math.floor(random() * spots.length), 1)[0];
        add('salt', spot.distance, spot.across, 'side');
      } else if (gaps.length && extraGold() > GOLD_PER_SALT / 2 + 1) {
        gaps[Math.floor(random() * gaps.length)].kind = 'salt';
      } else {
        const spare = inZone('gold', 'weave').length ? inZone('gold', 'weave') : inZone('gold', 'run');
        if (!spare.length) break;
        items.splice(items.indexOf(spare[Math.floor(random() * spare.length)]), 1);
      }
    }
  }

  // --- Step D: finish up ---------------------------------------------------------------
  items.sort((a, b) => a.distance - b.distance);

  // Work out where each item sits in the 3D world, once, now. An obstacle
  // stands on the deck; gold and salt float above it. Each takes on the
  // track's tilt at that spot, so things on a banked curve lean with it.
  const frame = makeFrame();
  const back = new THREE.Vector3(), position = new THREE.Vector3();
  for (const item of items) {
    track.frameAt(item.distance, frame);
    const height = item.kind === 'hazard' ? OBSTACLE.tall / 2 : PICKUP_HEIGHT;
    position.copy(frame.pos).addScaledVector(frame.right, item.across).addScaledVector(frame.up, height);
    back.copy(frame.tangent).negate();
    item.matrix.makeBasis(frame.right, frame.up, back).setPosition(position);

    // The cart reaches an obstacle at its near face, and a pickup at its middle.
    item.reachAt = item.kind === 'hazard' ? item.distance - OBSTACLE.deep / 2 : item.distance;
  }
  // The same items again, in the order the cart reaches them (for sweep, below).
  const inReachOrder = items.slice().sort((a, b) => a.reachAt - b.reachAt);

  // How much gold and salt each zone holds (score.js needs to know how much a
  // zone offers; the end screen shows how much of it was collected).
  const totals = [];
  for (let z = 0; z < zoneCount; z++) {
    const count = (kind) => items.filter((it) => it.zone === z && it.kind === kind).length;
    totals.push({ gold: count('gold'), salt: count('salt') });
  }

  // ===========================================================================
  // 2. NOTICE
  // ===========================================================================
  let cursor = 0;                 // index (in reach order) of the first item the cart has not yet reached

  return {
    items,                        // every item, sorted by distance along the track
    totals,                       // per zone: { gold, salt }, how many of each it holds

    // Put everything back for a new ride.
    reset() {
      for (const item of items) item.taken = false;
      cursor = 0;
    },

    // The FRONT of the cart moved from one distance to another this frame, at
    // sideways position `slide`. Calls touched(item) for each thing it ran into.
    // The items are in the order the cart reaches them, so only the next few
    // are ever looked at.
    sweep(fromDistance, toDistance, slide, touched) {
      if (cursor > 0 && inReachOrder[cursor - 1].reachAt > fromDistance) {
        cursor = 0;                                               // the cart jumped backwards (a debug key): start over
      }
      while (cursor < inReachOrder.length && inReachOrder[cursor].reachAt <= fromDistance) cursor++;
      while (cursor < inReachOrder.length && inReachOrder[cursor].reachAt <= toDistance) {
        const item = inReachOrder[cursor++];
        if (item.taken) continue;
        const reach = item.kind === 'hazard' ? OBSTACLE_REACH : PICKUP_REACH;
        if (Math.abs(item.across - slide) < reach) touched(item);
      }
    },
  };
}

// =============================================================================
// 3. DRAW
// =============================================================================
// ItemView has no colors or obstacle shapes of its own. main.js hands it:
//   colors : { gold, salt, hazard }, taken from content.js
//   shapes : for each zone, a list of obstacle shapes, made by zones.js
export class ItemView {
  constructor(scene, course, colors, shapes) {
    this.course = course;

    // One pool per kind: the shape, its color, how strongly it glows, and how
    // many can show at once. (The Tomb of Askia zone is compact: from its lift
    // hill, 86 pieces of gold are in range at the same time.)
    this.pools = {
      gold: this.makePool(scene, new THREE.OctahedronGeometry(0.62), colors.gold, 0.35, 112),
      salt: this.makePool(scene, new THREE.BoxGeometry(1.25, 0.85, 0.45), colors.salt, 0.25, 32),
      // Obstacles: one pool for each shape of each zone. Their colors are
      // painted on the shapes themselves; the glow is the red warning color.
      hazard: shapes.map((zoneShapes) => zoneShapes.map((shape) => this.makePool(scene, shape, null, 0.15, 32, colors.hazard))),
    };

    this.spin = new THREE.Matrix4();        // scratch space, reused every frame
    this.placed = new THREE.Matrix4();
  }

  // `color` null means the shape carries its own colors, face by face.
  makePool(scene, geometry, color, glow, size, glowColor = color) {
    const material = new THREE.MeshLambertMaterial({
      emissive: new THREE.Color(glowColor).multiplyScalar(glow),   // a little of its own light, so it stays bright in fog
      flatShading: true,
    });
    if (color === null) material.vertexColors = true;
    else material.color.set(color);
    const mesh = new THREE.InstancedMesh(geometry, material, size);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);    // its contents change every frame
    mesh.frustumCulled = false;                              // the pool is spread along the track; always draw it
    mesh.renderOrder = 2;                                    // painted after the scenery, the track and the landmark labels: nothing may cover an item (the full order is listed in zones.js)
    mesh.count = 0;
    scene.add(mesh);
    return { mesh, size };
  }

  // Call every frame: show everything that is still on the track and within
  // `reach` meters of the camera. `time` (seconds) makes the gold and salt spin.
  //
  // "Within reach" is measured in a straight line, not along the track, because
  // the track loops back past itself: a stretch far ahead can be close by.
  update(cameraPosition, reach, time) {
    const items = this.course.items;
    const pools = this.pools;
    pools.gold.mesh.count = 0;
    pools.salt.mesh.count = 0;
    for (const zonePools of pools.hazard) for (const pool of zonePools) pool.mesh.count = 0;
    this.spin.makeRotationY(time * 2.4);

    const reachSquared = reach * reach;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.taken) continue;
      const m = item.matrix.elements;                             // numbers 12, 13 and 14 are its position
      const dx = m[12] - cameraPosition.x, dy = m[13] - cameraPosition.y, dz = m[14] - cameraPosition.z;
      if (dx * dx + dy * dy + dz * dz > reachSquared) continue;   // too far away to see
      if (item.kind === 'hazard') {
        const zonePools = pools.hazard[item.zone];
        const pool = zonePools[item.look % zonePools.length];    // which of the zone's shapes this one wears
        if (pool.mesh.count < pool.size) pool.mesh.setMatrixAt(pool.mesh.count++, item.matrix);
      } else {
        const pool = pools[item.kind];
        if (pool.mesh.count >= pool.size) continue;               // pool full: the ones furthest down the track wait
        this.placed.multiplyMatrices(item.matrix, this.spin);     // spin it about its own upright axis
        pool.mesh.setMatrixAt(pool.mesh.count++, this.placed);
      }
    }
    pools.gold.mesh.instanceMatrix.needsUpdate = true;
    pools.salt.mesh.instanceMatrix.needsUpdate = true;
    for (const zonePools of pools.hazard) for (const pool of zonePools) pool.mesh.instanceMatrix.needsUpdate = true;
  }
}
