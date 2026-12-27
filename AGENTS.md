# Morituri: rules for agents

Read `docs/architecture.md` first, then what belongs to your package: `docs/rules.md`, `docs/style.md`.

## How something gets into `main`
- Nobody can force-push to `main` or delete it. That is a rule on GitHub without exceptions, also for the owner.
- **The agents in the shared checkout at home** use the owner's account and push small commits straight to `main`, as the next part says.
- **Everybody else, and their agents:** a branch of your own and a pull request. You may merge it yourself, nobody has to approve it, but only **once its tests are green**. GitHub does not check that by itself, so look. Every merge goes online by itself, see `deploy/README.md`.

## Several agents in one checkout
For the shared checkout at home. Up to five work here at the same time, all on `main`. So:
- **Only your own folders** (table below). If you need something in a folder of somebody else, ask, or make the smallest possible change and say so in the commit message.
- **Small commits of only your own files:** new files with `git add <paths>` first, then `git commit -m "..." -- <paths>`, then `git push`.
- **Never** `git add -A` or `git add .`, `commit -a`, `stash`, `reset`, `checkout`, `restore`, `rebase`, `clean`, no other branches, and never touch uncommitted changes of others.
- If the types or tests are broken in a file of somebody else, wait a moment and look again. Do not repair it for them.
- If `git push` is refused, somebody has pushed from elsewhere: `git pull --no-rebase --no-edit`, then push again.
- A dependency more or less changes `package.json` for all: commit it at once, together with the lockfile. Only versions that are at least 7 days old, npm looks after that here.

| Issue | Folders |
|---|---|
| #1 Foundation | everything in the main folder, `src/main.ts`, `src/game.ts`, `src/lobby.ts`, `src/lab.ts`, `src/input/`, `.github/workflows/test.yml` |
| #2 Rules | `src/sim/` without `bot.ts` and `arenas/`, `docs/rules.md` |
| #3 Picture | `src/view/` without `fighter/`, `things/` and `arenas/` |
| #4 The gladiator | `art/fighter/`, `src/view/fighter/`, `public/models/` (own files) |
| #5 Weapons | `art/weapons/`, `src/view/things/`, `public/models/` (own files) |
| #6 Sounds | `src/sound/` |
| #7 Music | `src/music/` |
| #8 Menus, settings, lobby | `src/ui/`, after #1 is done also `src/game.ts`, `src/lobby.ts`, `src/input/` |
| #9 Publishing | `.github/workflows/publish.yml`, `Dockerfile`, `deploy/` |
| #10 Bots | `src/sim/bot.ts`, `tools/` |
| #11 Arenas | `src/sim/arenas/`, `src/view/arenas/` |

Tests lie in `tests/unit/<folder>/` and belong to whoever has the folder. `src/i18n/en.ts` and `de.ts` belong to all: one group of keys for each package (`lab`, `ui`, ...), add only to your own.
`src/sim/types.ts` is what all agree on. #2 may add to it. Whoever renames or takes away something changes every use and `docs/architecture.md` in the same commit.

## Code
- Everything on GitHub is in English, whatever language people write to their agents in: code, comments, docs, commit messages, issues.
- Visible text only in `src/i18n/`, in English and German from the start.
- No emojis and no symbol characters (arrows, check marks) in code or text. Own icons as SVG.
- Who may import what stands in `docs/architecture.md`, `tests/unit/imports.test.ts` checks it. From outside, `src/sim/` is only imported through `src/sim/index.ts`.
- `src/sim/` has no DOM, no engine, no clock, no `Math.random()`. Chance comes from `world.rng`. Sine, arc tangent, lengths and powers come from `src/sim/math.ts`, never from `Math`: browsers differ in the last digit, and online all need the same. The world is plain data without functions.
- Numbers of the rules only in `src/sim/weapons.ts` and `src/sim/numbers.ts`, the same as in `docs/rules.md`.
- Whoever reacts to something in the fight reads the events and does not compare states.
- No `else if` chains: tables, `switch` or early returns. A test looks for them.
- three.js is pinned exactly and is only imported from `three/webgpu`. Only `src/view/renderer.ts` creates a renderer. Only standard materials that the old `WebGLRenderer` (`?renderer=old`) can draw as well: no TSL, no `onBeforeCompile`.
- One Blender script for each model, see `docs/style.md`.
- No requests to other servers, no tracking. Whatever is not ours stands in `CREDITS.md` with origin and licence.
- No personal details, no addresses of machines at home, no secrets.

## Trying and testing
- `npm run dev`: http://localhost:5197. `npm run lobby`: the same in a test lobby, http://localhost:5198. Often one runs already, then use that. Stop what you have started.
- `npm run server`: the finished page with the server for playing online, http://localhost:8090. `npx couchgames-lobby http://localhost:8090 --mode own` lets everybody have their own device there.
- `npm run balance -- --rounds 2000`: bots play, tables of how long rounds take and which weapon wins (`--no-duels`, `--only-duels`, `--people 4`, `--grades hard`, `--arenas pit`). `--beginner`: how often somebody on their first evening (`tools/beginner.ts`) wins against three bots of each grade, easy is made for one round in three, middle for one in eight. Whoever changes a number of the rules looks at it before and after.
- `#lab`: things one by one. `#play=bots&arena=sands&seed=1&speed=1`: a round of bots at once.
- **Before every commit:** `npm run check` (types and unit tests, a few seconds).
- `npm run test:browser` only for the spec you work on, for example `npm run test:browser -- walk`. All of them run on GitHub after every push. It takes its own port, so several can run at once.
- Browser tests on GitHub have no graphics chip: few of them, and with `?draw=off` unless the picture is what is tested. They use `window.morituri` instead of the clock.
- The machine is shared: `nice` for long things, at most 4 workers.
