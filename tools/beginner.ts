/**
 * Somebody on their first evening, on a phone, with thumbs on glass. For the measurements only: how often do they win against bots?
 * They see everybody else 0.35 to 0.5 s late, walk in eight rough directions, aim 20 to 30 degrees off (a phone has no stick for it:
 * they look where they walk, so whoever steps back turns their back), press for a strike too
 * early or too far away, roll rarely and late, forget their shield, and throw now and then because the thumb hit the wrong button.
 * They know the way around a wall and go where weapons lie, as everybody does after a round or two. Not one number comes from the bots.
 */
import { between, createRng, emptyInput, isOpen, numbers, random, strikeOf, wrapDelta, type Fighter, type Input, type Point, type Rng, type World } from '../src/sim';
import { firstOnTheWay } from '../src/sim/paths';

/** Seconds, radians, metres, and how often in a second */
const THUMBS = {
  late: [0.35, 0.5], off: [20, 30].map((d) => (d * Math.PI) / 180), steers: 0.25, aims: 0.6, thinks: 1.2,
  presses: 0.3, misjudges: [-0.4, 0.9], rolls: 0.15, slips: 1 / 20, shields: 0.35, jumps: 0.4,
} as const;
const DIRECTIONS = 8;

type Seen = Pick<Fighter, 'id' | 'x' | 'y' | 'state' | 'phase' | 'holds'>;
export interface Beginner { rng: Rng; late: number; seen: Seen[][]; foe: number; way: number; far: number; off: number; reach: number; shield: boolean; at: { steer: number; aim: number; think: number; press: number }; rolledFor: number }
export function createBeginner(seed: number): Beginner {
  const rng = createRng(seed);
  return { rng, late: Math.round(between(rng, ...THUMBS.late) * numbers.STEPS_PER_SECOND), seen: [], foe: -1, way: 0, far: 0, off: 0, reach: 0, shield: false, at: { steer: 0, aim: 0, think: 0, press: 0 }, rolledFor: 0 };
}

const steps = (seconds: number): number => Math.round(seconds * numbers.STEPS_PER_SECOND);
const isBlade = (kind: Fighter['holds'][0]): boolean => !!kind && kind !== 'stone' && !kind.includes('Shield');

/** Once for every step, as botInput() */
export function beginnerInput(world: World, who: number, me: Beginner): Input {
  const input = emptyInput(), f = world.fighters[who]!, { rng, at } = me, now = world.step;
  me.seen.push(world.fighters.map(({ id, x, y, state, phase, holds }) => ({ id, x, y, state, phase, holds: [...holds] })));
  if (me.seen.length > me.late) me.seen.shift();
  if (world.phase !== 'fight' || f.state === 'dead') return input;
  const others = me.seen[0]!.filter((o) => o.id !== who && o.state !== 'dead'), to = (p: Point): [number, number] => wrapDelta(world, p.x - f.x, p.y - f.y);
  const distance = (p: Point): number => Math.hypot(...to(p));
  if (!others.length) return input;
  if (now >= at.think || !others.some((o) => o.id === me.foe)) {
    at.think = now + steps(THUMBS.thinks);
    me.foe = others.reduce((a, b) => (distance(b) < distance(a) ? b : a)).id;
    me.shield = random(rng) < THUMBS.shields;
  }
  if (f.state === 'pin') { input.hand = [now % 20 < 10, now % 20 < 10]; return input; }
  const foe = others.find((o) => o.id === me.foe)!, far = distance(foe), hands = [0, 1] as const;
  const blade = hands.find((h) => isBlade(f.holds[h])), empty = hands.find((h) => !f.holds[h]);

  // Where the thumb goes: to a weapon first, then straight at somebody, and to the middle when the edge closes
  const lying = blade !== undefined || empty === undefined ? [] : [...world.things.filter((t) => t.mode !== 'air' && isBlade(t.kind)), ...world.boxes.filter((b) => b.opensIn < 2)];
  const thing = lying.length ? lying.reduce((a, b) => (distance(b) < distance(a) ? b : a)) : null;
  if (now >= at.steer) {
    at.steer = now + steps(THUMBS.steers);
    const goal = !isOpen(world, f, 0.5) ? { x: world.arena.width / 2, y: world.arena.height / 2 } : thing ?? foe, [x, y] = to(firstOnTheWay(world.arena, f, goal));
    const eighth = (Math.PI * 2) / DIRECTIONS;
    me.way = Math.round((Math.atan2(y, x) + (goal === foe ? me.off : 0)) / eighth) * eighth;
    const close = goal === foe && far < strikeOf(f.holds[blade ?? 1]).reach;
    me.far = close ? (random(rng) < 0.5 ? -1 : 0) : 1;       // too near: half of the time they step back
  }
  input.moveX = Math.cos(me.way) * me.far;
  input.moveY = Math.sin(me.way) * me.far;
  if (now >= at.aim) {
    at.aim = now + steps(THUMBS.aims);
    me.off = between(rng, ...(THUMBS.off as [number, number])) * (random(rng) < 0.5 ? -1 : 1);
    me.reach = between(rng, ...THUMBS.misjudges);
  }

  // Late and seldom: out of the way of a strike
  const danger = foe.state === 'strike' && far < strikeOf(foe.holds[1] ?? foe.holds[0]).reach + 1;
  if (danger && now > me.rolledFor) { me.rolledFor = now + steps(1); if (random(rng) < THUMBS.rolls) { input.roll = true; return input; } }
  if (random(rng) < THUMBS.slips / numbers.STEPS_PER_SECOND) { input.throw[blade ?? 1] = true; return input; }

  const cover = hands.find((h) => f.holds[h]?.includes('Shield'));
  if (cover !== undefined && me.shield && far < 3) { input.block = true; if (blade === undefined || far > 2) return input; }
  if (now < at.press) return input;
  if (thing && empty !== undefined && distance(thing) < 1.2) { at.press = now + steps(THUMBS.presses); input.hand[empty] = true; return input; }
  if (foe.state === 'down' && blade === undefined && far < numbers.JUMP.far + numbers.JUMP.near - 0.3) { at.press = now + steps(THUMBS.presses); input.jump = random(rng) < THUMBS.jumps; return input; }
  const uses = blade ?? cover ?? 1;
  if (far > strikeOf(f.holds[uses]).reach + numbers.RADIUS + me.reach) return input;
  at.press = now + steps(THUMBS.presses + random(rng) * 0.4);
  input.block = false;
  input.hand[uses] = true;
  return input;
}
