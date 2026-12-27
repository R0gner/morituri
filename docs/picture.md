# How the picture is made

`src/view/index.ts` gets a `Frame` and draws it. It never asks the rules for anything else. One picture goes like this:

1. `effects.ts` reads the events: dust, blood, sparks, shakes, a short stop.
2. Everything solid is given to the **pen** (`pen.ts`), everything flat and without light to one of two **Quads** (`quads.ts`): on the sand, or in the air above it.
3. `ground.ts` paints what stays (blood, footprints, scuffs) into the picture of the ground, once. After that it costs nothing.
4. One sun with shadows, one sky that lights and mirrors (`light.ts`), one camera (`camera.ts`).

Walls, columns, gates and stands are put together out of the `Arena` of the rules (`arenas/solids.ts`): a gap of up to 6 m between two walls gets a gate, a wall thicker than 1.2 m gets seats on it. Nothing is built for a fixed size. The picture ends just behind the walls, with one row of people, and right at the edge where a side is open from end to end (`arenas/edges.ts`). There the sand goes on, a faint broken light lies on the edge, and both sides flash in the colour of whoever or whatever goes through. Walls throw a shadow as if they were only 0.75 m high, so that nobody disappears at the edge. A new arena only needs a line in `MOODS` (`arenas/index.ts`): sun, sky, sand, old blood, banners. Without one it is the evening of The Sands.

## Drawing something

```ts
pen.at(arena, x, y);                                // where it belongs to: near an open edge everything after this is drawn twice
pen.draw(modelOf('arena/crate', simple), matrix);   // all crates together are drawn at once
pen.draw(slotOf('roundShield'), matrix, color);     // the part made of `team` takes the colour
```

- **`modelOf(name, simple)`** loads `public/models/<name>.glb`. Until it is there, and for as long as there is no such file, `simple()` is drawn. A new model needs no change in the code.
- Every model is melted into one shape, or two if it has `team`. All share one material: colour is in the corners, roughness and metalness in one small picture. So a new material name costs nothing, but **pictures on a model are not carried over**.
- **An object that draws itself** (a figure with bones) goes into the scene as usual and gets its other side of an edge from `Twins` (`twins.ts`).
- **Whatever is taken out of the scene for good** goes through `forget()` (`twins.ts`). The new renderer otherwise keeps every mesh with its shape and bones, about 1 MB for each round.
- `quads.flat()` lies on the ground, `facing()` looks to the camera, `strip()` is a piece of a trail. Colours above 1 glow. New shapes: one more field in `FIELDS`.
- `x` and `z` of the picture are 0,0 in the middle of the arena, `x` and `y` of the rules in its upper left corner.

## Settings

`settings` from `src/view` is a plain object, the menus write into it at any time: `blood` (false: dust), `shake`, `quality`. The quality is the best that is tried. When pictures take longer than 20 ms for two seconds it goes one grade down, and up again only when somebody chooses it. Four pictures of 0.1 s in a row mean that there is no graphics chip: at once to the lowest. `view.now` says where it is.

`view.spot(x, y, height)` says where a place is on the screen, for names and signs.

## The last kill

`Eye` in `camera.ts` has one formula from above to close by, and one number between 0 and 1 that goes there and back. So there is no cut, whatever happens in between. `shotAt()` tries 24 sides, both ways round and two distances. Best is what looks across the line of the hit, so that both of them and the blade are seen, with no wall or column in between for as long as it circles. Whoever is hit is in the middle: a thrown weapon comes in from the side. It is above again before the next round begins.

## The first picture and the loop

Shaders are made at the side as soon as a round is shown for the first time, behind the menu for example. Until then the canvas is transparent and the rules go on. `view.ready` says when it is done: 0.4 to 0.9 s with a graphics chip, 10 s and more without one, most of which is the first drawing itself.

The new renderer has a loop of its own. `view.loop(picture)` puts ours into it, so that there are not two `requestAnimationFrame` next to each other.

## Renderers

`WebGPURenderer` with WebGPU, the same with WebGL 2 (`?renderer=webgl`), and the old `WebGLRenderer` (`?renderer=old`) draw the same picture with one difference: the old one mixes what is half transparent after the colours have been made for the screen, so dust and glow look a little duller there.

A picture from a `RenderTarget` is upside down in the new renderer compared with the old one: the ground turns its texture around (`repeat.y`), and `picture.spec.ts` checks it with blood in the upper half.

The shadows are only drawn when somebody says `sun.fresh()`: for every picture on the best quality and in the last kill, otherwise for every second one. Do not `dispose()` the picture of the shadows to change its size, only set `mapSize`: with WebGPU all shadows are gone otherwise.

## Speed

`node tools/speed.mjs` measures a page that is running. Eight gladiators, 20 things more, 1920 x 1080, built-in graphics (Radeon 680M), 27 December 2026. Milliseconds for half, 95 and 99 of 100 pictures. 60 per second need less than 16.7. **The machine was very busy with other work (load about 27), so take these as an upper limit** and measure again on a calm one.

| | picture | of it the processor |
|---|---|---|
| WebGPU | 7.5 / 18.0 / 32.3 | 6.7 / 16.1 / 25.4 |
| WebGL 2, new renderer | 6.4 / 11.4 / 24.0 | 5.8 / 10.3 / 18.8 |
| WebGL 2, old renderer | 5.0 / 11.5 / 19.6 | 4.5 / 9.8 / 18.5 |

At a load of about 10, with simple figures instead of the gladiators, 95 of 100 pictures took less than 6.7 ms in all three. Nearly all of it is the processor, not the graphics chip. In Four Gates with eight bots at the usual 60 pictures per second the processor worked 6 ms for each: 4 in three.js (1 of them shadows), 0.5 for the crowd, the rest for figures, things and effects. About 65 objects are drawn, however much lies around. Not measured: phones.

## Looking at it with a script

The new renderer moves bones and resizes shadows once for each picture of the browser. Whoever calls `game.step()` many times in a row without a `requestAnimationFrame` in between sees gladiators who stay behind their weapons, and errors about a destroyed texture. In play that does not happen.
