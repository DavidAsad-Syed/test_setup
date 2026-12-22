# Agent rules

3D table tennis game against a bot. Read `docs/SPEC.md` (rules R1 to R24) and `docs/ARCHITECTURE.md` before changing behaviour.

## Commands

| Command         | Does                                         |
| --------------- | -------------------------------------------- |
| `npm ci`        | Install the exact versions                   |
| `npm run dev`   | Start the game locally                       |
| `npm run check` | Format, lint, types: run before every commit |
| `npm test`      | Unit tests with coverage                     |
| `npm run e2e`   | Browser tests                                |
| `npm run build` | Production build                             |

## Layers

- `core` imports nothing outside itself; `bot` and `input` import only `core`; `render` reads the state and never changes it.
- No DOM, `three`, `Math.random` or clock in `core` and `bot`.
- Tuning values go in `src/core/tuning.ts`, those of the bot in `src/bot/tuning.ts`, never inline.

## Tests

- Every rule touched has a test that names it, for example `R5: a net serve is replayed`.
- A bug fix starts with a test that fails.
- Use a seeded generator. No real waiting time in unit tests.
- Coverage on new code: at least 80%.
- Never lower a threshold, skip or weaken a test, or disable a lint rule to get a green result.

## Definition of done

- The acceptance criteria of the issue are met, each with a test.
- `npm run check`, `npm test`, `npm run e2e` and `npm run build` pass, and CI is green.
- A change to a rule or to the structure updates `docs/` in the same PR.
- The diff contains nothing unrelated to the issue.

## Sensitive areas

- `.github/workflows/`, `package.json`, `package-lock.json`
- Lint, type, coverage and test configuration
- Any network call, storage or collected data (there is none today)

## Ask first

- Adding a dependency
- Changing a rule in `docs/SPEC.md` or a layer in `docs/ARCHITECTURE.md`
- Adding an asset (image, model, sound): its licence must be clear
- Anything listed as out of scope
