# How Morituri is built

One rule carries everything: **the rules know nothing about the picture, the sound or the menus.** They get inputs, count steps, and say what happened. Everything else looks at the state and listens to the events. So the rules can be tested without a browser, bots can play thousands of rounds in a minute, and later a server can run the same code.

```
input (controller, keyboard, phone) ─┐
bots ────────────────────────────────┼─> src/sim ──> state + events ──> src/view  
network, later ──────────────────────┘                              ├─> src/sound, src/music
                                                                    └─> src/ui     (menus, signs)
```

**The picture is drawn with three.js (R0gner/couchgames#35)**, its `WebGPURenderer`: WebGPU where there is one, otherwise WebGL 2 by itself. The version is pinned exactly. Only `src/view/` may import it.

## Folders

| | what | may import |
|---|---|---|
| `src/sim/` | rules, arenas, bots. No DOM, no engine, no clock, no `Math.random()` | only itself |
| `src/view/` | the picture with three.js: stage, light, arena, fighters, things, blood, dust, camera | `sim` (types, numbers), three.js |
| `src/sound/`, `src/music/` | Web Audio | `sim` (types) |
| `src/ui/` | menus, settings, signs above the picture, plain DOM | `sim` (types), `i18n`, `input` |
| `src/i18n/` | `en.ts`, `de.ts`, all visible text | nothing |
| `src/input/` | devices to `Input` | `sim` (types), SDK |
| `src/lobby.ts` | the only place that knows the Couchgames SDK | SDK |
| `src/game.ts` | puts it together: loop, match, who plays | everything |
| `art/` | Blender scripts, one per model | |
| `public/models/` | the finished `.glb` | |
| `tests/unit/`, `tests/e2e/` | Vitest, Playwright | |

A test checks the column on the right.

## Time

The rules run at **60 steps per second**, always. The picture runs as fast as the screen and blends between the last two steps. The slow motion after the last kill does not change the rules: `game.ts` does fewer steps per second, and the view gets the same factor.

Everything random comes from `world.rng` (seeded). The same seed and the same inputs give the same round, bit by bit. A test plays the same round twice and compares.

## The state (`src/sim/types.ts`)

Metres, seconds, radians. `x` to the right, `y` downwards on the screen; the view turns that into x and z of three.js. An angle of 0 looks to the right and grows clockwise.

```ts
export type HandSide = 0 | 1;                       // 0 left, 1 right
export type WeaponKind =
  | 'sword' | 'spear' | 'axe' | 'roundShield' | 'largeShield'
  | 'greatsword' | 'halberd' | 'longSpear' | 'stone';

/** What a device, a bot or the network says for one step. */
export interface Input {
  moveX: number; moveY: number;                     // -1..1, length at most 1
  lookX: number; lookY: number;                     // 0,0: look where one walks
  hand: [boolean, boolean];                         // held down
  throw: [boolean, boolean];
  roll: boolean;
  jump: boolean;
}

export type FighterState =
  | 'rising' | 'free' | 'strike' | 'raise' | 'throw' | 'roll' | 'stagger'
  | 'down' | 'getup' | 'jump' | 'pin' | 'pinned' | 'dead';

export type StrikePhase = 'windup' | 'active' | 'recover';

export interface Fighter {
  id: number;                                       // place in world.fighters
  person: string;                                   // id from the lobby, or 'bot-1'
  x: number; y: number; vx: number; vy: number;
  angle: number;
  state: FighterState;
  time: number;                                     // seconds in this state
  phase: StrikePhase | null;                        // strike, throw and bash
  hand: HandSide;                                   // the one that does it
  combo: number;                                    // which strike of the row, for the movement
  holds: [WeaponKind | null, WeaponKind | null];    // both hands: the same in both
  low: boolean;                                     // rolling: what flies passes above
  other: number;                                    // the one below or above, else -1
  punches: number;                                  // taken while pinned
  rollAgain: number;                                // seconds until the next roll
}

/** Lies on the ground, flies, or sticks in a wall. */
export interface Thing {
  id: number;
  kind: WeaponKind;
  mode: 'ground' | 'air' | 'stuck';
  x: number; y: number; vx: number; vy: number;
  height: number;                                   // above the sand, only for the picture
  angle: number;                                    // where the blade points
  spin: number;                                     // radians per second
  owner: number;                                    // who threw it, -1 nobody
  crossed: number;                                  // edges since the throw
}

export interface Box { x: number; y: number; inside: WeaponKind; opensIn: number }
export interface Stone { x: number; y: number; from: number; landsIn: number; kind: 'stone' | 'spear' }

export interface World {
  step: number;
  arena: Arena;
  phase: 'rise' | 'fight' | 'over';
  time: number;                                     // seconds in this phase
  fighters: Fighter[];
  things: Thing[];
  boxes: Box[];
  stones: Stone[];                                  // on their way down
  winner: number;                                   // -1: nobody yet, or nobody at all
  events: GameEvent[];                              // of the last step only
  rng: Rng;
}
```

An arena is data: `{ id, width, height, walls: Rect[], columns: Circle[], places: Point[], boxes: Point[] }`. An open edge is simply an edge without a wall.

## The events

One list, emptied at the beginning of each step. Whoever wants to react to something reads it here and does not compare states.

```ts
export type GameEvent = { x: number; y: number } & (
  | { type: 'step'; who: number }                                        // a foot touches the sand
  | { type: 'swing'; who: number; kind: WeaponKind | 'fist' }            // the active time begins
  | { type: 'hit'; who: number; by: number; kind: WeaponKind | 'fist'; angle: number; thrown: boolean; kills: boolean }
  | { type: 'clash'; a: number; b: number }                              // two weapons meet
  | { type: 'block'; who: number; by: number; kind: WeaponKind | 'fist'; perfect: boolean; broken: boolean }
  | { type: 'throw'; who: number; thing: number; kind: WeaponKind }
  | { type: 'deflect'; who: number; thing: number }                      // hit out of the air
  | { type: 'catch'; who: number; thing: number }
  | { type: 'edge'; thing: number }                                      // flies through an open edge
  | { type: 'wall'; thing: number; kind: WeaponKind; sticks: boolean }
  | { type: 'land'; thing: number; kind: WeaponKind }
  | { type: 'pickup'; who: number; kind: WeaponKind; hand: HandSide }
  | { type: 'drop'; who: number; kind: WeaponKind }
  | { type: 'roll'; who: number }
  | { type: 'down'; who: number }
  | { type: 'jump'; who: number; on: number }
  | { type: 'punch'; who: number; on: number; left: number }             // while sitting on somebody
  | { type: 'death'; who: number; by: number; kind: WeaponKind | 'fist' | 'stone'; angle: number }
  | { type: 'box'; kind: WeaponKind }
  | { type: 'stoneThrown'; from: number; landsIn: number }
  | { type: 'stoneLands'; from: number }
  | { type: 'twoLeft' }
  | { type: 'roundStart' } | { type: 'roundOver'; winner: number }
);
```

## The surface of the rules (`src/sim/index.ts`)

```ts
createWorld(options: { arena: Arena; people: string[]; seed: number }): World
stepWorld(world: World, inputs: readonly Input[]): void      // changes the world, no copy
botInput(world: World, who: number, brain: Brain): Input
createMatch(options: MatchOptions): Match                    // rounds, who has how many, which arena next
wrapDelta(world, dx, dy): [number, number]                   // the short way around the edge
```

## The picture

- `view.show(world, before, blend, slow)` is called for every picture. It keeps a pool of entities and never asks the rules for anything else.
- **An open edge:** whatever is closer than 1.5 m to it is drawn a second time on the other side, so that nobody jumps.
- Movement of the figures: legs from the speed, arms from `state`, `phase` and the weapon. The times come from `src/sim/weapons.ts`, the movement stretches itself to them.
- Everything that stays (blood, footprints) is painted into one texture for the ground, not kept as objects.
- Quality: `low`, `middle`, `high` (shadows, resolution, particles). It lowers itself when pictures take longer than 20 ms for two seconds.

## Trying things out

- `#lab`: every figure, weapon, movement and sound, one by one, with a slider for the time. Needed for looking at things and for the pictures in tests.
- `#play=bots&arena=<id>&seed=<n>`: a round of bots at once, `&speed=8` faster.
- `window.morituri` in test builds: the world, the inputs, a step by hand. Browser tests use that, not the clock.
