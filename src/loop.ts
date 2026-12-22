import { advance, STEP } from './core/clock';
import type { PlayerInput } from './core/input';
import type { Random } from './core/random';
import { createMatch, step, type MatchState } from './core/step';

/** What the loop needs from the keyboard. */
export type InputSource = { read(): PlayerInput };

/** What the loop needs from the bot: its input for a step of `dt` seconds. */
export type BotSource = (state: MatchState, dt: number, random: Random) => PlayerInput;

/**
 * Runs a match. The function it returns takes the time of a display frame, in milliseconds, and gives
 * the state to draw. The steps do not depend on the display rate (R24).
 */
export function createLoop(
  input: InputSource,
  bot: BotSource,
  random: Random,
): (now: number) => MatchState {
  let state = createMatch(random);
  let last: number | undefined;
  let remainder = 0;

  return (now) => {
    const frameTime = (now - (last ?? now)) / 1000;
    last = now;
    const { steps, rest } = advance(remainder, frameTime);
    remainder = rest;
    for (let i = 0; i < steps; i++) {
      const inputs = { player: input.read(), bot: bot(state, STEP, random) };
      state = step(state, inputs, STEP, random);
    }
    return state;
  };
}
