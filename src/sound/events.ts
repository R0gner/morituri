/**
 * Maps every GameEvent from src/sim/types.ts to concrete sound recipe triggers and crowd cues.
 * Uses an exhaustive Record keyed by GameEvent['type'] so no simulation event can ever be missed.
 */
import { WEAPONS, wrapDelta, type GameEvent, type WeaponKind, type World } from '../sim';
import { WEAPON_AUDIO, type Material, type StrikeWeapon } from './materials';
import type { RecipeId, RecipeParams } from './recipes';

export type CrowdCue = 'excitement' | 'twoLeft' | 'roar' | 'gasp' | 'cheer' | 'groan' | 'winSwell' | 'matchWin' | 'angry';

export interface SoundTrigger {
  recipe: RecipeId;
  /** Stable cache key distinguishing weapon / material variants of a recipe. */
  cacheKey: string;
  params: Omit<RecipeParams, 'variation' | 'version'>;
  /** Stereo pan -0.85..0.85 based on horizontal arena position. */
  pan: number;
  /** Extra linear gain multiplier. */
  gain: number;
  /** True when the cue belongs to real-time animation (e.g. winner celebration) and ignores slow-mo. */
  realTime?: boolean;
}

export interface EventOutcome {
  triggers: SoundTrigger[];
  crowd?: CrowdCue;
}

const PAN_LIMIT = 0.85;

/** Map arena x-coordinate to stereo pan (-0.85 left .. +0.85 right). */
export function panOf(x: number, arenaWidth: number): number {
  if (arenaWidth <= 0) return 0;
  const norm = (x / arenaWidth) * 2 - 1;
  return Math.max(-PAN_LIMIT, Math.min(PAN_LIMIT, norm * PAN_LIMIT));
}

function activeWeapon(world: World, fighterId: number): StrikeWeapon {
  const f = world.fighters[fighterId];
  if (!f) return 'sword';
  return f.holds[f.hand] ?? f.holds[0] ?? f.holds[1] ?? 'fist';
}

function shieldMaterial(world: World, fighterId: number): Material {
  const f = world.fighters[fighterId];
  if (!f) return 'bronze';
  const held = f.holds[f.hand];
  if (held === 'largeShield') return 'wood';
  if (held === 'roundShield') return 'bronze';
  if (f.holds[0] === 'largeShield' || f.holds[1] === 'largeShield') return 'wood';
  return 'bronze';
}

function thingWeapon(world: World, thingId: number): WeaponKind {
  const found = world.things.find((t) => t.id === thingId);
  return found?.kind ?? 'sword';
}

/** True when a flying projectile is within near-miss distance of (x, y). */
function nearFlyingThing(world: World, x: number, y: number, radius = 3.8): boolean {
  for (const t of world.things) {
    if (t.mode !== 'air' || t.falls > 0) continue;
    const [dx, dy] = wrapDelta(world, t.x - x, t.y - y);
    if (dx * dx + dy * dy <= radius * radius) return true;
  }
  return false;
}

function trigger(
  recipe: RecipeId,
  cacheKey: string,
  params: Omit<RecipeParams, 'variation' | 'version'>,
  pan: number,
  gain = 1,
): SoundTrigger {
  return { recipe, cacheKey, params, pan, gain };
}

type Handler<T extends GameEvent['type']> = (
  event: Extract<GameEvent, { type: T }>,
  world: World,
  pan: number,
) => EventOutcome;

const HANDLERS: { [T in GameEvent['type']]: Handler<T> } = {
  step(_e, _w, pan) {
    return {
      triggers: [trigger('step', 'step', { material: 'sand', weight: 0.2, force: 0.6 }, pan)],
    };
  },

  swing(e, _w, pan) {
    const w = WEAPON_AUDIO[e.kind];
    return {
      triggers: [
        trigger(
          'swing',
          `swing:${e.kind}`,
          { material: w.material, secondary: w.secondary, weight: w.weight, force: 0.9, weapon: e.kind },
          pan,
        ),
      ],
    };
  },

  hit(e, _w, pan) {
    const w = WEAPON_AUDIO[e.kind];
    if (e.kills) {
      return {
        triggers: [
          trigger(
            'hitKill',
            `hitKill:${e.kind}`,
            { material: w.material, secondary: 'flesh', weight: w.weight, force: e.thrown ? 1.15 : 1.0, weapon: e.kind },
            pan,
          ),
        ],
        crowd: 'excitement',
      };
    }
    if (e.thrown && w.blade) {
      return {
        triggers: [
          trigger(
            'hitPommel',
            `hitPommel:${e.kind}`,
            { material: w.secondary, secondary: 'flesh', weight: w.weight, force: 1.0, weapon: e.kind },
            pan,
          ),
        ],
        crowd: 'excitement',
      };
    }
    return {
      triggers: [
        trigger(
          'hitBlunt',
          `hitBlunt:${e.kind}`,
          { material: w.material, secondary: 'flesh', weight: w.weight, force: e.thrown ? 1.1 : 0.95, weapon: e.kind },
          pan,
        ),
      ],
      crowd: 'excitement',
    };
  },

  clash(e, world, pan) {
    const a = WEAPON_AUDIO[activeWeapon(world, e.a)];
    const b = WEAPON_AUDIO[activeWeapon(world, e.b)];
    const weight = (a.weight + b.weight) * 0.5;
    const key = a.material <= b.material ? `${a.material}:${b.material}` : `${b.material}:${a.material}`;
    return {
      triggers: [
        trigger(
          'clash',
          `clash:${key}:${weight > 0.7 ? 'h' : 'l'}`,
          { material: a.material, secondary: b.material, weight, force: 1.05 },
          pan,
        ),
      ],
      crowd: 'excitement',
    };
  },

  block(e, world, pan) {
    const atk = WEAPON_AUDIO[e.kind];
    const who = world.fighters[e.who];
    // Without a shield only a fist is stopped, by arms or by what they hold: a dull blow, no metal
    if (e.kind === 'fist' && who && !who.holds[0]?.includes('Shield')) return { triggers: [trigger('hitBlunt', 'hitBlunt:fist', { material: 'flesh', secondary: 'flesh', weight: atk.weight, force: 0.7, weapon: 'fist' }, pan, 0.8)] };
    const shieldMat = shieldMaterial(world, e.who);
    if (e.perfect) {
      return {
        triggers: [
          trigger(
            'blockPerfect',
            `blockPerfect:${shieldMat}`,
            { material: atk.material, secondary: shieldMat, weight: atk.weight, force: 1.15, weapon: e.kind },
            pan,
          ),
        ],
        crowd: 'gasp',
      };
    }
    if (e.broken) {
      return {
        triggers: [
          trigger(
            'blockBroken',
            `blockBroken:${shieldMat}`,
            { material: atk.material, secondary: shieldMat, weight: Math.max(0.85, atk.weight), force: 1.25, weapon: e.kind },
            pan,
          ),
        ],
        crowd: 'excitement',
      };
    }
    const tears = e.kind !== 'fist' && WEAPONS[e.kind].tearsShield;
    return {
      triggers: [
        trigger(
          'block',
          `block:${atk.material}:${shieldMat}:${tears ? 1 : 0}`,
          { material: atk.material, secondary: shieldMat, weight: atk.weight, force: 1.0, weapon: e.kind, flag: tears },
          pan,
        ),
      ],
      crowd: 'excitement',
    };
  },

  throw(e, _w, pan) {
    const w = WEAPON_AUDIO[e.kind];
    return {
      triggers: [
        trigger(
          'throw',
          `throw:${e.kind}`,
          { material: w.material, secondary: w.secondary, weight: w.weight, force: 1.0, weapon: e.kind },
          pan,
        ),
      ],
    };
  },

  deflect(e, world, pan) {
    const kind = thingWeapon(world, e.thing);
    const w = WEAPON_AUDIO[kind];
    return {
      triggers: [
        trigger('deflect', `deflect:${w.material}`, { material: w.material, weight: w.weight, force: 1.1, weapon: kind }, pan),
      ],
      crowd: 'gasp',
    };
  },

  catch(e, world, pan) {
    const kind = thingWeapon(world, e.thing);
    const w = WEAPON_AUDIO[kind];
    return {
      triggers: [
        trigger('catch', `catch:${w.material}`, { material: w.material, weight: w.weight, force: 1.0, weapon: kind }, pan),
      ],
      crowd: 'gasp',
    };
  },

  edge(_e, _w, pan) {
    return {
      triggers: [trigger('edge', 'edge', { material: 'iron', weight: 0.5, force: 1.0 }, pan)],
    };
  },

  wall(e, _w, pan) {
    const w = WEAPON_AUDIO[e.kind];
    if (e.sticks) {
      return {
        triggers: [
          trigger(
            'wallStick',
            `wallStick:${e.kind}`,
            { material: w.material, secondary: 'stone', weight: w.weight, force: 1.05, weapon: e.kind },
            pan,
          ),
        ],
      };
    }
    return {
      triggers: [
        trigger(
          'wallBounce',
          `wallBounce:${e.kind}`,
          { material: w.material, secondary: 'stone', weight: w.weight, force: 0.95, weapon: e.kind },
          pan,
        ),
      ],
    };
  },

  land(e, _w, pan) {
    const w = WEAPON_AUDIO[e.kind];
    return {
      triggers: [
        trigger(
          'land',
          `land:${e.kind}`,
          { material: w.material, secondary: 'sand', weight: w.weight, force: 0.75, weapon: e.kind },
          pan,
        ),
      ],
    };
  },

  pickup(e, _w, pan) {
    const w = WEAPON_AUDIO[e.kind];
    return {
      triggers: [
        trigger(
          'pickup',
          `pickup:${e.kind}`,
          { material: w.material, secondary: w.secondary, weight: w.weight, force: 0.7, weapon: e.kind },
          pan,
        ),
      ],
    };
  },

  drop(e, _w, pan) {
    const w = WEAPON_AUDIO[e.kind];
    return {
      triggers: [
        trigger(
          'drop',
          `drop:${e.kind}`,
          { material: w.material, secondary: 'sand', weight: w.weight, force: 0.7, weapon: e.kind },
          pan,
        ),
      ],
    };
  },

  roll(e, world, pan) {
    const nearMiss = nearFlyingThing(world, e.x, e.y);
    return {
      triggers: [trigger('roll', 'roll', { material: 'sand', weight: 0.5, force: 0.9 }, pan)],
      crowd: nearMiss ? 'gasp' : undefined,
    };
  },

  down(_e, _w, pan) {
    return {
      triggers: [trigger('down', 'down', { material: 'flesh', secondary: 'sand', weight: 0.8, force: 1.0 }, pan)],
      crowd: 'excitement',
    };
  },

  jump(_e, _w, pan) {
    return {
      triggers: [trigger('jump', 'jump', { material: 'flesh', secondary: 'sand', weight: 0.8, force: 1.0 }, pan)],
      crowd: 'excitement',
    };
  },

  lands(e, _w, pan) {
    return { triggers: [trigger('down', 'down', { material: 'flesh', secondary: 'sand', weight: 0.8, force: 1.0 }, pan)], crowd: e.on < 0 ? 'groan' : 'excitement' };
  },

  punch(e, _w, pan) {
    const fatal = e.left <= 0;
    const progress = 1 - Math.max(0, Math.min(8, e.left)) / 8;
    return {
      triggers: [
        trigger(
          'punch',
          `punch:${fatal ? 'kill' : 'hit'}`,
          { material: 'flesh', weight: 0.35 + 0.35 * progress, force: 0.75 + 0.55 * progress, flag: fatal },
          pan,
        ),
      ],
      crowd: 'excitement',
    };
  },

  death(_e, _w, pan) {
    return {
      triggers: [trigger('death', 'death', { material: 'flesh', secondary: 'sand', weight: 0.85, force: 1.2 }, pan)],
      crowd: 'roar',
    };
  },

  box(e, _w, pan) {
    const heavy = WEAPONS[e.kind].hands === 2;
    return {
      triggers: [
        trigger(
          'box',
          `box:${heavy ? 'heavy' : 'light'}`,
          { material: 'wood', secondary: 'iron', weight: heavy ? 0.9 : 0.5, force: heavy ? 1.15 : 0.9, flag: heavy },
          pan,
        ),
      ],
    };
  },

  stoneThrown(e, _w, pan) {
    const isSpear = e.kind === 'spear';
    return {
      triggers: [
        trigger(
          'stoneThrown',
          `stoneThrown:${e.kind}`,
          { material: isSpear ? 'iron' : 'stone', weight: isSpear ? 0.5 : 0.6, force: 0.95, duration: e.landsIn, flag: isSpear },
          pan,
        ),
      ],
    };
  },

  stoneLands(e, _w, pan) {
    if (e.kind === 'spear') {
      return {
        triggers: [
          trigger(
            'spearLands',
            'spearLands',
            { material: 'iron', secondary: 'wood', weight: 0.58, force: 1.05, weapon: 'spear' },
            pan,
          ),
        ],
      };
    }
    return {
      triggers: [
        trigger(
          'stoneLands',
          'stoneLands:stone',
          { material: 'stone', secondary: 'sand', weight: 0.7, force: 1.05, flag: false },
          pan,
        ),
      ],
    };
  },

  twoLeft(_e, _w, _pan) {
    return {
      triggers: [trigger('twoLeft', 'twoLeft', { material: 'bronze', weight: 0.9, force: 1.0 }, 0)],
      crowd: 'twoLeft',
    };
  },

  roundStart(_e, _w, _pan) {
    return {
      triggers: [trigger('roundStart', 'roundStart', { material: 'bronze', secondary: 'iron', weight: 0.9, force: 1.0 }, 0)],
    };
  },

  roundOver(e, _w, _pan) {
    const hasWinner = e.winner >= 0;
    return {
      triggers: [
        trigger(
          'roundOver',
          `roundOver:${hasWinner ? 'win' : 'draw'}`,
          { material: 'bronze', weight: 0.9, force: hasWinner ? 1.0 : 0.25 },
          0,
        ),
      ],
      crowd: hasWinner ? 'cheer' : 'groan',
    };
  },
};

export const HANDLED_EVENTS = Object.keys(HANDLERS) as GameEvent['type'][];

/** Map any GameEvent to its sound triggers and optional crowd reaction. */
export function mapEvent(event: GameEvent, world: World): EventOutcome {
  const pan = panOf(event.x, world.arena.width);
  const handler = HANDLERS[event.type] as (e: GameEvent, w: World, p: number) => EventOutcome;
  return handler(event, world, pan);
}
