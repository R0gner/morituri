# Rules of Morituri, first version

What was decided with the user is in couchgames-gg/couchgames#34. The numbers here are a start, they are found by playing. They live in `src/sim/weapons.ts` and `src/sim/numbers.ts`, nowhere else.

## The arena
Flat, in metres, x to the right, y downwards as on the screen. **Its edges are connected** (a torus): 17 x 9.5625 for up to four people, 23 x 12.9375 for five to eight, so that a gladiator can be seen on a TV from the sofa. Ways are at least 2 m wide. A throw needs about a second from one side to the other. Walls and columns are solid, a gate is a gap in the wall, an open edge has no wall. Whoever leaves on one side comes in on the other, the same for everything that flies. All distances are the short way around the edge.

A broken column (0.9 m high) stops feet, but neither what flies nor a strike. In every arena both halves are the same, turned around the middle, and everybody rises equally far from the next shield, the next blade and the next person. The arenas, each in a small and a large size:

| | | what is different there |
|---|---|---|
| The Sands | open on all sides, empty | everything comes back, from everywhere |
| Four Gates | walls, a gate of 3 m in the middle of each side | whoever holds a gate can come from two sides |
| The Columns | open, a ring of columns, some broken | cover from throws |
| The Passage | closed above and below, walls make a lane in the middle | what is thrown along the lane comes round again and again |
| The Pit | closed, smaller (15 x 8.4375 and 20 x 11.25) | nothing comes back, nobody gets away |
| The Cross | blocks in the corners, open at four ends | all ways lead through the middle or around the edge |

**Its shape.** These sizes are 16:9, and that is what everybody has as soon as somebody plays on a device of their own. When all play at one screen the arena has the shape of the window instead, from 4:3 to 2.4 (what is sold as 21:9), with the same area, so that a fight is as dense as always. It is measured when a round begins, and a round keeps its arena whatever happens to the window. In another shape:
- Start places, hatches, blocks and columns are stretched with the arena, also how long blocks and walls are. How thick a wall is, a column, a gate of 3 m and all people and weapons stay as they are.
- The Columns: the broken ones near an edge and the ring of the small arena keep so much room beside them that somebody fits through.
- The Passage: two walls of the lane are never closer than 2 m.
- The Cross, large: the boxes in the arms at the sides move until the way to them is as long as the one for those who rise above and below.
- So from every start place the way to the first shield and to the first blade is equally long for all.

Whoever leaves in the middle of a round dies, killed by nobody. Whoever comes plays from the next round on.

## A gladiator
A circle of 0.4 m. Runs 4.8 m/s with empty hands and 4.4 with a weapon, so that one can run from a blade and has to be hit by a throw. With a weapon held with both hands or a large shield 4.0. That is ahead, towards where one looks: to the side 0.85 of it is left, backwards 0.65, and in between it changes evenly. **A weapon is always in the right hand, a shield always in the left one.** Weapons for both hands take both, and reach further.

States: `rising` (start of a round), `free`, `strike`, `raise` (blocks), `throw`, `roll`, `stagger`, `down`, `getup`, `jump`, `missed` (lies there after a jump onto nobody), `pin` (sits on somebody), `pinned`, `dead`. What can be done in which state is one table.

Feet are at full speed within 0.08 s. Turning takes a sixth of a second for half a turn, while blocking a third. While striking one is 60 % slower, while throwing 40 %, and from the active time on one cannot turn any more. During a roll one goes through others.

A button pressed up to 0.12 s too early still counts, picking up longer. A strike cannot be broken off.

**Buttons:** move, look (if there is no second stick: where one walks), and six more, the same on every device:

| | controller | mouse and keyboard | keyboard alone | two at one keyboard |
|---|---|---|---|---|
| strike | right trigger | left button, J | J | F, and K |
| block, as long as it is held | left trigger, or the right stick pressed | right button, Shift | K, Shift | G or left Shift, and L or right Shift |
| throw | right shoulder | Q | U | R, and I |
| pick up, held: swap | left button (X, Y or Square) | E | I | T, and O |
| roll | lower button (A, B or Cross) | Space | Space | Space, and Enter |
| jump on | right button (B, A or Circle) | F | L | V, and comma |

- **Fingers and phones** have the same six. Under the right thumb strike and block are large and next to each other, and the thumb slides from one to the other without being lifted. The button to pick up is only there while something is near, and the one to jump while somebody is down.
- **At the keyboard** WASD or the arrows walk. Whoever has a mouse looks at the pointer. Without one looks where one walks. Nobody chooses: moving the mouse in the fight or a click begins to aim with it, the keys of the keyboard alone end that, and after that only a click brings it back, because a touchpad is brushed all the time. One turns as fast as with a controller. The dead move their mark to the pointer. Two at one keyboard play without the mouse.
- **Strike** uses the weapon. Without one, but with a shield, it is a bash. With nothing in the hands it is a punch, left and right in turn.
- **Block** works as long as it is held, only to the front, and then one neither strikes nor picks up. See below.
- **Throw** throws the weapon, and while blocking the shield. Whoever holds only one thing throws that. With empty hands nothing happens.
- **Pick up**, a tap: the nearest thing the hand it belongs to is free for. Held for 0.33 s: the nearest thing in any case, and what was in that hand falls. The same as what is in the hand already does not count. If both would do something, a tap acts when it is let go. It reaches 1.5 m, and up to 1.9 m in the direction one runs, or looks if one stands, one ahead before one behind. What still falls can be taken as well, only not what flies. A press waits 0.4 s for something to come into reach, or for a roll to be over. A ring on the ground shows what a tap would take, a broken ring what holding on would take.
- **Roll:** 0.45 s, 2.6 m, low for the first 0.32 s, then 0.4 s until the next one. Low means: what flies passes above.
- **Jump on:** throws oneself forward onto the ground, 1.6 m in the direction one looks, whoever lies there or not. While sitting on somebody the same button gets up.

## Weapons
| | hands | windup / active / recover (s) | reach (m) | arc (deg) | hit | throw (m/s) | before a throw (s) |
|---|---|---|---|---|---|---|---|
| fist | 1 | 0.10 / 0.08 / 0.20 | 0.95 | 60 | push, the third within 1.5 s knocks down |  |  |
| sword | 1 | 0.18 / 0.10 / 0.22 | 1.7 | 120 | kills | 14, turns | 0.16 |
| short spear | 1 | 0.28 / 0.08 / 0.44 | 1.9 | 20 | kills | 13, point first | 0.24 |
| axe | 1 | 0.24 / 0.12 / 0.26 | 1.8 | 120 | kills, tears a shield out of the hand | 15, turns | 0.16 |
| round shield | 1 | bash 0.12 / 0.10 / 0.30 | 0.95 | 70 | knocks down | 13, flat like a disc, knocks down | 0.16 |
| large shield | 1 | bash 0.18 / 0.10 / 0.34 | 0.95 | 80 | knocks down | 9, knocks down | 0.16 |
| greatsword | 2 | 0.38 / 0.16 / 0.42 | 2.3 | 200 | kills, breaks a block | 11, turns | 0.26 |
| halberd | 2 | 0.34 / 0.12 / 0.48 | 2.3 | 98 | kills, breaks a block | 11, turns | 0.26 |
| long spear | 2 | 0.38 / 0.08 / 0.58 | 2.3 | 15 | kills, breaks a block | 12, point first | 0.30 |
| stone | 1 | 0.16 / 0.08 / 0.26 | 0.95 | 60 | knocks down | 15, knocks down | 0.14 |

The large shield: 4.0 m/s when carried.

A strike reaches whoever is touched by its reach and arc at any moment of the active time, everybody once, and never through a wall. It can hit several.

Two who strike at each other in their active time, or one of them at most 0.08 s later, with something in the hand: if the longer weapon would reach, both bounce off and stagger 0.2 s. So a strike at the right moment is a defence. Fists do not stop a weapon.

A punch pushes and staggers 0.15 s: it breaks off whatever the other one was winding up.
 
## Blocking
| what is held up | stops | front (deg) | walks (m/s) |
|---|---|---|---|
| round shield | every strike, and what flies | 120 | 1.6 |
| large shield | every strike, and what flies | 170 | 1.3 |
| a weapon without a shield, or bare fists | only fists | 90 | 0.35 of what is left |

- Whoever strikes a raised shield staggers 0.42 s, long enough to be struck back. The one behind it is pushed a little and keeps it: a shield does not break by itself.
- An **axe** tears it out of the hand, with a stagger of 0.4 s. **Weapons for both hands** break the block: the shield falls, and the one behind it staggers 0.5 s. Nobody is hurt by either.
- A shield raised within 0.10 s before the strike is a **perfect block**: nothing breaks or tears it, and the one who struck staggers 0.6 s. It only works if the button was left alone for 0.4 s before: hammering does not help.
- Let go, the shield still stops a blow for 0.07 s, as long as one sees it up. The next strike begins 0.15 s after letting go. Pressed earlier it waits for that.

## Throwing
Leaves the hand after the time in the table, for all to see, then 0.22 s until one can do something else. From behind a raised shield as well. It starts with the blade in front: a sword that has flown up to 1.2 m kills, from 1.2 to 3.5 m it meets with the pommel, up to 5.8 m with the blade again, and so on every 4.7 m (axe 4.3, greatsword and halberd 3.7).

## What flies
- At chest height. Hits the first gladiator it touches who is not low, not on the ground and not the thrower. **Once it has crossed an edge it can hit the thrower as well.**
- **Steers** towards the nearest target within 35 degrees to each side in front and 10 m, by at most 80 degrees per second. So it never turns round, and a roll always helps. Whoever has rolled below it is safe from it until the next edge, also if they stand up too early.
- Every edge makes it 8 % faster, up to 24 m/s. At the fifth edge it comes down within 3 m and lies there.
- **Turning weapons** (sword, axe, greatsword, halberd) turn about three times per second. At the moment of the hit the angle decides: the blade half kills, the other half knocks down. No dice.
- Spears stick in walls and columns, everything else bounces off and falls. What falls hurts nobody. What lies on the ground can be picked up.
- **Answers:** roll. Or a strike or bash whose active time meets it, within its reach and arc: knocked away, hard. A bare fist does not. Or the button to pick up within 0.08 s before it arrives, from the front (140 deg), if the hand it belongs to is free: caught. Something for both hands needs both hands empty. Or raise a shield within 0.10 s before it arrives: sent back to where it came from, 25 % faster, and now it belongs to whoever sent it. **A shield that was up already** stops it and stays in the hand. Only an axe and what is for both hands tear it away, with a stagger of 0.4 s. Catching, too, only works if the button was left alone for 0.4 s before.

## On the ground
- `down` lasts 2.6 s, then `getup` 0.4 s. **After 1.4 s the roll button rolls away**, low as always, and one is up again. What was in the hands falls next to them. A blade kills somebody on the ground as well, what flies passes above. Fists, shields and stones do nothing to somebody who is down, and only push whoever is getting up: nobody is kept on the ground for ever.
- **Jumping on** takes a third of a second, always 1.6 m straight ahead, and nothing steers it. Whoever is on the ground within 0.9 m of the landing place is met, the nearest one first: somebody who is down, who has missed, or who is just getting up. **Missed**, also onto somebody who stands or is taken already: one lies there for 0.7 s like somebody who is down, keeps what one holds, and gets up in 0.4 s. Met: one slides onto them, then the one below cannot do anything, the one above strikes with the button to strike, one punch every 0.35 s, six kill. With a blade in the hand one blow is enough. Getting off takes 0.5 s, with the jump button or the roll button at any time after the first 0.25 s, and so does getting up after the kill. While both get up they move apart, both as far, until they no longer stand in each other: along the line between them, or the one who got off steps back. Whoever sits on somebody covers them: only the one above can be hit. Whoever hits them frees the one below, and the same strike does not hit that one. After 6 s without a kill both are apart by themselves.

## A round
1. 2.5 s: the platforms rise, bare fists, nobody can hit yet.
2. After 3 s a box with a shield opens in every place around the middle, after 9 s one with a blade in the same places, so everybody finds both, and after 14 s something heavy in the middle. Then one every 8 s, as long as somebody alive has no blade or no shield and too few lie around. The places are symmetrical, and what lies opposite is the same. A third of the later ones has something heavy in the middle. A box that would open where a weapon or somebody lies goes to a free place, or waits for one. Only a shield does not keep a blade waiting: it slides off to the side.
   Each comes up on a lift. For 2.4 s one sees where: the leaves tremble for 1 s, open for 0.4 s, and the platform needs 1 s. For the last 1.4 s there is a hole of 1.44 x 0.84 m. Nobody falls into it and nobody walks over it: whoever stands there is pushed off as it opens, not faster than a slow walk, and stops 0.3 m from its edge until the weapon is there. A leap goes over it, and what falls there slides off to the side. The weapon can be taken from the edge.
3. **Out:** those who are dead choose a place with a mark that all can see and throw a stone from the stands, 0.8 s of shadow before it lands, the first one 2 s after the death. One every 5 s with up to four people, half a second sooner for everyone more: every 3 s with eight. Whoever is hit staggers for 0.35 s and can do nothing with their hands, but keeps what they hold, and no other stone hits them for 4 s. It does nothing to somebody on the ground. The dead are there to annoy, not to decide: fewer than one round in ten. The stone stays there and can be used. A roll does not help against what comes from above, walking away does.
4. **The edge closes** if only two are left and have not met for 12 s, not before 14 s of the fight. With two people from the start the 12 s count from the moment they can move, so two who avoid each other see it at 14 s. Met means a hit, a block, a clash or a punch between the two, not what the dead or the crowd throw. Then the crowd throws spears from the edge inwards, one every 0.8 s: at whoever stands outside of the open middle, else just beyond its line, so that all see where it is. They have the shadow of 0.8 s and kill. In 20 s the open middle shrinks evenly to 40 % of the width and the height, and stays so. Once begun it goes on until the round is over. Walls and gates stay as they are. New boxes come only on the open ground, as long as fewer than two weapons lie there.
5. After 60 s spears come from the stands too, more and more, each with a shadow of 0.8 s before: every 2.5 s at first, eight a second after two minutes, near somebody or where they are going. They kill. No more than 24 things lie around, what lies beyond the closing edge goes first, then the oldest stones. The last two weapons on the open ground never go.
6. A device that is suddenly gone, a phone for example: nothing hits this gladiator for 1.5 s (`safe`), until the pause comes.
7. Every person is dead and only bots are left: the time runs twice as fast, and they go for each other without caution.
8. One is left: the time slows down to 0.12, the camera rides to the last hit, 2.6 s, then who has how many. If the last two die in the same step nobody gets the round.

**The game:** whoever has five rounds first. Or a fixed number of rounds, and one more between those who are level. Every round in another arena, none twice before all have been there.
