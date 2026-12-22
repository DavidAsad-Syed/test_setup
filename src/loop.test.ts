import { describe, expect, it } from 'vitest';
import type { PlayerInput } from './core/input';
import { createRandom } from './core/random';
import { createKeyboard } from './input/keyboard';
import { createLoop } from './loop';

const IDLE: PlayerInput = {
  move: { x: 0, z: 0 },
  aim: { side: 'centre', depth: 'middle' },
  stroke: null,
};

describe('R24: the game does not depend on the refresh rate', () => {
  /** Plays 5 seconds: walks to the left, then keeps a topspin ready with the arrow still held. */
  function play(framesPerSecond: number) {
    let seconds = 0;
    const read = (): PlayerInput => ({
      move: { x: seconds <= 0.25 ? -1 : 0, z: 0 },
      aim: { side: 'left', depth: 'long' },
      stroke: seconds > 0.5 ? 'topspin' : null,
    });
    const tick = createLoop({ read }, createRandom(3));
    const phases = new Set<string>();
    let state = tick(0);
    for (let frame = 1; frame <= 5 * framesPerSecond; frame++) {
      seconds = frame / framesPerSecond;
      state = tick(seconds * 1000);
      phases.add(state.phase.type);
    }
    return { state, phases };
  }

  it('gives the same result at 60 and 144 frames per second', () => {
    const slow = play(60);
    expect(slow.phases).toContain('landed');
    expect(slow.state.player.position.x).toBeLessThan(-0.5);
    expect(play(144)).toEqual(slow);
  });
});

describe('stroke presses', () => {
  function setup() {
    const target = new EventTarget();
    let clock = 0;
    const loop = createLoop(
      createKeyboard(target, () => clock),
      createRandom(3),
    );
    loop(0);
    return {
      /** A frame that runs at `real`, with the time `now` that the browser gives to it. */
      tick(now: number, real = now) {
        clock = real;
        return loop(now);
      },
      /** A key pressed at `made`. The page hears of it before its next frame. */
      press(made: number) {
        const event = Object.assign(new Event('keydown'), { code: 'KeyD' });
        target.dispatchEvent(Object.defineProperty(event, 'timeStamp', { value: made }));
      },
    };
  }

  it('starts a stroke at the next frame', () => {
    const { tick, press } = setup();
    press(5);
    expect(tick(16).player.action.type).toBe('preparing');
  });

  it('are not lost on a frame too short for a step', () => {
    const { tick, press } = setup();
    press(0);
    expect(tick(1).player.action.type).toBe('ready');
    expect(tick(8).player.action.type).toBe('preparing');
  });

  it('are dropped when the page was frozen meanwhile', () => {
    const { tick, press } = setup();
    tick(16);
    press(500);
    press(600);
    // As Chromium does: the first frame after the freeze has a time from just after its start.
    expect(tick(33, 1500).player.action.type).toBe('ready');
    expect(tick(1500, 1510).player.action.type).toBe('ready');
    expect(tick(1516).player.action.type).toBe('ready');
    press(1520);
    expect(tick(1533).player.action.type).toBe('preparing');
  });

  it('are dropped when the page was hidden before it could play them', () => {
    const { tick, press } = setup();
    press(5);
    expect(tick(3000).player.action.type).toBe('ready');
    expect(tick(3016).player.action.type).toBe('ready');
  });

  it('start a stroke even when every frame is very long', () => {
    const { tick, press } = setup();
    tick(150);
    press(160);
    expect(tick(300).player.action.type).toBe('preparing');
  });
});

it('draws a first frame without moving anything', () => {
  const tick = createLoop({ read: () => IDLE }, createRandom(3));
  expect(tick(123_456)).toEqual(tick(123_456));
});
