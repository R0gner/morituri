/**
 * Whoever has no person. They get the whole world, but use only what a person would see on the screen, and only after the
 * delay of their grade: a strike, a throw or a fall counts for them once it is so old. What they do about it they decide
 * once, with mistakes, like a person whose finger has already moved.
 */
import { lies } from './blows';
import { isOpen } from './edge';
import { HANDS, strikeOf } from './fighter';
import { atan2, cos, hypot, sin } from './math';
import { CATCH, DOWN, FLIGHT, JUMP, PERFECT, PICKUP_REACH, PIN, RADIUS, REST, ROLL_UP, STEP, STEPS_PER_SECOND, STONE, TURNS } from './numbers';
import { firstOnTheWay } from './paths';
import { between, createRng, random } from './rng';
import { firstWall, sees, turnTo, wrapDelta } from './space';
import type { Answer, Brain, Fighter, Grade, HandSide, Input, Point, Thing, WeaponKind, World } from './types';
import { WEAPONS } from './weapons';
import { emptyInput } from './world';

interface Skill {
  delay: number;                                    // seconds until they see something
  strike: number;                                   // how likely in every step in which it makes sense
  answer: number;                                   // how often they do something about what comes at them
  fine: number;                                     // how often they try the difficult: catch, perfect block, knock away
  timing: number;                                   // seconds they are off with it
  error: number; slip: number;                      // metres and radians
  bold: number;
  dozes: number;                                    // how often they have no idea for a moment
  gentle: Gentle | null;                            // so that beginners can win: easy one round in three, middle one in eight
}
/** What makes somebody easy to play against without looking stupid: they give the other one time, and come one after the other */
interface Gentle {
  hesitates: [number, number];                      // seconds from when a strike makes sense until it comes
  rests: number;                                    // seconds they keep away longer after a strike, hit or miss
  spares: number;                                   // seconds they leave somebody on the ground alone
  crowd: number;                                    // metres that somebody else next to a foe counts, so that they choose another one
  throws: number;                                   // so much rarer
  pair: number;                                     // so much of that rest is left when only two are, who then go for each other: else the edge would close too often
  until: [number, number];                          // all of it up to so many seconds of the fight, nothing any more after so many, so that no round drags on
}
const patience = (world: World, { until }: Gentle): number => Math.max(0, Math.min(1, (until[1] - world.time) / (until[1] - until[0])));
const pairLeft = (world: World): boolean => world.fighters.filter((f) => f.state !== 'dead').length === 2;
const SKILLS: Readonly<Record<Grade, Skill>> = {
  easy: { delay: 0.45, strike: 0.025, answer: 0.08, fine: 0.03, timing: 0.13, error: 0.95, slip: 0.25, bold: 0.28, dozes: 0.3, gentle: { hesitates: [0.35, 0.9], rests: 1.9, spares: 1.5, crowd: 6.5, throws: 0.25, pair: 0, until: [30, 55] } },
  middle: { delay: 0.35, strike: 0.045, answer: 0.52, fine: 0.14, timing: 0.08, error: 0.4, slip: 0.12, bold: 0.38, dozes: 0.22, gentle: { hesitates: [0.16, 0.5], rests: 0.75, spares: 0.7, crowd: 4, throws: 0.65, pair: 0, until: [18, 35] } },
  hard: { delay: 0.18, strike: 0.38, answer: 0.97, fine: 0.58, timing: 0.02, error: 0.05, slip: 0.02, bold: 0.72, dozes: 0, gentle: null },
};

export const createBrain = (grade: Grade, seed: number): Brain => ({
  grade, rng: createRng(seed), foe: -1, until: 0, side: 1, bold: false, throws: false, dozes: false, open: 0, error: 0, slip: 0, back: 0, ready: 0, noticed: [], answer: null, via: null, viaUntil: 0,
});

type Way = [number, number];
const length = ([x, y]: Way): number => hypot(x, y);
const toward = (world: World, a: Point, b: Point): Way => wrapDelta(world, b.x - a.x, b.y - a.y);
const between2 = (world: World, a: Point, b: Point): number => length(toward(world, a, b));
const isBlade = (kind: WeaponKind | null): boolean => !!kind && !WEAPONS[kind].shield && kind !== 'stone';
const armed = (f: Fighter): boolean => isBlade(f.holds[0]) || isBlade(f.holds[1]);
const bladeHand = (f: Fighter): HandSide | undefined => HANDS.find((h) => isBlade(f.holds[h]));
const shieldHand = (f: Fighter): HandSide | undefined => HANDS.find((h) => f.holds[h] && WEAPONS[f.holds[h]!].shield);
/** How far somebody can strike now, to the middle of the other one */
const range = (f: Fighter): number => Math.max(strikeOf(f.holds[0]).reach, strikeOf(f.holds[1]).reach) + RADIUS;
/** Cannot do anything for a moment */
const helpless = (o: Fighter): boolean => o.phase === 'recover' || ['stagger', 'down', 'missed', 'getup', 'pin'].includes(o.state);

/** Once for every step. May change the brain, never the world. */
export function botInput(world: World, who: number, brain: Brain): Input {
  const f = world.fighters[who]!, input = emptyInput(), skill = SKILLS[brain.grade];
  if (world.phase !== 'fight') return input;
  if (world.step >= brain.until || world.fighters[brain.foe]?.state === 'dead') think(world, f, brain, skill);
  const foe = world.fighters[brain.foe];
  if (!foe) return input;
  switch (f.state) {
    case 'dead': return fromAbove(world, f, foe, brain.grade === 'hard', input);
    case 'pin': return sitting(world, f, input);
    case 'down': return rollUp(world, f, brain, skill, input);
    case 'pinned': case 'getup': case 'jump': case 'missed': case 'rising': return input;
    default: break;
  }
  look(world, brain);
  if (f.state === 'strike') brain.back = world.step + Math.round(((brain.bold ? 0.25 : 0.5) + (skill.gentle ? skill.gentle.rests * patience(world, skill.gentle) * (pairLeft(world) ? skill.gentle.pair : 1) : 0)) * STEPS_PER_SECOND);
  if (thingComes(world, f, brain, skill, input) || strikeComes(world, f, brain, skill, input) || shadowAbove(world, f, brain, skill, input)) return input;
  const [x, y] = world.edge && !isOpen(world, f, 0.8) ? inwards(world, f, brain, input) : goal(world, f, foe, brain, skill, input);
  walk(world, f, brain, input, x, y);
  return input;
}

/** Whom they go for: near, not where all the others are, sooner somebody who is busy, and not always the same as everybody else */
function think(world: World, f: Fighter, brain: Brain, skill: Skill): void {
  const { rng } = brain;
  let least = Infinity, foe = -1;
  for (const o of world.fighters) {
    if (o === f || o.state === 'dead') continue;
    const crowd = world.fighters.filter((p) => p !== f && p !== o && p.state !== 'dead' && between2(world, p, o) < 3).length;
    const score = between2(world, f, o) + crowd * (skill.gentle?.crowd ?? 1.5) + between(rng, 0, 4) - (o.id === brain.foe ? 1.5 : 0) - (o.time > skill.delay && helpless(o) ? 2 : 0);
    if (score < least) { least = score; foe = o.id; }
  }
  brain.foe = foe;
  brain.until = world.step + Math.round(between(rng, 0.5, 1.3) * STEPS_PER_SECOND);
  if (random(rng) < 0.4) brain.side = brain.side === 1 ? -1 : 1;
  brain.bold = random(rng) < skill.bold + world.time / 150;
  brain.throws = random(rng) < (f.holds[0] && f.holds[1] && f.holds[0] !== f.holds[1] ? 0.45 : 0.25) * (skill.gentle?.throws ?? 1);
  brain.dozes = random(rng) < skill.dozes;
  if (skill.gentle && pairLeft(world)) brain.bold ||= random(rng) > skill.gentle.pair;
  if (f.state === 'raise' && f.time > 1 && random(rng) < 0.6) brain.open = world.step + Math.round(between(rng, 0.4, 1) * STEPS_PER_SECOND);
  brain.error = between(rng, -1, 1) * skill.error;
  brain.slip = between(rng, -1, 1) * skill.slip;
}
/** What flies, from when they could see it: an arm that goes back is seen as well */
function look(world: World, brain: Brain): void {
  const flying = world.things.filter((t) => t.mode === 'air' && !t.falls);
  brain.noticed = flying.map((t) => brain.noticed.find((n) => n.thing === t.id) ?? { thing: t.id, step: world.step - Math.round((t.crossed ? 0 : WEAPONS[t.kind].throw.windup) * STEPS_PER_SECOND) });
}

/** What to do about something is decided once, and comes at its time */
function decide(brain: Brain, skill: Skill, to: string, options: readonly (readonly [how: Answer, share: number, at: number])[]): NonNullable<Brain['answer']> {
  if (brain.answer?.to === to) return brain.answer;
  const { rng } = brain;
  let how: Answer = 'nothing', at = 0;
  if (random(rng) < skill.answer) {
    let dice = random(rng) * options.reduce((sum, [, share]) => sum + share, 0);
    for (const [name, share, when] of options) {
      dice -= share;
      if (dice >= 0) continue;
      how = name;
      at = when + between(rng, -1, 1) * skill.timing;
      break;
    }
  }
  return (brain.answer = { to, how, at });
}

function thingComes(world: World, f: Fighter, brain: Brain, skill: Skill, input: Input): boolean {
  for (const { thing, step } of brain.noticed) {
    if ((world.step - step) * STEP < skill.delay) continue;
    const t = world.things.find((o) => o.id === thing)!;
    if ((t.owner === f.id && !t.crossed) || t.passed.includes(f.id)) continue;
    const [dx, dy] = toward(world, t, f), speed = hypot(t.vx, t.vy), along = (dx * t.vx + dy * t.vy) / speed;
    const left = (along - RADIUS - FLIGHT.radius) / speed;
    if (along <= 0 || left > 0.7 || Math.abs(dx * t.vy - dy * t.vx) / speed > 1 || !sees(world.arena, t, f)) continue;
    const { how, at } = decide(brain, skill, `t${thing}.${t.crossed}`, answersToThing(f, t, skill));
    if (how === 'nothing') continue;
    [input.lookX, input.lookY] = [-t.vx, -t.vy];
    if (left > at) { [input.moveX, input.moveY] = side(t.vx, t.vy, brain.side, 0.5); return true; }
    ANSWERS[how](world, f, brain, input, [-t.vx, -t.vy]);
    return true;
  }
  return false;
}
function answersToThing(f: Fighter, t: Thing, { fine }: Skill): [Answer, number, number][] {
  const out: [Answer, number, number][] = [], empty = HANDS.find((h) => !f.holds[h]), shield = shieldHand(f), blade = bladeHand(f);
  if (!f.rollAgain) out.push(['roll', shield === undefined ? 1 : 0.35, 0.15]);
  if (shield !== undefined) out.push(['raise', 1 - fine, 0.3], ['raise', fine, PERFECT / 2]);
  if (empty !== undefined && f.held[empty] > REST && (WEAPONS[t.kind].hands === 1 || (!f.holds[0] && !f.holds[1]))) out.push(['catch', fine, CATCH / 2]);
  if (blade !== undefined) out.push(['strike', fine / 2, strikeOf(f.holds[blade]).windup + 0.03]);
  return out;
}

/** Out of the shadow of what comes from the stands. Whoever is busy with a strike has no eyes for it. */
function shadowAbove(world: World, f: Fighter, brain: Brain, skill: Skill, input: Input): boolean {
  if (f.state === 'strike' || f.state === 'throw') return false;
  for (const s of world.stones) {
    if (STONE.shadow - s.landsIn < skill.delay) continue;
    const [x, y] = toward(world, s, f), far = hypot(x, y);
    if (far > STONE.radius[s.kind] + RADIUS + 0.15) continue;
    const { how } = decide(brain, skill, `u${s.from}.${world.step + Math.round(s.landsIn * STEPS_PER_SECOND)}`, [['walk', 1, 0]]);
    if (how === 'nothing') continue;
    const base = far ? atan2(y, x) : atan2(world.arena.height / 2 - f.y, world.arena.width / 2 - f.x);
    const out = pickSafeDir(world, f, base, brain.side);
    walk(world, f, brain, input, out[0], out[1]);
    const foe = toward(world, f, world.fighters[brain.foe]!);
    [input.lookX, input.lookY] = foe;
    return true;
  }
  return false;
}

function strikeComes(world: World, f: Fighter, brain: Brain, skill: Skill, input: Input): boolean {
  if (f.state === 'strike' || f.state === 'throw') return false;
  for (const o of world.fighters) {
    if (o === f || o.state !== 'strike' || o.phase === 'recover' || o.time < skill.delay) continue;
    const kind = o.holds[o.hand], strike = strikeOf(kind), way = toward(world, f, o), far = length(way);
    if (far > strike.reach + RADIUS + 0.5 || Math.abs(turnTo(o.angle, atan2(-way[1], -way[0]))) > strike.arc / 2 + 0.4) continue;
    const left = strike.windup - o.time, started = world.step - Math.round(o.time * STEPS_PER_SECOND);
    const { how, at } = decide(brain, skill, `s${o.id}.${started}`, answersToStrike(f, kind, far, skill));
    if (how === 'nothing') continue;
    [input.lookX, input.lookY] = way;
    if (left > at) {
      // Keep footwork alive while waiting for the block/parry/roll timing instead of freezing
      const [sx, sy] = side(way[0], way[1], brain.side, 0.4);
      walk(world, f, brain, input, sx, sy);
      return true;
    }
    ANSWERS[how](world, f, brain, input, way);
    return true;
  }
  return false;
}
function answersToStrike(f: Fighter, kind: WeaponKind | null, far: number, { fine }: Skill): [Answer, number, number][] {
  const out: [Answer, number, number][] = [], shield = shieldHand(f), blade = bladeHand(f), breaks = !!kind && WEAPONS[kind].breaksBlock;
  if (!f.rollAgain) out.push(['roll', shield === undefined || breaks ? 1 : 0.3, 1]);
  if (shield !== undefined) out.push(['raise', breaks ? 0.1 : 1.5, 1], ['raise', fine, PERFECT / 2]);
  if (blade !== undefined && kind) out.push(['strike', 0.3 + fine, strikeOf(f.holds[blade]).windup]);
  if (HANDS.some((h) => !f.holds[h]) && far < 1.4) out.push(['punch', 0.5, 1]);
  return out;
}

/** Across a direction, to one side */
const side = (x: number, y: number, which: number, much: number): Way => {
  const far = hypot(x, y) || 1;
  return [(-y / far) * which * much, (x / far) * which * much];
};
const press = (f: Fighter, input: Input, hand: HandSide): void => { input.hand[hand] = !f.before.hand[hand]; };
const ESCAPES = [0, 0.7, -0.7, 1.35, -1.35, 2.0, -2.0, Math.PI];
const clearStep = (world: World, f: Fighter, mx: number, my: number, far: number): boolean =>
  !firstWall(world.arena, f.x, f.y, mx * far, my * far, RADIUS - 0.05, true)
  && (!world.edge || isOpen(world, { x: f.x + mx * far, y: f.y + my * far }, 0.35));
/** Best direction near angle that avoids walls and stays inside the open edge */
function pickSafeDir(world: World, f: Fighter, angle: number, which: number): Way {
  const bend = ESCAPES.find((b) => clearStep(world, f, cos(angle + b * which), sin(angle + b * which), 1.4)) ?? 0;
  return [cos(angle + bend * which), sin(angle + bend * which)];
}
/** way: to where it comes from */
const ANSWERS: Record<Answer, (world: World, f: Fighter, brain: Brain, input: Input, way: Way) => void> = {
  roll(world, f, brain, input, [x, y]) {            // to the side and a little away, avoiding walls and the closing edge
    const far = hypot(x, y) || 1, ways: Way[] = [brain.side, -brain.side].map((s): Way => { const [sx, sy] = side(x, y, s, 0.9); return [sx - (x / far) * 0.4, sy - (y / far) * 0.4]; });
    const extra: Way[] = [[-(x / far), -(y / far)], ...[brain.side, -brain.side].map((s) => side(x, y, s, 1))];
    const picked = [...ways, ...extra].find(([mx, my]) => { const l = hypot(mx, my) || 1; return clearStep(world, f, mx / l, my / l, 2); }) ?? ways[0]!;
    [input.moveX, input.moveY] = picked;
    input.roll = !f.before.roll;
  },
  raise(_, f, _brain, input) { const hand = shieldHand(f); if (hand !== undefined) input.hand[hand] = true; },
  catch(_, f, _brain, input) { const hand = HANDS.find((h) => !f.holds[h]); if (hand !== undefined) press(f, input, hand); },
  strike(_, f, _brain, input) { const hand = bladeHand(f); if (hand !== undefined) press(f, input, hand); },
  punch(_, f, _brain, input) { const hand = HANDS.find((h) => !f.holds[h]); if (hand !== undefined) press(f, input, hand); },
  walk: () => {},
  nothing: () => {},
};

/** Whoever throws well aims at where somebody will be, and waits until the mark is there */
function fromAbove(world: World, f: Fighter, foe: Fighter, well: boolean, input: Input): Input {
  if (!f.mark) return input;
  const ahead = well ? STONE.shadow : 0.6, way = toward(world, f.mark, { x: foe.x + foe.vx * ahead, y: foe.y + foe.vy * ahead }), far = length(way);
  if (far > 0.3) { input.moveX = way[0] / far; input.moveY = way[1] / far; }
  input.hand[0] = far < (well ? 0.35 : 0.8) && !f.mark.again && !f.before.hand[0];
  return input;
}
/** Out of the reach of whoever stands there. Not every time at the first moment. */
function rollUp(world: World, f: Fighter, brain: Brain, skill: Skill, input: Input): Input {
  if (f.time < ROLL_UP + skill.delay / 2 || random(brain.rng) > skill.answer * 0.2) return input;
  const from = world.fighters.reduce((sum: Way, o): Way => {
    const [x, y] = toward(world, f, o), far = hypot(x, y) || 1;
    return o === f || o.state === 'dead' || far > 4 ? sum : [sum[0] + x / far / far, sum[1] + y / far / far];
  }, [0, 0]);
  if (from[0] || from[1]) ANSWERS.roll(world, f, brain, input, from);
  return input;
}
/** Goes on until somebody with a weapon comes */
function sitting(world: World, f: Fighter, input: Input): Input {
  const danger = world.fighters.some((o) => o !== f && o.id !== f.other && o.state !== 'dead' && armed(o) && between2(world, o, f) < 3);
  input.roll = danger && world.fighters[f.other]!.punches < PIN.kills - 2;
  input.hand = [true, true];
  return input;
}

/** Where they want to go now. Presses what belongs to it. */
function goal(world: World, f: Fighter, foe: Fighter, brain: Brain, skill: Skill, input: Input): Way {
  const way = toward(world, f, foe), far = length(way), fled = away(world, f, foe);
  [input.lookX, input.lookY] = way;
  // Without an idea, but not away from each other. It stays in a duel as well: these moments are what beginners win by.
  if (brain.dozes && skill.gentle && far > 2 && pairLeft(world)) return onTheWay(world, f, brain, foe);
  if (brain.dozes) { const [x, y] = side(way[0], way[1], brain.side, 0.5); return [x + fled[0], y + fled[1]]; }
  const lying = wanted(world, f, far);
  if (lying) {
    const to = onTheWay(world, f, brain, lying.at), hand = HANDS.find((h) => !f.holds[h])!;
    const dist = between2(world, f, lying.at), [x, y] = away(world, f, null), step = Math.max(1, length(to));
    if (!lying.box && f.state === 'free' && dist < PICKUP_REACH - 0.1) press(f, input, hand);
    if (lying.box && dist < 1.75) { const [sx, sy] = waits(to, 1.35, brain); return [sx + x, sy + y]; }
    return [(to[0] / step) * 2 + x, (to[1] / step) * 2 + y];
  }
  if (!sees(world.arena, f, foe)) { const to = onTheWay(world, f, brain, foe); [input.lookX, input.lookY] = to; return to; }
  const [x, y] = attack(world, f, foe, way, brain, skill, input);
  return [x + fled[0], y + fled[1]];
}
/** The edge closes: to the middle, before anything else (grabbing a weapon right beside the path if empty-handed) */
function inwards(world: World, f: Fighter, brain: Brain, input: Input): Way {
  if (!armed(f)) {
    const near = wanted(world, f, 99);
    if (near && !near.box && isOpen(world, near.at, 0.5) && between2(world, f, near.at) < 2) {
      if (between2(world, f, near.at) < PICKUP_REACH - 0.1 && f.state === 'free') press(f, input, HANDS.find((h) => !f.holds[h])!);
      const to = onTheWay(world, f, brain, near.at);
      [input.lookX, input.lookY] = to;
      return to;
    }
  }
  const way = onTheWay(world, f, brain, { x: world.arena.width / 2, y: world.arena.height / 2 });
  [input.lookX, input.lookY] = way;
  return way;
}
function onTheWay(world: World, f: Fighter, brain: Brain, to: Point): Way {
  if (!world.arena.walls.length && !world.arena.columns.length) return toward(world, f, to);
  if (world.step >= brain.viaUntil || !brain.via || between2(world, f, brain.via) < 0.4) {
    brain.via = { ...firstOnTheWay(world.arena, f, to) };
    brain.viaUntil = world.step + 12;
  }
  return toward(world, f, brain.via);
}

/** Away from everybody else who could strike, so that nobody stands in a queue. Whoever has no blade keeps far from those who have one. */
function away(world: World, f: Fighter, foe: Fighter | null): Way {
  let x = 0, y = 0;
  const bare = !armed(f);
  for (const o of world.fighters) {
    if (o === f || o === foe || o.state === 'dead' || lies(o)) continue;
    const [dx, dy] = toward(world, f, o), far = hypot(dx, dy) || 1, flees = bare && armed(o), near = range(o) + (flees ? 2 : 0.8) - far, much = near * (flees ? 1.5 : 0.8);
    if (near > 0) { x -= (dx / far) * much; y -= (dy / far) * much; }
  }
  return [x, y];
}

/** What is worth how many metres to them, with what they have already */
function worth(f: Fighter, kind: WeaponKind): number {
  const { hands, shield } = WEAPONS[kind], blade = armed(f), covered = shieldHand(f) !== undefined;
  if (kind === 'stone') return blade || covered ? 1.5 : 3;
  if (hands === 2) return blade || covered ? 0 : 9;
  if (shield) return covered ? 0 : blade ? 5 : 7;
  return blade ? 2.5 : 10;
}
/** What lies there or comes out of a box soon, if a hand is free and nobody with a blade is much nearer to it */
function wanted(world: World, f: Fighter, foeFar: number): { at: Point; box: boolean } | null {
  if ((f.holds[0] && f.holds[1]) || f.state === 'raise') return null;
  let best: { at: Point; box: boolean } | null = null, most = 0;
  const consider = (p: Point, kind: WeaponKind, later: number, box: boolean): void => {
    const far = between2(world, f, p), value = worth(f, kind);
    if (!value || (armed(f) && foeFar < 3 && far > 1.2) || (world.edge && !isOpen(world, p, 0.3))) return;
    const taken = world.fighters.some((o) => o !== f && o.state !== 'dead' && armed(o) && between2(world, o, p) < Math.min(2.5, far - 0.5));
    const score = value + 4 - far * (armed(f) ? 1.6 : 0.85) - later * 2.2 - (taken ? 6 : 0);
    if (score > most) { most = score; best = { at: p, box }; }
  };
  for (const t of world.things) if (t.mode !== 'air' || t.falls) consider(t, t.kind, 0, false);
  for (const b of world.boxes) if (b.opensIn < 1.5) consider(b, 'sword', b.opensIn, true);   // nobody sees what is inside
  return best;
}

/** Whether a weapon that turns comes with its blade first at this distance. Only good players see that. */
function bladeFirst(kind: WeaponKind, far: number): boolean {
  const { way, speed } = WEAPONS[kind].throw, turned = (((far - RADIUS) / speed) * TURNS) % 1;
  return way !== 'turning' || turned < 0.22 || turned > 0.78;
}

function attack(world: World, f: Fighter, foe: Fighter, way: Way, brain: Brain, skill: Skill, input: Input): Way {
  const { rng } = brain, far = length(way), known = foe.time >= skill.delay, blade = bladeHand(f), shield = shieldHand(f), weak = known && helpless(foe);
  if (skill.gentle && (foe.state === 'down' || foe.state === 'getup') && foe.time < skill.gentle.spares * patience(world, skill.gentle)) return waits(way, 2.4, brain);
  if (known && lies(foe) && blade === undefined) {
    const quiet = !world.fighters.some((o) => o !== f && o !== foe && o.state !== 'dead' && armed(o) && between2(world, o, foe) < 2.5);
    if (quiet && foe.state === 'down' && foe.time < DOWN - JUMP.time) {
      const near = far < JUMP.far - JUMP.near + 0.2, aimed = Math.abs(turnTo(f.angle, atan2(way[1], way[0]))) < 0.25;
      input.jump = !near && aimed && far < JUMP.far + JUMP.near - 0.3 && foe.time > 0.25 && !f.before.jump;
      return near ? [-way[0], -way[1]] : way;
    }
  }

  const uses = blade ?? shield ?? 1, kind = f.holds[uses], strike = strikeOf(kind), reach = strike.reach + RADIUS, theirs = range(foe);
  const aims = Math.abs(turnTo(f.angle, atan2(way[1], way[0]))) < Math.min(0.2, strike.arc * 0.42);
  // A shield in front of them: only what breaks or tears it makes sense, or going around
  const covered = known && foe.state === 'raise' && Math.abs(turnTo(foe.angle, atan2(-way[1], -way[0]))) < WEAPONS[foe.holds[foe.hand]!].shield!.arc / 2;
  const breaks = !!kind && (WEAPONS[kind].breaksBlock || WEAPONS[kind].tearsShield);
  const throwWay = tryThrow(f, foe, way, weak, covered, brain, skill, input);
  if (throwWay) return throwWay;
  const useful = covered && !breaks ? 0.1 : 1, hits = strike.effect === 'kill' || !lies(foe);
  const resting = world.step < brain.back && !weak, bold = !resting && (brain.bold || weak || (covered && breaks)) && !(armed(foe) && blade === undefined && !weak);
  const near = hits && aims && far < reach - 0.1 + brain.error && (bold || far < reach - 0.45);
  const punish = weak && !skill.gentle && near;
  if (near && (punish || (dares(world, brain, skill) && random(rng) < skill.strike * useful * (weak ? 3 : 1)))) press(f, input, uses);

  // Whoever goes for them stands at the edge of their own reach, whoever waits out of reach of the other one, with the shield up
  const keeps = bold ? reach - 0.25 : Math.max(theirs, armed(foe) ? reach : 0) + (armed(foe) && !armed(f) && shield === undefined ? 1.8 : 0.6);
  const guards = shield !== undefined && world.step >= brain.open && !weak && armed(foe) && far < theirs + 0.5 && (blade === undefined ? !bold : !input.hand[uses]);
  if (guards) input.hand[shield] = true;
  const k = Math.max(-1, Math.min(1, (far - keeps) * 2.5)) / (far || 1), around = far < keeps + 1.5 ? (brain.side * (covered ? 1.0 : 0.6)) / (far || 1) : 0;
  return [way[0] * k - way[1] * around, way[1] * k + way[0] * around];
}

/** Around somebody at a distance */
function waits([x, y]: Way, keeps: number, brain: Brain): Way {
  const far = hypot(x, y) || 1, k = Math.max(-1, Math.min(1, (far - keeps) * 2.5)) / far, around = (brain.side * 0.6) / far;
  return [x * k - y * around, y * k + x * around];
}
/** Whoever is gentle needs a moment from the first chance until they strike. After a while without one it begins anew. */
function dares(world: World, brain: Brain, { gentle }: Skill): boolean {
  if (!gentle || pairLeft(world)) return true;
  if (world.step > brain.ready + STEPS_PER_SECOND) brain.ready = world.step + Math.round(between(brain.rng, ...gentle.hesitates) * patience(world, gentle) * STEPS_PER_SECOND);
  return world.step >= brain.ready;
}

/** At somebody who is far away or busy, or to tear a raised shield away. What is left over goes first. Returns spacing while turning to aim. */
function tryThrow(f: Fighter, foe: Fighter, way: Way, weak: boolean, covered: boolean, brain: Brain, skill: Skill, input: Input): Way | null {
  const far = length(way), [left, right] = f.holds, two = !!left && !!right && isBlade(left) === isBlade(right) && WEAPONS[left].hands === 1;
  const spare = HANDS.find((h) => f.holds[h] === 'stone') ?? (two ? 0 : undefined);
  const hand = spare ?? bladeHand(f);
  if (hand === undefined || f.state !== 'free' || lies(foe) || !(brain.throws || ((weak || covered) && spare !== undefined)) || far < (covered ? 1.3 : 2.5) || far > 9) return null;
  const kind = f.holds[hand]!;
  // Do not throw away the only blade straight into a raised shield unless it can tear the shield
  if (covered && spare === undefined && !WEAPONS[kind].tearsShield) return null;
  if (skill.fine > 0.15 && !covered && isBlade(kind) && !bladeFirst(kind, far)) return null;
  const ahead = (far / WEAPONS[kind].throw.speed) * (1 - skill.error * 2), angle = atan2(way[1] + foe.vy * ahead, way[0] + foe.vx * ahead) + brain.slip;
  [input.lookX, input.lookY] = [cos(angle), sin(angle)];
  if (Math.abs(turnTo(f.angle, angle)) > 0.1) return waits(way, far, brain);
  input.throw[hand] = !f.before.throw[hand];
  brain.throws = false;
  return waits(way, far, brain);
}

const BENDS = [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2];
/** Around what is in the way right now, preferring open ground when the edge closes */
function walk(world: World, f: Fighter, brain: Brain, input: Input, x: number, y: number): void {
  const far = hypot(x, y);
  if (far < 0.05) return;
  const angle = atan2(y, x), much = Math.min(1, far * 2);
  const bend = BENDS.find((b) => clearStep(world, f, cos(angle + b * brain.side), sin(angle + b * brain.side), 0.85))
    ?? BENDS.find((b) => !firstWall(world.arena, f.x, f.y, cos(angle + b * brain.side) * 0.5, sin(angle + b * brain.side) * 0.5, RADIUS - 0.05, true))
    ?? 0;
  input.moveX = cos(angle + bend * brain.side) * much;
  input.moveY = sin(angle + bend * brain.side) * much;
}
