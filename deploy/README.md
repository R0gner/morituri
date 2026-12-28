# How Morituri gets online

Every merge into `main` goes to https://morituri.maxkroner.de by itself once its tests are green, a few minutes later (`.github/workflows/publish.yml`). Of many quick merges only the newest counts. Which commit is online says https://morituri.maxkroner.de/version.json.

GitHub only builds. The home server looks for finished builds, checks who made them and fetches the files. No key of the server is on GitHub.

## Who may change `main`

Two rules on GitHub (Settings, Rules):

- **main keeps its history:** nobody can force-push to `main` or delete it, without exceptions.
- **main through pull requests:** whatever changes `main` needs a pull request, whoever it is from, without exceptions. Everybody merges their own, without an approval, once its tests are green. GitHub does not refuse a merge while they run or after they have failed, so look first. If they are red on `main`, nothing is published until a later merge is green.

## Never into a running game

Whoever plays keeps the version that was opened. Files with a hash in their name stay for a week after they have been replaced, so the old version can still load what it needs. **So everything that is loaded later needs a hash.** Code has one by itself. Models, music and pictures get one like this, never with a written address like `'./models/sword.glb'`:

```ts
/** '/public/models/sword.glb' -> its address */
const MODELS = import.meta.glob<string>('/public/models/*.glb', { query: '?url', import: 'default', eager: true });
```

A single file: `import url from './drums.mp3?url'`. Both work with `npm run dev` as well.

## What the page may do

`deploy/headers.mjs` has the headers. No other servers, no inline scripts, no `eval`, no WebAssembly, and **no `style="..."` in HTML that is put together as text** (`element.style.x = ...` is fine). `deploy/try.mjs` opens every build with them before it is published. Whoever needs more says so in an issue: the home server has its own copy.

Allowed endings: html, js, css, svg, png, jpg, webp, json, wasm, woff2, txt, mp3, ogg, glb. All together at most 75 MB, 30 as a zip.

## The server for playing online

`server/`, built into one file with `npm run build:server`, runs in a container without a network. What it has to keep:

- It is one file without node_modules and listens on the Unix socket `SOCKET`. Browsers reach it at `/ws`, and the web server in front writes their address as the last one into `x-forwarded-for`, allowed pages are in `ORIGINS`, everything else are files.
- `/healthz` answers `{ build, playing }`, in how many rooms somebody is in the middle of a match. A new version only goes online while `playing` is 0, or after 5 hours of waiting. `build` is the one in `version.json`: `deploy/release.mjs` puts it in for `__BUILD__`.
- If it does not answer within a few seconds with its build, the version before comes back, server and page.

Page and server are swapped together, while the old server is gone and the new one is not there yet. So a page that is still open and is told `version` finds the new page when it loads itself again.

`deploy/try.mjs` starts the finished server and lets two pretended devices (`deploy/device.mjs`) fight in one room. `node deploy/measure.mjs [address] [rooms] [devices] [seats] [seconds]` measures the way there and back.

## If something fails

`npm run build && npm run build:server && node deploy/release.mjs test test && node deploy/try.mjs` does here what GitHub does. If a test has failed only by chance: "Re-run failed jobs" of the run "Test", then of "Publish".
