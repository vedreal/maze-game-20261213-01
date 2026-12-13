# Emberdeep — The Lantern Maze

[![make.fun](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/c/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/vedreal/maze-game-20261213-01/rank.svg)](https://make.fun/c/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/vedreal/maze-game-20261213-01/reward.svg)](https://make.fun/c/best-maze-game-20261212-1200)

A complete maze game for the browser. Eight seeded mazes, one lantern:
find the Sun Key, open the Sun Door, and escape before the clock dies.
The lantern map fills in as you explore, gems reward detours off the main
route, and wardens hunt the dark between the corridors, so a wrong turn
costs time, hearts, or both.

![Emberdeep gameplay](screenshots/1-cover.jpg)

## How to play

- **WASD / arrow keys** move, or **click a corridor** and the lantern-bearer
  walks the shortest route there.
- **Shift** sprints (stamina bar, top right), **H** buys a hint arrow for
  40 points, **P** pauses, **R** restarts the level, **M** toggles sound.
- Every run is **timed and counted**: time left, steps, gems, hearts and
  score are always on the HUD, and the exit is always marked with a star
  on the lantern map.
- Three descents (Wanderer, Delver, Nightmare) trade maze size, warden
  count, lantern reach and score multiplier. Mazes grow and change palette
  each level: Ember Depths, Frost Vault, Verdant Hollow, Violet Abyss.
- Lantern oil widens your light, hearts restore health, and best runs are
  kept on the device.

## Run it

Static files, no build step, no network requests, no external assets:
all art is canvas shapes and all sound is synthesized with WebAudio.

```sh
node serve.ts        # then open http://localhost:8080
node tests.mjs       # headless logic tests (generation, solvability, collision)
```

`main.ts` hands the entry in: it copies `game/` and `screenshots/` to
`/output` (or `$MAKEFUN_OUTPUT_DIR`) and writes `dossier.json` with the
vendored make.fun library.

## Structure

- `game/src/maze.js` — seeded generation (backtracker + braiding), BFS
  pathfinding, level planning (key, door, gems, warden spawns), collision.
- `game/src/main.js` — game state, input (keyboard + mouse), wardens, rules.
- `game/src/render.js` — canvas art, lantern fog, minimap, HUD, screens.
- `game/src/audio.js` — synthesized WebAudio sound bank.
- `game/src/rng.js` — seeded randomness and per-cell decoration hashes.

Screenshots in `screenshots/` are real renders of the game in headless
Chrome, staged deterministically via `?shot=cover|title|frost|win&seed=emberdeep-1`.

## License

MIT, see `LICENSE`.
