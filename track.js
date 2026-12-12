// =============================================================================
// track.js — the coaster track
// =============================================================================
// This file does three jobs:
//
//   1. DESIGN   The "track script" below lists every stretch of the ride in
//               plain numbers: how long, how much it turns, how much it climbs.
//
//   2. MEASURE  buildTrack() turns that script into a smooth spline, then walks
//               the spline and writes down a "sample" every 2 meters: where the
//               track is, which way it points, how much it banks, how fast the
//               cart should go. The game never touches the spline again. It
//               just asks this table "what is the track like at distance X?"
//               which is very cheap to answer 60 times a second.
//
//   3. DRAW     TrackView draws the track in 60-meter chunks. Only the chunks
//               near the player exist. New ones are built as they come within
//               view, and old ones are deleted once they are left behind in
//               the fog ("streaming the world").
//
// Directions used everywhere: +Y is up, the ride starts out heading along -Z,
// and a positive turn is a turn to the RIGHT.
// =============================================================================

import * as THREE from 'three';

// --- Track dimensions, in meters ---------------------------------------------
export const TRACK = {
  width: 12,            // full width of the deck the cart slides across
  railWidth: 0.5,       // the raised curb along each edge
  railHeight: 0.45,
  deckThickness: 0.5,
  sampleSpacing: 2,     // distance between entries in the lookup table
  chunkLength: 60,      // length of one drawn chunk of track
  startDistance: 6,     // where the cart sits before the ride begins
};

// =============================================================================
// 1. DESIGN — the track script
// =============================================================================
// The ride passes through three zones, one per pavilion exhibit, in this order:
// the Interactive Library, the Salt and Gold Scale, the Tomb of Askia. Their
// names, colors and facts are in content.js; this file only shapes the track.
//
// Each piece is one stretch of track:
//   len   : ground distance it covers, in meters
//   turn  : how far it turns over that distance, in degrees (+ right, - left)
//   climb : height change over that distance, in meters (+ up, - down)
//   speed : cruising speed there, in meters per second (1 m/s is about 2.2 mph)
//   calm  : true marks an easy stretch. Fact banners appear here and no hazards
//           are ever placed here. Every zone has two: one as it begins (for
//           its first fact) and one partway through (for its second fact).
//   afterFinish : true marks spare track beyond the finish line, so the cart
//           has room to brake to a stop. The finish line is where it begins.
//
// To reshape the ride, change these numbers. Nothing else needs to change.
// Each zone is tuned to last 35 to 45 seconds; the whole ride is about 2 minutes.
const TRACK_SCRIPT = [

  // ZONE 1 — INTERACTIVE LIBRARY
  // A gentle opener that teaches the controls, then a weave of quick turns.
  [
    { len: 60,  turn: 0,   climb: 0,   speed: 14, calm: true },   // rolling out of the station (first fact)
    { len: 100, turn: 24,  climb: 3,   speed: 17, calm: true },
    { len: 120, turn: -40, climb: -3,  speed: 19 },
    { len: 100, turn: 30,  climb: 4,   speed: 20 },
    { len: 130, turn: -14, climb: 2,   speed: 22, calm: true },   // calm stretch (second fact)
    { len: 56,  turn: 50,  climb: 0,   speed: 23 },               // the weave: quick left-right turns
    { len: 60,  turn: -58, climb: -3,  speed: 23 },
    { len: 60,  turn: 58,  climb: 3,   speed: 24 },
    { len: 56,  turn: -44, climb: 0,   speed: 24 },
    { len: 50,  turn: 8,   climb: 0,   speed: 24 },
  ],

  // ZONE 2 — SALT AND GOLD SCALE
  // Faster and tighter: a dip, a hill, the tightest turn of the ride, then long sweeping curves.
  [
    { len: 150, turn: 10,  climb: 4,   speed: 26, calm: true },   // calm stretch (first fact)
    { len: 80,  turn: -75, climb: 0,   speed: 27 },
    { len: 70,  turn: 30,  climb: -12, speed: 30 },               // the dip
    { len: 70,  turn: 40,  climb: 12,  speed: 27 },               // the hill
    { len: 90,  turn: -90, climb: 0,   speed: 28 },               // tightest turn of the ride
    { len: 80,  turn: 70,  climb: -6,  speed: 29 },
    { len: 180, turn: -14, climb: 2,   speed: 30, calm: true },   // calm stretch (second fact)
    { len: 110, turn: 55,  climb: 0,   speed: 31 },               // long sweeping curves
    { len: 100, turn: -60, climb: -4,  speed: 32 },
    { len: 100, turn: 60,  climb: 4,   speed: 32 },
    { len: 90,  turn: -50, climb: 0,   speed: 33 },
    { len: 70,  turn: 20,  climb: 0,   speed: 33 },
  ],

  // ZONE 3 — TOMB OF ASKIA
  // The big climb, the steepest drop, a circle around the landmark, a sprint, then the brakes.
  [
    { len: 150, turn: 0,   climb: 68,  speed: 16, calm: true },   // the lift hill (first fact)
    { len: 50,  turn: 25,  climb: 2,   speed: 14 },               // over the top
    { len: 50,  turn: 0,   climb: -60, speed: 40 },               // THE drop
    { len: 44,  turn: 0,   climb: -10, speed: 39 },               // pulling out of the drop
    { len: 354, turn: 290, climb: -4,  speed: 34 },               // the circle (landmark in the middle)
    { len: 80,  turn: -20, climb: 0,   speed: 35 },
    { len: 190, turn: 12,  climb: 2,   speed: 36, calm: true },   // calm stretch (second fact)
    { len: 110, turn: -50, climb: -3,  speed: 40 },               // the sprint: top speed
    { len: 110, turn: 50,  climb: 3,   speed: 42 },
    { len: 90,  turn: 0,   climb: 0,   speed: 14, calm: true },   // brake run; the finish line is at its end
    { len: 70,  turn: 0,   climb: 0,   speed: 0,  calm: true, afterFinish: true },  // spare track past the finish
  ],
];

// --- How the script becomes a shape ------------------------------------------
const START_HEIGHT = 10;        // meters above the ground at the station
const WALK_STEP = 2;            // the script is walked in steps of about 2 m
const TURN_EASE = 5;            // curves ease in and out over roughly 5 steps each way
const HILL_EASE = 8;            // hills ease in and out over roughly 8 steps each way
const CONTROL_EVERY = 3;        // drop a spline control point every 3 steps (6 m)

// --- Banking: how far the track tips into its curves -------------------------
const GRAVITY = 9.81;
const BANK_AMOUNT = 0.55;       // 1 would be a "perfect" physical bank; less is gentler
const MAX_BANK = THREE.MathUtils.degToRad(28);

// --- Support pillars ---------------------------------------------------------
const PILLAR_EVERY = 12;        // one pair of pillars every 12 samples (24 m)
const PILLAR_OFFSET = 3.4;      // how far each pillar stands from the centerline
const PILLAR_HALF_SIZE = 0.6;

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;

// Blur a list of numbers so sudden jumps become gentle ramps.
// (Each value becomes the average of its neighbors; done twice for extra smoothness.)
function smoothValues(values, reach) {
  let source = values;
  for (let pass = 0; pass < 2; pass++) {
    const result = new Float32Array(source.length);
    for (let i = 0; i < source.length; i++) {
      let sum = 0, used = 0;
      for (let j = Math.max(0, i - reach); j <= Math.min(source.length - 1, i + reach); j++) {
        sum += source[j];
        used++;
      }
      result[i] = sum / used;
    }
    source = result;
  }
  return source;
}

// =============================================================================
// 2. MEASURE — script → spline → lookup table
// =============================================================================
export function buildTrack() {
  const spacing = TRACK.sampleSpacing;

  // One flat list of pieces, each remembering which zone it belongs to.
  const pieces = [];
  TRACK_SCRIPT.forEach((zonePieces, zoneIndex) => {
    for (const piece of zonePieces) pieces.push({ ...piece, zone: zoneIndex });
  });

  // --- Step A: chop the script into small steps -------------------------------
  // For every 2-meter step, note how much the track turns and how much it rises.
  const stepTurn = [], stepRise = [], stepLength = [], stepPiece = [];
  pieces.forEach((piece, pieceIndex) => {
    const steps = Math.max(1, Math.round(piece.len / WALK_STEP));
    for (let s = 0; s < steps; s++) {
      stepTurn.push(THREE.MathUtils.degToRad(piece.turn) / steps);
      stepRise.push(piece.climb / steps);
      stepLength.push(piece.len / steps);
      stepPiece.push(pieceIndex);
    }
  });

  // Blur the turning and the rising. Without this a straight would snap
  // instantly into a full-strength curve. With it, every curve and hill eases
  // in and out, the way real coaster track is shaped.
  const easedTurn = smoothValues(stepTurn, TURN_EASE);
  const easedRise = smoothValues(stepRise, HILL_EASE);

  // --- Step B: walk those steps like a turtle, dropping control points --------
  // Imagine walking the track with a compass: step forward, turn a little,
  // step again... and every 6 meters, plant a marker (a "control point").
  const controlPoints = [new THREE.Vector3(0, START_HEIGHT, 0)];
  const stepsAtPoint = [0];           // how many steps had been walked at each marker
  let x = 0, y = START_HEIGHT, z = 0;
  let heading = 0;                    // compass direction in radians; 0 = along -Z
  for (let i = 0; i < easedTurn.length; i++) {
    const direction = heading + easedTurn[i] / 2;
    x += Math.sin(direction) * stepLength[i];
    z -= Math.cos(direction) * stepLength[i];
    y += easedRise[i];
    heading += easedTurn[i];
    if ((i + 1) % CONTROL_EVERY === 0 || i === easedTurn.length - 1) {
      controlPoints.push(new THREE.Vector3(x, y, z));
      stepsAtPoint.push(i + 1);
    }
  }

  // --- Step C: thread a smooth spline through the markers ---------------------
  // A Catmull-Rom spline is a curve that passes through every control point
  // and bends smoothly between them. "centripetal" is the variety that never
  // overshoots or forms little loops.
  const spline = new THREE.CatmullRomCurve3(controlPoints, false, 'centripetal');

  // Trace the spline finely and measure the distance travelled along it.
  const lastPoint = controlPoints.length - 1;
  const FINE = 8;                     // fine steps between each pair of markers
  const finePoints = [], fineSteps = [], fineDistance = [];
  let travelled = 0;
  for (let i = 0; i <= lastPoint * FINE; i++) {
    const marker = Math.min(Math.floor(i / FINE), lastPoint - 1);
    const within = i / FINE - marker;
    const point = spline.getPoint(i / (lastPoint * FINE));
    if (i > 0) travelled += point.distanceTo(finePoints[i - 1]);
    finePoints.push(point);
    fineSteps.push(lerp(stepsAtPoint[marker], stepsAtPoint[marker + 1], within));
    fineDistance.push(travelled);
  }

  // --- Step D: write down one sample every 2 meters ---------------------------
  const count = Math.floor(travelled / spacing) + 1;
  const length = (count - 1) * spacing;

  // Typed arrays hold plain numbers packed together: fast, and no garbage for
  // the browser to clean up mid-ride. Vectors are stored as x,y,z triples.
  const pos = new Float32Array(count * 3);       // center of the deck
  const tan = new Float32Array(count * 3);       // direction of travel
  const right = new Float32Array(count * 3);     // across the deck, to the rider's right
  const up = new Float32Array(count * 3);        // straight out of the deck surface
  const zone = new Uint8Array(count);            // which zone (0 = the first zone)
  const calm = new Uint8Array(count);            // 1 = calm stretch
  const cruise = new Float32Array(count);        // speed straight from the script
  let finishDistance = length;

  const scratch = new THREE.Vector3();
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    const wanted = i * spacing;
    while (cursor < fineDistance.length - 2 && fineDistance[cursor + 1] < wanted) cursor++;
    const span = fineDistance[cursor + 1] - fineDistance[cursor];
    const t = span > 0 ? (wanted - fineDistance[cursor]) / span : 0;
    scratch.lerpVectors(finePoints[cursor], finePoints[cursor + 1], t);
    pos[i * 3] = scratch.x;
    pos[i * 3 + 1] = scratch.y;
    pos[i * 3 + 2] = scratch.z;

    // Which script piece does this sample sit on?
    const stepsWalked = lerp(fineSteps[cursor], fineSteps[cursor + 1], t);
    const piece = pieces[stepPiece[clamp(Math.ceil(stepsWalked - 1e-6) - 1, 0, stepPiece.length - 1)]];
    zone[i] = piece.zone;
    calm[i] = piece.calm ? 1 : 0;
    cruise[i] = piece.speed;
    if (piece.afterFinish && finishDistance === length) finishDistance = wanted;
  }

  // Direction of travel: point from the sample behind to the sample ahead.
  for (let i = 0; i < count; i++) {
    const a = Math.max(i - 1, 0) * 3, b = Math.min(i + 1, count - 1) * 3;
    scratch.set(pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]).normalize();
    tan[i * 3] = scratch.x;
    tan[i * 3 + 1] = scratch.y;
    tan[i * 3 + 2] = scratch.z;
  }

  // Speed: blur the script's speeds so the cart eases between them.
  const speed = smoothValues(cruise, 10);

  // --- Step E: banking --------------------------------------------------------
  // A real coaster tips into its curves. The faster and tighter the curve, the
  // more it tips. First work out how sharply the track is turning at each
  // sample, then turn that into a bank angle, then blur it so the track rolls
  // into and out of each curve gradually.
  const headingAt = (i) => Math.atan2(tan[i * 3], -tan[i * 3 + 2]);
  const rawBank = new Float32Array(count);
  for (let i = 1; i < count - 1; i++) {
    let change = headingAt(i + 1) - headingAt(i - 1);
    if (change > Math.PI) change -= Math.PI * 2;        // handle the wrap from +180° to -180°
    if (change < -Math.PI) change += Math.PI * 2;
    const curvature = change / (2 * spacing);           // + when turning right
    const perfectBank = Math.atan(speed[i] * speed[i] * curvature / GRAVITY);
    rawBank[i] = clamp(perfectBank * BANK_AMOUNT, -MAX_BANK, MAX_BANK);
  }
  const bank = smoothValues(rawBank, 7);                // positive = right side tipped down

  // --- Step F: the "frame" at each sample --------------------------------------
  // right and up describe how the deck is oriented, including the bank.
  const tangentV = new THREE.Vector3(), levelRight = new THREE.Vector3(), levelUp = new THREE.Vector3();
  const WORLD_UP = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < count; i++) {
    tangentV.set(tan[i * 3], tan[i * 3 + 1], tan[i * 3 + 2]);
    levelRight.crossVectors(tangentV, WORLD_UP).normalize();     // across the track, level
    levelUp.crossVectors(levelRight, tangentV);                  // up, before banking
    const c = Math.cos(bank[i]), s = Math.sin(bank[i]);
    // Roll both around the direction of travel by the bank angle.
    right[i * 3] = levelRight.x * c - levelUp.x * s;
    right[i * 3 + 1] = levelRight.y * c - levelUp.y * s;
    right[i * 3 + 2] = levelRight.z * c - levelUp.z * s;
    up[i * 3] = levelUp.x * c + levelRight.x * s;
    up[i * 3 + 1] = levelUp.y * c + levelRight.y * s;
    up[i * 3 + 2] = levelUp.z * c + levelRight.z * s;
  }

  // --- Step G: where each zone begins -----------------------------------------
  const zoneStart = [];
  for (let i = 0; i < count; i++) {
    if (zoneStart.length <= zone[i]) zoneStart.push(i * spacing);
  }

  // --- Step H: decide where support pillars may stand -------------------------
  // Where the track crosses over itself (the circle in the last zone), a pillar
  // from the upper track would land right on the lower track. Skip those.
  const pillar = new Uint8Array(count);
  const blockRadius = TRACK.width / 2 + PILLAR_OFFSET + 2;
  for (let i = PILLAR_EVERY; i < count - 1; i += PILLAR_EVERY) {
    if (pos[i * 3 + 1] < 4) continue;                   // too close to the ground to need one
    let blocked = false;
    for (let j = 0; j < count && !blocked; j++) {
      if (Math.abs(j - i) < 15) continue;               // ignore the track right next to the pillar
      if (pos[j * 3 + 1] > pos[i * 3 + 1] - 2) continue;   // only track that passes BELOW matters
      const dx = pos[j * 3] - pos[i * 3], dz = pos[j * 3 + 2] - pos[i * 3 + 2];
      if (dx * dx + dz * dz < blockRadius * blockRadius) blocked = true;
    }
    if (!blocked) pillar[i] = 1;
  }

  // --- The finished track ------------------------------------------------------
  return {
    length,                              // total length of the lookup table, meters
    count,                               // number of samples
    spacing,
    startDistance: TRACK.startDistance,
    finishDistance,                      // the ride ends when the cart reaches this
    zoneStart,                           // distance at which each zone begins
    pos, tan, right, up, bank, speed, zone, calm, pillar,

    // "What is the track like at this distance?" Fills `out` (see makeFrame)
    // by blending the two nearest samples. Called every frame, so it creates
    // no new objects.
    frameAt(distance, out) {
      const f = clamp(distance, 0, length) / spacing;
      const i = Math.min(Math.floor(f), count - 2);
      const t = f - i;
      const a = i * 3, b = a + 3;
      out.pos.set(lerp(pos[a], pos[b], t), lerp(pos[a + 1], pos[b + 1], t), lerp(pos[a + 2], pos[b + 2], t));
      out.tangent.set(lerp(tan[a], tan[b], t), lerp(tan[a + 1], tan[b + 1], t), lerp(tan[a + 2], tan[b + 2], t)).normalize();
      out.right.set(lerp(right[a], right[b], t), lerp(right[a + 1], right[b + 1], t), lerp(right[a + 2], right[b + 2], t)).normalize();
      out.up.set(lerp(up[a], up[b], t), lerp(up[a + 1], up[b + 1], t), lerp(up[a + 2], up[b + 2], t)).normalize();
      out.bank = lerp(bank[i], bank[i + 1], t);
      out.speed = lerp(speed[i], speed[i + 1], t);
      out.zone = zone[i];
      out.calm = calm[i] === 1;
      return out;
    },
  };
}

// An empty "frame" for frameAt() to fill in.
export function makeFrame() {
  return {
    pos: new THREE.Vector3(),      // center of the deck
    tangent: new THREE.Vector3(),  // direction of travel
    right: new THREE.Vector3(),    // across the deck (banked)
    up: new THREE.Vector3(),       // out of the deck surface (banked)
    bank: 0,                       // bank angle in radians, + = right side down
    speed: 0,                      // cruising speed here
    zone: 0,
    calm: false,
  };
}

// How the cart's speed chases the track's cruising speed. It closes the gap
// smoothly, gains speed fastest on dives and loses it fastest on climbs, the
// way a real coaster does. `slope` is the up/down part of the travel direction
// (+ climbing, - diving).
export function followSpeed(currentSpeed, cruisingSpeed, slope, dt) {
  const fastestGain = 5 + 9 * Math.max(0, -slope);      // m/s gained per second: 5 on the flat, up to 14 in a dive
  const fastestLoss = 9 + 6 * Math.max(0, slope);       // m/s lost per second:   9 on the flat, up to 15 on a climb
  const wanted = (cruisingSpeed - currentSpeed) / 0.8;  // aim to close the gap in about 0.8 seconds
  return currentSpeed + clamp(wanted, -fastestLoss, fastestGain) * dt;
}

// =============================================================================
// 3. DRAW — shared helpers, then the track itself
// =============================================================================

// MeshBuilder collects flat colored faces and turns them into one mesh.
// Building everything in a chunk as ONE mesh means ONE draw call, which is
// what keeps old phones fast.
export class MeshBuilder {
  constructor() {
    this.positions = [];
    this.colors = [];
  }

  // Add a flat four-cornered face. List the corners counter-clockwise as seen
  // from the side that should be visible.
  quad(a, b, c, d, color) {
    this.positions.push(
      a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z,     // first triangle
      a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z,     // second triangle
    );
    for (let i = 0; i < 6; i++) this.colors.push(color.r, color.g, color.b);
  }

  // Finish: hand back geometry Three.js can draw. Every triangle has its own
  // corners, so each face gets one flat shade: the low-poly look.
  build() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

// ChunkStreamer keeps only the nearby part of the world alive.
// The world is cut into chunks. Give the streamer each chunk's center point,
// a build function and a dispose function. Each frame, tell it where the
// player is. It builds any chunk that has come within reach and disposes of
// any chunk that has fallen out of reach.
//
// "Within reach" is measured in a straight line, not along the track. That
// matters where the track loops back past itself (the circle in the last
// zone): the big drop you just rode is still standing there when you pass
// beneath it. (Stage C's scenery will use this same class.)
export class ChunkStreamer {
  constructor({ centers, build, dispose }) {
    this.centers = centers;         // x,y,z of each chunk's middle, packed one after another
    this.chunkCount = centers.length / 3;
    this.build = build;
    this.dispose = dispose;
    this.alive = new Map();         // chunk number → the thing build() returned
  }

  update(position, reach) {
    const buildWithin = reach * reach;
    const disposeBeyond = (reach + 20) * (reach + 20);    // a little slack, so a chunk on the edge doesn't flicker
    for (let index = 0; index < this.chunkCount; index++) {
      const dx = this.centers[index * 3] - position.x;
      const dy = this.centers[index * 3 + 1] - position.y;
      const dz = this.centers[index * 3 + 2] - position.z;
      const distanceSquared = dx * dx + dy * dy + dz * dz;
      const chunk = this.alive.get(index);
      if (chunk === undefined && distanceSquared < buildWithin) {
        this.alive.set(index, this.build(index));
      } else if (chunk !== undefined && distanceSquared > disposeBeyond) {
        this.dispose(chunk);
        this.alive.delete(index);
      }
    }
  }
}

const WHITE = new THREE.Color('#ffffff');   // only used to lighten other colors

// TrackView draws the track near the player.
//
// It has no colors of its own. main.js hands it `colors`, taken from content.js:
//   rails     : one color per zone, in ride order
//   deck      : two shades; the deck's planks alternate between them
//   underside : the bottom of the deck
//   pillar    : the support pillars
//   line      : the stripe where a zone begins, and the finish line
export class TrackView {
  constructor(scene, track, colors) {
    this.scene = scene;
    this.track = track;
    this.stepsPerChunk = Math.round(TRACK.chunkLength / track.spacing);

    // Each zone's rails: the theme color on the sides, a lighter tint on top.
    this.railSide = colors.rails.map((hex) => new THREE.Color(hex));
    this.railTop = colors.rails.map((hex) => new THREE.Color(hex).lerp(WHITE, 0.3));
    this.deck = colors.deck.map((hex) => new THREE.Color(hex));
    this.underside = new THREE.Color(colors.underside);
    this.pillarColor = new THREE.Color(colors.pillar);
    this.lineColor = new THREE.Color(colors.line);

    // Samples that get a bright stripe across the deck.
    this.stripeAt = new Set(track.zoneStart.slice(1).map((d) => Math.round(d / track.spacing)));
    this.stripeAt.add(Math.round(track.finishDistance / track.spacing));

    // One shared material: flat colors stored on the faces, lit by the scene lights.
    this.material = new THREE.MeshLambertMaterial({ vertexColors: true });

    // The middle of each chunk, so the streamer can tell which chunks are nearby.
    const chunkCount = Math.ceil((track.count - 1) / this.stepsPerChunk);
    const centers = new Float32Array(chunkCount * 3);
    for (let chunk = 0; chunk < chunkCount; chunk++) {
      const middle = Math.min(chunk * this.stepsPerChunk + Math.floor(this.stepsPerChunk / 2), track.count - 1);
      centers[chunk * 3] = track.pos[middle * 3];
      centers[chunk * 3 + 1] = track.pos[middle * 3 + 1];
      centers[chunk * 3 + 2] = track.pos[middle * 3 + 2];
    }

    this.streamer = new ChunkStreamer({
      centers,
      build: (index) => this.buildChunk(index),
      dispose: (mesh) => {
        this.scene.remove(mesh);
        mesh.geometry.dispose();        // frees the chunk's memory on the graphics card
      },
    });
  }

  // Call every frame with the camera's position: keep alive every chunk of
  // track within `viewDistance` (plus half a chunk, so a chunk is fully built
  // before any part of it comes out of the fog).
  update(position, viewDistance) {
    this.streamer.update(position, viewDistance + TRACK.chunkLength / 2);
  }

  // The outline of the track at one sample: eight corner points, going
  // clockwise as the rider sees it (up the left side, across the top, down the
  // right side). Joining one outline to the next makes the track's surfaces.
  //
  //      B──C                    F──G        B-C, F-G : rail tops
  //      │  │                    │  │        C-D, E-F : rail inner walls
  //      │  D────────────────────E  │        D-E      : the deck
  //      A──────────────────────────H        A-B, G-H : outer walls,  H-A : underside
  outline(i) {
    const { pos, right, up } = this.track;
    const a = i * 3;
    const half = TRACK.width / 2, inner = half - TRACK.railWidth;
    const point = (across, above) => new THREE.Vector3(
      pos[a] + right[a] * across + up[a] * above,
      pos[a + 1] + right[a + 1] * across + up[a + 1] * above,
      pos[a + 2] + right[a + 2] * across + up[a + 2] * above,
    );
    return [
      point(-half, -TRACK.deckThickness),    // A
      point(-half, TRACK.railHeight),        // B
      point(-inner, TRACK.railHeight),       // C
      point(-inner, 0),                      // D
      point(inner, 0),                       // E
      point(inner, TRACK.railHeight),        // F
      point(half, TRACK.railHeight),         // G
      point(half, -TRACK.deckThickness),     // H
    ];
  }

  buildChunk(chunkIndex) {
    const track = this.track;
    const first = chunkIndex * this.stepsPerChunk;
    const last = Math.min(first + this.stepsPerChunk, track.count - 1);
    const builder = new MeshBuilder();

    // --- deck, rails, underside: join each outline to the next ---------------
    let near = this.outline(first);
    for (let i = first; i < last; i++) {
      const far = this.outline(i + 1);
      const z = track.zone[i];
      // Deck planks alternate between two shades so you can feel the speed.
      const deck = this.stripeAt.has(i) ? this.lineColor : this.deck[i % 2];
      const faceColors = [
        this.railSide[z], this.railTop[z], this.railSide[z],   // left rail:  outer wall, top, inner wall
        deck,
        this.railSide[z], this.railTop[z], this.railSide[z],   // right rail: inner wall, top, outer wall
        this.underside,
      ];
      for (let k = 0; k < 8; k++) {
        const next = (k + 1) % 8;
        builder.quad(near[k], near[next], far[next], far[k], faceColors[k]);
      }
      near = far;
    }

    // --- support pillars -------------------------------------------------------
    for (let i = first; i < last; i++) {
      if (track.pillar[i]) this.addPillars(builder, i);
    }

    const mesh = new THREE.Mesh(builder.build(), this.material);
    mesh.matrixAutoUpdate = false;      // it never moves, so skip the per-frame math
    this.scene.add(mesh);
    return mesh;
  }

  // Two square pillars, one each side of the centerline, from the deck to the ground.
  addPillars(builder, i) {
    const { pos, tan, right, up } = this.track;
    const a = i * 3;
    // Level "forward" and "sideways" directions, so pillars stand straight.
    const forward = new THREE.Vector3(tan[a], 0, tan[a + 2]).normalize();
    const sideways = new THREE.Vector3(-forward.z, 0, forward.x);
    for (const side of [-1, 1]) {
      const across = side * PILLAR_OFFSET, above = -TRACK.deckThickness;
      const cx = pos[a] + right[a] * across + up[a] * above;
      const cz = pos[a + 2] + right[a + 2] * across + up[a + 2] * above;
      const top = pos[a + 1] + right[a + 1] * across + up[a + 1] * above + 0.25;   // tuck into the deck slab
      const corner = (s, f, y) => new THREE.Vector3(
        cx + sideways.x * s * PILLAR_HALF_SIZE + forward.x * f * PILLAR_HALF_SIZE,
        y,
        cz + sideways.z * s * PILLAR_HALF_SIZE + forward.z * f * PILLAR_HALF_SIZE,
      );
      // Corners counter-clockwise as seen from above.
      const ring = [[1, -1], [1, 1], [-1, 1], [-1, -1]];
      for (let k = 0; k < 4; k++) {
        const [s0, f0] = ring[k], [s1, f1] = ring[(k + 1) % 4];
        builder.quad(corner(s0, f0, 0), corner(s1, f1, 0), corner(s1, f1, top), corner(s0, f0, top), this.pillarColor);
      }
    }
  }
}
