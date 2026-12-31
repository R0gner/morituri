# How the picture is made

`src/view/index.ts` gets a `Frame` and draws it. It never asks the rules for anything else. One picture goes like this:

1. `effects.ts` reads the events: dust, blood, sparks, shakes, a short stop.
2. Everything solid is given to the **pen** (`pen.ts`), everything flat and without light to one of two **Quads** (`quads.ts`): on the sand, or in the air above it.
3. `ground.ts` paints what stays (blood, footprints, scuffs) into the picture of the ground, once. After that it costs nothing.
4. One sun with shadows, one sky that lights and mirrors (`light.ts`), one camera (`camera.ts`).

Walls, columns, gates and stands are put together out of the `Arena` of the rules (`arenas/solids.ts`): a gap of up to 6 m between two walls gets a gate, a wall thicker than 1.2 m gets seats on it. Nothing is built for a fixed size: at one screen the arena has the shape of the window, see `docs/rules.md`. The picture ends just behind the walls, with one row of people, and right at the edge where a side is open from end to end (`arenas/edges.ts`). There the sand goes on, a faint broken light lies on the edge, and both sides flash in the colour of whoever or whatever goes through. Walls throw a shadow as if they were only 0.75 m high, so that nobody disappears at the edge. A new arena only needs a line in `MOODS` (`arenas/index.ts`): sun, sky, sand, old blood, banners. Without one it is the evening of The Sands.

## Drawing something

```ts
pen.at(arena, x, y);                                // where it belongs to: near an open edge everything after this is drawn twice
pen.draw(modelOf('arena/platform', simple), matrix); // all platforms together are drawn at once
pen.draw(slotOf('roundShield'), matrix, color);     // the part made of `team` takes the colour
```

- **`modelOf(name, simple)`** loads `public/models/<name>.glb`. Until it is there, and for as long as there is no such file, `simple()` is drawn. A new model needs no change in the code.
- Every model is melted into one shape, or two if it has `team`. All share one material: colour is in the corners, roughness and metalness in one small picture. So a new material name costs nothing, but **pictures on a model are not carried over**.
- **An object that draws itself** (a figure with bones) goes into the scene as usual and gets its other side of an edge from `Twins` (`twins.ts`).
- **Whatever is taken out of the scene for good** goes through `forget()` (`twins.ts`). The new renderer otherwise keeps every mesh with its shape and bones, about 1 MB for each round.
- `quads.flat()` lies on the ground, `facing()` looks to the camera, `strip()` is a piece of a trail. Colours above 1 glow. New shapes: one more field in `FIELDS`.
- `x` and `z` of the picture are 0,0 in the middle of the arena, `x` and `y` of the rules in its upper left corner.

## Hatches

At every place in `arena.boxes` the sand has a real hole (`holed()` in `ground.ts`: a net of rectangles without those, so it costs nothing and works on every renderer), and two leaves close it, flush with the sand. A weapon comes up through it on a lift. `stageAt()` in `hatches.ts` says what it looks like so many seconds before and after the weapon can be taken, the times are `LIFT` in `src/sim/numbers.ts`:

| seconds | |
|---|---|
| -2.4 to -1.4 | the leaves tremble, sand runs into the gap, a little dust |
| -1.4 to -1 | they fall down into the shaft and hang along its walls. The rules push off gently whoever stands there |
| -1.05 to 0 | the platform comes up from two metres below on four ropes, quick at first, slower at the end |
| 0 | it stops level with the floor with a jolt. The rules lay the weapon there, it can be taken |
| later | it stays as it is until the weapon is gone and nobody is near (`liftFree()` in the rules), 1 s at least. Then the empty platform goes down and the leaves close, 0.75 s |

If the next weapon comes in the same place while the platform is still up, it goes down to fetch it while the leaves would open. If the round ends before it is up, it goes back down with the weapon.

**Why one sees it from above.** The camera hangs 40 m high: two metres deeper is 5 % smaller, that is nothing. So the shaft gets narrower towards its ground, to one half (`narrowAt()`), and whatever is in it gets smaller with it, as if one looked into it from close by. The four walls are seen, ropes and beams run together, and the weapon grows on its way up. The dark is 14 thin layers one above the other, one drawing for all hatches: whatever comes up through them gets brighter, its highest end first. The shadow of the edge is the real one: the walls are closed blocks and keep the low sun out.

With eight people it costs one drawing more while all is shut, and five more while eight lifts come up at once (69 instead of 64, 663k triangles instead of 641k). In the browser without a graphics chip a picture takes as long as before on both renderers, within what the machine varies by itself.

A weapon lies with its point on a rest (`lifted()` in `things/pose.ts`). One that is longer than the hole stands up in the shaft as steeply as it has to, so its point comes out first, and lies down while the last bit is pulled up. Until it can be taken the hatch draws it, afterwards the things do, at the place the hatch gives them (`on()`), until somebody takes it.

## The edge closes

`closing.ts` draws what `world.edge` means: outside of `openGround()` the sand lies in a dark red night, deeper the farther out, along the line it burns, and inside the sand is lit. All of it comes within 1.2 s and is gone 0.5 s after the last kill. The crowd stands up (`stands.rise()`). Each spear has a dark spot and a red ring that closes from 0.8 s before it lands. It costs up to 260 flat pictures on the sand and 300 in the air, and nothing while the edge is open.

## Colours of people

The lobby also gives out dark colours. `colors.ts` says what they need: `rimOf()` is a thin light rim around the ring at the feet and around the mark of the dead, for everything darker than the sand outside of the edge can bear. `clothOf()` is what cloth, crest and shield are drawn with: the light of the arena is warm and makes bordeaux as red as red, so a dark red gets less red there. Rings, marks and names keep the colour of the person. Measured on pictures of all six arenas, inside and outside of the edge: rings and marks are at least 0.17 (OKLab) away from the ground, red and bordeaux cloth 0.14 to 0.23 from each other.

## The people in the stands

`arenas/crowd.ts`. Eight bodies, `art/arena/spectator*.py`, all put together from the parts in `art/arena/folk.py`, and two light ones for whoever is far away.

- **Who sits where** is decided by `settle()` and `row()`, the same way every time: in groups with gaps between them, everybody with their own size, width, turn, skin and clothes, nobody next to the same body or the same colour. Behind the last row some stand, a few with a child on their shoulders. The colours are those of wool and linen, none close to the full colour of a player.
- **No skeletons.** Each file has a body that sits and four poses with the same corners: `stand`, `lean`, `clap`, `arms` (`POSES` in `models.ts`). Everybody mixes them by four numbers of their own, which the shader reads from a small picture (`morphTexture`). Both renderers can do that without a shader of ours. The normals of the poses are worked out when a file is loaded.
- **`materials.posed`** looks like `team`. It is there because the old renderer remembers one shader for a material: with a shared one it looked for the shader again at every turn between a body with poses and a thing without, 0.4 ms for each picture.
- **What they do** follows `mood` (`src/mood.ts`), the same number that the sound goes by: they murmur and look at their neighbours, lean forward when it gets close, and at a kill `cry()` runs around the arena from the place where it happened, 17 m per second, and everybody has a delay of their own on top. After the last kill they come up again and again for as long as the cheering is heard. In the first row most of them stay seated and throw up their arms: the edge of the picture would cut off their heads.
- **The light bodies**: `bodies` of the quality says up to how many metres somebody has a detailed one (0 with the lowest quality). From above all have a light one, except for the straw hats in the first row. The two rows that are seen from there have only four of the eight bodies.
- Only who is in the picture is moved and drawn. They move with every third picture from above and with every second one from close by, and colours are only sent when somebody else is at a place.
- `#lab=audience` shows all of them in one row: it gets close, somebody dies, then the long cheering.

What it costs against the three stiff bodies before, eight bots at the gates, a machine at a load of 13 to 34. Scripts alone: from above 0 to 4 % more, after a kill 3 to 12 %. Whole pictures of the same moment, drawn by the processor and taken in turn: from above 9 % less with the new renderer and 4 to 6 % more with the old one, after a kill 3 and 4 % more. A graphics chip was not measured.

## The mark of the dead

`marks.ts`: a ring in four quarters, as large as the ground on which the stone hits, and in the middle the stone. The quarters fill until the next one may be thrown, then the middle is filled too and all of it beats. The dark rim makes it stand out on every sand. Whoever aims at this device has a strong one, bots and those at other devices a weak one (`settings.own`). At one screen everybody sees the same picture, so all people who are dead have a strong one there. On a wall or a column it is drawn on top.

## Settings

`settings` from `src/view` is a plain object, the menus write into it at any time: `blood` (false: dust), `shake`, `quality`. The quality is the best that is tried. When pictures take longer than 20 ms for two seconds it goes one grade down, and up again only when somebody chooses it. When all grades together gain less than a tenth it was not the drawing: many televisions show 4K only 30 times per second. Then it goes back to the best and stays there. Four pictures of 0.1 s in a row mean that there is no graphics chip: at once to the lowest. `view.now` says where it is.

`view.spot(x, y, height)` says where a place is on the screen, for names and signs.

## The last kill

`Eye` in `camera.ts` has one formula from above to close by, and one number between 0 and 1 that goes there and back. So there is no cut, whatever happens in between. `shotAt()` tries 24 sides, both ways round and two distances. Best is what looks across the line of the hit, so that both of them and the blade are seen, with no wall or column in between for as long as it circles. Whoever is hit is in the middle: a thrown weapon comes in from the side. It is above again before the next round begins.

## The winner

When it is decided the rules let nobody move any more. What the winner does then is only in the picture (`triumph.ts`), in real time and not in the slow one:

1. 1.3 s after the last kill, when whoever was hit is falling, the camera glides on to the winner. It is above again half a second before the next round.
2. One of four ways (`fighter/moves/winning.ts`): the weapon to the sky, weapon and shield struck together, a boot on whoever lies there, both arms and a roar. `waysWith()` says which of them go with what is in the hands, always at least two. The boot is only there when the loser lies within 3.4 m and nothing is in between: the winner walks there.
3. `chosen()` takes one by `frame.end.seed`, the seed of the match and the number of the round, so every device shows the same, and never the same twice in a row for one person. A page that has been loaded anew in between does not know the last one.

`frame.end.match` says that the match is won with it: then it begins with a jump, goes on with a slow turn around to all stands, and the camera stays there, with the winner to the right of the menu, until the next match.

## The first picture and the loop

Shaders are made at the side as soon as a round is shown for the first time, behind the menu for example. Until then the canvas is transparent and the rules go on. `view.ready` says when it is done: 0.4 to 0.9 s with a graphics chip, 10 s and more without one, most of which is the first drawing itself.

The new renderer has a loop of its own. `view.loop(picture)` puts ours into it, so that there are not two `requestAnimationFrame` next to each other.

## Until there is a picture

Shaders are made by the driver, and Direct3D may need very long for what others do in a moment (#46). So nothing waits without a word:

- The shaders are made ahead (`compileAsync`), then two pictures are drawn that nobody sees, because shadows and what is painted get theirs only there. Until then a round does not begin (`makes` in `lasting.ts`), and after 3 s it says that the picture is being prepared.
- When for 45 s, in which somebody saw the page, not one more shader got done, the next renderer is tried, once each. A device that is only slow gets one after the other done and is left alone. If there is no renderer left it waits for as long as it takes. A page that goes on for 30 s without a picture counts as lost as well, but only while it has the focus: some desktops draw nothing for a covered window. Whoever chose with `?renderer=` keeps it in both cases.
- A page that hangs cannot do any of that. For the first 240 pictures of a round it is written down what comes next (`src/report.ts`). The next page finds it, and if it was the drawing it begins with another renderer, for twelve hours, as after a lost chip. If its pictures were slower than 250 ms anyway, somebody may only have lost patience: there it counts from the second time on.
- `#lab=speed`, also behind "Speed and faults" in the settings, has a text to copy with errors, the ways that were tried, and the slowest shaders. The older renderer does not say how long each took.

In WebGL 2 bones go through a small picture and places of instances through attributes, not through blocks of matrices (`withoutBlocks()` in `renderer.ts`): Mesa on Adreno mixes them up (#45). WebGPU keeps its blocks.

## When the graphics device gets lost

The driver starts anew, the computer slept, another program took it down: everything on the chip is gone. `lasting.ts` stands between the game and the view and makes a new one (`device.lost`, `webglcontextlost`, or ten pictures in a row with an error):

1. At once, in another way than the one that was lost (`instead()` in `renderer.ts`): WebGPU after WebGL, if the browser has a real one, otherwise the older renderer. Both go through another part of the driver, or hand their numbers over in another way.
2. That does not work, or the same way is lost again within a minute: it is tried every 10 s. After 150 s the page loads itself again (`src/kept.ts`), at most once in ten minutes, and from then on it is tried every 30 s.
3. For twelve hours this device begins in the other way (`lostToday()`).

Why so patient: Chrome counts lost pictures by the name of the server. After the second one within two minutes it gives no WebGL and no WebGPU to any page of this name until the two minutes are over, and after three resets to no page at all (`Are3DAPIsBlockedAtTime` in `gpu_data_manager_impl_private.cc`). Two pages of the game in one browser that are lost together are two already. Only a navigation that begins in the browser itself ends it sooner, and only for the name in the address bar: a button in the page, `location.reload()` and a reload of the lobby around us are of no use. So there is no button, and the sign says that it comes by itself.

`Flow.drawing()` stops the fight meanwhile, says so, and counts 3, 2, 1 before it goes on. Online it goes on without waiting. A new view begins in the middle of a round: it is told once more who has died, so that they lie in blood and the last kill is seen from close by. All other marks on the sand are gone. A new page has the same people, points and settings, and begins the round anew; a round that was won is counted.

A shape that WebGPU has drawn is not the same any more: it widens the numbers of the bones to 32 bits, and the old renderer cannot read those (`readable()` in `renderer.ts`).

To try it, in the console: `document.querySelector('#stage canvas').getContext('webgpu').getConfiguration().device.destroy()`, or `.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()`.

## Renderers

`WebGPURenderer` with WebGPU, the same with WebGL 2 (`?renderer=webgl`), and the old `WebGLRenderer` (`?renderer=old`) draw the same picture with one difference: the old one mixes what is half transparent after the colours have been made for the screen, so dust and glow look a little duller there.

A picture from a `RenderTarget` is upside down in the new renderer compared with the old one: the ground turns its texture around (`repeat.y`), and `picture.spec.ts` checks it with blood in the upper half.

The shadows are only drawn when somebody says `sun.fresh()`: for every picture on the best quality and in the last kill, otherwise for every second one. Do not `dispose()` the picture of the shadows to change its size, only set `mapSize`: with WebGPU all shadows are gone otherwise.

## Speed

**On any device: `#lab=speed`** (the button "Speed" in the lab). Always the same fight of eight bots for half a minute, then the numbers of this section as a text to be copied, with renderer, chip, browser and rate of the screen, and a warning if the browser draws without a chip. It can also compare the renderers and the bodies in `public/models/versions/fighter`, each on a page of its own. Nothing is sent. Names above the heads are not in it. `?renderer=old#lab=speed&seconds=10` measures one renderer, for ten seconds.

`node tools/speed.mjs` measures a page that is running, in Chrome or in what `BROWSER_CHANNEL` says (`msedge`, empty for the browser of Playwright). Eight gladiators, 20 things more, 1920 x 1080, built-in graphics (Radeon 680M), 27 December 2026. Milliseconds for half, 95 and 99 of 100 pictures. 60 per second need less than 16.7. The machine was busy with other work (load 22 to 24), on a calm one it is less.

| | picture | of it the processor |
|---|---|---|
| WebGPU | 4.0 / 5.9 / 7.0 | 3.7 / 5.5 / 6.4 |
| WebGL 2, new renderer | 5.7 / 10.3 / 15.1 | 5.0 / 8.9 / 12.8 |
| WebGL 2, old renderer | 3.7 / 6.2 / 9.0 | 3.3 / 5.3 / 8.5 |

The same on Windows with a graphics card of its own (GTX 1060, Ryzen 7 2700, Edge without a window, nothing else running), before and after what nobody sees was left out (below), means of two runs. All three went through WebGL 2: the browser had no WebGPU with the options of that day, which the tool leaves out on Windows now, and it says what really drew.

| | picture before | after | the processor before | after |
|---|---|---|---|---|
| new renderer, asked for WebGPU | 4.50 / 6.15 / 9.10 | 3.50 / 4.85 / 7.10 | 4.15 / 5.70 / 8.80 | 3.20 / 4.40 / 6.65 |
| new renderer, asked for WebGL 2 | 4.35 / 6.05 / 8.55 | 3.45 / 4.90 / 7.00 | 4.00 / 5.55 / 8.15 | 3.15 / 4.40 / 6.35 |
| old renderer | 3.65 / 5.25 / 7.55 | 2.90 / 4.30 / 5.95 | 3.35 / 4.80 / 7.15 | 2.60 / 3.80 / 5.45 |

That is about 21 % less, although 1920 x 1080 are drawn after it and 1788 x 1006 before. Equal runs differ by 9 % at most.

On a calm machine (load 4), with the hatches: 3.2 / 4.9 / 6.1 with WebGPU and 3.1 / 5.7 / 9.5 with WebGL 2. While the edge closes, at its longest line: 5.1 / 6.7 / 9.3 and 3.8 / 6.8 / 9.8.

**Large screens.** The field is never drawn with more than 2.1 million pixels (`most` in `GRADES`, 1932 x 1087 at 16:9; 1.5 million at the middle grade), however large the page is. It must not be less at the highest grade: full HD has 2.07 million, and a picture that is made only a little larger is blurred. Names and signs are text of the page and stay sharp. The same measurement on the same day at three sizes, when the limit was 2.5 million, with a load of 17 to 24 on 16 threads:

| page | field | WebGPU | WebGL 2, new renderer |
|---|---|---|---|
| 1920 x 1080 | 1920 x 1080 | 6.6 / 10.7 / 15.3 | 8.2 / 15.5 / 20.1 |
| 2560 x 1440 | 2108 x 1185 | 8.9 / 14.0 / 19.4 | 7.7 / 12.7 / 19.6 |
| 3840 x 2160 | 2108 x 1185 | 8.2 / 14.0 / 21.1 | 9.9 / 19.8 / 26.0 |

What the limit is good for, 4K with WebGPU, one after the other at a load of 18: 5.6 / 9.0 / 15.3 with it, 7.3 / 11.1 / 13.6 with 2564 x 1442, 9.9 / 18.3 / 31.1 with all pixels. Waiting for a screen of 60 Hz, eight bots at 4K got 60 pictures per second, 5 of 358 came late with WebGPU and 12 of 362 with WebGL 2. How busy the processor is matters more than the size of the page: at a load of 28 to 37 all of them were half as slow again up to twice as slow. All of this without a window, so what a real television adds is not in it.

Nearly all of it is the processor, not the graphics chip, and most of that is three.js itself. About 65 objects are drawn, however much lies around. The crowd moves with every third picture from above. Not measured: phones and weak chips, where the chip may be what takes long. `#lab=speed` says it there.

**What the fine gladiator from close by costs** (`src/view/near.ts`, only with the best quality). To be loaded: 4.5 MB, A 1.6, what lies on it 0.2, the eleven things 2.7. Fetched here on the machine itself and taken apart: 0.45 s, no piece of it longer than 50 ms. Its 46 pictures take about 144 MB on the chip: A 34, what lies on it 39, the two shields 34, the other nine things 38. After that 58 steps and one for each gladiator, one for each calm picture, so about a second at 60 Hz: that fits into the 2.5 s in which a round begins. How long one of these steps takes on a real chip has not been measured, and neither has a picture from close by: `node tools/near/speed.mjs` does both. Drawn by the processor one gladiator took 1.02 s instead of 0.84, eight 3.8 s instead of 1.75 (960 x 540), which says little about a chip.

**What is left out because nobody sees it.** From above only the first rows of the crowd are in the picture, and around an open arena nothing of the stands at all, so only what is seen is moved and drawn (`Stands.seenFrom`). All of it is there as soon as the camera comes down, and it is drawn twice at the start so that its shaders are ready. Close to an open edge everything is drawn twice, and how close depends on the side: a low sun throws the shadow of a raised sword more than 5 m, but only to one side (`copiesOf` in `pen.ts`).

Eight bots in the sands with WebGL 2 at a load of 10, `drawArrays` and its like taken out so that only the scripts count, 600 pictures, twice in turn: 42,139 draws instead of 51,863, 2.65 and 2.94 ms for a picture on average instead of 3.19 and 3.15. About two thirds of it is three.js itself, some 0.02 ms for each thing it draws, so what counts is how many there are. The eight gladiators cost 0.1 ms each, and that depends on the bones only: the detailed one (13,993 triangles) costs the scripts no more than the light one (7,488).

## Looking at it with a script

The new renderer moves bones and resizes shadows once for each picture of the browser. Whoever calls `game.step()` many times in a row without a `requestAnimationFrame` in between sees gladiators who stay behind their weapons, and errors about a destroyed texture. In play that does not happen.
