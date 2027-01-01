# How Morituri is built

One rule carries everything: **the rules know nothing about the picture, the sound or the menus.** They get inputs, count steps, and say what happened. Everything else looks at the state and listens to the events. So the rules can be tested without a browser, bots can play thousands of rounds in a minute, and a server runs the same code.

```
input (controller, keyboard, phone) ─┐
bots ────────────────────────────────┼─> src/sim ──> state + events ──> src/view  
the network ─────────────────────────┘                              ├─> src/sound, src/music
                                                                    └─> src/ui     (menus, signs)
```

**The picture is drawn with three.js (couchgames-gg/couchgames#35)**, its `WebGPURenderer`: WebGPU where there is one, otherwise WebGL 2 by itself. The version is pinned exactly. Only `src/view/` may import it.

## Folders

| | what | may import |
|---|---|---|
| `src/sim/` | rules, arenas, bots. No DOM, no engine, no clock, no `Math.random()` | only itself |
| `src/view/` | the picture with three.js: stage, light, arena, fighters, things, blood, dust, camera. `renderer.ts` is the only place that makes a renderer (`?renderer=old`: the `WebGLRenderer`), `labstage.ts` shows an object in the lab | `sim` (types, numbers), `landing` (only the lab), `address`, `report`, `mood`, three.js |
| `src/audio.ts` | the one AudioContext of the page, and the limiter in front of the loudspeakers | nothing |
| `src/mood.ts` | how excited the audience is, and how long it still cheers. The sound moves it on, the sound and the people in the stands both go by it | `sim` (types) |
| `src/sound/`, `src/music/` | Web Audio | `sim` (types), `audio`, `mood`, `i18n` for the lab |
| `src/ui/` | menus, settings, signs above the picture, plain DOM | `sim` (types), `i18n`, `input`, `names` |
| `src/names.ts`, `src/ownnames.ts` | what a name may look like, and the names and colours that are kept on this device, by what somebody holds | nothing, `names` |
| `src/net/` | playing online, pure, without a browser or a server: `stage.ts` (all that is the same everywhere, in ticks), `room.ts` (orders the inputs, the `Game` of `couchgames-sdk/net`), `client.ts` (guesses ahead and goes back), `check.ts` (whether a state from somewhere else is one), `digest.ts` (what is kept instead of a key), `ready.ts` (whom the first page waits for, and who leads), `codes.ts` (codes as people write them) | `sim`, `names`, `couchgames-sdk/net` |
| `src/online.ts` | the `Rules` for `couchgames-sdk/net`: the room with its bots and colours, for the server and for a page | `net`, `people`, `couchgames-sdk/net` |
| `src/line.ts` | the connection of a page, for as long as it is open. Who sits here and in which room it gets from a `Table`: `Visit` for the lobby, `RoomTable` in `src/room.ts` for a room with a code | `net`, `lobby`, `online`, `couchgames-sdk/net` |
| `src/room.ts` | the `Table` of a room without a lobby: its code, its link, and the places of this device, kept until the tab is closed | `net`, `line`, `people` |
| `server/` | the server for playing online: `server.ts` (sockets, `/healthz`), `page.ts` (gives out `dist/` with `npm run server`). Rooms, codes, places and limits are those of `couchgames-sdk/net/server` | `online` |
| `src/i18n/` | `en.ts`, `de.ts`, all visible text | nothing |
| `src/input/` | devices to `Input`. `mouse.ts` decides whether somebody aims with the mouse, `aside.ts` what a page like the ring has for itself | `sim` (types), SDK |
| `src/aim.ts` | from the pointer to where somebody looks, as they are drawn. The view says which place is seen at a pixel (`place()`) | `sim` |
| `src/lobby.ts` | the only place that knows the Couchgames SDK | SDK |
| `src/landing.ts` | holds a hit back until the drawn weapon is there, for picture, sound and signs alike | `sim` |
| `src/game.ts` | hands inputs to a stage, and what happens there to picture, sound and signs. The stage is that of the page (`net/local.ts`) or that of a server (`net/client.ts`), the rest is the same | everything |
| `src/flow.ts` | puts it together: which menu is open, who plays, pause, coming and going | everything |
| `src/kept.ts` | what a match needs to go on after the page was loaded again, because the picture did not come back | `sim` |
| `src/people.ts` | who is there: from the lobby, or whoever has pressed something. Bots. | everything |
| `src/lab.ts` | the frame of `#lab`. What is shown there comes from `lab.ts` in each folder | everything |
| `src/ring/` | `#lab=ring`: a fight against three who only stand there, to try finished sounds. `stage.ts` (the rules, without an end), `list.ts` (the list at the edge), `marks.ts` (what is chosen and what somebody thinks of it), and for the notes below `notes.ts` (choice, recording, field), `heard.ts`, `told.ts`, `voice.ts` (the microphone), `phone.ts` (one that is somewhere else), `post.ts` (the way there), `listener.ts` (whether somebody listens) | everything |
| `src/speed.ts`, `src/speedtext.ts` | `#lab=speed`: how quickly this device draws, as a text to be copied | everything |
| `src/report.ts` | what has gone wrong on this device, and where a page stopped that hung. Kept on the device for the last three pages, shown by `#lab=speed` | nothing, all may import it |
| `src/labitem.ts` | the types for it | nothing, all may import it |
| `src/main.ts` | the beginning: address, lobby, game or lab | everything |
| `art/` | Blender scripts, one per model | |
| `public/models/` | the finished `.glb`. Loaded with their hash, see `deploy/README.md`, so that nobody who plays gets those of the next version | |
| `tests/unit/`, `tests/e2e/` | Vitest, Playwright | |

A test checks the column on the right.

## Time

The rules run at **60 steps per second**, always. The picture runs as fast as the screen and blends between the last two steps: places, but also speed, stride and time (`midway`). Whatever is taken from a step as it is comes in jumps at 75, 144 or 165 pictures per second, and a head then goes back and forth; `tests/unit/view/steady.test.ts` looks for it, see "What looks wrong". The slow motion after the last kill does not change the rules: `net/stage.ts` does fewer steps per second (`slowOf`), and the view gets the same factor. Once every person of a round is dead and only bots are left, a tick does two steps (`HURRY`), at one screen and online, and the bots get `reckless`. So one picture may be two steps after the last: whoever needs the time in the picture takes `restOf(frame)` and never assumes that `before` is one step ago. Whatever is only for the eye (from one movement into the next, the way of a weapon into whoever it met, a breath) takes as long as it is seen, `paceOf(slow)`, and the trunk swings less far: as far as always at twice the speed would take four times the force.

Everything random comes from `world.rng` (seeded). The same seed and the same inputs give the same round, bit by bit. A test plays the same round twice and compares.

## Playing online

Only inputs travel. The server orders them, says for each tick which ones count, and computes the same stage as every device. A device runs a little ahead with its own inputs and what it guesses of the others, and goes back when it was wrong. Nothing final (a death, the end of a round) is shown before the server has said it. Why it is done like this, and what was measured: #12.

Lines, rooms, codes, places and coming back are those of `couchgames-sdk/net`, see `docs/netcode.md` of Couchgames. **It also decides who "the server" is:** the real one, or the page of somebody if all devices reach it directly and clearly faster. `room.ts` runs there or here and is moved with `save()` and `load()`, so everything it needs to go on is in its state, and `load()` believes nothing. Whoever goes on after a change first asks the devices what they have (`have`): what two devices say the same has happened. Of what only one device knows, only the inputs of its own people count, and if it is the last one there its word is taken, but no match begins or ends with it. Everybody gets exactly the orders they miss, or the whole stage if they had seen something else, and the time that went by is made up for. `tests/unit/net/changes.test.ts` looks for deaths that are taken back and blows that are lost. The state goes to a page, so there are no keys in it, only their digests (`digest.ts`). How long it takes until others see a blow: `MEASURE=1 npx vitest run tests/unit/net/lag --reporter=verbose`.

- **A tick is always 1/60 of a real second.** All that has to be the same everywhere is in `Stage`, plain data. Whoever adds something that all have to agree on puts it there and changes it only in `tick()`.
- **Page and server only play together with the same `src/sim/` and `src/net/`**: `tools/rules.mjs` makes a word out of them, both sides have it built in, and the version of the SDK counts as well. A page with another one loads itself again.
- **At one screen it is the same code** with a delay of 0 and without a server.
- **The shape of the arena is part of the state, and there is one place that knows it: `world.arena`.** `arenaOf(id, people, shape)` makes it (`src/sim/arenas/`), 16:9 without a shape. At one screen `Game` asks `Flow` for the window with every picture and writes it into `match.shape`, which counts from the next round on. The network never brings a shape, so online it is 16:9 for everybody. In the text of a state `arena` is `null`, or its shape if it is another one, and `net/check.ts` believes only those between `SHAPE.least` and `SHAPE.most`. Whoever needs a size takes it from `world.arena`, never from `SMALL` or `LARGE`.
- On a phone the fight waits until the page fills the screen (`FullScreen.begin()`), or its first arena would be that of the smaller window. The picture (`#stage`) begins beside the hole of the camera and ends 32 px before the edge where the thumb is, so with up to four people nobody rises below a button.
- **Without the lobby** somebody opens a room on the first page, others come with its code or its link (`#room=`). The rules of play are the same. Every device speaks for the people who sit there, bots fill the rest. After a new start of the server everybody is together again under the same code. A room is closed when nobody has touched a page in it for 30 minutes (`Room.idle`, the rest does `couchgames-sdk/net`), and gone two minutes after the last one has left.
- Try it: `npm run server` and two windows of http://localhost:8090, or `npx couchgames-lobby http://localhost:8090 --mode own`.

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
  strike: boolean;
  block: boolean;                                   // held down
  throw: boolean;
  take: boolean;                                    // a tap picks up, held it swaps
  roll: boolean;
  jump: boolean;
}

/** What still counts for a moment after it was pressed */
export type Button = 'strike' | 'throw' | 'take' | 'roll' | 'jump';

export type FighterState =
  | 'rising' | 'free' | 'strike' | 'raise' | 'throw' | 'roll' | 'stagger'
  | 'down' | 'getup' | 'jump' | 'missed' | 'pin' | 'pinned' | 'dead';   // raise: blocks, with fists, a weapon or a shield (guardOf). jump: throws themselves forward, missed: lies there on the belly after it

export type StrikePhase = 'windup' | 'active' | 'recover';

export interface Fighter {
  id: number;                                       // place in world.fighters
  person: string;                                   // id from the lobby, or 'bot-1'
  x: number; y: number; vx: number; vy: number;
  angle: number;
  state: FighterState;
  time: number;                                     // seconds in this state
  lasts: number;                                    // so many seconds long: stagger, down, getup, jump, missed. 0: the state knows it itself
  phase: StrikePhase | null;                        // strike, throw and bash
  hand: HandSide;                                   // the one that does it
  combo: number;                                    // which strike of the row, for the movement: 0, 1, 2 ...
  row: number;                                      // seconds left in which the next strike still belongs to the row
  struck: number[];                                 // whom this strike has met already
  holds: [WeaponKind | null, WeaponKind | null];    // a shield is always in the left hand, a weapon in the right one, something for both hands is the same in both
  low: boolean;                                     // rolling: what flies passes above
  other: number;                                    // the one below or above, else -1
  punches: number;                                  // taken while pinned
  fists: number;                                    // taken while standing, the third knocks down
  fistsFor: number;                                 // seconds left in which they count together
  rollAgain: number;                                // seconds until the next roll
  walked: number;                                   // metres on the feet: a foot touches the sand every numbers.STRIDE
  before: Input;                                    // of the last step: what is new in this one has just been pressed
  early: Record<Button, number>;                    // seconds left in which something pressed still counts
  held: number;                                     // seconds since the button to pick up was pressed, also after it was let go
  fresh: boolean;                                   // that press came after a rest: only then it can catch
  wants: boolean;                                   // that press has not taken anything yet
  blocks: number;                                   // seconds since the block button was pressed, also after it was let go
  sharp: boolean;                                   // that press came after a rest: only then a shield can block perfectly
  lowers: number;                                   // seconds until a hand can strike again after a shield was held up
  spared: number;                                   // seconds until a stone from the stands can hit again
  safe: number;                                     // seconds in which nothing hits: their device has just gone
  mark: Mark | null;                                // only the dead: where their next stone comes down
}

/** Where somebody who is dead aims from the stands. All can see it. */
export interface Mark { x: number; y: number; again: number /* seconds until the next stone */ }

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
  falls: number;                                    // seconds until it lies on the ground, harmless by then. 0: it flies
  into: number;                                     // who has died of this throw: it is in them until somebody picks it up. -1: nobody
  passed: number[];                                 // who rolled below it: it does not steer to them until the next edge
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
  leaving: string[];                                // who has gone and dies at the beginning of the next step
  winner: number;                                   // -1: nobody yet, or nobody at all
  events: GameEvent[];                              // of the last step only
  nextThing: number;                                // the id of the next thing
  nextBox: number;                                  // seconds of the fight at which the next box is thought about
  nextSpear: number;                                // the same for the next spear from the stands
  quiet: number;                                    // seconds since the last two have met. Only counts while two are left.
  edge: number;                                     // this share of the width and the height is closed, half of it on each side: openGround(world). 0: nothing
  rng: Rng;
}
```

An arena is data: `{ id, width, height, walls: Rect[], columns: Column[], places: Point[], boxes: Point[] }`. 0,0 is its upper left corner, `x` and `y` of a `Rect` are its upper left corner as well. `places` are in the order around the middle, so that few people get places far from each other. The first of `boxes` is the middle, for the heavy things, the others lie around it, shields and blades by turns, and what lies opposite is half the list further. A column that is `low` is broken off: it stops feet, but neither what flies nor a strike. An open edge is simply an edge without a wall. Every arena has a file in `src/sim/arenas/` with a small one (up to four people) and a large one: `arenaOf(id, people)`.

All of it is plain data without functions, so that it can be compared, copied and sent. `Rng` is only `{ state }`, the functions are in `src/sim/rng.ts`: `random(rng)`, `between`, `whole`, `pick`, `shuffled`.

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
  | { type: 'jump'; who: number }                                        // forward onto the ground, wherever that ends
  | { type: 'lands'; who: number; on: number }                           // after it: on whom, -1 missed
  | { type: 'punch'; who: number; on: number; left: number }             // while sitting on somebody
  | { type: 'death'; who: number; by: number; kind: WeaponKind | 'fist' | 'stone'; angle: number }
  | { type: 'box'; kind: WeaponKind }
  | { type: 'stoneThrown'; from: number; landsIn: number; kind: 'stone' | 'spear' }  // x, y: where it will land
  | { type: 'stoneLands'; from: number; kind: 'stone' | 'spear' }
  | { type: 'twoLeft' }
  | { type: 'roundStart' } | { type: 'roundOver'; winner: number }
);
```

## The surface of the rules (`src/sim/index.ts`)

```ts
createWorld(options: { arena: Arena; people: string[]; seed: number }): World
stepWorld(world: World, inputs: readonly Input[]): void      // changes the world, no copy
leave(world: World, person: string): void                    // dies in the next step, killed by nobody (by -1). Newcomers play from the next round on.
remember(world: World): Before                               // where everything is, before a step, for blending, and which step it was
restOf(frame): number                                        // seconds of the rules from this picture to the last step
paceOf(slow: number): number                                 // seconds of the rules in one that is seen: 1, or 2 while only bots are left
midway(arena, before, now: Fighter, blend): Fighter          // somebody between two steps, as the picture needs them
createBrain(grade: Grade, seed: number): Brain
botInput(world, who: number, brain: Brain, reckless?): Input // may change the brain, never the world. reckless: only bots are left
createMatch(options: MatchOptions): Match                    // rounds, who has how many, which arena next
startRound(match: Match): World
endRound(match: Match, world: World): void                   // then match.winner is there, or startRound() again
wrapDelta(world, dx, dy): [number, number]                   // the short way around the edge
```

`match.people` may change between two rounds: whoever comes late plays from the next one on.

## Who gets what for every picture

Several steps can lie between two pictures, or none. So nobody reads `world.events`: `game.ts` collects them and gives everybody the same `Frame`:

```ts
export interface Frame {
  world: World;
  before: Before;                                   // places and angles one step ago, two while only bots are left
  blend: number;                                    // 0: as in before, 1: as in world
  slow: number;                                     // 1: real time, 0.12: after the last kill
  seconds: number;                                  // real time since the last picture
  events: readonly GameEvent[];                     // of all steps since the last picture
  soon?: readonly GameEvent[];                      // has just happened in the rules and comes in `events` when the weapon is seen there
  end?: { seed: number; match: boolean };           // once it is decided: the same number for everybody, and whether the match is won as well
  meets?: ReadonlyMap<number, Meeting>;             // by who strikes: whom they have met, and since when
}
```

**A hit is seen when the weapon is there.** The rules find out whom a strike meets in the first step of its active time, for the whole angle. The drawn weapon still has its way before it. So `landing.ts` holds back everything that belongs to the hit (blood, sound, shake, what falls out of the hands, the fall itself) for two steps, in the last kill for 0.06 s, which is half a second in slow motion: then the camera is down there. Until then `world` in the frame shows whoever is hit as they were. Meanwhile `src/view/fighter/aim.ts` brings the weapon to them, with a lunge, a turn and a lean. That would be a jump within two steps, so it begins in the windup: whom the blow will meet if both go on as they do is known up to 0.3 s before, also somebody who only walks into its end, and whoever strikes steps towards them. All of that is found out from everybody as they are in this picture (`midway`), never from the step. The rules know nothing of it, and nobody else may delay anything on their own, or picture and sound drift apart.

**What is thrown and kills stays in the body.** The rules say in whom (`Thing.into`) and where the thing can be picked up, everything else is a matter of the picture (`src/view/things/stuck.ts`): it goes in where the real body is nearest to its way, hangs on that bone while the body falls, and tips to a slant above whoever lies there, with its handle towards the place of the rules. What does not kill reaches the skin and jumps off it (`bounced()` in `pose.ts`). `npm run moves -- --thrown` throws every weapon from eight sides, as the last kill and in the middle of a round, and lists how deep it is, how far it comes out behind, how long it is seen from above and how far it is from the place of the rules. `stuck.test.ts` holds that.

Picture, sound, music and signs have the same form. Each folder exports it from its `index.ts`, `game.ts` puts them into one list:

```ts
export interface Part {
  begin(world: World, people: readonly Person[]): void;      // a new round. Person: { id, name, color, bot }
  show(frame: Frame): void;
}
```

## Finished sounds

All sounds are drawn in code. For some places there are finished files that sound better (#87): a blow with a blade, metal on a shield, and the audience. They may be part of the game but not be public, so **they are never committed here**, shown in a log or attached anywhere. They lie in the folder `morituri/` of a private repository, and `publish.yml` puts them into `sounds/morituri/`, which Git ignores. Everywhere else, in every checkout, pull request and test, they are missing and everything is drawn. So it is until they are loaded, and in browsers that do not know Opus (Safari before 18.4).

- `npm run recorded -- <folder> --blow K --metalWood H` packs a folder of WAV files with its `index.json` (needs ffmpeg): `fight.ogg` for every fight, and `ring.ogg` with all other variants, which only `#lab=ring` loads. What it writes into `sounds/morituri/` goes into the private repository as it is.
- `publish.yml` needs the secret `SOUNDS_KEY`, a key that can only read. If it is set and the files are missing or not those of their list (`-- --check`), nothing is published. To hear them on your own machine, with access: `git clone git@github.com:couchgames-gg/couchgames-sounds.git sounds`.
- `src/sound/files.ts` loads and decodes them at the side, and says which variant is heard in which place (`recordings.chosen`). `blows.ts` plays the air of a blow so early that it ends when the weapon arrives, and the hit with the event. The mixer treats a file like a drawn sound: voices, place, slow motion, loudness.
- `audience.ts` is the audience from files: two loops that never meet at the same place again, each calm and excited (`src/mood.ts`: how excited, by kills, by how many are left and by who lies on the ground), a cry at a kill with drums, shields and voices at random (`Cries`), and the cheering at the end, which goes on until the next round begins. Several kills within a third of a second are one cry. It has its own clock, so slow motion does not stretch it. What has files is silent in `crowd.ts`, place by place. After a change of its loudness: `REAL_SOUNDS=1 PRINT_SOUND_TABLE=1 npx playwright test clinks` listens to the real files, if they lie there.
- Tests bring small ones of their own (`recordedSounds`, `tests/unit/sound/made.ts`), whatever lies in `sounds/`.

## The picture

- `view.show(frame)` is called for every picture. It keeps a pool of entities and never asks the rules for anything else.
- **An open edge:** whatever is close to it is drawn a second time on the other side, so that nobody jumps. The picture ends there (`pictureIn` in `camera.ts`) and cuts whoever goes through, so nobody is seen whole twice. Behind a gate in a wall `covers.ts` does the same. What the window has beyond the picture is a dark frame: a place in the arena becomes a pixel only through `spot()`, and a pixel a place only through `place()`.
- Movement of the figures: legs from the speed, arms from `state`, `phase` and the weapon. The times come from `src/sim/weapons.ts`, the movement stretches itself to them.
- Everything that stays (blood, footprints) is painted into one texture for the ground, not kept as objects.
- Quality: `low`, `middle`, `high` (shadows, resolution, particles). It lowers itself when pictures take longer than 20 ms for two seconds.

## Trying things out

- `#lab`: every figure, weapon, movement, thing of the arena and sound, one by one, with a slider for the time. Needed for looking at things and for the pictures in tests. `#lab=<id>&t=<seconds>` opens one and stops it there, `&path=1` shows the way of the blade and what the rules count as a hit, `&helmet=0..3` and `&color=0..7` dress them. The settings lead there. Several versions of a model are compared there: `public/models/versions/<name>/<version>.glb` (`fighter`, `spear`, `helmetFins`, ...) shows up by itself as a button that goes on to the next one, `&v.<name>=<version>` in the address. The game never loads one. Whoever has decided moves the file to `public/models/<name>.glb` and deletes the folder. Each folder has a `lab.ts` with a list of `LabItem` (`src/labitem.ts`).
- `#play=bots&arena=<id>&seed=<n>`: a round of bots at once, `&speed=8` faster. `#play=keys`: into the fight with the keyboard, past the menu.
- `#lab=ring`: the real fight for trying finished sounds, also from the menu of the lab. One is bare, one holds a round shield and one a large one. In the list one flips through the variants of each place, and the next blow already sounds like it. Controller: the cross chooses, minus marks, plus folds the list away. Keyboard: arrows, Enter, Tab. `&arms=axe` (`both`, `sword`, `greatsword`) begins with another weapon.
- `window.morituri` in test builds: `flow.state`, `game.world`, `game.step(n)` goes on by hand and stops the clock, `hold(person, input)`. Browser tests use that, not the clock. `?draw=off` loads no picture at all.

### Notes from the ring

Whoever tries sounds says what they think of them without stopping. The ring sends notes to the page it comes from, if somebody listens there. The published game has nobody: then only the thumbs are there, they stay in the browser and are copied as text.

| | controller | keyboard | fingers |
|---|---|---|---|
| thumb up, thumb down | press the right stick, then up or down with it or the cross. Left and right: another sound of the last ones | T, G | two buttons at the left edge |
| talk, for as long as it is held, 60 s at most | hold the right stick (0.35 s) | V | the button below them |
| throw it away | left button | Escape | slide off the button |
| a phone as the microphone | "Phone as microphone" in the list, if there is one | the same | the same |
| write | "Write something" in the list | B | in the list |

In the ring the right stick is no shield, the left trigger is. Minus still marks what is chosen in the list. A thumb is for the sound heard last. A deadly blow and the cry about it are one moment, there the place chosen in the list decides (`heard.ts`).

What the other side has to answer, all on the same origin:

- `GET /api/lab?game=morituri`: `{ "lab": 1, "packs": { "fight": "<address>", "ring": "<address>" }, "phone": false }` as JSON. Anything else means that nobody listens. `packs` may be empty, then those of the build are loaded. Another address means other sounds: "Load new sounds" asks again and only loads what has another one. Variants that were not there on the last visit have a dot until they are heard.
- `POST /api/notes`: a `Note` (`post.ts`) as JSON. The id is made here, and the same note may come twice. It says the sound heard last and the five before it, everything chosen, what the player holds, the last events, the commit of the build, the hashes of the packs as in their `index.json`, and the device.
- `POST /api/notes/<id>/voice`: the recording, `audio/webm`, `audio/mp4` or `audio/ogg`, after its note.
- `GET /api/notes/<id>`: `{ "state": "waiting" | "text" | "failed", "text": "..." }`, what was understood of the recording.
- With `"phone": true`, `POST /api/mic`: `{ "token", "address" }`. The address is shown as a code to scan, on that page somebody talks. `GET /api/mic/<token>/events` is a stream of events: `{ "what": "here" }`, and `begin`, `end` or `drop` with the `id` of a recording. The ring makes the note with this id, the phone sends the voice to it.
- 400, 413 and 415 mean that it is never wanted, 401 that somebody has to sign in again, 507 that there is no room. After everything else it is sent again by itself. Until a yes it stays in the browser (IndexedDB).

The microphone is only opened while somebody talks, and needs a page that allows it (`Permissions-Policy: microphone=(self)`), which the published game does not. The game is silent meanwhile.

## What looks wrong (`tools/check/`)

`couchgames-check/check` plays recorded games without drawing them, at 60, 75, 144 and 165 pictures per second, and finds what goes back and forth, jumps, flickers, is suddenly there or gone, or is outside of the picture: heads, chests, what is in the hands, and what lies or flies. `adapter.ts` says where that is, which limits there are, and what is fine although it looks wrong. The rules themselves: `docs/check.md` in Couchgames.

- **`couchgames-check` in devDependencies is the package `couchgames-sdk` once more, under another name and newer:** the check is only in 1.0.0-beta.16 and later, here beta.19, and the game itself stays with the version of its connection. Only `tools/check/` and tests take something from it (`couchgames-check/playwright` for the menus), never `src/` or `server/`. As soon as `couchgames-sdk` is at beta.16 or later the second entry goes away, and the imports are `couchgames-sdk/check`. Until then npm links the command `couchgames-lobby` from the newer one as well, because both have it and the name comes first. The test lobby is the same in both.
- `steady.test.ts` does it with every `npm test`. `npm run look` says the same as text, `npm run look -- --play "eight bots" --rate 144 --thing "head 3" --at 412` shows one thing picture by picture.
- `npm run rounds` plays 40 other rounds with two, four and eight people and all levels of bots, and says how many findings there are for each minute of fight, by cause and by how many pixels one sees. `-- --from 201` takes others, `-- --list` names every one. **Whoever repairs something also looks at rows nobody has repaired for:** in the ones that were looked at it always gets better. What is left and why: `KNOWN` in `tools/check/rounds.ts`. A run may differ from the next by a few findings close to a limit.
- `npm run same` says whether the rules still play the recorded games exactly as on `origin/main`, and otherwise the first step and field that is different. Whoever changes a rule or a bot is different, and that is no mistake.
- Chance is held still while it looks: couchgames-check lends `Math.random()` a row of numbers, because where a breath begins decides how far a head shakes, and otherwise the same code would be fine in one run and not in the next. `npm run look -- --chance 7` plays with another row, `--chances 10` with the first ten, and the limits have to hold for them as well.
- `tests/plays/` are the recorded games: seed, setup and inputs. `node tools/check.mjs --record` makes them anew, only needed when an input has another form.
- **A finding is repaired and not hidden behind a wider limit.** What is meant like this gets an exception with a reason in `adapter.ts`, for the event that does it. Whoever changes the bots gets other plays from the same recordings, and with them other old faults: they are repaired as well.

## Menus and signs (`tests/e2e/surface.spec.ts`)

What the buttons of a controller do in menus goes by their place and is the same in all games of Couchgames (`docs/controls.md` there). It stands in `src/input/menu.ts`: lower confirms, left goes back, right does one of the two depending on the controller, upper is the one special thing of a page. On the first page it opens the page of the person with name, colour and leaving. On the keyboard it is Enter, Escape and N.

**On the first page everybody chooses for themselves and says that they are ready** ("Choosing something for oneself" in `docs/controls.md` there, `Flow.atCards`). Left and right change the own colour, the lower button says ready, the left one takes that back and only then asks whether to leave. Ready lies across the shield, so nothing on the page moves.

- The button that begins says what it does now (`Begins`): begin, be ready yourself, whom it waits for, or that whoever leads can go ahead without waiting. `beginsNow()` decides it, `tapBegin()` is what a finger or the mouse does there.
- Whoever leads is the first one who is here, and only their directions go through the menu. With one person alone there is no ready at all: they hold the button, as before.
- Two at one keyboard each have the keys that are theirs in the fight: W A S D and space, the arrows and Enter.
- Who is ready belongs to the person (`PageRoster.ready`, by id) and is gone when the page is opened again. Nobody waits for somebody whose device is gone.
- In a room it travels with the seats (`Seat.ready`, `Seat.gone`), so it is in the state of the room. `Wish.all` says "only if everybody is ready": somebody may take it back in the same moment. A device that nobody has touched for a minute, or that shows something else, is `gone`. Being ready is not playing, and keeps no room open.
- **In the lobby names and colours come from there.** Nobody has anything to choose on this page, so nobody has to say that they are ready. The page waits for those who still choose their figure on their phone, and the host may go ahead.

- Only what begins on the first page is held (`Flow.holdOn`), because others may still be choosing there. Giving up a place asks first, with staying selected.
- Everything else is a press. The end comes by itself while everybody is still striking: for 0.8 seconds nothing counts there (`DEAF.end`), and after that only devices that were let alone for a moment. Until then the plates are pale and fill up, without changing their size.
- A page that has just come up takes no press for half a second (`Menu.young`). A press a menu has taken is no strike.
- While typing with a controller the left button takes away a letter, and goes back once the field is empty.
- Nothing on the field says what one can do. The fight is explained under "How to play".

`couchgames-check/playwright` looks at every page and moment and finds text that is cut off, covered, outside of the picture, too small or too pale, and buttons that a finger does not hit (`docs/surfaces.md` in Couchgames). On a screen at 1280 x 720, 1920 x 1080 and 3840 x 2160 with the code of the lobby in its corner, on a phone lying at 560 x 360 and 780 x 390 and held upright, in both languages, with four and eight people.

- `everything.ts` puts each page there as full as it gets: the longest names, two digits of points, every sign for every device. Whoever adds a page or a sign adds it there.
- `known.ts` has how small letters may be here and why, and every exception with its limit and reason. A finding is repaired and not declared, unless it is meant to be like that.
- It cannot see the picture of the fight. Letters above it are judged against the colour of the sand in the sun.
- Names go through `fitted()` in `src/ui/name.ts`: up to twelve letters, written smaller if that makes them fit.
- One spec with pictures: `SHOTS=<folder> npm run test:browser -- e2e/surface.spec`.
- In a fight no words stand on the field: only the names while they are shown, "two are left" and the tally. What a tap picks up is told once at the name in the bar, as throwing, rolling and blocking are; tapping to pick up and holding to swap are explained on the controls page for every device, also for fingers and phones.

## The gladiators (`src/view/fighter/`)

```ts
const figure = createFighter(color);                // loads public/models/fighter.glb once, `ready` says when it is there
scene.add(figure.object);                           // stays at 0,0,0: the bones know where in the arena they are
figure.show(fighter, { x, z, turn, rise }, seconds, rest);    // for every picture. seconds: 0 while time stands still. rest: restOf(frame)
figure.hands[side]                                  // where the thing in that hand is, in the arena. Two-handed: hands[1], only once.
figure.head                                         // where a helmet sits
```

The hands of the model are fists. `fingers.ts` opens them with one number for each hand, 0 fist, 0.6 relaxed, 1 flat and spread: the state says how far, whatever holds something is closed, and an empty hand never goes into the sand but lies on it.

It reads `Fighter` and changes nothing, and nothing in it knows about effects. Eight figures take less than 1.5 ms, a test measures it.

- **Movements are key poses with times** (`moves/`, one file for each weapon), always written for the right hand and mirrored for the left. `solve.ts` works out arms and spine from them, once, when a movement is needed for the first time.
- **The rules decide the times.** `marks` say where in a movement the blow begins and ends, `clips.ts` stretches everything around that to `strikeOf(kind)`.
- **Legs are worked out for every picture** (`legs.ts`): a foot on the sand stays where it is in the arena until it is lifted, in the rhythm of `walked`.
- Whatever changes blends for 0.05 to 0.14 s from the pose that was there last.
- **Nothing goes through anything.** `shapes.ts` has the body, the weapons and the shields as simple shapes. `room.ts` uses them for every picture: whatever a hand holds is pushed out of the trunk, the head, the legs and the sand, and the arm follows. A weapon that is in whoever it met only makes way for the sand. Strikes, throws and triumphs are known in advance: `cleared` in `room.ts` goes through them once, so the arm begins to make way early instead of too late.
- **A foot on the sand never slides** (`steps` in `figure.ts`): whatever wants it somewhere else, it is lifted and gets there in a step.
- **A body has weight** (`weight.ts`): whatever wants hip and trunk somewhere else at once, more than a strong blow does by itself, is made up for within about 50 ms. A strike gets no slower by that. Whoever goes to and fro from one step to the next hardly moves the body along (`feel` in `figure.ts`), two weapons that meet stop each other softly (`reaches`), and while time goes twice as quick the smallest movements are left out (`leavesOut`).
- **Time gets slower in whole steps**: a step of the rules takes 1, 2, 3 ... 8 pictures (`FALL` in `src/net/stage.ts`), otherwise the picture would stand still and jump in turns.
- **Nothing jumps**: no joint turns further than 34 degrees from one picture to the next, except in the blow of a strike, which has to be where the rules say (`calm` in `figure.ts`).
- **Joints are those of a person**: `PERSON` in `src/view/fighter/limits.ts` has how far a shoulder, elbow, lower arm, wrist, neck, hip and knee go, from the tables for bodies and never from what a movement does. What still goes further is in `KNOWN` in `tests/unit/view/moves.test.ts`, the worst first. A new movement is repaired and not written down there. Three things go wrong most often: `el` points where no elbow goes, a hand is placed for somebody upright while the body leans, and a hand that stays where it is swings past its place because its next key is far away: that needs `'rest'`, or no key in the lean.
- Whoever walks sideways or backwards takes flat steps and the hip turns along. A roll is one file, `moves/roll.ts`, with a place close to the chest for each weapon.
- **On the ground** everything is in `moves/ground.ts`: the leap (`diveOf`), landing on nobody (`flatOf`: a blade lies ahead, a pole across, a shield under the arm), landing on somebody (`LAND`, and `CRUSHED` for the one below), 2.6 seconds of trying to get up (`DOWN_BACK`, `DOWN_FACE`) and getting off (`offOf`). In the leap nobody knows yet whether somebody is below, so its last pose fits both.
- **The skirt has four joints** (`SKIRTS` in `model.ts`): in front and behind, for the left and the right thigh. It hangs down by its weight and swings a little. Only a thigh that has turned far enough to reach the cloth pushes it: the part in front of it forward, the one behind it back. `npm run moves -- --kind cloth` says how far the hem stands out where no thigh is lifted, and where a thigh comes through.
- `#lab=walk-sword`, `#lab=strike-axe` and so on play the real rules. A new movement belongs in `lab.ts`.
- `npm run moves` plays every movement with everything that can be held and lists what is wrong with it, worst first, with the time for `&t=`: limbs in limbs, weapons in bodies, sand, sliding feet, joints beyond what people can do, sudden turns and jumps. `-- --only roll --kind weapon,sand --most 20` makes it shorter. `moves.test.ts` holds all of it at what is reached: whoever repairs something lowers the numbers there.
