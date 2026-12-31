/** Every number of the rules that does not belong to a weapon. From docs/rules.md, change both. Metres, seconds, radians. */
const DEG = Math.PI / 180;

export const STEPS_PER_SECOND = 60;
export const STEP = 1 / STEPS_PER_SECOND;

export const MAX_PEOPLE = 8;
/** Up to so many people play in the small arena */
export const SMALL_PEOPLE = 4;
export const SMALL = { width: 17, height: 9.5625 };
export const LARGE = { width: 23, height: 12.9375 };

/** Width by height. When all play at one screen the arena has the shape of the screen, with the same area, from 4:3 to the widest screens
 * that are sold as 21:9 (3440 x 1440 is 2.39). hair: what is so close to 16:9 is 16:9. */
export const SHAPE = { usual: 16 / 9, least: 4 / 3, most: 2.4, hair: 0.001 };

export const RADIUS = 0.4;
/** Nothing in the hands. What a weapon or a raised shield makes of it stands in weapons.ts. */
export const WALK = 4.8;

/** How fast somebody turns, per second: on their feet, while blocking. In the active time of a strike and after it not at all. */
export const TURN = { free: 1100 * DEG, raise: 540 * DEG };
/** What is left of the speed while striking, throwing, and blocking without a shield. Behind one the shield says it. */
export const SLOWED = { strike: 0.4, throw: 0.6, block: 0.35 };
/** What is left of the speed to the side of where one looks, and backwards. In between it changes evenly, see `pace` in fighter.ts. */
export const ASKEW = { side: 0.85, back: 0.65 };
/** m/s per second: feet that want somewhere, and a body that was pushed, or stands behind a block */
export const GRIP = { feet: 60, slide: 20 };
/** Metres between two feet */
export const STRIDE = 1.1;
/** How far two who stand in each other are moved apart in one step, each */
export const APART = 0.12;
/** The same for two who get up from each other: as slowly as they get up, and in time even if only one of them has room */
export const APART_UP = 0.034;

export const ROLL = { time: 0.45, far: 2.6, low: 0.32, again: 0.4 };
/** Pressed so much too early still counts: strike, roll, throw */
export const EARLY = 0.12;
/** Catching and perfect blocks need a button that was left alone for so long before: nobody gets them by hammering */
export const REST = 0.4;
/** The next strike within this time belongs to the same row */
export const ROW = 0.5;
/** Where a hand picks something up, from the middle of the gladiator, on all sides */
export const PICKUP_REACH = 1.5;
/** ahead: so much further where one runs or looks. early: a press waits so long for something to come into reach. swap: held for so long it takes what needs a full hand.
 * near: a button on the screen is shown from here on. */
export const PICKUP = { ahead: 0.4, early: 0.4, swap: 0.33, near: 3.5 };
/** Seconds from lowering a shield to the first strike */
export const LOWER = 0.15;
/** For so much of that it is still up and stops a blow, as one sees it */
export const STILL_UP = 0.07;

/** So many punches within so many seconds knock down */
export const PUNCHES = { count: 3, within: 1.5 };
/** A strike that would be there so many seconds later still meets the one of the other: whoever is a hair quicker has not won yet */
export const CLASH = 0.08;
/** How long somebody staggers after what */
export const STAGGER = { fist: 0.15, clash: 0.2, blocked: 0.42, torn: 0.4, broken: 0.5, perfect: 0.6, stone: 0.35 };
/** m/s with which somebody is pushed by what */
export const PUSH = { fist: 4, clash: 3, block: 2, held: 3, down: 5, dead: 4 };

/** Seconds until something light leaves the hand, and after a throw. Others take longer: Weapon.throw.windup. */
export const THROW = { windup: 0.16, recover: 0.22 };

/** Turns per second of what turns in the air */
export const TURNS = 3;
export const FLIGHT = {
  steerAngle: 35 * DEG,                             // to each side
  steerFar: 10,
  steerSpeed: 80 * DEG,                             // per second
  faster: 1.08,                                     // with every edge
  fastest: 24,
  edges: 5,                                         // then it comes down
  comesDown: 3,                                     // within so many metres
  height: 1.2,                                      // chest
  radius: 0.12,
};
/** So long before something arrives */
export const CATCH = 0.08;
export const PERFECT = 0.10;
/** The whole angle in front in which fists or a weapon stop a fist. A shield has its own, in weapons.ts. */
export const GUARD_ARC = 90 * DEG;
/** The whole angle in front in which a hand catches */
export const CATCH_ARC = 140 * DEG;
/** Sent back by a perfect block: so much faster */
export const BACK = 1.25;
/** What does not fly any more: how long it falls, how fast after a wall, a body, a strike (m/s), out of a hand (m/s) */
export const FALL = { time: 0.35, wall: 0.3, body: 0.15, struck: 9, hand: 1.6 };

/** Long enough for somebody close by to come, aim and jump on */
export const DOWN = 2.6;
/** Whoever is down can roll away after so many seconds, and is up with it */
export const ROLL_UP = 1.4;
export const GETUP = 0.4;
/** The throw forward onto the ground: always as far, in the time. near: whoever lies so near to where one lands is met. missed: so long one lies there oneself. off: getting up from somebody. */
export const JUMP = { far: 1.6, time: 1 / 3, near: 0.9, missed: 0.7, off: 0.5 };
/** slide: until one sits right on them. stays: whoever hammers on the button does not get up again at once. */
export const PIN = { every: 0.35, kills: 6, longest: 6, slide: 0.1, stays: 0.25 };

export const RISE = 2.5;
/** first: a shield for everybody, a blade for everybody, something heavy in the middle. heavy: the share of heavy things later. ahead: a later box stands there so long before it opens. */
export const BOXES = { first: [3, 9, 14], later: 24, every: 8, heavy: 0.35, ahead: 2.5 };
/**
 * A weapon comes up on a lift. Seconds: the leaves tremble (before), swing down into the shaft (opens), the platform comes up (up), and
 * then it can be taken. x, y: half of the hole. From the moment the leaves go down until it is there nobody stands in it: whoever does is
 * pushed off as it opens, `feet` from its edge and never by more than `push` metres in a step.
 */
export const LIFT = { before: 1, opens: 0.4, up: 1, x: 0.72, y: 0.42, feet: 0.3, push: 0.12 };
/** From the stands: how long the shadow is there, and how long until the next one */
export const STONE = { shadow: 0.8, first: 2, radius: { stone: 0.35, spear: 0.2 } };
/** Seconds in which nothing hits somebody whose device has just gone. The pause comes after about one. */
export const SAFE = 1.5;
/** The dead throw one so often: four people or fewer, and with every one more sooner. Whoever was hit by one is spared for a while, so that the dead decide little. */
export const AGAIN = { four: 5, sooner: 0.5, spared: 4 };
/** Only two are left and nobody has met the other for so many seconds (after), and not before the first boxes are open: the edge closes. every: seconds between two spears, most: this share of both sides is closed after so many seconds (time). */
export const CLOSING = { after: 12, notBefore: 14, every: 0.8, time: 20, most: 0.6, beyond: 0.9 };
/** How fast the mark of the dead moves, m/s */
export const MARK = 9;
export const SPEARS_AFTER = 60;
/** Seconds between two at first, what is left of that after every second, never less than. beside: how many metres they miss at most. */
export const SPEARS = { every: 2.5, quicker: 0.95, least: 0.12, beside: 1.6 };
/** More does not lie around: first goes what lies beyond the closing edge, then the oldest stones */
export const MOST_THINGS = 24;
/** So many weapons on the open ground never go, else only fists would be left */
export const WEAPONS_STAY = 2;
/** After the last kill: how slow time is, and for how many real seconds. One through a whole number, see `slowOf` in src/net/stage.ts. */
export const LAST_KILL = { slow: 1 / 8, time: 2.6 };
export const ROUNDS_TO_WIN = 5;
