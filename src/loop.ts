import { advance, STEP } from './core/clock';
import type { PlayerInput } from './core/input';
import type { Random } from './core/random';
import { newSet, winnerOf } from './core/score';
import { createMatch, step, type MatchState } from './core/step';

/** What the loop needs from the keyboard. `serving` is whether the player holds the serve. */
export type InputSource = { read(serving: boolean): PlayerInput; takeEnter(): boolean };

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
  let state = createMatch();
  let last: number | undefined;
  let remainder = 0;

  return (now) => {
    const frameTime = (now - (last ?? now)) / 1000;
    last = now;
    // Asked at every frame, so that an Enter during a set is not kept for its end (R3).
    if (input.takeEnter() && winnerOf(state.score)) state = createMatch(newSet(state.score));
    const { steps, rest } = advance(remainder, frameTime);
    remainder = rest;
    for (let i = 0; i < steps; i++) {
      const { hitter, serve } = state.rally;
      const serving = hitter === 'player' && serve?.type === 'held';
      const inputs = { player: input.read(serving), bot: bot(state, STEP, random) };
      state = step(state, inputs, STEP, random);
    }
    return state;
  };
}
