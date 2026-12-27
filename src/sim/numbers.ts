/** Every number of the rules that does not belong to a weapon. From docs/rules.md, change both. Metres, seconds, radians. */
const DEG = Math.PI / 180;

export const STEPS_PER_SECOND = 60;
export const STEP = 1 / STEPS_PER_SECOND;

export const MAX_PEOPLE = 8;
/** Up to so many people play in the small arena */
export const SMALL_PEOPLE = 4;
export const SMALL = { width: 20, height: 11.25 };
export const LARGE = { width: 28, height: 15.75 };

export const RADIUS = 0.4;
/** Nothing in the hands. What a weapon or a raised shield makes of it stands in weapons.ts. */
export const WALK = 4.5;

export const ROLL = { time: 0.45, far: 2.6, low: 0.32, again: 0.55 };
/** Pressed so much too early still counts: strike, roll, throw */
export const EARLY = 0.12;
/** Where a hand picks something up, from the middle of the gladiator */
export const PICKUP_REACH = 1.1;

/** So many punches within so many seconds knock down */
export const PUNCHES = { count: 3, within: 1.5 };
/** How long somebody staggers after what */
export const STAGGER = { clash: 0.2, blocked: 0.3, torn: 0.4 };

/** Turns per second of what turns in the air */
export const TURNS = 3;
export const FLIGHT = {
  steerAngle: 35 * DEG,                             // to each side
  steerFar: 12,
  steerSpeed: 80 * DEG,                             // per second
  faster: 1.08,                                     // with every edge
  fastest: 24,
  edges: 5,                                         // then it comes down
  comesDown: 3,                                     // within so many metres
  height: 1.2,                                      // chest
};
/** So long before something arrives */
export const CATCH = 0.08;
export const PERFECT = 0.10;

export const DOWN = 1.2;
export const GETUP = 0.4;
export const JUMP = { reach: 1.2, time: 0.25, off: 0.5 };
export const PIN = { every: 0.35, kills: 8, longest: 6 };

export const RISE = 2.5;
export const BOXES = { first: [3, 7, 12], every: 8 };
/** From the stands: how long the shadow is there, and how long until the next one */
export const STONE = { shadow: 0.8, again: 5 };
export const SPEARS_AFTER = 60;
/** After the last kill: how slow time is, and for how many real seconds */
export const LAST_KILL = { slow: 0.12, time: 2.6 };
export const ROUNDS_TO_WIN = 5;
