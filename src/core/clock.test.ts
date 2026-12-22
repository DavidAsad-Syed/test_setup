import { describe, expect, it } from 'vitest';
import { advance, MAX_FRAME, STEP } from './clock';

function stepsInOneSecond(framesPerSecond: number): number {
  let rest = 0;
  let count = 0;
  for (let i = 0; i < framesPerSecond; i++) {
    const result = advance(rest, 1 / framesPerSecond);
    rest = result.rest;
    count += result.steps;
  }
  return count;
}

describe('R24: the game speed does not depend on the refresh rate', () => {
  it.each([30, 60, 75, 144, 240, 360])('simulates one second at %i frames per second', (fps) => {
    expect(Math.abs(stepsInOneSecond(fps) - 240)).toBeLessThanOrEqual(1);
  });

  it('keeps the time left over for the next frame', () => {
    const { steps, rest } = advance(0, STEP * 2.5);
    expect(steps).toBe(2);
    expect(rest).toBeCloseTo(STEP * 0.5);
  });

  it('limits a very long frame and ignores a negative one', () => {
    expect(advance(0, 60).steps).toBe(Math.round(MAX_FRAME / STEP));
    expect(advance(0, -1)).toEqual({ steps: 0, rest: 0 });
  });
});
