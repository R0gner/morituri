/**
 * Unit tests for the Morituri sound engine that run without a browser:
 * event coverage, distinct weapon physics, material pairs, 24-voice priority cap,
 * non-repeating variation rotation, slow-mo scaling, DSP measurements, and safe fallback.
 */
import { describe, expect, test } from 'vitest';
import {
  ARENAS,
  WEAPON_KINDS,
  botInput,
  createBrain,
  createWorld,
  numbers,
  remember,
  stepWorld,
  type Frame,
  type GameEvent,
  type WeaponKind,
  type World,
} from '../../../src/sim';
import {
  createSound,
  DUAL_SOUND_IDS,
  MAX_VOICES,
  slowRate,
  soundSettings,
  soundVariants,
} from '../../../src/sound';
import { HANDLED_EVENTS, mapEvent, panOf, type SoundTrigger } from '../../../src/sound/events';
import { edgeFireStrength } from '../../../src/sound/fire';
import { nearestTargetDistance, proximityGain } from '../../../src/sound/flight';
import { HatchSound } from '../../../src/sound/hatches';
import { LAB_SOUNDS } from '../../../src/sound/lab';
import { MATERIALS, WEAPON_AUDIO, materialPair, type StrikeWeapon } from '../../../src/sound/materials';
import { measureBuffer, summarizeVariations } from '../../../src/sound/measure';
import { chooseVoiceSlot, pickVariation, type VoiceSlot } from '../../../src/sound/mixer';
import { LEVELS, RECIPES } from '../../../src/sound/recipes';
import { TriumphSound, WIN_TIMES, winChosen, winWaysWith } from '../../../src/sound/triumph';

function sampleWorld(): World {
  const world = createWorld({ arena: ARENAS[0]!.small, people: ['a', 'b', 'c', 'd'], seed: 7 });
  world.phase = 'fight';
  world.fighters[0]!.state = 'free';
  world.fighters[0]!.holds = ['sword', 'roundShield'];
  world.fighters[0]!.hand = 0;
  world.fighters[1]!.state = 'free';
  world.fighters[1]!.holds = ['greatsword', 'greatsword'];
  world.fighters[1]!.hand = 0;
  world.fighters[2]!.state = 'free';
  world.fighters[2]!.holds = ['largeShield', 'axe'];
  world.fighters[2]!.hand = 0;
  world.things.push({
    id: 99,
    kind: 'sword',
    mode: 'air',
    x: 4,
    y: 4,
    vx: 14,
    vy: 0,
    height: 1.2,
    angle: 0,
    spin: 18.8,
    owner: 0,
    crossed: 0,
    falls: 0,
    into: -1,
    passed: [],
  });
  return world;
}

describe('weapon and material physics', () => {
  test('every weapon kind plus fist has its own distinct acoustic profile', () => {
    const all: StrikeWeapon[] = ['fist', ...WEAPON_KINDS];
    const signatures = new Set<string>();
    for (const kind of all) {
      const w = WEAPON_AUDIO[kind];
      expect(w).toBeDefined();
      expect(w.weight).toBeGreaterThan(0);
      expect(w.weight).toBeLessThanOrEqual(1);
      expect(w.fundamental).toBeGreaterThan(50);
      expect(w.swingLen).toBeGreaterThan(0.05);
      expect(w.swingFreq[1]).toBeGreaterThan(w.swingFreq[0]);
      const sig = `${w.material}:${w.weight}:${w.fundamental}:${w.swingFreq.join('-')}:${w.swingLen}:${w.flightFreq}`;
      signatures.add(sig);
    }
    expect(signatures.size).toBe(all.length);
  });

  test('gladius is short and bright, greatsword and halberd low and slow, spears hiss', () => {
    const { sword, greatsword, halberd, spear, longSpear } = WEAPON_AUDIO;
    expect(sword.swingLen).toBeLessThan(greatsword.swingLen);
    expect(sword.swingLen).toBeLessThan(halberd.swingLen);
    expect(sword.swingFreq[1]).toBeGreaterThan(greatsword.swingFreq[1] * 3);
    expect(sword.swingFreq[1]).toBeGreaterThan(halberd.swingFreq[1] * 3);
    expect(spear.swingQ).toBeGreaterThan(3);
    expect(longSpear.swingQ).toBeGreaterThan(2.8);
    expect(spear.flightPulse).toBe(false);
    expect(longSpear.flightPulse).toBe(false);
    expect(sword.flightPulse).toBe(true);
    expect(greatsword.flightPulse).toBe(true);
    expect(halberd.flightPulse).toBe(true);
  });

  test('iron, bronze, wood, flesh and sand have distinct physical properties', () => {
    expect(MATERIALS.iron.partials.length).toBeGreaterThanOrEqual(4);
    expect(MATERIALS.bronze.partials.length).toBeGreaterThanOrEqual(4);
    expect(MATERIALS.bronze.sustain).toBeGreaterThan(MATERIALS.iron.sustain);
    expect(MATERIALS.wood.partials).toEqual([]);
    expect(MATERIALS.wood.sustain).toBe(0);
    expect(MATERIALS.flesh.partials).toEqual([]);
    expect(MATERIALS.sand.brightness).toBeGreaterThan(MATERIALS.flesh.brightness);

    const ii = materialPair('iron', 'iron');
    const ib = materialPair('iron', 'bronze');
    const iw = materialPair('iron', 'wood');
    const ww = materialPair('wood', 'wood');
    expect(new Set([ii.kind, ib.kind, iw.kind, ww.kind]).size).toBe(4);
    expect(ii.ringMaterial).toBe('iron');
    expect(ib.ringMaterial).toBe('bronze');
    expect(iw.woodMix).toBeGreaterThan(ii.woodMix);
    expect(ww.ringMix).toBe(0);
  });
});

describe('exhaustive event mapping', () => {
  const world = sampleWorld();
  const sampleEvents: GameEvent[] = [
    { type: 'step', who: 0, x: 2, y: 2 },
    { type: 'swing', who: 0, kind: 'sword', x: 2, y: 2 },
    { type: 'hit', who: 1, by: 0, kind: 'sword', angle: 0, thrown: false, kills: true, x: 5, y: 5 },
    { type: 'hit', who: 1, by: 0, kind: 'sword', angle: 0, thrown: true, kills: false, x: 5, y: 5 },
    { type: 'hit', who: 1, by: 0, kind: 'roundShield', angle: 0, thrown: false, kills: false, x: 5, y: 5 },
    { type: 'clash', a: 0, b: 1, x: 6, y: 5 },
    { type: 'block', who: 2, by: 0, kind: 'sword', perfect: false, broken: false, x: 6, y: 5 },
    { type: 'block', who: 0, by: 1, kind: 'greatsword', perfect: true, broken: false, x: 6, y: 5 },
    { type: 'block', who: 2, by: 1, kind: 'greatsword', perfect: false, broken: true, x: 6, y: 5 },
    { type: 'throw', who: 0, thing: 99, kind: 'sword', x: 3, y: 3 },
    { type: 'deflect', who: 1, thing: 99, x: 4, y: 4 },
    { type: 'catch', who: 1, thing: 99, x: 4, y: 4 },
    { type: 'edge', thing: 99, x: 0, y: 4 },
    { type: 'wall', thing: 99, kind: 'spear', sticks: true, x: 1, y: 1 },
    { type: 'wall', thing: 99, kind: 'sword', sticks: false, x: 1, y: 1 },
    { type: 'land', thing: 99, kind: 'sword', x: 4, y: 4 },
    { type: 'pickup', who: 0, kind: 'axe', hand: 0, x: 5, y: 5 },
    { type: 'drop', who: 0, kind: 'axe', x: 5, y: 5 },
    { type: 'roll', who: 0, x: 4.5, y: 4.2 },
    { type: 'down', who: 1, x: 7, y: 5 },
    { type: 'jump', who: 0, x: 7, y: 5 },
    { type: 'lands', who: 0, on: 1, x: 7, y: 5 },
    { type: 'punch', who: 0, on: 1, left: 3, x: 7, y: 5 },
    { type: 'death', who: 1, by: 0, kind: 'sword', angle: 0, x: 7, y: 5 },
    { type: 'box', kind: 'greatsword', x: 10, y: 5 },
    { type: 'stoneThrown', from: 1, landsIn: 0.8, kind: 'stone', x: 8, y: 4 },
    { type: 'stoneThrown', from: -1, landsIn: 0.8, kind: 'spear', x: 8, y: 4 },
    { type: 'stoneLands', from: 1, kind: 'stone', x: 8, y: 4 },
    { type: 'stoneLands', from: -1, kind: 'spear', x: 8, y: 4 },
    { type: 'twoLeft', x: 10, y: 5 },
    { type: 'roundStart', x: 10, y: 5 },
    { type: 'roundOver', winner: 0, x: 10, y: 5 },
    { type: 'roundOver', winner: -1, x: 10, y: 5 },
  ];

  test('every GameEvent type produces a valid recipe in RECIPES', () => {
    const seen = new Set(sampleEvents.map((e) => e.type));
    expect([...seen].sort()).toEqual([...HANDLED_EVENTS].sort());
    for (const event of sampleEvents) {
      const outcome = mapEvent(event, world);
      expect(outcome.triggers.length).toBeGreaterThan(0);
      for (const trig of outcome.triggers) {
        expect(RECIPES[trig.recipe]).toBeDefined();
        expect(LEVELS[RECIPES[trig.recipe].level]).toBeDefined();
        expect(trig.pan).toBeGreaterThanOrEqual(-0.85);
        expect(trig.pan).toBeLessThanOrEqual(0.85);
      }
    }
  });

  test('distinguishes blade kill, pommel hit, blunt hit, perfect block, broken block, wall stick/bounce, and crowd cues', () => {
    const kill = mapEvent({ type: 'hit', who: 1, by: 0, kind: 'sword', angle: 0, thrown: false, kills: true, x: 5, y: 5 }, world);
    const pommel = mapEvent({ type: 'hit', who: 1, by: 0, kind: 'sword', angle: 0, thrown: true, kills: false, x: 5, y: 5 }, world);
    const blunt = mapEvent({ type: 'hit', who: 1, by: 0, kind: 'stone', angle: 0, thrown: true, kills: false, x: 5, y: 5 }, world);
    expect(kill.triggers[0]!.recipe).toBe('hitKill');
    expect(pommel.triggers[0]!.recipe).toBe('hitPommel');
    expect(blunt.triggers[0]!.recipe).toBe('hitBlunt');

    const perfect = mapEvent({ type: 'block', who: 0, by: 1, kind: 'greatsword', perfect: true, broken: false, x: 5, y: 5 }, world);
    const broken = mapEvent({ type: 'block', who: 2, by: 1, kind: 'greatsword', perfect: false, broken: true, x: 5, y: 5 }, world);
    expect(perfect.triggers[0]!.recipe).toBe('blockPerfect');
    expect(perfect.crowd).toBe('gasp');
    expect(broken.triggers[0]!.recipe).toBe('blockBroken');

    // Without a shield only a fist is stopped, and nothing about that is metal
    const holds = world.fighters[0]!.holds;
    world.fighters[0]!.holds = [null, 'sword'];
    const dull = mapEvent({ type: 'block', who: 0, by: 1, kind: 'fist', perfect: false, broken: false, x: 5, y: 5 }, world).triggers;
    world.fighters[0]!.holds = holds;
    expect(dull.map((e) => e.recipe)).toEqual(['hitBlunt']);
    expect(JSON.stringify(dull)).not.toMatch(/bronze|iron/);

    const nearRoll = mapEvent({ type: 'roll', who: 0, x: 4.5, y: 4.2 }, world);
    const farRoll = mapEvent({ type: 'roll', who: 0, x: 18, y: 10 }, world);
    expect(nearRoll.crowd).toBe('gasp');
    expect(farRoll.crowd).toBeUndefined();

    expect(mapEvent({ type: 'death', who: 1, by: 0, kind: 'sword', angle: 0, x: 5, y: 5 }, world).crowd).toBe('roar');
    expect(mapEvent({ type: 'twoLeft', x: 10, y: 5 }, world).crowd).toBe('twoLeft');
    expect(mapEvent({ type: 'roundOver', winner: 0, x: 10, y: 5 }, world).crowd).toBe('cheer');
    expect(mapEvent({ type: 'stoneLands', from: -1, kind: 'spear', x: 6, y: 4 }, world).triggers[0]!.recipe).toBe('spearLands');
    expect(mapEvent({ type: 'stoneLands', from: 1, kind: 'stone', x: 6, y: 4 }, world).triggers[0]!.recipe).toBe('stoneLands');
  });
});

describe('winner celebration, hatches, and closing edge timing', () => {
  function overWorld(holds: [WeaponKind | null, WeaponKind | null], far = 6): World {
    const world = createWorld({ arena: ARENAS[0]!.small, people: ['a', 'b'], seed: 1 });
    world.phase = 'over';
    world.winner = 0;
    Object.assign(world.fighters[0]!, { state: 'free', x: 5, y: 4.5, angle: 0, holds });
    Object.assign(world.fighters[1]!, { state: 'dead', x: 5 + far, y: 4.5 });
    return world;
  }

  function findSeed(holds: [WeaponKind | null, WeaponKind | null], reachable: boolean, want: 'sky' | 'clang' | 'boot' | 'roar'): number {
    const ways = winWaysWith(holds, reachable);
    for (let seed = 0; seed < 200; seed++) {
      if (winChosen(seed, 'a', ways, undefined) === want) return seed;
    }
    throw new Error(`No seed for ${want}`);
  }

  test('of the three blows against the shield only the last one is heard, once, with the right materials', () => {
    const holds: [WeaponKind | null, WeaponKind | null] = ['sword', 'roundShield'];
    const seed = findSeed(holds, false, 'clang');
    const world = overWorld(holds, 6);
    const triumph = new TriumphSound();
    triumph.begin();

    const hits: { at: number; trig: SoundTrigger; crowd?: string }[] = [];
    const dt = 0.02;
    let t = 0;
    for (let i = 0; i < 200; i++) {
      t += dt;
      const frame: Frame = { world, before: remember(world), blend: 1, slow: 0.12, seconds: dt, events: [], end: { seed, match: false } };
      const out = triumph.next(frame);
      for (const trig of out.triggers) hits.push({ at: t - WIN_TIMES.from, trig, crowd: out.crowd });
    }

    expect(triumph.currentWay).toBe('clang');
    expect(hits).toHaveLength(1);
    expect(hits[0]!.at).toBeCloseTo(WIN_TIMES.beat, 1);
    expect(hits[0]!.trig.recipe).toBe('winClang');
    expect(hits[0]!.trig.realTime).toBe(true);
    expect(hits[0]!.trig.params.material).toBe('iron');
    expect(hits[0]!.trig.params.secondary).toBe('bronze');
    expect(hits[0]!.crowd).toBe('winSwell');
  });

  test('sky, boot, roar, and match-win joy fire at exact movement times with crowd swells', () => {
    // Sky
    const skyWorld = overWorld(['sword', null], 6);
    const skySeed = findSeed(['sword', null], false, 'sky');
    const tSky = new TriumphSound();
    tSky.begin();
    const skyHits: { at: number; recipe: string; crowd?: string }[] = [];
    for (let i = 1; i <= 150; i++) {
      const out = tSky.next({ world: skyWorld, before: remember(skyWorld), blend: 1, slow: 0.12, seconds: 0.02, events: [], end: { seed: skySeed, match: false } });
      if (out.triggers.length) skyHits.push({ at: i * 0.02 - WIN_TIMES.from, recipe: out.triggers[0]!.recipe, crowd: out.crowd });
    }
    expect(skyHits).toHaveLength(1);
    expect(skyHits[0]!.recipe).toBe('winSky');
    expect(skyHits[0]!.at).toBeCloseTo(WIN_TIMES.sky, 1);
    expect(skyHits[0]!.crowd).toBe('winSwell');

    // Boot (walks over to nearby loser then lands at BOOT.lands = 0.42 s)
    const bootWorld = overWorld(['sword', null], 2.0);
    const bootSeed = findSeed(['sword', null], true, 'boot');
    const tBoot = new TriumphSound();
    tBoot.begin();
    const bootHits: { recipe: string; crowd?: string }[] = [];
    for (let i = 1; i <= 200; i++) {
      const events: GameEvent[] = i === 1 ? [{ type: 'death', who: 1, by: 0, kind: 'sword', angle: 0, x: 7, y: 4.5 }] : [];
      const out = tBoot.next({ world: bootWorld, before: remember(bootWorld), blend: 1, slow: 0.12, seconds: 0.02, events, end: { seed: bootSeed, match: false } });
      if (out.triggers.length) bootHits.push({ recipe: out.triggers[0]!.recipe, crowd: out.crowd });
    }
    expect(tBoot.currentWay).toBe('boot');
    expect(bootHits).toHaveLength(1);
    expect(bootHits[0]!.recipe).toBe('winBoot');
    expect(bootHits[0]!.crowd).toBe('winSwell');

    // Roar at end of match (waits JOY = 1.15 s, triggers matchWin swell without bad voice)
    const roarWorld = overWorld(['greatsword', 'greatsword'], 6);
    const roarSeed = findSeed(['greatsword', 'greatsword'], false, 'roar');
    const tRoar = new TriumphSound();
    tRoar.begin();
    const roarHits: { at: number; recipe: string; crowd?: string }[] = [];
    for (let i = 1; i <= 220; i++) {
      const out = tRoar.next({ world: roarWorld, before: remember(roarWorld), blend: 1, slow: 0.12, seconds: 0.02, events: [], end: { seed: roarSeed, match: true } });
      for (const trig of out.triggers) roarHits.push({ at: i * 0.02 - WIN_TIMES.from, recipe: trig.recipe, crowd: out.crowd });
    }
    expect(tRoar.currentWay).toBe('roar');
    const roarCue = roarHits.find((h) => h.recipe === 'winRoar');
    expect(roarCue).toBeDefined();
    expect(roarCue!.at).toBeCloseTo(WIN_TIMES.joy + WIN_TIMES.roar, 1);
    expect(roarCue!.crowd).toBe('matchWin');
  });

  test('hatches tremble at -1 s, rise at -0.5 s, and sink at +0.56 s from sim steps without repeating', () => {
    const world = createWorld({ arena: ARENAS[0]!.small, people: ['a', 'b'], seed: 5 });
    world.phase = 'fight';
    const place = world.arena.boxes[0]!;
    world.boxes = [{ x: place.x, y: place.y, inside: 'greatsword', opensIn: 1.2 }];
    const hatches = new HatchSound();
    hatches.begin(world);

    const seen: { step: number; recipe: string }[] = [];
    for (let step = 1; step <= 130; step++) {
      world.step = step;
      const events: GameEvent[] = [];
      if (world.boxes.length) {
        world.boxes[0]!.opensIn -= numbers.STEP;
        if (world.boxes[0]!.opensIn <= 0) {
          events.push({ type: 'box', kind: 'greatsword', x: place.x, y: place.y });
          world.boxes = [];
        }
      }
      const trigs = hatches.next({ world, before: remember(world), blend: 1, slow: 1, seconds: numbers.STEP, events });
      for (const trig of trigs) seen.push({ step, recipe: trig.recipe });
    }

    expect(seen.map((s) => s.recipe)).toEqual(['hatchTremble', 'boxRise', 'boxSink']);
    // Tremble ~0.2s in (12 steps), rise ~0.7s in (42 steps), open at 72, sink at ~106 steps
    expect(seen[0]!.step).toBeGreaterThanOrEqual(11);
    expect(seen[0]!.step).toBeLessThanOrEqual(14);
    expect(seen[1]!.step).toBeGreaterThanOrEqual(41);
    expect(seen[1]!.step).toBeLessThanOrEqual(44);
    expect(seen[2]!.step).toBeGreaterThanOrEqual(105);
    expect(seen[2]!.step).toBeLessThanOrEqual(108);
  });

  test('closing edge fire strength ramps smoothly from world.edge and fades on round over', () => {
    expect(edgeFireStrength(0, 'fight', 0, 0.016)).toBe(0);
    const mid = edgeFireStrength(0.018, 'fight', 0, 0.016);
    const full = edgeFireStrength(0.05, 'fight', mid, 0.016);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(full).toBe(1);
    const fading = edgeFireStrength(0.05, 'over', 1, 0.25);
    expect(fading).toBeCloseTo(0.5, 2);
    expect(edgeFireStrength(0.05, 'over', fading, 0.3)).toBe(0);
  });
});

describe('mixing, 24-voice cap, panning, flight proximity, slow motion, and safe fallback', () => {
  test('24-voice cap lets higher priority steal from lower and rejects low priority when full', () => {
    const slots: VoiceSlot[] = Array.from({ length: MAX_VOICES }, (_, i) => ({
      priority: i === 7 ? 2 : 8,
      level: i === 7 ? 'step' : 'clash',
      until: 10 + i * 0.1,
    }));
    // Higher priority (death = 10) steals the lowest-priority slot (index 7, priority 2)
    expect(chooseVoiceSlot(slots, 1, 'death', 10, 3, MAX_VOICES)).toBe(7);
    // Low priority (step = 2) when all slots are higher priority is rejected
    const busyHigh: VoiceSlot[] = Array.from({ length: MAX_VOICES }, (_, i) => ({
      priority: 9,
      level: 'killHit',
      until: 10 + i * 0.1,
    }));
    expect(chooseVoiceSlot(busyHigh, 1, 'step', 2, 4, MAX_VOICES)).toBe(-1);
  });

  test('pickVariation never repeats the same take twice in a row and covers all four', () => {
    let last = -1;
    const counts = [0, 0, 0, 0];
    let s = 1337;
    const rng = (): number => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < 200; i++) {
      const next = pickVariation(last, 4, rng);
      expect(next).not.toBe(last);
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThan(4);
      counts[next]!++;
      last = next;
    }
    for (const c of counts) expect(c).toBeGreaterThan(20);
  });

  test('panning, flying proximity, and slow-motion pitch scaling behave physically', () => {
    expect(panOf(0, 20)).toBeCloseTo(-0.85);
    expect(panOf(10, 20)).toBeCloseTo(0);
    expect(panOf(20, 20)).toBeCloseTo(0.85);

    const world = sampleWorld();
    world.fighters[1]!.x = 5;
    world.fighters[1]!.y = 4;
    const nearDist = nearestTargetDistance(world, world.things[0]!);
    expect(nearDist).toBeLessThan(2);
    expect(proximityGain(nearDist)).toBeGreaterThan(proximityGain(9));

    expect(slowRate(1)).toBe(1);
    expect(slowRate(0.12)).toBeLessThan(0.45);
    expect(slowRate(0.12)).toBeGreaterThan(0.25);
  });

  test('soundSettings and soundVariants are plain mutable objects, and createSound never breaks without Web Audio', () => {
    expect(typeof soundSettings.master).toBe('number');
    expect(typeof soundSettings.sounds).toBe('number');
    expect(typeof soundSettings.crowd).toBe('number');
    for (const id of DUAL_SOUND_IDS) expect(['a', 'b']).toContain(soundVariants[id]);

    const sound = createSound();
    const world = createWorld({ arena: ARENAS[0]!.small, people: ['b1', 'b2', 'b3', 'b4'], seed: 42 });
    const people = world.fighters.map((f) => ({ id: f.person, name: f.person, color: '#fff', bot: true }));
    const brains = people.map((_, i) => createBrain('middle', i + 1));

    expect(() => sound.begin(world, people)).not.toThrow();
    for (let step = 0; step < 30; step++) {
      const before = remember(world);
      stepWorld(world, world.fighters.map((f, i) => botInput(world, f.id, brains[i]!)));
      expect(() =>
        sound.show({ world, before, blend: 1, slow: 1, seconds: 1 / 60, events: world.events }),
      ).not.toThrow();
    }
    expect(sound.state()).toBe('unavailable');
    expect(() => sound.dispose()).not.toThrow();
  });

  test('measureBuffer and summarizeVariations accurately report peak, centroid, and variation distance', () => {
    const rate = 48_000;
    const makeSine = (hz: number, amp: number, len = 0.25): Float32Array => {
      const buf = new Float32Array(Math.round(rate * len));
      for (let i = 0; i < buf.length; i++) buf[i] = amp * Math.sin((2 * Math.PI * hz * i) / rate);
      return buf;
    };
    const low = makeSine(440, 0.5);
    const high = makeSine(3200, 0.5);
    const mLow = measureBuffer(low, rate);
    const mHigh = measureBuffer(high, rate);

    expect(mLow.peakDb).toBeCloseTo(-6.02, 1);
    expect(mLow.centroidHz).toBeGreaterThan(380);
    expect(mLow.centroidHz).toBeLessThan(520);
    expect(mHigh.centroidHz).toBeGreaterThan(2800);
    expect(mHigh.centroidHz).toBeGreaterThan(mLow.centroidHz * 5);

    const same = summarizeVariations([mLow, mLow], [low, low]);
    expect(same.minDiff).toBe(0);
    const diff = summarizeVariations([mLow, mHigh], [low, high]);
    expect(diff.minDiff).toBeGreaterThan(0.5);
  });

  test('lab catalog covers every recipe and every dual sound', () => {
    const labRecipes = new Set(LAB_SOUNDS.map((s) => s.recipe));
    for (const id of Object.keys(RECIPES)) {
      expect(labRecipes.has(id as keyof typeof RECIPES)).toBe(true);
    }
    const labDuals = new Set(LAB_SOUNDS.map((s) => s.dual).filter(Boolean));
    for (const d of DUAL_SOUND_IDS) {
      expect(labDuals.has(d)).toBe(true);
    }
    // Verify all WeaponKind swings are present in the lab
    const swingWeapons = new Set(LAB_SOUNDS.filter((s) => s.recipe === 'swing').map((s) => s.params.weapon as WeaponKind));
    for (const wk of WEAPON_KINDS) expect(swingWeapons.has(wk)).toBe(true);
  });
});
