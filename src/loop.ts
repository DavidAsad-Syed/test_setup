import { advance, MAX_FRAME, STEP } from './core/clock';
import type { PlayerInput } from './core/input';
import type { Random } from './core/random';
import { createMatch, step, type MatchState } from './core/step';

/** What the loop needs from the keyboard. */
export type InputSource = { read(): PlayerInput; forget(): void };

/**
 * Runs a match. The function it returns takes the time of a display frame, in milliseconds, and gives
 * the state to draw. The steps do not depend on the display rate (R24).
 */
export function createLoop(input: InputSource, random: Random): (now: number) => MatchState {
  let state = createMatch(random);
  let last: number | undefined;
  let remainder = 0;

  return (now) => {
    const frameTime = (now - (last ?? now)) / 1000;
    last = now;
    // The page was frozen or hidden: what was pressed meanwhile is too old to be played.
    if (frameTime > MAX_FRAME) input.forget();
    const { steps, rest } = advance(remainder, frameTime);
    remainder = rest;
    for (let i = 0; i < steps; i++) state = step(state, input.read(), STEP, random);
    return state;
  };
}
