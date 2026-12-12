// =============================================================================
// input.js — steering
// File version: 5   (Do not change this line. index.html reads it, to tell you
//                    if an older copy of this file has been left on the site.)
// =============================================================================
// This file turns three very different ways of steering into ONE number:
//
//     input.lean      -1 = hard left      0 = straight      +1 = hard right
//
// The rest of the game only ever reads input.lean. It never knows (or cares)
// whether that number came from tilting a phone, touching the screen, or
// pressing keys. That is what lets one game work on phones and laptops.
//
//   TILT      the phone's motion sensors (DeviceOrientation)
//   TOUCH     hold the left or right half of the screen (used when tilt is
//             denied or missing)
//   KEYBOARD  arrow keys or A / D (always available, for laptop demos)
// =============================================================================

// --- Tuning ------------------------------------------------------------------
const DEAD_ZONE_DEGREES = 3;     // tilts smaller than this count as "straight"
const FULL_LEAN_DEGREES = 25;    // tilt this far for full lean
const TILT_SMOOTHING = 0.07;     // seconds; irons out shaky hands
const BUTTON_SMOOTHING = 0.10;   // seconds; keys and touches ramp up instead of snapping
const TILT_WAIT_MS = 800;        // how long to wait for the first sensor reading
const CALIBRATION_WINDOW_MS = 400;   // "straight" is the average tilt over these last moments

const DEGREES_TO_RADIANS = Math.PI / 180;
const RADIANS_TO_DEGREES = 180 / Math.PI;

// --- Tilt state --------------------------------------------------------------
// 'idle'        haven't asked for the sensor yet
// 'asking'      the permission request is in progress
// 'waiting'     listening, but no reading has arrived yet
// 'active'      readings are arriving: tilt steering is on
// 'denied'      the player (or the browser) said no
// 'unavailable' this device has no usable motion sensor
let tiltState = 'idle';
let tiltDegrees = 0;             // latest side-to-side tilt, + = right side lower
let hasReading = false;          // has the sensor reported anything yet?
let neutralDegrees = null;       // the tilt that counts as "straight"; null = not calibrated yet
let calibrateOnNextReading = false;
const recentTilt = [];           // the last moments of readings, each { time, degrees }, for calibration
let waitTimer = 0;

// --- Keyboard and touch state --------------------------------------------------
let keyLeft = false, keyRight = false;
const pointers = new Map();      // every finger (or mouse button) held down → its x position

// Does this device use a finger as its main pointer? (Phones and tablets do.)
const fingerDevice = window.matchMedia('(pointer: coarse)').matches;

export const input = {
  lean: 0,                // THE output. Everything else in this file exists to set it.
  mode: fingerDevice ? 'touch' : 'keyboard',    // 'tilt' | 'touch' | 'keyboard' (for on-screen hints)
  tiltDenied: false,      // true if the player refused motion access
  sensitivity: 1,         // 1 = normal. 2 = half as much tilt needed. (Settings slider, Stage E)
  onModeChange: null,     // main.js sets this to hear when the steering method changes

  // Start listening for keys and touches. `surface` is the element the player
  // touches to steer (the game canvas).
  attach(surface) {
    // ---- keyboard ----
    window.addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;    // leave browser shortcuts alone
      if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') {
        keyLeft = true;
        event.preventDefault();
      } else if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') {
        keyRight = true;
        event.preventDefault();
      }
    });
    window.addEventListener('keyup', (event) => {
      if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') keyLeft = false;
      if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') keyRight = false;
    });
    // If the window loses focus mid-press, the "key up" never arrives. Let go of everything.
    window.addEventListener('blur', releaseEverything);
    document.addEventListener('visibilitychange', releaseEverything);

    // ---- touch (and mouse) ----
    // Pointer events cover fingers, mice and pens with one set of listeners.
    surface.addEventListener('pointerdown', (event) => {
      pointers.set(event.pointerId, event.clientX);
      // Keep receiving this finger's events even if it slides off the canvas.
      if (surface.setPointerCapture) {
        try { surface.setPointerCapture(event.pointerId); } catch (error) { /* harmless */ }
      }
    });
    surface.addEventListener('pointermove', (event) => {
      if (pointers.has(event.pointerId)) pointers.set(event.pointerId, event.clientX);
    });
    const release = (event) => pointers.delete(event.pointerId);
    surface.addEventListener('pointerup', release);
    surface.addEventListener('pointercancel', release);
  },

  // Ask for the phone's motion sensor.
  //
  // IMPORTANT: iPhones only show the "allow motion access?" prompt if this runs
  // directly inside a tap. main.js calls it first thing when Start is tapped.
  // The returned promise settles once the player has answered the prompt.
  async requestTilt() {
    if (tiltState !== 'idle') return;                  // already asked once; nothing to do
    tiltState = 'asking';

    if (typeof DeviceOrientationEvent === 'undefined') {
      settleWithoutTilt('unavailable');
      return;
    }

    // iOS 13+ requires asking. Android and desktop browsers have no such function.
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      let answer = 'denied';
      try {
        answer = await DeviceOrientationEvent.requestPermission();
      } catch (error) {
        // Thrown if it wasn't called from a tap, or the page isn't on HTTPS.
      }
      if (answer !== 'granted') {
        input.tiltDenied = true;
        settleWithoutTilt('denied');
        return;
      }
    }

    // Start listening. If no real reading shows up soon, there is no sensor
    // (a laptop, for example), so fall back to touch or keys.
    tiltState = 'waiting';
    window.addEventListener('deviceorientation', onDeviceOrientation);
    waitTimer = window.setTimeout(() => {
      if (tiltState === 'waiting') settleWithoutTilt('unavailable');
    }, TILT_WAIT_MS);
  },

  // Treat however the phone is being held RIGHT NOW as "straight".
  // Called when the ride starts, and by the Re-center button.
  calibrate() {
    // Average the last moments of readings, so one shaky reading (or the
    // jolt of tapping a button) doesn't skew it.
    const now = performance.now();
    let sum = 0, used = 0;
    for (const reading of recentTilt) {
      if (now - reading.time <= CALIBRATION_WINDOW_MS) {
        sum += reading.degrees;
        used++;
      }
    }
    if (used > 0) {
      neutralDegrees = sum / used;
    } else if (hasReading) {
      neutralDegrees = tiltDegrees;                    // phone held so still that nothing new arrived: the last reading is current
    } else {
      calibrateOnNextReading = true;                   // no readings yet: use the first one that arrives
    }
  },

  // The phone was just turned on its side, or back upright. The picture has
  // turned with it, so "left" and "right" now mean a different pair of the
  // phone's edges, and every reading taken before the turn describes a picture
  // that is no longer on screen. Forget them all, and forget what "straight"
  // was. Tilt then steers nothing until calibrate() is called again, and that
  // call can only use readings taken after the turn.
  // (main.js calls this when it sees the screen turn; see "Turning the phone" there.)
  forgetTilt() {
    recentTilt.length = 0;
    hasReading = false;
    neutralDegrees = null;
    calibrateOnNextReading = false;
    this.lean = 0;
  },

  // Called once per frame. Works out what the player is asking for, then moves
  // `lean` smoothly toward it.
  update(dt) {
    let target, smoothing;
    if (keyLeft || keyRight) {
      target = (keyRight ? 1 : 0) - (keyLeft ? 1 : 0);  // keys win whenever one is held
      smoothing = BUTTON_SMOOTHING;
    } else if (tiltState === 'active') {
      target = leanFromTilt();
      smoothing = TILT_SMOOTHING;
    } else {
      target = leanFromPointers();
      smoothing = BUTTON_SMOOTHING;
    }
    // Exponential smoothing: each frame, close a fraction of the remaining gap.
    // Using dt makes it behave the same at 30, 60 or 120 frames per second.
    const blend = 1 - Math.exp(-dt / smoothing);
    this.lean += (target - this.lean) * blend;
    // Once the player lets go and the lean has all but faded, stop it cleanly.
    if (target === 0 && Math.abs(this.lean) < 0.01) this.lean = 0;
  },

  // A one-line summary for the debug readout (add ?debug=1 to the page address).
  describe() {
    const neutral = neutralDegrees === null ? 'not set' : neutralDegrees.toFixed(1) + '°';
    return `${this.mode} (sensor: ${tiltState}) tilt ${tiltDegrees.toFixed(1)}° straight ${neutral}`;
  },
};

// --- Tilt: reading the sensor ------------------------------------------------
// The browser reports the phone's orientation as three angles. Two matter here:
//   beta  : front-to-back tilt  (0 = flat on a table, 90 = standing upright)
//   gamma : left-to-right tilt  (0 = level, + = right edge lower)
//
// Using gamma on its own goes haywire when the phone is held nearly upright
// (the angles flip around; this is called "gimbal lock"). So instead of
// trusting gamma, combine both angles to answer one simple question:
//
//     "How far below level is the RIGHT edge of the screen?"
//
// That answer stays smooth no matter how the phone is held: flat, upright, or
// anywhere between. The same formula works on iPhone and Android because both
// follow the same standard for beta and gamma.
function onDeviceOrientation(event) {
  // Browsers without a sensor send empty readings. Ignore anything that isn't a real number.
  if (!Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;

  const beta = event.beta * DEGREES_TO_RADIANS;
  const gamma = event.gamma * DEGREES_TO_RADIANS;

  // The direction of "down" (gravity) as the phone feels it:
  const downTowardRightEdge = Math.sin(gamma) * Math.cos(beta);
  const downTowardTopEdge = -Math.sin(beta);

  // If the screen is rotated (landscape), the screen's right side is a
  // different edge of the phone. The screen angle says which.
  const screenAngle = currentScreenAngle() * DEGREES_TO_RADIANS;
  const downTowardScreenRight =
    downTowardRightEdge * Math.cos(screenAngle) - downTowardTopEdge * Math.sin(screenAngle);

  // Turn that into an angle: 0 = level, +90 = right side pointing straight down.
  tiltDegrees = Math.asin(Math.max(-1, Math.min(1, downTowardScreenRight))) * RADIANS_TO_DEGREES;

  hasReading = true;

  // Remember the last moments of readings for calibrate().
  const now = performance.now();
  recentTilt.push({ time: now, degrees: tiltDegrees });
  while (recentTilt.length > 0 && now - recentTilt[0].time > CALIBRATION_WINDOW_MS) recentTilt.shift();

  if (calibrateOnNextReading) {
    neutralDegrees = tiltDegrees;
    calibrateOnNextReading = false;
  }

  // The first real reading proves the sensor works: switch to tilt steering.
  if (tiltState !== 'active') {
    window.clearTimeout(waitTimer);
    tiltState = 'active';
    announce('tilt');
  }
}

// How many degrees the screen is rotated from the phone's natural position
// (0 in portrait; 90 or 270 in landscape). Old iPhones use window.orientation.
function currentScreenAngle() {
  if (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === 'number') {
    return window.screen.orientation.angle;
  }
  if (typeof window.orientation === 'number') return window.orientation;
  return 0;
}

// Tilt → lean, with a dead zone in the middle and a cap at full lean.
function leanFromTilt() {
  if (neutralDegrees === null) return 0;                      // not calibrated yet: stay straight
  const offset = tiltDegrees - neutralDegrees;                // tilt relative to "straight"
  const beyondDeadZone = Math.abs(offset) - DEAD_ZONE_DEGREES;
  if (beyondDeadZone <= 0) return 0;
  const fullLean = Math.max(DEAD_ZONE_DEGREES + 2, FULL_LEAN_DEGREES / input.sensitivity);
  return Math.sign(offset) * Math.min(1, beyondDeadZone / (fullLean - DEAD_ZONE_DEGREES));
}

// Touch → lean. A finger on the left half means left, on the right half means
// right. One on each side cancels out.
function leanFromPointers() {
  const middle = window.innerWidth / 2;
  let left = false, right = false;
  for (const x of pointers.values()) {
    if (x < middle) left = true;
    else right = true;
  }
  return (right ? 1 : 0) - (left ? 1 : 0);
}

function releaseEverything() {
  keyLeft = false;
  keyRight = false;
  pointers.clear();
}

// Tilt isn't going to work. Remember why, and fall back to touch or keys.
// (If the sensor was merely slow and readings start arriving later, the
// listener above is still on, and tilt takes over at that point.)
function settleWithoutTilt(reason) {
  tiltState = reason;
  announce(fingerDevice ? 'touch' : 'keyboard');
}

// Tell the rest of the game which steering method is in use, so it can show
// the right hint to the player.
function announce(mode) {
  input.mode = mode;
  if (input.onModeChange) input.onModeChange(mode);
}
