# How Morituri gets online

Every push to `main` goes to https://morituri.maxkroner.de by itself once its tests are green, a few minutes later (`.github/workflows/publish.yml`). Of many quick pushes only the newest counts. Which commit is online says https://morituri.maxkroner.de/version.json.

GitHub only builds. The home server looks for finished builds, checks who made them and fetches the files. No key of the server is on GitHub.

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

## Playing online, later

`deploy/server.mjs` runs already, in a container without a network, but only says which build it is. A real server takes its place without changing the address or the way: what it has to keep stands at the head of the file.

## If something fails

`npm run build && node deploy/release.mjs test test && node deploy/try.mjs` does here what GitHub does. If a test has failed only by chance: "Re-run failed jobs" of the run "Test", then of "Publish".
