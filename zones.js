// =============================================================================
// zones.js — what makes each zone look like its exhibit
// File version: 5   (Do not change this line. index.html reads it, to tell you
//                    if an older copy of this file has been left on the site.)
// =============================================================================
// Everything here is built in code out of simple blocks: there are no picture
// or model files. This file does four jobs:
//
//   1. SHAPES    Each kind of scenery (a shelf, a market awning, a camel…) is
//                made once, out of a few dozen colored blocks. So are the
//                themed obstacles: the same size as each other, and mostly red.
//
//   2. LAYOUT    Decide where every copy of every shape stands: shelves inside
//                mud-brick walls for the Interactive Library; salt, gold, a
//                market, camel caravans and the river for the Salt and Gold
//                Scale; a mud-brick town and the tomb for the Tomb of Askia.
//                Each zone also gets one giant landmark with a floating label.
//                The layout is worked out once, when the game starts, and is
//                the same for every player.
//
//   3. DRAW      Each kind is one "instanced" mesh: one shape drawn many times
//                in a single go, so a whole street of market awnings costs the
//                phone one draw call. Only the copies near the player exist;
//                the same chunk streaming that builds the track decides which.
//                The three landmarks are the exception: they are drawn from
//                further off, so the rider sees them coming through the haze.
//
//   4. STAY OUT OF THE WAY   Scenery must never hide what the rider needs to
//                see. Before anything tall is placed, this file works out every
//                line of sight from the cart to the track up to 3 seconds
//                ahead, and keeps tall things out of all of them. That mostly
//                matters on the inside of curves. sight.js then checks the
//                finished result (see blocks(), at the bottom). Labels are
//                painted before the gold, salt and obstacles, so they cannot
//                cover those either.
//
// It also tells main.js what the camera must fit into the picture when it
// looks at the tomb from the top of the lift hill: the tomb's outline, and the
// point its label floats from (see "The look at the tomb" in main.js).
//
// It has no colors or words of its own: main.js hands it the colors and the
// landmark names from content.js.
// =============================================================================

import * as THREE from 'three';
import { TRACK, MeshBuilder, ChunkStreamer, makeFrame } from './track.js';
import { seededRandom } from './items.js';

// --- Keeping the view clear ---------------------------------------------------
const GUARD_SECONDS = [1, 1.5, 2, 2.5, 3];  // lines of sight are drawn to the track this many seconds ahead…
const GUARD_EVERY = 3;                      // …from every 3rd sample of the ride (every 6 m)
const CLEAR_MARGIN = 2.5;                   // tall scenery stays this far to the side of every such line, meters
const FLOOR_MARGIN = 1.5;                   // low scenery stays this far beneath them, meters

// --- Being worth looking at -----------------------------------------------------
const SHOW_AT_LEAST = 3;                    // scenery must stick up this far into the rider's view to be worth placing, meters
const SHARP_BEND = 80;                      // a bend tighter than this radius (meters) counts as a sharp one
const SALT_GLARE = 1.35;                    // big pieces of salt are painted this much brighter than white (see glare)

// --- Drawing ----------------------------------------------------------------------
const SIDE_REACH = 90;                      // scenery can stand this far from the track, so stream a little wider than the track does
const LANDMARK_REACH = 1.75;                // landmarks show through the haze from this many times further off than anything else
const LABEL_SIZE = 0.4;                     // a landmark's label looks about this wide, as a share of its distance away…
const LABEL_LIMITS = [26, 90];              // …but is never smaller or larger than this, in meters
const LABEL_LETS_GO = { sideways: 1.3, up: 2.2 };       // a label stays on screen until its landmark is this far out of the picture (1 = at the edge)
const LABEL_CEILING = 0.6;                  // a label stays below this height in the picture (1 = the top edge); the HUD has the rest

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;

// =============================================================================
// 1. SHAPES — a small kit for building things out of blocks
// =============================================================================
class Shape {
  constructor() {
    this.builder = new MeshBuilder();
    this.solids = [];                       // plain boxes that stand in for the shape when sight lines are tested
    this.frame = new THREE.Matrix4();       // where the group now being built sits (see group)
  }

  // Build several blocks as one group that can be moved and turned together.
  // `turns` may hold: turn (about the upright axis), tilt (forward or back),
  // lean (sideways). All in radians.
  group(x, y, z, turns, build) {
    const outer = this.frame.clone();
    const place = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(turns.tilt || 0, turns.turn || 0, turns.lean || 0, 'YXZ'));
    place.setPosition(x, y, z);
    this.frame.multiply(place);
    build();
    this.frame.copy(outer);
  }

  // Add one block: a box, or a box that narrows toward its top.
  //   color   : a THREE.Color
  //   x, y, z : the middle of its BASE (so y is the height of its underside)
  //   w, h, d : width (along x), height, depth (along z)
  //   options : top  [w, d]  the size of its top face, if different from its base
  //             turn, tilt, lean  as for group
  //             skip  the faces to leave out because nobody ever sees them:
  //                   any of  top bottom front back left right
  //                   (front is the +z side, right is the +x side)
  block(color, x, y, z, w, h, d, options = {}) {
    const [topW, topD] = options.top || [w, d];
    const skip = options.skip || '';
    const place = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(options.tilt || 0, options.turn || 0, options.lean || 0, 'YXZ'));
    place.setPosition(x, y, z);
    place.premultiply(this.frame);

    // Its eight corners: four around the base, then four around the top.
    const corners = [];
    for (const [cornerW, cornerD, height] of [[w, d, 0], [topW, topD, h]]) {
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        corners.push(new THREE.Vector3(sx * cornerW / 2, height, sz * cornerD / 2).applyMatrix4(place));
      }
    }
    const middle = new THREE.Vector3(0, h / 2, 0).applyMatrix4(place);
    const faces = {
      bottom: [0, 1, 2, 3], top: [4, 5, 6, 7],
      back: [0, 1, 5, 4], right: [1, 2, 6, 5], front: [2, 3, 7, 6], left: [3, 0, 4, 7],
    };
    for (const name of Object.keys(faces)) {
      if (skip.includes(name)) continue;
      const [a, b, c, d2] = faces[name];
      this.face(corners[a], corners[b], corners[c], corners[d2], middle, color);
    }
  }

  // One flat four-cornered face, turned so that it looks away from `inside`.
  face(a, b, c, d, inside, color) {
    const edge1 = new THREE.Vector3(), edge2 = new THREE.Vector3();
    const normal = edge1.subVectors(b, a).cross(edge2.subVectors(c, a));
    if (normal.lengthSq() < 1e-9) normal.subVectors(c, a).cross(edge2.subVectors(d, a));   // a and b are the same point: a triangle
    if (normal.lengthSq() < 1e-9) return;                                                  // no area at all (the tip of a point)
    const outward = new THREE.Vector3().add(a).add(b).add(c).add(d).multiplyScalar(0.25).sub(inside);
    if (normal.dot(outward) >= 0) this.builder.quad(a, b, c, d, color);
    else this.builder.quad(d, c, b, a, color);
  }

  // Add a flat, many-sided floor lying at height y, centered on the shape's middle.
  floor(color, y, radius, sides) {
    const rim = [];
    for (let k = 0; k < sides; k++) {
      const angle = k / sides * Math.PI * 2;
      rim.push(new THREE.Vector3(Math.sin(angle) * radius, y, Math.cos(angle) * radius).applyMatrix4(this.frame));
    }
    const middle = new THREE.Vector3(0, y, 0).applyMatrix4(this.frame);
    const below = new THREE.Vector3(0, y - 1, 0).applyMatrix4(this.frame);
    for (let k = 0; k < sides; k += 2) {                  // each four-cornered piece covers two of its sides
      this.face(middle, rim[k], rim[k + 1], rim[(k + 2) % sides], below, color);
    }
  }

  // Say which box-shaped space the shape fills, for sight-line tests. A shape
  // made of many blocks is described by one or a few boxes drawn around it.
  solid(minX, maxX, minY, maxY, minZ, maxZ) {
    this.solids.push([minX, maxX, minY, maxY, minZ, maxZ]);
  }
}

// --- The Interactive Library ---------------------------------------------------

// A towering shelf: rows of books standing upright, and racks of rolled scrolls
// seen end-on. Its front (+z) looks toward the track.
function shelfShape(c) {
  const s = new Shape();
  const W = 12, H = 36, D = 3;
  s.block(c.shelfBack, 0, 0, -D / 2 + 0.25, W, H, 0.5, { skip: 'bottom' });                  // back panel
  for (const side of [-1, 1]) s.block(c.shelfWood, side * (W / 2 - 0.4), 0, 0, 0.8, H, D, { skip: 'bottom' });   // uprights
  s.block(c.shelfWood, 0, H, 0, W + 1.2, 1, D + 1);                                            // cornice
  s.block(c.shelfWood, 0, 0, 0.1, W - 1.6, 2.6, D - 0.4, { skip: 'bottom back left right' });  // plinth
  const rows = 6, rowHeight = (H - 3) / rows;
  const widths = [2.2, 1.6, 2.6, 1.4, 2.4];                                                    // five blocks of books fill a row
  const heights = [0.92, 0.7, 0.84, 0.6, 0.78];                                                // …each a different height
  for (let row = 0; row < rows; row++) {
    const y = 3 + row * rowHeight;
    s.block(c.shelfWood, 0, y - 0.4, 0.1, W - 1.6, 0.4, D - 0.4, { skip: 'bottom back left right' });   // the board they stand on
    if (row % 2 === 0) {
      let x = -(W - 1.8) / 2;
      for (let k = 0; k < widths.length; k++) {
        const tall = (rowHeight - 0.9) * heights[(k + row) % heights.length];
        s.block(c.books[(k + row * 2) % c.books.length], x + widths[k] / 2, y, 0.45, widths[k] - 0.12, tall, 1.6, { skip: 'bottom back' });
        x += widths[k];
      }
    } else {
      // Scrolls lie in two layers of five; from the track their round ends show.
      for (let layer = 0; layer < 2; layer++) {
        for (let k = 0; k < 5; k++) {
          s.block(c.paper, -4.1 + k * 2.05, y + 0.25 + layer * 2.1, 1.0, 1.25, 1.25, 0.3, { lean: Math.PI / 4, skip: 'top bottom back left right' });
        }
      }
    }
  }
  s.solid(-W / 2 - 0.6, W / 2 + 0.6, 0, H + 1, -D / 2 - 0.5, D / 2 + 0.5);
  return s;
}

// A stretch of mud-brick wall with wooden beams sticking out of it.
function wallShape(c) {
  const s = new Shape();
  const L = 26, H = 44, T = 3;
  s.block(c.mudBrick, 0, 0, 0, L, H, T, { skip: 'bottom back' });
  for (const x of [-L / 4, L / 4]) {                                                           // two upright ribs, each with a pointed cap
    s.block(c.mudBrickShade, x, 0, T / 2 + 0.6, 2.6, H + 1.5, 1.2, { skip: 'bottom back' });
    s.block(c.mudBrickShade, x, H + 1.5, T / 2 + 0.6, 2.6, 3, 1.2, { top: [0.6, 0.4], skip: 'bottom' });
  }
  for (const x of [-L / 2 + 2, 0, L / 2 - 2]) {                                                // the stepped top
    s.block(c.mudBrick, x, H, 0, 3, 2.4, T, { top: [1.2, T * 0.6], skip: 'bottom' });
  }
  for (const y of [14, 24, 34]) {                                                              // three rows of beams
    for (let k = 0; k < 6; k++) {
      const x = -L / 2 + 2.2 + k * (L - 4.4) / 5;
      if (Math.abs(Math.abs(x) - L / 4) < 1.7) continue;                                       // not through a rib
      s.block(c.beam, x, y, T / 2 + 1.3, 0.6, 0.6, 2.6, { skip: 'back' });
    }
  }
  s.solid(-L / 2, L / 2, 0, H + 4.5, -T / 2, T / 2 + 2.6);
  return s;
}

// A gateway: two mud-brick towers joined across the top, with the track
// running through the gap between them. Its front (+z) faces the oncoming cart.
function gateShape(c) {
  const s = new Shape();
  const GAP = 15, TOWER = 12, H = 52;                                                          // the opening is 30 m wide; the deck is 12
  for (const side of [-1, 1]) {
    const x = side * (GAP + TOWER / 2);
    s.block(c.mudBrick, x, 0, 0, TOWER, H, TOWER, { top: [9.5, 9.5], skip: 'bottom' });
    s.block(c.mudBrickShade, x, H, 0, 9.5, 5, 9.5, { top: [2, 2], skip: 'bottom' });
    for (const y of [16, 26, 36, 46]) {                                                        // beams on the faces toward and away from the rider
      const halfDepth = lerp(TOWER / 2, 4.75, y / H);                                          // the tower narrows as it rises
      for (const across of [-2.8, 0, 2.8]) {
        s.block(c.beam, x + across, y, halfDepth + 1.0, 0.7, 0.7, 2.4, { skip: 'back' });
        s.block(c.beam, x + across, y, -halfDepth - 1.0, 0.7, 0.7, 2.4, { skip: 'front' });
      }
    }
    s.solid(x - TOWER / 2, x + TOWER / 2, 0, H + 5, -TOWER / 2 - 2.2, TOWER / 2 + 2.2);
  }
  s.block(c.mudBrick, 0, 40, 0, GAP * 2 + 3, 7, 6);                                            // the span across the top
  for (const x of [-10, -5, 0, 5, 10]) s.block(c.mudBrickShade, x, 47, 0, 2.6, 2.6, 6, { top: [1, 3.6], skip: 'bottom' });
  s.solid(-GAP - 1.5, GAP + 1.5, 40, 49.6, -3, 3);
  return s;
}

// LANDMARK: a giant open manuscript on a wooden stand. Its pages face +z.
function manuscriptShape(c) {
  const s = new Shape();
  s.block(c.shelfWood, 0, 0, 0, 18, 2.5, 13, { top: [14, 10], skip: 'bottom' });               // the stand: foot…
  s.block(c.shelfWood, 0, 2.5, 0, 4.5, 12.5, 4.5);                                             // …and post
  s.block(c.shelfWood, 0, 14.4, -1.2, 30, 1.2, 9, { tilt: -0.38 });                            // the ledge the book rests on
  s.group(0, 15.5, 0, { tilt: -0.38 }, () => {                                                 // the book, tipped back a little
    s.block(c.books[0], 0, -0.4, -0.9, 43, 28.6, 0.8);                                         // its cover, showing as a border around the pages
    for (const side of [-1, 1]) {
      // Each page turns a little toward the reader, so the book lies open in a shallow V.
      s.group(0, 0, 1.5, { turn: -side * 0.16 }, () => {
        const x = side * 9.9;
        s.block(c.paper, x, 0, 0, 19.4, 27, 1, { skip: 'bottom' });
        s.block(c.goldPile, x, 23.4, 0.55, 14, 1.7, 0.2, { skip: 'top bottom back left right' });        // a gilded heading
        for (let line = 0; line < 8; line++) {                                                            // lines of writing
          const short = line === 7 ? 0.55 : 1;
          s.block(c.ink, x - side * 7 * (1 - short), 3.4 + line * 2.4, 0.55, 14 * short, 0.6, 0.2, { skip: 'top bottom back left right' });
        }
        for (const edge of [-1, 1]) {                                                                     // a ruled border down each side
          s.block(c.books[0], x + edge * 8.4, 2.4, 0.55, 0.4, 23.4, 0.2, { skip: 'top bottom back left right' });
        }
      });
    }
  });
  s.solid(-9, 9, 0, 15.5, -6.5, 6.5);
  s.solid(-22, 22, 14, 43, -13, 5);
  return s;
}

// --- The Salt and Gold Scale ---------------------------------------------------

// Salt should look white even on its shaded sides, where plain white would
// turn grey. So big pieces of salt are painted brighter than white: the lit
// sides still come out white, and the shaded sides come out nearly white.
const glare = (color) => color.clone().multiplyScalar(SALT_GLARE);

// A towering stack of white salt slabs.
function saltStackShape(c) {
  const s = new Shape();
  const shift = [0.5, -0.4, 0.2, -0.6, 0.3, 0.6, -0.2, 0.4, -0.5, 0.1];                        // each slab sits a little off the one below
  for (let k = 0; k < shift.length; k++) {
    s.block(glare(k % 2 ? c.saltShade : c.salt), shift[k], k * 3.2, shift[(k + 4) % 10], 10, 3.2, 6, { turn: shift[(k + 2) % 10] * 0.25, skip: 'bottom' });
  }
  s.solid(-5.8, 5.8, 0, 32, -3.9, 3.9);
  return s;
}

// A tall pile of gold: square layers, each smaller than and turned against the one below.
function goldPileShape(c) {
  const s = new Shape();
  for (let k = 0; k < 8; k++) {
    const size = 15 - k * 1.6;
    s.block(k % 2 ? c.goldShade : c.goldPile, 0, k * 3.2, 0, size, 3.2, size, { top: [size - 1.2, size - 1.2], turn: k * 0.35, skip: 'bottom' });
  }
  s.solid(-9.5, 9.5, 0, 13, -9.5, 9.5);
  s.solid(-6.5, 6.5, 13, 25.6, -6.5, 6.5);
  return s;
}

// A market awning: four tall poles carrying three levels of striped cloth, one
// above another, to shade the stalls beneath. The low edge of each (+z) is
// toward the track.
function awningShape(c) {
  const s = new Shape();
  const W = 16, D = 9, H = 30, STRIPS = 5, SLOPE = 0.24;
  for (const x of [-W / 2 + 0.5, W / 2 - 0.5]) {
    s.block(c.shelfWood, x, 0, D / 2 - 0.5, 0.7, H - 0.5, 0.7, { skip: 'top bottom' });        // front poles (shorter)
    s.block(c.shelfWood, x, 0, -D / 2 + 0.5, 0.7, H + 1.7, 0.7, { skip: 'top bottom' });       // back poles
  }
  const reach = (D + 2.6) / 2;                                                                 // the cloth overhangs the poles a little
  for (let level = 0; level < 3; level++) {
    const y = H + 0.6 - level * 10;
    for (let k = 0; k < STRIPS; k++) {
      const x = (k - (STRIPS - 1) / 2) * W / STRIPS;
      s.block(c.cloth[(k + level) % c.cloth.length], x, y, 0, W / STRIPS + 0.05, 0.25, reach * 2, { tilt: SLOPE, skip: 'left right' });
      // On the top level, a flap of the next color hangs from the low edge.
      if (level === 0) s.block(c.cloth[(k + 1) % c.cloth.length], x, y - reach * Math.sin(SLOPE) - 1.9, reach * Math.cos(SLOPE), W / STRIPS + 0.05, 2, 0.2, { skip: 'top bottom left right' });
    }
  }
  s.solid(-W / 2 - 0.5, W / 2 + 0.5, 0, H + 3, -reach - 0.5, reach + 0.5);
  return s;
}

// A market stall: four poles, a striped cloth roof, a table of goods.
function stallShape(c) {
  const s = new Shape();
  const W = 11, D = 7;
  for (const x of [-W / 2 + 0.4, W / 2 - 0.4]) {
    s.block(c.shelfWood, x, 0, D / 2 - 0.4, 0.4, 6.3, 0.4, { skip: 'top bottom' });            // front poles (shorter)
    s.block(c.shelfWood, x, 0, -D / 2 + 0.4, 0.4, 7.5, 0.4, { skip: 'top bottom' });           // back poles
  }
  for (let k = 0; k < 3; k++) {                                                                // the roof: three strips of cloth, sloping to the front
    s.block(c.cloth[k % c.cloth.length], -W / 3 + k * W / 3, 6.8, 0, W / 3 + 0.4, 0.15, D + 1.4, { tilt: 0.17, skip: 'left right' });
  }
  s.block(c.shelfWood, 0, 0, 1.2, 8, 1.5, 2.6, { skip: 'bottom' });                            // the table
  s.block(c.salt, -2.6, 1.5, 1.2, 2, 0.7, 1.4, { skip: 'bottom' });                            // …with salt, gold and a sack on it
  s.block(c.goldPile, 0, 1.5, 1.2, 1.6, 1, 1.6, { top: [0.6, 0.6], skip: 'bottom' });
  s.block(c.sack, 2.6, 1.5, 1.2, 1.8, 1.1, 1.5, { top: [1.2, 1], skip: 'bottom' });
  s.solid(-W / 2 - 0.3, W / 2 + 0.3, 0, 8, -D / 2 - 0.8, D / 2 + 0.8);
  return s;
}

// A camel carrying two slabs of salt. It faces along +x.
function camelShape(c) {
  const s = new Shape();
  for (const x of [-1.15, 1.15]) for (const z of [-0.42, 0.42]) s.block(c.camelShade, x, 0, z, 0.32, 1.9, 0.32, { skip: 'top bottom' });   // legs
  s.block(c.camel, 0, 1.8, 0, 3.3, 1.35, 1.3);                                                 // body
  s.block(c.camel, -0.15, 3.1, 0, 1.5, 0.85, 1, { top: [0.7, 0.6], skip: 'bottom' });          // hump
  s.block(c.camel, 1.5, 2.75, 0, 0.55, 1.75, 0.55, { lean: -0.6, skip: 'bottom' });            // neck, reaching forward
  s.block(c.camel, 2.75, 3.95, 0, 1, 0.5, 0.5);                                                // head
  for (const z of [-0.82, 0.82]) s.block(c.salt, -0.15, 2, z, 1.7, 1, 0.3);                    // the load, one slab each side
  s.solid(-1.8, 3.3, 0, 4.5, -1, 1);
  return s;
}

// A river boat with a cargo of salt and sacks. Its bow points along +x.
function boatShape(c) {
  const s = new Shape();
  s.block(c.boatWood, 0, 0, 0, 8, 1.3, 2.6, { top: [8, 3.1], skip: 'bottom' });                // the middle of the hull
  for (const end of [-1, 1]) {                                                                 // bow and stern: each narrows to a raised point
    s.block(c.boatWood, end * 4, 0.65, 0, 1.3, 3.6, 2.9, { top: [0.4, 0.3], lean: -end * 1.3 });
  }
  s.block(c.salt, -1.6, 1.3, 0, 2.4, 0.9, 1.8, { skip: 'bottom' });
  s.block(c.sack, 1.2, 1.3, 0, 2, 1, 1.6, { top: [1.4, 1.1], skip: 'bottom' });
  s.solid(-7.6, 7.6, 0, 2.6, -1.6, 1.6);
  return s;
}

// A stretch of river: a flat sheet of water, 1 m by 1 m, stretched to size
// when it is placed. A paler band down the middle gives it a current.
function waterShape(c) {
  const s = new Shape();
  s.block(c.river, 0, 0, 0, 1, 0.1, 1, { skip: 'bottom front back left right' });
  s.block(c.riverLight, 0.12, 0.05, 0, 0.16, 0.1, 1, { skip: 'bottom front back left right' });
  return s;
}

// LANDMARK: a giant balance scale, gold in one pan and salt in the other.
// Seen from the front (+z), gold is on the left, as on the scale in the HUD.
function scaleShape(c) {
  const s = new Shape();
  s.block(c.mudBrick, 0, 0, 0, 20, 2, 20, { top: [18, 18], skip: 'bottom' });                  // steps at the foot
  s.block(c.mudBrick, 0, 2, 0, 13, 2, 13, { top: [11, 11], skip: 'bottom' });
  s.block(c.bronze, 0, 4, 0, 3.4, 41, 3.4, { top: [2.6, 2.6], skip: 'bottom' });               // the post
  s.block(c.bronze, 0, 45, 0, 5, 3.4, 4, { top: [1.2, 1.2], skip: 'bottom' });                 // its cap
  s.block(c.bronze, 0, 42.6, 0, 62, 2.2, 2.2);                                                 // the beam
  for (const side of [-1, 1]) {
    s.group(side * 29.5, 42.6, 0, {}, () => {
      for (const [dx, dz] of [[-6.4, -6.4], [6.4, -6.4], [6.4, 6.4], [-6.4, 6.4]]) {           // four chains down to the corners of the pan
        const length = Math.hypot(dx, 20, dz);
        s.block(c.bronze, dx, -20, dz, 0.45, length, 0.45, { lean: Math.asin(dx / length), tilt: Math.atan2(-dz, 20), skip: 'top bottom' });
      }
      s.block(c.bronze, 0, -21, 0, 15.5, 1, 15.5, { top: [17, 17] });                          // the pan
      if (side < 0) {
        for (let k = 0; k < 3; k++) {                                                          // gold
          s.block(k % 2 ? c.goldShade : c.goldPile, 0, -20 + k * 2.4, 0, 9.5 - k * 2.6, 2.4, 9.5 - k * 2.6, { top: [8.5 - k * 2.6, 8.5 - k * 2.6], turn: k * 0.3, skip: 'bottom' });
        }
      } else {
        for (let k = 0; k < 4; k++) {                                                          // salt
          s.block(glare(k % 2 ? c.saltShade : c.salt), k % 2 ? 0.5 : -0.4, -20 + k * 1.5, k % 2 ? -0.4 : 0.3, 10, 1.5, 6, { turn: (k - 1.5) * 0.1, skip: 'bottom' });
        }
      }
    });
    s.solid(side * 29.5 - 8.7, side * 29.5 + 8.7, 21, 43, -8.7, 8.7);
  }
  s.solid(-10, 10, 0, 4, -10, 10);
  s.solid(-1.8, 1.8, 0, 48.5, -1.8, 1.8);
  s.solid(-31, 31, 42.4, 45, -1.2, 1.2);
  return s;
}

// --- The Tomb of Askia ---------------------------------------------------------

// A mud-brick house with a flat roof, corner posts and wooden beams.
function houseShape(c) {
  const s = new Shape();
  const W = 11, H = 7.5, D = 9;
  s.block(c.mudBrick, 0, 0, 0, W, H, D, { top: [W - 0.9, D - 0.9], skip: 'bottom' });
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    s.block(c.mudBrickShade, sx * (W / 2 - 1.1), H, sz * (D / 2 - 1.1), 1.3, 1.8, 1.3, { top: [0.5, 0.5], skip: 'bottom' });
  }
  s.block(c.doorway, 0, 0, D / 2 - 0.1, 2, 3.4, 0.2, { skip: 'top bottom back left right' });
  for (const x of [-3.2, 0, 3.2]) {
    s.block(c.beam, x, 5.3, D / 2 + 0.55, 0.45, 0.45, 1.7, { skip: 'back' });
    s.block(c.beam, x, 5.3, -D / 2 - 0.55, 0.45, 0.45, 1.7, { skip: 'front' });
  }
  s.solid(-W / 2, W / 2, 0, H + 1.8, -D / 2 - 1.4, D / 2 + 1.4);
  return s;
}

// A tall mud-brick house: walls that lean in as they rise, two rows of wooden
// beams all the way round, and a rooftop wall with a point at each corner.
function towerShape(c) {
  const s = new Shape();
  const W = 12, H = 24, D = 10, TOP_W = 9.8, TOP_D = 8.2;
  s.block(c.mudBrick, 0, 0, 0, W, H, D, { top: [TOP_W, TOP_D], skip: 'bottom' });
  s.block(c.mudBrickShade, 0, H, 0, TOP_W + 0.6, 1.5, TOP_D + 0.6, { skip: 'bottom' });        // the rooftop wall
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    s.block(c.mudBrickShade, sx * (TOP_W / 2 - 0.5), H + 1.5, sz * (TOP_D / 2 - 0.5), 1.6, 2.8, 1.6, { top: [0.4, 0.4], skip: 'bottom' });
  }
  s.block(c.doorway, 0, 0, D / 2 - 0.12, 2.6, 4.4, 0.3, { skip: 'top bottom back left right' });
  for (const y of [10, 19]) {
    const halfW = lerp(W, TOP_W, y / H) / 2, halfD = lerp(D, TOP_D, y / H) / 2;                // the walls are narrower up here
    for (const x of [-3, 0, 3]) {
      s.block(c.beam, x, y, halfD + 0.9, 0.55, 0.55, 2.2, { skip: 'back' });
      s.block(c.beam, x, y, -halfD - 0.9, 0.55, 0.55, 2.2, { skip: 'front' });
    }
    for (const z of [-2, 2]) {
      s.block(c.beam, halfW + 0.9, y, z, 2.2, 0.55, 0.55, { skip: 'left' });
      s.block(c.beam, -halfW - 0.9, y, z, 2.2, 0.55, 0.55, { skip: 'right' });
    }
  }
  s.solid(-W / 2 - 2, W / 2 + 2, 0, H + 4.3, -D / 2 - 2, D / 2 + 2);
  return s;
}

// LANDMARK: the tomb. A large stepped pyramid of mud brick, bristling with
// wooden beams on every side.
// The tomb's five tiers. Each: half-width at its foot, half-width at its top,
// the height of its foot and of its top. (Kept out here because two things
// need it: the shape just below, and the outline that main.js fits into the
// picture when the camera looks at the tomb from the top of the lift hill.)
const TOMB_TIERS = [[38, 34.5, 0, 9.5], [30.5, 26.5, 9.5, 21], [23, 19.5, 21, 32], [16.5, 13.5, 32, 42], [11, 8, 42, 51]];
const TOMB_TOP = 56;                        // the height of the very top of the tomb, meters

function tombShape(c) {
  const s = new Shape();
  const tiers = TOMB_TIERS;
  s.floor(c.packedEarth, 0.15, 61, 24);                                                        // the round floor it stands on, filling the circle of track
  tiers.forEach(([foot, top, low, high], index) => {
    s.block(index % 2 ? c.mudBrickShade : c.mudBrick, 0, low, 0, foot * 2, high - low, foot * 2, { top: [top * 2, top * 2], skip: 'bottom' });
    for (let face = 0; face < 4; face++) {
      s.group(0, 0, 0, { turn: face * Math.PI / 2 }, () => {
        for (const share of [0.3, 0.72]) {                                                     // two rows of beams on each face of each tier
          const y = lerp(low, high, share), out = lerp(foot, top, share);
          const beams = Math.max(2, Math.round(out / 4.2));
          for (let k = 0; k < beams; k++) {
            s.block(c.beam, (k - (beams - 1) / 2) * (out * 1.5 / beams), y, out + 1.4, 0.8, 0.8, 3.4, { skip: 'back' });
          }
        }
      });
    }
    s.solid(-foot, foot, low, high, -foot, foot);
  });
  s.block(c.mudBrickShade, 0, 51, 0, 5, TOMB_TOP - 51, 5, { top: [1.4, 1.4], skip: 'bottom' });
  return s;
}

// The outline of the tomb as it stands in the world: the corners of every
// tier, and the very top. If all of these points are inside the picture, so is
// the whole tomb. (x, z) is where it stands and `turn` which way it faces.
// Returns a flat list: x, y, z, x, y, z, …
function tombOutline(x, z, turn) {
  const points = [x, TOMB_TOP, z];
  const cos = Math.cos(turn), sin = Math.sin(turn);
  for (const [foot, top, low, high] of TOMB_TIERS) {
    for (const [half, y] of [[foot + 3, low], [top + 3, high]]) {                              // + 3 m: the wooden beams stick out that far
      for (const [cornerX, cornerZ] of [[-half, -half], [half, -half], [half, half], [-half, half]]) {
        points.push(x + cornerX * cos + cornerZ * sin, y, z - cornerX * sin + cornerZ * cos);
      }
    }
  }
  return new Float32Array(points);
}

// --- Obstacles -------------------------------------------------------------------
// Every obstacle fills the same space (main.js passes the size in) and is
// mostly the red warning color, so it reads as "dodge this" at a glance. What
// it is made to look like depends on the zone. Each zone has two kinds.
//
// Returns, for each zone in ride order, a list of ready-to-draw geometries.
export function obstacleShapes(size, red, c) {
  const W = size.wide, H = size.tall, D = size.deep;
  const dark = red.clone().multiplyScalar(0.62);                                               // a deeper red, for trim
  const make = (build) => {
    const s = new Shape();
    s.group(0, -H / 2, 0, {}, () => build(s));                                                 // obstacles are placed by their middle, not their base
    return s.builder.build();
  };

  // Library 1: a book trolley. Red shelves top and bottom, books in between.
  const trolley = make((s) => {
    for (const x of [-W / 2 + 0.3, W / 2 - 0.3]) for (const z of [-D / 2 + 0.2, D / 2 - 0.2]) s.block(c.ink, x, 0, z, 0.36, 0.36, 0.16, { skip: 'bottom' });   // wheels
    s.block(red, 0, 0.2, 0, W, H * 0.3, D - 0.1);                                              // lower shelf
    s.block(red, 0, H - 0.2, 0, W, 0.2, D - 0.1);                                              // top shelf
    for (const x of [-W / 2 + 0.09, W / 2 - 0.09]) s.block(dark, x, 0.65, 0, 0.18, H - 0.85, D - 0.1, { skip: 'top bottom' });   // ends
    const spines = [c.paper, c.books[0], c.paper, c.books[1], c.books[2], c.paper, c.books[0]];
    spines.forEach((color, k) => {
      s.block(color, -W / 2 + 0.36 + k * 0.3, 0.65, 0, 0.26, 0.42 + ((k * 3) % 4) * 0.06, D - 0.5, { skip: 'bottom' });
    });
  });

  // Library 2: a crate of scrolls. A red crate, rolled scrolls standing in it.
  const scrollCrate = make((s) => {
    s.block(red, 0, 0, 0, W, H * 0.7, D, { skip: 'bottom' });
    for (const x of [-W / 2 + 0.1, W / 2 - 0.1]) for (const z of [-D / 2 + 0.1, D / 2 - 0.1]) s.block(dark, x, 0, z, 0.2, H * 0.78, 0.2, { skip: 'bottom' });   // corner posts
    for (let k = 0; k < 8; k++) {
      s.block(c.paper, -W / 2 + 0.36 + (k % 4) * 0.6, H * 0.7, k < 4 ? -0.28 : 0.3, 0.3, H * 0.3 - (k % 3) * 0.08, 0.3, { turn: Math.PI / 4, skip: 'bottom' });
    }
  });

  // Scale 1: crates and a sack. Red crates, one with a sack of goods on top.
  const crates = make((s) => {
    s.block(red, -0.52, 0, 0, 1.44, 1.06, D, { skip: 'bottom' });
    s.block(dark, -0.52, 1.06, 0, 1.44, 0.08, D, { skip: 'bottom' });                          // the lid's edge
    s.block(red, -0.62, 1.14, 0.08, 0.95, H - 1.14, 1.0, { skip: 'bottom' });                  // a smaller crate on top
    s.block(red, 0.74, 0, 0, 1.0, 0.78, D - 0.1, { skip: 'bottom' });
    s.block(c.sack, 0.74, 0.78, 0, 0.92, H - 0.78, 1.15, { top: [0.6, 0.8], skip: 'bottom' });
    s.block(red, 0.74, 1.02, 0, 0.84, 0.14, 1.12, { skip: 'top bottom' });                     // the sack's red tie
  });

  // Scale 2: three barrels. Red staves, dark hoops.
  const barrels = make((s) => {
    const fat = (W - 0.06) / 3, thin = fat * 0.74;                                             // a barrel is fattest around its middle
    for (const x of [-fat, 0, fat]) {
      s.block(red, x, 0, 0, thin, H / 2, thin * 1.5, { top: [fat, fat * 1.5], skip: 'bottom top' });   // bulging out…
      s.block(red, x, H / 2, 0, fat, H / 2, fat * 1.5, { top: [thin, thin * 1.5], skip: 'bottom' });   // …and back in
      for (const y of [H * 0.2, H * 0.72]) s.block(dark, x, y, 0, fat * 0.94, H * 0.07, fat * 1.42, { skip: 'top bottom' });   // hoops
    }
  });

  // Tomb 1: a pile of wooden poles. Painted red, bound with rope, bare wood at the ends.
  const poles = make((s) => {
    const thick = H / 3;
    const pile = [[-thick, 0], [0, 0], [thick, 0], [-thick / 2, thick], [thick / 2, thick], [0, thick * 2]];   // three, two, one
    for (const [z, y] of pile) {
      s.block(red, 0, y, z, W - 0.3, thick, thick - 0.04, { skip: 'left right' });
      for (const end of [-1, 1]) s.block(c.shelfWood, end * (W / 2 - 0.08), y + 0.03, z, 0.16, thick - 0.06, thick - 0.1);   // the cut ends
    }
    for (const x of [-0.7, 0.7]) {                                                             // two ropes
      s.block(c.sack, x, 0, 0, 0.12, thick + 0.02, D - 0.02, { skip: 'bottom' });
      s.block(c.sack, x, thick, 0, 0.12, thick + 0.02, thick * 2, { skip: 'bottom' });
    }
  });

  // Tomb 2: a stack of mud bricks. Two red courses, a bare mud-brick course on top.
  const bricks = make((s) => {
    const course = H / 3, brick = W / 3;
    for (let row = 0; row < 3; row++) {
      const color = row === 2 ? c.mudBrick : (row === 1 ? dark : red);
      // Each brick: where its middle is, and how wide it is. The middle course
      // sits across the joins of the other two: half a brick, two whole ones, half a brick.
      const laid = row === 1
        ? [[-W / 2 + brick / 4, brick / 2], [-brick / 2, brick], [brick / 2, brick], [W / 2 - brick / 4, brick / 2]]
        : [[-brick, brick], [0, brick], [brick, brick]];
      for (const [x, width] of laid) {
        s.block(color, x, row * course, 0, width - 0.05, course - 0.04, D - (row === 2 ? 0.3 : 0), { skip: row === 0 ? 'bottom' : '' });
      }
    }
  });

  return [[trolley, scrollCrate], [crates, barrels], [poles, bricks]];
}

// =============================================================================
// 2. LAYOUT — where everything stands
// =============================================================================

// Work out where the rider's lines of sight run. For every sample of track and
// each side of it, two numbers:
//   reach : how far out from the centerline those lines sweep (meters)
//   floor : the lowest height any of them passes at, out there (meters)
// Tall scenery must stand further out than `reach`; low scenery may stand
// closer if it stays beneath `floor`.
function sightRoom(track, sight) {
  const { pos, tan, count, spacing } = track;
  const half = TRACK.width / 2;
  const reach = [new Float32Array(count).fill(half + 1), new Float32Array(count).fill(half + 1)];   // [left side, right side]
  const floor = [new Float32Array(count).fill(Infinity), new Float32Array(count).fill(Infinity)];
  const eye = { x: 0, y: 0, z: 0 }, target = makeFrame();

  for (let c = Math.ceil(track.startDistance / spacing); c < count; c += GUARD_EVERY) {
    const from = c * spacing;
    for (const seconds of GUARD_SECONDS) {
      const to = Math.min(sight.distanceAfter(from, seconds), track.length);
      if (to - from < 4) continue;
      track.frameAt(to, target);
      for (const slide of [sight.sides[0], sight.sides[sight.sides.length - 1]]) {             // the eye at the left edge, then the right edge
        sight.eyeAt(from, slide, eye);
        for (const across of [-half, 0, half]) {                                               // looking at the left edge, middle and right edge of the deck
          const dx = target.pos.x + target.right.x * across + target.up.x * 0.2 - eye.x;
          const dy = target.pos.y + target.right.y * across + target.up.y * 0.2 - eye.y;
          const dz = target.pos.z + target.right.z * across + target.up.z * 0.2 - eye.z;
          const steps = Math.ceil(Math.hypot(dx, dy, dz) / spacing);
          for (let k = 1; k < steps; k++) {
            const s = k / steps;
            const qx = eye.x + dx * s, qy = eye.y + dy * s, qz = eye.z + dz * s;
            // The sample of track nearest this point of the line.
            let j = clamp(Math.round((from + (to - from) * s) / spacing), 0, count - 1);
            let a = j * 3;
            const along = (qx - pos[a]) * tan[a] + (qy - pos[a + 1]) * tan[a + 1] + (qz - pos[a + 2]) * tan[a + 2];
            j = clamp(Math.round(j + along / spacing), 0, count - 1);
            a = j * 3;
            // How far to the side of the centerline is it? (measured level, the way scenery is placed)
            const flat = Math.hypot(tan[a], tan[a + 2]);
            const sideways = ((qx - pos[a]) * -tan[a + 2] + (qz - pos[a + 2]) * tan[a]) / flat;
            if (Math.abs(sideways) < half - 0.5) continue;                                     // still over the deck
            const side = sideways > 0 ? 1 : 0;
            if (Math.abs(sideways) > reach[side][j]) reach[side][j] = Math.abs(sideways);
            if (qy < floor[side][j]) floor[side][j] = qy;
          }
        }
      }
    }
  }

  // The lines were only drawn from every third sample, so let each sample
  // take the widest reach and the lowest floor found within a few samples of it.
  const spread = GUARD_EVERY + 1;
  for (const side of [0, 1]) {
    const wide = new Float32Array(count), low = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      let widest = 0, lowest = Infinity;
      for (let j = Math.max(0, i - spread); j <= Math.min(count - 1, i + spread); j++) {
        if (reach[side][j] > widest) widest = reach[side][j];
        if (floor[side][j] < lowest) lowest = floor[side][j];
      }
      wide[i] = widest;
      low[i] = lowest;
    }
    reach[side] = wide;
    floor[side] = low;
  }
  return { reach, floor };
}

// Decide where every piece of scenery stands. Fills each kind's list of
// `pieces` and returns the three landmarks.
function layOut(track, sight, kinds) {
  const { pos, tan, count, spacing } = track;
  const random = seededRandom(11);
  const room = sightRoom(track, sight);
  const half = TRACK.width / 2;
  const perChunk = Math.round(TRACK.chunkLength / spacing);
  const lastChunk = Math.ceil((count - 1) / perChunk) - 1;
  const zoneEnd = (zone) => (zone + 1 < track.zoneStart.length ? track.zoneStart[zone + 1] : track.length);
  const sampleAt = (distance) => clamp(Math.round(distance / spacing), 0, count - 1);
  const eye = { x: 0, y: 0, z: 0 };

  // --- Directions ----------------------------------------------------------------
  // The level "forward" and "to the right" directions at a sample.
  const heading = (i) => {
    const flat = Math.hypot(tan[i * 3], tan[i * 3 + 2]);
    const fx = tan[i * 3] / flat, fz = tan[i * 3 + 2] / flat;
    return { fx, fz, rx: -fz, rz: fx };
  };
  // The point on the ground `out` meters to one side of the track (side: -1 left, +1 right).
  const beside = (i, side, out) => {
    const h = heading(i);
    return [pos[i * 3] + h.rx * side * out, pos[i * 3 + 2] + h.rz * side * out];
  };
  // How to turn something so that its front looks at the track, or at the
  // oncoming rider, or at a point of the track; or so that it points along the track.
  const facingTrack = (i, side) => { const h = heading(i); return Math.atan2(-side * h.rx, -side * h.rz); };
  const facingRider = (i) => { const h = heading(i); return Math.atan2(-h.fx, -h.fz); };
  const facingSample = (x, z, i) => Math.atan2(pos[i * 3] - x, pos[i * 3 + 2] - z);
  const pointingAlong = (i, way) => { const h = heading(i); return Math.atan2(-way * h.fz, way * h.fx); };

  // How sharply the track turns at a sample: 1 / radius, + for a right turn.
  const bend = (i) => {
    const a = heading(Math.max(i - 1, 0)), b = heading(Math.min(i + 1, count - 1));
    return Math.atan2(a.fx * b.fz - a.fz * b.fx, a.fx * b.fx + a.fz * b.fz) / (2 * spacing);
  };
  // The stretches of a zone where the track keeps turning sharply one way.
  // Each: { from, to (samples), way (+1 right, -1 left) }.
  const bendsIn = (zone) => {
    const bends = [];
    let run = null;
    for (let i = sampleAt(track.zoneStart[zone]); i <= sampleAt(zoneEnd(zone)); i++) {
      const way = Math.abs(bend(i)) > 1 / SHARP_BEND ? Math.sign(bend(i)) : 0;
      if (run && way === run.way) run.to = i;
      else {
        if (run && run.to - run.from >= 6) bends.push(run);      // ignore anything shorter than 12 m
        run = way ? { from: i, to: i, way } : null;
      }
    }
    if (run && run.to - run.from >= 6) bends.push(run);
    // Every zone's landmark stands beside a bend. If track.js were ever changed
    // so that a zone had none, say so plainly instead of failing mysteriously.
    if (bends.length === 0) throw new Error(`zones.js found no sharp bend in zone ${zone + 1} of the track to stand its landmark beside.`);
    return bends;
  };

  // --- Can it be seen? -------------------------------------------------------------
  // The rider looks out over the rail. That line of sight drops only gently, so
  // anything low and close to the track is hidden by the deck the rider is
  // sitting on. How far out must something stand for its top to show?
  const railLine = (sight.eyeHeight - TRACK.railHeight) / (half - TRACK.railWidth / 2);   // meters dropped per meter out
  const outToShow = (i, top) => {
    sight.eyeAt(i * spacing, 0, eye);
    return Math.max(0, (eye.y - top + SHOW_AT_LEAST) / railLine);
  };

  // --- Does it keep out of the way? ---------------------------------------------------
  // Something TALL, `long` meters along the track, wants to stand with its near
  // face `wanted` meters from the centerline. Returns how far out it must
  // really stand to keep clear of every line of sight, or null if that is
  // further than `limit`. (This is what moves things back on the inside of curves.)
  const clearOut = (i, long, side, wanted, limit) => {
    const s = side > 0 ? 1 : 0, n = Math.ceil(long / 2 / spacing) + 1;
    let needed = wanted;
    for (let j = Math.max(0, i - n); j <= Math.min(count - 1, i + n); j++) {
      needed = Math.max(needed, room.reach[s][j] + CLEAR_MARGIN);
    }
    return needed <= limit ? needed : null;
  };

  // The last word on any spot: something `radius` meters across and `top`
  // meters high, standing at (x, z). False if it would touch the track, or
  // stand in a line of sight. Every stretch of track that passes nearby is
  // checked, because in the last zone the track loops back past itself.
  const staysClear = (x, z, radius, top) => {
    for (let j = 0; j < count; j++) {
      const dx = x - pos[j * 3], dz = z - pos[j * 3 + 2];
      if (dx * dx + dz * dz > 4900) continue;                                 // more than 70 m away
      const h = heading(j);
      if (Math.abs(dx * h.fx + dz * h.fz) > radius + spacing) continue;       // not beside this sample
      const sideways = dx * h.rx + dz * h.rz;
      const s = sideways > 0 ? 1 : 0, gap = Math.abs(sideways) - radius;
      if (gap < half + 2) return false;                                       // touching the track or its pillars
      if (gap < room.reach[s][j] + CLEAR_MARGIN && top > room.floor[s][j] - FLOOR_MARGIN) return false;
    }
    return true;
  };

  // Landmarks should be seen coming. `views` collects straight lines from the
  // rider's eye to each landmark, and nothing tall may stand across them.
  const views = [];
  const watch = (fromDistance, toDistance, x, z, turn, width, height) => {
    for (let d = Math.max(fromDistance, track.startDistance); d <= toDistance; d += 14) {
      sight.eyeAt(d, 0, eye);
      for (const across of [-0.4, 0, 0.4]) {
        for (const up of [0.4, 0.8]) {
          views.push([eye.x, eye.y, eye.z, x + Math.cos(turn) * across * width, height * up, z - Math.sin(turn) * across * width]);
        }
      }
    }
  };
  const hidesLandmark = (x, z, radius, top) => views.some(([ax, ay, az, bx, by, bz]) => {
    const dx = bx - ax, dz = bz - az;
    const s = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);   // the point of the line nearest (x, z)…
    if (Math.hypot(x - ax - dx * s, z - az - dz * s) > radius + 2) return false;      // …passes to one side
    return ay + (by - ay) * s < top + 2;                                              // …or else must pass over the top
  });

  // No two things on the same patch of ground: the ground is divided into
  // squares, and each square can be claimed once.
  const claimed = new Set();
  const claim = (x, z, size) => {
    const cells = [];
    for (let cx = Math.floor((x - size / 2) / 7); cx <= Math.floor((x + size / 2) / 7); cx++) {
      for (let cz = Math.floor((z - size / 2) / 7); cz <= Math.floor((z + size / 2) / 7); cz++) cells.push(cx + ',' + cz);
    }
    if (cells.some((cell) => claimed.has(cell))) return false;
    for (const cell of cells) claimed.add(cell);
    return true;
  };

  // Stand one copy of a kind somewhere.
  //   i       : the sample of track it belongs to (decides which chunk streams it)
  //   x, z    : where on the ground;   turn : which way it faces (radians)
  //   options : y (height of its base), size (scale), tall (extra scale upward),
  //             wide, long (stretch, for water), must (true = never thinned out),
  //             plain (true = exactly its own color, not a shade lighter or darker)
  const matrix = new THREE.Matrix4(), turnOnly = new THREE.Matrix4(), scaleOnly = new THREE.Matrix4();
  const put = (kind, i, x, z, turn, options = {}) => {
    const size = options.size || 1;
    turnOnly.makeRotationY(turn);
    scaleOnly.makeScale(size * (options.wide || 1), size * (options.tall || 1), size * (options.long || 1));
    matrix.copy(turnOnly).multiply(scaleOnly).setPosition(x, options.y || 0, z);
    kind.pieces.push({
      chunk: Math.min(Math.floor(i / perChunk), lastChunk),
      matrix: matrix.toArray(),
      shade: options.plain ? 1 : 0.9 + 0.16 * random(),   // each copy is very slightly lighter or darker
      rank: options.must ? 0 : random(),                  // on a slow phone the high-ranked copies are the first to go
    });
  };

  // Stand a landmark somewhere. `radius` is how much ground it covers, and
  // `label` is where its label floats: [x, y, z].
  const landmarks = [];
  const land = (kind, zone, x, z, turn, radius, label) => {
    put(kind, 0, x, z, turn, { must: true });
    landmarks.push({ kind, zone, x, z, radius, label });
  };
  // Would something `margin` meters across, at (x, z), stand on a landmark's ground?
  const onLandmark = (x, z, margin) => landmarks.some((l) => Math.hypot(x - l.x, z - l.z) < l.radius + margin);

  // Stand a gateway across the track at a sample, and keep the ground under
  // its two towers for it.
  const gateway = (i) => {
    put(kinds.gate, i, pos[i * 3], pos[i * 3 + 2], facingRider(i), { must: true });
    for (const side of [-1, 1]) {
      const [x, z] = beside(i, side, 21);
      claim(x, z, 18);
    }
  };

  // Walls and the river follow paths: the track moved `out` meters to one side
  // and smoothed, so that the path runs nearly straight while the track weaves
  // about. `out` may be a number, or a function giving a number for each sample.
  const pathBeside = (first, last, side, out) => {
    const path = [];
    for (let i = first; i <= last; i++) {
      const span = Math.min(45, i - first, last - i);     // average over up to 90 m each way (less toward the two ends)
      let x = 0, z = 0;
      for (let j = i - span; j <= i + span; j++) {
        const [px, pz] = beside(j, side, typeof out === 'function' ? out(j) : out);
        x += px;
        z += pz;
      }
      path.push([x / (span * 2 + 1), z / (span * 2 + 1)]);
    }
    return path;
  };
  // Walk along a path and mark it off into equal lengths, so that pieces can
  // be laid along it end to end. Returns the marks: [x, z, sample of track].
  const markOff = (path, first, length) => {
    const marks = [[path[0][0], path[0][1], first]];
    for (let j = 1; j < path.length; j++) {
      const [mx, mz] = marks[marks.length - 1];
      const before = Math.hypot(path[j - 1][0] - mx, path[j - 1][1] - mz), after = Math.hypot(path[j][0] - mx, path[j][1] - mz);
      if (after < length) continue;
      const s = (length - before) / (after - before);     // the next mark falls between these two points of the path
      marks.push([lerp(path[j - 1][0], path[j][0], s), lerp(path[j - 1][1], path[j][1], s), first + j]);
    }
    return marks;
  };

  // ---------------------------------------------------------------------------
  // ZONE 1 — INTERACTIVE LIBRARY
  // Towering shelves close on both sides, mud-brick walls behind them, a
  // gateway out at the far end, and a giant open manuscript.
  // ---------------------------------------------------------------------------
  const libraryEnd = zoneEnd(0);

  // The landmark stands on the outside of the zone's first sharp bend, turned
  // to face the rider who is coming up the calm straight before it.
  {
    const first = bendsIn(0)[0];
    const i = Math.round((first.from + first.to) / 2);
    const [x, z] = beside(i, -first.way, 42);
    const turn = facingSample(x, z, sampleAt(first.from * spacing - 80));
    land(kinds.manuscript, 0, x, z, turn, 24, [x, 46, z]);
    watch(first.from * spacing - 200, first.from * spacing - 10, x, z, turn, 44, 43);
    claim(x, z, 46);
  }

  // Shelves, both sides, the whole length of the zone. Near faces start about
  // 11 m from the centerline and are pushed further out wherever the rider
  // needs to see across the inside of a curve.
  for (let d = 12; d < libraryEnd - 34; d += 19 + 5 * random()) {
    for (const side of [-1, 1]) {
      const i = sampleAt(d + (side > 0 ? 9 : 0));                                              // the two sides are out of step
      const tall = 0.84 + 0.28 * random();
      const nearFace = clearOut(i, 13, side, 10.5 + 4 * random(), 27);
      if (nearFace === null) continue;
      const [x, z] = beside(i, side, nearFace + 1.5);
      if (hidesLandmark(x, z, 6.5, 37 * tall) || !claim(x, z, 12)) continue;
      put(kinds.shelf, i, x, z, facingTrack(i, side), { tall });
    }
  }

  // The walls run about 50 m out on each side, built end to end out of 26 m
  // pieces. They leave a gap where the landmark stands.
  for (const side of [-1, 1]) {
    const marks = markOff(pathBeside(0, sampleAt(libraryEnd), side, 50), 0, 26);
    for (let k = 1; k < marks.length; k++) {
      const [ax, az] = marks[k - 1], [bx, bz, i] = marks[k];
      const x = (ax + bx) / 2, z = (az + bz) / 2;
      if (!staysClear(x, z, 14, 48) || onLandmark(x, z, 14)) continue;
      put(kinds.wall, i, x, z, Math.atan2(side * (bz - az), -side * (bx - ax)), { must: true });
    }
  }

  // The way out of the library: a gateway across the track where the zone
  // ends, with a piece of wall running out from each tower.
  {
    const i = sampleAt(libraryEnd);
    gateway(i);
    for (const side of [-1, 1]) {
      const [x, z] = beside(i, side, 41);
      put(kinds.wall, i, x, z, facingRider(i), { must: true });
    }
  }

  // ---------------------------------------------------------------------------
  // ZONE 2 — SALT AND GOLD SCALE
  // A trade-route market: towering stacks of salt and piles of gold close by,
  // stalls behind them, camel caravans on one side, the river and its boats on
  // the other, and a giant balance scale.
  // ---------------------------------------------------------------------------
  const marketStart = track.zoneStart[1], marketEnd = zoneEnd(1);

  // The landmark: again on the outside of the zone's first sharp bend. The
  // rider comes out of the library gateway looking straight at it.
  let riverSide = 1;
  {
    const first = bendsIn(1)[0];
    const i = Math.round((first.from + first.to) / 2);
    riverSide = -first.way;
    const [x, z] = beside(i, riverSide, 58);
    const turn = facingSample(x, z, sampleAt(first.from * spacing - 110));
    land(kinds.scale, 1, x, z, turn, 34, [x, 51, z]);
    watch(first.from * spacing - 190, first.from * spacing - 10, x, z, turn, 78, 48);
    claim(x, z, 30);
  }

  // The river runs along the same side as the scale: far off at first, close
  // by for the middle of the zone, then swinging away again before the lift
  // hill. It is laid end to end out of 24 m sheets of water. Each sheet is a
  // little longer than that, so that no gap opens on the outside of a bend,
  // and every other sheet lies a few centimeters higher, so that where two
  // overlap they do not flicker.
  const riverOut = (i) => {
    const d = i * spacing;
    const farAtStart = clamp((marketStart + 330 - d) / 300, 0, 1), farAtEnd = clamp((d - (marketEnd - 240)) / 240, 0, 1);
    return 78 + 170 * farAtStart * farAtStart + 230 * farAtEnd * farAtEnd;
  };
  const riverMarks = markOff(pathBeside(sampleAt(marketStart), sampleAt(marketEnd), riverSide, riverOut), sampleAt(marketStart), 24);
  for (let k = 1; k < riverMarks.length; k++) {
    const [ax, az] = riverMarks[k - 1], [bx, bz, i] = riverMarks[k];
    const x = (ax + bx) / 2, z = (az + bz) / 2, fx = (bx - ax) / 24, fz = (bz - az) / 24;     // (fx, fz): the way the river runs here
    put(kinds.water, i, x, z, Math.atan2(fx, fz), { y: 0.3 + (k % 2) * 0.04, wide: 44, long: 31, must: true, plain: true });
    if (k % 2 === 0 && random() < 0.85) {                                                      // boats, heading up or down the river
      const across = (random() - 0.5) * 24, way = random() < 0.5 ? 1 : -1;
      put(kinds.boat, i, x + fz * across, z - fx * across, Math.atan2(-way * fz, way * fx), { y: 0.36, size: 1.6 + 0.7 * random() });
    }
  }
  // Nothing else may stand in the water: is any part of something `radius` meters across, at (x, z), in the river?
  const inRiver = (x, z, radius) => riverMarks.some(([mx, mz]) => Math.hypot(x - mx, z - mz) < 34 + radius);

  // Close beside the track on both sides: towering stacks of salt, piles of
  // gold, and the striped awnings of the market. Each stands partly sunk in
  // the sand, so that its top is the right height above the deck to be seen.
  // Each kind: the shape, how tall it is in full, half its depth, how far its
  // top should stand above the deck (least, most), and the room it takes up.
  const marketKinds = [
    { kind: kinds.saltStack, full: 32, depth: 3.9, above: [8, 20], room: 12 },
    { kind: kinds.goldPile, full: 25.6, depth: 9.5, above: [6, 16], room: 19 },
    { kind: kinds.awning, full: 33, depth: 6.3, above: [4, 9], room: 19 },
  ];
  for (let d = marketStart + 24; d < marketEnd - 30; d += 14 + 5 * random()) {
    for (const side of [-1, 1]) {
      const i = sampleAt(d + (side > 0 ? 7 : 0));
      const { kind, full, depth, above, room: space } = marketKinds[Math.floor(random() * marketKinds.length)];
      const top = Math.min(full, pos[i * 3 + 1] + lerp(above[0], above[1], random()));
      const nearFace = clearOut(i, 16, side, 10.5 + 5 * random(), 32);
      if (nearFace === null || random() < 0.1) continue;
      const [x, z] = beside(i, side, nearFace + depth);
      if (!staysClear(x, z, depth, top) || hidesLandmark(x, z, depth + 2, top) || onLandmark(x, z, space / 2) || inRiver(x, z, space / 2) || !claim(x, z, space)) continue;
      const turn = facingTrack(i, side) + (kind === kinds.awning ? 0 : (random() - 0.5) * 0.5);
      put(kind, i, x, z, turn, { y: top - full });
    }
  }

  // Market stalls behind them, wherever one can be seen from the cart.
  for (let d = marketStart + 20; d < marketEnd - 20; d += 15 + 5 * random()) {
    for (const side of [-1, 1]) {
      const i = sampleAt(d);
      const size = 1.5 + 0.5 * random();
      const out = Math.max(26 + 22 * random(), outToShow(i, 8 * size));
      const [x, z] = beside(i, side, out);
      if (out > 70 || random() < 0.25) continue;
      if (!staysClear(x, z, 6 * size, 8 * size) || hidesLandmark(x, z, 6 * size, 8 * size) || inRiver(x, z, 6 * size) || !claim(x, z, 11 * size)) continue;
      put(kinds.stall, i, x, z, facingTrack(i, side) + (random() - 0.5) * 0.3, { size });
    }
  }

  // Camel caravans on the side away from the river: lines of camels walking
  // beside the route, far enough out for the rider to see most of each camel.
  for (let d = marketStart + 40; d < marketEnd - 130; d += 110 + 50 * random()) {
    const first = sampleAt(d), way = random() < 0.7 ? 1 : -1;
    const out = Math.max(34 + 20 * random(), outToShow(first, 5));
    if (out > 84) continue;
    for (let k = 0; k < 9; k++) {
      const i = sampleAt(d + k * 14);
      const [x, z] = beside(i, -riverSide, out);
      if (!staysClear(x, z, 6, 11) || !claim(x, z, 12)) continue;
      put(kinds.camel, i, x, z, pointingAlong(i, way), { size: 2.4 });
    }
  }

  // ---------------------------------------------------------------------------
  // ZONE 3 — TOMB OF ASKIA
  // The tomb stands in the middle of the circle. Around it, and all along the
  // rest of the zone, a town of mud-brick houses. The ride ends through a gateway.
  // ---------------------------------------------------------------------------
  const tombZone = track.zoneStart.length - 1;
  const townStart = track.zoneStart[tombZone];

  // Find the circle: the longest stretch of this zone that keeps turning the
  // same way. Its middle is where the tomb goes.
  const circle = bendsIn(tombZone).reduce((longest, run) => (run.to - run.from > longest.to - longest.from ? run : longest));
  let tombX = 0, tombZ = 0, used = 0;
  for (let i = circle.from + 10; i <= circle.to - 10; i++) {                                   // each sample points at the center; average them
    const h = heading(i), radius = 1 / bend(i);
    tombX += pos[i * 3] + h.rx * radius;
    tombZ += pos[i * 3 + 2] + h.rz * radius;
    used++;
  }
  tombX /= used;
  tombZ /= used;
  // The rider's best look at the tomb is from the top of the lift hill and the
  // big drop, which comes down to the start of the circle. Turn the tomb so
  // that one corner points that way (a pyramid looks best corner-on), and
  // float the label over that corner.
  const tombUx = pos[circle.from * 3] - tombX, tombUz = pos[circle.from * 3 + 2] - tombZ, tombAway = Math.hypot(tombUx, tombUz);
  const tombFaces = Math.atan2(tombUx, tombUz) - Math.PI / 4;
  const tombLabel = [tombX + tombUx / tombAway * 56, 38, tombZ + tombUz / tombAway * 56];
  land(kinds.tomb, tombZone, tombX, tombZ, tombFaces, 64, tombLabel);
  watch(townStart - 150, townStart + 30, tombX, tombZ, tombFaces, 76, TOMB_TOP);               // seen from afar, before the lift hill

  // The look at the tomb. As the cart comes over the top of the lift hill,
  // main.js turns the camera toward the tomb for a few seconds, far enough to
  // fit all of it and its label into the picture. This tells main.js what must
  // fit: the tomb's outline, and the point its label floats from. (WHEN the
  // camera looks is worked out in sight.js.)
  const tombLook = {
    x: tombX, z: tombZ,
    outline: tombOutline(tombX, tombZ, tombFaces),
    label: tombLabel,
  };
  // (The tomb's ground is everything inside the circle of track: nothing else stands there.)

  // A gateway stands across the finish line. It goes up first, so that the
  // town leaves room for it.
  gateway(sampleAt(track.finishDistance));

  // Tall houses close beside the track, wherever the track is low enough for
  // them to stand over it.
  for (let d = townStart + 20; d < track.length - 20; d += 13 + 6 * random()) {
    for (const side of [-1, 1]) {
      const i = sampleAt(d + (side > 0 ? 6 : 0));
      const tall = 0.85 + 0.45 * random();
      if (random() < 0.2 || 26 * tall < pos[i * 3 + 1] + 6) continue;
      const nearFace = clearOut(i, 14, side, 11 + 9 * random(), 34);
      if (nearFace === null) continue;
      const [x, z] = beside(i, side, nearFace + 6);
      if (onLandmark(x, z, 0) || !staysClear(x, z, 8, 28 * tall) || hidesLandmark(x, z, 8, 28 * tall) || !claim(x, z, 18)) continue;
      put(kinds.tower, i, x, z, facingTrack(i, side) + (random() - 0.5) * 0.4, { tall });
    }
  }

  // The rest of the town: low houses, further out. From the track most of them
  // are seen over the rail or between the tall houses; from the top of the
  // lift hill the rider looks down on all of them.
  for (let i = sampleAt(townStart + 10); i < count - 4; i += 5) {
    for (const side of [-1, 1]) {
      for (const [near, far, chance] of [[18, 36, 0.3], [38, 62, 0.4], [64, 88, 0.25]]) {
        if (random() > chance) continue;
        const out = lerp(near, far, random());
        const tall = 0.8 + 0.6 * random();
        const [x, z] = beside(i, side, out);
        if (onLandmark(x, z, 0) || !staysClear(x, z, 7, 9.5 * tall) || !claim(x, z, 15)) continue;
        put(kinds.house, i, x, z, Math.round(random() * 4) * Math.PI / 2 + (random() - 0.5) * 0.3, { tall });
      }
    }
  }

  return { landmarks, tombLook };
}

// =============================================================================
// 3. DRAW — and 4. STAY OUT OF THE WAY
// =============================================================================
// `look` comes from content.js by way of main.js:
//   colors : the world colors, as THREE.Color objects
//   labels : the name to float above each zone's landmark, in ride order
export class Scenery {
  constructor(scene, track, sight, look) {
    this.scene = scene;

    // --- The shapes, one of each kind ------------------------------------------
    const c = look.colors;
    const shapes = {
      shelf: shelfShape(c), wall: wallShape(c), gate: gateShape(c), manuscript: manuscriptShape(c),
      saltStack: saltStackShape(c), goldPile: goldPileShape(c), awning: awningShape(c), stall: stallShape(c), camel: camelShape(c),
      boat: boatShape(c), water: waterShape(c), scale: scaleShape(c),
      house: houseShape(c), tower: towerShape(c), tomb: tombShape(c),
    };
    this.kinds = {};
    for (const [name, shape] of Object.entries(shapes)) {
      this.kinds[name] = { name, geometry: shape.builder.build(), solids: shape.solids, pieces: [], mesh: null, landmark: false };
    }

    // --- Where they all stand ---------------------------------------------------
    const { landmarks: placed, tombLook } = layOut(track, sight, this.kinds);
    this.tombLook = tombLook;                               // for main.js: what the camera looks at from the top of the lift hill

    // --- The order things are painted in -------------------------------------------
    // Every frame is painted in this order. (Three.js calls it renderOrder:
    // lower numbers are painted first.)
    //   -3  the sky                                  (set in main.js)
    //   -2  scenery and landmarks                    (set here)
    //    0  the ground and the track                 (nothing set: 0 is the usual turn)
    //    1  the landmarks' labels                    (set here)
    //    2  gold, salt and obstacles                 (set in items.js)
    //    3  the front of the cart                    (set in main.js)
    // A label is painted straight on top of whatever is already there, so it
    // can be read even while shelves stand in front of its landmark. But the
    // gold, the salt and the obstacles are painted after it: a label can never
    // cover any of them.
    const PAINT_SCENERY = -2, PAINT_LABELS = 1;

    // --- The three landmarks ------------------------------------------------------
    // Each is a single mesh with a material of its own, because landmarks are
    // drawn differently from everything else: they can be seen from much
    // further off, as pale shapes in the haze (see update).
    this.landmarks = placed.map(({ kind, zone, x, z, label }) => {
      const mesh = new THREE.Mesh(kind.geometry, new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }));
      mesh.matrix.fromArray(kind.pieces[0].matrix);
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = PAINT_SCENERY;
      mesh.visible = false;
      scene.add(mesh);
      kind.landmark = true;

      // Its floating label: a flat card that always turns to face the camera.
      // (Three.js normally paints anything see-through last of all, which
      // would put the label on top of the obstacles. `transparent: false`
      // gives the label its proper turn in the order above, and
      // CustomBlending keeps it see-through all the same.)
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: labelPicture(look.labels[zone], c.labelText.getStyle(), c.labelPanel.getStyle()),
        transparent: false,
        blending: THREE.CustomBlending,
        depthTest: false,
        depthWrite: false,
        fog: false,
      }));
      sprite.center.set(0.5, 0);                            // hold it by the middle of its bottom edge
      sprite.renderOrder = PAINT_LABELS;
      sprite.visible = false;
      scene.add(sprite);
      return { mesh, sprite, x, z, anchor: new THREE.Vector3(label[0], label[1], label[2]) };
    });
    this.seen = new THREE.Vector3();                        // scratch space, reused every frame
    this.right = new THREE.Vector3();
    this.up = new THREE.Vector3();

    // --- One instanced mesh for every other kind -----------------------------------
    // Each is a pool with room for every copy of its kind, but only the copies
    // in nearby chunks are ever switched on (see fill).
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    const shade = new THREE.Color();
    for (const kind of Object.values(this.kinds)) {
      if (kind.landmark) continue;
      kind.mesh = new THREE.InstancedMesh(kind.geometry, material, Math.max(kind.pieces.length, 1));
      kind.mesh.setColorAt(0, shade.setScalar(1));          // makes room for a shade per copy
      kind.mesh.frustumCulled = false;                      // its copies are spread far and wide; always draw it
      kind.mesh.matrixAutoUpdate = false;
      kind.mesh.renderOrder = PAINT_SCENERY;
      kind.mesh.count = 0;
      kind.mesh.visible = false;
      scene.add(kind.mesh);
    }

    // --- Streaming -----------------------------------------------------------------
    // The same chunks as the track. Nothing is built or thrown away when a
    // chunk comes or goes: the pools are simply refilled from the chunks that
    // are now within reach.
    const perChunk = Math.round(TRACK.chunkLength / track.spacing);
    const chunkCount = Math.ceil((track.count - 1) / perChunk);
    const centers = new Float32Array(chunkCount * 3);
    for (let chunk = 0; chunk < chunkCount; chunk++) {
      const middle = Math.min(chunk * perChunk + Math.floor(perChunk / 2), track.count - 1);
      centers[chunk * 3] = track.pos[middle * 3];
      centers[chunk * 3 + 1] = track.pos[middle * 3 + 1];
      centers[chunk * 3 + 2] = track.pos[middle * 3 + 2];
    }
    this.changed = true;
    this.density = 1;
    this.streamer = new ChunkStreamer({
      centers,
      build: (index) => { this.changed = true; return index; },
      dispose: () => { this.changed = true; },
    });

    // --- For sight.js: every solid box of every copy, in world space ---------------
    // Each box: its middle (x, y, z), half its size along its own three
    // directions, how it is turned (cosine and sine), and a radius that
    // encloses it (for a quick "nowhere near" test).
    const boxes = [];
    const standing = new THREE.Matrix4(), middle = new THREE.Vector3();
    for (const kind of Object.values(this.kinds)) {
      for (const { matrix } of kind.pieces) {
        standing.fromArray(matrix);                         // where this copy stands, which way it faces, and its size
        const scaleX = Math.hypot(matrix[0], matrix[2]), scaleY = matrix[5], scaleZ = Math.hypot(matrix[8], matrix[10]);
        const cos = matrix[0] / scaleX, sin = -matrix[2] / scaleX;
        for (const [minX, maxX, minY, maxY, minZ, maxZ] of kind.solids) {
          middle.set((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2).applyMatrix4(standing);
          const hx = (maxX - minX) / 2 * scaleX, hy = (maxY - minY) / 2 * scaleY, hz = (maxZ - minZ) / 2 * scaleZ;
          boxes.push(middle.x, middle.y, middle.z, hx, hy, hz, cos, sin, Math.hypot(hx, hy, hz));
        }
      }
    }
    this.boxes = new Float32Array(boxes);
  }

  // Call every frame: switch on the scenery within `viewDistance` of the camera.
  // `density` runs from 0 to 1: at 1 every copy is shown; lower values thin
  // the scenery out (landmarks, walls, gateways and the river always stay).
  // `hudReach` says how far down the picture the HUD comes, measured the way
  // LABEL_CEILING is (1 = the top edge, 0 = the middle). Labels stay below it.
  // On an upright phone the HUD is a small part of a tall picture and
  // LABEL_CEILING is the lower of the two; on a phone held sideways the
  // picture is short, the HUD comes further down it, and the labels make room.
  // `labels` is false to draw the world without its floating labels (main.js
  // does that for the picture behind the Paused screen).
  update(camera, viewDistance, density, hudReach = LABEL_CEILING, labels = true) {
    const ceiling = Math.min(LABEL_CEILING, hudReach);
    const cameraPosition = camera.position;
    this.streamer.update(cameraPosition, viewDistance + SIDE_REACH);
    if (density !== this.density) {
      this.density = density;
      this.changed = true;
    }
    if (this.changed) this.fill();

    // Landmarks. Ordinary scenery fades into the fog and is gone by the edge of
    // the view. A landmark fades far more slowly, so the rider sees it coming
    // from a long way off: first a pale shape in the haze, then the real thing.
    // (Here the haze is mixed in by hand: the landmark's own colors are turned
    // down, and the same amount of the fog's color is added as a glow.)
    const fog = this.scene.fog;
    const reach = fog.far * LANDMARK_REACH;
    camera.updateMatrixWorld();                             // the labels below need to know exactly where the camera now is
    this.right.setFromMatrixColumn(camera.matrixWorld, 0);  // the directions that are "to the right" and "up" in the picture
    this.up.setFromMatrixColumn(camera.matrixWorld, 1);
    const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));   // half the picture's height, per meter of depth
    const halfWidth = halfHeight * camera.aspect;                            // …and half its width
    for (const { mesh, sprite, x, z, anchor } of this.landmarks) {
      const distance = Math.hypot(x - cameraPosition.x, z - cameraPosition.z);
      mesh.visible = distance < reach;
      if (mesh.visible) {
        const haze = clamp((distance - fog.near) / (reach - fog.near), 0, 1);
        mesh.material.color.setScalar(1 - haze);
        mesh.material.emissive.copy(fog.color).multiplyScalar(haze);
      }

      // Its label. Where is the label's anchor point in the picture? seen.x is
      // meters to the right of the middle, seen.y meters above it, -seen.z meters ahead.
      const seen = this.seen.copy(anchor).applyMatrix4(camera.matrixWorldInverse);
      const ahead = -seen.z, side = ahead * halfWidth, top = ahead * halfHeight;
      // How close is it to being let go? 0 = in the picture, 1 = let go.
      const letGo = Math.max(
        (Math.abs(seen.x) / side - 1) / (LABEL_LETS_GO.sideways - 1),
        (seen.y / top - 1) / (LABEL_LETS_GO.up - 1),
      );
      // A label only shows while its anchor is in the upper half of the picture.
      // The middle of the picture is where the track ahead is; anything lower
      // than that is behind the track (as the tomb is, all the way up the lift
      // hill, until main.js turns the camera to look at it).
      const overTrack = seen.y / top;
      sprite.visible = labels && ahead > 1 && anchor.distanceTo(cameraPosition) < fog.far && letGo < 1 && overTrack > 0;
      if (!sprite.visible) continue;

      // It is sized by distance, so that it can be read from far off without
      // swelling up close… (and never wider than the picture itself, which the
      // smallest size would be when its landmark is very near on a narrow screen)
      const width = Math.min(clamp(ahead * LABEL_SIZE, LABEL_LIMITS[0], LABEL_LIMITS[1]), side * 1.9), height = width / 4;
      sprite.scale.set(width, height, 1);

      // …and it is kept whole and clear of the HUD: if it would run off one
      // side of the picture or up under the HUD, it slides back in. (It fades
      // out once its landmark is well out of the picture.)
      const room = Math.max(side * 0.96 - width / 2, 0);
      sprite.position.copy(anchor)
        .addScaledVector(this.right, clamp(seen.x, -room, room) - seen.x)
        .addScaledVector(this.up, Math.min(seen.y, top * ceiling - height) - seen.y);
      sprite.material.opacity = Math.min(
        clamp((fog.far - anchor.distanceTo(cameraPosition)) / (fog.far * 0.25), 0, 1),         // fading in through the haze
        clamp(1 - letGo, 0, 1),                                                                // fading out as it is let go
        clamp(overTrack / 0.06, 0, 1),                                                         // fading in as it rises over the track
      );
    }
  }

  // Refill every pool with the copies that belong to the chunks now within reach.
  fill() {
    this.changed = false;
    const alive = this.streamer.alive;
    const shade = new THREE.Color();
    for (const kind of Object.values(this.kinds)) {
      const mesh = kind.mesh;
      if (!mesh) continue;                                  // a landmark: not pooled
      let shown = 0;
      for (const piece of kind.pieces) {
        if (!alive.has(piece.chunk) || piece.rank > this.density) continue;
        mesh.instanceMatrix.array.set(piece.matrix, shown * 16);
        mesh.setColorAt(shown, shade.setScalar(piece.shade));
        shown++;
      }
      mesh.count = shown;
      mesh.visible = shown > 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  }

  // Does any scenery block the straight line from point A to point B?
  // (sight.js asks this for every line of sight it tests.)
  blocks(ax, ay, az, bx, by, bz) {
    const boxes = this.boxes;
    const mx = (ax + bx) / 2, my = (ay + by) / 2, mz = (az + bz) / 2;
    const halfLength = Math.hypot(bx - ax, by - ay, bz - az) / 2;
    for (let k = 0; k < boxes.length; k += 9) {
      // Nowhere near? Skip it.
      const reach = halfLength + boxes[k + 8];
      const ox = boxes[k] - mx, oy = boxes[k + 1] - my, oz = boxes[k + 2] - mz;
      if (ox * ox + oy * oy + oz * oz > reach * reach) continue;

      // See the line the way the box sees it: from its own middle, turned its own way.
      const cos = boxes[k + 6], sin = boxes[k + 7];
      const pax = ax - boxes[k], paz = az - boxes[k + 2], pbx = bx - boxes[k], pbz = bz - boxes[k + 2];
      const from = [pax * cos - paz * sin, ay - boxes[k + 1], pax * sin + paz * cos];
      const to = [pbx * cos - pbz * sin, by - boxes[k + 1], pbx * sin + pbz * cos];

      // The line is inside the box wherever it is inside all three pairs of faces at once.
      let enters = 0, leaves = 1;
      for (let axis = 0; axis < 3 && enters <= leaves; axis++) {
        const size = boxes[k + 3 + axis], start = from[axis], travel = to[axis] - from[axis];
        if (Math.abs(travel) < 1e-9) {
          if (Math.abs(start) > size) enters = 2;           // runs alongside, outside these two faces: a miss
        } else {
          const one = (-size - start) / travel, other = (size - start) / travel;
          enters = Math.max(enters, Math.min(one, other));
          leaves = Math.min(leaves, Math.max(one, other));
        }
      }
      if (enters <= leaves) return true;
    }
    return false;
  }
}

// A landmark's label: its name in bold on a dark rounded panel, drawn once
// onto a small canvas and used as the picture on a sprite.
function labelPicture(words, textColor, panelColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const pen = canvas.getContext('2d');
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

  // Shrink the lettering until the words fit the panel.
  let size = 132;
  do {
    size -= 4;
    pen.font = `800 ${size}px ${FONT}`;
  } while (pen.measureText(words).width > canvas.width - 120 && size > 40);

  // The panel: a rectangle with rounded corners. (Drawn corner by corner,
  // because older phones do not have a ready-made rounded rectangle.)
  const left = 8, top = 28, right = canvas.width - 8, bottom = canvas.height - 28, corner = 56;
  pen.fillStyle = panelColor;
  pen.globalAlpha = 0.82;
  pen.beginPath();
  pen.moveTo(left + corner, top);
  pen.arcTo(right, top, right, bottom, corner);
  pen.arcTo(right, bottom, left, bottom, corner);
  pen.arcTo(left, bottom, left, top, corner);
  pen.arcTo(left, top, right, top, corner);
  pen.closePath();
  pen.fill();

  pen.globalAlpha = 1;
  pen.fillStyle = textColor;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillText(words, canvas.width / 2, canvas.height / 2 + 4);

  const picture = new THREE.CanvasTexture(canvas);
  picture.colorSpace = THREE.SRGBColorSpace;
  return picture;
}
