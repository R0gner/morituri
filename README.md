# Morituri

Gladiators in an arena, everybody against everybody, up to eight people. Seen from straight above, in 3D. Pick up what lies around, strike, block, throw, roll. One hit is enough.

It runs in the browser: at one screen with controllers and a keyboard, on its own or started from the lobby of [Couchgames](https://github.com/couchgames-gg/couchgames).

**State:** being built. One can walk around in an empty arena.

```
npm install
npm run dev       # http://localhost:5197
npm run lobby     # the same in a test lobby, http://localhost:5198
```

On the page itself everybody joins with a button of their own: up to eight controllers, one or two people at the keyboard, fingers on a phone. From Couchgames the lobby says who plays.

Online the same page opens a room: the others come with its link, by scanning it, or with its code, also several at one device.

Walk with WASD, aim and strike with the mouse, or without one with J and K, or take a controller. `#lab` shows things one by one, `#play=bots&arena=sands&seed=1` a round of bots.

- [Rules](docs/rules.md)
- [How it looks](docs/style.md)
- [How it is built](docs/architecture.md)

The idea and what was decided about it: [couchgames-gg/couchgames#34](https://github.com/couchgames-gg/couchgames/issues/34).
