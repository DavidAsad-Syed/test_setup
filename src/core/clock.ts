/** Duration of one simulation step, in seconds. */
export const STEP = 1 / 240;

/** Longest frame that is simulated: after a freeze the game slows down instead of jumping. */
export const MAX_FRAME = 0.1;

/** Splits a display frame into fixed simulation steps and keeps the remainder for the next frame. */
export function advance(remainder: number, frameTime: number): { steps: number; rest: number } {
  const total = remainder + Math.min(Math.max(frameTime, 0), MAX_FRAME);
  const steps = Math.floor(total / STEP + 1e-9);
  return { steps, rest: Math.max(total - steps * STEP, 0) };
}
