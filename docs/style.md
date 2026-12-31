# Style of Morituri: rules for models, materials and movement

The look: simple, strong shapes with good light. Late afternoon in an arena, warm low sun, long shadows, sand, bronze, leather, blood. More detail than a prototype, but only what can be told apart from above. Not a comic, not realistic either.

## The camera decides
- During a fight the camera hangs straight above. One metre is about 90 pixels at 1080p, a gladiator about 100 pixels wide, a sword 80 pixels long. **Whatever cannot be seen like that is not worth a polygon.** Look at every model at that size first.
- After the last kill the camera rides close to it. So nothing may look wrong from the side either.

## Size and axes (metres, glTF: Y up)
- A gladiator is 1.85 m tall and looks along **-Z**.
- Weapons have their real length, but are thicker: blades at least 7 cm wide and 2 cm thick, poles at least 5 cm.
- **Origin of a weapon: the middle of the grip of the leading hand. The blade or point goes along +Y, the edge along +X.** Empty nodes: `tip` (end of the blade), `pommel` (the other end), `grip2` (second hand, only for weapons held with both).
- Origin of a shield: the grip. Its face looks along -Z, up is +Y.

## Shape
- A weapon has 300 to 1500 triangles, a gladiator at most 14000 (the light one in the lab 7500), its file at most 400 KB, a column 800. What is only seen from close by (issue #80, `src/view/near.ts`) has pictures along and may be larger: the gladiators `A`, `B` and `C` (`art/fighter/_near.py`) 45000, pictures of 1024 and 2.5 MB, a thing (`near.glb`, `THING=<name> npm run art -- _near`) 7500, pictures of 512, of a shield 1024, and 400 KB; `tools/near/shots.mjs` puts them next to each other.
- Bevel edges that catch light (5 to 15 mm). No loose or overlapping faces, no holes, normals outward. Weapons are closed shapes.
- The silhouette from above tells which weapon it is. If two look alike at 80 pixels, change one.

- Somebody in the stands has 1100 to 1700 triangles, the light one at most 200, all files of them together at most 400 KB. They have a nose, a brow, lips and hollows for the eyes, but no eyes: from the arena those only stare. The poses are shape keys of the same mesh, made by the same script.

## Materials
- Few, plain, with these names: `iron`, `bronze`, `leather`, `wood`, `cloth`, `skin`, `gold`, `bone`, `stone`, `sand`, `team`. Colour, roughness and metalness, no picture textures unless there is a reason, then at most 512 x 512.
- `team` takes the colour of the player. A shield has it on its face, a gladiator on shoulders, skirt and crest: wide enough to be seen from above.
- Iron: grey, a little blue, roughness 0.35. Bronze: warm, roughness 0.4. Blades are the brightest thing in the arena, so that nobody overlooks them.
- Used, not new: a notch in the edge, a dent in the bronze, worn leather. One or two such marks for each thing, as shape, not as a picture.

## Movement
- Every weapon has its own strikes, its own throw and its own way to be carried. Nothing copied from one to another.
- A strike has four parts: anticipation, strike, follow-through, settling. The hip leads, then the shoulder, then the hand. Heavy weapons pull the body with them.
- The rules say when a strike hits (`windup`, `active`, `recover` in `src/sim/weapons.ts`), and the movement fits itself to that, never the other way round.
- The figure stays where the rules put it: movements do not move the root. Feet do not slide.

## Files
- One Blender script for each model, `art/<kind>/<name>.py`, built without a window by `npm run art -- <name>` into `public/models/<name>.glb`. The script is the source, the `.glb` is committed as well, so that nobody needs Blender to play or to test. `art/pack.mjs` makes each file smaller right after it is built (numbers in fewer bits, equal corners only once); a test looks that none was forgotten, and that no corner looks into its model: such a face is lit from behind.
- Every script also makes a preview: from above at the size of the game, and from close by.
