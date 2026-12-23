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

ESLint accepts only the imports of this table in the four folders and in `src/loop.ts`, and refuses dynamic imports there; `tests/layers.test.ts` checks that it does. Comments such as `eslint-disable` have no effect. Test files may also import `vitest`. Inside its own layer, a file imports `./file`; anything else is written from the layer folder: `../core/file`, or `../../core/file` in a subfolder. `three` and the DOM are forbidden in `core` and `bot`, so both are tested without a browser.

## Data model

- `MatchState`: the two sides, the ball, the rally, the score (which also gives the server and the winner). Plain data that can be serialised.
- `SideState`, for the player and for the bot: position, action (ready, preparing, recovering), the charge, the zone chosen for the next stroke, the target of the ball it sent.
- `Rally`: who sent the ball or holds it for the serve, the stroke and the power of that last shot, how far the serve is (held, struck, crossing), whether the ball bounced on the other side, whether it touched the net before that, and its end: the side that lost it, why (net, out, double bounce, missed, or let, which nobody loses) and how long ago. A ball that clips the net, crosses it and lands too far is out.
- `Ball`: position, velocity, spin.
- `PlayerInput`: movement direction, zone chosen if any, optional stroke, what becomes of the charge (it fills, is emptied, or runs out). The player and the bot produce the same type (R18), each as seen by its own side.
- `BallEvent`: what the ball touched during a step: table (with the side), net or floor.

## Who writes what

- Only `core` creates a new `MatchState`, through `step(state, inputs, dt, random)`.
- `render` reads the state and never changes it. `input` and `bot` only produce inputs.
- Enter is not part of a side's input: the loop asks the keyboard for it, and starts a new set with `core` once there is a winner. The score and the messages are HTML over the picture, for screen readers.

## Main decisions

- **Fixed time step**: the simulation advances by 1/240 s, whatever the display rate (R24).
- **Units**: metres, seconds, kilograms. Table 2.74 x 1.525 m, height 0.76 m, net 0.1525 m, ball radius 0.02 m.
- **Two sides, one code**: area, reach, zones, inputs and strokes are written once, as a side sees them when it faces the net from +z. `seenFrom` in `src/core/table.ts` makes the half turn for the bot. The state itself is in the coordinates of the table.
- **Bot**: `createBot(level)` keeps its plan for the ball that comes. Once its reaction time has passed, it follows the flight with the physics of `core`, then chooses one place, one stroke and one zone.
- **Memory of the aim**: `core` keeps the chosen zone, because only `core` knows when the stroke is played. The keyboard only reports a zone when the arrows choose one; the loop tells it when the player holds the serve, so that the arrows then aim without Shift.
- **Mistakes of the bot**: with the neutral power, the only one it uses, a stroke that touches the ball always lands, so the aiming error of a level moves the place where the bot expects the ball: too far, and it swings in the air.
- **Serve**: the server always serves from the same place, where every stroke has a valid path to every zone. The path is searched by simulating the flight and its two bounces. `core` itself draws the bot's serve with the seeded generator, and ignores the input of the bot until then.
- **Aiming**: `strike` works in two steps. First it solves the ideal ball: the launch velocity that lands on the target with the chosen spin, on a higher and slower path when it must clear the net. Then it applies one deviation, which is not solved again, so a shot can miss and R6 gives the point. The received spin will add its error there (R13).
- **Power**: a multiple of the speed of the stroke, 1 being neutral. For more, the first step also solves a faster ball that still lands, and up to `POWER.safe` the velocity goes in a straight line from the neutral ball to that one: so more power is a faster ball for each shot, also when the net leaves little room. The excess is the deviation of the second step: it multiplies the solved velocity, but never sends the ball down faster, and it flies too far. No random draw: how often it goes out comes from the contact point, the stroke and the zone. A serve has no power.
- **Charge**: `core` counts it, in game time (R24), and turns it into a power (`src/core/charge.ts`). It stops changing once a stroke is chosen, so the state holds no second value for the power of a prepared stroke. The keyboard only says whether Space is held, and asks once to empty the charge when the focus is lost.
- **Flight**: gravity, air drag and Magnus force. Tuning values live in `src/core/tuning.ts`; the levels and habits of the bot (R17) in `src/bot/tuning.ts`.
- **Randomness** is passed in as a seeded generator. `Math.random` and clocks are forbidden in `core` and `bot`, so every test can be replayed.

## Error handling

- `core` never throws during play: an impossible input is ignored.
- No WebGL: the page shows a clear message instead of an empty screen.
- Losing the window focus pauses the match and releases all keys.
- A stroke key is dropped when it is read too long after it was pressed, because the page was frozen or hidden.

## Tests

| Level      | Tool                 | Covers                                                                                             |
| ---------- | -------------------- | -------------------------------------------------------------------------------------------------- |
| Unit       | Vitest               | `core`, `bot`, `input`, the loop: R1 to R20, R24, R25; camera, marks, gauge, text: R21 to R23, R25 |
| End to end | Playwright, Chromium | the page starts, a match starts, keys work, the score follows, no console error                    |

## Rejected options

- **Python in a terminal**: no third-person 3D view.
- **Python with Ursina/Panda3D**: has to be installed, and is harder to test in CI.
- **A physics engine (Rapier, cannon)**: one ball and a few planes do not need it, and spin would still be ours to write.
- **React**: the interface is a score and a menu.
