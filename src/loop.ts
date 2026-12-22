import { advance, STEP } from './core/clock';
import { IDLE, type PlayerInput } from './core/input';
import type { Random } from './core/random';
import { createMatch, step, type MatchState } from './core/step';

/** What the loop needs from the keyboard. */
export type InputSource = { read(): PlayerInput };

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
    const { steps, rest } = advance(remainder, frameTime);
    remainder = rest;
    for (let i = 0; i < steps; i++) {
      // The launcher plays for the bot, which only stands there.
      state = step(state, { player: input.read(), bot: IDLE }, STEP, random);
    }
    return state;
  };
}
