# Architecture

A static web page: TypeScript, Three.js, Vite. No server, no storage, no network call.

## Components

| Folder        | Role                                                                   | May import                  |
| ------------- | ---------------------------------------------------------------------- | --------------------------- |
| `src/core/`   | The game: physics, strokes, rules, score, match state. Pure TypeScript | nothing outside `core`      |
| `src/bot/`    | Decides the bot's inputs from the match state                          | `core`                      |
| `src/input/`  | Turns keyboard events into inputs                                      | `core`                      |
| `src/render/` | Three.js scene, camera, score display                                  | `core` (read only), `three` |
| `src/loop.ts` | Turns display frames into game steps                                   | `core`                      |
| `src/main.ts` | Wires everything, draws each frame                                     | all                         |

ESLint accepts only the imports of this table in the four folders and in `src/loop.ts`, and refuses dynamic imports there; `tests/layers.test.ts` checks that it does. Test files may also import `vitest`. Inside its own layer, a file imports `./file`; anything else is written from the layer folder: `../core/file`, or `../../core/file` in a subfolder. `three` and the DOM are forbidden in `core` and `bot`, so both are tested without a browser.

## Data model

- `MatchState`: the ball and its phase, the player, the target zone. Plain data that can be serialised. Still to come: the score (which also gives the server), the bot, last event.
- `Ball`: position, velocity, spin.
- `PlayerInput`: movement direction, aim, optional stroke. The player and the bot produce the same type (R18).
- `GameEvent`: bounce, hit, net, let, point with its reason, match end.

## Who writes what

- Only `core` creates a new `MatchState`, through `step(state, inputs, dt, random)`.
- `render` reads the state and never changes it. `input` and `bot` only produce inputs.

## Main decisions

- **Fixed time step**: the simulation advances by 1/240 s, whatever the display rate (R24).
- **Units**: metres, seconds, kilograms. Table 2.74 x 1.525 m, height 0.76 m, net 0.1525 m, ball radius 0.02 m.
- **Aiming**: the launch velocity is solved so that the ball lands on the target with the chosen spin, on a higher and slower path when it must clear the net; timing and received spin then add the error (R11, R13).
- **Flight**: gravity, air drag and Magnus force. Tuning values live in one file, `src/core/tuning.ts`.
- **Randomness** is passed in as a seeded generator. `Math.random` and clocks are forbidden in `core` and `bot`, so every test can be replayed.

## Error handling

- `core` never throws during play: an impossible input is ignored.
- No WebGL: the page shows a clear message instead of an empty screen.
- Losing the window focus pauses the match and releases all keys.
- A stroke key is dropped when it is read too long after it was pressed, because the page was frozen or hidden.

## Tests

| Level      | Tool                 | Covers                                                                       |
| ---------- | -------------------- | ---------------------------------------------------------------------------- |
| Unit       | Vitest               | `core`, `bot`, `input`, the loop: R1 to R20, R24; camera and marks: R21, R23 |
| End to end | Playwright, Chromium | the page starts, a match starts, keys work, no console error                 |

## Rejected options

- **Python in a terminal**: no third-person 3D view.
- **Python with Ursina/Panda3D**: has to be installed, and is harder to test in CI.
- **A physics engine (Rapier, cannon)**: one ball and a few planes do not need it, and spin would still be ours to write.
- **React**: the interface is a score and a menu.
