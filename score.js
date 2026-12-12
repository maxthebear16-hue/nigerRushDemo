// =============================================================================
// score.js — the rules of the game
// File version: 5   (Do not change this line. index.html reads it, to tell you
//                    if an older copy of this file has been left on the site.)
// =============================================================================
// Pure arithmetic: no graphics and no screen. main.js tells it what happened
// ("picked up gold", "hit an obstacle", "a zone just finished") and it keeps
// the numbers:
//
//   SCORE    every pickup is worth points, multiplied by the streak multiplier
//   STREAK   pickups in a row without hitting anything raise the multiplier
//   SCALE    gold goes on one side, salt on the other. The scale is LEVEL while
//            the two sides weigh nearly the same
//   JAR      the candy jar: every pickup that lands while the scale is level
//            puts a candy in it; a crash spills some. A full jar at the finish
//            line wins (real candy, at the booth)
//   BONUSES  finish a zone with the scale well loaded and level for a balance
//            bonus, and without hitting anything for a clean-zone bonus
//
//   final score = pickup points + balance bonuses + clean-zone bonuses
//   win         = the jar holds at least RULES.jarToWin at the finish line
//
// To retune the game, change the numbers in RULES. Nothing else needs to change:
// the words on screen that mention these numbers read them from here.
//
// At the bottom of the file is the TALLY: the jar count of every finished ride,
// remembered on this device, to help choose the number that wins.
// =============================================================================

export const RULES = {
  // --- THE CANDY RULE: the three numbers that decide who wins -----------------
  // (A prize rule for the booth. None of this is history.)
  levelWithin: 8,                       // the scale is LEVEL while the gold's weight and the salt's weight are within this of each other (exactly 8 apart still counts)
  jarSpill: 30,                         // a crash spills this many candies out of the jar (it never goes below 0)
  jarToWin: 170,                        // to win, the jar must hold at least this many at the finish line

  // What a pickup is worth, before the multiplier.
  points: { gold: 10, salt: 50 },

  // What a pickup weighs on the scale. Salt is rarer, so one slab of salt
  // weighs as much as five pieces of gold. (A game rule, not a historical one.)
  weight: { gold: 1, salt: 5 },

  // Streak: every 8 pickups in a row raises the multiplier by one, up to x5.
  // Skipping a pickup does NOT break the streak; only hitting an obstacle does.
  pickupsPerStep: 8,
  topMultiplier: 5,

  // Bonuses, awarded as each zone ends.
  balanceBonus: 500,                    // the scale was level (the same meaning of level as above)
  nearBonus: 250,                       // the scale was nearly level: the two sides within twice levelWithin
  balanceBonusTimes: [1, 2, 1],         // zone by zone: the Salt and Gold Scale zone (the second) doubles it
  cleanBonus: 500,                      // nothing was hit in the zone

  // An empty scale is perfectly level, but that should not win a balance
  // bonus. The scale must hold at least this share of all the gold and salt in
  // the zone (by weight) before it can earn one. (The candy jar does not care
  // about this: a pickup on a level scale is a candy, however little is on it.)
  leastShare: 0.6,

  // The tip on the end screen for a player who did not win. A reason is named
  // (too much gold, too much salt, crashes) only if it cost at least this share
  // of the candies the player was short by; otherwise the tip is simply to
  // collect more.
  tipNeedsShare: 0.25,
};

export class Score {
  constructor() {
    this.reset();
  }

  // A brand new ride. `firstAvailable` says how much the first zone holds.
  reset(firstAvailable) {
    this.total = 0;                     // the score shown in the HUD
    this.streak = 0;                    // pickups since the last obstacle hit
    this.pickupPoints = 0;              // the three parts the total is made of…
    this.balancePoints = 0;
    this.cleanPoints = 0;
    this.collected = { gold: 0, salt: 0 };   // how many of each were picked up
    this.hits = 0;                      // obstacles hit in the whole ride
    this.zoneResults = [];              // what happened in each finished zone

    // The candy jar. It is not emptied between zones: it runs the whole ride.
    this.jar = 0;                       // candies in the jar right now
    this.jarBest = 0;                   // the most it has held this ride
    // Why candies were NOT earned, for the tip on the end screen:
    //   gold  : pickups that did not count because the gold side was too heavy
    //   salt  : pickups that did not count because the salt side was too heavy
    //   crash : candies spilled by crashes
    this.lost = { gold: 0, salt: 0, crash: 0 };
    this.beginZone(firstAvailable);
  }

  // Every zone starts with an empty scale and a clean record. `available`
  // says how much the zone holds: { gold: how many, salt: how many }.
  beginZone(available = { gold: 0, salt: 0 }) {
    this.pan = { gold: 0, salt: 0 };    // weight on each side of the scale
    this.zoneHits = 0;
    this.zoneWeight = available.gold * RULES.weight.gold + available.salt * RULES.weight.salt;
  }

  // x1, x2 … x5
  get multiplier() {
    return Math.min(RULES.topMultiplier, 1 + Math.floor(this.streak / RULES.pickupsPerStep));
  }

  // How far along the way to the next multiplier, from 0 to 1 (for the HUD's little bar).
  get stepProgress() {
    if (this.multiplier >= RULES.topMultiplier) return 1;
    return (this.streak % RULES.pickupsPerStep) / RULES.pickupsPerStep;
  }

  // How much heavier the gold side is than the salt side (negative: salt is heavier).
  get difference() {
    return this.pan.gold - this.pan.salt;
  }

  // THE one meaning of "level": the two sides within RULES.levelWithin of each other.
  get level() {
    return Math.abs(this.difference) <= RULES.levelWithin;
  }

  // Which side is too heavy: 'gold', 'salt', or null while the scale is level.
  get heavy() {
    if (this.level) return null;
    return this.difference > 0 ? 'gold' : 'salt';
  }

  // For drawing the scale: which way the beam leans, and how far.
  // -1 (salt side right down) … 0 (dead level) … +1 (gold side right down).
  // While the scale is level the beam only stirs (it reaches 0.3 at the very
  // edge of level). The moment the scale stops being level the beam drops to
  // 0.6, so level and tipped can be told apart at a glance, and it goes on
  // down to 1 as the heavy side gets heavier.
  get tilt() {
    const difference = this.difference, apart = Math.abs(difference), within = RULES.levelWithin;
    if (apart <= within) return 0.3 * difference / within;
    return Math.sign(difference) * (0.6 + 0.4 * Math.min(1, (apart - within) / (within * 2)));
  }

  // Has the jar reached the number that wins? (At the finish line, this is "won".)
  get jarFull() {
    return this.jar >= RULES.jarToWin;
  }

  // For a player who did not win: what cost them the most candy? Returns
  // 'gold' (too much gold tipped the scale), 'salt' (too much salt did),
  // 'crash' (crashes spilled it) or 'more' (none of those: they simply needed
  // to collect more).
  get tip() {
    const short = RULES.jarToWin - this.jar;                // how many candies short of winning
    let worst = 'more', most = 0;
    for (const reason of ['gold', 'salt', 'crash']) {
      if (this.lost[reason] > most) {
        most = this.lost[reason];
        worst = reason;
      }
    }
    return most >= short * RULES.tipNeedsShare ? worst : 'more';
  }

  // How far along the scale is to holding enough to count, from 0 to 1 (for
  // the little bar under the HUD's scale).
  get load() {
    const needed = RULES.leastShare * this.zoneWeight;
    if (needed <= 0) return 1;
    return Math.min(1, (this.pan.gold + this.pan.salt) / needed);
  }

  // Has enough been collected in this zone for the scale to count?
  get loaded() {
    return this.load >= 1;
  }

  // What the scale would earn if the zone ended now:
  // 'light' (too little collected to count), 'balanced' (level), 'near'
  // (nearly level: within twice levelWithin) or 'tipped'.
  get balance() {
    if (!this.loaded) return 'light';
    if (this.level) return 'balanced';
    if (Math.abs(this.difference) <= RULES.levelWithin * 2) return 'near';
    return 'tipped';
  }

  // The cart picked something up. `kind` is 'gold' or 'salt'.
  // Returns the points it earned.
  collect(kind) {
    const earned = RULES.points[kind] * this.multiplier;
    this.streak += 1;
    this.total += earned;
    this.pickupPoints += earned;
    this.collected[kind] += 1;
    this.pan[kind] += RULES.weight[kind];

    // The candy rule. The pickup has landed on the scale; if the scale is level
    // NOW, it puts a candy in the jar. If not, note which side was too heavy.
    if (this.level) {
      this.jar += 1;
      this.jarBest = Math.max(this.jarBest, this.jar);
    } else {
      this.lost[this.heavy] += 1;
    }
    return earned;
  }

  // The cart hit an obstacle: the streak starts again from nothing, and some
  // candy spills out of the jar. Returns how many candies were spilled.
  hit() {
    this.streak = 0;
    this.hits += 1;
    this.zoneHits += 1;
    const spilled = Math.min(this.jar, RULES.jarSpill);
    this.jar -= spilled;
    this.lost.crash += spilled;
    return spilled;
  }

  // A zone just ended: hand out its bonuses, then empty the scale for the next
  // zone (`nextAvailable` says how much that one holds).
  // Returns what was earned, so the screen can announce it.
  finishZone(zoneIndex, nextAvailable) {
    const balance = this.balance;
    const times = RULES.balanceBonusTimes[zoneIndex] || 1;
    let balanceBonus = 0;
    if (balance === 'balanced') balanceBonus = RULES.balanceBonus * times;
    if (balance === 'near') balanceBonus = RULES.nearBonus * times;
    const cleanBonus = this.zoneHits === 0 ? RULES.cleanBonus : 0;

    this.total += balanceBonus + cleanBonus;
    this.balancePoints += balanceBonus;
    this.cleanPoints += cleanBonus;

    const result = { zone: zoneIndex, balance, balanceBonus, cleanBonus, hits: this.zoneHits };
    this.zoneResults.push(result);
    this.beginZone(nextAvailable);
    return result;
  }
}

// =============================================================================
// THE TALLY: every finished ride's jar count, remembered on this device
// =============================================================================
// A tuning aid for the booth, not part of the game. Let ten or more people play
// on one device, then read the tally in the debug readout (?debug=1): how many
// rides, how many of them won, and the jar count that the top fifth of rides
// reached. If only about 1 player in 5 should win, that last number is what
// RULES.jarToWin should be.
//
// The counts are kept in the browser's own storage ("localStorage"), so they
// survive closing the page. Some browsers refuse storage (private browsing, for
// one). Every use of it is therefore wrapped in try/catch: if storage is
// refused the game plays exactly as usual, and the tally simply lasts only
// until the page is closed.
const TALLY_KEY = 'songhai-ride-candy-jars';
const TALLY_KEEPS = 500;                // remember at most this many rides (the newest)

let jars = null;                        // the list of jar counts; read from storage the first time it is needed

function readTally() {
  if (jars !== null) return jars;
  jars = [];
  try {
    const saved = JSON.parse(window.localStorage.getItem(TALLY_KEY));
    if (Array.isArray(saved)) jars = saved.filter((count) => Number.isFinite(count) && count >= 0).slice(-TALLY_KEEPS);
  } catch (error) {
    // No storage, or something unreadable in it: start an empty tally.
  }
  return jars;
}

function saveTally() {
  try {
    window.localStorage.setItem(TALLY_KEY, JSON.stringify(jars));
  } catch (error) {
    // Storage refused or full. The tally still works until the page is closed.
  }
}

export const tally = {
  // A ride just finished with this many candies in the jar.
  add(jar) {
    readTally().push(jar);
    if (jars.length > TALLY_KEEPS) jars = jars.slice(-TALLY_KEEPS);
    saveTally();
  },

  // Forget every ride (the Clear button in the debug readout).
  clear() {
    jars = [];
    try {
      window.localStorage.removeItem(TALLY_KEY);
    } catch (error) {
      // Nothing was stored, so there is nothing to remove.
    }
  },

  // What the debug readout shows:
  //   rides    : how many rides have finished on this device
  //   wins     : how many of them would win with today's RULES.jarToWin
  //   topFifth : the jar count that the best fifth of those rides reached
  //              (with 10 rides: the second-best ride's jar). null before any ride.
  summary() {
    const counts = readTally().slice().sort((a, b) => b - a);          // best first
    const rides = counts.length;
    return {
      rides,
      wins: counts.filter((count) => count >= RULES.jarToWin).length,
      topFifth: rides > 0 ? counts[Math.ceil(rides / 5) - 1] : null,
    };
  },
};
